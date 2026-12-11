/* ====================================================================
 * PrintGuard Pro · Three.js 3D Packaging Folding Engine (js/app-viewer3d.js)
 * ==================================================================== */
/* ----------------------------------------------------
 * Three.js Picture-in-Picture (PiP) 3D Folding Engine
 * (Dedicated 6-Face Packaging Textures & Realistic Box Assembly)
 * ---------------------------------------------------- */
let scene3d, camera3d, renderer3d, controls3d;
let boxGroup3d;
let panels3d = {};
let __pgFolderScene = null; /* 任意刀线通用折叠场景（module_dxf_folder.js） */
const faceCanvases = {};
const faceTextures = {};

let folderMasterTexture = null;

function initFaceCanvases() {
  const faces = [
    { name: 'front', w: 600, h: 900 },
    { name: 'back', w: 600, h: 900 },
    { name: 'left', w: 360, h: 900 },
    { name: 'right', w: 360, h: 900 },
    { name: 'top', w: 600, h: 360 },
    { name: 'bottom', w: 600, h: 360 }
  ];

  const maxAniso = (renderer3d && renderer3d.capabilities) ? Math.min(8, renderer3d.capabilities.getMaxAnisotropy()) : 4;
  faces.forEach(f => {
    const c = document.createElement('canvas');
    c.width = f.w;
    c.height = f.h;
    faceCanvases[f.name] = c;
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = maxAniso;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    // 右手系中 6 面折合后外印面全部正向，无需镜像翻转
    faceTextures[f.name] = tex;
  });
}

/* ----------------------------------------------------
 * Single-Source-of-Truth 3D 贴图同步
 * 直接按 getBoxPanelLayout(dims) 精确像素矩形从 masterSheetCanvas 裁切，
 * 保证 2D 展开图与右侧 3D 盒体 100% 像素同源、所见即所折。
 * ---------------------------------------------------- */
function updateAllFaceTextures() {
  if (!faceCanvases.front) initFaceCanvases();
  const dims = getPresetDimensions();
  renderMasterSheet(dims);
  const layout = masterSheetLastLayout || getBoxPanelLayout(dims);
  const pMap = (layout && layout.panels) || {};
  const sheetW = Math.max(1, layout.sheetW || dims.totalW || 504);
  const sheetH = Math.max(1, layout.sheetH || dims.totalH || 408);

  const faceNames = ['front', 'back', 'left', 'right', 'top', 'bottom'];
  faceNames.forEach((name) => {
    const dst = faceCanvases[name];
    if (!dst) return;
    const dctx = dst.getContext('2d');
    const rect = pMap[name] || pMap.front || { x: 0, y: 0, w: sheetW, h: sheetH };

    dctx.save();
    dctx.clearRect(0, 0, dst.width, dst.height);
    dctx.fillStyle = state.isPlateMonochrome ? '#f1f5f9' : '#ffffff';
    dctx.fillRect(0, 0, dst.width, dst.height);

    const sx = Math.max(0, Math.round(rect.x * MASTER_SCALE));
    const sy = Math.max(0, Math.round(rect.y * MASTER_SCALE));
    const sw = Math.max(1, Math.min(masterSheetCanvas.width - sx, Math.round(rect.w * MASTER_SCALE)));
    const sh = Math.max(1, Math.min(masterSheetCanvas.height - sy, Math.round(rect.h * MASTER_SCALE)));
    if (sw > 0 && sh > 0) {
      dctx.drawImage(masterSheetCanvas, sx, sy, sw, sh, 0, 0, dst.width, dst.height);
    }
    dctx.restore();

    if (faceTextures[name]) faceTextures[name].needsUpdate = true;
  });

  if (folderMasterTexture) {
    folderMasterTexture.needsUpdate = true;
  }
}

// -------------------------------------------------------------
// THREE.JS GPU RESOURCE DISPOSAL & LIFECYCLE MANAGEMENT
// -------------------------------------------------------------
function disposeThreeHierarchy(obj, disposeTextures = false) {
  if (!obj) return;
  obj.traverse((child) => {
    if (child.isMesh) {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach((mat) => disposeMaterial(mat, disposeTextures));
        } else {
          disposeMaterial(child.material, disposeTextures);
        }
      }
    }
  });
}

function disposeMaterial(mat, disposeTextures = false) {
  if (!mat) return;
  if (disposeTextures) {
    ['map', 'roughnessMap', 'metalnessMap', 'normalMap', 'bumpMap', 'clearcoatMap', 'envMap'].forEach((k) => {
      if (mat[k] && typeof mat[k].dispose === 'function') mat[k].dispose();
    });
  }
  mat.dispose();
}

// Programmatic Neutral D50 Studio Softbox IBL Environment (无青色偏色污染)
let ambientLight3d = null, keyLight3d = null, fillLight3d = null, shadowMesh3d = null, studioEnv3d = null;

function createStudioEnvironmentMap(renderer) {
  if (!renderer || typeof THREE.PMREMGenerator === 'undefined') return null;
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');

  // 纯中性无色偏 D50 摄影棚环境（去掉旧版青色灯带，避免给暖色与白纸染蓝）
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#52525b');
  grad.addColorStop(0.5, '#27272a');
  grad.addColorStop(1, '#18181b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // 主中性白柔光箱
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(60, 42, 110, 150);

  // 右侧纯白辅助柔光箱（中性无偏色）
  ctx.fillStyle = '#f4f4f5';
  ctx.fillRect(340, 56, 90, 128);

  // 顶部均匀漫射天光
  ctx.fillStyle = '#fafafa';
  ctx.fillRect(175, 10, 165, 52);

  const canvasTexture = new THREE.CanvasTexture(c);
  const envMap = pmremGenerator.fromEquirectangular(canvasTexture).texture;
  pmremGenerator.dispose();
  canvasTexture.dispose();
  return envMap;
}

function apply3DColorMode(mode) {
  state.render3dMode = (mode === 'studio') ? 'studio' : 'proof';
  const isProof = state.render3dMode === 'proof';
  if (renderer3d) {
    // D50 色准模式采用 NoToneMapping 避免 ACES 电影曲线扭曲源色与压缩饱和度
    renderer3d.toneMapping = isProof ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    renderer3d.toneMappingExposure = isProof ? 1.0 : 0.98;
  }
  if (ambientLight3d) {
    ambientLight3d.color.setHex(0xffffff);
    ambientLight3d.intensity = isProof ? 0.78 : 0.42;
  }
  if (keyLight3d) {
    keyLight3d.color.setHex(0xffffff);
    keyLight3d.intensity = isProof ? 0.34 : 1.05;
  }
  if (fillLight3d) {
    fillLight3d.color.setHex(0xffffff);
    fillLight3d.intensity = isProof ? 0.20 : 0.34;
  }
  if (scene3d) {
    scene3d.environment = isProof ? null : studioEnv3d;
  }
  const btn = document.getElementById('toggle3dProofModeBtn');
  if (btn) {
    btn.textContent = isProof ? 'D50色准' : '展厅光影';
    btn.className = isProof
      ? 'bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-800 text-[10px] font-mono font-semibold rounded-md px-1.5 py-0.5 border border-emerald-500/30 transition cursor-pointer shrink-0'
      : 'bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-800 text-[10px] font-mono font-semibold rounded-md px-1.5 py-0.5 border border-indigo-500/30 transition cursor-pointer shrink-0';
  }
}

let pip3dAvailable = true; /* 关键路径降级标志：3D 初始化失败后置 false，短路所有后续 3D 调用 */
function init3DViewport() {
  /* 关键路径降级（架构判别报告 2.3）：THREE 库缺失（CDN 抖动）或 WebGL 不可用时，
     隐藏 PiP 保留完整 2D 工作台，而不是让异常中断 load 初始化链（含持久化） */
  if (typeof THREE === 'undefined' || !window.WebGLRenderingContext) {
    degrade3DViewport('三维渲染库未能加载，检查网络后刷新可重试');
    return;
  }
  try {
    init3DViewportCore();
  } catch (err) {
    console.error('[PrintGuard] 3D 视图初始化失败:', err);
    degrade3DViewport('WebGL 初始化异常：' + (err && err.message || err));
  }
}
function degrade3DViewport(reason) {
  pip3dAvailable = false;
  try {
    const pip = document.getElementById('pip3dContainer');
    if (pip) pip.style.display = 'none';
  } catch (e) { /* DOM 未就绪时忽略 */ }
  if (typeof showToast === 'function') showToast('3D 实时折叠视图不可用（' + reason + '）。已切换为纯 2D 工作台，其余功能不受影响。', 'warning');
}
function init3DViewportCore() {
  const container3d = document.getElementById('threeContainer');
  const width = container3d.clientWidth || 320;
  const height = container3d.clientHeight || 200;

  scene3d = new THREE.Scene();
  scene3d.background = null; // 透明透出柔和摄影棚径向渐变背景 (.pg-studio-viewport)

  // near=1.0（较原 0.1 提升 10× 深度缓冲精度，从硬件层杜绝盒底与折叶 Z-Fighting）
  camera3d = new THREE.PerspectiveCamera(45, width / height, 1.0, 800);
  camera3d.position.set(35, 30, 95);

  renderer3d = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer3d.setSize(width, height);
  renderer3d.setPixelRatio(window.devicePixelRatio);
  renderer3d.outputEncoding = THREE.sRGBEncoding;
  renderer3d.shadowMap.enabled = true;
  renderer3d.shadowMap.type = THREE.PCFSoftShadowMap;
  container3d.appendChild(renderer3d.domElement);

  controls3d = new THREE.OrbitControls(camera3d, renderer3d.domElement);
  controls3d.enableDamping = true;
  controls3d.dampingFactor = 0.05;

  // Neutral Studio IBL Environment Map (used in Studio mode & metallic substrates)
  try {
    studioEnv3d = createStudioEnvironmentMap(renderer3d);
  } catch (err) {
    console.warn('Studio IBL generation note:', err);
  }

  ambientLight3d = new THREE.AmbientLight(0xffffff, 0.78);
  scene3d.add(ambientLight3d);

  keyLight3d = new THREE.DirectionalLight(0xffffff, 0.34);
  keyLight3d.position.set(55, 95, 85);
  // 禁用易被默认 [-5,5] 视锥裁切成生硬灰角的硬投射阴影，改用下方柔和接触 AO 阴影贴图
  keyLight3d.castShadow = false;
  keyLight3d.shadow.camera.left = -90;
  keyLight3d.shadow.camera.right = 90;
  keyLight3d.shadow.camera.top = 90;
  keyLight3d.shadow.camera.bottom = -90;
  keyLight3d.shadow.camera.near = 10;
  keyLight3d.shadow.camera.far = 300;
  keyLight3d.shadow.camera.updateProjectionMatrix();
  scene3d.add(keyLight3d);

  fillLight3d = new THREE.DirectionalLight(0xffffff, 0.20);
  fillLight3d.position.set(-60, 35, -60);
  scene3d.add(fillLight3d);

  // Soft Feathered Contact AO Ground Shadow (径向柔焦接触阴影：无硬边裁切露角、仰视底盖单面自动透明、零闪烁)
  function createSoftContactShadowTexture() {
    const sc = document.createElement('canvas');
    sc.width = 256;
    sc.height = 256;
    const sctx = sc.getContext('2d');
    const g = sctx.createRadialGradient(128, 128, 12, 128, 128, 122);
    g.addColorStop(0.0, 'rgba(15, 23, 42, 0.20)');
    g.addColorStop(0.45, 'rgba(15, 23, 42, 0.09)');
    g.addColorStop(0.78, 'rgba(15, 23, 42, 0.02)');
    g.addColorStop(1.0, 'rgba(15, 23, 42, 0.0)');
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(sc);
    tex.needsUpdate = true;
    return tex;
  }
  const shadowPlaneGeo = new THREE.PlaneGeometry(1, 1);
  const shadowPlaneMat = new THREE.MeshBasicMaterial({
    map: createSoftContactShadowTexture(),
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2
  });
  shadowMesh3d = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
  shadowMesh3d.rotation.x = -Math.PI / 2;
  shadowMesh3d.position.set(0, -28.2, -10);
  shadowMesh3d.scale.set(64, 44, 1);
  scene3d.add(shadowMesh3d);

  apply3DColorMode(state.render3dMode || 'proof');
  initFaceCanvases();
  updateAllFaceTextures();
  build3DBoxStructure();

  const toggle3dProofModeBtn = document.getElementById('toggle3dProofModeBtn');
  if (toggle3dProofModeBtn) {
    toggle3dProofModeBtn.addEventListener('click', () => {
      const nextMode = state.render3dMode === 'proof' ? 'studio' : 'proof';
      apply3DColorMode(nextMode);
      build3DBoxStructure();
      showToast(nextMode === 'proof'
        ? '已切换为【D50 印前色准模式】：纯中性白光 + 零色调偏移，忠实还原 2D 源文件颜色'
        : '已切换为【展厅光影模式】：增强清漆高光与立体明暗对比');
    });
  }

  // 3D Direct Panel Raycasting (Hover & Click Selection)
  const raycaster3d = new THREE.Raycaster();
  const pointer3d = new THREE.Vector2();
  let pointerDownPos = { x: 0, y: 0 };

  renderer3d.domElement.addEventListener('pointerdown', (e) => {
    pointerDownPos = { x: e.clientX, y: e.clientY };
  });

  renderer3d.domElement.addEventListener('pointermove', (e) => {
    const rect = renderer3d.domElement.getBoundingClientRect();
    pointer3d.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer3d.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster3d.setFromCamera(pointer3d, camera3d);
    if (boxGroup3d) {
      const hits = raycaster3d.intersectObjects(boxGroup3d.children, true);
      let hitName = null;
      for (const h of hits) {
        if (h.object && h.object.name && ['front', 'back', 'left', 'right', 'top', 'bottom', 'glue'].includes(h.object.name)) {
          hitName = h.object.name;
          break;
        }
      }
      if (hitName) {
        renderer3d.domElement.style.cursor = 'pointer';
        updateFaceInfoBadge(hitName);
      } else {
        renderer3d.domElement.style.cursor = '';
        if (!state.highlightedFace) updateFaceInfoBadge(null);
      }
    }
  });

  renderer3d.domElement.addEventListener('pointerup', (e) => {
    const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    if (dist > 6) return; // Orbit drag, skip selection

    const rect = renderer3d.domElement.getBoundingClientRect();
    pointer3d.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer3d.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster3d.setFromCamera(pointer3d, camera3d);
    if (boxGroup3d) {
      const hits = raycaster3d.intersectObjects(boxGroup3d.children, true);
      for (const h of hits) {
        if (h.object && h.object.name && ['front', 'back', 'left', 'right', 'top', 'bottom', 'glue'].includes(h.object.name)) {
          highlightFace(h.object.name);
          break;
        }
      }
    }
  });

  function animate() {
    requestAnimationFrame(animate);
    /* PiP 折叠成标题栏时视口不可见，跳过每帧 WebGL 渲染与阻尼更新（省电）；展开/自动折叠演示都会先把 pipMinimized 置回 false */
    if (state.pipMinimized) return;
    controls3d.update();
    renderer3d.render(scene3d, camera3d);
  }
  animate();
}

function build3DBoxStructure() {
  if (!pip3dAvailable) return; /* 3D 已降级：换盒型/重贴图时静默短路 */
  if (boxGroup3d) {
    if (__pgFolderScene && __pgFolderScene.dispose) {
      try { __pgFolderScene.dispose(); } catch (eFd) { /* 释放失败不阻塞重建 */ }
    }
    __pgFolderScene = null;
    if (typeof scene3d !== 'undefined' && scene3d) scene3d.remove(boxGroup3d);
    disposeThreeHierarchy(boxGroup3d, false);
    boxGroup3d = null;
  }
  boxGroup3d = new THREE.Group();
  if (shadowMesh3d) {
    shadowMesh3d.position.set(0, -28.2, 0);
    shadowMesh3d.scale.set(64, 52, 1);
  }

  updateAllFaceTextures();

  // Substrate & Surface Finishes Physical Simulation (FBB, Matte, Kraft, Metallic Foil)
  // D50 色准模式下收敛高光清漆反光，避免镜面泛白冲淡源文件真实色彩
  const isProofMode = (state.render3dMode || 'proof') === 'proof';
  const sub = state.substrate || 'fbb';
  let rVal = isProofMode ? 0.78 : 0.30;
  let mVal = 0.0;
  let clearcoatVal = isProofMode ? 0.04 : 0.78;
  let ccRough = isProofMode ? 0.45 : 0.14;
  let tintColor = 0xffffff;
  let insideCol = 0xf2eee6;
  if (sub === 'matte') {
    rVal = 0.92; mVal = 0.0; clearcoatVal = 0.0; ccRough = 0.90; insideCol = 0xf5f3ee;
  } else if (sub === 'kraft') {
    rVal = 0.94; mVal = 0.0; clearcoatVal = 0.0; ccRough = 0.0; tintColor = 0xdcb98a; insideCol = 0xcfa06e;
  } else if (sub === 'metallic') {
    rVal = 0.18; mVal = isProofMode ? 0.65 : 0.92; clearcoatVal = 0.35; ccRough = 0.16; insideCol = 0xe2e8f0;
  }

  // Inside pristine kraft/cardboard substrate material
  const insideMat = new THREE.MeshStandardMaterial({
    color: insideCol,
    roughness: Math.min(1.0, rVal + 0.08),
    metalness: 0.0
  });

  function createPhysicalFaceMaterial(mapTex) {
    if (isProofMode && sub !== 'metallic') {
      // D50 色准模式使用标准漫反射材质，零清漆泛白、精确还原 2D 源色
      return new THREE.MeshStandardMaterial({
        map: mapTex,
        color: tintColor,
        roughness: rVal,
        metalness: 0.0
      });
    }
    return new THREE.MeshPhysicalMaterial({
      map: mapTex,
      color: tintColor,
      roughness: rVal,
      metalness: mVal,
      clearcoat: clearcoatVal,
      clearcoatRoughness: ccRough,
      reflectivity: 0.55,
      envMap: studioEnv3d || null,
      envMapIntensity: sub === 'metallic' ? 0.9 : 0.35
    });
  }

  // Special label roll cylinder preview vs folding carton boxes
  if (state.preset === 'label_roll') {
    const bottleGeo = new THREE.CylinderGeometry(15, 15, 54, 48);
    const labelMat = createPhysicalFaceMaterial(faceTextures.front);
    const capMat = new THREE.MeshPhysicalMaterial({
      color: 0xd4d4d8,
      metalness: 0.85,
      roughness: 0.2,
      clearcoat: 0.3
    });
    const bottle = new THREE.Mesh(bottleGeo, [labelMat, capMat, capMat]);
    boxGroup3d.add(bottle);
    if (typeof scene3d !== 'undefined' && scene3d) scene3d.add(boxGroup3d);
    return;
  }

  // ---- 任意 DXF 刀线通用折叠引擎（module_dxf_folder.js）----
  // 解析刀线拓扑 → 面邻接图 → 铰链树 → 逐面折叠；失败则回退下方通用盒模型
  if (state.preset === 'custom_dxf' && state.customDxf && typeof PrintGuardDxfFolder !== 'undefined') {
    try {
      const folderPlan = PrintGuardDxfFolder.planFromParsedDxf(state.customDxf, { flipY: false });
      if (folderPlan.ok && folderPlan.stats.hingeCount > 0 && folderPlan.stats.faceCount > 1) {
        if (folderMasterTexture) {
          try { folderMasterTexture.dispose(); } catch (eD) {}
          folderMasterTexture = null;
        }
        try {
          // 使用 Master Sheet 作为任意 DXF 的整版同源贴图（同步分色、对齐微调与 sRGB 色彩）
          if (state.customImage) {
            renderMasterSheet(getPresetDimensions());
            folderMasterTexture = new THREE.CanvasTexture(masterSheetCanvas);
            folderMasterTexture.encoding = THREE.sRGBEncoding;
            folderMasterTexture.needsUpdate = true;
          }
        } catch (eTex) { folderMasterTexture = null; }
        __pgFolderScene = PrintGuardDxfFolder.build3DScene(folderPlan, {
          foldAngleDeg: state.foldAngleDeg || 0,
          texture: folderMasterTexture,
          scale: 34 / Math.max(folderPlan.widthMm, folderPlan.heightMm, 1)
        });
        boxGroup3d = __pgFolderScene.group;
        panels3d = __pgFolderScene.panels;
        if (typeof scene3d !== 'undefined' && scene3d) scene3d.add(boxGroup3d);
        return;
      }
    } catch (eFolder) {
      console.warn('[PrintGuardFolder] 通用折叠失败，回退通用盒模型:', eFolder);
      __pgFolderScene = null;
    }
  }
  __pgFolderScene = null;
  if (folderMasterTexture) {
    try { folderMasterTexture.dispose(); } catch (eD) {}
    folderMasterTexture = null;
  }

  // 3D 盒体几何直接按 2D 物理尺寸模型 getPresetDimensions() 严格同比生成（2D = 3D 完全等比）
  const dims3d = getPresetDimensions();
  let bw = 34.3, bh = 54, bd = 19.7, glueW = 7.3;
  if (dims3d.type === 'custom_dxf' && state.customDxf) {
    const b = state.customDxf.bounds || { width: 360, height: 240 };
    const s = 48 / Math.max(b.width || 1, b.height || 1);
    bw = Math.max(16, (b.width || 360) * s * 0.45);
    bh = Math.max(20, (b.height || 240) * s * 0.65);
    bd = Math.max(10, (b.height || 240) * s * 0.25);
    glueW = Math.max(4, bd * 0.3);
  } else {
    const refH = dims3d.panelH || 236;
    const unitScale = 54 / Math.max(1, refH);
    bw = (dims3d.frontW || dims3d.panelW || 150) * unitScale;
    bh = refH * unitScale;
    bd = (dims3d.sideW || dims3d.flapH || 86) * unitScale;
    glueW = Math.max(4, (dims3d.glueW || 32) * unitScale);
  }

  const frontMat = createPhysicalFaceMaterial(faceTextures.front);
  const backMat = createPhysicalFaceMaterial(faceTextures.back);
  const leftMat = createPhysicalFaceMaterial(faceTextures.left);
  const rightMat = createPhysicalFaceMaterial(faceTextures.right);
  const topMat = createPhysicalFaceMaterial(faceTextures.top);
  const bottomMat = createPhysicalFaceMaterial(faceTextures.bottom);

  if (typeof PackagingWorkbenchBoxes !== 'undefined' && (state.preset === 'fefco0427' || state.preset === 'rigid_box')) {
    const res = PackagingWorkbenchBoxes.build3DBoxStructure(state.preset, state.foldAngleDeg, {
      materials: {
        inside: insideMat,
        front: frontMat,
        lid: frontMat,
        bottom: backMat
      }
    });
    if (res && res.group) {
      boxGroup3d = res.group;
      panels3d = res.panels;
      if (typeof scene3d !== 'undefined' && scene3d) scene3d.add(boxGroup3d);
      return;
    }
  }

  // -------------------------------------------------------------
  // HIERARCHICAL FOLDING CARTON ORIGAMI HINGE GRAPH
  // Anchor: Front Panel at (0, 0, 0)
  // When foldAngle = 0°: all panels lie flat at Z = 0, matching 2D dieline!
  // When foldAngle = 90°: box folds up along creases to form a rigid 3D carton!
  // -------------------------------------------------------------
  const caliperMm = parseFloat(document.getElementById('kerfCaliperInput')?.value) || 0.45;
  const th = Math.max(0.24, Math.min(1.2, caliperMm * 0.72)); // 随基材厚度真实映射纸板厚度
  const tuckH = Math.round(bd * 0.45);
  // 物理叠层避让间隙：内折插舌/糊口/防尘翼均严格退入主面板内侧，彻底杜绝盒底与折叶 Z-Fighting 闪烁
  const inset = th * 1.48;
  const innerTh = th * 0.82;

  // 动态同步底部接触阴影位置与尺寸（精准居中于折叠盒底足迹正下方，绝不偏斜露角或穿插盒底）
  if (shadowMesh3d) {
    shadowMesh3d.visible = true;
    shadowMesh3d.position.set(0, -bh / 2 - th * 2.4, -bd / 2);
    shadowMesh3d.scale.set(bw * 1.95, bd * 2.25, 1);
  }

  // 1. FRONT PANEL (Center Anchor)
  const frontGeo = new THREE.BoxGeometry(bw, bh, th);
  panels3d.front = new THREE.Mesh(frontGeo, [insideMat, insideMat, insideMat, insideMat, frontMat, insideMat]);
  panels3d.front.position.set(0, 0, 0);
  panels3d.front.castShadow = true;
  panels3d.front.name = 'front';
  boxGroup3d.add(panels3d.front);

  // 2. LEFT WALL HINGE (at Front Panel's left crease line X = -bw/2)
  panels3d.leftHinge = new THREE.Group();
  panels3d.leftHinge.position.set(-bw / 2, 0, 0);

  const leftGeo = new THREE.BoxGeometry(bd, bh, th);
  panels3d.left = new THREE.Mesh(leftGeo, [insideMat, insideMat, insideMat, insideMat, leftMat, insideMat]);
  panels3d.left.position.set(-bd / 2, 0, 0);
  panels3d.left.castShadow = true;
  panels3d.left.name = 'left';
  panels3d.leftHinge.add(panels3d.left);

  // Glue Tab Hinge (向盒内退 inset，折至 90° 贴于背面内壁，绝不穿透背面)
  panels3d.glueHinge = new THREE.Group();
  panels3d.glueHinge.position.set(-(bd - inset), 0, 0);

  const glueGeo = new THREE.BoxGeometry(glueW, Math.max(4, bh - inset * 2.2), innerTh);
  panels3d.glue = new THREE.Mesh(glueGeo, insideMat);
  panels3d.glue.position.set(-glueW / 2, 0, 0);
  panels3d.glue.name = 'glue';
  panels3d.glueHinge.add(panels3d.glue);
  panels3d.leftHinge.add(panels3d.glueHinge);

  // Left Dust Flaps (向盒内退 inset，折至 90° 位于顶盖/底盖内侧，零 Z-Fighting)
  const dustGeo = new THREE.BoxGeometry(Math.max(4, bd * 0.86 - inset), bd * 0.44, innerTh);
  panels3d.leftDustTopHinge = new THREE.Group();
  panels3d.leftDustTopHinge.position.set(-bd / 2, bh / 2 - inset, 0);
  panels3d.leftDustTop = new THREE.Mesh(dustGeo, insideMat);
  panels3d.leftDustTop.position.set(0, bd * 0.22, 0);
  panels3d.leftDustTopHinge.add(panels3d.leftDustTop);
  panels3d.leftHinge.add(panels3d.leftDustTopHinge);

  panels3d.leftDustBottomHinge = new THREE.Group();
  panels3d.leftDustBottomHinge.position.set(-bd / 2, -bh / 2 + inset, 0);
  panels3d.leftDustBottom = new THREE.Mesh(dustGeo, insideMat);
  panels3d.leftDustBottom.position.set(0, -bd * 0.22, 0);
  panels3d.leftDustBottomHinge.add(panels3d.leftDustBottom);
  panels3d.leftHinge.add(panels3d.leftDustBottomHinge);

  boxGroup3d.add(panels3d.leftHinge);

  // 3. RIGHT WALL HINGE (at Front Panel's right crease line X = bw/2)
  panels3d.rightHinge = new THREE.Group();
  panels3d.rightHinge.position.set(bw / 2, 0, 0);

  const rightGeo = new THREE.BoxGeometry(bd, bh, th);
  panels3d.right = new THREE.Mesh(rightGeo, [insideMat, insideMat, insideMat, insideMat, rightMat, insideMat]);
  panels3d.right.position.set(bd / 2, 0, 0);
  panels3d.right.castShadow = true;
  panels3d.right.name = 'right';
  panels3d.rightHinge.add(panels3d.right);

  // Right Dust Flaps (内缩 inset 避让顶/底主盖)
  panels3d.rightDustTopHinge = new THREE.Group();
  panels3d.rightDustTopHinge.position.set(bd / 2, bh / 2 - inset, 0);
  panels3d.rightDustTop = new THREE.Mesh(dustGeo, insideMat);
  panels3d.rightDustTop.position.set(0, bd * 0.22, 0);
  panels3d.rightDustTopHinge.add(panels3d.rightDustTop);
  panels3d.rightHinge.add(panels3d.rightDustTopHinge);

  panels3d.rightDustBottomHinge = new THREE.Group();
  panels3d.rightDustBottomHinge.position.set(bd / 2, -bh / 2 + inset, 0);
  panels3d.rightDustBottom = new THREE.Mesh(dustGeo, insideMat);
  panels3d.rightDustBottom.position.set(0, -bd * 0.22, 0);
  panels3d.rightDustBottomHinge.add(panels3d.rightDustBottom);
  panels3d.rightHinge.add(panels3d.rightDustBottomHinge);

  // 4. BACK WALL HINGE (attached at Right Wall's right edge X = bd)
  panels3d.backHinge = new THREE.Group();
  panels3d.backHinge.position.set(bd, 0, 0);

  const backGeo = new THREE.BoxGeometry(bw, bh, th);
  panels3d.back = new THREE.Mesh(backGeo, [insideMat, insideMat, insideMat, insideMat, backMat, insideMat]);
  panels3d.back.position.set(bw / 2, 0, 0);
  panels3d.back.castShadow = true;
  panels3d.back.name = 'back';
  panels3d.backHinge.add(panels3d.back);

  // 5. BOTTOM LID HINGE (attached at Back Panel's bottom edge Y = -bh/2)
  panels3d.bottomLidHinge = new THREE.Group();
  panels3d.bottomLidHinge.position.set(bw / 2, -bh / 2, 0);

  const botLidGeo = new THREE.BoxGeometry(bw, bd, th);
  panels3d.bottom = new THREE.Mesh(botLidGeo, [insideMat, insideMat, insideMat, insideMat, bottomMat, insideMat]);
  panels3d.bottom.position.set(0, -bd / 2, 0);
  panels3d.bottom.castShadow = true;
  panels3d.bottom.name = 'bottom';
  panels3d.bottomLidHinge.add(panels3d.bottom);

  // Bottom Tuck Flap (核心修复：向内退 inset 并两侧收窄，折至 90° 稳插在正面内侧，彻底消除盒底正面花斑闪烁！)
  panels3d.bottomTuckHinge = new THREE.Group();
  panels3d.bottomTuckHinge.position.set(0, -(bd - inset), 0);
  const botTuckGeo = new THREE.BoxGeometry(Math.max(4, bw - inset * 2.4), tuckH, innerTh);
  panels3d.bottomTuck = new THREE.Mesh(botTuckGeo, insideMat);
  panels3d.bottomTuck.position.set(0, -tuckH / 2, 0);
  panels3d.bottomTuckHinge.add(panels3d.bottomTuck);
  panels3d.bottomLidHinge.add(panels3d.bottomTuckHinge);

  panels3d.backHinge.add(panels3d.bottomLidHinge);
  panels3d.rightHinge.add(panels3d.backHinge);
  boxGroup3d.add(panels3d.rightHinge);

  // 6. TOP LID HINGE (attached at Front Panel's top edge Y = bh/2)
  panels3d.topLidHinge = new THREE.Group();
  panels3d.topLidHinge.position.set(0, bh / 2, 0);

  const topLidGeo = new THREE.BoxGeometry(bw, bd, th);
  panels3d.top = new THREE.Mesh(topLidGeo, [insideMat, insideMat, insideMat, insideMat, topMat, insideMat]);
  panels3d.top.position.set(0, bd / 2, 0);
  panels3d.top.castShadow = true;
  panels3d.top.name = 'top';
  panels3d.topLidHinge.add(panels3d.top);

  // Top Tuck Flap (向内退 inset 并两侧收窄，折至 90° 稳插在背面内侧，杜绝背面顶部闪烁)
  panels3d.topTuckHinge = new THREE.Group();
  panels3d.topTuckHinge.position.set(0, bd - inset, 0);
  const topTuckGeo = new THREE.BoxGeometry(Math.max(4, bw - inset * 2.4), tuckH, innerTh);
  panels3d.topTuck = new THREE.Mesh(topTuckGeo, insideMat);
  panels3d.topTuck.position.set(0, tuckH / 2, 0);
  panels3d.topTuckHinge.add(panels3d.topTuck);
  panels3d.topLidHinge.add(panels3d.topTuckHinge);

  boxGroup3d.add(panels3d.topLidHinge);

  if (typeof scene3d !== 'undefined' && scene3d) scene3d.add(boxGroup3d);

  applyCartonFoldAngle(state.foldAngleDeg !== undefined ? state.foldAngleDeg : 90);
}

function applyCartonFoldAngle(angle) {
  /* 任意刀线通用折叠：全部 swing 铰链统一驱动（module_dxf_folder.js） */
  if (__pgFolderScene && __pgFolderScene.setFold) {
    __pgFolderScene.setFold(Math.max(0, Math.min(90, angle)));
    return;
  }
  const clamped = Math.max(0, Math.min(90, angle));
  const progress = clamped / 90.0;
  const rad90 = progress * (Math.PI / 2);

  if (typeof PackagingWorkbenchBoxes !== 'undefined' && (state.preset === 'fefco0427' || state.preset === 'rigid_box')) {
    PackagingWorkbenchBoxes.apply3DFoldAngle({ panels: panels3d, dims: getPresetDimensions() }, clamped);
    return;
  }

  if (!panels3d.leftHinge || !panels3d.rightHinge) return;

  // 1. Left wall folds back 90° around Y
  panels3d.leftHinge.rotation.y = -rad90;
  if (panels3d.glueHinge) panels3d.glueHinge.rotation.y = -rad90;

  // 2. Right wall folds back 90° around Y
  panels3d.rightHinge.rotation.y = rad90;
  // Back wall folds 90° relative to Right Wall (to close the tube at X = -bw/2, Z = -bd)
  if (panels3d.backHinge) panels3d.backHinge.rotation.y = rad90;

  // 3. Top lid folds back 90° around X
  if (panels3d.topLidHinge) panels3d.topLidHinge.rotation.x = -rad90;
  if (panels3d.topTuckHinge) panels3d.topTuckHinge.rotation.x = -rad90;

  // 4. Bottom lid folds forward 90° around X
  if (panels3d.bottomLidHinge) panels3d.bottomLidHinge.rotation.x = rad90;
  if (panels3d.bottomTuckHinge) panels3d.bottomTuckHinge.rotation.x = rad90;

  // 5. Dust flaps fold inward first
  const dustRad = progress * (Math.PI / 2);
  if (panels3d.leftDustTopHinge) panels3d.leftDustTopHinge.rotation.x = -dustRad;
  if (panels3d.leftDustBottomHinge) panels3d.leftDustBottomHinge.rotation.x = dustRad;
  if (panels3d.rightDustTopHinge) panels3d.rightDustTopHinge.rotation.x = -dustRad;
  if (panels3d.rightDustBottomHinge) panels3d.rightDustBottomHinge.rotation.x = dustRad;

  // 柔焦底部接触阴影随折叠角度平滑淡入（平铺 0° 时隐去，90° 成型时柔和托底）
  if (shadowMesh3d && shadowMesh3d.material) {
    shadowMesh3d.material.opacity = 0.08 + 0.77 * progress;
  }
}

function setFoldAngle(angle) {
  state.foldAngleDeg = angle;
  if (pipFoldSlider) pipFoldSlider.value = angle;
  const foldVal = document.getElementById('pipFoldValText');
  if (foldVal) foldVal.textContent = `${Math.round(angle)}°`;
  if (pipFoldAngleText) {
    pipFoldAngleText.textContent = `${Math.round(angle)}° (${Math.round(angle) === 90 ? '成型' : Math.round(angle) === 0 ? '平展' : '折叠中'})`;
  }
  applyCartonFoldAngle(angle);
}

let sync3dRafId = null;
function syncCanvasTo3DTexture() {
  if (sync3dRafId) cancelAnimationFrame(sync3dRafId);
  sync3dRafId = requestAnimationFrame(() => {
    sync3dRafId = null;
    updateAllFaceTextures();
  });
}

/* ----------------------------------------------------
 * Die-Cutting Kerf & Creasing Matrix Calculation Logic
 * ---------------------------------------------------- */
function updateDieCuttingKerfSpecs() {
  if (typeof PrintGuardCaliperEngine === 'undefined' || !PrintGuardCaliperEngine.DieCuttingKerfEngine) return;
  const bladeKey = document.getElementById('kerfBladeSelect')?.value || '2.0pt';
  const matType = document.getElementById('kerfMatSelect')?.value || 'cardboard';
  const caliperMm = parseFloat(document.getElementById('kerfCaliperInput')?.value) || 0.45;

  const res = PrintGuardCaliperEngine.DieCuttingKerfEngine.calculateSpecs({
    caliperMm,
    bladePtKey: bladeKey,
    materialType: matType,
    laserBeamMm: 0.20
  });

  const kw = document.getElementById('kerfTargetWidth');
  if (kw) kw.textContent = `${res.targetKerfMm.toFixed(3)} mm`;
  const co = document.getElementById('kerfCamOffset');
  if (co) co.textContent = `${res.camBeamOffsetMm.toFixed(3)} mm`;
  const ms = document.getElementById('kerfMatrixSpec');
  if (ms) ms.textContent = `${res.matrixDepthMm.toFixed(2)} × ${res.matrixWidthMm.toFixed(2)} mm`;
  const bd = document.getElementById('kerfBendDeduction');
  if (bd) bd.textContent = `${res.bendDeductionMm.toFixed(2)} mm`;
  const rec = document.getElementById('kerfRecommendation');
  if (rec) rec.textContent = res.recommendation;

  const specK = document.getElementById('specKFactorText');
  if (specK) specK.textContent = `${res.bendDeductionMm.toFixed(2)} mm (理论扣减)`;
}

const kerfBladeSelect = document.getElementById('kerfBladeSelect');
const kerfMatSelect = document.getElementById('kerfMatSelect');
const kerfCaliperInput = document.getElementById('kerfCaliperInput');
const btnRecalcKerf = document.getElementById('btnRecalcKerf');

if (kerfBladeSelect) kerfBladeSelect.addEventListener('change', updateDieCuttingKerfSpecs);
if (kerfMatSelect) kerfMatSelect.addEventListener('change', updateDieCuttingKerfSpecs);
if (kerfCaliperInput) kerfCaliperInput.addEventListener('input', updateDieCuttingKerfSpecs);
if (btnRecalcKerf) btnRecalcKerf.addEventListener('click', () => {
  updateDieCuttingKerfSpecs();
  showToast('已重新计算模切刀缝与 CITO 压痕底模规格');
});
updateDieCuttingKerfSpecs();

// PiP 3D Folding Slider
const pipFoldSlider = document.getElementById('pipFoldSlider');
const pipFoldAngleText = document.getElementById('pipFoldAngleText');
if (pipFoldSlider) {
  pipFoldSlider.addEventListener('input', (e) => {
    const angle = parseFloat(e.target.value);
    if (isAutoFolding) toggleAutoFoldAnimation();
    setFoldAngle(angle);
  });
}

// 3D Inspector: Docked (Right Inspector) <-> Floating Resizable PiP
const pip3dContainer = document.getElementById('pip3dContainer');
const pipHeader = document.getElementById('pip3dHeader') || document.querySelector('#pip3dContainer .h-9');
const workAreaSplitHost = document.getElementById('workAreaSplitHost');
const pip3dFooter = document.getElementById('pip3dFooter');
let isDraggingPip = false;
let pipDragOffset = { x: 0, y: 0 };
let pipResizeState = null;
let isPipMaximized = false;
let pipWasDockedBeforeMax = true;
let pipLastFloatRect = { w: 380, h: 300 };

function clampPipWithinParent() {
  if (!pip3dContainer || state.splitView || !pip3dContainer.style.left) return;
  const parent = pip3dContainer.offsetParent || workAreaSplitHost || document.body;
  const curLeft = parseFloat(pip3dContainer.style.left) || 0;
  const curTop = parseFloat(pip3dContainer.style.top) || 0;
  const minLeft = 6;
  const maxLeft = Math.max(minLeft, parent.clientWidth - pip3dContainer.offsetWidth - 6);
  const minTop = 6;
  const maxTop = Math.max(minTop, parent.clientHeight - pip3dContainer.offsetHeight - 6);
  pip3dContainer.style.left = `${Math.max(minLeft, Math.min(maxLeft, curLeft))}px`;
  pip3dContainer.style.top = `${Math.max(minTop, Math.min(maxTop, curTop))}px`;
}

let pipAnchor = null;
function capturePipAnchor() {
  if (state.splitView) return;
  pipAnchor = edgeAnchor(pip3dContainer, pip3dContainer.offsetParent || workAreaSplitHost || document.body);
}

if (pipHeader && pip3dContainer) {
  const startPipDrag = (clientX, clientY, target) => {
    if (state.splitView) return false;
    if (target && target.closest('button, select, input, a')) return false;

    isDraggingPip = true;
    pip3dContainer.style.transition = 'none';
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';
    pipHeader.style.cursor = 'grabbing';

    const pipRect = pip3dContainer.getBoundingClientRect();
    pipDragOffset = {
      x: clientX - pipRect.left,
      y: clientY - pipRect.top
    };
    return true;
  };

  const movePipDrag = (clientX, clientY) => {
    if (!isDraggingPip) return;
    const parent = pip3dContainer.offsetParent || workAreaSplitHost || document.body;
    const parentRect = parent.getBoundingClientRect();
    const parentOriginX = parentRect.left + (parent.clientLeft || 0);
    const parentOriginY = parentRect.top + (parent.clientTop || 0);

    const rawLeft = clientX - pipDragOffset.x - parentOriginX;
    const rawTop = clientY - pipDragOffset.y - parentOriginY;

    const minLeft = 6;
    const maxLeft = Math.max(minLeft, parent.clientWidth - pip3dContainer.offsetWidth - 6);
    const minTop = 6;
    const maxTop = Math.max(minTop, parent.clientHeight - pip3dContainer.offsetHeight - 6);

    pip3dContainer.style.bottom = 'auto';
    pip3dContainer.style.right = 'auto';
    pip3dContainer.style.left = `${Math.round(Math.max(minLeft, Math.min(maxLeft, rawLeft)))}px`;
    pip3dContainer.style.top = `${Math.round(Math.max(minTop, Math.min(maxTop, rawTop)))}px`;
  };

  const endPipDrag = () => {
    if (pipResizeState) {
      pipResizeState = null;
      pip3dContainer.style.transition = '';
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      if (!isPipMaximized) {
        pipLastFloatRect = { w: pip3dContainer.offsetWidth, h: pip3dContainer.offsetHeight };
      }
      clampPipWithinParent();
      capturePipAnchor();
      resize3DViewport();
    }
    if (!isDraggingPip) return;
    isDraggingPip = false;
    pip3dContainer.style.transition = '';
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    pipHeader.style.cursor = state.splitView ? '' : 'grab';
    capturePipAnchor();
  };

  pipHeader.addEventListener('mousedown', (e) => {
    if (startPipDrag(e.clientX, e.clientY, e.target)) {
      e.preventDefault();
    }
  });

  // 8-way Free Resize Handles (Active when 3D is Floating PiP)
  pip3dContainer.querySelectorAll('.pg-resize-handle').forEach(handle => {
    handle.addEventListener('mousedown', (e) => {
      if (state.splitView || state.pipMinimized || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const parent = pip3dContainer.offsetParent || workAreaSplitHost || document.body;
      const pr = parent.getBoundingClientRect();
      const r = pip3dContainer.getBoundingClientRect();
      pip3dContainer.style.transition = 'none';
      pip3dContainer.style.right = 'auto';
      pip3dContainer.style.bottom = 'auto';
      pip3dContainer.style.left = `${Math.round(r.left - pr.left)}px`;
      pip3dContainer.style.top = `${Math.round(r.top - pr.top)}px`;
      pipResizeState = {
        dir: handle.dataset.resize,
        startX: e.clientX,
        startY: e.clientY,
        startL: r.left - pr.left,
        startT: r.top - pr.top,
        startW: r.width,
        startH: r.height,
        parentW: parent.clientWidth,
        parentH: parent.clientHeight
      };
      document.body.style.userSelect = 'none';
    });
  });

  window.addEventListener('mousemove', (e) => {
    if (pipResizeState) {
      const s = pipResizeState;
      const dx = e.clientX - s.startX;
      const dy = e.clientY - s.startY;
      const minW = 300, minH = 230;
      const maxW = Math.max(minW, s.parentW - 12);
      const maxH = Math.max(minH, s.parentH - 12);
      let newL = s.startL, newT = s.startT, newW = s.startW, newH = s.startH;

      if (s.dir.includes('e')) {
        newW = Math.max(minW, Math.min(maxW - s.startL, s.startW + dx));
      }
      if (s.dir.includes('w')) {
        const proposedW = Math.max(minW, Math.min(s.startL + s.startW - 6, s.startW - dx));
        newL = s.startL + (s.startW - proposedW);
        newW = proposedW;
      }
      if (s.dir.includes('s')) {
        newH = Math.max(minH, Math.min(maxH - s.startT, s.startH + dy));
      }
      if (s.dir.includes('n')) {
        const proposedH = Math.max(minH, Math.min(s.startT + s.startH - 6, s.startH - dy));
        newT = s.startT + (s.startH - proposedH);
        newH = proposedH;
      }

      pip3dContainer.style.left = `${Math.round(Math.max(6, newL))}px`;
      pip3dContainer.style.top = `${Math.round(Math.max(6, newT))}px`;
      pip3dContainer.style.width = `${Math.round(newW)}px`;
      pip3dContainer.style.height = `${Math.round(newH)}px`;
      resize3DViewport();
      return;
    }
    if (isDraggingPip) {
      movePipDrag(e.clientX, e.clientY);
    }
  });

  window.addEventListener('mouseup', endPipDrag);

  pipHeader.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      const t = e.touches[0];
      if (startPipDrag(t.clientX, t.clientY, e.target)) e.preventDefault();
    }
  }, { passive: false });

  window.addEventListener('touchmove', (e) => {
    if (isDraggingPip && e.touches.length === 1) {
      const t = e.touches[0];
      movePipDrag(t.clientX, t.clientY);
      e.preventDefault();
    }
  }, { passive: false });

  window.addEventListener('touchend', endPipDrag);
  window.addEventListener('touchcancel', endPipDrag);
}

function resize3DViewport() {
  const container3d = document.getElementById('threeContainer');
  if (renderer3d && camera3d && container3d) {
    const w = container3d.clientWidth;
    const h = container3d.clientHeight;
    if (w > 0 && h > 0) {
      renderer3d.setSize(w, h);
      camera3d.aspect = w / h;
      camera3d.updateProjectionMatrix();
    }
  }
}

if (window.ResizeObserver) {
  window.addEventListener('load', () => {
    const container3dEl = document.getElementById('threeContainer');
    if (container3dEl) {
      let ro3dRaf = null;
      const ro3d = new ResizeObserver(() => {
        if (ro3dRaf) return;
        ro3dRaf = requestAnimationFrame(() => {
          ro3dRaf = null;
          resize3DViewport();
        });
      });
      ro3d.observe(container3dEl);
    }
  });
}

const togglePipMaxBtn = document.getElementById('togglePipMaxBtn');
const togglePipSizeBtn = document.getElementById('togglePipSizeBtn');

function set3DFloatingMode(floating, silent = false) {
  if (!pip3dAvailable) {
    if (!silent) showToast('3D 视图当前不可用。', 'warning');
    return;
  }
  state.splitView = !floating;
  const btnText = document.getElementById('splitViewBtnText');
  const splitBtn = document.getElementById('toggleSplitViewBtn');
  const pipSplitBtn = document.getElementById('togglePipSplitBtn');

  if (!floating) {
    // Dock into Right Inspector (Top Half)
    isPipMaximized = false;
    pip3dContainer.classList.remove('is-floating', 'glass-pip');
    pip3dContainer.classList.add('is-docked');
    pip3dContainer.style.left = '';
    pip3dContainer.style.top = '';
    pip3dContainer.style.right = '';
    pip3dContainer.style.bottom = '';
    pip3dContainer.style.width = '';
    pip3dContainer.style.height = state.pipMinimized ? '36px' : '';
    pip3dContainer.style.flex = state.pipMinimized ? '0 0 auto' : '';
    if (pipHeader) pipHeader.style.cursor = '';
    if (rightInspectorDock) {
      rightInspectorDock.insertBefore(pip3dContainer, rightInspectorDock.firstChild);
    }
    state.rightDockCollapsed = false;
    if (btnText) btnText.textContent = '3D 停靠';
    if (splitBtn) splitBtn.classList.add('is-active');
    if (pipSplitBtn) pipSplitBtn.title = '拆出为自由缩放浮窗 (快捷键: S)';
    if (togglePipMaxBtn) {
      togglePipMaxBtn.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"/></svg>`;
      togglePipMaxBtn.title = '放大全景检视 / 恢复';
    }
    if (!silent) showToast('3D 折叠视口已停靠至右侧栏（与 2D 刀模零遮挡并排）');
  } else {
    // Pop out as Floating Free-Resizable PiP over Work Area
    pip3dContainer.classList.remove('is-docked');
    pip3dContainer.classList.add('is-floating', 'glass-pip');
    if (workAreaSplitHost) workAreaSplitHost.appendChild(pip3dContainer);
    if (pipHeader) pipHeader.style.cursor = 'grab';
    const hostW = workAreaSplitHost ? workAreaSplitHost.clientWidth : window.innerWidth;
    const hostH = workAreaSplitHost ? workAreaSplitHost.clientHeight : window.innerHeight;
    const w = Math.min(pipLastFloatRect.w || 380, hostW - 24);
    const h = state.pipMinimized ? 36 : Math.min(pipLastFloatRect.h || 300, hostH - 24);
    pip3dContainer.style.flex = '';
    pip3dContainer.style.width = `${Math.round(w)}px`;
    pip3dContainer.style.height = `${Math.round(h)}px`;
    pip3dContainer.style.right = 'auto';
    pip3dContainer.style.bottom = 'auto';
    pip3dContainer.style.left = `${Math.max(12, Math.round(hostW - w - 16))}px`;
    pip3dContainer.style.top = `${Math.max(12, Math.round(hostH - h - 16))}px`;
    clampPipWithinParent();
    capturePipAnchor();
    if (btnText) btnText.textContent = '3D 浮窗';
    if (splitBtn) splitBtn.classList.remove('is-active');
    if (pipSplitBtn) pipSplitBtn.title = '停靠回右侧栏 (快捷键: S)';
    if (!silent) showToast('3D 视口已拆出为自由浮窗（支持拖动标题栏与拖拽边角缩放大小）');
  }

  syncRightDockVisibility();
  const syncSizes = () => {
    resizeCanvas();
    resize3DViewport();
    renderWorkbench();
  };
  syncSizes();
  setTimeout(syncSizes, 100);
  setTimeout(syncSizes, 280);
}

function toggleSplitView() {
  set3DFloatingMode(state.splitView);
}

if (togglePipMaxBtn) {
  togglePipMaxBtn.addEventListener('click', () => {
    if (!pip3dAvailable) return;
    isPipMaximized = !isPipMaximized;
    if (state.pipMinimized) {
      state.pipMinimized = false;
      const tc = document.getElementById('threeContainer');
      if (tc) tc.classList.remove('hidden');
      if (pip3dFooter) pip3dFooter.classList.remove('hidden');
      if (togglePipSizeBtn) togglePipSizeBtn.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>`;
    }
    if (isPipMaximized) {
      pipWasDockedBeforeMax = !!state.splitView;
      if (state.splitView) set3DFloatingMode(true, true);
      const hostW = workAreaSplitHost ? workAreaSplitHost.clientWidth : window.innerWidth;
      const hostH = workAreaSplitHost ? workAreaSplitHost.clientHeight : window.innerHeight;
      const maxW = Math.min(720, Math.round(hostW * 0.84));
      const maxH = Math.min(540, Math.round(hostH * 0.82));
      pip3dContainer.style.width = `${maxW}px`;
      pip3dContainer.style.height = `${maxH}px`;
      pip3dContainer.style.left = `${Math.max(10, Math.round((hostW - maxW) / 2))}px`;
      pip3dContainer.style.top = `${Math.max(10, Math.round((hostH - maxH) / 2))}px`;
      togglePipMaxBtn.innerHTML = `<svg class="w-3.5 h-3.5 text-sky-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>`;
      togglePipMaxBtn.title = '退出全景检视';
      showToast('已进入 3D 包装高清全景检视模式（边缘仍可拖拽缩放）');
    } else {
      if (pipWasDockedBeforeMax) {
        set3DFloatingMode(false, true);
      } else {
        pip3dContainer.style.width = `${pipLastFloatRect.w || 380}px`;
        pip3dContainer.style.height = `${pipLastFloatRect.h || 300}px`;
        clampPipWithinParent();
      }
      togglePipMaxBtn.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"/></svg>`;
      togglePipMaxBtn.title = '放大全景检视 / 恢复';
    }
    setTimeout(resize3DViewport, 80);
  });
}

// 3D Collapse / Expand Toggle (works in both Docked & Floating mode)
if (togglePipSizeBtn) {
  togglePipSizeBtn.addEventListener('click', () => {
    state.pipMinimized = !state.pipMinimized;
    const tc = document.getElementById('threeContainer');
    if (state.pipMinimized) {
      if (isPipMaximized) {
        isPipMaximized = false;
        if (togglePipMaxBtn) {
          togglePipMaxBtn.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"/></svg>`;
        }
      }
      if (tc) tc.classList.add('hidden');
      if (pip3dFooter) pip3dFooter.classList.add('hidden');
      pip3dContainer.style.height = '36px';
      if (state.splitView) pip3dContainer.style.flex = '0 0 auto';
      togglePipSizeBtn.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 15l7-7 7 7"/></svg>`;
    } else {
      if (tc) tc.classList.remove('hidden');
      if (pip3dFooter) pip3dFooter.classList.remove('hidden');
      if (state.splitView) {
        pip3dContainer.style.height = '';
        pip3dContainer.style.flex = '';
      } else {
        pip3dContainer.style.height = `${pipLastFloatRect.h || 300}px`;
        clampPipWithinParent();
      }
      togglePipSizeBtn.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>`;
      setTimeout(resize3DViewport, 80);
    }
  });
}

/* ----------------------------------------------------
 * Split View & Folding Studio Linkage Controls
 * ---------------------------------------------------- */
let isAutoFolding = false;
let autoFoldDirection = -1; // start by unfolding towards 0
let autoFoldSpeed = 0.8;
let autoFoldRafId = null;

function toggleAutoFoldAnimation() {
  isAutoFolding = !isAutoFolding;
  const playBtn = document.getElementById('btnFoldAutoPlay');
  if (isAutoFolding) {
    if (playBtn) {
      playBtn.innerHTML = `<svg class="w-2.5 h-2.5 text-amber-600" fill="currentColor" viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg><span>暂停</span>`;
      playBtn.className = 'px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-800 border border-amber-500/40 text-[10px] transition shrink-0 flex items-center gap-0.5 cursor-pointer';
    }
    function stepFold() {
      if (!isAutoFolding) return;
      let cur = state.foldAngleDeg;
      if (cur === undefined) cur = 90;
      cur += autoFoldDirection * autoFoldSpeed;
      if (cur <= 0) {
        cur = 0;
        autoFoldDirection = 1;
      } else if (cur >= 90) {
        cur = 90;
        autoFoldDirection = -1;
      }
      setFoldAngle(cur);
      autoFoldRafId = requestAnimationFrame(stepFold);
    }
    autoFoldRafId = requestAnimationFrame(stepFold);
    showToast('已开启 3D 动力学折叠/展开循环演示');
  } else {
    if (autoFoldRafId) cancelAnimationFrame(autoFoldRafId);
    if (playBtn) {
      playBtn.innerHTML = `<svg class="w-2.5 h-2.5 text-indigo-600" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg><span>演示</span>`;
      playBtn.className = 'px-1.5 py-0.5 rounded bg-indigo-500/12 hover:bg-indigo-500/22 text-indigo-700 border border-indigo-500/25 text-[10px] transition shrink-0 flex items-center gap-0.5 cursor-pointer';
    }
  }
}

// Floating 3D Face Info Badge Updater
function updateFaceInfoBadge(faceName) {
  const badge = document.getElementById('pipFaceInfoBadge');
  const badgeName = document.getElementById('pipFaceInfoName');
  const badgeDetail = document.getElementById('pipFaceInfoDetail');
  if (!badge || !badgeName || !badgeDetail) return;
  if (!faceName || faceName === 'all') {
    badge.classList.add('hidden');
    return;
  }
  const faceMeta = {
    front: { name: '【02 正面主视觉 FRONT】', detail: '81.3 × 140 mm | 四色+专金烫金' },
    back: { name: '【04 背面规格 BACK】', detail: '81.3 × 140 mm | EAN-13条码+FSC认证' },
    left: { name: '【01 左侧面 LEFT】', detail: '40.0 × 140 mm | 核心卖点参数' },
    right: { name: '【03 右侧面 RIGHT】', detail: '40.0 × 140 mm | 装箱清单内容' },
    top: { name: '【05 顶盖 TOP LID】', detail: '81.3 × 40.0 mm | 防伪撕拉易开结构' },
    bottom: { name: '【06 底插舌 BOTTOM】', detail: '81.3 × 40.0 mm | 回收标+出厂序列号' },
    glue: { name: '【糊口粘胶翼 GLUE】', detail: '15.0 × 140 mm | 糊盒机涂胶咬合区' }
  };
  const meta = faceMeta[faceName];
  if (meta) {
    badgeName.textContent = meta.name;
    badgeDetail.textContent = meta.detail;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

// Smooth Camera Tween to Focus Face
let cameraTweenRaf = null;
function tweenCameraTo(targetPos, targetLookAt, duration = 400) {
  if (!camera3d || !controls3d) return;
  if (cameraTweenRaf) cancelAnimationFrame(cameraTweenRaf);
  const startPos = camera3d.position.clone();
  const startTarget = controls3d.target.clone();
  const startTime = performance.now();

  function step(now) {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    const ease = 1 - Math.pow(1 - progress, 3);
    camera3d.position.lerpVectors(startPos, targetPos, ease);
    controls3d.target.lerpVectors(startTarget, targetLookAt, ease);
    controls3d.update();
    if (progress < 1) {
      cameraTweenRaf = requestAnimationFrame(step);
    } else {
      cameraTweenRaf = null;
    }
  }
  cameraTweenRaf = requestAnimationFrame(step);
}

// Smooth Fold Angle Tween
let foldTweenRaf = null;
function tweenFoldAngleTo(targetAngle, duration = 350) {
  if (isAutoFolding) toggleAutoFoldAnimation();
  if (foldTweenRaf) cancelAnimationFrame(foldTweenRaf);
  const startAngle = state.foldAngleDeg !== undefined ? state.foldAngleDeg : 90;
  const startTime = performance.now();

  function step(now) {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    const ease = 1 - Math.pow(1 - progress, 3);
    const cur = startAngle + (targetAngle - startAngle) * ease;
    setFoldAngle(cur);
    if (progress < 1) {
      foldTweenRaf = requestAnimationFrame(step);
    } else {
      foldTweenRaf = null;
    }
  }
  foldTweenRaf = requestAnimationFrame(step);
}

const toggleSplitViewBtn = document.getElementById('toggleSplitViewBtn');
if (toggleSplitViewBtn) toggleSplitViewBtn.addEventListener('click', toggleSplitView);

const togglePipSplitBtn = document.getElementById('togglePipSplitBtn');
if (togglePipSplitBtn) togglePipSplitBtn.addEventListener('click', toggleSplitView);

// Draggable Right Inspector Dock Width Resizer (2D Canvas <-> Right Dock)
const splitDragBar = document.getElementById('splitDragBar');
let isDraggingSplit = false;
let splitStartX = 0;
let splitStartDockWidth = 344;

if (splitDragBar && rightInspectorDock && workAreaSplitHost) {
  splitDragBar.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || rightInspectorDock.classList.contains('is-collapsed')) return;
    isDraggingSplit = true;
    splitStartX = e.clientX;
    splitStartDockWidth = rightInspectorDock.offsetWidth;
    splitDragBar.classList.add('is-dragging');
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDraggingSplit) return;
    const hostW = workAreaSplitHost.offsetWidth;
    const deltaX = e.clientX - splitStartX;
    const maxDockW = Math.max(360, Math.min(680, Math.floor(hostW * 0.58)));
    const newDockW = Math.max(280, Math.min(maxDockW, splitStartDockWidth - deltaX));
    rightInspectorDock.style.width = `${Math.round(newDockW)}px`;
    resizeCanvas();
    resize3DViewport();
  });

  window.addEventListener('mouseup', () => {
    if (isDraggingSplit) {
      isDraggingSplit = false;
      splitDragBar.classList.remove('is-dragging');
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      try { localStorage.setItem('pg.rightDockWidth', String(rightInspectorDock.offsetWidth)); } catch (eW) {}
      resizeCanvas();
      resize3DViewport();
    }
  });

  splitDragBar.addEventListener('dblclick', () => {
    const defW = window.innerWidth >= 1600 ? 380 : 344;
    rightInspectorDock.style.width = `${defW}px`;
    try { localStorage.setItem('pg.rightDockWidth', String(defW)); } catch (eW) {}
    resizeCanvas();
    resize3DViewport();
    showToast(`右侧检视栏宽度已恢复默认 (${defW}px)`);
  });
}

// Substrate & Surface Finishes Selector
const selectSubstrate = document.getElementById('selectSubstrate');
if (selectSubstrate) {
  selectSubstrate.addEventListener('change', (e) => {
    state.substrate = e.target.value;
    build3DBoxStructure();
    const names = {
      fbb: '高光白卡纸 (FBB) - 涂布光滑镜面高光',
      matte: '触感哑粉纸 (Matte) - 哑光触感膜漫反射',
      kraft: '本色牛皮纸 (Kraft) - 环保原色纤维质感',
      metallic: '银卡金箔纸 (Foil) - 镜面金属镭射反射'
    };
    showToast(`已应用【${names[state.substrate] || state.substrate}】物理基材仿真`);
  });
}

// 3D Hi-Res Snapshot Export (with studio light backdrop)
const btnExport3dShot = document.getElementById('btnExport3dShot');
if (btnExport3dShot) {
  btnExport3dShot.addEventListener('click', () => {
    if (!renderer3d || !scene3d || !camera3d) return;
    const prevBg = scene3d.background;
    scene3d.background = new THREE.Color(0xeef2f7);
    renderer3d.render(scene3d, camera3d);
    const dataUrl = renderer3d.domElement.toDataURL('image/png');
    scene3d.background = prevBg;
    renderer3d.render(scene3d, camera3d);
    const link = document.createElement('a');
    link.download = `PrintGuard_3D_Mockup_${Date.now()}.png`;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('📸 3D 包装高清效果图已成功导出 (PNG)！', 'success');
  });
}

// Quick Fold Preset Buttons with Smooth Lerp
const btnFold0 = document.getElementById('btnFold0');
if (btnFold0) {
  btnFold0.addEventListener('click', () => {
    tweenFoldAngleTo(0);
    showToast('已切换至 0° 完全平面展开图状态');
  });
}

const btnFold45 = document.getElementById('btnFold45');
if (btnFold45) {
  btnFold45.addEventListener('click', () => {
    tweenFoldAngleTo(45);
    showToast('已切换至 45° 半折折痕检视状态');
  });
}

const btnFold90 = document.getElementById('btnFold90');
if (btnFold90) {
  btnFold90.addEventListener('click', () => {
    tweenFoldAngleTo(90);
    showToast('已切换至 90° 完全闭合成型状态');
  });
}

const btnFoldAutoPlay = document.getElementById('btnFoldAutoPlay');
if (btnFoldAutoPlay) btnFoldAutoPlay.addEventListener('click', toggleAutoFoldAnimation);

// Face Linkage Pills with Smooth Camera Alignment
function highlightFace(face) {
  state.highlightedFace = (face === 'all' || state.highlightedFace === face) ? null : face;

  document.querySelectorAll('.face-pill-btn').forEach(b => {
    const isMatch = (state.highlightedFace === null && b.dataset.face === 'all') || (b.dataset.face === state.highlightedFace);
    if (isMatch) {
      b.className = 'face-pill-btn px-1.5 py-0.5 rounded bg-cadCyan text-black font-bold text-[9px] transition cursor-pointer';
    } else {
      b.className = 'face-pill-btn px-1.5 py-0.5 rounded bg-white/60 hover:bg-white text-slate-700 border border-brandBorder text-[9px] transition cursor-pointer';
    }
  });

  // Update 3D emissive highlights
  if (!pip3dAvailable) return; /* 3D 已降级：2D 按钮态已更新，跳过 emissive 与相机 tween */
  const faceMeshMap = {
    front: panels3d.front,
    back: panels3d.back,
    left: panels3d.left,
    right: panels3d.right,
    top: panels3d.top,
    bottom: panels3d.bottom
  };

  Object.entries(faceMeshMap).forEach(([fName, mesh]) => {
    if (!mesh) return;
    const isTarget = (state.highlightedFace === fName);
    if (Array.isArray(mesh.material)) {
      const m = mesh.material[4];
      if (m) {
        m.emissive = isTarget ? new THREE.Color(0x06b6d4) : new THREE.Color(0x000000);
        m.emissiveIntensity = isTarget ? 0.35 : 0;
      }
    } else if (mesh.material) {
      mesh.material.emissive = isTarget ? new THREE.Color(0x06b6d4) : new THREE.Color(0x000000);
      mesh.material.emissiveIntensity = isTarget ? 0.35 : 0;
    }
  });

  // Smooth Camera View Alignment
  const cameraViews = {
    all: { pos: new THREE.Vector3(35, 30, 95), target: new THREE.Vector3(0, 0, 0) },
    front: { pos: new THREE.Vector3(0, 0, 105), target: new THREE.Vector3(0, 0, 0) },
    back: { pos: new THREE.Vector3(0, 0, -105), target: new THREE.Vector3(0, 0, 0) },
    left: { pos: new THREE.Vector3(-105, 0, 0), target: new THREE.Vector3(0, 0, 0) },
    right: { pos: new THREE.Vector3(105, 0, 0), target: new THREE.Vector3(0, 0, 0) },
    top: { pos: new THREE.Vector3(0, 105, 0), target: new THREE.Vector3(0, 0, 0) },
    bottom: { pos: new THREE.Vector3(0, -105, 0), target: new THREE.Vector3(0, 0, 0) },
    glue: { pos: new THREE.Vector3(-95, 0, 30), target: new THREE.Vector3(-30, 0, 0) }
  };

  const view = cameraViews[state.highlightedFace || 'all'];
  if (view) tweenCameraTo(view.pos, view.target);

  updateFaceInfoBadge(state.highlightedFace);

  renderWorkbench();
  if (state.highlightedFace) {
    const nameMap = { front: '正面 (Front)', back: '背面 (Back)', left: '左侧 (Left)', right: '右侧 (Right)', top: '顶盖 (Top)', bottom: '底盖 (Bottom)', glue: '糊口 (Glue)' };
    showToast(`已联动聚焦: ${nameMap[state.highlightedFace] || state.highlightedFace}`, 'info');
  }
}

const facePillsContainer = document.getElementById('facePillsContainer');
if (facePillsContainer) {
  facePillsContainer.addEventListener('click', (e) => {
    const btn = e.target.closest('.face-pill-btn');
    if (btn && btn.dataset.face) {
      highlightFace(btn.dataset.face);
    }
  });
}


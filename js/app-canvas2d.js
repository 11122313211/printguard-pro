/* ====================================================================
 * PrintGuard Pro · 2D Parametric CAD, Master Sheet & Optical Loupe (js/app-canvas2d.js)
 * ==================================================================== */
/* ----------------------------------------------------
 * Parametric Packaging Dieline Box Specs
 * ---------------------------------------------------- */
function getPresetDimensions() {
  if (state.preset === 'custom_dxf' && state.customDxf) {
    const norm = state.customDxf.normalized || (state.customDxf.getNormalizedEntities ? state.customDxf.getNormalizedEntities({ origin: 'bottom-left', scaleToMm: true }) : null);
    const w = Math.max(120, Math.round(norm ? norm.widthMm : (state.customDxf.bounds ? state.customDxf.bounds.width : 360)));
    const h = Math.max(100, Math.round(norm ? norm.heightMm : (state.customDxf.bounds ? state.customDxf.bounds.height : 240)));
    return {
      type: 'custom_dxf',
      totalW: w,
      totalH: h,
      glueW: 0,
      panelW: Math.round(w * 0.4),
      panelH: Math.round(h * 0.6),
      flapH: Math.round(h * 0.2)
    };
  }
  if (typeof PackagingWorkbenchBoxes !== 'undefined') {
    if (state.preset === 'fefco0427' || state.preset === 'rigid_box') {
      return PackagingWorkbenchBoxes.getPresetDimensions(state.preset);
    }
  }
  switch (state.preset) {
    case 'fefco0427':
      return {
        type: 'fefco0427',
        totalW: 476,
        totalH: 480,
        glueW: 0,
        panelW: 220,
        panelH: 150,
        flapH: 60,
        L: 220, W: 150, H: 60, t: 2.0
      };
    case 'rigid_box':
      return {
        type: 'rigid_box',
        totalW: 591.5,
        totalH: 266,
        glueW: 15,
        panelW: 160,
        panelH: 110,
        flapH: 48,
        baseL: 160, baseW: 110, baseH: 48,
        lidL: 161.5, lidW: 111.5, lidH: 42,
        clearanceMm: 1.5, turnIn: 15,
        lidBlankW: 275.5, lidBlankH: 225.5,
        baseBlankW: 286, baseBlankH: 236, layoutGap: 35
      };
    case 'reverse_tuck':
      // 真实规格 70×40×110 mm (正面宽 70 · 侧面厚 40 · 盒高 110 · 粘口 15 · 顶底盖 40)，按 ~2.14 px/mm 统一映射 2D 与 3D
      return {
        type: 'reverse_tuck',
        glueW: 32,
        sideW: 86,
        frontW: 150,
        panelW: 150,
        panelH: 236,
        flapH: 86,
        totalW: 32 + 86 + 150 + 86 + 150, // 504
        totalH: 86 + 236 + 86             // 408
      };
    case 'drawer_sleeve':
      // 真实规格 85×38×120 mm
      return {
        type: 'drawer_sleeve',
        glueW: 30,
        sideW: 78,
        frontW: 170,
        panelW: 170,
        panelH: 240,
        flapH: 48,
        totalW: 30 + 78 + 170 + 78 + 170, // 526
        totalH: 48 + 240 + 48             // 336
      };
    case 'auto_lock':
      // 真实规格 80×50×110 mm
      return {
        type: 'auto_lock',
        glueW: 34,
        sideW: 100,
        frontW: 160,
        panelW: 160,
        panelH: 220,
        flapH: 92,
        totalW: 34 + 100 + 160 + 100 + 160, // 554
        totalH: 92 + 220 + 92               // 404
      };
    case 'label_roll':
      return {
        type: 'label_roll',
        totalW: 520,
        totalH: 320,
        labelW: 220,
        labelH: 260,
        radius: 18,
        gap: 20
      };
    default:
      return {
        type: 'reverse_tuck',
        glueW: 32, sideW: 86, frontW: 150, panelW: 150, panelH: 236, flapH: 86,
        totalW: 504, totalH: 408
      };
  }
}

/* ----------------------------------------------------
 * 统一物理面域注册表 (Single Source of Truth for 2D Dieline & 3D UV)
 * 返回各面板相对于展开图左上角 (0,0) 的精确矩形，2D 刀模/标注/命中 与 3D 贴图裁切共用
 * ---------------------------------------------------- */
function getBoxPanelLayout(dims) {
  if (!dims) dims = getPresetDimensions();
  if (dims.type === 'fefco0427') {
    const L = dims.L || 220, W = dims.W || 150, H = dims.H || 60;
    const sideW = dims.sideAssemblyW || 128;
    return {
      type: 'fefco0427',
      sheetW: dims.totalW,
      sheetH: dims.totalH,
      panels: {
        front:  { x: sideW, y: 0, w: L, h: H, label: '前插舌 TUCK' },
        top:    { x: sideW, y: H, w: L, h: W, label: '顶盖 TOP LID' },
        back:   { x: sideW, y: H + W, w: L, h: H, label: '后壁 REAR' },
        bottom: { x: sideW, y: H * 2 + W, w: L, h: W, label: '底板 BOTTOM' },
        left:   { x: 0, y: H * 2 + W, w: sideW, h: W, label: '左侧壁 LEFT' },
        right:  { x: sideW + L, y: H * 2 + W, w: sideW, h: W, label: '右侧壁 RIGHT' }
      }
    };
  }
  if (dims.type === 'rigid_box') {
    const lidH = dims.lidH || 42, turnIn = dims.turnIn || 15;
    const baseH = dims.baseH || 48, gap = dims.layoutGap || 35;
    const lidBlankW = dims.lidBlankW || 275.5;
    const lidX = 10 + lidH + turnIn, lidY = 10 + lidH + turnIn;
    const baseX = lidBlankW + gap + baseH + turnIn, baseY = 10 + baseH + turnIn;
    return {
      type: 'rigid_box',
      sheetW: dims.totalW,
      sheetH: dims.totalH,
      panels: {
        front:  { x: lidX, y: lidY, w: dims.lidL || 161.5, h: dims.lidW || 111.5, label: '天盖顶面 LID' },
        top:    { x: lidX, y: lidY, w: dims.lidL || 161.5, h: dims.lidW || 111.5, label: '天盖顶面 LID' },
        back:   { x: baseX, y: baseY, w: dims.baseL || 160, h: dims.baseW || 110, label: '地盒底面 BASE' },
        bottom: { x: baseX, y: baseY, w: dims.baseL || 160, h: dims.baseW || 110, label: '地盒底面 BASE' }
      }
    };
  }
  if (dims.type === 'label_roll') {
    const lx = (dims.totalW - dims.labelW * 2 - dims.gap) / 2;
    const ly = (dims.totalH - dims.labelH) / 2;
    return {
      type: 'label_roll',
      sheetW: dims.totalW,
      sheetH: dims.totalH,
      panels: {
        front: { x: lx, y: ly, w: dims.labelW, h: dims.labelH, label: '标签 #1' },
        back:  { x: lx + dims.labelW + dims.gap, y: ly, w: dims.labelW, h: dims.labelH, label: '标签 #2' }
      }
    };
  }
  if (dims.type === 'custom_dxf') {
    return {
      type: 'custom_dxf',
      sheetW: dims.totalW,
      sheetH: dims.totalH,
      panels: {
        front:  { x: 0, y: 0, w: dims.totalW, h: dims.totalH, label: 'DXF 全版刀模' },
        back:   { x: 0, y: 0, w: dims.totalW, h: dims.totalH, label: 'DXF 全版刀模' },
        left:   { x: 0, y: 0, w: dims.totalW, h: dims.totalH, label: 'DXF 全版刀模' },
        right:  { x: 0, y: 0, w: dims.totalW, h: dims.totalH, label: 'DXF 全版刀模' },
        top:    { x: 0, y: 0, w: dims.totalW, h: dims.totalH, label: 'DXF 全版刀模' },
        bottom: { x: 0, y: 0, w: dims.totalW, h: dims.totalH, label: 'DXF 全版刀模' }
      }
    };
  }

  // 标准四壁折叠纸盒（reverse_tuck / auto_lock / drawer_sleeve）
  const glueW = dims.glueW || 32;
  const sideW = dims.sideW || dims.panelW || 86;
  const frontW = dims.frontW || dims.panelW || 150;
  const panelH = dims.panelH || 236;
  const flapH = dims.flapH || sideW;
  const mainY = (dims.totalH - panelH) / 2;
  const xLeft = glueW;
  const xFront = xLeft + sideW;
  const xRight = xFront + frontW;
  const xBack = xRight + sideW;
  return {
    type: dims.type || 'reverse_tuck',
    sheetW: dims.totalW,
    sheetH: dims.totalH,
    mainY,
    bottomY: mainY + panelH,
    flapH,
    columns: [
      { key: 'left',  x: xLeft,  w: sideW },
      { key: 'front', x: xFront, w: frontW },
      { key: 'right', x: xRight, w: sideW },
      { key: 'back',  x: xBack,  w: frontW }
    ],
    panels: {
      glue:   { x: 0,      y: mainY,            w: glueW,  h: panelH, label: '糊口 GLUE' },
      left:   { x: xLeft,  y: mainY,            w: sideW,  h: panelH, label: '01 左侧面 LEFT' },
      front:  { x: xFront, y: mainY,            w: frontW, h: panelH, label: '02 正面 FRONT' },
      right:  { x: xRight, y: mainY,            w: sideW,  h: panelH, label: '03 右侧面 RIGHT' },
      back:   { x: xBack,  y: mainY,            w: frontW, h: panelH, label: '04 背面 BACK' },
      top:    { x: xFront, y: mainY - flapH,    w: frontW, h: flapH,  label: '05 顶盖 TOP' },
      bottom: { x: xBack,  y: mainY + panelH,   w: frontW, h: flapH,  label: '06 底盖 BOTTOM' }
    }
  };
}

/* ----------------------------------------------------
 * 2D Prepress CAD & Optics Render Core
 * ---------------------------------------------------- */
function renderWorkbench(options = {}) {
  const dpr = window.devicePixelRatio || 1;
  ctx.save();
  ctx.scale(dpr, dpr);

  const w = canvas.width / dpr;
  const h = canvas.height / dpr;

  // Light Glass Canvas Base: clear to transparency so the glass grid shows through
  ctx.clearRect(0, 0, w, h);

  // Apply Zoom & Pan Transformations
  ctx.save();
  ctx.translate(w / 2 + state.pan.x, h / 2 + state.pan.y);
  ctx.scale(state.zoom, state.zoom);

  const dims = getPresetDimensions();
  const originX = -dims.totalW / 2;
  const originY = -dims.totalH / 2;

  // White Packaging Cardboard Paper Stock with Soft Studio Paper Shadow
  const paperPad = 60;
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 8;
  ctx.fillRect(originX - paperPad, originY - paperPad, dims.totalW + paperPad * 2, dims.totalH + paperPad * 2);
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = 1;
  ctx.strokeRect(originX - paperPad, originY - paperPad, dims.totalW + paperPad * 2, dims.totalH + paperPad * 2);

  // 1. Color Control Elements & Registration Marks
  drawColorControlElements(originX, originY, dims.totalW, dims.totalH);

  // 2. Bleed Boundary Line (+3mm / +5mm)
  if (state.bleedMm > 0) {
    drawBleedOutline(originX, originY, dims, state.bleedMm * 3.5);
  }

  // 3. Packaging Graphic Artwork (CMYK + Misregistration + Trapping + Finishes)
  if (state.layers.artwork && state.activePlate !== 'cut') {
    drawPackagingArtwork(originX, originY, dims);
  }

  // 4. Glue Tab Knockout (糊盒粘口除墨区)
  drawGlueTabIndicator(originX, originY, dims);

  // 5. Crease Fold Lines (Cyan Dashed)
  if (state.layers.crease && (state.activePlate === 'all' || state.activePlate === 'cut')) {
    drawCreaseLines(originX, originY, dims);
  }

  // 6. CutContour Solid Dieline (Magenta Solid)
  if (state.layers.cut && (state.activePlate === 'all' || state.activePlate === 'cut')) {
    drawCutContourLines(originX, originY, dims);
  }

  // 7. CAD Dimension Annotation Lines
  if (state.layers.dims && state.activePlate === 'all') {
    drawEngineeringDimensions(originX, originY, dims);
  }

  // 8. Infrared TAC Total Area Coverage Heatmap Layer
  if (state.showTacHeatmap) {
    drawTacHeatmapOverlay(originX, originY, dims);
  }

  // 9. Dieline Semantic Engineering Panel Badges
  if (state.layers.dims || state.splitView || state.highlightedFace) {
    drawDielinePanelLabels(originX, originY, dims);
  }

  // 10. Interactive CAD Digital Caliper Measurement HUD Overlay
  if (window.caliperInstance) {
    window.caliperInstance.render(ctx);
  }

  ctx.restore(); // Restore Zoom & Pan
  ctx.restore(); // Restore DPR

  // Live update 3D PiP texture sync (skipped during pure 2D pan/zoom/caliper for 60fps+ performance)
  if (options.sync3D !== false) {
    syncCanvasTo3DTexture();
  }
}

function drawDielinePanelLabels(x, y, dims) {
  if (dims.type === 'label_roll') return;
  ctx.save();
  ctx.font = 'bold 9px JetBrains Mono, monospace';
  ctx.textAlign = 'center';

  if (dims.type === 'fefco0427') {
    const L = dims.L || 220;
    const W = dims.W || 150;
    const H = dims.H || 60;
    const sideW = dims.sideAssemblyW || 128;

    const labels = [
      { name: '顶盖 TOP LID', x: x + sideW + L / 2, y: y + H + 18, face: 'top' },
      { name: '底板 BOTTOM', x: x + sideW + L / 2, y: y + H * 2 + W + 18, face: 'bottom' },
      { name: '后壁 REAR', x: x + sideW + L / 2, y: y + H + W + 18, face: 'back' },
      { name: '前插舌 TUCK', x: x + sideW + L / 2, y: y + 16, face: 'front' },
      { name: '左双层自锁侧壁 LEFT', x: x + sideW / 2, y: y + H * 2 + W + 18, face: 'left' },
      { name: '右双层自锁侧壁 RIGHT', x: x + sideW + L + sideW / 2, y: y + H * 2 + W + 18, face: 'right' }
    ];

    labels.forEach(lb => {
      const isHighlight = (state.highlightedFace === lb.face);
      ctx.fillStyle = isHighlight ? '#06b6d4' : 'rgba(100, 116, 139, 0.7)';
      ctx.fillText(`[ ${lb.name} ]`, lb.x, lb.y);
    });
    ctx.restore();
    return;
  }

  if (dims.type === 'rigid_box') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.75)';
    ctx.fillText('[ 天盖展开 LID BLANK ]', x + (dims.lidBlankW || 275) / 2, y + 25);
    ctx.fillText('[ 地盒展开 BASE BLANK ]', x + (dims.lidBlankW || 275) + 35 + (dims.baseBlankW || 286) / 2, y + 25);
    ctx.restore();
    return;
  }

  const layout = getBoxPanelLayout(dims);
  if (layout.type === 'custom_dxf') {
    ctx.restore();
    return;
  }
  const pMap = layout.panels;
  const bleedOff = state.bleedMm > 0 ? state.bleedMm * 3.5 : 0;
  const dustHLeft = Math.min(layout.flapH * 0.58, pMap.left.w * 0.65);
  const dustHRight = Math.min(layout.flapH * 0.58, pMap.right.w * 0.65);
  // 精准错位轨道：每个面名落在各自净空白处，按当前出血值自动外移，彻底杜绝压在顶盖/出血线/尺寸线上
  const panels = [
    { name: '01 左侧', x: x + pMap.left.x + pMap.left.w / 2, y: y + pMap.left.y - dustHLeft - 6, face: 'left' },
    { name: '02 正面', x: x + pMap.front.x + pMap.front.w / 2, y: y + layout.bottomY + 13, face: 'front' },
    { name: '03 右侧', x: x + pMap.right.x + pMap.right.w / 2, y: y + pMap.right.y - dustHRight - 6, face: 'right' },
    { name: '04 背面', x: x + pMap.back.x + pMap.back.w / 2, y: y + pMap.back.y - 8, face: 'back' },
    { name: '05 顶盖', x: x + pMap.top.x + pMap.top.w / 2, y: y + pMap.top.y - bleedOff - 5, face: 'top' },
    { name: '06 底盖', x: x + pMap.bottom.x + pMap.bottom.w / 2, y: y + pMap.bottom.y + pMap.bottom.h + bleedOff + 10, face: 'bottom' }
  ];

  ctx.font = '600 8.5px Inter, -apple-system, sans-serif';
  panels.forEach(p => {
    const isHighlight = (state.highlightedFace === p.face);
    ctx.fillStyle = isHighlight ? '#0284c7' : 'rgba(100, 116, 139, 0.72)';
    ctx.fillText(p.name, p.x, p.y);
  });

  ctx.restore();
}

// Draw Press Color Bars & Registration Marks
function drawColorControlElements(x, y, w, h) {
  ctx.save();
  // Top Gripper Edge Label (12mm 咬口) — 居中舒展位于最顶部外轨
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 8.5px JetBrains Mono, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('◄ 印刷机咬口安全区 · GRIPPER MARGIN 12mm ►', x + w / 2, y - 38);

  // Color Control Strips (FOGRA39 测控条) — 置于底部外轨，不碰出血线和总宽尺寸线
  const barY = y + h + 44;
  const patchW = 14;
  const patchH = 7;
  const patches = [
    '#00aeef', '#0082b3', '#005a7d', // Cyan
    '#ec008c', '#b3006a', '#7d004a', // Magenta
    '#fff200', '#cfc400', '#968e00', // Yellow
    '#0f172a', '#475569', '#94a3b8', // Black
    '#d4af37', '#6366f1',             // Spot Foil & Spot UV
    '#334155', '#64748b', '#cbd5e1'   // Gray Balance
  ];
  const totalBarW = patches.length * (patchW + 2) - 2;
  const barStartX = x + (w - totalBarW) / 2;
  patches.forEach((col, idx) => {
    ctx.fillStyle = col;
    ctx.fillRect(barStartX + idx * (patchW + 2), barY, patchW, patchH);
  });

  // Registration Marks (精细十字套准线)
  drawCrossMark(x - 36, y - 36);
  drawCrossMark(x + w + 36, y - 36);
  drawCrossMark(x - 36, y + h + 36);
  drawCrossMark(x + w + 36, y + h + 36);
  ctx.restore();
}

function drawCrossMark(cx, cy) {
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.moveTo(cx - 9, cy);
  ctx.lineTo(cx + 9, cy);
  ctx.moveTo(cx, cy - 9);
  ctx.lineTo(cx, cy + 9);
  ctx.stroke();
}

function drawBleedOutline(x, y, dims, offset) {
  ctx.save();
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.72)';
  ctx.lineWidth = 0.9;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(x - offset, y - offset, dims.totalW + offset * 2, dims.totalH + offset * 2);
  ctx.fillStyle = '#059669';
  ctx.font = '500 8px JetBrains Mono, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`+${state.bleedMm.toFixed(1)}mm 出血`, x + dims.totalW + offset - 2, y - offset - 4);
  ctx.restore();
}

/* ----------------------------------------------------
 * Master Sheet Single-Source-of-Truth Render Engine
 * 所有 2D 印稿与 3D 6面贴图（及任意 DXF 整版 UV）均由同一离屏高精源画布派生，
 * 彻底消灭 2D 与 3D 内容/排版/比例不一致的问题。
 * ---------------------------------------------------- */
const MASTER_SCALE = 2.5;
const masterSheetCanvas = document.createElement('canvas');
const masterSheetCtx = masterSheetCanvas.getContext('2d');
let masterSheetLastLayout = null;

function getDrawImageWithTransform(mctx, imgOrCanvas, boxX, boxY, boxW, boxH) {
  const tr = state.artworkTransform || { scale: 1.0, offsetX: 0, offsetY: 0 };
  const sc = Math.max(0.25, Math.min(3.0, Number(tr.scale) || 1.0));
  const ox = Number(tr.offsetX) || 0;
  const oy = Number(tr.offsetY) || 0;
  const drawW = boxW * sc;
  const drawH = boxH * sc;
  const dx = boxX + (boxW - drawW) / 2 + ox;
  const dy = boxY + (boxH - drawH) / 2 + oy;
  mctx.drawImage(imgOrCanvas, dx, dy, drawW, drawH);
}

/* ----------------------------------------------------
 * 真实源文件 -> FOGRA39 CMYK 像素级软打样引擎（Web Worker 异步离屏计算 + file:// 同步兜底）
 * 解决：用户上传高分辨率真实 PDF/RGB 文件后，主线程零卡顿完成软打样与色域 ΔE₀₀ 统计
 * ---------------------------------------------------- */
let __pgPixelWorker = null;
let __pgPixelWorkerBroken = false;
let __pgPixelJobSeq = 0;
let __pgPixelInflightKey = null;
let __pgPixelActiveJobKey = null;

function getProofCacheKey(img) {
  if (!img) return '';
  return `${state.customImageName || ''}|${img.naturalWidth || img.width}x${img.naturalHeight || img.height}|${state.isTacFixed ? 'ucr' : 'std'}`;
}

function getPixelWorker() {
  if (__pgPixelWorkerBroken) return null;
  if (__pgPixelWorker) return __pgPixelWorker;
  if (typeof Worker !== 'function' || !/^https?:$/i.test(window.location.protocol)) {
    __pgPixelWorkerBroken = true;
    return null;
  }
  try {
    const w = new Worker('./js/worker-pixel.js');
    w.onmessage = (ev) => {
      const msg = ev.data || {};
      if (!msg.ok || msg.id !== __pgPixelJobSeq) return;
      if (msg.type === 'soft_proof' && msg.buffer) {
        const expectedKey = __pgPixelActiveJobKey;
        __pgPixelInflightKey = null;
        if (!state.customImage || getProofCacheKey(state.customImage) !== expectedKey) return;
        const cw = msg.width | 0;
        const ch = msg.height | 0;
        const proofCanvas = document.createElement('canvas');
        proofCanvas.width = cw;
        proofCanvas.height = ch;
        const pctx = proofCanvas.getContext('2d');
        pctx.putImageData(new ImageData(new Uint8ClampedArray(msg.buffer), cw, ch), 0, 0);
        state.customProofCache = {
          key: expectedKey,
          canvas: proofCanvas,
          avgDeltaE: Number(msg.avgDeltaE || 0),
          maxDeltaE: Number(msg.maxDeltaE || 0),
          outOfGamutPct: Number(msg.outOfGamutPct || 0),
          computedInWorker: true
        };
        if (typeof updateArtworkCardUI === 'function') updateArtworkCardUI();
        if (state.sourceColorMode === 'proof_cmyk') {
          if (typeof renderWorkbench === 'function') renderWorkbench();
          if (typeof syncCanvasTo3DTexture === 'function') syncCanvasTo3DTexture();
        }
        if (typeof refreshTruthAudit === 'function') refreshTruthAudit();
      }
    };
    w.onerror = () => {
      __pgPixelWorkerBroken = true;
      __pgPixelWorker = null;
      __pgPixelInflightKey = null;
    };
    __pgPixelWorker = w;
    return w;
  } catch (err) {
    __pgPixelWorkerBroken = true;
    return null;
  }
}

function requestSoftProofInWorker(img) {
  if (!img) return false;
  const cacheKey = getProofCacheKey(img);
  if (state.customProofCache && state.customProofCache.key === cacheKey && state.customProofCache.canvas) {
    return true;
  }
  if (__pgPixelInflightKey === cacheKey) return true;
  const worker = getPixelWorker();
  if (!worker) return false;
  try {
    const maxDim = 960;
    const natW = img.naturalWidth || img.width || 600;
    const natH = img.naturalHeight || img.height || 600;
    const sc = Math.min(1, maxDim / Math.max(natW, natH));
    const cw = Math.max(16, Math.round(natW * sc));
    const ch = Math.max(16, Math.round(natH * sc));
    const tmp = document.createElement('canvas');
    tmp.width = cw;
    tmp.height = ch;
    const tctx = tmp.getContext('2d');
    tctx.drawImage(img, 0, 0, cw, ch);
    const imgData = tctx.getImageData(0, 0, cw, ch);
    const jobId = ++__pgPixelJobSeq;
    __pgPixelInflightKey = cacheKey;
    __pgPixelActiveJobKey = cacheKey;
    worker.postMessage({
      id: jobId,
      type: 'soft_proof',
      width: cw,
      height: ch,
      gcr: state.isTacFixed ? 0.88 : 0.65,
      isTacFixed: !!state.isTacFixed,
      buffer: imgData.data.buffer
    }, [imgData.data.buffer]);
    return true;
  } catch (err) {
    __pgPixelInflightKey = null;
    return false;
  }
}

function getRealFileProofCanvas(img) {
  if (!img) return null;
  const cacheKey = getProofCacheKey(img);
  if (state.customProofCache && state.customProofCache.key === cacheKey && state.customProofCache.canvas) {
    return state.customProofCache;
  }
  const maxDim = 960;
  const natW = img.naturalWidth || img.width || 600;
  const natH = img.naturalHeight || img.height || 600;
  const sc = Math.min(1, maxDim / Math.max(natW, natH));
  const cw = Math.max(16, Math.round(natW * sc));
  const ch = Math.max(16, Math.round(natH * sc));

  const proofCanvas = document.createElement('canvas');
  proofCanvas.width = cw;
  proofCanvas.height = ch;
  const pctx = proofCanvas.getContext('2d');
  pctx.drawImage(img, 0, 0, cw, ch);

  let avgDeltaE = 0, maxDeltaE = 0, outOfGamutPct = 0;
  try {
    const imgData = pctx.getImageData(0, 0, cw, ch);
    const data = imgData.data;
    const hasEngine = (typeof PrintGuardColor !== 'undefined' && typeof PrintGuardColor.srgbToCmyk === 'function' && typeof PrintGuardColor.cmykToSrgb === 'function');
    const gcr = state.isTacFixed ? 0.88 : 0.65;
    let sampleCount = 0, deSum = 0, oogCount = 0;
    const stepSample = Math.max(1, Math.floor((cw * ch) / 1600));

    for (let i = 0, pxIdx = 0; i < data.length; i += 4, pxIdx++) {
      if (data[i + 3] < 8) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      let pr = r, pg = g, pb = b;
      if (hasEngine) {
        const cmyk = PrintGuardColor.srgbToCmyk({ r, g, b }, { gcr });
        // 若开启 UCR 控墨，压制总墨量 <= 280%（注意：cmyk.c/m/y/k 为 0~1，cmyk.tac 为 0~400 整数百分比）
        const totalInk = cmyk.c + cmyk.m + cmyk.y + cmyk.k;
        if (state.isTacFixed && totalInk > 2.8) {
          const ratio = 2.8 / totalInk;
          cmyk.c *= ratio; cmyk.m *= ratio; cmyk.y *= ratio; cmyk.k = Math.min(1, cmyk.k * 1.05);
        }
        const rgbOut = PrintGuardColor.cmykToSrgb(cmyk);
        pr = Math.max(0, Math.min(255, Math.round(rgbOut.r)));
        pg = Math.max(0, Math.min(255, Math.round(rgbOut.g)));
        pb = Math.max(0, Math.min(255, Math.round(rgbOut.b)));
        if (pxIdx % stepSample === 0 && typeof PrintGuardColor.srgbToLab === 'function' && typeof PrintGuardColor.ciede2000 === 'function') {
          const labSrc = PrintGuardColor.srgbToLab({ r, g, b }, 'D50');
          const labPrf = PrintGuardColor.srgbToLab({ r: pr, g: pg, b: pb }, 'D50');
          const de = PrintGuardColor.ciede2000(labSrc, labPrf);
          deSum += de;
          if (de > maxDeltaE) maxDeltaE = de;
          if (de > 2.5) oogCount++;
          sampleCount++;
        }
      }
      data[i] = pr;
      data[i + 1] = pg;
      data[i + 2] = pb;
    }
    pctx.putImageData(imgData, 0, 0);
    if (sampleCount > 0) {
      avgDeltaE = deSum / sampleCount;
      outOfGamutPct = (oogCount / sampleCount) * 100;
    }
  } catch (eProof) {
    console.warn('[PrintGuard] CMYK 软打样像素处理降级:', eProof);
  }

  const result = { key: cacheKey, canvas: proofCanvas, avgDeltaE, maxDeltaE, outOfGamutPct };
  state.customProofCache = result;
  return result;
}

function renderMasterSheet(dims) {
  if (!dims) dims = getPresetDimensions();
  const layout = getBoxPanelLayout(dims);
  masterSheetLastLayout = layout;

  const sheetW = Math.max(100, layout.sheetW || dims.totalW || 504);
  const sheetH = Math.max(100, layout.sheetH || dims.totalH || 408);
  const targetW = Math.round(sheetW * MASTER_SCALE);
  const targetH = Math.round(sheetH * MASTER_SCALE);
  if (masterSheetCanvas.width !== targetW || masterSheetCanvas.height !== targetH) {
    masterSheetCanvas.width = targetW;
    masterSheetCanvas.height = targetH;
  }

  const mctx = masterSheetCtx;
  const plate = state.activePlate;
  const isMono = state.isPlateMonochrome;
  const misregPx = state.misregistrationMm * 14;
  const trapOffsetPx = (state.trapMode === 'normal') ? 1.2 : (state.trapMode === 'heavy' ? 2.2 : 0);

  mctx.save();
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.clearRect(0, 0, targetW, targetH);
  // 承印纸张本色底
  mctx.fillStyle = isMono ? '#f1f5f9' : '#ffffff';
  mctx.fillRect(0, 0, targetW, targetH);
  mctx.scale(MASTER_SCALE, MASTER_SCALE);

  // ========== 分支 A：真实用户文件模式（零假演示叠加，1:1 源文件原色或 FOGRA39 软打样） ==========
  if (state.customImage) {
    const fitMode = (dims.type === 'custom_dxf') ? 'full_sheet' : (state.artworkFitMode || 'full_sheet');
    let compositeImg = state.customImage;
    if (plate === 'all' && state.sourceColorMode === 'proof_cmyk') {
      const ck = getProofCacheKey(state.customImage);
      if (state.customProofCache && state.customProofCache.key === ck && state.customProofCache.canvas) {
        compositeImg = state.customProofCache.canvas;
      } else if (!requestSoftProofInWorker(state.customImage)) {
        const proofRes = getRealFileProofCanvas(state.customImage);
        if (proofRes && proofRes.canvas) compositeImg = proofRes.canvas;
      }
    }
    const sourceImg = (plate === 'c' || plate === 'm' || plate === 'y' || plate === 'k')
      ? (getActiveSeparationPlate(plate, isMono) || compositeImg)
      : compositeImg;

    if (plate === 'foil' || plate === 'uv') {
      // 专色隔离视图：真实文件暂无独立专色通道，保持洁净底纸提示
      mctx.fillStyle = isMono ? '#f1f5f9' : '#ffffff';
      mctx.fillRect(0, 0, sheetW, sheetH);
    } else if (dims.type === 'label_roll') {
      const p1 = layout.panels.front;
      const p2 = layout.panels.back;
      [p1, p2].forEach(p => {
        if (!p) return;
        mctx.save();
        roundRect(mctx, p.x, p.y, p.w, p.h, dims.radius || 18);
        mctx.clip();
        getDrawImageWithTransform(mctx, sourceImg, p.x, p.y, p.w, p.h);
        mctx.restore();
      });
    } else if (fitMode === 'front_only' && layout.panels && layout.panels.front) {
      const fp = layout.panels.front;
      mctx.save();
      mctx.beginPath();
      mctx.rect(fp.x, fp.y, fp.w, fp.h);
      mctx.clip();
      getDrawImageWithTransform(mctx, sourceImg, fp.x, fp.y, fp.w, fp.h);
      mctx.restore();
    } else {
      // 默认 full_sheet：整版展开图严格套合刀模外框，各面直接按物理坐标裁切到 3D
      mctx.save();
      mctx.beginPath();
      mctx.rect(0, 0, sheetW, sheetH);
      mctx.clip();
      getDrawImageWithTransform(mctx, sourceImg, 0, 0, sheetW, sheetH);
      mctx.restore();
    }

    // 粘口除墨留白（已除墨时物理覆盖粘口白底）
    if (state.isGlueCleaned && layout.panels && layout.panels.glue && layout.panels.glue.w > 0) {
      const gp = layout.panels.glue;
      mctx.fillStyle = isMono ? '#f1f5f9' : '#ffffff';
      mctx.fillRect(gp.x, gp.y, gp.w, gp.h);
    }

    mctx.restore();
    return masterSheetCanvas;
  }

  // ========== 分支 B：内置规范物理样板（严格按面 clip 防越界，2D = 3D 完全同源） ==========
  if (dims.type === 'label_roll') {
    const p1 = layout.panels.front;
    const p2 = layout.panels.back;
    [p1, p2].forEach(p => {
      if (!p) return;
      mctx.save();
      roundRect(mctx, p.x, p.y, p.w, p.h, dims.radius || 18);
      mctx.clip();
      if (plate === 'all') {
        mctx.fillStyle = '#0284c7';
        mctx.fillRect(p.x, p.y, p.w, p.h);
        mctx.fillStyle = '#ffffff';
        mctx.font = 'bold 14px sans-serif';
        mctx.textAlign = 'center';
        mctx.fillText('ORGANIC TEA 精萃冷泡', p.x + p.w / 2, p.y + 56);
        mctx.font = '10px monospace';
        mctx.fillText('净含量: 500mL · 冷藏即饮', p.x + p.w / 2, p.y + 76);
      } else if (plate === 'c' || plate === 'm' || plate === 'y' || plate === 'k') {
        const sep = getActiveSeparationPlate(plate, isMono);
        if (sep) mctx.drawImage(sep, p.x, p.y, p.w, p.h);
      }
      if (plate === 'all' || plate === 'foil') {
        mctx.fillStyle = (plate === 'foil' && isMono) ? '#222222' : '#f59e0b';
        mctx.fillRect(p.x + 18, p.y + 98, p.w - 36, 16);
        mctx.fillStyle = '#ffffff';
        mctx.font = 'bold 8.5px sans-serif';
        mctx.textAlign = 'center';
        mctx.fillText('PREMIUM BOTANICAL EXTRACT', p.x + p.w / 2, p.y + 109);
      }
      if (plate === 'all' || plate === 'k') {
        drawSimulatedBarcode(p.x + 28, p.y + 140, p.w - 56, 42, isMono, mctx);
      }
      mctx.restore();
    });
    mctx.restore();
    return masterSheetCanvas;
  }

  const pMap = layout.panels || {};

  // 统一高端品牌色系（AURA STUDIO 旗舰声学包装：黑曜石午夜蓝 + 香槟金 + 钛银参数带 + 象牙白背面）
  const sansFont = "'Inter', 'PingFang SC', 'Microsoft YaHei', sans-serif";
  const monoFont = "'JetBrains Mono', 'Consolas', monospace";
  const darkTop = state.isRgbFixed ? '#101b2e' : '#0a1026';
  const darkMid = state.isRgbFixed ? '#152e46' : '#152252';
  const darkBot = state.isRgbFixed ? '#193b52' : '#1d2f6f';
  const auraGlow = state.isRgbFixed ? 'rgba(38, 114, 152, 0.42)' : 'rgba(59, 102, 246, 0.56)';
  const goldMain = '#d4af37';
  const goldLight = '#ecd38c';
  const goldLine = 'rgba(212, 175, 55, 0.36)';

  // 1) 正面主视觉 (Front) — 黑曜石声学主画面 + 香槟金烫金徽标 + 钛银高对比度 K100 参数带
  if (pMap.front) {
    const fp = pMap.front;
    const heroH = fp.h * 0.74;
    const bandY = fp.y + heroH;
    const bandH = fp.h - heroH;
    const cx = fp.x + fp.w / 2;
    const cy = fp.y + fp.h * 0.33;
    const rBase = Math.min(fp.w, fp.h) * 0.21;

    mctx.save();
    mctx.beginPath();
    mctx.rect(fp.x, fp.y, fp.w, fp.h);
    mctx.clip();

    if (plate === 'all') {
      // 上半区：深邃黑曜石午夜蓝渐变 + 径向声学辉光
      const grad = mctx.createLinearGradient(fp.x, fp.y, fp.x + fp.w * 0.35, bandY);
      grad.addColorStop(0, darkTop);
      grad.addColorStop(0.55, darkMid);
      grad.addColorStop(1, darkBot);
      mctx.fillStyle = grad;
      mctx.fillRect(fp.x, fp.y, fp.w, heroH);

      const halo = mctx.createRadialGradient(cx, cy, rBase * 0.15, cx, cy, rBase * 2.1);
      halo.addColorStop(0, auraGlow);
      halo.addColorStop(0.6, 'rgba(30, 58, 138, 0.14)');
      halo.addColorStop(1, 'rgba(10, 16, 38, 0)');
      mctx.fillStyle = halo;
      mctx.fillRect(fp.x, fp.y, fp.w, heroH);

      // 精细外框装饰线
      mctx.strokeStyle = 'rgba(212, 175, 55, 0.22)';
      mctx.lineWidth = 0.6;
      mctx.strokeRect(fp.x + 6.5, fp.y + 6.5, fp.w - 13, heroH - 13);

      // 顶部眉标：AURA · STUDIO
      mctx.fillStyle = goldLight;
      mctx.textAlign = 'center';
      mctx.font = `600 5.6px ${monoFont}`;
      mctx.fillText('A U R A  ·  A C O U S T I C S', cx, fp.y + 20);
      mctx.strokeStyle = goldLine;
      mctx.lineWidth = 0.6;
      mctx.beginPath();
      mctx.moveTo(cx - 22, fp.y + 25);
      mctx.lineTo(cx + 22, fp.y + 25);
      mctx.stroke();

      // 精密同心声学振膜几何徽标
      [1.24, 1.0, 0.74].forEach((mul, idx) => {
        mctx.strokeStyle = idx === 1 ? 'rgba(236, 211, 140, 0.52)' : 'rgba(255, 255, 255, 0.18)';
        mctx.lineWidth = idx === 1 ? 0.9 : 0.6;
        mctx.beginPath();
        mctx.arc(cx, cy, rBase * mul, 0, Math.PI * 2);
        mctx.stroke();
      });

      // 12 刻度精密声学仪表微标
      mctx.strokeStyle = 'rgba(236, 211, 140, 0.38)';
      mctx.lineWidth = 0.6;
      for (let t = 0; t < 12; t++) {
        const ang = (t / 12) * Math.PI * 2;
        const r1 = rBase * 1.12;
        const r2 = rBase * 1.24;
        mctx.beginPath();
        mctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        mctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
        mctx.stroke();
      }

      // 极简头戴声学腔体矢量图标
      mctx.strokeStyle = '#ffffff';
      mctx.lineWidth = 1.6;
      mctx.beginPath();
      mctx.arc(cx, cy + 1, rBase * 0.44, Math.PI * 1.08, Math.PI * 1.92);
      mctx.stroke();
      mctx.fillStyle = '#ffffff';
      roundRect(mctx, cx - rBase * 0.52, cy - 1, 4.2, 11.5, 2);
      mctx.fill();
      roundRect(mctx, cx + rBase * 0.52 - 4.2, cy - 1, 4.2, 11.5, 2);
      mctx.fill();
      // 中心声波竖条
      mctx.fillStyle = goldLight;
      [-5, 0, 5].forEach((dx, idx) => {
        const bh = idx === 1 ? 9 : 5;
        roundRect(mctx, cx + dx - 0.9, cy + 4.5 - bh / 2, 1.8, bh, 0.9);
        mctx.fill();
      });

      // 主标题字标
      const titlePx = Math.max(10.5, Math.min(13.2, fp.w * 0.086));
      mctx.fillStyle = '#ffffff';
      mctx.textAlign = 'center';
      mctx.font = `700 ${titlePx.toFixed(1)}px ${sansFont}`;
      mctx.fillText('AUDIO ELITE', cx, fp.y + fp.h * 0.555);
      mctx.fillStyle = '#cbd5e1';
      mctx.font = `500 ${Math.max(5.8, titlePx * 0.48).toFixed(1)}px ${monoFont}`;
      mctx.fillText('WIRELESS STUDIO ANC · MK II', cx, fp.y + fp.h * 0.605);

      // 下半区：拉丝钛银技术参数带（K100 黑字高对比清晰可读，同时露白/陷印光学缺陷极易检视）
      const bandGrad = mctx.createLinearGradient(fp.x, bandY, fp.x + fp.w, fp.y + fp.h);
      bandGrad.addColorStop(0, '#c8d2df');
      bandGrad.addColorStop(0.5, '#dde4ee');
      bandGrad.addColorStop(1, '#bcc8d8');
      mctx.fillStyle = bandGrad;
      mctx.fillRect(fp.x, bandY, fp.w, bandH);

      // 香槟金水平分割线（与左/右侧面 74% 处齐平，3D 折叠环绕连贯）
      mctx.fillStyle = goldMain;
      mctx.fillRect(fp.x, bandY - 0.8, fp.w, 1.4);
    } else if (plate === 'c' || plate === 'm' || plate === 'y' || plate === 'k') {
      const sepCanvas = getActiveSeparationPlate(plate, isMono);
      if (sepCanvas) mctx.drawImage(sepCanvas, fp.x, fp.y, fp.w, fp.h);
    }

    // 局部 UV 光油环（精密同心高光环）
    if (plate === 'all' || plate === 'uv') {
      const rOut = rBase * 1.07;
      const rIn = rBase * 0.97;
      mctx.fillStyle = (plate === 'uv') ? (isMono ? '#333333' : '#6366f1') : 'rgba(255, 255, 255, 0.24)';
      mctx.beginPath();
      mctx.arc(cx, cy, rOut, 0, Math.PI * 2);
      mctx.arc(cx, cy, rIn, 0, Math.PI * 2, true);
      mctx.fill();
    }

    // 烫金专色徽标（精致香槟金线框铭牌）
    if (plate === 'all' || plate === 'foil') {
      const badgeW = Math.min(fp.w - 24, 108);
      const badgeH = 14;
      const badgeX = cx - badgeW / 2;
      const badgeY = fp.y + fp.h * 0.642;
      const foilStroke = (plate === 'foil' && isMono) ? '#222222' : goldMain;
      const foilText = (plate === 'foil' && isMono) ? '#111111' : goldLight;
      mctx.fillStyle = (plate === 'foil' && isMono) ? 'rgba(34,34,34,0.08)' : 'rgba(212, 175, 55, 0.12)';
      roundRect(mctx, badgeX, badgeY, badgeW, badgeH, 7);
      mctx.fill();
      mctx.strokeStyle = foilStroke;
      mctx.lineWidth = 0.8;
      roundRect(mctx, badgeX, badgeY, badgeW, badgeH, 7);
      mctx.stroke();

      mctx.fillStyle = foilText;
      mctx.font = `700 6.2px ${monoFont}`;
      mctx.textAlign = 'center';
      mctx.fillText('◆ 2026 RED DOT AWARD ◆', cx, badgeY + 9.2);
    }

    // K100 纯黑参数文字（位于拉丝钛银参数带内：清晰高级 + 真实支持套印露白 / 陷印 / 直压）
    const textX = cx;
    const specPx = Math.max(6.8, Math.min(7.8, fp.w * 0.052));
    const lineGap = specPx * 1.65;
    const textY = bandY + 18;
    const lines = [
      '型号 EA-9800 · 额定功率 20W',
      '执行标准 GB/T 14471-2013',
      '40mm 镀钛振膜动圈单元'
    ];

    if (plate === 'all' || plate === 'k') {
      mctx.textAlign = 'center';
      mctx.font = `600 ${specPx.toFixed(1)}px ${sansFont}`;
      const isKnockout = !state.isOverprintBlack;
      const willFlashWhite = isKnockout && misregPx > 0.5 && state.trapMode === 'none' && plate === 'all';
      if (willFlashWhite) {
        mctx.fillStyle = '#ffffff';
        lines.forEach((ln, i) => mctx.fillText(ln, textX, textY + i * lineGap));
        mctx.fillStyle = isMono ? '#000000' : '#0f172a';
        lines.forEach((ln, i) => mctx.fillText(ln, textX + misregPx, textY + i * lineGap));
      } else if (isKnockout && trapOffsetPx > 0 && plate === 'all') {
        mctx.fillStyle = 'rgba(2, 132, 199, 0.45)';
        lines.forEach((ln, i) => mctx.fillText(ln, textX, textY + i * lineGap));
        mctx.fillStyle = isMono ? '#000000' : '#0a0e17';
        const shiftX = Math.min(misregPx, trapOffsetPx);
        lines.forEach((ln, i) => mctx.fillText(ln, textX + shiftX, textY + i * lineGap));
      } else {
        mctx.fillStyle = isMono ? '#000000' : '#0f172a';
        const drawShift = (plate === 'k' && misregPx > 0.5) ? misregPx : 0;
        lines.forEach((ln, i) => mctx.fillText(ln, textX + drawShift, textY + i * lineGap));
      }
    }
    // CMY 单色版镂空掏白孔仿真
    if (!state.isOverprintBlack && (plate === 'c' || plate === 'm' || plate === 'y')) {
      mctx.textAlign = 'center';
      mctx.font = `600 ${specPx.toFixed(1)}px ${sansFont}`;
      mctx.fillStyle = isMono ? '#f1f5f9' : '#ffffff';
      lines.forEach((ln, i) => mctx.fillText(ln, textX, textY + i * lineGap));
    }

    mctx.restore();
  }

  // 2) 左侧面 (Left) — 瑞士网格黑曜石声学参数面（与正面 74% 香槟金腰线齐平）
  if (pMap.left && (dims.type === 'reverse_tuck' || dims.type === 'auto_lock' || dims.type === 'drawer_sleeve')) {
    const lp = pMap.left;
    const heroH = lp.h * 0.74;
    const cx = lp.x + lp.w / 2;
    mctx.save();
    mctx.beginPath();
    mctx.rect(lp.x, lp.y, lp.w, lp.h);
    mctx.clip();

    if (plate === 'all' || plate === 'k') {
      if (plate === 'k' && isMono) {
        mctx.fillStyle = '#e2e8f0';
        mctx.fillRect(lp.x, lp.y, lp.w, lp.h);
      } else {
        const lg = mctx.createLinearGradient(lp.x, lp.y, lp.x, lp.y + lp.h);
        lg.addColorStop(0, darkTop);
        lg.addColorStop(0.65, darkMid);
        lg.addColorStop(1, darkBot);
        mctx.fillStyle = lg;
        mctx.fillRect(lp.x, lp.y, lp.w, lp.h);

        // 底部对齐正面的香槟金齐平腰线 + 深灰金属底区
        mctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
        mctx.fillRect(lp.x, lp.y + heroH, lp.w, lp.h - heroH);
        mctx.fillStyle = goldMain;
        mctx.fillRect(lp.x, lp.y + heroH - 0.8, lp.w, 1.4);
      }
    }
    // 精细青色工艺侧边微饰线（分色 C 版可见）
    if (plate === 'all' || plate === 'c') {
      mctx.fillStyle = (plate === 'c' && isMono) ? '#333333' : 'rgba(56, 189, 248, 0.42)';
      mctx.fillRect(lp.x, lp.y, 1.8, lp.h);
    }
    if (plate === 'all' || plate === 'k') {
      mctx.textAlign = 'center';
      mctx.fillStyle = (plate === 'k' && isMono) ? '#000000' : '#f8fafc';
      mctx.font = `700 6.8px ${monoFont}`;
      mctx.fillText('ACOUSTICS', cx, lp.y + 22);
      mctx.fillStyle = (plate === 'k' && isMono) ? '#333333' : goldMain;
      mctx.fillRect(cx - 12, lp.y + 26.5, 24, 1);

      const specsLeft = [
        ['40H', '长效混合续航'],
        ['BT 5.4', '超低延迟传输'],
        ['40mm', '镀钛振膜动圈'],
        ['-48dB', '自适应混合降噪'],
        ['Hi-Res', '全景空间音频']
      ];
      specsLeft.forEach(([metric, desc], idx) => {
        const rowY = lp.y + 44 + idx * 26.5;
        mctx.fillStyle = (plate === 'k' && isMono) ? '#000000' : goldLight;
        mctx.font = `700 8px ${monoFont}`;
        mctx.fillText(metric, cx, rowY);
        mctx.fillStyle = (plate === 'k' && isMono) ? '#334155' : '#cbd5e1';
        mctx.font = `500 6.1px ${sansFont}`;
        mctx.fillText(desc, cx, rowY + 9.5);
        if (idx < specsLeft.length - 1) {
          mctx.strokeStyle = (plate === 'k' && isMono) ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.09)';
          mctx.lineWidth = 0.5;
          mctx.beginPath();
          mctx.moveTo(lp.x + 14, rowY + 15);
          mctx.lineTo(lp.x + lp.w - 14, rowY + 15);
          mctx.stroke();
        }
      });

      // 底部系列号铭文
      mctx.fillStyle = (plate === 'k' && isMono) ? '#334155' : '#94a3b8';
      mctx.font = `600 6px ${monoFont}`;
      mctx.fillText('SERIES 09', cx, lp.y + heroH + 25);
      mctx.fillStyle = (plate === 'k' && isMono) ? '#475569' : '#64748b';
      mctx.font = `500 5.5px ${monoFont}`;
      mctx.fillText('FLAGSHIP EDITION', cx, lp.y + heroH + 36);
    }
    mctx.restore();
  }

  // 3) 右侧面 (Right) — 瑞士编号装箱清单面（与正面 74% 香槟金腰线齐平）
  if (pMap.right && (dims.type === 'reverse_tuck' || dims.type === 'auto_lock' || dims.type === 'drawer_sleeve')) {
    const rp = pMap.right;
    const heroH = rp.h * 0.74;
    const cx = rp.x + rp.w / 2;
    mctx.save();
    mctx.beginPath();
    mctx.rect(rp.x, rp.y, rp.w, rp.h);
    mctx.clip();

    if (plate === 'all' || plate === 'k') {
      if (plate === 'k' && isMono) {
        mctx.fillStyle = '#e2e8f0';
        mctx.fillRect(rp.x, rp.y, rp.w, rp.h);
      } else {
        const rg = mctx.createLinearGradient(rp.x, rp.y, rp.x, rp.y + rp.h);
        rg.addColorStop(0, darkTop);
        rg.addColorStop(0.65, darkMid);
        rg.addColorStop(1, darkBot);
        mctx.fillStyle = rg;
        mctx.fillRect(rp.x, rp.y, rp.w, rp.h);

        mctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
        mctx.fillRect(rp.x, rp.y + heroH, rp.w, rp.h - heroH);
        mctx.fillStyle = goldMain;
        mctx.fillRect(rp.x, rp.y + heroH - 0.8, rp.w, 1.4);
      }
    }
    // 精细品红工艺侧边微饰线（分色 M 版可见）
    if (plate === 'all' || plate === 'm') {
      mctx.fillStyle = (plate === 'm' && isMono) ? '#333333' : 'rgba(212, 175, 55, 0.45)';
      mctx.fillRect(rp.x + rp.w - 1.8, rp.y, 1.8, rp.h);
    }
    if (plate === 'all' || plate === 'k') {
      mctx.textAlign = 'center';
      mctx.fillStyle = (plate === 'k' && isMono) ? '#000000' : '#f8fafc';
      mctx.font = `700 6.8px ${monoFont}`;
      mctx.fillText('IN THE BOX', cx, rp.y + 22);
      mctx.fillStyle = (plate === 'k' && isMono) ? '#333333' : goldMain;
      mctx.fillRect(cx - 12, rp.y + 26.5, 24, 1);

      const items = [
        ['01', '无线降噪耳机'],
        ['02', '3.5mm 音频线'],
        ['03', 'USB-C 编织线'],
        ['04', '硬壳便携收纳包'],
        ['05', '原厂质检合格卡']
      ];
      items.forEach(([num, label], idx) => {
        const rowY = rp.y + 46 + idx * 25.5;
        mctx.textAlign = 'left';
        mctx.fillStyle = (plate === 'k' && isMono) ? '#000000' : goldMain;
        mctx.font = `700 6.2px ${monoFont}`;
        mctx.fillText(num, rp.x + 10, rowY);
        mctx.fillStyle = (plate === 'k' && isMono) ? '#1e293b' : '#e2e8f0';
        mctx.font = `500 6.4px ${sansFont}`;
        mctx.fillText(label, rp.x + 23, rowY);
        if (idx < items.length - 1) {
          mctx.strokeStyle = (plate === 'k' && isMono) ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.09)';
          mctx.lineWidth = 0.5;
          mctx.beginPath();
          mctx.moveTo(rp.x + 10, rowY + 9);
          mctx.lineTo(rp.x + rp.w - 10, rowY + 9);
          mctx.stroke();
        }
      });

      mctx.textAlign = 'center';
      mctx.fillStyle = (plate === 'k' && isMono) ? '#334155' : '#94a3b8';
      mctx.font = `600 6px ${monoFont}`;
      mctx.fillText('AURA LAB', cx, rp.y + heroH + 25);
      mctx.fillStyle = (plate === 'k' && isMono) ? '#475569' : '#64748b';
      mctx.font = `500 5.5px ${monoFont}`;
      mctx.fillText('ISO 12647 PROOF', cx, rp.y + heroH + 36);
    }
    mctx.restore();
  }

  // 4) 背面 (Back) — 象牙白画廊级编辑版式 + 顶部黑曜石眉条 + 表格参数 + GS1/BWR 条码卡 + 认证微标
  if (pMap.back) {
    const bp = pMap.back;
    const cx = bp.x + bp.w / 2;
    mctx.save();
    mctx.beginPath();
    mctx.rect(bp.x, bp.y, bp.w, bp.h);
    mctx.clip();

    mctx.fillStyle = isMono ? '#f1f5f9' : '#fafbfc';
    mctx.fillRect(bp.x, bp.y, bp.w, bp.h);

    if (plate === 'all' || plate === 'k') {
      // 顶部建筑感深色眉条
      mctx.fillStyle = isMono ? '#cbd5e1' : darkTop;
      mctx.fillRect(bp.x, bp.y, bp.w, 24);
      mctx.fillStyle = isMono ? '#475569' : goldMain;
      mctx.fillRect(bp.x, bp.y + 24, bp.w, 1.2);

      mctx.textAlign = 'left';
      mctx.fillStyle = isMono ? '#000000' : goldLight;
      mctx.font = `700 6.8px ${monoFont}`;
      mctx.fillText('AURA STUDIO', bp.x + 10, bp.y + 15);
      mctx.textAlign = 'right';
      mctx.fillStyle = isMono ? '#334155' : '#94a3b8';
      mctx.font = `600 6.2px ${monoFont}`;
      mctx.fillText('MODEL EA-9800', bp.x + bp.w - 10, bp.y + 15);

      // 技术规格小标题
      mctx.textAlign = 'left';
      mctx.fillStyle = isMono ? '#334155' : '#64748b';
      mctx.font = `700 5.8px ${monoFont}`;
      mctx.fillText('TECHNICAL SPECIFICATIONS', bp.x + 11, bp.y + 37);

      // 结构化双栏规格表
      const specRows = [
        ['驱动单元', '40mm 镀钛动圈'],
        ['频率响应', '20Hz – 40kHz Hi-Res'],
        ['无线连接', 'Bluetooth 5.4 LE'],
        ['主动降噪', '-48dB 混合 ANC'],
        ['电池续航', '40H · USB-C 快充']
      ];
      specRows.forEach(([kLabel, vLabel], i) => {
        const ry = bp.y + 50 + i * 13.5;
        mctx.textAlign = 'left';
        mctx.fillStyle = isMono ? '#334155' : '#64748b';
        mctx.font = `500 6.3px ${sansFont}`;
        mctx.fillText(kLabel, bp.x + 11, ry);

        mctx.textAlign = 'right';
        mctx.fillStyle = isMono ? '#000000' : '#0f172a';
        mctx.font = `600 6.4px ${monoFont}`;
        mctx.fillText(vLabel, bp.x + bp.w - 11, ry);

        mctx.strokeStyle = isMono ? '#cbd5e1' : '#e2e8f0';
        mctx.lineWidth = 0.5;
        mctx.beginPath();
        mctx.moveTo(bp.x + 11, ry + 4);
        mctx.lineTo(bp.x + bp.w - 11, ry + 4);
        mctx.stroke();
      });

      // 白色圆角条码卡片（预留充足 GS1 静区）
      const bcCardY = bp.y + Math.min(bp.h - 108, 120);
      mctx.fillStyle = '#ffffff';
      roundRect(mctx, bp.x + 10, bcCardY, bp.w - 20, 56, 3.5);
      mctx.fill();
      mctx.strokeStyle = isMono ? '#94a3b8' : '#cbd5e1';
      mctx.lineWidth = 0.65;
      roundRect(mctx, bp.x + 10, bcCardY, bp.w - 20, 56, 3.5);
      mctx.stroke();

      // 真实 GS1 / BWR 条码（2D 与 3D 同一份精准像素）
      drawSimulatedBarcode(bp.x + 14, bcCardY + 5, bp.w - 28, 46, isMono, mctx);

      // 底部认证微标行（CE / RoHS / FSC / PAP-21）
      const certs = ['CE', 'RoHS', 'FSC', 'PAP-21'];
      const pillW = 28;
      const pillGap = 4.5;
      const startX = cx - (certs.length * pillW + (certs.length - 1) * pillGap) / 2;
      const certY = bp.y + bp.h - 38;
      certs.forEach((cTxt, idx) => {
        const px = startX + idx * (pillW + pillGap);
        mctx.strokeStyle = isMono ? '#475569' : '#94a3b8';
        mctx.lineWidth = 0.6;
        roundRect(mctx, px, certY, pillW, 12.5, 2.5);
        mctx.stroke();
        mctx.fillStyle = isMono ? '#000000' : '#334155';
        mctx.textAlign = 'center';
        mctx.font = `700 5.6px ${monoFont}`;
        mctx.fillText(cTxt, px + pillW / 2, certY + 8.4);
      });

      mctx.fillStyle = isMono ? '#334155' : '#64748b';
      mctx.textAlign = 'center';
      mctx.font = `500 5.9px ${monoFont}`;
      mctx.fillText('FSC-C1029 · 质检合格放行 (QC 08#)', cx, bp.y + bp.h - 13);
    }
    mctx.restore();
  }

  // 5) 顶盖 (Top) — 全出血黑曜石顶盖（与正面无缝衔接，无白边）+ 香槟金框线与防伪启封虚线
  if (pMap.top && (dims.type === 'reverse_tuck' || dims.type === 'auto_lock' || dims.type === 'drawer_sleeve')) {
    const tp = pMap.top;
    const cx = tp.x + tp.w / 2;
    const cy = tp.y + tp.h / 2;
    mctx.save();
    mctx.beginPath();
    mctx.rect(tp.x, tp.y, tp.w, tp.h);
    mctx.clip();

    if (plate === 'all' || plate === 'c' || plate === 'k') {
      if (plate !== 'all' && isMono) {
        mctx.fillStyle = '#555555';
        mctx.fillRect(tp.x, tp.y, tp.w, tp.h);
      } else {
        const tg = mctx.createLinearGradient(tp.x, tp.y, tp.x + tp.w, tp.y + tp.h);
        tg.addColorStop(0, darkTop);
        tg.addColorStop(1, darkMid);
        mctx.fillStyle = tg;
        mctx.fillRect(tp.x, tp.y, tp.w, tp.h);
      }

      // 精致内框
      mctx.strokeStyle = (plate !== 'all' && isMono) ? '#ffffff' : 'rgba(212, 175, 55, 0.30)';
      mctx.lineWidth = 0.7;
      mctx.strokeRect(tp.x + 6.5, tp.y + 6.5, tp.w - 13, tp.h - 13);

      // 顶盖品牌压印字标
      mctx.fillStyle = (plate !== 'all' && isMono) ? '#ffffff' : goldLight;
      mctx.textAlign = 'center';
      mctx.font = `700 8px ${monoFont}`;
      mctx.fillText('A U R A  ·  S T U D I O', cx, cy - 8);

      // 精细启封虚线
      mctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      mctx.lineWidth = 0.75;
      mctx.setLineDash([3.5, 3]);
      mctx.beginPath();
      mctx.moveTo(tp.x + 18, cy + 2);
      mctx.lineTo(tp.x + tp.w - 18, cy + 2);
      mctx.stroke();
      mctx.setLineDash([]);

      mctx.fillStyle = (plate !== 'all' && isMono) ? '#f1f5f9' : '#94a3b8';
      mctx.font = `500 5.8px ${monoFont}`;
      mctx.fillText('PULL TO OPEN · 原厂防伪封签', cx, cy + 16);
    }
    mctx.restore();
  }

  // 6) 底盖 (Bottom) — 象牙白追溯铭牌底盖
  if (pMap.bottom && (dims.type === 'reverse_tuck' || dims.type === 'auto_lock' || dims.type === 'drawer_sleeve')) {
    const btp = pMap.bottom;
    const cx = btp.x + btp.w / 2;
    mctx.save();
    mctx.beginPath();
    mctx.rect(btp.x, btp.y, btp.w, btp.h);
    mctx.clip();

    mctx.fillStyle = isMono ? '#f1f5f9' : '#fafbfc';
    mctx.fillRect(btp.x, btp.y, btp.w, btp.h);
    if (plate === 'all' || plate === 'k') {
      mctx.strokeStyle = isMono ? '#94a3b8' : '#e2e8f0';
      mctx.lineWidth = 0.7;
      mctx.strokeRect(btp.x + 8, btp.y + 8, btp.w - 16, btp.h - 16);

      mctx.textAlign = 'center';
      mctx.fillStyle = isMono ? '#475569' : '#94a3b8';
      mctx.font = `600 5.6px ${monoFont}`;
      mctx.fillText('SERIAL & TRACEABILITY', cx, btp.y + btp.h * 0.31);

      mctx.fillStyle = isMono ? '#000000' : '#0f172a';
      mctx.font = `700 7.6px ${monoFont}`;
      mctx.fillText('SN 2026-EA9800-X8890-CN', cx, btp.y + btp.h * 0.52);

      mctx.strokeStyle = isMono ? '#cbd5e1' : '#e2e8f0';
      mctx.lineWidth = 0.5;
      mctx.beginPath();
      mctx.moveTo(cx - 38, btp.y + btp.h * 0.61);
      mctx.lineTo(cx + 38, btp.y + btp.h * 0.61);
      mctx.stroke();

      mctx.fillStyle = isMono ? '#334155' : '#64748b';
      mctx.font = `500 6px ${sansFont}`;
      mctx.fillText('可回收环保纸盒 · RECYCLABLE [PAP-21]', cx, btp.y + btp.h * 0.77);
    }
    mctx.restore();
  }

  // 7) 糊口粘胶区（未除墨时显示底色渗透，已除墨时洁净留白）
  if (pMap.glue && pMap.glue.w > 0) {
    const gp = pMap.glue;
    if (!state.isGlueCleaned && plate === 'all') {
      mctx.fillStyle = 'rgba(21, 34, 82, 0.24)';
      mctx.fillRect(gp.x, gp.y, gp.w, gp.h);
    }
  }

  mctx.restore();
  return masterSheetCanvas;
}

function drawPackagingArtwork(x, y, dims) {
  renderMasterSheet(dims);
  ctx.drawImage(masterSheetCanvas, x, y, dims.totalW, dims.totalH);

  // --- Face Highlight Glow (When User Focuses on a Face — 角标胶囊不遮挡条码与主画面) ---
  if (state.highlightedFace) {
    const layout = getBoxPanelLayout(dims);
    const target = layout.panels && layout.panels[state.highlightedFace];
    if (target && target.w > 0) {
      ctx.save();
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 3.5]);
      ctx.shadowColor = 'rgba(2, 132, 199, 0.32)';
      ctx.shadowBlur = 8;
      ctx.strokeRect(x + target.x + 1, y + target.y + 1, target.w - 2, target.h - 2);
      ctx.fillStyle = 'rgba(2, 132, 199, 0.06)';
      ctx.fillRect(x + target.x + 1, y + target.y + 1, target.w - 2, target.h - 2);

      // 左上角紧凑联动胶囊，彻底避免遮挡背面条码或正面文字
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
      const shortLbl = (target.label || state.highlightedFace).split(' ').slice(0, 2).join(' ');
      const badgeTxt = `联动 · ${shortLbl}`;
      ctx.font = '600 7.5px "Inter", "PingFang SC", sans-serif';
      const tw = ctx.measureText(badgeTxt).width;
      const bw = Math.min(target.w - 10, tw + 12);
      const bh = 14;
      const bx = x + target.x + 5;
      const by = y + target.y + 5;
      ctx.fillStyle = 'rgba(2, 132, 199, 0.92)';
      roundRect(ctx, bx, by, bw, bh, 7);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.fillText(badgeTxt, bx + 6, by + 9.6);
      ctx.restore();
    }
  }
}

function drawLabelArtwork(x, y, dims, plate, isMono, misregPx, trapOffsetPx) {
  const lx = x + (dims.totalW - dims.labelW * 2 - dims.gap) / 2;
  const ly = y + (dims.totalH - dims.labelH) / 2;

  for (let i = 0; i < 2; i++) {
    const curX = lx + i * (dims.labelW + dims.gap);
    
    if (plate === 'all') {
      ctx.save();
      if (state.customImage) {
        ctx.drawImage(state.customImage, curX, ly, dims.labelW, dims.labelH);
      } else {
        ctx.fillStyle = '#0284c7';
        roundRect(ctx, curX, ly, dims.labelW, dims.labelH, dims.radius);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ORGANIC TEA 精萃冷泡', curX + dims.labelW / 2, ly + 60);
        ctx.font = '10px monospace';
        ctx.fillText('净含量: 500mL | 冷藏可即饮', curX + dims.labelW / 2, ly + 82);
      }
      ctx.restore();
    } else if (plate === 'c' || plate === 'm' || plate === 'y' || plate === 'k') {
      ctx.save();
      const sepCanvas = getActiveSeparationPlate(plate, isMono);
      if (sepCanvas) {
        ctx.save();
        roundRect(ctx, curX, ly, dims.labelW, dims.labelH, dims.radius);
        ctx.clip();
        ctx.drawImage(sepCanvas, curX, ly, dims.labelW, dims.labelH);
        ctx.restore();
      } else {
        ctx.fillStyle = isMono ? '#f1f5f9' : '#ffffff';
        roundRect(ctx, curX, ly, dims.labelW, dims.labelH, dims.radius);
        ctx.fill();
      }
      ctx.restore();
    }

    if (plate === 'all' || plate === 'foil') {
      ctx.save();
      ctx.fillStyle = (plate === 'foil' && isMono) ? '#222222' : '#f59e0b';
      ctx.fillRect(curX + 20, ly + 105, dims.labelW - 40, 16);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PREMIUM BOTANICAL EXTRACT', curX + dims.labelW / 2, ly + 116);
      ctx.restore();
    }

    if (plate === 'all' || plate === 'k') {
      drawSimulatedBarcode(curX + 30, ly + 145, dims.labelW - 60, 40, isMono);
    }
  }
}

function drawSimulatedBarcode(bx, by, bw, bh, isMono, targetCtx) {
  const c2d = targetCtx || ctx;
  if (typeof BarcodeBwrEngine !== 'undefined') {
    const barcodeType = (state.barcode && state.barcode.type) ? state.barcode.type : 'EAN-13';
    const barcodeCode = (state.barcode && state.barcode.code) ? state.barcode.code : '6901234567895';
    const bwrVal = (state.barcode && typeof state.barcode.bwrMm === 'number') ? state.barcode.bwrMm : 0.025;
    
    try {
      const model = BarcodeBwrEngine.compileBarcodeModel({
        type: barcodeType,
        text: barcodeCode,
        bwrMm: bwrVal,
        moduleWidth: 1.5,
        barHeight: 32,
        showText: true,
        topPadding: 2
      });

      const naturalW = model.dimensions.totalWidth;
      const naturalH = model.dimensions.totalHeight;
      const scale = Math.min(bw / naturalW, bh / naturalH);
      const drawW = naturalW * scale;
      const drawH = naturalH * scale;
      const offsetX = bx + (bw - drawW) / 2;
      const offsetY = by + (bh - drawH) / 2;

      c2d.save();
      c2d.translate(offsetX, offsetY);
      c2d.scale(scale, scale);
      BarcodeBwrEngine.renderBarcodeToCanvas(c2d, {
        type: barcodeType,
        text: barcodeCode,
        bwrMm: bwrVal,
        moduleWidth: 1.5,
        barHeight: 32,
        showText: true,
        topPadding: 2,
        autoResizeCanvas: false,
        backgroundColor: '#FFFFFF',
        barColor: isMono ? '#000000' : '#0f172a',
        textColor: isMono ? '#000000' : '#0f172a',
        fontSize: 9
      });
      c2d.restore();
      return;
    } catch (err) {
      console.warn('Barcode render fallback:', err);
    }
  }
  c2d.save();
  c2d.fillStyle = '#ffffff';
  c2d.fillRect(bx, by, bw, bh);
  c2d.fillStyle = '#0f172a';
  const bars = [2, 1, 3, 1, 2, 2, 1, 3, 2, 1, 2, 1, 3, 2, 1, 2, 1, 3, 1, 2];
  let cx = bx + 4;
  bars.forEach(w => {
    if (cx + w < bx + bw - 4) c2d.fillRect(cx, by + 3, w, bh - 12);
    cx += w + 2.2;
  });
  c2d.restore();
}

function drawGlueTabIndicator(x, y, dims) {
  if (dims.type === 'label_roll') return;
  if (dims.type === 'fefco0427') {
    ctx.save();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.15)';
    ctx.fillRect(x + dims.totalW / 2 - 140, y + dims.totalH - 32, 280, 22);
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.strokeRect(x + dims.totalW / 2 - 140, y + dims.totalH - 32, 280, 22);
    ctx.fillStyle = '#10b981';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('✓ 100% 环保免胶自锁飞机盒 (Glue-Free Eco)', x + dims.totalW / 2, y + dims.totalH - 18);
    ctx.restore();
    return;
  }
  if (dims.type === 'rigid_box') {
    ctx.save();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.15)';
    ctx.fillRect(x + dims.totalW / 2 - 140, y + dims.totalH - 32, 280, 22);
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.strokeRect(x + dims.totalW / 2 - 140, y + dims.totalH - 32, 280, 22);
    ctx.fillStyle = '#10b981';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('✓ 15mm 铜版面纸包边贴角除墨合规', x + dims.totalW / 2, y + dims.totalH - 18);
    ctx.restore();
    return;
  }
  const glueW = dims.glueW;
  const mainH = dims.panelH;
  const topY = y + (dims.totalH - mainH) / 2;

  ctx.save();
  if (!state.isGlueCleaned) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
    ctx.fillRect(x, topY, glueW, mainH);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(x, topY, glueW, mainH);

    ctx.fillStyle = '#ef4444';
    ctx.font = '9px monospace';
    ctx.textAlign = 'center';
    ctx.save();
    ctx.translate(x + glueW / 2, topY + mainH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('⚠ 粘口残留油墨 (脱胶风险)', 0, 3);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.15)';
    ctx.fillRect(x, topY, glueW, mainH);
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(x, topY, glueW, mainH);

    ctx.fillStyle = '#10b981';
    ctx.font = '9px monospace';
    ctx.textAlign = 'center';
    ctx.save();
    ctx.translate(x + glueW / 2, topY + mainH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('✓ 粘胶脱墨区 15mm 合规', 0, 3);
    ctx.restore();
  }
  ctx.restore();
}

function drawDxfEntityPath(ctx, ent, x, y, bh) {
  if (ent.type === 'LINE') {
    ctx.moveTo(x + ent.x1, y + (bh - ent.y1));
    ctx.lineTo(x + ent.x2, y + (bh - ent.y2));
  } else if (ent.type === 'CIRCLE') {
    ctx.moveTo(x + ent.cx + ent.r, y + (bh - ent.cy));
    ctx.arc(x + ent.cx, y + (bh - ent.cy), ent.r, 0, Math.PI * 2);
  } else if (ent.type === 'ARC') {
    if (typeof PrintGuardDxf !== 'undefined' && PrintGuardDxf.sampleArcPoints) {
      const pts = PrintGuardDxf.sampleArcPoints(ent.cx, ent.cy, ent.r, ent.startAngle, ent.endAngle, 24);
      if (pts.length > 0) {
        ctx.moveTo(x + pts[0].x, y + (bh - pts[0].y));
        for (let p = 1; p < pts.length; p++) {
          ctx.lineTo(x + pts[p].x, y + (bh - pts[p].y));
        }
      }
    }
  } else if (ent.type === 'LWPOLYLINE' || ent.type === 'POLYLINE') {
    const verts = ent.vertices || [];
    const len = verts.length;
    if (len < 2) return;
    const segCount = ent.isClosed ? len : len - 1;
    let isFirst = true;
    for (let s = 0; s < segCount; s++) {
      const v1 = verts[s];
      const v2 = verts[(s + 1) % len];
      if (v1.bulge && Math.abs(v1.bulge) > 1e-6 && typeof PrintGuardDxf !== 'undefined' && PrintGuardDxf.bulgeToPoints) {
        const pts = PrintGuardDxf.bulgeToPoints(v1, v2, v1.bulge, 16);
        for (let j = 0; j < pts.length; j++) {
          const sx = x + pts[j].x;
          const sy = y + (bh - pts[j].y);
          if (isFirst && j === 0) {
            ctx.moveTo(sx, sy);
            isFirst = false;
          } else {
            ctx.lineTo(sx, sy);
          }
        }
      } else {
        const sx1 = x + v1.x;
        const sy1 = y + (bh - v1.y);
        const sx2 = x + v2.x;
        const sy2 = y + (bh - v2.y);
        if (isFirst) {
          ctx.moveTo(sx1, sy1);
          isFirst = false;
        }
        ctx.lineTo(sx2, sy2);
      }
    }
    if (ent.isClosed) ctx.closePath();
  }
}

function drawCreaseLines(x, y, dims) {
  if (dims.type === 'custom_dxf' && state.customDxf) {
    const norm = state.customDxf.normalized || (state.customDxf.getNormalizedEntities ? state.customDxf.getNormalizedEntities({ origin: 'bottom-left', scaleToMm: true }) : null);
    const creaseEnts = norm
      ? norm.entities.filter(e => e.classification === 'crease')
      : ((state.customDxf.classified && state.customDxf.classified.crease) || []);
    if (creaseEnts.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 4]);
      const bh = norm ? norm.heightMm : state.customDxf.bounds.height;
      ctx.beginPath();
      for (let i = 0; i < creaseEnts.length; i++) {
        drawDxfEntityPath(ctx, creaseEnts[i], x, y, bh);
      }
      ctx.stroke();
      ctx.restore();
    }
    return;
  }
  if (typeof PackagingWorkbenchBoxes !== 'undefined' && (dims.type === 'fefco0427' || dims.type === 'rigid_box')) {
    PackagingWorkbenchBoxes.drawCanvasCreaseLines(ctx, x, y, dims);
    return;
  }
  ctx.save();
  ctx.strokeStyle = '#06b6d4';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([5, 4]);

  if (dims.type === 'label_roll') {
    ctx.restore();
    return;
  }

  const layout = getBoxPanelLayout(dims);
  const topY = y + layout.mainY;
  const bottomY = y + layout.bottomY;
  const cols = layout.columns || [];

  // 竖向压痕折线（糊口线 + 四壁间折痕）
  const vXs = [x + layout.panels.glue.w];
  cols.forEach(c => vXs.push(x + c.x + c.w));
  vXs.forEach((lineX) => {
    ctx.beginPath();
    ctx.moveTo(lineX, topY);
    ctx.lineTo(lineX, bottomY);
    ctx.stroke();
  });

  // 横向顶/底折痕线
  ctx.beginPath();
  ctx.moveTo(x + layout.panels.glue.w, topY);
  ctx.lineTo(x + dims.totalW, topY);
  ctx.moveTo(x + layout.panels.glue.w, bottomY);
  ctx.lineTo(x + dims.totalW, bottomY);
  ctx.stroke();

  ctx.restore();
}

function drawCutContourLines(x, y, dims) {
  if (dims.type === 'custom_dxf' && state.customDxf) {
    const norm = state.customDxf.normalized || (state.customDxf.getNormalizedEntities ? state.customDxf.getNormalizedEntities({ origin: 'bottom-left', scaleToMm: true }) : null);
    const cutEnts = norm
      ? norm.entities.filter(e => e.classification === 'cut')
      : ((state.customDxf.classified && state.customDxf.classified.cut) || []);
    if (cutEnts.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#ec4899';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([]);
      const bh = norm ? norm.heightMm : state.customDxf.bounds.height;
      ctx.beginPath();
      for (let i = 0; i < cutEnts.length; i++) {
        drawDxfEntityPath(ctx, cutEnts[i], x, y, bh);
      }
      ctx.stroke();
      ctx.restore();
    }
    return;
  }
  if (typeof PackagingWorkbenchBoxes !== 'undefined' && (dims.type === 'fefco0427' || dims.type === 'rigid_box')) {
    PackagingWorkbenchBoxes.drawCanvasCutContourLines(ctx, x, y, dims);
    return;
  }
  ctx.save();
  ctx.strokeStyle = '#ec4899';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([]);

  if (dims.type === 'label_roll') {
    const lx = x + (dims.totalW - dims.labelW * 2 - dims.gap) / 2;
    const ly = y + (dims.totalH - dims.labelH) / 2;
    for (let i = 0; i < 2; i++) {
      const curX = lx + i * (dims.labelW + dims.gap);
      roundRect(ctx, curX, ly, dims.labelW, dims.labelH, dims.radius);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const layout = getBoxPanelLayout(dims);
  const glueW = layout.panels.glue.w;
  const topY = y + layout.mainY;
  const bottomY = y + layout.bottomY;
  const flapH = layout.flapH;
  const cols = layout.columns;

  ctx.beginPath();
  ctx.moveTo(x, topY + 12);
  ctx.lineTo(x + glueW, topY);

  for (let i = 0; i < cols.length; i++) {
    const px = x + cols[i].x;
    const cw = cols[i].w;
    if (dims.type === 'reverse_tuck' && cols[i].key === 'front') {
      // 顶盖完整盖面 + 圆角插舌外轮廓
      ctx.lineTo(px + 3, topY - flapH + 8);
      ctx.arcTo(px + 3, topY - flapH, px + 13, topY - flapH, 8);
      ctx.lineTo(px + cw - 13, topY - flapH);
      ctx.arcTo(px + cw - 3, topY - flapH, px + cw - 3, topY - flapH + 8, 8);
      ctx.lineTo(px + cw, topY);
    } else if (cols[i].key === 'left' || cols[i].key === 'right') {
      // 侧面防尘翼（略收斜角）
      const dustH = Math.min(flapH * 0.58, cw * 0.65);
      ctx.lineTo(px + 6, topY - dustH);
      ctx.lineTo(px + cw - 6, topY - dustH);
      ctx.lineTo(px + cw, topY);
    } else if (dims.type === 'reverse_tuck' && cols[i].key === 'back') {
      // 反插盒背面顶部无主盖，直接沿平口切线
      ctx.lineTo(px + cw, topY);
    } else {
      ctx.lineTo(px + 6, topY - flapH * 0.68);
      ctx.lineTo(px + cw - 6, topY - flapH * 0.68);
      ctx.lineTo(px + cw, topY);
    }
  }

  ctx.lineTo(x + dims.totalW, bottomY);

  for (let i = cols.length - 1; i >= 0; i--) {
    const px = x + cols[i].x;
    const cw = cols[i].w;
    if (dims.type === 'reverse_tuck' && cols[i].key === 'back') {
      // 反插盒背面底部主底盖
      ctx.lineTo(px + cw - 3, bottomY + flapH - 8);
      ctx.arcTo(px + cw - 3, bottomY + flapH, px + cw - 13, bottomY + flapH, 8);
      ctx.lineTo(px + 13, bottomY + flapH);
      ctx.arcTo(px + 3, bottomY + flapH, px + 3, bottomY + flapH - 8, 8);
      ctx.lineTo(px, bottomY);
    } else if (cols[i].key === 'left' || cols[i].key === 'right') {
      const dustH = Math.min(flapH * 0.58, cw * 0.65);
      ctx.lineTo(px + cw - 6, bottomY + dustH);
      ctx.lineTo(px + 6, bottomY + dustH);
      ctx.lineTo(px, bottomY);
    } else if (dims.type === 'reverse_tuck' && cols[i].key === 'front') {
      ctx.lineTo(px, bottomY);
    } else {
      ctx.lineTo(px + cw - 6, bottomY + flapH * 0.68);
      ctx.lineTo(px + 6, bottomY + flapH * 0.68);
      ctx.lineTo(px, bottomY);
    }
  }

  ctx.lineTo(x, bottomY - 12);
  ctx.closePath();
  ctx.stroke();

  ctx.restore();
}

function drawEngineeringDimensions(x, y, dims) {
  if (typeof PackagingWorkbenchBoxes !== 'undefined' && (dims.type === 'fefco0427' || dims.type === 'rigid_box')) {
    PackagingWorkbenchBoxes.drawCanvasEngineeringDimensions(ctx, x, y, dims);
    return;
  }
  if (dims.type === 'custom_dxf' || dims.type === 'label_roll') return;
  ctx.save();
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
  ctx.fillStyle = '#64748b';
  ctx.lineWidth = 0.75;
  ctx.font = '500 8px JetBrains Mono, monospace';

  const layout = getBoxPanelLayout(dims);
  const frontRect = layout.panels.front;
  const sideRect = layout.panels.left;
  const mmPerPx = (typeof PrintGuardCaliperEngine !== 'undefined') ? PrintGuardCaliperEngine.getScaleFactor(state.preset) : 0.466;
  const bleedOff = state.bleedMm > 0 ? state.bleedMm * 3.5 : 0;

  // 底部总长标注统一置于出血线外侧 +22px，绝不骑在绿色出血线或底盖标签上
  const dimY = y + dims.totalH + bleedOff + 22;
  ctx.beginPath();
  ctx.moveTo(x, dimY);
  ctx.lineTo(x + dims.totalW, dimY);
  ctx.moveTo(x + 4, dimY - 2.5); ctx.lineTo(x, dimY); ctx.lineTo(x + 4, dimY + 2.5);
  ctx.moveTo(x + dims.totalW - 4, dimY - 2.5); ctx.lineTo(x + dims.totalW, dimY); ctx.lineTo(x + dims.totalW - 4, dimY + 2.5);
  ctx.stroke();

  const totalText = `W ${(dims.totalW * mmPerPx).toFixed(1)}mm  (正面 ${(frontRect.w * mmPerPx).toFixed(0)} · 侧厚 ${(sideRect.w * mmPerPx).toFixed(0)} · 高 ${(frontRect.h * mmPerPx).toFixed(0)})`;
  const tw = ctx.measureText(totalText).width + 10;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x + dims.totalW / 2 - tw / 2, dimY - 6, tw, 12);
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'center';
  ctx.fillText(totalText, x + dims.totalW / 2, dimY + 3);

  ctx.restore();
}

function drawTacHeatmapOverlay(x, y, dims) {
  if (!masterSheetCanvas || !masterSheetCanvas.width || !masterSheetCanvas.height) return;
  ctx.save();
  try {
    const mw = masterSheetCanvas.width;
    const mh = masterSheetCanvas.height;
    const mdata = masterSheetCtx.getImageData(0, 0, mw, mh).data;
    const cols = 72;
    const rows = 48;
    const cellW = dims.totalW / cols;
    const cellH = dims.totalH / rows;
    const gcr = (state.workMode === 'DEMO_SANDBOX' && state.isTacFixed) ? 0.85 : 0.65;
    const ucr = (state.workMode === 'DEMO_SANDBOX' && state.isTacFixed) ? 0.85 : 0.60;
    for (let gy = 0; gy < rows; gy++) {
      const sy = Math.min(mh - 1, Math.floor(((gy + 0.5) / rows) * mh));
      for (let gx = 0; gx < cols; gx++) {
        const sx = Math.min(mw - 1, Math.floor(((gx + 0.5) / cols) * mw));
        const idx = (sy * mw + sx) * 4;
        if (mdata[idx + 3] < 200) continue;
        const res = industrialCmykPixel(mdata[idx] / 255.0, mdata[idx + 1] / 255.0, mdata[idx + 2] / 255.0, { gcr, ucr, maxTac: 9.99 });
        const tac = res.c + res.m + res.y + res.k;
        if (tac > 3.0) {
          ctx.fillStyle = 'rgba(225, 29, 72, 0.55)';
          ctx.fillRect(x + gx * cellW, y + gy * cellH, cellW + 0.6, cellH + 0.6);
        } else if (tac > 2.65) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.40)';
          ctx.fillRect(x + gx * cellW, y + gy * cellH, cellW + 0.6, cellH + 0.6);
        }
      }
    }
  } catch (eHeat) {
    /* 跨域画布兜底 */
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/* ----------------------------------------------------
 * Dynamic Millimeter Rulers Engine & Scale Factor
 * ---------------------------------------------------- */
function getWorldPxPerMm() {
  const mmPerPx = (typeof PrintGuardCaliperEngine !== 'undefined')
    ? PrintGuardCaliperEngine.getScaleFactor(state.preset)
    : 0.65;
  return 1.0 / mmPerPx;
}

function drawRulers() {
  const dpr = window.devicePixelRatio || 1;
  const topW = topRulerCanvas.width / dpr;
  const topH = 20;
  const leftW = 24;
  const leftH = leftRulerCanvas.height / dpr;

  // 1. Top Ruler
  topRulerCtx.save();
  topRulerCtx.scale(dpr, dpr);
  topRulerCtx.clearRect(0, 0, topW, topH);

  topRulerCtx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
  topRulerCtx.fillStyle = '#64748b';
  topRulerCtx.font = '8px JetBrains Mono, monospace';

  const centerScreenX = topW / 2 + state.pan.x;
  const pxPerMm = getWorldPxPerMm() * state.zoom;

  for (let mm = -1000; mm <= 1000; mm += 10) {
    const x = centerScreenX + mm * pxPerMm;
    if (x < 0 || x > topW) continue;

    const isMajor = mm % 50 === 0;
    const tickH = isMajor ? 12 : 6;

    topRulerCtx.beginPath();
    topRulerCtx.moveTo(x, topH);
    topRulerCtx.lineTo(x, topH - tickH);
    topRulerCtx.stroke();

    if (isMajor && x > 20 && x < topW - 20) {
      topRulerCtx.fillText(`${mm}`, x + 2, 10);
    }
  }

  // Cursor projection on top ruler
  if (state.mouseMm) {
    const cursorX = centerScreenX + state.mouseMm.x * pxPerMm;
    topRulerCtx.strokeStyle = '#0891b2';
    topRulerCtx.beginPath();
    topRulerCtx.moveTo(cursorX, 0);
    topRulerCtx.lineTo(cursorX, topH);
    topRulerCtx.stroke();
  }
  topRulerCtx.restore();

  // 2. Left Ruler
  leftRulerCtx.save();
  leftRulerCtx.scale(dpr, dpr);
  leftRulerCtx.clearRect(0, 0, leftW, leftH);

  leftRulerCtx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
  leftRulerCtx.fillStyle = '#64748b';
  leftRulerCtx.font = '8px JetBrains Mono, monospace';

  const centerScreenY = leftH / 2 + state.pan.y;

  for (let mm = -1000; mm <= 1000; mm += 10) {
    const y = centerScreenY + mm * pxPerMm;
    if (y < 0 || y > leftH) continue;

    const isMajor = mm % 50 === 0;
    const tickW = isMajor ? 12 : 6;

    leftRulerCtx.beginPath();
    leftRulerCtx.moveTo(leftW, y);
    leftRulerCtx.lineTo(leftW - tickW, y);
    leftRulerCtx.stroke();

    if (isMajor && y > 20 && y < leftH - 20) {
      leftRulerCtx.save();
      leftRulerCtx.translate(9, y - 2);
      leftRulerCtx.rotate(-Math.PI / 2);
      leftRulerCtx.fillText(`${mm}`, 0, 0);
      leftRulerCtx.restore();
    }
  }

  // Cursor projection on left ruler
  if (state.mouseMm) {
    const cursorY = centerScreenY + state.mouseMm.y * pxPerMm;
    leftRulerCtx.strokeStyle = '#0891b2';
    leftRulerCtx.beginPath();
    leftRulerCtx.moveTo(0, cursorY);
    leftRulerCtx.lineTo(leftW, cursorY);
    leftRulerCtx.stroke();
  }
  leftRulerCtx.restore();
}

/* ----------------------------------------------------
 * Preflight Actions & Auto-Fix Handlers
 * ---------------------------------------------------- */
// 1. One-Click Fix Everything
const quickFixAllBtnEl = document.getElementById('quickFixAllBtn');
if (quickFixAllBtnEl) quickFixAllBtnEl.addEventListener('click', () => {
  state.isRgbFixed = true;
  state.isOverprintBlack = true;
  state.isTacFixed = true;
  state.isOutlined = true;
  state.isGlueCleaned = true;
  state.bleedMm = 3.0;
  if (state.customImage) {
    state.sourceColorMode = 'proof_cmyk';
    state.customProofCache = null;
    getRealFileProofCanvas(state.customImage);
    updateArtworkCardUI();
  }

  // Synchronize Bleed Controls UI
  document.querySelectorAll('.bleed-btn').forEach(b => {
    if (parseFloat(b.dataset.bleed) === 3.0) {
      b.className = 'bleed-btn py-1 rounded border border-cadCyan bg-cadCyan/20 text-[11px] text-cadCyan font-mono font-bold transition';
    } else {
      b.className = 'bleed-btn py-1 rounded border border-brandBorder bg-white/55 hover:bg-white text-[11px] text-slate-700 font-mono transition';
    }
  });
  const badge = document.getElementById('bleedValueBadge');
  if (badge) badge.textContent = '3.0 mm';

  updatePreflightUI();
  updateHealthScore();
  renderWorkbench();
  drawRulers();
  showToast('🎉 印前一键全合规修复达成！已转CMYK、加直压、控墨至280%、文字转曲并清理糊盒脱墨区。', 'success');
});

// 1.1 Reset All Preflight Defects (Reversible Comparison)
function resetAllDefectsToInitial() {
  state.isRgbFixed = false;
  state.isOverprintBlack = false;
  state.isTacFixed = false;
  state.isOutlined = false;
  state.isGlueCleaned = false;
  state.bleedMm = 0;
  if (state.customImage) {
    state.sourceColorMode = 'source';
    state.customProofCache = null;
    updateArtworkCardUI();
  }

  document.querySelectorAll('.bleed-btn').forEach(b => {
    if (parseFloat(b.dataset.bleed) === 0) {
      b.className = 'bleed-btn py-1 rounded border border-cadCyan bg-cadCyan/20 text-[11px] text-cadCyan font-mono font-bold transition';
    } else {
      b.className = 'bleed-btn py-1 rounded border border-brandBorder bg-white/55 hover:bg-white text-[11px] text-slate-700 font-mono transition';
    }
  });
  const badge = document.getElementById('bleedValueBadge');
  if (badge) badge.textContent = '0.0 mm';

  updatePreflightUI();
  updateHealthScore();
  renderWorkbench();
  drawRulers();
  showToast('已重置回初始印前缺陷样张（RGB/露白/TAC超标/未转曲/粘口污染/零出血），可用于演练对比。', 'info');
}

const resetDefectsDrawerBtn = document.getElementById('resetDefectsDrawerBtn');
if (resetDefectsDrawerBtn) resetDefectsDrawerBtn.addEventListener('click', resetAllDefectsToInitial);

// 2. Fix RGB (Toggle)
document.getElementById('fixRgbBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  state.isRgbFixed = !state.isRgbFixed;
  if (state.customImage) {
    state.sourceColorMode = state.isRgbFixed ? 'proof_cmyk' : 'source';
    if (state.isRgbFixed) getRealFileProofCanvas(state.customImage);
    updateArtworkCardUI();
  }
  updatePreflightUI();
  updateHealthScore();
  renderWorkbench();
  if (state.isRgbFixed) {
    showToast('色彩模式已通过 ICC Fogra39 转换为合规 CMYK 印刷色。');
  } else {
    showToast('已撤销转色，恢复初始 RGB 色域缺陷状态。', 'info');
  }
});

// 3. Toggle Overprint Black (Bi-directional)
document.getElementById('toggleOverprintBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  state.isOverprintBlack = !state.isOverprintBlack;
  updatePreflightUI();
  updateHealthScore();
  renderWorkbench();
  if (state.isOverprintBlack) {
    showToast('已绑定 K100 纯黑叠印直压 (Overprint)！露白缺陷已彻底消除。');
  } else {
    showToast('已切换至镂空抠色 (Knockout) 模式，请观察套印位移露白。', 'info');
  }
});

// 4. Fix TAC (Toggle)
document.getElementById('fixTacBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  state.isTacFixed = !state.isTacFixed;
  updatePreflightUI();
  updateHealthScore();
  renderWorkbench();
  if (state.isTacFixed) {
    showToast('已应用 UCR/GCR 底色去除曲线，暗部最大总墨量降至安全值 280%。');
  } else {
    showToast('已撤销控墨，恢复暗调区 TAC 340% 墨量极限超标状态。', 'info');
  }
});

// 5. Fix Font Outlines (Toggle)
document.getElementById('fixOutlineBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  state.isOutlined = !state.isOutlined;
  updatePreflightUI();
  updateHealthScore();
  renderWorkbench();
  if (state.isOutlined) {
    showToast('文档所有排版字体已转换为高保真矢量贝塞尔轮廓。');
  } else {
    showToast('已撤销转曲，恢复活动活字排版对象状态。', 'info');
  }
});

// 6. Fix Glue Tab Knockout (Toggle)
document.getElementById('fixGlueBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  state.isGlueCleaned = !state.isGlueCleaned;
  updatePreflightUI();
  updateHealthScore();
  renderWorkbench();
  if (state.isGlueCleaned) {
    showToast('15mm 粘胶区已成功剔除油墨与光油，确保糊盒机高粘度牢固粘合。');
  } else {
    showToast('已撤销脱墨，恢复粘口位油墨污染状态。', 'info');
  }
});

// 7. Dynamic Bleed Generator
document.querySelectorAll('.bleed-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.bleed-btn').forEach(b => {
      b.className = 'bleed-btn py-1 rounded border border-brandBorder bg-white/55 hover:bg-white text-[11px] text-slate-700 font-mono transition';
    });
    btn.className = 'bleed-btn py-1 rounded border border-cadCyan bg-cadCyan/20 text-[11px] text-cadCyan font-mono font-bold transition';

    const val = parseFloat(btn.dataset.bleed);
    state.bleedMm = val;
    document.getElementById('bleedValueBadge').textContent = `${val.toFixed(1)} mm`;
    renderWorkbench();
    showToast(`出血位已动态重构为: ${val.toFixed(1)} mm`);
  });
});

function updatePreflightUI() {
  // 1. RGB Check
  const rgbDot = document.getElementById('rgbStatusDot');
  const rgbDesc = document.getElementById('rgbStatusDesc');
  const rgbBtn = document.getElementById('fixRgbBtn');
  if (state.isRgbFixed) {
    if (rgbDot) rgbDot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0';
    if (rgbDesc) {
      rgbDesc.textContent = '文档完全符合 ISO Coated FOGRA39 色彩规范。';
      rgbDesc.className = 'text-[11px] text-emerald-700 leading-tight';
    }
    if (rgbBtn) {
      rgbBtn.textContent = '恢复RGB';
      rgbBtn.className = 'bg-slate-700 hover:bg-slate-600 text-slate-800 border border-slate-600 text-[11px] px-2 py-1 rounded transition shrink-0 active:scale-95';
      rgbBtn.title = '点击撤销转换，恢复 RGB 缺陷状态用于对比';
    }
  } else {
    if (rgbDot) rgbDot.className = 'w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0';
    if (rgbDesc) {
      rgbDesc.textContent = '检测到 RGB 图像资产，直接制版将引发全批次阶调严重偏色！';
      rgbDesc.className = 'text-[11px] text-rose-600 leading-tight';
    }
    if (rgbBtn) {
      rgbBtn.textContent = '转CMYK';
      rgbBtn.className = 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-600 border border-rose-500/40 text-[11px] px-2 py-1 rounded transition shrink-0 active:scale-95';
      rgbBtn.title = '点击一键应用 Fogra39 色彩配置文件转换为 CMYK';
    }
  }

  // 2. Overprint
  const ovDot = document.getElementById('overprintStatusDot');
  const ovDesc = document.getElementById('overprintStatusDesc');
  const ovText = document.getElementById('overprintStatusText');
  const ovBtn = document.getElementById('toggleOverprintBtn');
  if (state.isOverprintBlack) {
    if (ovDot) ovDot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0';
    if (ovDesc) {
      ovDesc.textContent = '全文档纯黑路径已全量直压叠印，杜绝套印漏白。';
      ovDesc.className = 'text-[11px] text-emerald-700 leading-tight';
    }
    if (ovText) {
      ovText.textContent = '强制叠印直压 (Overprint On / 零露白)';
      ovText.className = 'text-emerald-600 font-bold';
    }
    if (ovBtn) {
      ovBtn.textContent = '关闭直压';
      ovBtn.className = 'bg-slate-700 hover:bg-slate-600 text-slate-800 text-[11px] px-2 py-1 rounded font-medium transition shrink-0';
    }
  } else {
    if (ovDot) ovDot.className = 'w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0';
    if (ovDesc) {
      ovDesc.textContent = '正文小字与条码处于掏空(Knockout)状态，套印位移将直接露白！';
      ovDesc.className = 'text-[11px] text-rose-600 leading-tight';
    }
    if (ovText) {
      ovText.textContent = '镂空掏色 (Knockout / 露白风险)';
      ovText.className = 'text-rose-500 font-bold';
    }
    if (ovBtn) {
      ovBtn.textContent = '设为直压';
      ovBtn.className = 'bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] px-2 py-1 rounded font-medium transition shrink-0';
    }
  }

  // 3. TAC Check
  const tacDot = document.getElementById('tacStatusDot');
  const tacDesc = document.getElementById('tacStatusDesc');
  const tacVal = document.getElementById('tacValueText');
  const tacBar = document.getElementById('tacProgressBar');
  const tacBtn = document.getElementById('fixTacBtn');
  if (state.isTacFixed) {
    if (tacDot) tacDot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0';
    if (tacDesc) {
      tacDesc.textContent = '暗调区峰值总墨量已控制在安全限值 280% 内。';
      tacDesc.className = 'text-[11px] text-emerald-700 leading-tight';
    }
    if (tacVal) {
      tacVal.textContent = '280%';
      tacVal.className = 'text-emerald-600 font-bold';
    }
    if (tacBar) tacBar.style.width = '70%';
    if (tacBtn) {
      tacBtn.textContent = '恢复340%';
      tacBtn.className = 'bg-slate-700 hover:bg-slate-600 text-slate-800 border border-slate-600 text-[11px] px-2 py-1 rounded transition shrink-0 active:scale-95';
      tacBtn.title = '点击撤销控墨，恢复 TAC 340% 墨量极限超标状态用于对比';
    }
  } else {
    if (tacDot) tacDot.className = 'w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0';
    if (tacDesc) {
      tacDesc.textContent = '暗调深区总墨量达 340%，超过铜版纸 300% 极限（粘脏慢干）。';
      tacDesc.className = 'text-[11px] text-amber-700 leading-tight';
    }
    if (tacVal) {
      tacVal.textContent = '340%';
      tacVal.className = 'text-amber-600 font-bold';
    }
    if (tacBar) tacBar.style.width = '85%';
    if (tacBtn) {
      tacBtn.textContent = 'UCR控墨';
      tacBtn.className = 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-700 border border-amber-500/40 text-[11px] px-2 py-1 rounded transition shrink-0 active:scale-95';
      tacBtn.title = '点击应用 UCR/GCR 底色去除，将墨量限制在 280%';
    }
  }

  // 4. Font Outlines
  const outDot = document.getElementById('outlineStatusDot');
  const outDesc = document.getElementById('outlineStatusDesc');
  const outBtn = document.getElementById('fixOutlineBtn');
  if (state.isOutlined) {
    if (outDot) outDot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0';
    if (outDesc) {
      outDesc.textContent = '所有文字已转为纯矢量几何路径，消除缺字体风险。';
      outDesc.className = 'text-[11px] text-emerald-700 leading-tight';
    }
    if (outBtn) {
      outBtn.textContent = '恢复活字';
      outBtn.className = 'bg-slate-700 hover:bg-slate-600 text-slate-800 border border-slate-600 text-[11px] px-2 py-1 rounded transition shrink-0 active:scale-95';
      outBtn.title = '点击撤销转曲，恢复活字对象状态用于对比';
    }
  } else {
    if (outDot) outDot.className = 'w-2.5 h-2.5 rounded-full bg-cyan-400 shrink-0';
    if (outDesc) {
      outDesc.textContent = '检测到嵌入字体子集，存在 CTP RIP 解译跳字风险。';
      outDesc.className = 'text-[11px] text-cyan-700 leading-tight';
    }
    if (outBtn) {
      outBtn.textContent = '全部转曲';
      outBtn.className = 'bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-700 border border-cyan-500/40 text-[11px] px-2 py-1 rounded transition shrink-0 active:scale-95';
      outBtn.title = '点击将全版活字文字转为矢量路径';
    }
  }

  // 5. Glue Tab Knockout
  const glueDot = document.getElementById('glueStatusDot');
  const glueDesc = document.getElementById('glueStatusDesc');
  const glueBtn = document.getElementById('fixGlueBtn');
  if (state.preset === 'fefco0427') {
    if (glueDot) glueDot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0';
    if (glueDesc) {
      glueDesc.textContent = 'FEFCO 0427 免胶自锁扣合结构，天然免糊盒打胶，绿色环保。';
      glueDesc.className = 'text-[11px] text-emerald-700 leading-tight';
    }
    if (glueBtn) glueBtn.classList.add('hidden');
  } else {
    if (glueBtn) glueBtn.classList.remove('hidden');
    if (state.isGlueCleaned) {
      if (glueDot) glueDot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0';
      if (glueDesc) {
        glueDesc.textContent = '粘口位15mm白纸已完成脱墨，符合高速糊盒上胶标准。';
        glueDesc.className = 'text-[11px] text-emerald-700 leading-tight';
      }
      if (glueBtn) {
        glueBtn.textContent = '恢复溢墨';
        glueBtn.className = 'bg-slate-700 hover:bg-slate-600 text-slate-800 border border-slate-600 text-[11px] px-2 py-1 rounded transition shrink-0 active:scale-95';
        glueBtn.title = '点击撤销脱墨，恢复粘口位油墨污染状态用于对比';
      }
    } else {
      if (glueDot) glueDot.className = 'w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0';
      if (glueDesc) {
        glueDesc.textContent = '粘口区域存在图文油墨污染，可能导致糊盒脱胶假粘！';
        glueDesc.className = 'text-[11px] text-rose-600 leading-tight';
      }
      if (glueBtn) {
        glueBtn.textContent = '脱墨留白';
        glueBtn.className = 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-600 border border-rose-500/40 text-[11px] px-2 py-1 rounded transition shrink-0 active:scale-95';
        glueBtn.title = '点击剔除粘口位油墨光油，保留纯净卡纸粘接面';
      }
    }
  }
}

// Toggle TAC Heatmap
const toggleTacHeatmapBtn = document.getElementById('toggleTacHeatmapBtn');
if (toggleTacHeatmapBtn) toggleTacHeatmapBtn.addEventListener('click', () => {
  state.showTacHeatmap = !state.showTacHeatmap;
  toggleTacHeatmapBtn.textContent = state.showTacHeatmap ? '热力图: 开启' : '热力图: 关闭';
  toggleTacHeatmapBtn.className = state.showTacHeatmap 
    ? 'text-[10px] font-mono px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500 text-rose-600 transition'
    : 'text-[10px] font-mono px-2 py-0.5 rounded bg-white/60 border border-brandBorder hover:border-cadCyan text-slate-700 transition';
  renderWorkbench();
});

/* ----------------------------------------------------
 * Misregistration & Trapping Interactive Controls
 * ---------------------------------------------------- */
const misregSlider = document.getElementById('misregSlider');
const misregValText = document.getElementById('misregValText');
misregSlider.addEventListener('input', (e) => {
  const val = parseFloat(e.target.value);
  state.misregistrationMm = val;
  misregValText.textContent = `${val.toFixed(2)}mm`;
  const tbMis = document.getElementById('toolbarMisregVal');
  if (tbMis) tbMis.textContent = `${val.toFixed(2)}mm`;
  updateHealthScore();
  renderWorkbench();
});

const trapSelect = document.getElementById('trapSelect');
trapSelect.addEventListener('change', (e) => {
  state.trapMode = e.target.value;
  const tbTrap = document.getElementById('toolbarTrapVal');
  if (tbTrap) {
    tbTrap.textContent = state.trapMode === 'none' ? '0mm' : (state.trapMode === 'heavy' ? '0.15mm' : '0.08mm');
  }
  updateHealthScore();
  renderWorkbench();
  showToast(`陷印补偿算法已更新为: ${e.target.options[e.target.selectedIndex].text}`);
});

/* ----------------------------------------------------
 * Separation Plates Selector
 * ---------------------------------------------------- */
function resetToAllPlates() {
  state.activePlate = 'all';
  document.querySelectorAll('.plate-card').forEach(c => {
    if (c.dataset.plate === 'all') {
      c.classList.add('active', 'border-cadCyan/70', 'bg-brandCard');
      c.classList.remove('bg-white/55');
    } else {
      c.classList.remove('active', 'border-cadCyan/70', 'bg-brandCard');
      c.classList.add('bg-white/55', 'border-brandBorder');
    }
  });
  renderWorkbench();
}

const resetSeparationsBtn = document.getElementById('resetSeparationsBtn');
if (resetSeparationsBtn) {
  resetSeparationsBtn.addEventListener('click', () => {
    resetToAllPlates();
    showToast('已取消通道隔离，恢复 CMYK 复合全彩印刷检视');
  });
}

document.querySelectorAll('.plate-card').forEach(card => {
  card.addEventListener('click', () => {
    const clickedPlate = card.dataset.plate;
    // Clicking active solo plate toggles back to composite full color
    if (state.activePlate === clickedPlate && clickedPlate !== 'all') {
      resetToAllPlates();
      showToast('已取消单色通道隔离，恢复 CMYK 复合全彩印刷检视');
      return;
    }

    document.querySelectorAll('.plate-card').forEach(c => {
      c.classList.remove('active', 'border-cadCyan/70', 'bg-brandCard');
      c.classList.add('bg-white/55', 'border-brandBorder');
    });
    card.classList.add('active', 'border-cadCyan/70', 'bg-brandCard');
    card.classList.remove('bg-white/55');

    state.activePlate = clickedPlate;
    renderWorkbench();
    showToast(`已孤立检视通道: [${card.querySelector('span').textContent}]`);
  });
});

// Plate Mode Toggle: Color Proofing vs Monochrome CTP Film
const togglePlateModeBtn = document.getElementById('togglePlateModeBtn');
togglePlateModeBtn.addEventListener('click', () => {
  state.isPlateMonochrome = !state.isPlateMonochrome;
  togglePlateModeBtn.textContent = state.isPlateMonochrome ? '单色CTP版材' : '全彩打样';
  togglePlateModeBtn.className = state.isPlateMonochrome
    ? 'bg-amber-500/20 text-amber-700 border border-amber-500/40 text-[11px] px-2.5 py-1 rounded font-mono transition'
    : 'bg-brandSurface hover:bg-brandHover text-slate-700 border border-brandBorder text-[11px] px-2.5 py-1 rounded font-mono transition';
  renderWorkbench();
  showToast(state.isPlateMonochrome ? '已切换至铝版 CTP 金属网点阴阳菲林视效' : '已切换至全彩印刷打样');
});

/* ----------------------------------------------------
 * Layer Visibility Controls
 * ---------------------------------------------------- */
function setupLayerToggle(id, layerKey) {
  const btn = document.getElementById(id);
  btn.addEventListener('click', () => {
    /* 整体替换而非就地变异：浅层 Proxy 才能捕获（自动保存脏标记与撤销批都依赖顶层 set） */
    state.layers = Object.assign({}, state.layers, { [layerKey]: !state.layers[layerKey] });
    btn.classList.toggle('opacity-35');
    renderWorkbench();
  });
}
setupLayerToggle('toggleArtLayer', 'artwork');
setupLayerToggle('toggleCutLayer', 'cut');
setupLayerToggle('toggleCreaseLayer', 'crease');
setupLayerToggle('toggleDimsLayer', 'dims');

/* ----------------------------------------------------
 * Preflight Defect Target Locator Engine (缺陷靶向准星)
 * ---------------------------------------------------- */
let activeDefect = null;
let defectDismissTimer = null;
const defectMarker = document.getElementById('defectMarker');
const defectMarkerBadge = document.getElementById('defectMarkerBadge');

function getDefectModelCoords(defectType) {
  const dims = getPresetDimensions();
  const originX = -dims.totalW / 2;
  const originY = -dims.totalH / 2;

  if (dims.type === 'label_roll') {
    const lx = originX + (dims.totalW - dims.labelW * 2 - dims.gap) / 2;
    const ly = originY + (dims.totalH - dims.labelH) / 2;
    const labelCenter = lx + dims.labelW / 2;
    switch (defectType) {
      case 'rgb': return { x: labelCenter, y: ly + 65 };
      case 'overprint': return { x: labelCenter, y: ly + 165 };
      case 'tac': return { x: labelCenter, y: ly + 90 };
      case 'outline': return { x: labelCenter, y: ly + 116 };
      case 'glue': return { x: labelCenter, y: ly + 180 };
      default: return { x: 0, y: 0 };
    }
  }

  if (dims.type === 'fefco0427') {
    const L = dims.L || 220, W = dims.W || 150, H = dims.H || 60;
    const sideW = dims.sideAssemblyW || (2 * H + (dims.t || 2.0) + (dims.tabH || 6.0));
    const lidCenterX = originX + sideW + L / 2;
    const y1 = H, y2 = y1 + W, y3 = y2 + H;
    switch (defectType) {
      case 'rgb': return { x: lidCenterX, y: originY + y1 + W * 0.35 };
      case 'overprint': return { x: lidCenterX, y: originY + y1 + W * 0.75 };
      case 'tac': return { x: lidCenterX, y: originY + y1 + W * 0.55 };
      case 'outline': return { x: lidCenterX, y: originY + y2 + H * 0.5 };
      case 'glue': return { x: lidCenterX, y: originY + H * 0.5 };
      default: return { x: 0, y: 0 };
    }
  }

  if (dims.type === 'rigid_box') {
    const lidW = dims.lidBlankW || 275, lidH = dims.lidBlankH || 225;
    const baseW = dims.baseBlankW || 286, baseH = dims.baseBlankH || 236;
    const lidCenterX = originX + 10 + lidW / 2;
    const baseCenterX = originX + 10 + lidW + (dims.layoutGap || 35) + baseW / 2;
    switch (defectType) {
      case 'rgb': return { x: lidCenterX, y: originY + 10 + lidH * 0.35 };
      case 'tac': return { x: lidCenterX, y: originY + 10 + lidH * 0.55 };
      case 'outline': return { x: lidCenterX, y: originY + 10 + lidH * 0.75 };
      case 'overprint': return { x: baseCenterX, y: originY + 10 + baseH * 0.5 };
      case 'glue': return { x: originX + 10 + 20, y: originY + 10 + 20 };
      default: return { x: 0, y: 0 };
    }
  }

  const glueW = dims.glueW;
  const panelW = dims.panelW;
  const panelH = dims.panelH;
  const mainY = originY + (dims.totalH - panelH) / 2;
  const frontCenterX = originX + glueW + panelW * 1.5;
  const frontCenterY = mainY + panelH / 2;

  switch (defectType) {
    case 'rgb':
      return { x: frontCenterX, y: mainY + 68 };
    case 'overprint':
      return { x: frontCenterX, y: mainY + 165 };
    case 'tac':
      return { x: frontCenterX, y: mainY + 105 };
    case 'outline':
      return { x: frontCenterX, y: mainY + 86 };
    case 'glue':
      return { x: originX + glueW / 2, y: frontCenterY };
    default:
      return { x: 0, y: 0 };
  }
}

function updateDefectMarkerPosition() {
  if (!activeDefect || !defectMarker) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.width / dpr;
  const h = canvas.height / dpr;
  const sx = w / 2 + state.pan.x + activeDefect.x * state.zoom;
  const sy = h / 2 + state.pan.y + activeDefect.y * state.zoom;
  defectMarker.style.left = `${sx}px`;
  defectMarker.style.top = `${sy}px`;
  defectMarker.style.transform = 'translate(-50%, -50%)';
}

function dismissDefectMarker() {
  if (defectDismissTimer) {
    clearTimeout(defectDismissTimer);
    defectDismissTimer = null;
  }
  if (defectMarker) {
    defectMarker.classList.remove('opacity-100', 'scale-100', 'pointer-events-auto');
    defectMarker.classList.add('opacity-0', 'scale-75', 'pointer-events-none');
  }
  activeDefect = null;
}

if (defectMarker) {
  defectMarker.addEventListener('click', (e) => {
    e.stopPropagation();
    dismissDefectMarker();
    showToast('已关闭缺陷靶向准星');
  });
}

function focusDefect(defectType, title) {
  // Toggle off if clicking the already active defect
  if (activeDefect && activeDefect.type === defectType) {
    dismissDefectMarker();
    showToast('已关闭缺陷靶向准星');
    return;
  }

  const pt = getDefectModelCoords(defectType);
  activeDefect = { x: pt.x, y: pt.y, title, type: defectType, locked: true };

  // Ensure artwork layer is visible for inspection
  state.layers.artwork = true;
  const artBtn = document.getElementById('toggleArtLayer');
  if (artBtn) artBtn.classList.remove('opacity-35');

  // Center the defect position
  state.pan.x = -pt.x * state.zoom;
  state.pan.y = -pt.y * state.zoom;

  renderWorkbench({ sync3D: false });
  drawRulers();
  updateDefectMarkerPosition();

  const badgeText = document.getElementById('defectMarkerBadgeText');
  if (badgeText) badgeText.textContent = title;
  else if (defectMarkerBadge) defectMarkerBadge.textContent = title;

  defectMarker.classList.remove('opacity-0', 'scale-75', 'pointer-events-none');
  defectMarker.classList.add('opacity-100', 'scale-100', 'pointer-events-auto');

  if (defectDismissTimer) clearTimeout(defectDismissTimer);
  defectDismissTimer = setTimeout(() => {
    dismissDefectMarker();
  }, 5000);

  showToast(`已靶向定位: ${title} (点击卡片、准星或按 Esc 可退出)`);
}

// Connect 5 Preflight Diagnostic Cards with Click Focus & Hover Preview
const diagCardsMeta = [
  { id: 'diagCardRgb', type: 'rgb', title: '🔴 RGB 色域预警 (需转 FOGRA39 CMYK)' },
  { id: 'diagCardOverprint', type: 'overprint', title: '⚠️ K100 纯黑掏色 (套印位移露白点)' },
  { id: 'diagCardTac', type: 'tac', title: '🔥 TAC 340% 墨量超标 (慢干粘脏危险区)' },
  { id: 'diagCardOutline', type: 'outline', title: '🔤 活动活字对象 (未转曲跳字风险)' },
  { id: 'diagCardGlue', type: 'glue', title: '⛔ 15mm 糊盒粘口油墨残留 (脱胶崩盒风险)' }
];

diagCardsMeta.forEach(c => {
  const cardEl = document.getElementById(c.id);
  if (cardEl) {
    cardEl.addEventListener('click', () => {
      focusDefect(c.type, c.title);
    });
    cardEl.addEventListener('mouseenter', () => {
      if (activeDefect && activeDefect.locked) return; // Do not disturb active locked defect
      const pt = getDefectModelCoords(c.type);
      activeDefect = { x: pt.x, y: pt.y, title: c.title, type: c.type, locked: false };
      updateDefectMarkerPosition();
      const badgeText = document.getElementById('defectMarkerBadgeText');
      if (badgeText) badgeText.textContent = c.title;
      else if (defectMarkerBadge) defectMarkerBadge.textContent = c.title;
      defectMarker.classList.remove('opacity-0', 'scale-75', 'pointer-events-none');
      defectMarker.classList.add('opacity-100', 'scale-100', 'pointer-events-auto');
    });
    cardEl.addEventListener('mouseleave', () => {
      if (activeDefect && !activeDefect.locked) {
        dismissDefectMarker();
      }
    });
  }
});

/* ----------------------------------------------------
 * Zoom & Pan Controls (with Native Cursor-Anchored Wheel Zoom)
 * ---------------------------------------------------- */
const zoomLevelText = document.getElementById('zoomLevelText');
document.getElementById('zoomInBtn').addEventListener('click', () => {
  state.zoom = Math.min(3.2, state.zoom + 0.15);
  zoomLevelText.textContent = `${Math.round(state.zoom * 100)}%`;
  renderWorkbench({ sync3D: false });
  drawRulers();
  updateDefectMarkerPosition();
});
document.getElementById('zoomOutBtn').addEventListener('click', () => {
  state.zoom = Math.max(0.35, state.zoom - 0.15);
  zoomLevelText.textContent = `${Math.round(state.zoom * 100)}%`;
  renderWorkbench({ sync3D: false });
  drawRulers();
  updateDefectMarkerPosition();
});
function autoFitCanvasZoom(options = {}) {
  const dims = getPresetDimensions();
  const rect = container.getBoundingClientRect();
  const availW = Math.max(240, rect.width - 48);
  const availH = Math.max(200, rect.height - 48);
  const needW = (dims.totalW || 560) + 120;
  const needH = (dims.totalH || 380) + 120;
  const fit = Math.min(1.0, Math.max(0.5, Math.min(availW / needW, availH / needH)));
  state.zoom = Math.round(fit * 100) / 100;
  state.pan = { x: 0, y: 0 };
  zoomLevelText.textContent = `${Math.round(state.zoom * 100)}%`;
  if (options.render !== false) {
    renderWorkbench({ sync3D: false });
    drawRulers();
    updateDefectMarkerPosition();
  }
}
document.getElementById('zoomFitBtn').addEventListener('click', () => {
  autoFitCanvasZoom({ render: true });
});

// Native Mouse Wheel Zoom Centered at Cursor Anchor
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const mouseX = e.clientX - rect.left - rect.width / 2;
  const mouseY = e.clientY - rect.top - rect.height / 2;

  const oldZoom = state.zoom;
  const factor = e.deltaY < 0 ? 1.15 : 0.87;
  const newZoom = Math.min(3.5, Math.max(0.35, oldZoom * factor));
  if (Math.abs(newZoom - oldZoom) < 0.001) return;

  state.pan.x = mouseX - (mouseX - state.pan.x) * (newZoom / oldZoom);
  state.pan.y = mouseY - (mouseY - state.pan.y) * (newZoom / oldZoom);
  state.zoom = newZoom;

  zoomLevelText.textContent = `${Math.round(state.zoom * 100)}%`;
  renderWorkbench({ sync3D: false });
  drawRulers();
  updateDefectMarkerPosition();
}, { passive: false });

// 2D Dieline Panel Hit-Testing Engine for Bidirectional 2D <-> 3D Linkage
function getDielinePanelAtPoint(worldPxX, worldPxY) {
  const dims = getPresetDimensions();
  if (!dims) return null;
  const originX = -dims.totalW / 2;
  const originY = -dims.totalH / 2;
  const lx = worldPxX - originX;
  const ly = worldPxY - originY;

  if (dims.type === 'fefco0427') {
    const L = dims.L || 220;
    const W = dims.W || 150;
    const H = dims.H || 60;
    const sideW = dims.sideAssemblyW || 128;
    if (lx >= sideW && lx <= sideW + L && ly >= 0 && ly <= H) return 'front';
    if (lx >= sideW && lx <= sideW + L && ly >= H && ly <= H + W) return 'top';
    if (lx >= sideW && lx <= sideW + L && ly >= H + W && ly <= H + W + H) return 'back';
    if (lx >= sideW && lx <= sideW + L && ly >= H * 2 + W && ly <= H * 2 + W * 2) return 'bottom';
    if (lx >= 0 && lx <= sideW && ly >= H * 2 + W && ly <= H * 2 + W * 2) return 'left';
    if (lx >= sideW + L && lx <= sideW + L + sideW && ly >= H * 2 + W && ly <= H * 2 + W * 2) return 'right';
    return null;
  }

  if (dims.type === 'rigid_box') {
    const lidW = dims.lidBlankW || 275;
    const lidH = dims.lidBlankH || 225;
    if (lx >= 0 && lx <= lidW && ly >= 0 && ly <= lidH) return 'top';
    const baseW = dims.baseBlankW || 286;
    const baseH = dims.baseBlankH || 236;
    const baseX = lidW + 35;
    if (lx >= baseX && lx <= baseX + baseW && ly >= 0 && ly <= baseH) return 'bottom';
    return null;
  }

  if (dims.type === 'label_roll') return null;

  // Standard Folding Cartons (driven by unified getBoxPanelLayout)
  const layout = getBoxPanelLayout(dims);
  const order = ['glue', 'left', 'front', 'right', 'back', 'top', 'bottom'];
  for (const faceName of order) {
    const r = layout.panels && layout.panels[faceName];
    if (r && lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h) {
      return faceName;
    }
  }

  return null;
}

// Canvas Drag & Pan Handlers with Precise Click Detection
canvas.addEventListener('mousedown', (e) => {
  state.isDragging = true;
  state.canvasMouseDownPos = { x: e.clientX, y: e.clientY };
  state.dragStart = { x: e.clientX - state.pan.x, y: e.clientY - state.pan.y };
  canvas.style.cursor = 'grabbing';
});

window.addEventListener('mousemove', (e) => {
  if (state.hudDragging) return; // 拖动探针面板时暂停画布采样，避免读数抖动
  if (state.isDragging) {
    state.pan.x = e.clientX - state.dragStart.x;
    state.pan.y = e.clientY - state.dragStart.y;
    renderWorkbench({ sync3D: false });
    drawRulers();
    updateDefectMarkerPosition();
  }

  // Live Densitometer Sampling at Cursor Position & Panel Hit Testing
  const rect = canvas.getBoundingClientRect();
  const clientX = e.clientX;
  const clientY = e.clientY;
  const relX = (clientX - rect.left) / rect.width;
  const relY = (clientY - rect.top) / rect.height;

  if (relX >= 0 && relX <= 1 && relY >= 0 && relY <= 1) {
    // True CAD physical coordinates accounting for pan, zoom and preset scale factor
    const worldPxX = (clientX - rect.left - rect.width / 2 - state.pan.x) / state.zoom;
    const worldPxY = (clientY - rect.top - rect.height / 2 - state.pan.y) / state.zoom;
    const pxPerMm = getWorldPxPerMm();
    const mmX = Math.round(worldPxX / pxPerMm);
    const mmY = Math.round(worldPxY / pxPerMm);
    state.mouseMm = { x: mmX, y: mmY };
    const hudPosEl = document.getElementById('hudPosText');
    if (hudPosEl) hudPosEl.textContent = `X ${mmX} · Y ${mmY} mm`;

    // Update cursor style if hovering over a clickable dieline panel
    if (!state.isDragging) {
      const hoveredPanel = getDielinePanelAtPoint(worldPxX, worldPxY);
      canvas.style.cursor = hoveredPanel ? 'pointer' : 'crosshair';
    }

    // Real Pixel-level Spectrophotometer Densitometer (仅在有效图稿域内读数，画布外置灰保护)
    const activeDims = typeof getPresetDimensions === 'function' ? getPresetDimensions() : { totalW: 400, totalH: 280 };
    const insideSheet = state.workMode !== 'EMPTY' &&
      Math.abs(worldPxX) <= activeDims.totalW / 2 &&
      Math.abs(worldPxY) <= activeDims.totalH / 2;

    if (!insideSheet) {
      const setDash = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
      setDash('hudCVal', '—'); setDash('hudMVal', '—'); setDash('hudYVal', '—');
      setDash('hudKVal', '—'); setDash('hudTacVal', '—'); setDash('hudDensityVal', '—');
      setDash('hudLabVal', '光标移入图稿区域采样');
      const deEl = document.getElementById('hudDeltaEVal');
      if (deEl) { deEl.textContent = 'ΔE₀₀ —'; deEl.className = 'text-slate-400 font-bold'; }
      const bgEl = document.getElementById('hudDeltaEBadge');
      if (bgEl) {
        bgEl.textContent = state.workMode === 'EMPTY' ? '待接单' : '画布外';
        bgEl.className = 'px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-500 border border-slate-300 text-[9px] font-sans font-semibold truncate max-w-[140px]';
      }
    } else {
      const dpr = window.devicePixelRatio || 1;
      const canvasPxX = Math.floor((clientX - rect.left) * dpr);
      const canvasPxY = Math.floor((clientY - rect.top) * dpr);
      let sampledR = 255, sampledG = 255, sampledB = 255;
      if (canvasPxX >= 0 && canvasPxX < canvas.width && canvasPxY >= 0 && canvasPxY < canvas.height) {
        try {
          const p = ctx.getImageData(canvasPxX, canvasPxY, 1, 1).data;
          if (p[3] > 0) { sampledR = p[0]; sampledG = p[1]; sampledB = p[2]; }
        } catch (e) {}
      }

      let c = 0, m = 0, y = 0, k = 0, tac = 0;
      let lab = { L: 100, a: 0, b: 0 };
      let gamutDe = 0;
      if (typeof PrintGuardColor !== 'undefined') {
        const gcrVal = (state.workMode === 'DEMO_SANDBOX' && state.isTacFixed) ? 0.90 : 0.65;
        const cmyk = PrintGuardColor.srgbToCmyk({ r: sampledR, g: sampledG, b: sampledB }, { gcr: gcrVal });
        c = Math.round(cmyk.c * 100);
        m = Math.round(cmyk.m * 100);
        y = Math.round(cmyk.y * 100);
        k = Math.round(cmyk.k * 100);
        // PrintGuardColor.srgbToCmyk 的 c/m/y/k 为 0~1，tac 为 0~400 整数百分比，绝不再乘 100
        tac = typeof cmyk.tac === 'number' && cmyk.tac <= 4.01
          ? Math.round(cmyk.tac * 100)
          : Math.round((cmyk.c + cmyk.m + cmyk.y + cmyk.k) * 100);
        lab = PrintGuardColor.srgbToLab({ r: sampledR, g: sampledG, b: sampledB }, 'D50');
        // 物理真值：对比当前像素原色 Lab 与 FOGRA39 四色软打样还原色 Lab 的色域裁剪色差 ΔE00
        if (typeof PrintGuardColor.cmykToSrgb === 'function' && typeof PrintGuardColor.ciede2000 === 'function') {
          const prfRgb = PrintGuardColor.cmykToSrgb(cmyk);
          const labPrf = PrintGuardColor.srgbToLab({
            r: Math.max(0, Math.min(255, Math.round(prfRgb.r))),
            g: Math.max(0, Math.min(255, Math.round(prfRgb.g))),
            b: Math.max(0, Math.min(255, Math.round(prfRgb.b)))
          }, 'D50');
          gamutDe = PrintGuardColor.ciede2000(lab, labPrf);
        }
      } else {
        const kVal = 1 - Math.max(sampledR / 255, sampledG / 255, sampledB / 255);
        c = Math.round(((1 - sampledR / 255 - kVal) / (1 - kVal || 1)) * 100);
        m = Math.round(((1 - sampledG / 255 - kVal) / (1 - kVal || 1)) * 100);
        y = Math.round(((1 - sampledB / 255 - kVal) / (1 - kVal || 1)) * 100);
        k = Math.round(kVal * 100);
        tac = c + m + y + k;
      }
      const opticalD = (0.05 + (tac / 400) * 1.85).toFixed(2);

      document.getElementById('hudCVal').textContent = `${c}%`;
      document.getElementById('hudMVal').textContent = `${m}%`;
      document.getElementById('hudYVal').textContent = `${y}%`;
      document.getElementById('hudKVal').textContent = `${k}%`;
      document.getElementById('hudTacVal').textContent = `${tac}%`;
      document.getElementById('hudDensityVal').textContent = opticalD;

      const labEl = document.getElementById('hudLabVal');
      if (labEl) {
        labEl.textContent = `L* ${lab.L.toFixed(1)} a* ${lab.a >= 0 ? '+' : ''}${lab.a.toFixed(1)} b* ${lab.b >= 0 ? '+' : ''}${lab.b.toFixed(1)}`;
      }
      const deltaEEl = document.getElementById('hudDeltaEVal');
      if (deltaEEl) {
        deltaEEl.textContent = `ΔE₀₀ ${gamutDe.toFixed(2)}`;
        deltaEEl.className = gamutDe <= 1.5 ? 'text-emerald-600 font-bold' : gamutDe <= 3.0 ? 'text-amber-600 font-bold' : 'text-rose-500 font-bold';
      }
      const badgeEl = document.getElementById('hudDeltaEBadge');
      if (badgeEl) {
        const shortStatus = gamutDe <= 1.5 ? '色域内' : gamutDe <= 3.0 ? '轻微偏移' : '溢色风险';
        badgeEl.textContent = shortStatus;
        badgeEl.title = `该点原色相对 FOGRA39 软打样的色域偏移 ΔE₀₀ = ${gamutDe.toFixed(2)}`;
        badgeEl.className = gamutDe <= 1.5
          ? 'px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 text-[9px] font-sans font-semibold truncate max-w-[140px]'
          : gamutDe <= 3.0
          ? 'px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 border border-amber-500/30 text-[9px] font-sans font-semibold truncate max-w-[140px]'
          : 'px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 border border-rose-500/30 text-[9px] font-sans font-semibold truncate max-w-[140px]';
      }
    }

    drawRulers();

    if (state.showLoupe) {
      renderLoupe(clientX - rect.left, clientY - rect.top);
    }
  }
});

window.addEventListener('mouseup', (e) => {
  if (state.canvasMouseDownPos) {
    const dist = Math.hypot(e.clientX - state.canvasMouseDownPos.x, e.clientY - state.canvasMouseDownPos.y);
    if (dist < 6) {
      const rect = canvas.getBoundingClientRect();
      if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
        const worldPxX = (e.clientX - rect.left - rect.width / 2 - state.pan.x) / state.zoom;
        const worldPxY = (e.clientY - rect.top - rect.height / 2 - state.pan.y) / state.zoom;
        const clickedPanel = getDielinePanelAtPoint(worldPxX, worldPxY);
        if (clickedPanel) {
          highlightFace(clickedPanel);
        } else if (activeDefect) {
          dismissDefectMarker();
        }
      }
    }
  }
  state.isDragging = false;
  state.canvasMouseDownPos = null;
  canvas.style.cursor = 'crosshair';
});

/* ----------------------------------------------------
 * Optical Loupe (20x 显微镜) Engine
 * ---------------------------------------------------- */
const toggleLoupeBtn = document.getElementById('toggleLoupeBtn');
toggleLoupeBtn.addEventListener('click', () => {
  state.showLoupe = !state.showLoupe;
  loupeContainer.classList.toggle('hidden', !state.showLoupe);
  toggleLoupeBtn.classList.toggle('is-active', state.showLoupe);
  showToast(state.showLoupe ? '已开启 20x 网眼显微镜，移动鼠标观察网点与露白' : '显微镜已收起');
});

function renderLoupe(sourceX, sourceY) {
  loupeContainer.style.left = `${sourceX + 25}px`;
  loupeContainer.style.top = `${sourceY - 80}px`;

  const dpr = window.devicePixelRatio || 1;
  const sampleSize = 35;
  const targetSize = loupeCanvas.width;

  loupeCtx.clearRect(0, 0, targetSize, targetSize);
  loupeCtx.imageSmoothingEnabled = false;

  loupeCtx.drawImage(
    canvas,
    (sourceX - sampleSize / 2) * dpr,
    (sourceY - sampleSize / 2) * dpr,
    sampleSize * dpr,
    sampleSize * dpr,
    0,
    0,
    targetSize,
    targetSize
  );

  // Simulated Halftone Rosette Pattern
  loupeCtx.save();
  loupeCtx.strokeStyle = 'rgba(6, 182, 212, 0.45)';
  loupeCtx.lineWidth = 1;
  loupeCtx.beginPath();
  loupeCtx.arc(targetSize / 2, targetSize / 2, targetSize * 0.35, 0, Math.PI * 2);
  loupeCtx.stroke();
  loupeCtx.restore();
}


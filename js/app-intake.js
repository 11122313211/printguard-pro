/* ====================================================================
 * PrintGuard Pro · Densitometer HUD, Artwork/PDF/DXF Intake & Alignment (js/app-intake.js)
 * ==================================================================== */
/* ----------------------------------------------------
 * Densitometer HUD — 右侧停靠默认态 / 拆出自由浮窗 / 折叠 / 自由调宽
 * 默认停靠在右侧检视栏下半区（零遮挡 2D 刀模）；
 * 可一键拆出为自由浮窗（拖动位置 + 拖拽边角调宽），或双击折叠为紧凑条。
 * ---------------------------------------------------- */
const densitometerHud = document.getElementById('densitometerHud');
const densitometerHudHeader = document.getElementById('densitometerHudHeader');
const densitometerHudBody = document.getElementById('densitometerHudBody');
const hudCollapseBtn = document.getElementById('hudCollapseBtn');
const hudFloatBtn = document.getElementById('hudFloatBtn');
const hudViewportEl = document.getElementById('canvasViewport');
const rightInspectorDock = document.getElementById('rightInspectorDock');
const rightDockVSplitter = document.getElementById('rightDockVSplitter');
const toggleRightDockBtn = document.getElementById('toggleRightDockBtn');
const HUD_POS_KEY = 'pg.hudPos';
const HUD_COLLAPSED_KEY = 'pg.hudCollapsed';

let hudAnchor = null;

function edgeAnchor(el, parentEl) {
  const w = el.offsetWidth, h = el.offsetHeight;
  const pw = parentEl.clientWidth, ph = parentEl.clientHeight;
  const x = parseFloat(el.style.left), y = parseFloat(el.style.top);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const right = x + w / 2 > pw / 2, bottom = y + h / 2 > ph / 2;
  return {
    ax: right ? 'right' : 'left', ay: bottom ? 'bottom' : 'top',
    ox: Math.max(4, Math.round(right ? pw - x - w : x)),
    oy: Math.max(4, Math.round(bottom ? ph - y - h : y))
  };
}

function applyEdgeAnchor(el, parentEl, a) {
  const w = el.offsetWidth, h = el.offsetHeight;
  const x = a.ax === 'right' ? parentEl.clientWidth - a.ox - w : a.ox;
  const y = a.ay === 'bottom' ? parentEl.clientHeight - a.oy - h : a.oy;
  el.style.left = Math.round(x) + 'px';
  el.style.top = Math.round(y) + 'px';
}

function isHudPositioned() { return state.hudFloating && densitometerHud.style.left !== ''; }

function pinHudToInline(px, py) {
  densitometerHud.style.left = px + 'px';
  densitometerHud.style.top = py + 'px';
  densitometerHud.style.right = 'auto';
  densitometerHud.style.bottom = 'auto';
}

function clampHudPosition() {
  if (!state.hudFloating || !isHudPositioned()) return;
  const x = Math.max(4, Math.min(parseFloat(densitometerHud.style.left), hudViewportEl.clientWidth - densitometerHud.offsetWidth - 4));
  const y = Math.max(4, Math.min(parseFloat(densitometerHud.style.top), hudViewportEl.clientHeight - densitometerHud.offsetHeight - 4));
  densitometerHud.style.left = x + 'px';
  densitometerHud.style.top = y + 'px';
}

function persistHudPosition() {
  try {
    if (isHudPositioned()) {
      const a = hudAnchor || edgeAnchor(densitometerHud, hudViewportEl);
      localStorage.setItem(HUD_POS_KEY, JSON.stringify({
        x: parseFloat(densitometerHud.style.left),
        y: parseFloat(densitometerHud.style.top),
        w: densitometerHud.offsetWidth,
        ax: a ? a.ax : 'left', ay: a ? a.ay : 'bottom',
        ox: a ? a.ox : 12, oy: a ? a.oy : 12
      }));
    }
  } catch (eHud) {}
}

/* 统一协调右侧停靠栏与中缝分隔条显隐 */
function syncRightDockVisibility() {
  if (!rightInspectorDock) return;
  const has3dDocked = !!state.splitView && (typeof pip3dAvailable === 'undefined' || pip3dAvailable);
  const hasHudDocked = !state.hudFloating;
  const shouldHideDock = state.rightDockCollapsed || (!has3dDocked && !hasHudDocked);
  rightInspectorDock.classList.toggle('is-collapsed', shouldHideDock);
  const sBar = document.getElementById('splitDragBar');
  if (sBar) sBar.classList.toggle('hidden', shouldHideDock);
  if (rightDockVSplitter) {
    rightDockVSplitter.classList.toggle('hidden', !(has3dDocked && hasHudDocked));
  }
  if (toggleRightDockBtn) {
    const active = !shouldHideDock;
    toggleRightDockBtn.classList.toggle('bg-sky-500/10', active);
    toggleRightDockBtn.classList.toggle('text-sky-800', active);
    toggleRightDockBtn.classList.toggle('border-sky-500/30', active);
    toggleRightDockBtn.classList.toggle('bg-white/75', !active);
    toggleRightDockBtn.classList.toggle('text-slate-600', !active);
    toggleRightDockBtn.classList.toggle('border-slate-900/10', !active);
  }
}

function setHudFloating(floating, silent = false) {
  state.hudFloating = !!floating;
  if (state.hudFloating) {
    densitometerHud.classList.remove('is-docked');
    densitometerHud.classList.add('is-floating');
    densitometerHudHeader.style.cursor = 'grab';
    hudViewportEl.appendChild(densitometerHud);
    if (!densitometerHud.style.width) densitometerHud.style.width = '368px';
    densitometerHud.style.height = '';
    // 默认贴左下留边距
    const initX = 12;
    const initY = Math.max(12, hudViewportEl.clientHeight - densitometerHud.offsetHeight - 12);
    pinHudToInline(initX, initY);
    clampHudPosition();
    hudAnchor = edgeAnchor(densitometerHud, hudViewportEl);
    if (hudFloatBtn) hudFloatBtn.title = '停靠回右侧检视栏';
  } else {
    densitometerHud.classList.remove('is-floating');
    densitometerHud.classList.add('is-docked');
    densitometerHudHeader.style.cursor = '';
    densitometerHud.style.left = '';
    densitometerHud.style.top = '';
    densitometerHud.style.right = '';
    densitometerHud.style.bottom = '';
    densitometerHud.style.width = '';
    densitometerHud.style.height = '';
    if (rightInspectorDock) rightInspectorDock.appendChild(densitometerHud);
    state.rightDockCollapsed = false;
    if (hudFloatBtn) hudFloatBtn.title = '拆出为自由浮窗';
  }
  syncRightDockVisibility();
  if (typeof resizeCanvas === 'function') resizeCanvas();
  if (typeof resize3DViewport === 'function') setTimeout(resize3DViewport, 40);
  if (!silent) showToast(state.hudFloating ? '分光光度计探针已拆出为自由浮窗（可拖动并拖拽边缘调宽）' : '分光光度计探针已停靠回右侧栏');
}

function setHudCollapsed(collapsed) {
  const hOld = isHudPositioned() ? densitometerHud.offsetHeight : 0;
  densitometerHudBody.classList.toggle('hidden', collapsed);
  densitometerHudHeader.classList.toggle('mb-0', collapsed);
  densitometerHudHeader.classList.toggle('pb-0', collapsed);
  densitometerHudHeader.classList.toggle('border-b-0', collapsed);
  hudCollapseBtn.textContent = collapsed ? '＋' : '−';
  try { localStorage.setItem(HUD_COLLAPSED_KEY, collapsed ? '1' : '0'); } catch (eHud) {}
  if (state.hudFloating && isHudPositioned() && hudAnchor && hudAnchor.ay === 'bottom') {
    const dh = hOld - densitometerHud.offsetHeight;
    if (dh) densitometerHud.style.top = (parseFloat(densitometerHud.style.top) + dh) + 'px';
  }
  if (state.hudFloating) {
    clampHudPosition();
    if (isHudPositioned()) hudAnchor = edgeAnchor(densitometerHud, hudViewportEl);
    persistHudPosition();
  } else {
    densitometerHud.style.height = '';
    if (typeof resize3DViewport === 'function') setTimeout(resize3DViewport, 40);
  }
}

let hudDragOffset = null;
let hudResizeState = null;

densitometerHudHeader.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || !state.hudFloating) return;
  if (e.target.closest('button')) return;
  e.preventDefault();
  e.stopPropagation();
  const vr = hudViewportEl.getBoundingClientRect();
  const r = densitometerHud.getBoundingClientRect();
  pinHudToInline(r.left - vr.left, r.top - vr.top);
  hudDragOffset = { x: e.clientX - r.left, y: e.clientY - r.top };
  state.hudDragging = true;
});

// 探针浮窗左右/右下自由调宽
densitometerHud.querySelectorAll('.pg-resize-handle').forEach(handle => {
  handle.addEventListener('mousedown', (e) => {
    if (!state.hudFloating || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const vr = hudViewportEl.getBoundingClientRect();
    const r = densitometerHud.getBoundingClientRect();
    pinHudToInline(r.left - vr.left, r.top - vr.top);
    hudResizeState = {
      dir: handle.dataset.resize,
      startX: e.clientX,
      startLeft: r.left - vr.left,
      startW: r.width
    };
    document.body.style.userSelect = 'none';
  });
});

window.addEventListener('mousemove', (e) => {
  if (hudResizeState) {
    const dx = e.clientX - hudResizeState.startX;
    const maxW = Math.min(540, hudViewportEl.clientWidth - 16);
    let newW = hudResizeState.startW;
    let newLeft = hudResizeState.startLeft;
    if (hudResizeState.dir.includes('e')) {
      newW = Math.max(296, Math.min(maxW, hudResizeState.startW + dx));
    } else if (hudResizeState.dir.includes('w')) {
      newW = Math.max(296, Math.min(maxW, hudResizeState.startW - dx));
      newLeft = hudResizeState.startLeft + (hudResizeState.startW - newW);
    }
    densitometerHud.style.width = Math.round(newW) + 'px';
    densitometerHud.style.left = Math.max(4, Math.round(newLeft)) + 'px';
    return;
  }
  if (!hudDragOffset) return;
  const vr = hudViewportEl.getBoundingClientRect();
  const x = e.clientX - vr.left - hudDragOffset.x;
  const y = e.clientY - vr.top - hudDragOffset.y;
  pinHudToInline(
    Math.max(4, Math.min(x, vr.width - densitometerHud.offsetWidth - 4)),
    Math.max(4, Math.min(y, vr.height - densitometerHud.offsetHeight - 4))
  );
});

window.addEventListener('mouseup', () => {
  if (hudResizeState) {
    hudResizeState = null;
    document.body.style.userSelect = '';
    clampHudPosition();
    hudAnchor = edgeAnchor(densitometerHud, hudViewportEl);
    persistHudPosition();
  }
  if (!hudDragOffset) return;
  hudDragOffset = null;
  state.hudDragging = false;
  clampHudPosition();
  hudAnchor = edgeAnchor(densitometerHud, hudViewportEl);
  persistHudPosition();
});

if (hudFloatBtn) {
  hudFloatBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setHudFloating(!state.hudFloating);
  });
}

hudCollapseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setHudCollapsed(!densitometerHudBody.classList.contains('hidden'));
});

densitometerHudHeader.addEventListener('dblclick', (e) => {
  if (e.target.closest('button')) return;
  setHudCollapsed(!densitometerHudBody.classList.contains('hidden'));
});

// 右侧栏显隐开关（天头按钮）
if (toggleRightDockBtn) {
  toggleRightDockBtn.addEventListener('click', () => {
    if (!state.splitView && state.hudFloating) {
      // 两个都拆出浮窗时，点击直接一键全部停靠回右侧栏
      setHudFloating(false, true);
      if (typeof set3DFloatingMode === 'function') set3DFloatingMode(false, true);
      state.rightDockCollapsed = false;
    } else {
      state.rightDockCollapsed = !state.rightDockCollapsed;
    }
    syncRightDockVisibility();
    if (typeof resizeCanvas === 'function') resizeCanvas();
    if (typeof resize3DViewport === 'function') setTimeout(resize3DViewport, 60);
  });
}

// 右侧栏上下高度拖拽分隔条（调节 3D 与探针高度比例）
if (rightDockVSplitter && rightInspectorDock) {
  let isDraggingV = false;
  let startY = 0;
  let startHudH = 0;
  rightDockVSplitter.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || state.hudFloating || !state.splitView) return;
    isDraggingV = true;
    startY = e.clientY;
    startHudH = densitometerHud.offsetHeight;
    rightDockVSplitter.classList.add('is-dragging');
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
  });
  window.addEventListener('mousemove', (e) => {
    if (!isDraggingV) return;
    const dockH = rightInspectorDock.clientHeight;
    const dy = e.clientY - startY;
    const nextHudH = Math.max(118, Math.min(dockH - 220, startHudH - dy));
    densitometerHud.style.height = Math.round(nextHudH) + 'px';
    densitometerHud.style.overflowY = 'auto';
    if (typeof resize3DViewport === 'function') resize3DViewport();
  });
  window.addEventListener('mouseup', () => {
    if (!isDraggingV) return;
    isDraggingV = false;
    rightDockVSplitter.classList.remove('is-dragging');
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    if (typeof resize3DViewport === 'function') resize3DViewport();
  });
  rightDockVSplitter.addEventListener('dblclick', () => {
    densitometerHud.style.height = '';
    densitometerHud.style.overflowY = '';
    if (typeof resize3DViewport === 'function') resize3DViewport();
  });
}

window.addEventListener('resize', scheduleReconcile);

(function restoreHudState() {
  try {
    if (localStorage.getItem(HUD_COLLAPSED_KEY) === '1') setHudCollapsed(true);
    const savedDockW = parseInt(localStorage.getItem('pg.rightDockWidth') || '', 10);
    if (rightInspectorDock) {
      if (Number.isFinite(savedDockW) && savedDockW >= 280 && savedDockW <= 680) {
        rightInspectorDock.style.width = savedDockW + 'px';
      } else {
        rightInspectorDock.style.width = (window.innerWidth < 1180 ? 306 : window.innerWidth >= 1600 ? 380 : 344) + 'px';
      }
    }
    syncRightDockVisibility();
  } catch (eHud) {}
})();

/* ----------------------------------------------------
 * 视口几何自适应 — 浮窗态按「锚点+边距」夹紧，防止被裁出视口
 * ---------------------------------------------------- */
let hudSettleTimer = null;
function reconcileFloatingTools() {
  const pipEl = document.getElementById('pip3dContainer');
  if (pipEl && pipEl.style.left && pipAnchor && !state.splitView && !isDraggingPip) {
    applyEdgeAnchor(pipEl, pipEl.offsetParent || document.body, pipAnchor);
    clampPipWithinParent();
  }
  if (state.hudFloating && !state.hudDragging && isHudPositioned() && hudAnchor) {
    applyEdgeAnchor(densitometerHud, hudViewportEl, hudAnchor);
    clampHudPosition();
    persistHudPosition();
  }
}
function scheduleReconcile() {
  if (hudSettleTimer) clearTimeout(hudSettleTimer);
  hudSettleTimer = setTimeout(() => {
    hudSettleTimer = null;
    reconcileFloatingTools();
  }, 120);
}
if (window.ResizeObserver && hudViewportEl) {
  new ResizeObserver(scheduleReconcile).observe(hudViewportEl);
}

/* ----------------------------------------------------
 * User Real File Upload (PDF / PNG / JPG / SVG / DXF) & Alignment Controls
 * ---------------------------------------------------- */
async function computeBufferSha256Hex(arrayBuffer) {
  try {
    if (window.crypto && crypto.subtle && arrayBuffer) {
      const hashBuf = await crypto.subtle.digest('SHA-256', arrayBuffer);
      return Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) {}
  return null;
}

function applyLoadedArtworkDataUrl(dataUrl, fileName, extraMeta) {
  const img = new Image();
  img.onload = () => {
    state.customImage = img;
    state.customImageName = fileName;
    state._artworkDataUrl = dataUrl;
    state.artworkPdfMeta = extraMeta || null;
    if (extraMeta && extraMeta.inspection !== undefined) {
      state.pdfInspection = extraMeta.inspection;
    } else if (!extraMeta || !extraMeta.fromPdf) {
      state.pdfInspection = null;
    }
    state.sourceColorMode = 'source'; // 载入真实文件默认 1:1 源文件原色直出
    state.customProofCache = null;
    state.customSeparationCache = null;
    state.manualAcks = {};
    state.operatorDecision = Object.assign({}, state.operatorDecision || {}, { decision: null });

    const dims = typeof getPresetDimensions === 'function' ? getPresetDimensions() : { totalW: 360, totalH: 245 };
    state.currentJobMeta = {
      name: fileName || '未命名工件',
      sha256: (extraMeta && extraMeta.sha256) || null,
      sourceType: (extraMeta && extraMeta.fromPdf) ? 'pdf' : 'image',
      widthMm: (extraMeta && extraMeta.widthMm) || Math.round(dims.totalW),
      heightMm: (extraMeta && extraMeta.heightMm) || Math.round(dims.totalH),
      pageIndex: (extraMeta && extraMeta.pageIndex) || 0,
      pageCount: (extraMeta && extraMeta.pageCount) || 1,
      hasArtwork: true,
      naturalWidth: img.naturalWidth || img.width || 0,
      naturalHeight: img.naturalHeight || img.height || 0,
      sheetWidthMm: (extraMeta && extraMeta.widthMm) || dims.totalW,
      sheetHeightMm: (extraMeta && extraMeta.heightMm) || dims.totalH
    };

    setWorkMode('REAL_JOB', { silent: true });
    updateArtworkCardUI();
    renderWorkbench();
    syncCanvasTo3DTexture();
    if (state.preset === 'custom_dxf') build3DBoxStructure();
    if (typeof requestSoftProofInWorker === 'function') requestSoftProofInWorker(img);
    refreshTruthAudit();

    const dimHint = (extraMeta && extraMeta.widthMm)
      ? `（${extraMeta.widthMm}×${extraMeta.heightMm}mm，第 ${(extraMeta.pageIndex || 0) + 1}/${extraMeta.pageCount || 1} 页）`
      : `（${img.naturalWidth}×${img.naturalHeight}px）`;
    const auditReport = state.latestAuditReport;
    const blockerHint = (auditReport && auditReport.counts && auditReport.counts.failed > 0)
      ? ` · 检出 ${auditReport.counts.failed} 项阻断问题！`
      : '';
    showToast(`已载入真实文件：${fileName} ${dimHint}${blockerHint}`, blockerHint ? 'warning' : 'success');
    if (auditReport && auditReport.counts && (auditReport.counts.failed > 0 || auditReport.counts.warnings > 0)) {
      if (typeof openFlyoutDrawer === 'function') openFlyoutDrawer('preflight');
    }
  };
  img.onerror = () => {
    showToast('无法解析该图像内容，请检查文件是否损坏。', 'error');
  };
  img.src = dataUrl;
}

async function renderPdfFromBase64(pdfBase64, fileName, pageIndex = 0) {
  const apiBase = (location.protocol === 'http:' || location.protocol === 'https:') ? '' : 'http://127.0.0.1:8787';
  showToast(`正在深度体检并渲染 PDF 第 ${pageIndex + 1} 页…`, 'info');
  try {
    let res = await fetch(`${apiBase}/api/inspect-pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pdfBase64, page: pageIndex, dpi: 200 })
    });
    if (res.status === 404) {
      res = await fetch(`${apiBase}/api/render-pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pdfBase64, page: pageIndex, dpi: 200 })
      });
    }
    const data = await res.json();
    if (!res.ok || !data || !data.ok || !data.dataUrl) {
      throw new Error((data && data.error) || `HTTP ${res.status}`);
    }
    applyLoadedArtworkDataUrl(data.dataUrl, fileName, {
      fromPdf: true,
      fileName,
      sha256: data.sha256 || null,
      pageCount: data.pageCount || 1,
      pageIndex: data.pageIndex || 0,
      widthMm: data.widthMm,
      heightMm: data.heightMm,
      dpi: data.dpi,
      rawBase64: pdfBase64,
      inspectEngine: data.inspectEngine || 'unknown',
      inspectionSupported: !!data.inspectionSupported,
      inspection: data.inspection || null
    });
  } catch (err) {
    showToast(`PDF 体检与渲染失败：${err && err.message ? err.message : err}（请确认本机 python server.py 正在运行）`, 'error', 4500);
  }
}

function loadArtworkFile(file) {
  if (!file) return;
  const lowerName = String(file.name || '').toLowerCase();

  // 1) 真实 DXF 刀模文件
  if (lowerName.endsWith('.dxf')) {
    file.arrayBuffer().then(async (buf) => {
      const sha256 = await computeBufferSha256Hex(buf);
      const text = new TextDecoder('utf-8').decode(buf);
      if (typeof handleDxfStringImport === 'function') {
        handleDxfStringImport(text, file.name, false, sha256);
      }
    }).catch(() => {
      const r = new FileReader();
      r.onload = (ev) => {
        if (typeof handleDxfStringImport === 'function') handleDxfStringImport(String(ev.target.result || ''), file.name);
      };
      r.readAsText(file);
    });
    return;
  }

  // 2) 真实 PDF 文件 → 调用本地 server.py /api/inspect-pdf 深度体检 + 200 DPI 渲染
  if (file.type === 'application/pdf' || lowerName.endsWith('.pdf')) {
    const r = new FileReader();
    r.onload = (ev) => {
      const dataUrl = String(ev.target.result || '');
      const b64 = dataUrl.includes(',') ? dataUrl.split(',', 2)[1] : dataUrl;
      renderPdfFromBase64(b64, file.name, 0);
    };
    r.onerror = () => showToast('读取 PDF 文件失败，请重试。', 'error');
    r.readAsDataURL(file);
    return;
  }

  // 3) 真实位图 / 矢量图像 (PNG / JPG / WEBP / SVG) + 计算真实 SHA-256 指纹
  if (!file.type.startsWith('image/')) {
    showToast('请上传真实包装文件 (PDF / DXF / PNG / JPG / WEBP / SVG)！', 'warning');
    return;
  }
  Promise.all([
    file.arrayBuffer().then(computeBufferSha256Hex).catch(() => null),
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => resolve(ev.target.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    })
  ]).then(([sha256, dataUrl]) => {
    applyLoadedArtworkDataUrl(dataUrl, file.name, { fromPdf: false, sha256 });
  }).catch(() => {
    showToast('读取设计稿文件失败，请重试。', 'error');
  });
}

function updateArtworkCardUI() {
  const banner = document.getElementById('artworkStatusBanner');
  const nameText = document.getElementById('artworkFileName');
  const alignBar = document.getElementById('artworkAlignBar');
  const alignName = document.getElementById('alignFileNameLabel');
  const alignMeta = document.getElementById('alignFileMetaLabel');
  const pdfPager = document.getElementById('alignPdfPager');
  const pdfPageText = document.getElementById('alignPdfPageText');
  const modeFullBtn = document.getElementById('alignModeFullBtn');
  const modeFrontBtn = document.getElementById('alignModeFrontBtn');
  const scaleInput = document.getElementById('alignScaleInput');
  const scaleVal = document.getElementById('alignScaleVal');
  const oxInput = document.getElementById('alignOffsetXInput');
  const oyInput = document.getElementById('alignOffsetYInput');

  if (state.customImage) {
    if (banner) banner.classList.remove('hidden');
    if (nameText) nameText.textContent = state.customImageName || '真实图稿已生效';
    if (alignBar) alignBar.classList.remove('hidden');
    if (alignName) {
      alignName.textContent = state.customImageName || '真实设计稿';
      alignName.title = state.customImageName || '真实设计稿';
    }
    if (alignMeta) {
      if (state.artworkPdfMeta && state.artworkPdfMeta.widthMm) {
        alignMeta.textContent = `${state.artworkPdfMeta.widthMm}×${state.artworkPdfMeta.heightMm}mm`;
      } else if (state.customImage.naturalWidth) {
        alignMeta.textContent = `${state.customImage.naturalWidth}×${state.customImage.naturalHeight}px`;
      } else {
        alignMeta.textContent = '';
      }
    }
    if (pdfPager) {
      const multiPage = !!(state.artworkPdfMeta && state.artworkPdfMeta.pageCount > 1);
      pdfPager.classList.toggle('hidden', !multiPage);
      pdfPager.classList.toggle('flex', multiPage);
      if (multiPage && pdfPageText) {
        pdfPageText.textContent = `${(state.artworkPdfMeta.pageIndex || 0) + 1}/${state.artworkPdfMeta.pageCount}`;
      }
    }
    const isFrontOnly = state.artworkFitMode === 'front_only';
    if (modeFullBtn) modeFullBtn.classList.toggle('is-active', !isFrontOnly);
    if (modeFrontBtn) modeFrontBtn.classList.toggle('is-active', isFrontOnly);
    const colorSourceBtn = document.getElementById('alignColorSourceBtn');
    const colorProofBtn = document.getElementById('alignColorProofBtn');
    const colorDeltaBadge = document.getElementById('alignColorDeltaBadge');
    const isProofMode = state.sourceColorMode === 'proof_cmyk';
    if (colorSourceBtn) colorSourceBtn.classList.toggle('is-active', !isProofMode);
    if (colorProofBtn) colorProofBtn.classList.toggle('is-active', isProofMode);
    if (colorDeltaBadge) {
      if (isProofMode && state.customProofCache) {
        colorDeltaBadge.textContent = `均ΔE ${state.customProofCache.avgDeltaE.toFixed(1)} · 溢色 ${state.customProofCache.outOfGamutPct.toFixed(0)}%`;
        colorDeltaBadge.title = `源文件与 FOGRA39 软打样色差：均值 ΔE₀₀ ${state.customProofCache.avgDeltaE.toFixed(2)}，峰值 ${state.customProofCache.maxDeltaE.toFixed(2)}，超标像素占比 ${state.customProofCache.outOfGamutPct.toFixed(1)}%`;
        colorDeltaBadge.classList.remove('hidden');
      } else {
        colorDeltaBadge.textContent = '1:1 源色';
        colorDeltaBadge.title = '当前 2D 与 3D 均按 1:1 源文件原色无损直出';
        colorDeltaBadge.classList.remove('hidden');
      }
    }
    const tr = state.artworkTransform || { scale: 1.0, offsetX: 0, offsetY: 0 };
    if (scaleInput) scaleInput.value = String(tr.scale || 1.0);
    if (scaleVal) scaleVal.textContent = `${Math.round((tr.scale || 1.0) * 100)}%`;
    if (oxInput) oxInput.value = String(Math.round(tr.offsetX || 0));
    if (oyInput) oyInput.value = String(Math.round(tr.offsetY || 0));
  } else {
    if (banner) banner.classList.add('hidden');
    if (alignBar) alignBar.classList.add('hidden');
  }
}

function clearCustomArtwork() {
  state.customImage = null;
  state.customImageName = null;
  state.artworkPdfMeta = null;
  state.pdfInspection = null;
  state.ingestDraft = null;
  state.currentJobMeta = null;
  state.workshopGateResult = null;
  state.manualAcks = {};
  state.customDxf = null;
  state._dxfRawText = null;
  state.customDxfName = null;
  state.preset = 'reverse_tuck';
  state.artworkFitMode = 'full_sheet';
  state.artworkTransform = { scale: 1.0, offsetX: 0, offsetY: 0 };
  state.sourceColorMode = 'source';
  state.customProofCache = null;
  state.customSeparationCache = null;
  state._artworkDataUrl = null;
  const inp = document.getElementById('artworkFileInput');
  if (inp) inp.value = '';
  if (dxfInfoBanner) dxfInfoBanner.classList.add('hidden');
  updateArtworkCardUI();
  exitToEmptyIntake();
  showToast('已关闭当前工件，返回待接单引导态。');
}

const headerImportFileBtn = document.getElementById('headerImportFileBtn');
if (headerImportFileBtn) {
  headerImportFileBtn.addEventListener('click', () => {
    const inp = document.getElementById('artworkFileInput');
    if (inp) inp.click();
  });
}

// 轻量真实图稿对齐微调条事件绑定（实时同步 2D 与 3D）
(function wireArtworkAlignControls() {
  const modeFull = document.getElementById('alignModeFullBtn');
  const modeFront = document.getElementById('alignModeFrontBtn');
  const scaleInput = document.getElementById('alignScaleInput');
  const scaleVal = document.getElementById('alignScaleVal');
  const oxInput = document.getElementById('alignOffsetXInput');
  const oyInput = document.getElementById('alignOffsetYInput');
  const resetBtn = document.getElementById('alignResetBtn');
  const clearBtn = document.getElementById('alignClearBtn');
  const prevPdfBtn = document.getElementById('alignPdfPrevBtn');
  const nextPdfBtn = document.getElementById('alignPdfNextBtn');

  const syncArtworkView = () => {
    renderWorkbench();
    syncCanvasTo3DTexture();
  };
  if (modeFull) modeFull.addEventListener('click', () => {
    state.artworkFitMode = 'full_sheet';
    updateArtworkCardUI();
    syncArtworkView();
  });
  if (modeFront) modeFront.addEventListener('click', () => {
    state.artworkFitMode = 'front_only';
    updateArtworkCardUI();
    syncArtworkView();
  });
  const colorSourceBtn = document.getElementById('alignColorSourceBtn');
  const colorProofBtn = document.getElementById('alignColorProofBtn');
  if (colorSourceBtn) colorSourceBtn.addEventListener('click', () => {
    state.sourceColorMode = 'source';
    updateArtworkCardUI();
    syncArtworkView();
    showToast('已切换为【源文件原色 1:1 直出】模式（2D/3D 无损呈现源文件原色）');
  });
  if (colorProofBtn) colorProofBtn.addEventListener('click', () => {
    state.sourceColorMode = 'proof_cmyk';
    if (state.customImage) {
      if (typeof requestSoftProofInWorker !== 'function' || !requestSoftProofInWorker(state.customImage)) {
        getRealFileProofCanvas(state.customImage);
      }
    }
    updateArtworkCardUI();
    syncArtworkView();
    showToast('已切换为【FOGRA39 CMYK 印刷软打样】模式，真实模拟四色胶印色域压缩');
  });
  if (scaleInput) scaleInput.addEventListener('input', (e) => {
    const sc = parseFloat(e.target.value) || 1.0;
    state.artworkTransform = Object.assign({}, state.artworkTransform || { offsetX: 0, offsetY: 0 }, { scale: sc });
    if (scaleVal) scaleVal.textContent = `${Math.round(sc * 100)}%`;
    syncArtworkView();
  });
  if (oxInput) oxInput.addEventListener('input', (e) => {
    const ox = parseFloat(e.target.value) || 0;
    state.artworkTransform = Object.assign({}, state.artworkTransform || { scale: 1.0, offsetY: 0 }, { offsetX: ox });
    syncArtworkView();
  });
  if (oyInput) oyInput.addEventListener('input', (e) => {
    const oy = parseFloat(e.target.value) || 0;
    state.artworkTransform = Object.assign({}, state.artworkTransform || { scale: 1.0, offsetX: 0 }, { offsetY: oy });
    syncArtworkView();
  });
  if (resetBtn) resetBtn.addEventListener('click', () => {
    state.artworkTransform = { scale: 1.0, offsetX: 0, offsetY: 0 };
    updateArtworkCardUI();
    syncArtworkView();
  });
  if (clearBtn) clearBtn.addEventListener('click', clearCustomArtwork);
  if (prevPdfBtn) prevPdfBtn.addEventListener('click', () => {
    const m = state.artworkPdfMeta;
    if (m && m.rawBase64 && m.pageIndex > 0) renderPdfFromBase64(m.rawBase64, m.fileName, m.pageIndex - 1);
  });
  if (nextPdfBtn) nextPdfBtn.addEventListener('click', () => {
    const m = state.artworkPdfMeta;
    if (m && m.rawBase64 && m.pageIndex + 1 < m.pageCount) renderPdfFromBase64(m.rawBase64, m.fileName, m.pageIndex + 1);
  });

  // 中央 2D 画布直接支持拖入真实文件 (PDF / PNG / JPG / SVG / DXF)
  const vp = document.getElementById('canvasViewport');
  if (vp) {
    vp.addEventListener('dragover', (e) => {
      e.preventDefault();
      vp.classList.add('ring-2', 'ring-sky-500/60', 'ring-inset');
    });
    vp.addEventListener('dragleave', () => {
      vp.classList.remove('ring-2', 'ring-sky-500/60', 'ring-inset');
    });
    vp.addEventListener('drop', (e) => {
      e.preventDefault();
      vp.classList.remove('ring-2', 'ring-sky-500/60', 'ring-inset');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) loadArtworkFile(file);
    });
  }
})();

const clearArtworkBtn = document.getElementById('clearArtworkBtn');
if (clearArtworkBtn) {
  clearArtworkBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    clearCustomArtwork();
  });
}

const artworkFileInput = document.getElementById('artworkFileInput');
artworkFileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) loadArtworkFile(file);
  e.target.value = ''; // Allow re-uploading the same file
});

// Drag-and-Drop file import on main canvas viewport
['dragenter', 'dragover'].forEach(eventName => {
  container.addEventListener(eventName, (e) => {
    e.preventDefault();
    e.stopPropagation();
    container.classList.add('ring-2', 'ring-cadCyan', 'ring-inset');
  });
});
['dragleave', 'drop'].forEach(eventName => {
  container.addEventListener(eventName, (e) => {
    e.preventDefault();
    e.stopPropagation();
    container.classList.remove('ring-2', 'ring-cadCyan', 'ring-inset');
  });
});

/* ----------------------------------------------------
 * Industrial Barcode & Prepress BWR Event Listeners
 * ---------------------------------------------------- */
const barcodeTypeSelect = document.getElementById('barcodeTypeSelect');
const barcodeCodeInput = document.getElementById('barcodeCodeInput');
const bwrSlider = document.getElementById('bwrSlider');
const bwrValText = document.getElementById('bwrValText');
const barcodeQuietZoneStatus = document.getElementById('barcodeQuietZoneStatus');

function updateBarcodeQuietZoneAudit() {
  if (typeof BarcodeBwrEngine === 'undefined') return;
  try {
    const model = BarcodeBwrEngine.compileBarcodeModel({
      type: state.barcode.type,
      text: state.barcode.code,
      bwrMm: state.barcode.bwrMm
    });
    if (barcodeQuietZoneStatus) {
      const leftAudit = model.quietZoneAudit && model.quietZoneAudit.left;
      if (leftAudit && model.quietZoneAudit.compliant) {
        barcodeQuietZoneStatus.textContent = `${leftAudit.actualMm.toFixed(2)} mm ≥ ${leftAudit.minRequiredMm.toFixed(2)} mm (PASSED)`;
        barcodeQuietZoneStatus.className = 'text-emerald-600 font-bold';
      } else if (leftAudit) {
        barcodeQuietZoneStatus.textContent = `静区亏缺 ${leftAudit.shortfallMm.toFixed(2)} mm (WARN)`;
        barcodeQuietZoneStatus.className = 'text-rose-500 font-bold';
      }
    }
  } catch (e) {
    if (barcodeQuietZoneStatus) {
      barcodeQuietZoneStatus.textContent = `条码参数异常 (${(e.message || '').slice(0, 18)}...)`;
      barcodeQuietZoneStatus.className = 'text-rose-500 font-bold';
    }
  }
}

if (barcodeTypeSelect) {
  barcodeTypeSelect.addEventListener('change', (e) => {
    state.barcode.type = e.target.value;
    if (state.barcode.type === 'EAN-13' && barcodeCodeInput.value.length !== 12 && barcodeCodeInput.value.length !== 13) {
      barcodeCodeInput.value = '6901234567895';
      state.barcode.code = '6901234567895';
    }
    updateBarcodeQuietZoneAudit();
    renderWorkbench();
    syncCanvasTo3DTexture();
    showToast(`已切换条码制式: ${state.barcode.type}`);
  });
}

if (barcodeCodeInput) {
  barcodeCodeInput.addEventListener('input', (e) => {
    state.barcode.code = e.target.value.trim();
    updateBarcodeQuietZoneAudit();
    renderWorkbench();
    syncCanvasTo3DTexture();
  });
}

if (bwrSlider) {
  bwrSlider.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    state.barcode.bwrMm = val;
    if (bwrValText) bwrValText.textContent = `${val.toFixed(3)} mm`;
    updateBarcodeQuietZoneAudit();
    renderWorkbench();
    syncCanvasTo3DTexture();
  });
}

/* ----------------------------------------------------
 * DXF Reverse Dieline Importer Event Listeners
 * ---------------------------------------------------- */
const dxfFileInput = document.getElementById('dxfFileInput');
const resetPresetDxfBtn = document.getElementById('resetPresetDxfBtn');
const dxfInfoBanner = document.getElementById('dxfInfoBanner');
const dxfFileNameText = document.getElementById('dxfFileNameText');
const dxfStatsText = document.getElementById('dxfStatsText');
const dxfBoundsText = document.getElementById('dxfBoundsText');

function handleDxfStringImport(dxfText, filename, silent, sha256) {
  if (typeof PrintGuardDxf === 'undefined') {
    showToast('DXF 解析引擎未加载', 'warning');
    return;
  }
  try {
    const parsed = PrintGuardDxf.parseDxfString(dxfText);
    if (!parsed || !parsed.entities || parsed.entities.length === 0) {
      showToast('DXF 文件未解析到有效实体', 'warning');
      return;
    }
    const normalized = parsed.getNormalizedEntities ? parsed.getNormalizedEntities({ origin: 'bottom-left', scaleToMm: true }) : null;
    parsed.normalized = normalized;
    state.customDxf = parsed;
    state._dxfRawText = dxfText;   // 持久化：保留 DXF 原始文本
    state.customDxfName = filename || null;
    state.preset = 'custom_dxf';

    const dispW = normalized ? normalized.widthMm : parsed.bounds.width;
    const dispH = normalized ? normalized.heightMm : parsed.bounds.height;

    // Update UI
    if (dxfInfoBanner) dxfInfoBanner.classList.remove('hidden');
    if (resetPresetDxfBtn) resetPresetDxfBtn.classList.remove('hidden');
    if (dxfFileNameText) dxfFileNameText.textContent = filename || '外部DXF刀模';
    if (dxfStatsText) {
      const cutCount = (parsed.classified.cut || []).length;
      const creaseCount = (parsed.classified.crease || []).length;
      dxfStatsText.textContent = `刀线:${cutCount} 折线:${creaseCount} (共${parsed.entities.length})`;
    }
    if (dxfBoundsText) {
      dxfBoundsText.textContent = `${dispW.toFixed(1)} × ${dispH.toFixed(1)} mm`;
    }

    const dimsText = document.getElementById('canvasDimsText');
    if (dimsText) dimsText.textContent = `外部DXF刀模: ${dispW.toFixed(1)} × ${dispH.toFixed(1)} mm`;
    const activeBadge = document.getElementById('activePresetBadge');
    if (activeBadge) activeBadge.textContent = '外部导入 DXF 刀模';

    if (!state.currentJobMeta) {
      state.currentJobMeta = {
        name: filename || '外部 DXF 刀模',
        sha256: sha256 || null,
        sourceType: 'dxf',
        widthMm: Number(dispW.toFixed(1)),
        heightMm: Number(dispH.toFixed(1)),
        pageIndex: 0,
        pageCount: 1,
        hasArtwork: !!state.customImage
      };
    } else {
      state.currentJobMeta.widthMm = Number(dispW.toFixed(1));
      state.currentJobMeta.heightMm = Number(dispH.toFixed(1));
      state.currentJobMeta.sheetWidthMm = dispW;
      state.currentJobMeta.sheetHeightMm = dispH;
      if (sha256 && !state.currentJobMeta.sha256) state.currentJobMeta.sha256 = sha256;
    }
    setWorkMode('REAL_JOB', { silent: true });
    renderWorkbench();
    drawRulers();
    build3DBoxStructure();
    refreshTruthAudit();
    if (!silent) showToast(`成功逆向解析外部 DXF 刀模 (${parsed.entities.length} 个实体)`, 'success');
  } catch (err) {
    console.error('DXF parse error:', err);
    showToast('DXF 解析失败: ' + err.message, 'warning');
  }
}

if (dxfFileInput) {
  dxfFileInput.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const sha256 = await computeSha256Hex(buf);
      const text = new TextDecoder('utf-8').decode(buf);
      handleDxfStringImport(text, file.name, false, sha256);
    } catch (err) {
      showToast('读取 DXF 文件失败: ' + (err && err.message ? err.message : String(err)), 'error');
    }
    e.target.value = '';
  });
}

if (resetPresetDxfBtn) {
  resetPresetDxfBtn.addEventListener('click', () => {
    state.customDxf = null;
    state._dxfRawText = null;     // 同步清除持久化附件，防止恢复时复活
    state.customDxfName = null;
    state.preset = 'reverse_tuck';
    if (dxfInfoBanner) dxfInfoBanner.classList.add('hidden');
    if (resetPresetDxfBtn) resetPresetDxfBtn.classList.add('hidden');
    if (boxPresetSelect) boxPresetSelect.value = 'reverse_tuck';
    boxPresetSelect.dispatchEvent(new Event('change'));
    showToast('已恢复预设包装盒型');
  });
}

// Support drag and drop of .dxf and artwork image files onto container
container.addEventListener('dragover', (e) => {
  e.preventDefault();
  e.stopPropagation();
});
container.addEventListener('drop', (e) => {
  e.preventDefault();
  e.stopPropagation();
  container.classList.remove('ring-2', 'ring-cadCyan', 'ring-inset');
  const dt = e.dataTransfer;
  if (dt && dt.files && dt.files.length > 0) {
    const file = dt.files[0];
    if (file.name.toLowerCase().endsWith('.dxf')) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        handleDxfStringImport(ev.target.result, file.name);
      };
      reader.readAsText(file);
    } else {
      loadArtworkFile(file);
    }
  }
});

/* ----------------------------------------------------
 * Packaging Box Preset Change Handler
 * ---------------------------------------------------- */
const boxPresetSelect = document.getElementById('boxPresetSelect');
boxPresetSelect.addEventListener('change', (e) => {
  state.preset = e.target.value;
  const dims = document.getElementById('canvasDimsText');
  const specSub = document.getElementById('specSubstrateText');
  const specDim = document.getElementById('specDimText');
  const specK = document.getElementById('specKFactorText');
  const specG = document.getElementById('specGlueWidthText');

  if (state.preset === 'fefco0427') {
    dims.textContent = '飞机盒展开尺寸: 476 × 480 mm';
    specSub.textContent = '350g E坑特硬牛皮瓦楞 (2.0mm)';
    specDim.textContent = '220×150×60 mm (自锁飞机盒)';
    specK.textContent = '2.00 mm (双压痕)';
    specG.textContent = '0.0 mm (环保免胶)';
  } else if (state.preset === 'rigid_box') {
    dims.textContent = '天地盒展开尺寸: 591.5 × 266 mm';
    specSub.textContent = '1200g 工业高密灰板 + 157g 铜版';
    specDim.textContent = '160×110×48 mm (天盖内净空+1.5mm)';
    specK.textContent = '2.00 mm (90° V-Groove)';
    specG.textContent = '15.0 mm (包边贴角)';
  } else if (state.preset === 'reverse_tuck') {
    dims.textContent = '盒身展开尺寸: 360 × 245 mm';
    specSub.textContent = '350g 单铜卡纸';
    specDim.textContent = '110×70×40 mm';
    specK.textContent = '0.45 mm';
    specG.textContent = '15.0 mm';
  } else if (state.preset === 'drawer_sleeve') {
    dims.textContent = '套筒展开尺寸: 380 × 260 mm';
    specSub.textContent = '400g 金银卡纸';
    specDim.textContent = '130×80×45 mm';
    specK.textContent = '0.50 mm';
    specG.textContent = '14.0 mm';
  } else if (state.preset === 'auto_lock') {
    dims.textContent = '锁底盒展开尺寸: 370 × 255 mm';
    specSub.textContent = '350g 灰底白卡纸';
    specDim.textContent = '105×75×50 mm';
    specK.textContent = '0.48 mm';
    specG.textContent = '16.0 mm';
  } else {
    dims.textContent = '卷筒标签规格: 100 × 150 mm (R18圆角)';
    specSub.textContent = '80g 格拉辛底铜版胶';
    specDim.textContent = '100×150 mm (圆角)';
    specK.textContent = '0.00 mm (模切)';
    specG.textContent = '无 (背胶)';
  }

  const pMap = {
    reverse_tuck: '管式反插盒 (RTC)',
    fefco0427: '自锁飞机盒 (FEFCO 0427)',
    rigid_box: '精装天地盖 (Rigid Lid & Base)',
    auto_lock: '自动锁底盒 (Snap-Lock)',
    drawer_sleeve: '抽屉滑盒 (Sleeve Tray)',
    label_roll: '特种不干胶标签 (Roll Label)'
  };
  const pBadge = document.getElementById('activePresetBadge');
  if (pBadge) pBadge.textContent = pMap[state.preset] || state.preset;
  const tName = document.getElementById('toolbarPresetName');
  // Link DieCuttingKerfEngine presets
  const kerfBlade = document.getElementById('kerfBladeSelect');
  const kerfMat = document.getElementById('kerfMatSelect');
  const kerfCal = document.getElementById('kerfCaliperInput');
  if (kerfMat && kerfCal) {
    if (state.preset === 'fefco0427') {
      kerfMat.value = 'corrugated';
      kerfCal.value = '2.00';
      if (kerfBlade) kerfBlade.value = '2.0pt';
    } else if (state.preset === 'rigid_box') {
      kerfMat.value = 'greyboard';
      kerfCal.value = '1.80';
      if (kerfBlade) kerfBlade.value = '2.0pt';
    } else {
      kerfMat.value = 'cardboard';
      kerfCal.value = '0.45';
      if (kerfBlade) kerfBlade.value = '2.0pt';
    }
    updateDieCuttingKerfSpecs();
  }

  // Reset Explode & Unbox states on box preset switch
  isExploded = false;
  isUnboxed = false;
  if (btnFoldExplode) btnFoldExplode.classList.remove('bg-amber-500/30', 'text-amber-800');
  if (btnFoldUnbox) btnFoldUnbox.classList.remove('bg-emerald-500/30', 'text-emerald-800');

  updatePreflightUI();
  updateHealthScore();
  renderWorkbench();
  drawRulers();
  build3DBoxStructure();
  syncCanvasTo3DTexture();
  showToast(`已切换至包装方案: ${e.target.options[e.target.selectedIndex].text}`);
});


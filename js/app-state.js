/* ====================================================================
 * PrintGuard Pro · Application State, CMYK Core & Toast (js/app-state.js)
 * ==================================================================== */
/* ----------------------------------------------------
 * Application State Store
 * ---------------------------------------------------- */
const __rawState = {
  preset: 'reverse_tuck',
  isRgbFixed: false,
  isOverprintBlack: false,
  isTacFixed: false,
  isOutlined: false,
  isGlueCleaned: false,
  bleedMm: 3.0,
  misregistrationMm: 0.25,
  trapMode: 'normal', // 'none' (0mm), 'normal' (0.08mm), 'heavy' (0.15mm)
  activePlate: 'all', // 'all', 'c', 'm', 'y', 'k', 'foil', 'uv', 'cut'
  isPlateMonochrome: false,
  showTacHeatmap: false,
  showLoupe: false,
  layers: {
    artwork: true,
    cut: true,
    crease: true,
    dims: true
  },
  zoom: 1.0,
  pan: { x: 0, y: 0 },
  isDragging: false,
  dragStart: { x: 0, y: 0 },
  mouseMm: { x: 0, y: 0 },
  foldAngleDeg: 90,
  customImage: null,
  customImageName: null,
  artworkFitMode: 'full_sheet', // 'full_sheet' (整版展开图套刀模) | 'front_only' (仅贴正面主视觉)
  artworkTransform: { scale: 1.0, offsetX: 0, offsetY: 0 },
  artworkPdfMeta: null,         // 真实 PDF 元数据（页数/当前页/真实毫米尺寸/原文 base64）
  sourceColorMode: 'source',    // 'source' (1:1 源文件原色直出) | 'proof_cmyk' (FOGRA39 CMYK 软打样)
  render3dMode: 'proof',        // 'proof' (D50 印前色准模式) | 'studio' (展厅质感高光模式)
  customProofCache: null,       // { canvas, avgDeltaE, maxDeltaE, outOfGamutPct }
  customSeparationCache: null, // { c, m, y, k, cMono, mMono, yMono, kMono }
  defaultSeparationCache: null,
  pipMinimized: false,
  barcode: {
    type: 'EAN-13',
    code: '6901234567895',
    bwrMm: 0.025
  },
  customDxf: null,
  splitView: true,       // 默认右侧停靠检视模式（2D与3D+探针零遮挡并排）
  hudFloating: false,    // 分光光度计探针默认停靠在右侧栏下半区
  rightDockCollapsed: false,
  highlightedFace: null, // 'front', 'back', 'left', 'right', 'top', 'bottom', or null
  _artworkDataUrl: null, // 设计稿原始 dataURL（持久化用）
  _dxfRawText: null,     // DXF 原始文本（持久化用）
  customDxfName: null,
  workMode: 'EMPTY',     // 'EMPTY'（待接单引导）| 'REAL_JOB'（真实工件审稿）| 'DEMO_SANDBOX'（教学演示沙箱）
  currentJobMeta: null,  // { name, sha256, sourceType, widthMm, heightMm, pageIndex, pageCount, hasArtwork, naturalWidth, naturalHeight }
  pdfInspection: null,   // POST /api/inspect-pdf 返回的真实 PDF 体检结构
  ingestDraft: null,     // Illustrator 桥接推送的真实草稿体检数据
  workshopGateResult: null,
  manualAcks: {},        // { [checkId]: { acknowledged, note, at } }
  operatorDecision: { decision: null, operatorName: '', operatorNote: '' },
  latestAuditReport: null
};
/* 持久化：state 写入 -> 脏标记 -> 3s 防抖自动保存（见 initPersistence） */
var __pgAutosaver = null;
function __pgMarkDirty() { if (__pgAutosaver) __pgAutosaver.markDirty(); }
/* 撤销/重做：Proxy 顶层赋值前拍 before 快照（createUndoStack 内部批合并）；
   applySnapshot 回放期间抑制入栈，防止恢复动作被记为新撤销步 */
var __pgUndoStack = null;
var __pgUndoSuppressed = false;
function __pgOnBeforeChange() {
  if (!__pgUndoSuppressed && __pgUndoStack) __pgUndoStack.beginBatch();
}
const state = (typeof PrintGuardStore !== 'undefined' && PrintGuardStore.createStateProxy)
  ? PrintGuardStore.createStateProxy(__rawState, __pgMarkDirty, __pgOnBeforeChange)
  : __rawState;

/* ----------------------------------------------------
 * Industrial CMYK Color Separation Engine (物理级分色流水线)
 * ---------------------------------------------------- */
function industrialCmykPixel(rf, gf, bf, options = {}) {
  const cRaw = 1.0 - rf;
  const mRaw = 1.0 - gf;
  const yRaw = 1.0 - bf;
  const kRaw = Math.min(cRaw, Math.min(mRaw, yRaw));

  const gcr = options.gcr ?? (state.isTacFixed ? 0.85 : 0.65);
  const ucr = options.ucr ?? (state.isTacFixed ? 0.85 : 0.60);
  const maxTac = options.maxTac ?? (state.isTacFixed ? 2.80 : 3.40);

  const kVal = Math.min(1.0, kRaw * gcr);
  const removal = kRaw * ucr;

  let c = Math.max(0.0, cRaw - removal);
  let m = Math.max(0.0, mRaw - removal);
  let y = Math.max(0.0, yRaw - removal);
  let k = kVal;

  if (kRaw > 0.95) {
    k = 1.0;
    c = Math.min(0.15, c);
    m = Math.min(0.15, m);
    y = Math.min(0.15, y);
  }

  const tac = c + m + y + k;
  if (tac > maxTac) {
    const excess = tac - maxTac;
    const cmy = c + m + y || 1;
    c -= excess * (c / cmy);
    m -= excess * (m / cmy);
    y -= excess * (y / cmy);
  }

  return {
    c: Math.max(0.0, Math.min(1.0, c)),
    m: Math.max(0.0, Math.min(1.0, m)),
    y: Math.max(0.0, Math.min(1.0, y)),
    k: Math.max(0.0, Math.min(1.0, k))
  };
}

function generateSeparationPlates(source, options = {}) {
  if (!source) return null;
  let w = source.naturalWidth || source.width || 600;
  let h = source.naturalHeight || source.height || 400;

  // Restrict maximum resolution to keep memory and CPU low (instant 60fps)
  if (w > 1024 || h > 1024) {
    const scale = 1024 / Math.max(w, h);
    w = Math.round(w * scale);
    h = Math.round(h * scale);
  }

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  srcCtx.drawImage(source, 0, 0, w, h);

  let imgData;
  try {
    imgData = srcCtx.getImageData(0, 0, w, h);
  } catch (e) {
    console.error('Failed to getImageData for separation:', e);
    return null;
  }

  const pixels = imgData.data;
  const len = pixels.length;

  const channels = ['c', 'm', 'y', 'k', 'cMono', 'mMono', 'yMono', 'kMono'];
  const outCanvases = {};
  const outData = {};

  channels.forEach(ch => {
    const can = document.createElement('canvas');
    can.width = w;
    can.height = h;
    const ctx = can.getContext('2d');
    outCanvases[ch] = can;
    outData[ch] = ctx.createImageData(w, h);
  });

  const gcr = options.gcr ?? (state.isTacFixed ? 0.85 : 0.65);
  const ucr = options.ucr ?? (state.isTacFixed ? 0.85 : 0.60);
  const maxTac = options.maxTac ?? (state.isTacFixed ? 2.80 : 3.40);

  const cBuf = outData.c.data;
  const mBuf = outData.m.data;
  const yBuf = outData.y.data;
  const kBuf = outData.k.data;
  const cMonoBuf = outData.cMono.data;
  const mMonoBuf = outData.mMono.data;
  const yMonoBuf = outData.yMono.data;
  const kMonoBuf = outData.kMono.data;

  for (let i = 0; i < len; i += 4) {
    const a = pixels[i + 3];
    if (a < 5) continue;

    const rf = pixels[i] / 255.0;
    const gf = pixels[i + 1] / 255.0;
    const bf = pixels[i + 2] / 255.0;

    const res = industrialCmykPixel(rf, gf, bf, { gcr, ucr, maxTac });
    const c = res.c;
    const m = res.m;
    const y = res.y;
    const k = res.k;
    const af = a / 255.0;

    // 1. Color Proofing Channels on White Substrate
    // Cyan absorbs Red:
    cBuf[i] = Math.round(255 * (1.0 - c * af));
    cBuf[i + 1] = 255;
    cBuf[i + 2] = 255;
    cBuf[i + 3] = a;

    // Magenta absorbs Green:
    mBuf[i] = 255;
    mBuf[i + 1] = Math.round(255 * (1.0 - m * af));
    mBuf[i + 2] = 255;
    mBuf[i + 3] = a;

    // Yellow absorbs Blue:
    yBuf[i] = 255;
    yBuf[i + 1] = 255;
    yBuf[i + 2] = Math.round(255 * (1.0 - y * af));
    yBuf[i + 3] = a;

    // Key Black absorbs RGB:
    const kRgb = Math.round(255 * (1.0 - k * af));
    kBuf[i] = kRgb;
    kBuf[i + 1] = kRgb;
    kBuf[i + 2] = kRgb;
    kBuf[i + 3] = a;

    // 2. Monochrome CTP Film Plates (Aluminum base + exposed dot density)
    // Dot 0% = Light aluminum plate (240), Dot 100% = Exposed dark emulsion (25)
    const cDot = Math.round(240 - 215 * (c * af));
    cMonoBuf[i] = cDot;
    cMonoBuf[i + 1] = cDot;
    cMonoBuf[i + 2] = Math.min(255, cDot + 8);
    cMonoBuf[i + 3] = a;

    const mDot = Math.round(240 - 215 * (m * af));
    mMonoBuf[i] = mDot;
    mMonoBuf[i + 1] = mDot;
    mMonoBuf[i + 2] = Math.min(255, mDot + 8);
    mMonoBuf[i + 3] = a;

    const yDot = Math.round(240 - 215 * (y * af));
    yMonoBuf[i] = yDot;
    yMonoBuf[i + 1] = yDot;
    yMonoBuf[i + 2] = Math.min(255, yDot + 8);
    yMonoBuf[i + 3] = a;

    const kDot = Math.round(240 - 215 * (k * af));
    kMonoBuf[i] = kDot;
    kMonoBuf[i + 1] = kDot;
    kMonoBuf[i + 2] = Math.min(255, kDot + 8);
    kMonoBuf[i + 3] = a;
  }

  channels.forEach(ch => {
    outCanvases[ch].getContext('2d').putImageData(outData[ch], 0, 0);
  });

  return {
    c: outCanvases.c,
    m: outCanvases.m,
    y: outCanvases.y,
    k: outCanvases.k,
    cMono: outCanvases.cMono,
    mMono: outCanvases.mMono,
    yMono: outCanvases.yMono,
    kMono: outCanvases.kMono,
    width: w,
    height: h
  };
}

function createDefaultArtworkCanvas(w = 600, h = 400) {
  const can = document.createElement('canvas');
  can.width = w;
  can.height = h;
  const c = can.getContext('2d');

  const bgGradStart = state.isRgbFixed ? '#0284c7' : '#2563eb';
  const bgGradEnd = state.isRgbFixed ? '#0f766e' : '#7c3aed';

  const grad = c.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, bgGradStart);
  grad.addColorStop(1, bgGradEnd);
  c.fillStyle = grad;
  c.fillRect(0, 0, w, h);

  // Hero Graphic Accents
  c.fillStyle = 'rgba(255, 255, 255, 0.22)';
  c.beginPath();
  c.arc(w / 2, h * 0.35, 76, 0, Math.PI * 2);
  c.fill();

  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  c.font = 'bold 28px sans-serif';
  c.fillText('AUDIO ELITE ANC', w / 2, h * 0.35 + 10);
  c.font = 'bold 15px monospace';
  c.fillText('HI-RES WIRELESS HEADSET', w / 2, h * 0.35 + 36);

  return can;
}

function ensureSeparationCaches() {
  if (state.customImage) {
    if (!state.customSeparationCache || state.customSeparationCache._img !== state.customImage || state.customSeparationCache._tacFixed !== state.isTacFixed) {
      state.customSeparationCache = generateSeparationPlates(state.customImage);
      if (state.customSeparationCache) {
        state.customSeparationCache._img = state.customImage;
        state.customSeparationCache._tacFixed = state.isTacFixed;
      }
    }
  } else {
    if (!state.defaultSeparationCache || state.defaultSeparationCache._rgbFixed !== state.isRgbFixed || state.defaultSeparationCache._tacFixed !== state.isTacFixed) {
      const defCan = createDefaultArtworkCanvas(600, 400);
      state.defaultSeparationCache = generateSeparationPlates(defCan);
      if (state.defaultSeparationCache) {
        state.defaultSeparationCache._rgbFixed = state.isRgbFixed;
        state.defaultSeparationCache._tacFixed = state.isTacFixed;
      }
    }
  }
}

function getActiveSeparationPlate(plateKey, isMono) {
  ensureSeparationCaches();
  const cache = state.customImage ? state.customSeparationCache : state.defaultSeparationCache;
  if (!cache) return null;
  if (isMono) {
    return cache[plateKey + 'Mono'] || null;
  }
  return cache[plateKey] || null;
}

// Canvas References
const canvas = document.getElementById('proofingCanvas');
const ctx = canvas.getContext('2d');
const container = document.getElementById('canvasViewport');

const topRulerCanvas = document.getElementById('topRulerCanvas');
const topRulerCtx = topRulerCanvas.getContext('2d');
const leftRulerCanvas = document.getElementById('leftRulerCanvas');
const leftRulerCtx = leftRulerCanvas.getContext('2d');

const loupeCanvas = document.getElementById('loupeCanvas');
const loupeCtx = loupeCanvas.getContext('2d');
const loupeContainer = document.getElementById('loupeContainer');

// Toast Notification Engine with Rapid Auto-Dismiss, Hover Pause & Click-to-Close
let toastTimer = null;
function hideToast() {
  const toast = document.getElementById('toast');
  if (!toast) return;
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  // Explicitly remove visible & interactive classes to prevent CSS specificity conflict
  toast.classList.remove('opacity-100', 'translate-y-0', 'pointer-events-auto');
  toast.classList.add('opacity-0', 'translate-y-3', 'pointer-events-none');
}

function showToast(msg, type = 'success', customDuration) {
  const toast = document.getElementById('toast');
  const toastMsg = document.getElementById('toastMsg');
  const toastIcon = document.getElementById('toastIcon');
  if (!toast || !toastMsg || !toastIcon) return;
  
  // Clear previous timer immediately to avoid lingering/flashing
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }

  toastMsg.textContent = msg;

  // Clean previous type-specific styles
  toast.classList.remove(
    'border-emerald-500/80', 'text-emerald-800',
    'border-amber-500/80', 'text-amber-800', 'bg-amber-50/95',
    'border-rose-500/80', 'text-rose-800', 'bg-rose-50/95',
    'border-cyan-500/80', 'text-cyan-800'
  );

  if (type === 'success') {
    toast.classList.add('border-emerald-500/80', 'text-emerald-800');
    toastIcon.innerHTML = `<svg class="w-4 h-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>`;
  } else if (type === 'warning') {
    toast.classList.add('border-amber-500/80', 'text-amber-800', 'bg-amber-50/95');
    toastIcon.innerHTML = `<svg class="w-4 h-4 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>`;
  } else if (type === 'error') {
    toast.classList.add('border-rose-500/80', 'text-rose-800', 'bg-rose-50/95');
    toastIcon.innerHTML = `<svg class="w-4 h-4 text-rose-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`;
  } else {
    toast.classList.add('border-cyan-500/80', 'text-cyan-800');
    toastIcon.innerHTML = `<svg class="w-4 h-4 text-cadCyan" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`;
  }

  // Activate visible and interactive state
  toast.classList.remove('opacity-0', 'translate-y-3', 'pointer-events-none');
  toast.classList.add('opacity-100', 'translate-y-0', 'pointer-events-auto');

  // Fast, non-intrusive operational duration: 1.5s for success/info, 2.2s for warning/error
  const duration = customDuration || ((type === 'error' || type === 'warning') ? 2200 : 1500);

  toastTimer = setTimeout(() => {
    hideToast();
  }, duration);
}

const toastElement = document.getElementById('toast');
const toastCloseBtn = document.getElementById('toastCloseBtn');

if (toastElement) {
  toastElement.addEventListener('click', hideToast);

  // Hover to pause auto-dismiss
  toastElement.addEventListener('mouseenter', () => {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
  });

  toastElement.addEventListener('mouseleave', () => {
    if (!toastElement.classList.contains('opacity-0')) {
      toastTimer = setTimeout(hideToast, 1000);
    }
  });
}

if (toastCloseBtn) {
  toastCloseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    hideToast();
  });
}

// Dynamic Resizing with High-DPI support
function resizeCanvas() {
  const rect = container.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(360, rect.width - 20);
  const height = Math.max(300, rect.height - 20);

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';

  topRulerCanvas.width = width * dpr;
  topRulerCanvas.height = 20 * dpr;
  topRulerCanvas.style.width = width + 'px';
  topRulerCanvas.style.height = '20px';

  leftRulerCanvas.width = 24 * dpr;
  leftRulerCanvas.height = height * dpr;
  leftRulerCanvas.style.width = '24px';
  leftRulerCanvas.style.height = height + 'px';

  loupeCanvas.width = 176 * dpr;
  loupeCanvas.height = 176 * dpr;

  renderWorkbench();
  drawRulers();
}

/* ----------------------------------------------------
 * Preflight Health Score Engine
 * ---------------------------------------------------- */
function updateHealthScore() {
  const headerHealthBadge = document.getElementById('headerHealthBadge');
  const headerHealthDot = document.getElementById('headerHealthDot');
  const headerHealthText = document.getElementById('headerHealthText');

  if (state.workMode === 'EMPTY') {
    if (headerHealthText) headerHealthText.textContent = '等待接入工件';
    if (headerHealthBadge) {
      headerHealthBadge.className = 'h-7 hidden md:inline-flex items-center gap-1.5 px-2.5 rounded-full bg-slate-100/90 hover:bg-slate-200/80 text-slate-600 border border-slate-900/10 text-[11px] font-mono font-semibold transition cursor-pointer';
    }
    if (headerHealthDot) headerHealthDot.className = 'w-1.5 h-1.5 rounded-full bg-slate-400';
    const calloutEmpty = document.getElementById('overprintAlertCallout');
    if (calloutEmpty) calloutEmpty.classList.add('hidden');
    return;
  }

  if (state.workMode === 'REAL_JOB' && state.latestAuditReport) {
    const c = state.latestAuditReport.counts || {};
    let text = '真值体检已就绪';
    let tone = 'emerald';
    if ((c.failed || 0) > 0) {
      text = `${c.failed} 阻断${c.warnings ? ' · ' + c.warnings + ' 警告' : ''}`;
      tone = 'rose';
    } else if ((c.warnings || 0) > 0 || (c.unverified || 0) > 0) {
      text = `${c.warnings || 0} 警告 · ${c.unverified || 0} 待确认`;
      tone = 'amber';
    } else if ((c.passed || 0) > 0) {
      text = `真值体检通过 (${c.passed} 项)`;
      tone = 'emerald';
    }
    if (headerHealthText) headerHealthText.textContent = text;
    if (headerHealthBadge) {
      headerHealthBadge.className = tone === 'rose'
        ? 'h-7 hidden md:inline-flex items-center gap-1.5 px-2.5 rounded-full bg-rose-500/12 hover:bg-rose-500/20 text-rose-800 border border-rose-500/35 text-[11px] font-mono font-semibold transition cursor-pointer'
        : tone === 'amber'
        ? 'h-7 hidden md:inline-flex items-center gap-1.5 px-2.5 rounded-full bg-amber-500/12 hover:bg-amber-500/20 text-amber-800 border border-amber-500/30 text-[11px] font-mono font-semibold transition cursor-pointer'
        : 'h-7 hidden md:inline-flex items-center gap-1.5 px-2.5 rounded-full bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-800 border border-emerald-500/30 text-[11px] font-mono font-semibold transition cursor-pointer';
    }
    if (headerHealthDot) {
      headerHealthDot.className = tone === 'rose' ? 'w-1.5 h-1.5 rounded-full bg-rose-500'
        : (tone === 'amber' ? 'w-1.5 h-1.5 rounded-full bg-amber-500' : 'w-1.5 h-1.5 rounded-full bg-emerald-500');
    }
    const calloutReal = document.getElementById('overprintAlertCallout');
    if (calloutReal) calloutReal.classList.add('hidden');
    return;
  }

  // DEMO_SANDBOX 教学演示评分
  let score = 45;
  if (state.isRgbFixed) score += 12;
  if (state.isOverprintBlack) score += 15;
  if (state.isTacFixed) score += 10;
  if (state.isOutlined) score += 9;
  if (state.isGlueCleaned || state.preset === 'fefco0427') score += 9;

  const badge = document.getElementById('healthScoreBadge');
  if (badge) {
    badge.textContent = `健康度 ${score}%`;
    badge.className = score >= 95
      ? 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 border border-emerald-500/40'
      : 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-800 border border-amber-500/40';
  }

  if (headerHealthText) headerHealthText.textContent = `[演示] ${score >= 95 ? '合规' : '健康度'} ${score}%`;
  if (headerHealthBadge) {
    headerHealthBadge.className = score >= 95
      ? 'h-7 hidden md:inline-flex items-center gap-1.5 px-2.5 rounded-full bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-800 border border-emerald-500/30 text-[11px] font-mono font-semibold transition cursor-pointer'
      : 'h-7 hidden md:inline-flex items-center gap-1.5 px-2.5 rounded-full bg-amber-500/12 hover:bg-amber-500/20 text-amber-800 border border-amber-500/30 text-[11px] font-mono font-semibold transition cursor-pointer';
  }
  if (headerHealthDot) {
    headerHealthDot.className = score >= 95 ? 'w-1.5 h-1.5 rounded-full bg-emerald-500' : 'w-1.5 h-1.5 rounded-full bg-amber-500';
  }

  const callout = document.getElementById('overprintAlertCallout');
  const hasWhiteFlashing = !state.isOverprintBlack && state.misregistrationMm > 0.05 && state.activePlate === 'all' && state.trapMode === 'none';
  if (callout) callout.classList.toggle('hidden', !hasWhiteFlashing);
}


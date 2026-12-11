/* ====================================================================
 * PrintGuard Pro · Unified Truth Preflight, Review Decision & Export (js/app-report.js)
 * ==================================================================== */
/* ----------------------------------------------------
 * Preflight Compliance Report Modal Logic
 * ---------------------------------------------------- */
const reportModal = document.getElementById('reportModal');
let latestExplainedReport = null;
let reportExplainSeq = 0;

function escExplainHtml(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
}

/* ----------------------------------------------------
 * Unified Truth Audit, Pure Master-Sheet Metrics & Handoff Engine
 * ---------------------------------------------------- */
function focusNormalizedBbox(bboxNorm, title) {
  if (!Array.isArray(bboxNorm) || bboxNorm.length !== 4) return;
  const dims = typeof getPresetDimensions === 'function' ? getPresetDimensions() : { totalW: 360, totalH: 245 };
  const cx = (bboxNorm[0] + bboxNorm[2]) / 2;
  const cy = (bboxNorm[1] + bboxNorm[3]) / 2;
  const ptX = (cx - 0.5) * dims.totalW;
  const ptY = (cy - 0.5) * dims.totalH;
  activeDefect = { x: ptX, y: ptY, title: title || '缺陷定位', type: 'bbox_' + bboxNorm.join('_'), locked: true };
  state.pan.x = -ptX * state.zoom;
  state.pan.y = -ptY * state.zoom;
  renderWorkbench({ sync3D: false });
  drawRulers();
  updateDefectMarkerPosition();
  const badgeText = document.getElementById('defectMarkerBadgeText');
  if (badgeText) badgeText.textContent = title || '缺陷定位';
  if (defectMarker) {
    defectMarker.classList.remove('opacity-0', 'scale-75', 'pointer-events-none');
    defectMarker.classList.add('opacity-100', 'scale-100', 'pointer-events-auto');
  }
  showToast(`已在 2D 画布定位：${title || '缺陷区域'}（按 Esc 或点击准星关闭）`);
}

/* 物理真值 1：纯母版图稿区（无灰网格/无标尺）FOGRA39 软打样色域损失 ΔE₀₀ */
function computeCanvasDeltaEAudit(forceSync = false) {
  if (typeof PrintGuardColor === 'undefined') return null;
  if (state.workMode === 'EMPTY') return null;
  try {
    if (state.customImage) {
      const ck = typeof getProofCacheKey === 'function' ? getProofCacheKey(state.customImage) : null;
      let proof = (state.customProofCache && (!ck || state.customProofCache.key === ck) && state.customProofCache.canvas)
        ? state.customProofCache
        : null;
      if (!proof) {
        if (!forceSync && typeof requestSoftProofInWorker === 'function' && requestSoftProofInWorker(state.customImage)) {
          return null; // Worker 正在后台离屏计算，完成后自动回调 refreshTruthAudit()
        }
        proof = getRealFileProofCanvas(state.customImage);
      }
      if (!proof) return null;
      const de = Number(proof.avgDeltaE || 0);
      const maxDe = Number(proof.maxDeltaE || 0);
      const oog = Number(proof.outOfGamutPct || 0);
      return {
        deltaE: de,
        avgDeltaE: de,
        maxDeltaE: maxDe,
        outOfGamutPct: oog,
        samples: 1600,
        mode: 'source_vs_fogra39',
        evaluation: { labelZh: oog < 3 && de <= 1.8 ? '色域还原良好' : (oog < 15 ? '局部轻微溢色' : '显著溢色风险') }
      };
    }
    if (!masterSheetCanvas || !masterSheetCanvas.width || !masterSheetCanvas.height) return null;
    const mw = masterSheetCanvas.width;
    const mh = masterSheetCanvas.height;
    const data = masterSheetCtx.getImageData(0, 0, mw, mh).data;
    const GRID = 24;
    const gcr = state.isTacFixed ? 0.88 : 0.65;
    let sumDe = 0, maxDe = 0, oogCount = 0, valid = 0;
    for (let gy = 0; gy < GRID; gy++) {
      const py = Math.min(mh - 1, Math.floor(((gy + 0.5) / GRID) * mh));
      for (let gx = 0; gx < GRID; gx++) {
        const pxX = Math.min(mw - 1, Math.floor(((gx + 0.5) / GRID) * mw));
        const idx = (py * mw + pxX) * 4;
        if (data[idx + 3] < 240) continue;
        const r = data[idx], g = data[idx + 1], b = data[idx + 2];
        const cmyk = PrintGuardColor.srgbToCmyk({ r, g, b }, { gcr });
        const prf = PrintGuardColor.cmykToSrgb(cmyk);
        const labSrc = PrintGuardColor.srgbToLab({ r, g, b }, 'D50');
        const labPrf = PrintGuardColor.srgbToLab({
          r: Math.max(0, Math.min(255, Math.round(prf.r))),
          g: Math.max(0, Math.min(255, Math.round(prf.g))),
          b: Math.max(0, Math.min(255, Math.round(prf.b)))
        }, 'D50');
        const de = PrintGuardColor.ciede2000(labSrc, labPrf);
        sumDe += de;
        if (de > maxDe) maxDe = de;
        if (de > 2.5) oogCount++;
        valid++;
      }
    }
    if (!valid) return null;
    const avgDe = sumDe / valid;
    const oogPct = (oogCount / valid) * 100;
    return {
      deltaE: avgDe,
      avgDeltaE: avgDe,
      maxDeltaE: maxDe,
      outOfGamutPct: oogPct,
      samples: valid,
      mode: 'source_vs_fogra39',
      evaluation: { labelZh: oogPct < 3 && avgDe <= 1.8 ? '色域还原良好' : (oogPct < 15 ? '局部轻微溢色' : '显著溢色风险') }
    };
  } catch (err) {
    return null;
  }
}

/* 物理真值 2：纯母版 masterSheetCanvas 最大总墨量 TAC 与平均覆盖率实测（不含灰网格与标尺） */
function computeTacAudit() {
  if (typeof industrialCmykPixel !== 'function') return null;
  if (state.workMode === 'EMPTY') return null;
  if (!masterSheetCanvas || !masterSheetCanvas.width || !masterSheetCanvas.height) return null;
  try {
    const mw = masterSheetCanvas.width;
    const mh = masterSheetCanvas.height;
    const gcr = (state.workMode === 'DEMO_SANDBOX' && state.isTacFixed) ? 0.85 : 0.65;
    const ucr = (state.workMode === 'DEMO_SANDBOX' && state.isTacFixed) ? 0.85 : 0.60;
    const tacLimit = (state.workMode === 'DEMO_SANDBOX' && state.isTacFixed) ? 2.80 : 3.00;
    const pxData = masterSheetCtx.getImageData(0, 0, mw, mh).data;
    const GRID = 28;
    let tacPeak = 0, tacSum = 0, validSamples = 0;
    for (let gy = 0; gy < GRID; gy++) {
      const py = Math.min(mh - 1, Math.floor(((gy + 0.5) / GRID) * mh));
      for (let gx = 0; gx < GRID; gx++) {
        const pxX = Math.min(mw - 1, Math.floor(((gx + 0.5) / GRID) * mw));
        const idx = (py * mw + pxX) * 4;
        if (pxData[idx + 3] < 240) continue;
        const res = industrialCmykPixel(pxData[idx] / 255.0, pxData[idx + 1] / 255.0, pxData[idx + 2] / 255.0, { gcr, ucr, maxTac: 9.99 });
        const ptTac = res.c + res.m + res.y + res.k;
        if (ptTac > tacPeak) tacPeak = ptTac;
        tacSum += ptTac;
        validSamples++;
      }
    }
    if (!validSamples) return null;
    return {
      tacPeak,
      tacLimit,
      avgCoveragePct: (tacSum / validSamples) * 100,
      samples: validSamples
    };
  } catch (err) {
    return null;
  }
}

/* 物理真值 3：基于纯母版采集 CIP3 四色油墨覆盖率（供下游 PrintOps 消费） */
function sampleMasterCip3Summary() {
  if (state.workMode === 'EMPTY' || !masterSheetCanvas || !masterSheetCanvas.width) return null;
  if (typeof InkZoneEstimator === 'undefined') return null;
  try {
    const dims = typeof getPresetDimensions === 'function' ? getPresetDimensions() : { totalW: 360, totalH: 245 };
    const profile = InkZoneEstimator.analyzeInkZones(masterSheetCanvas, {
      x: 0, y: 0, width: masterSheetCanvas.width, height: masterSheetCanvas.height
    }, { numZones: 32, sheetWidthMm: dims.totalW });
    const avg = profile.avgCoverage || { c: 0, m: 0, y: 0, k: 0 };
    const tac = computeTacAudit();
    return {
      avgC: Number(avg.c || 0),
      avgM: Number(avg.m || 0),
      avgY: Number(avg.y || 0),
      avgK: Number(avg.k || 0),
      peakTacPct: tac ? Math.round(tac.tacPeak * 100) : null,
      zoneCount: (profile.zones && profile.zones.length) || 32,
      zones: profile.zones || []
    };
  } catch (e) {
    return null;
  }
}

function computeBarcodeQuietZoneAudit() {
  if (typeof BarcodeBwrEngine === 'undefined') return null;
  try {
    const model = BarcodeBwrEngine.compileBarcodeModel({
      type: state.barcode.type,
      text: state.barcode.code,
      bwrMm: state.barcode.bwrMm
    });
    const audit = model && model.quietZoneAudit;
    if (!audit || !audit.left) return null;
    return { compliant: !!audit.compliant, left: audit.left };
  } catch (e) {
    return null;
  }
}

function syncWorkModeUI() {
  const mode = state.workMode || 'EMPTY';
  const emptyOverlay = document.getElementById('emptyIntakeOverlay');
  if (emptyOverlay) emptyOverlay.classList.toggle('hidden', mode !== 'EMPTY');

  const vEmpty = document.getElementById('preflightEmptyView');
  const vReal = document.getElementById('preflightRealView');
  const vDemo = document.getElementById('preflightDemoView');
  if (vEmpty) vEmpty.classList.toggle('hidden', mode !== 'EMPTY');
  if (vReal) vReal.classList.toggle('hidden', mode !== 'REAL_JOB');
  if (vDemo) vDemo.classList.toggle('hidden', mode !== 'DEMO_SANDBOX');

  const modeDot = document.getElementById('headerJobModeDot');
  const modeTag = document.getElementById('headerJobModeTag');
  const presetBadge = document.getElementById('activePresetBadge');
  const intakeBadge = document.getElementById('intakeModeBadge');
  const intakeSummary = document.getElementById('intakeJobSummary');
  const clearBtn = document.getElementById('clearArtworkBtn');
  const sandboxToggleBtn = document.getElementById('toggleSandboxModeBtn');

  if (mode === 'EMPTY') {
    if (modeDot) modeDot.className = 'w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0';
    if (modeTag) { modeTag.textContent = '待接单'; modeTag.className = 'text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0'; }
    if (presetBadge) presetBadge.textContent = '未导入审稿工件';
    if (intakeBadge) { intakeBadge.textContent = '待接单'; intakeBadge.className = 'text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200'; }
    if (intakeSummary) intakeSummary.innerHTML = '<div class="text-slate-500 font-sans">尚未载入待审工件。请导入客户 PDF、DXF 刀模或设计图稿，或从 Illustrator 一键推送。</div>';
    if (clearBtn) clearBtn.classList.add('hidden');
    if (sandboxToggleBtn) sandboxToggleBtn.textContent = '打开演示沙箱';
  } else if (mode === 'REAL_JOB') {
    const job = state.currentJobMeta || {};
    if (modeDot) modeDot.className = 'w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0';
    if (modeTag) { modeTag.textContent = '真实审稿'; modeTag.className = 'text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-800 shrink-0'; }
    if (presetBadge) presetBadge.textContent = job.name || state.customImageName || state.customDxfName || '真实审稿工件';
    if (intakeBadge) { intakeBadge.textContent = 'REAL_JOB'; intakeBadge.className = 'text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-800 border border-emerald-500/30'; }
    if (intakeSummary) {
      const shaShort = job.sha256 ? String(job.sha256).slice(0, 16) : '本地未哈希';
      const dimStr = (job.widthMm && job.heightMm) ? `${job.widthMm} × ${job.heightMm} mm` : '—';
      intakeSummary.innerHTML =
        `<div class="font-sans font-semibold text-slate-800 truncate" title="${escExplainHtml(job.name || '')}">${escExplainHtml(job.name || '真实工件')}</div>` +
        `<div class="text-[10px] text-slate-500">尺寸：${escExplainHtml(dimStr)} · 来源：${escExplainHtml(job.sourceType || 'file')}</div>` +
        `<div class="text-[10px] text-slate-500">SHA-256：${escExplainHtml(shaShort)}</div>`;
    }
    if (clearBtn) clearBtn.classList.remove('hidden');
    if (sandboxToggleBtn) sandboxToggleBtn.textContent = '切至演示沙箱';
  } else {
    const presetNames = {
      reverse_tuck: '管式反插盒 (RTC)', fefco0427: 'FEFCO 0427 飞机盒', rigid_box: '刚性天地盖',
      auto_lock: '自锁底盒', drawer_sleeve: '抽屉套盒', label_roll: '卷筒标签', custom_dxf: '外部 DXF 刀模'
    };
    if (modeDot) modeDot.className = 'w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0';
    if (modeTag) { modeTag.textContent = '演示沙箱'; modeTag.className = 'text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/18 text-amber-800 shrink-0'; }
    if (presetBadge) presetBadge.textContent = presetNames[state.preset] || state.preset;
    if (intakeBadge) { intakeBadge.textContent = '演示沙箱'; intakeBadge.className = 'text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 border border-amber-500/30'; }
    if (intakeSummary) intakeSummary.innerHTML = '<div class="text-amber-800 font-sans">当前处于教学演示沙箱模式（内置缺陷样张）。拖入或导入任何真实文件将立即切换至真实审稿模式。</div>';
    if (clearBtn) clearBtn.classList.remove('hidden');
    if (sandboxToggleBtn) sandboxToggleBtn.textContent = '退出演示沙箱';
  }
}

function setWorkMode(mode, opts = {}) {
  state.workMode = mode;
  syncWorkModeUI();
  if (mode === 'DEMO_SANDBOX') {
    updatePreflightUI();
    renderWorkbench();
    syncCanvasTo3DTexture();
    refreshTruthAudit();
    if (!opts.silent) showToast('已进入教学演示沙箱（非真实工件）。', 'info');
  } else if (mode === 'EMPTY') {
    state.latestAuditReport = null;
    if (typeof dismissDefectMarker === 'function') dismissDefectMarker();
    renderWorkbench();
    updateHealthScore();
    const hudDeEl = document.getElementById('hudDeltaEVal');
    const hudBadgeEl = document.getElementById('hudDeltaEBadge');
    const hudTacEl = document.getElementById('hudTacVal');
    const hudDensEl = document.getElementById('hudDensityVal');
    const hudLabEl = document.getElementById('hudLabVal');
    ['hudCVal', 'hudMVal', 'hudYVal', 'hudKVal'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '--';
    });
    if (hudDeEl) { hudDeEl.textContent = '--'; hudDeEl.className = 'text-slate-400 font-bold'; }
    if (hudBadgeEl) { hudBadgeEl.textContent = '待接入'; hudBadgeEl.className = 'px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600 border border-slate-300 text-[9px] font-sans font-semibold'; }
    if (hudTacEl) hudTacEl.textContent = '--%';
    if (hudDensEl) hudDensEl.textContent = '画布外';
    if (hudLabEl) hudLabEl.textContent = '--';
  }
}

function enterDemoSandbox(silent = false) {
  state.customImage = null;
  state.customImageName = null;
  state.pdfInspection = null;
  state.ingestDraft = null;
  state.currentJobMeta = null;
  updateArtworkCardUI();
  setWorkMode('DEMO_SANDBOX', { silent });
}

function exitToEmptyIntake() {
  setWorkMode('EMPTY', { silent: true });
}

function renderRealAuditPanel(report) {
  const listEl = document.getElementById('realAuditCardList');
  const countsBar = document.getElementById('realAuditCountsBar');
  const verdictBadge = document.getElementById('realAuditVerdictBadge');
  if (!listEl || !report) return;

  const c = report.counts || {};
  if (countsBar) {
    countsBar.innerHTML =
      `<span class="px-1.5 py-0.5 rounded bg-rose-500/12 text-rose-700 border border-rose-500/30">阻断 ${c.failed || 0}</span>` +
      `<span class="px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-800 border border-amber-500/30">警告 ${c.warnings || 0}</span>` +
      `<span class="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 border border-slate-300">待核验 ${c.unverified || 0}</span>` +
      `<span class="px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-700 border border-emerald-500/30">通过 ${c.passed || 0}</span>`;
  }
  if (verdictBadge) {
    const rec = report.recommendedDecision || 'PENDING';
    verdictBadge.textContent = (PrintGuardAudit.DECISION_LABELS && PrintGuardAudit.DECISION_LABELS[rec]) || rec;
    verdictBadge.className = rec === 'APPROVE'
      ? 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 border border-emerald-500/30'
      : rec === 'REJECT'
      ? 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 border border-rose-500/30'
      : 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 border border-amber-500/30';
  }

  listEl.innerHTML = (report.items || []).map((it) => {
    const dotCls = it.status === 'PASS' ? 'bg-emerald-500' : (it.status === 'FAIL' ? 'bg-rose-500' : (it.status === 'WARN' ? 'bg-amber-500' : 'bg-slate-400'));
    const stCls = it.status === 'PASS'
      ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30'
      : it.status === 'FAIL'
      ? 'bg-rose-500/15 text-rose-700 border-rose-500/30'
      : it.status === 'WARN'
      ? 'bg-amber-500/15 text-amber-800 border-amber-500/30'
      : 'bg-slate-200/70 text-slate-600 border-slate-300';
    const needsAck = it.status !== 'PASS' && it.status !== 'NOT_APPLICABLE';
    const acked = !!(it.manualAck && it.manualAck.acknowledged);
    const hasLocate = !!(it.locateHint && it.locateHint.type === 'bboxNorm');
    return `
      <div class="glass-card p-2.5 space-y-1.5" data-audit-id="${escExplainHtml(it.id)}">
        <div class="flex items-start justify-between gap-1.5">
          <div class="flex items-center gap-1.5 min-w-0">
            <span class="w-2 h-2 rounded-full ${dotCls} shrink-0"></span>
            <span class="font-semibold text-slate-800 text-[11px] leading-tight">${escExplainHtml(it.title)}</span>
          </div>
          <span class="text-[9px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${stCls}">${escExplainHtml(it.status)}</span>
        </div>
        <div class="flex items-center justify-between gap-1 text-[9px] font-mono text-slate-500">
          <span>证据：${escExplainHtml(it.sourceLabel)}</span>
          ${hasLocate ? `<button type="button" data-locate-audit="${escExplainHtml(it.id)}" class="text-sky-700 hover:underline cursor-pointer">在画布定位 →</button>` : ''}
        </div>
        <div class="text-[10px] font-mono text-slate-700 bg-white/60 border border-slate-200/80 rounded px-2 py-1 leading-snug">${escExplainHtml(it.measured)}</div>
        ${it.status !== 'PASS' ? `<div class="text-[10px] text-slate-600 leading-relaxed">${escExplainHtml(it.suggestion)}</div>` : ''}
        ${needsAck ? `
          <label class="flex items-center gap-1.5 pt-1 border-t border-slate-200/70 text-[10px] text-slate-700 cursor-pointer select-none">
            <input type="checkbox" data-ack-id="${escExplainHtml(it.id)}" ${acked ? 'checked' : ''} class="accent-sky-600 rounded cursor-pointer" />
            <span>${acked ? '已人工核验确认' : '标记为已人工核验确认'}</span>
          </label>
        ` : ''}
      </div>`;
  }).join('');
}

function refreshTruthAudit(forceSync = false) {
  if (typeof PrintGuardAudit === 'undefined') return null;
  const mode = state.workMode || 'EMPTY';
  const dxfAudit = state.customDxf ? PrintGuardAudit.analyzeDxfTopology(state.customDxf) : null;
  if (dxfAudit && state.customDxf && state.customDxf._foldableFacesCount != null) {
    dxfAudit.foldableFaces = state.customDxf._foldableFacesCount;
  }
  const tac = computeTacAudit();
  const gamut = computeCanvasDeltaEAudit(forceSync);
  const qz = computeBarcodeQuietZoneAudit();

  // 实时同步右侧密度计 HUD 的全局 ΔE₀₀ 与 TAC 峰值读数
  if (mode !== 'EMPTY') {
    if (gamut) {
      const hudDeEl = document.getElementById('hudDeltaEVal');
      const hudBadgeEl = document.getElementById('hudDeltaEBadge');
      if (hudDeEl) {
        hudDeEl.textContent = `ΔE₀₀ ${gamut.deltaE.toFixed(2)}`;
        hudDeEl.className = gamut.deltaE <= 1.5 ? 'text-emerald-600 font-bold' : gamut.deltaE <= 2.5 ? 'text-amber-600 font-bold' : 'text-rose-500 font-bold';
      }
      if (hudBadgeEl) {
        hudBadgeEl.textContent = gamut.deltaE <= 1.5 ? '优秀 PASS' : gamut.deltaE <= 2.5 ? '商业允收' : '超标 FAIL';
        hudBadgeEl.title = (gamut.evaluation && gamut.evaluation.labelZh) || '';
        hudBadgeEl.className = gamut.deltaE <= 1.5
          ? 'px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 text-[9px] font-sans font-semibold truncate max-w-[150px]'
          : gamut.deltaE <= 2.5
          ? 'px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 border border-amber-500/30 text-[9px] font-sans font-semibold truncate max-w-[150px]'
          : 'px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 border border-rose-500/30 text-[9px] font-sans font-semibold truncate max-w-[150px]';
      }
    }
    if (tac) {
      const hudTacEl = document.getElementById('hudTacVal');
      if (hudTacEl) hudTacEl.textContent = `${(tac.tacPeak * 100).toFixed(0)}%`;
    }
  }

  const report = PrintGuardAudit.evaluateJob({
    workMode: mode,
    jobMeta: state.currentJobMeta,
    pdfInspection: state.pdfInspection,
    ingestDraft: state.ingestDraft,
    dxfAudit: dxfAudit,
    pixelAudit: { tac, gamut },
    workshopGate: state.workshopGateResult,
    demoFlags: {
      isRgbFixed: state.isRgbFixed,
      isOverprintBlack: state.isOverprintBlack,
      isTacFixed: state.isTacFixed,
      isOutlined: state.isOutlined,
      isGlueCleaned: state.isGlueCleaned,
      bwrMm: state.barcode && state.barcode.bwrMm
    },
    barcodeAudit: qz,
    manualAcks: state.manualAcks
  });

  state.latestAuditReport = report;
  if (mode === 'REAL_JOB') renderRealAuditPanel(report);
  updateHealthScore();
  return report;
}

// 真实体检卡片事件委托（画布定位 + 人工核验勾选）
const realAuditListEl = document.getElementById('realAuditCardList');
if (realAuditListEl) {
  realAuditListEl.addEventListener('click', (e) => {
    const locBtn = e.target.closest('button[data-locate-audit]');
    if (!locBtn || !state.latestAuditReport) return;
    const id = locBtn.getAttribute('data-locate-audit');
    const item = (state.latestAuditReport.items || []).find(it => it.id === id);
    if (item && item.locateHint && item.locateHint.bboxNorm) {
      focusNormalizedBbox(item.locateHint.bboxNorm, item.locateHint.label || item.title);
    }
  });
  realAuditListEl.addEventListener('change', (e) => {
    const cb = e.target.closest('input[data-ack-id]');
    if (!cb) return;
    const id = cb.getAttribute('data-ack-id');
    state.manualAcks = Object.assign({}, state.manualAcks || {}, {
      [id]: { acknowledged: cb.checked, note: '', at: cb.checked ? Date.now() : null }
    });
    refreshTruthAudit();
  });
}

let latestDecisionSelection = null;

function getCurrentDecisionMeta() {
  const opEl = document.getElementById('signoffOperatorInput');
  const noteEl = document.getElementById('signoffNoteInput');
  const operatorName = (opEl ? opEl.value.trim() : '') || (state.operatorDecision && state.operatorDecision.operatorName) || '';
  const operatorNote = (noteEl ? noteEl.value.trim() : '') || (state.operatorDecision && state.operatorDecision.operatorNote) || '';
  const rec = (state.latestAuditReport && state.latestAuditReport.recommendedDecision) || 'PENDING';
  return {
    decision: latestDecisionSelection || (state.operatorDecision && state.operatorDecision.decision) || rec,
    operatorName,
    operatorNote,
    decidedAt: new Date().toISOString()
  };
}

function syncDecisionButtonsUI(activeCode) {
  const grp = document.getElementById('reportDecisionGroup');
  if (!grp) return;
  grp.querySelectorAll('[data-decision]').forEach(btn => {
    const isAct = btn.getAttribute('data-decision') === activeCode;
    btn.classList.toggle('is-active', isAct);
  });
}

function refreshPreflightReportModal() {
  const tsEl = document.getElementById('reportTimestamp');
  if (tsEl) tsEl.textContent = new Date().toLocaleString('zh-CN');

  const report = refreshTruthAudit(true) || (typeof PrintGuardAudit !== 'undefined' ? PrintGuardAudit.evaluateJob({ workMode: state.workMode }) : null);
  if (!report) return;

  const job = report.job || {};
  const titleEl = document.getElementById('reportJobTitleText');
  if (titleEl) titleEl.textContent = job.name || (report.workMode === 'EMPTY' ? '未导入工件' : '演示样张');
  const hashEl = document.getElementById('reportJobHashText');
  if (hashEl) hashEl.textContent = job.sha256 ? `SHA-256: ${String(job.sha256).slice(0, 16)}` : 'SHA-256: 未哈希';

  const scoreEl = document.getElementById('reportScoreText');
  if (scoreEl) {
    const c = report.counts || {};
    if (report.workMode === 'EMPTY') {
      scoreEl.textContent = '待导入工件';
      scoreEl.className = 'text-base font-bold font-mono text-slate-500';
    } else {
      scoreEl.textContent = `${c.failed || 0} 阻断 · ${c.warnings || 0} 警告 · ${c.passed || 0} 通过`;
      scoreEl.className = (c.failed || 0) > 0 ? 'text-sm font-bold font-mono text-rose-600'
        : ((c.warnings || 0) > 0 || (c.unverified || 0) > 0 ? 'text-sm font-bold font-mono text-amber-700' : 'text-sm font-bold font-mono text-emerald-600');
    }
  }

  const modeBadgeEl = document.getElementById('reportModeBadge');
  if (modeBadgeEl) {
    modeBadgeEl.textContent = report.workMode === 'REAL_JOB' ? '真实审稿' : (report.workMode === 'DEMO_SANDBOX' ? '演示沙箱' : '待接单');
    modeBadgeEl.className = report.workMode === 'REAL_JOB'
      ? 'text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-800 border border-emerald-500/30'
      : report.workMode === 'DEMO_SANDBOX'
      ? 'text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 border border-amber-500/30'
      : 'text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200';
  }

  const boundProcEl = document.getElementById('reportBoundProcessText');
  if (boundProcEl) {
    if (workshopSelectedBinding && workshopSelectedBinding.processName) {
      boundProcEl.textContent = `${workshopSelectedBinding.processName} · 护照 ${(workshopSelectedBinding.passportHash || '').slice(0, 8) || '已选'}`;
    } else {
      boundProcEl.textContent = '未绑定（本地基准 FOGRA39）';
    }
  }

  const opEl = document.getElementById('signoffOperatorInput');
  if (opEl && !opEl.value) {
    try { opEl.value = localStorage.getItem('pg.operatorName') || ''; } catch (e) {}
  }
  const dm = getCurrentDecisionMeta();
  syncDecisionButtonsUI(dm.decision);

  // 表格明细渲染（100% 证据化真值）
  const tbody = document.getElementById('reportTableBody');
  if (tbody) {
    if (!report.items.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="p-6 text-center text-slate-400">尚未导入待审工件，请关闭弹窗并拖入 PDF / DXF / 图稿，或通过 Illustrator 插件推送。</td></tr>';
    } else {
      tbody.innerHTML = report.items.map((it) => {
        const stCls = it.status === 'PASS'
          ? 'bg-emerald-500/15 text-emerald-700'
          : it.status === 'FAIL'
          ? 'bg-rose-500/15 text-rose-700'
          : it.status === 'WARN'
          ? 'bg-amber-500/15 text-amber-800'
          : 'bg-slate-200/80 text-slate-600';
        const acked = !!(it.manualAck && it.manualAck.acknowledged);
        const needsAck = it.status !== 'PASS' && it.status !== 'NOT_APPLICABLE';
        return `<tr>
          <td class="p-2.5">
            <div class="font-semibold text-slate-800">${escExplainHtml(it.title)}</div>
            <div class="text-[9px] font-mono text-slate-400">来源：${escExplainHtml(it.sourceLabel)}</div>
          </td>
          <td class="p-2.5 text-slate-500">${escExplainHtml(it.threshold)}</td>
          <td class="p-2.5 font-mono text-slate-700">${escExplainHtml(it.measured)}</td>
          <td class="p-2.5 whitespace-nowrap">
            <span class="px-2 py-0.5 rounded text-[10px] font-bold font-mono ${stCls}">${escExplainHtml(it.status)}</span>
            ${needsAck ? `<label class="mt-1 flex items-center gap-1 text-[10px] text-slate-600 cursor-pointer no-print"><input type="checkbox" data-modal-ack="${escExplainHtml(it.id)}" ${acked ? 'checked' : ''} class="accent-sky-600" /><span>人工确认</span></label>` : ''}
          </td>
        </tr>`;
      }).join('');
    }
  }

  // 人话摘要与客户沟通列表
  const summaryEl = document.getElementById('reportPlainSummary');
  const listEl = document.getElementById('reportExplanationList');
  const issues = (report.items || []).filter(it => it.status === 'FAIL' || it.status === 'WARN' || it.status === 'UNVERIFIED');
  if (summaryEl) {
    if (report.workMode === 'EMPTY') {
      summaryEl.textContent = '当前未载入任何待审工件。';
    } else if (!issues.length) {
      summaryEl.textContent = '本次真实体检未检出阻断或警告项，结合 3D 折叠方向确认无误后即可批准下版。';
    } else {
      summaryEl.textContent = `共检出 ${report.counts.failed} 项阻断、${report.counts.warnings} 项警告、${report.counts.unverified} 项待人工核验。点击右上角「复制退改文本」或「导出离线审稿单 (HTML 含截图)」即可一键发给客户/设计师沟通整改。`;
    }
  }
  if (listEl) {
    listEl.innerHTML = issues.map((it) => `
      <div class="p-2.5 rounded-lg border ${it.status === 'FAIL' ? 'bg-rose-50/50 border-rose-200/80' : 'bg-amber-50/45 border-amber-200/80'} space-y-0.5 text-[11px]">
        <div class="font-bold text-slate-800">${escExplainHtml(it.title)} <span class="font-mono text-[10px] text-slate-500">[${escExplainHtml(it.status)} · ${escExplainHtml(it.sourceLabel)}]</span></div>
        <div class="text-slate-700"><strong>问题：</strong>${escExplainHtml(it.what)}</div>
        <div class="text-slate-600"><strong>风险：</strong>${escExplainHtml(it.impact)}</div>
        <div class="text-slate-700"><strong>建议：</strong>${escExplainHtml(it.suggestion)}</div>
      </div>
    `).join('');
  }

  // Tab 2 只读 CIP3 油墨覆盖率摘要（给 PrintOps）
  const cip3 = sampleMasterCip3Summary();
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('cip3AvgC', cip3 ? `${cip3.avgC}%` : '--%');
  setTxt('cip3AvgM', cip3 ? `${cip3.avgM}%` : '--%');
  setTxt('cip3AvgY', cip3 ? `${cip3.avgY}%` : '--%');
  setTxt('cip3AvgK', cip3 ? `${cip3.avgK}%` : '--%');
  setTxt('cip3PeakTac', (cip3 && cip3.peakTacPct != null) ? `${cip3.peakTacPct}%` : '--%');
}

// 弹窗内表格人工确认勾选联动
const reportTableBodyEl = document.getElementById('reportTableBody');
if (reportTableBodyEl) {
  reportTableBodyEl.addEventListener('change', (e) => {
    const cb = e.target.closest('input[data-modal-ack]');
    if (!cb) return;
    const id = cb.getAttribute('data-modal-ack');
    state.manualAcks = Object.assign({}, state.manualAcks || {}, {
      [id]: { acknowledged: cb.checked, note: '', at: cb.checked ? Date.now() : null }
    });
    refreshPreflightReportModal();
  });
}

// 审稿裁决三态按钮
const decisionGroupEl = document.getElementById('reportDecisionGroup');
if (decisionGroupEl) {
  decisionGroupEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-decision]');
    if (!btn) return;
    const dec = btn.getAttribute('data-decision');
    const c = (state.latestAuditReport && state.latestAuditReport.counts) || {};
    if (dec === 'APPROVE' && (c.failed || 0) > 0 && (c.pendingConfirm || 0) > 0) {
      showToast(`注意：当前仍有 ${c.failed} 项未确认阻断问题，建议勾选人工确认并填写批注后再改选「有条件放行」。`, 'warning', 4500);
    }
    latestDecisionSelection = dec;
    state.operatorDecision = Object.assign({}, state.operatorDecision || {}, { decision: dec });
    syncDecisionButtonsUI(dec);
  });
}

const opInputEl = document.getElementById('signoffOperatorInput');
if (opInputEl) {
  opInputEl.addEventListener('input', () => {
    try { localStorage.setItem('pg.operatorName', opInputEl.value.trim()); } catch (e) {}
  });
}

document.getElementById('openReportBtn').addEventListener('click', () => {
  refreshPreflightReportModal();
  reportModal.classList.remove('hidden');
});

// 复制微信/企微人话退改清单
const copyPlainExplainBtn = document.getElementById('copyPlainExplainBtn');
if (copyPlainExplainBtn) {
  copyPlainExplainBtn.addEventListener('click', () => {
    const report = state.latestAuditReport || refreshTruthAudit();
    if (!report || typeof PrintGuardAudit === 'undefined') return;
    const text = PrintGuardAudit.buildClientRejectText(report, getCurrentDecisionMeta());
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(() => {
        showToast('已复制客户/设计师退改清单，可直接粘贴发给微信/企微。', 'success');
      }).catch(() => {
        showToast('剪贴板受限，可使用「导出离线审稿单 (HTML)」分享。', 'info');
      });
    } else {
      showToast('当前环境不支持自动剪贴板，请导出离线审稿单。', 'info');
    }
  });
}

// 导出单页离线自包含 HTML 审稿单（内嵌当前 2D + 3D 实时截图）
const exportHtmlReportBtn = document.getElementById('exportHtmlReportBtn');
if (exportHtmlReportBtn) {
  exportHtmlReportBtn.addEventListener('click', () => {
    const report = state.latestAuditReport || refreshTruthAudit();
    if (!report || typeof PrintGuardAudit === 'undefined') return;
    let shot2d = null, shot3d = null;
    try { if (canvas && canvas.width > 0) shot2d = canvas.toDataURL('image/png'); } catch (e) {}
    try {
      if (renderer3d && scene3d && camera3d) {
        renderer3d.render(scene3d, camera3d);
        shot3d = renderer3d.domElement.toDataURL('image/png');
      }
    } catch (e) {}
    const htmlText = PrintGuardAudit.buildStandaloneHtmlReport(report, getCurrentDecisionMeta(), { shot2d, shot3d });
    const blob = new Blob([htmlText], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = ((report.job && report.job.name) || 'workpiece').replace(/[^a-zA-Z0-9一-龥._-]+/g, '_');
    a.href = url;
    a.download = `PrintGuard_审稿单_${safeName}_${Date.now()}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast('已导出离线审稿单 HTML（含 2D/3D 实时截图与 SHA-256 指纹），可直接发客户或打印 PDF。', 'success');
  });
}

const printReportBtn = document.getElementById('printReportBtn');
if (printReportBtn) printReportBtn.addEventListener('click', () => window.print());

function switchReportModalTab(tabKey) {
  const tabs = reportModal.querySelectorAll('[data-report-tab]');
  const panels = reportModal.querySelectorAll('[data-report-panel]');
  tabs.forEach(btn => {
    const active = btn.getAttribute('data-report-tab') === tabKey;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  panels.forEach(panel => {
    const active = panel.getAttribute('data-report-panel') === tabKey;
    panel.classList.toggle('hidden', !active);
  });
}
reportModal.querySelectorAll('[data-report-tab]').forEach(btn => {
  btn.addEventListener('click', () => switchReportModalTab(btn.getAttribute('data-report-tab')));
});

document.getElementById('closeReportBtn').addEventListener('click', () => {
  reportModal.classList.add('hidden');
});
reportModal.addEventListener('click', (e) => {
  if (e.target === reportModal) reportModal.classList.add('hidden');
});
document.getElementById('confirmReportBtn').addEventListener('click', () => {
  const dm = getCurrentDecisionMeta();
  state.operatorDecision = dm;
  reportModal.classList.add('hidden');
  showToast(`审稿结论已记录：${(PrintGuardAudit.DECISION_LABELS && PrintGuardAudit.DECISION_LABELS[dm.decision]) || dm.decision}`, 'success');
});

let workshopCachedProcesses = [];
let workshopSelectedBinding = null;

function getIngestSpotColorsForExport() {
  const out = [];
  const seen = new Set();
  if (state.pdfInspection && state.pdfInspection.color && Array.isArray(state.pdfInspection.color.spots)) {
    state.pdfInspection.color.spots.forEach(sp => {
      if (sp && sp.name && !seen.has(sp.name)) { seen.add(sp.name); out.push({ name: sp.name }); }
    });
  }
  if (typeof PrintGuardWorkshopBridge !== 'undefined' && typeof PrintGuardAppIngest !== 'undefined') {
    const lastDraft = PrintGuardAppIngest.getLastApplied && PrintGuardAppIngest.getLastApplied();
    if (lastDraft) {
      PrintGuardWorkshopBridge.extractSpotListFromDraft(lastDraft).forEach(sp => {
        if (sp && sp.name && !seen.has(sp.name)) { seen.add(sp.name); out.push(sp); }
      });
    }
  }
  return out;
}

function buildExportablePreflightJson() {
  const report = state.latestAuditReport || refreshTruthAudit();
  const cip3 = sampleMasterCip3Summary();
  const tac = computeTacAudit();
  const gamut = computeCanvasDeltaEAudit();
  const qz = computeBarcodeQuietZoneAudit();
  const spotColors = getIngestSpotColorsForExport();
  const legacyPreflightAudit = {
    rgb_cleared: report ? !report.items.some(i => i.id === 'color_space' && i.status === 'FAIL') : false,
    tac_peak_measured: tac ? Number((tac.tacPeak * 100).toFixed(0)) : 'n/a',
    tac_limit_percent: tac ? Number((tac.tacLimit * 100).toFixed(0)) : 'n/a',
    fonts_outlined: report ? !report.items.some(i => i.id === 'fonts_outline' && i.status === 'FAIL') : false,
    ciede2000_audit: {
      formula: 'CIEDE2000 (ISO/CIE 11664-6)',
      mode: 'source_vs_fogra39_gamut',
      delta_e_avg: gamut ? Number(gamut.avgDeltaE.toFixed(2)) : 'n/a',
      delta_e_peak: gamut ? Number(gamut.maxDeltaE.toFixed(2)) : 'n/a',
      out_of_gamut_pct: gamut ? Number(gamut.outOfGamutPct.toFixed(1)) : 'n/a'
    },
    barcode_audit: qz ? {
      symbology: state.barcode.type,
      data: state.barcode.code,
      bwr_reduction_mm: state.barcode.bwrMm,
      quiet_zone_compliant: qz.compliant
    } : undefined
  };
  let data = (typeof PrintGuardAudit !== 'undefined')
    ? PrintGuardAudit.buildSignoffJson(report, getCurrentDecisionMeta(), {
        cip3InkSummary: cip3,
        legacyPreflightAudit,
        spotColors
      })
    : { timestamp: new Date().toISOString(), preflight_audit: legacyPreflightAudit };
  if (typeof PrintGuardWorkshopBridge !== 'undefined') {
    const binding = Object.assign({}, workshopSelectedBinding || {}, spotColors.length ? { spotColors } : {});
    data = PrintGuardWorkshopBridge.attachPassportMetadata(data, binding);
  }
  return data;
}

function updateWorkshopBindingFromSelection() {
  const sel = document.getElementById('workshopProcessSelect');
  const gateBtn = document.getElementById('workshopGateCheckBtn');
  const urlInput = document.getElementById('workshopUrlInput');
  const pid = sel ? sel.value : '';
  const proc = workshopCachedProcesses.find((p) => p.id === pid);
  if (!proc) {
    workshopSelectedBinding = null;
    if (gateBtn) gateBtn.disabled = true;
    return;
  }
  const pp = proc.passport_summary || {};
  workshopSelectedBinding = {
    processId: proc.id,
    processName: proc.name || '',
    passportId: pp.passport_id || '',
    passportVersion: pp.version != null ? pp.version : null,
    passportHash: pp.passport_hash || '',
    iccSha256: proc.icc_sha256 || '',
    workshopUrl: urlInput ? urlInput.value : 'http://127.0.0.1:8765'
  };
  if (gateBtn) gateBtn.disabled = false;
}

(function wireWorkshopBridgeUI() {
  if (typeof PrintGuardWorkshopBridge === 'undefined') return;
  const urlInput = document.getElementById('workshopUrlInput');
  const connBtn = document.getElementById('workshopConnectBtn');
  const connBadge = document.getElementById('workshopConnBadge');
  const sel = document.getElementById('workshopProcessSelect');
  const gateBtn = document.getElementById('workshopGateCheckBtn');
  const resultBox = document.getElementById('reportWorkshopGateResult');
  if (urlInput) urlInput.value = PrintGuardWorkshopBridge.loadWorkshopUrl();

  async function loadWorkshopProcesses() {
    const baseUrl = PrintGuardWorkshopBridge.saveWorkshopUrl(urlInput ? urlInput.value : '');
    if (connBadge) {
      connBadge.textContent = '连接中…';
      connBadge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200';
    }
    try {
      const procs = await PrintGuardWorkshopBridge.fetchProcesses(baseUrl, { timeoutMs: 4000 });
      workshopCachedProcesses = (Array.isArray(procs) ? procs : []).filter((p) => !p.is_archived);
      if (connBadge) {
        connBadge.textContent = `已连接 · ${workshopCachedProcesses.length} 个工艺`;
        connBadge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 border border-emerald-500/30';
      }
      if (sel) {
        sel.innerHTML = workshopCachedProcesses.length
          ? workshopCachedProcesses.map((p) => {
              const pp = p.passport_summary;
              const ppTxt = pp ? `护照 v${pp.version} (${pp.status})` : '无护照';
              const iccShort = (p.icc_sha256 || '').slice(0, 8) || '无ICC';
              return `<option value="${escExplainHtml(p.id)}">${escExplainHtml(p.name)} · ${escExplainHtml(ppTxt)} · ICC ${escExplainHtml(iccShort)}</option>`;
            }).join('')
          : '<option value="">-- 色彩工坊暂无活跃工艺 --</option>';
      }
      updateWorkshopBindingFromSelection();
    } catch (err) {
      workshopCachedProcesses = [];
      workshopSelectedBinding = null;
      if (gateBtn) gateBtn.disabled = true;
      if (connBadge) {
        connBadge.textContent = '未连接';
        connBadge.className = 'text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 border border-rose-500/30';
      }
      if (resultBox) {
        resultBox.innerHTML = `<span class="text-rose-600">无法连接 Color Workshop（${escExplainHtml(baseUrl)}）：${escExplainHtml(err.message)}。请确认已启动色彩工坊服务。</span>`;
      }
    }
  }

  if (connBtn) connBtn.addEventListener('click', loadWorkshopProcesses);
  if (sel) sel.addEventListener('change', updateWorkshopBindingFromSelection);

  if (gateBtn) {
    gateBtn.addEventListener('click', async () => {
      updateWorkshopBindingFromSelection();
      if (!workshopSelectedBinding) return;
      const baseUrl = PrintGuardWorkshopBridge.saveWorkshopUrl(urlInput ? urlInput.value : '');
      gateBtn.disabled = true;
      gateBtn.textContent = '校验中…';
      try {
        const reportData = buildExportablePreflightJson();
        const res = await PrintGuardWorkshopBridge.submitPreflightToWorkshop(
          baseUrl,
          reportData,
          Object.assign({}, workshopSelectedBinding, { spotColors: getIngestSpotColorsForExport() }),
          { timeoutMs: 8000 }
        );
        const pg = res.passport_gate || {};
        const ps = res.printguard_summary || {};
        const allowed = !!(pg.allowed && ps.release_allowed);
        state.workshopGateResult = {
          checked: true,
          passed: allowed,
          processName: workshopSelectedBinding.processName,
          passportHash: pg.passport_hash || workshopSelectedBinding.passportHash || '',
          outOfGamutCount: (res.spot_check && res.spot_check.summary && res.spot_check.summary.out_of_gamut) || 0,
          summaryText: pg.message || (allowed ? '门禁通过' : '门禁拦截')
        };
        refreshTruthAudit();
        const badgeHtml = allowed
          ? '<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-700">门禁放行 (verified)</span>'
          : '<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-600">门禁拦截 (rejected)</span>';
        const sc = res.spot_check;
        const scLine = sc && sc.summary
          ? `<div class="mt-1 text-[10px] text-slate-600">专色色域核验：共 ${sc.summary.total} 个（色域内 ${sc.summary.in_gamut} / 临界 ${sc.summary.borderline} / 超色域 ${sc.summary.out_of_gamut} / 工艺刀线 ${sc.summary.technical}）</div>`
          : '';
        const blockersHtml = (ps.blockers && ps.blockers.length)
          ? `<ul class="mt-1 list-disc list-inside text-[10px] text-rose-600 space-y-0.5">${ps.blockers.map((b) => `<li>${escExplainHtml(b)}</li>`).join('')}</ul>`
          : '';
        if (resultBox) {
          resultBox.innerHTML = `
            <div class="flex flex-wrap items-center gap-2">
              ${badgeHtml}
              <span class="font-semibold text-slate-800">${escExplainHtml(pg.message || '已完成预检消费')}</span>
            </div>
            ${pg.passport_hash ? `<div class="mt-1 text-[10px] font-mono text-slate-500">护照指纹: ${escExplainHtml(String(pg.passport_hash).slice(0, 16))} · ICC: ${escExplainHtml(String(pg.passport_icc_sha256 || '').slice(0, 16))}</div>` : ''}
            ${blockersHtml}
            ${scLine}
          `;
        }
      } catch (err) {
        if (resultBox) {
          resultBox.innerHTML = `<span class="text-rose-600">门禁校验失败：${escExplainHtml(err.message)}</span>`;
        }
      } finally {
        gateBtn.disabled = !workshopSelectedBinding;
        gateBtn.textContent = '校验工艺护照门禁';
      }
    });
  }
})();

document.getElementById('downloadJsonBtn').addEventListener('click', () => {
  const data = buildExportablePreflightJson();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PrintGuard_Preflight_${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

// Parametric CAD Dieline Exporter (AutoCAD R12 DXF & Layered SVG)
function generateParametricDxf(dims) {
  if (dims.type === 'custom_dxf' && state.customDxf && state.customDxf.rawText) {
    return state.customDxf.rawText;
  }
  if (typeof PackagingWorkbenchBoxes !== 'undefined' && (dims.type === 'fefco0427' || dims.type === 'rigid_box')) {
    return PackagingWorkbenchBoxes.generateParametricDxf(dims);
  }
  const lines = [];
  function addLine(layer, x1, y1, x2, y2) {
    lines.push(
      "0\nLINE\n8\n" + layer +
      "\n10\n" + x1.toFixed(3) +
      "\n20\n" + y1.toFixed(3) +
      "\n30\n0.0\n11\n" + x2.toFixed(3) +
      "\n21\n" + y2.toFixed(3) +
      "\n31\n0.0"
    );
  }

  if (dims.type === 'label_roll') {
    const lw = dims.labelW * 0.65;
    const lh = dims.labelH * 0.65;
    const gap = dims.gap * 0.65;
    [0, 1].forEach(i => {
      const ox = i * (lw + gap);
      addLine("CUT_CONTOUR", ox, 0, ox + lw, 0);
      addLine("CUT_CONTOUR", ox + lw, 0, ox + lw, lh);
      addLine("CUT_CONTOUR", ox + lw, lh, ox, lh);
      addLine("CUT_CONTOUR", ox, lh, ox, 0);
    });
  } else {
    const gw = dims.glueW * 0.65;
    const pw = dims.panelW * 0.65;
    const ph = dims.panelH * 0.65;
    const fh = dims.flapH * 0.65;
    const totalW = gw + 4 * pw;

    // Cut Contour Outer Perimeter
    addLine("CUT_CONTOUR", 0, ph, gw, ph + fh * 0.3);
    for (let i = 0; i < 4; i++) {
      const px = gw + i * pw;
      const flapTop = (dims.type === 'reverse_tuck' && i === 1) ? (ph + fh) : (ph + fh * 0.7);
      addLine("CUT_CONTOUR", px, ph, px, flapTop);
      addLine("CUT_CONTOUR", px, flapTop, px + pw, flapTop);
      addLine("CUT_CONTOUR", px + pw, flapTop, px + pw, ph);
    }
    addLine("CUT_CONTOUR", totalW, ph, totalW, 0);
    for (let i = 3; i >= 0; i--) {
      const px = gw + i * pw;
      const flapBottom = (dims.type === 'reverse_tuck' && i === 3) ? -fh : -fh * 0.7;
      addLine("CUT_CONTOUR", px + pw, 0, px + pw, flapBottom);
      addLine("CUT_CONTOUR", px + pw, flapBottom, px, flapBottom);
      addLine("CUT_CONTOUR", px, flapBottom, px, 0);
    }
    addLine("CUT_CONTOUR", gw, -fh * 0.3, 0, 0);
    addLine("CUT_CONTOUR", 0, 0, 0, ph);

    // Crease fold rules
    for (let i = 0; i <= 4; i++) {
      const px = gw + i * pw;
      addLine("CREASE", px, 0, px, ph);
    }
    addLine("CREASE", gw, ph, totalW, ph);
    addLine("CREASE", gw, 0, totalW, 0);
  }

  return [
    "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n0\nENDSEC",
    "0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER",
    "0\nLAYER\n2\n0\n70\n0\n62\n7\n6\nCONTINUOUS",
    "0\nLAYER\n2\nCUT_CONTOUR\n70\n0\n62\n6\n6\nCONTINUOUS",
    "0\nLAYER\n2\nCREASE\n70\n0\n62\n4\n6\nDASHED",
    "0\nENDTAB\n0\nENDSEC",
    "0\nSECTION\n2\nENTITIES",
    ...lines,
    "0\nENDSEC\n0\nEOF"
  ].join("\n");
}

function generateParametricSvg(dims) {
  if (dims.type === 'custom_dxf' && state.customDxf) {
    if (typeof PrintGuardDxf !== 'undefined' && PrintGuardDxf.dxfToSvg) {
      return PrintGuardDxf.dxfToSvg(state.customDxf);
    }
  }
  if (typeof PackagingWorkbenchBoxes !== 'undefined' && (dims.type === 'fefco0427' || dims.type === 'rigid_box')) {
    return PackagingWorkbenchBoxes.generateParametricSvg(dims);
  }
  if (dims.type === 'label_roll') {
    const lw = dims.labelW;
    const lh = dims.labelH;
    const gap = dims.gap;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${dims.totalW}" height="${dims.totalH}" viewBox="0 0 ${dims.totalW} ${dims.totalH}">
  <title>PrintGuard CAD Dieline - ${dims.type}</title>
  <g id="CUT_CONTOUR" stroke="#ec4899" stroke-width="1.5" fill="none">
<rect x="30" y="30" width="${lw}" height="${lh}" rx="${dims.radius}" ry="${dims.radius}" />
<rect x="${30 + lw + gap}" y="30" width="${lw}" height="${lh}" rx="${dims.radius}" ry="${dims.radius}" />
  </g>
</svg>`;
  }
  const scale = (typeof PrintGuardCaliperEngine !== 'undefined') ? PrintGuardCaliperEngine.getScaleFactor(dims.type) : 0.65;
  const gw = dims.glueW * scale;
  const pw = dims.panelW * scale;
  const ph = dims.panelH * scale;
  const fh = dims.flapH * scale;
  const topY = fh;
  const botY = fh + ph;
  const totalW = gw + 4 * pw;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW + 20}" height="${ph + 2 * fh + 20}" viewBox="0 0 ${totalW + 20} ${ph + 2 * fh + 20}">
  <title>PrintGuard CAD Dieline - ${state.preset}</title>
  <g id="CUT_CONTOUR" stroke="#ec4899" stroke-width="1.5" fill="none">
<path d="M 10 ${topY + 14} L ${10 + gw} ${topY}
  L ${10 + gw + 8} ${topY - fh * 0.7} L ${10 + gw + pw - 8} ${topY - fh * 0.7} L ${10 + gw + pw} ${topY}
  L ${10 + gw + pw + 4} ${topY - fh} L ${10 + gw + 2 * pw - 4} ${topY - fh} L ${10 + gw + 2 * pw} ${topY}
  L ${10 + gw + 2 * pw + 8} ${topY - fh * 0.7} L ${10 + gw + 3 * pw - 8} ${topY - fh * 0.7} L ${10 + gw + 3 * pw} ${topY}
  L ${10 + gw + 3 * pw + 8} ${topY - fh * 0.7} L ${10 + gw + 4 * pw - 8} ${topY - fh * 0.7} L ${10 + totalW} ${topY}
  L ${10 + totalW} ${botY}
  L ${10 + gw + 4 * pw - 8} ${botY + fh * 0.65} L ${10 + gw + 3 * pw + 8} ${botY + fh * 0.65} L ${10 + gw + 3 * pw} ${botY}
  L ${10 + gw + 3 * pw - 4} ${botY + fh} L ${10 + gw + 2 * pw + 4} ${botY + fh} L ${10 + gw + 2 * pw} ${botY}
  L ${10 + gw + 2 * pw - 8} ${botY + fh * 0.65} L ${10 + gw + pw + 8} ${botY + fh * 0.65} L ${10 + gw + pw} ${botY}
  L ${10 + gw + pw - 8} ${botY + fh * 0.65} L ${10 + gw + 8} ${botY + fh * 0.65} L ${10 + gw} ${botY}
  L 10 ${botY - 14} Z" />
  </g>
  <g id="CREASE_FOLD" stroke="#06b6d4" stroke-width="1.2" stroke-dasharray="5,4" fill="none">
<line x1="${10 + gw}" y1="${topY}" x2="${10 + gw}" y2="${botY}" />
<line x1="${10 + gw + pw}" y1="${topY}" x2="${10 + gw + pw}" y2="${botY}" />
<line x1="${10 + gw + 2 * pw}" y1="${topY}" x2="${10 + gw + 2 * pw}" y2="${botY}" />
<line x1="${10 + gw + 3 * pw}" y1="${topY}" x2="${10 + gw + 3 * pw}" y2="${botY}" />
<line x1="${10 + gw + 4 * pw}" y1="${topY}" x2="${10 + gw + 4 * pw}" y2="${botY}" />
<line x1="${10 + gw}" y1="${topY}" x2="${10 + totalW}" y2="${topY}" />
<line x1="${10 + gw}" y1="${botY}" x2="${10 + totalW}" y2="${botY}" />
  </g>
</svg>`;
}

document.getElementById('downloadDxfBtn').addEventListener('click', () => {
  const dims = getPresetDimensions();
  const timestamp = Date.now();

  // 1. Export Standard AutoCAD R12 DXF File
  const dxfContent = generateParametricDxf(dims);
  const dxfBlob = new Blob([dxfContent], { type: 'application/dxf' });
  const dxfUrl = URL.createObjectURL(dxfBlob);
  const dxfLink = document.createElement('a');
  dxfLink.href = dxfUrl;
  dxfLink.download = `PrintGuard_CAD_${state.preset}_${timestamp}.dxf`;
  dxfLink.click();
  URL.revokeObjectURL(dxfUrl);

  // 2. Export Companion Layered SVG Dieline
  setTimeout(() => {
    const svgData = generateParametricSvg(dims);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml' });
    const svgUrl = URL.createObjectURL(svgBlob);
    const svgLink = document.createElement('a');
    svgLink.href = svgUrl;
    svgLink.download = `PrintGuard_Dieline_${state.preset}_${timestamp}.svg`;
    svgLink.click();
    URL.revokeObjectURL(svgUrl);
  }, 200);

  showToast(`已生成标准工业 DXF 刀模 (AutoCAD R12) 与高保真 SVG 激光图层！`, 'success');
});


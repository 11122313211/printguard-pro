/* ====================================================================
 * PrintGuard Pro · Activity Dock, Caliper, Persistence & Bootstrap (js/app-dock.js)
 * ==================================================================== */
/* ----------------------------------------------------
 * Activity Dock & Flyout Drawer Interactive Controller
 * (VS Code / Linear Architecture with Hover Flyout & Pinning)
 * ---------------------------------------------------- */
const dockState = {
  activeTab: 'preflight', // 'structure' | 'preflight' | 'separations' | 'layers' | '3d' | 'projects' | 'external'
  isPinned: false,
  isOpen: false,
  closeTimer: null,
  suppressHoverUntil: 0,
  selectOpen: false
};

const DOCK_TABS = {
  intake: {
    panelId: 'panelIntake',
    title: '工件接入与 AI 桥接',
    subtitle: 'Production Job Intake & Bridge',
    iconSvg: '<svg class="w-4 h-4 text-cadCyan" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg>'
  },
  preflight: {
    panelId: 'panelPreflight',
    title: '印前真值体检',
    subtitle: 'Evidence-Based Preflight Engine',
    iconSvg: '<svg class="w-4 h-4 text-cadCyan" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>'
  },
  separations: {
    panelId: 'panelSeparations',
    title: '分色与图层检视',
    subtitle: 'Separations, Trapping & CAD Layers',
    iconSvg: '<svg class="w-4 h-4 text-cadMagenta" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/></svg>'
  },
  projects: {
    panelId: 'panelProjects',
    title: '审稿档案库',
    subtitle: 'Review Archive & Persistence',
    iconSvg: '<svg class="w-4 h-4 text-cadCyan" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"/></svg>'
  },
  tools: {
    panelId: 'panelTools',
    title: '辅助工艺速算',
    subtitle: 'CITO Creasing · Barcode BWR',
    iconSvg: '<svg class="w-4 h-4 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/></svg>'
  }
};
const DOCK_TAB_ALIASES = { structure: 'intake', external: 'intake', layers: 'separations', '3d': 'intake' };
function resolveDockTabKey(k) { return DOCK_TABS[k] ? k : (DOCK_TAB_ALIASES[k] || null); }

const activityDock = document.getElementById('activityDock');
const flyoutDrawer = document.getElementById('flyoutDrawer');
const drawerTitle = document.getElementById('drawerTitle');
const drawerSubtitle = document.getElementById('drawerSubtitle');
const drawerIconContainer = document.getElementById('drawerIconContainer');
const drawerPinBtn = document.getElementById('drawerPinBtn');
const drawerCloseBtn = document.getElementById('drawerCloseBtn');
const dockPinToggleBtn = document.getElementById('dockPinToggleBtn');
const dockPinTooltip = document.getElementById('dockPinTooltip');
const dockTabBtns = document.querySelectorAll('.dock-tab-btn');

function syncDockTabActiveUI() {
  dockTabBtns.forEach(btn => {
    const isTarget = dockState.isOpen && btn.getAttribute('data-tab') === dockState.activeTab;
    btn.classList.toggle('active', isTarget);
    const indicator = btn.querySelector('.active-indicator');
    if (indicator) indicator.classList.toggle('hidden', !isTarget);
    btn.setAttribute('aria-expanded', String(isTarget));
  });
  if (activityDock) {
    activityDock.classList.toggle('has-open-drawer', dockState.isOpen);
  }
}

function syncDrawerLayoutClasses() {
  if (!flyoutDrawer) return;
  if (dockState.isPinned) {
    flyoutDrawer.className = 'flyout-drawer pinned w-80 glass-drawer flex flex-col shrink-0 z-20 overflow-hidden min-h-0';
  } else if (dockState.isOpen) {
    flyoutDrawer.className = 'flyout-drawer unpinned-open w-80 glass-drawer flex flex-col shrink-0 z-30 overflow-hidden min-h-0';
  } else {
    flyoutDrawer.className = 'flyout-drawer unpinned-closed w-80 glass-drawer flex flex-col shrink-0 z-30 overflow-hidden min-h-0';
  }
}

function syncDockPinUI() {
  const pinned = dockState.isPinned;
  [drawerPinBtn, dockPinToggleBtn].forEach(btn => {
    if (!btn) return;
    btn.classList.toggle('text-cadCyan', pinned);
    btn.classList.toggle('bg-cadCyan/10', pinned);
    btn.setAttribute('aria-pressed', String(pinned));
  });
  if (dockPinTooltip) {
    dockPinTooltip.textContent = pinned ? '取消固定侧边栏 (恢复悬停模式)' : '锁定常驻侧边栏';
  }
}

function scheduleLayoutSyncAfterDrawerChange() {
  // 固定/取消固定改变画布视口宽度 → 悬浮面板按锚点重排并重新适配 2D/3D
  if (typeof scheduleReconcile === 'function') scheduleReconcile();
  setTimeout(() => {
    if (typeof resizeCanvas === 'function') resizeCanvas();
    if (typeof resize3DViewport === 'function') resize3DViewport();
    if (typeof scheduleReconcile === 'function') scheduleReconcile();
  }, 260);
}

function switchDockTab(rawKey) {
  const tabKey = resolveDockTabKey(rawKey);
  if (!tabKey) return;
  dockState.activeTab = tabKey;

  // Update Tab Buttons UI
  syncDockTabActiveUI();

  // Update Drawer Header
  const meta = DOCK_TABS[tabKey];
  if (drawerTitle) drawerTitle.textContent = meta.title;
  if (drawerSubtitle) drawerSubtitle.textContent = meta.subtitle;
  if (drawerIconContainer) drawerIconContainer.innerHTML = meta.iconSvg;

  // Show Active Panel, Hide Others
  document.querySelectorAll('.drawer-panel').forEach(panel => {
    if (panel.id === meta.panelId) {
      panel.classList.remove('hidden');
    } else {
      panel.classList.add('hidden');
    }
  });

  // 不同抽屉面板高度不同 → 画布视口几何变化 → 悬浮面板按锚点重排
  if (typeof scheduleReconcile === 'function') scheduleReconcile();
}

function openFlyoutDrawer(tabKey = null) {
  if (dockState.closeTimer) {
    clearTimeout(dockState.closeTimer);
    dockState.closeTimer = null;
  }
  dockState.isOpen = true;
  if (tabKey) {
    switchDockTab(tabKey);
  } else {
    syncDockTabActiveUI();
  }
  syncDrawerLayoutClasses();
  if (typeof scheduleReconcile === 'function') scheduleReconcile();
}

function closeFlyoutDrawer(immediate = false) {
  if (dockState.isPinned) return; // Never auto-close if pinned

  if (immediate) {
    if (dockState.closeTimer) clearTimeout(dockState.closeTimer);
    dockState.closeTimer = null;
    dockState.isOpen = false;
    dockState.selectOpen = false;
    syncDrawerLayoutClasses();
    syncDockTabActiveUI();
    if (typeof scheduleReconcile === 'function') scheduleReconcile();
  } else {
    if (dockState.closeTimer) clearTimeout(dockState.closeTimer);
    dockState.closeTimer = setTimeout(() => {
      if (dockState.isPinned) return;
      dockState.isOpen = false;
      dockState.selectOpen = false;
      syncDrawerLayoutClasses();
      syncDockTabActiveUI();
      if (typeof scheduleReconcile === 'function') scheduleReconcile();
      dockState.closeTimer = null;
    }, 280);
  }
}

function toggleDockPin(forceState = null, opts = {}) {
  const nextPinned = forceState !== null ? !!forceState : !dockState.isPinned;
  const changed = nextPinned !== dockState.isPinned;
  dockState.isPinned = nextPinned;

  if (dockState.closeTimer) {
    clearTimeout(dockState.closeTimer);
    dockState.closeTimer = null;
  }

  if (dockState.isPinned) {
    dockState.isOpen = true;
    if (!opts.silent && changed) showToast('侧边栏已锁定常驻');
  } else {
    if (!opts.silent && changed) showToast('侧边栏已恢复自动收起');
  }

  syncDockPinUI();
  syncDrawerLayoutClasses();
  syncDockTabActiveUI();
  if (changed) scheduleLayoutSyncAfterDrawerChange();
}

function collapseDrawerExplicitly() {
  const wasPinned = dockState.isPinned;
  dockState.suppressHoverUntil = Date.now() + 350;
  if (wasPinned) {
    dockState.isPinned = false;
    syncDockPinUI();
  }
  closeFlyoutDrawer(true);
  if (wasPinned) scheduleLayoutSyncAfterDrawerChange();
}

function toggleHeaderDrawerTrigger(tabKey) {
  if (dockState.isOpen && !dockState.isPinned && dockState.activeTab === tabKey) {
    collapseDrawerExplicitly();
  } else {
    openFlyoutDrawer(tabKey);
  }
}

// Tab Button Hover & Click Listeners
dockTabBtns.forEach(btn => {
  const tabKey = btn.getAttribute('data-tab');
  // Hover: open flyout preview ONLY when unpinned (never hijack pinned tab)
  btn.addEventListener('mouseenter', () => {
    if (dockState.isPinned) return;
    if (Date.now() < dockState.suppressHoverUntil) return;
    openFlyoutDrawer(tabKey);
  });
  // Click:
  // - Pinned + same tab -> collapse sidebar
  // - Pinned + other tab -> switch tab (stay pinned)
  // - Unpinned (closed or hovered) -> open & pin this tab
  btn.addEventListener('click', () => {
    if (dockState.isPinned) {
      if (dockState.isOpen && dockState.activeTab === tabKey) {
        collapseDrawerExplicitly();
      } else {
        switchDockTab(tabKey);
        openFlyoutDrawer(tabKey);
      }
    } else {
      switchDockTab(tabKey);
      toggleDockPin(true);
    }
  });
});

// Track native <select> dropdowns inside flyoutDrawer so mouseleave into OS popup doesn't auto-close drawer
if (flyoutDrawer) {
  flyoutDrawer.addEventListener('mousedown', (e) => {
    if (e.target && e.target.tagName === 'SELECT') {
      dockState.selectOpen = true;
    }
  }, true);
  flyoutDrawer.addEventListener('change', (e) => {
    if (e.target && e.target.tagName === 'SELECT') {
      dockState.selectOpen = false;
    }
  }, true);
  flyoutDrawer.addEventListener('focusout', (e) => {
    if (e.target && e.target.tagName === 'SELECT') {
      dockState.selectOpen = false;
    }
  }, true);
}

// Mouse Leaving Activity Dock & Flyout Drawer (Hover debounce)
if (activityDock && flyoutDrawer) {
  [activityDock, flyoutDrawer].forEach(el => {
    el.addEventListener('mouseenter', () => {
      if (dockState.closeTimer) {
        clearTimeout(dockState.closeTimer);
        dockState.closeTimer = null;
      }
    });
    el.addEventListener('mouseleave', (e) => {
      if (dockState.isPinned || dockState.selectOpen) return;
      const related = e.relatedTarget;
      if (related && (activityDock.contains(related) || flyoutDrawer.contains(related))) {
        return;
      }
      closeFlyoutDrawer(false);
    });
  });
}

// Click outside unpinned flyout drawer closes it cleanly (covers header/toolbar/hotkey-opened drawers)
const DRAWER_TRIGGER_SELECTOR = '#headerPresetTriggerBtn, #headerHealthBadge, #toolbarMisregBadgeBtn, #toolbarTrapBadgeBtn';
document.addEventListener('mousedown', (e) => {
  if (!dockState.isOpen || dockState.isPinned) return;
  const target = e.target;
  if (!target || !(target instanceof Node)) return;
  if (flyoutDrawer && flyoutDrawer.contains(target)) return;
  if (activityDock && activityDock.contains(target)) return;
  if (target.closest && target.closest(DRAWER_TRIGGER_SELECTOR)) return;
  dockState.selectOpen = false;
  closeFlyoutDrawer(true);
});

// Pin & Close button event listeners
if (drawerPinBtn) drawerPinBtn.addEventListener('click', () => toggleDockPin());
if (dockPinToggleBtn) dockPinToggleBtn.addEventListener('click', () => toggleDockPin());
if (drawerCloseBtn) drawerCloseBtn.addEventListener('click', () => collapseDrawerExplicitly());

// Header & Toolbar Links to Drawer Panels (click again toggles closed when unpinned)
const headerPresetTriggerBtn = document.getElementById('headerPresetTriggerBtn');
if (headerPresetTriggerBtn) {
  headerPresetTriggerBtn.addEventListener('click', () => {
    toggleHeaderDrawerTrigger('intake');
  });
}
const toolbarMisregBadgeBtn = document.getElementById('toolbarMisregBadgeBtn');
if (toolbarMisregBadgeBtn) {
  toolbarMisregBadgeBtn.addEventListener('click', () => {
    toggleHeaderDrawerTrigger('separations');
  });
}
const toolbarTrapBadgeBtn = document.getElementById('toolbarTrapBadgeBtn');
if (toolbarTrapBadgeBtn) {
  toolbarTrapBadgeBtn.addEventListener('click', () => {
    toggleHeaderDrawerTrigger('separations');
  });
}

// -------------------------------------------------------------
// CAD Digital Caliper Controller Binding
// -------------------------------------------------------------
const toggleCaliperBtn = document.getElementById('toggleCaliperBtn');
const clearCaliperBtn = document.getElementById('clearCaliperBtn');
const caliperBadge = document.getElementById('caliperBadge');

function updateCaliperUI(count, active) {
  if (caliperBadge) {
    if (count > 0) {
      caliperBadge.textContent = count;
      caliperBadge.classList.remove('hidden');
    } else {
      caliperBadge.classList.add('hidden');
    }
  }
  if (clearCaliperBtn) {
    if (count > 0) {
      clearCaliperBtn.classList.remove('hidden');
      clearCaliperBtn.classList.add('flex');
    } else {
      clearCaliperBtn.classList.add('hidden');
      clearCaliperBtn.classList.remove('flex');
    }
  }
  if (toggleCaliperBtn) {
    toggleCaliperBtn.classList.toggle('is-active', active);
  }
}

if (typeof PrintGuardCaliperEngine !== 'undefined') {
  window.caliperInstance = new PrintGuardCaliperEngine.CadDigitalCaliper(
    canvas,
    state,
    getPresetDimensions,
    () => renderWorkbench({ sync3D: false }),
    (count, active) => updateCaliperUI(count, active)
  );
}

if (toggleCaliperBtn) {
  toggleCaliperBtn.addEventListener('click', () => {
    if (!window.caliperInstance) return;
    const active = window.caliperInstance.toggle();
    updateCaliperUI(window.caliperInstance.fixedRecords.length, active);
    showToast(active ? '已激活数显卡尺测距模式！拖拽测距，Delete 或双击清空。' : '已退出卡尺模式');
  });
}

if (clearCaliperBtn) {
  clearCaliperBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (window.caliperInstance) {
      const cleared = window.caliperInstance.clear();
      if (cleared) {
        showToast('已清空所有卡尺测距线');
      }
    }
  });
}

// -------------------------------------------------------------
// Production Intake Landing & Sandbox Mode Buttons Wiring
// -------------------------------------------------------------
['intakeSelectFileBtn', 'landingImportFileBtn', 'preflightEmptyImportBtn'].forEach(id => {
  const btn = document.getElementById(id);
  if (btn) btn.addEventListener('click', () => {
    const inp = document.getElementById('artworkFileInput');
    if (inp) inp.click();
  });
});
['enterDemoSandboxBtn', 'preflightEmptySandboxBtn'].forEach(id => {
  const btn = document.getElementById(id);
  if (btn) btn.addEventListener('click', () => {
    enterDemoSandbox(false);
    openFlyoutDrawer('preflight');
  });
});
const toggleSandboxModeBtn = document.getElementById('toggleSandboxModeBtn');
if (toggleSandboxModeBtn) {
  toggleSandboxModeBtn.addEventListener('click', () => {
    if (state.workMode === 'DEMO_SANDBOX') {
      exitToEmptyIntake();
      showToast('已退出演示沙箱，随时可拖入真实工件开始审稿。');
    } else {
      enterDemoSandbox(false);
      openFlyoutDrawer('preflight');
    }
  });
}
const exitSandboxBtn = document.getElementById('exitSandboxBtn');
if (exitSandboxBtn) {
  exitSandboxBtn.addEventListener('click', () => {
    exitToEmptyIntake();
    showToast('已退出演示沙箱，回到真实审稿待接单态。');
  });
}
const preflightOpenDecisionBtn = document.getElementById('preflightOpenDecisionBtn');
if (preflightOpenDecisionBtn) {
  preflightOpenDecisionBtn.addEventListener('click', () => {
    const b = document.getElementById('openReportBtn');
    if (b) b.click();
  });
}
const landingLoadLatestAiBtn = document.getElementById('landingLoadLatestAiBtn');
if (landingLoadLatestAiBtn) {
  landingLoadLatestAiBtn.addEventListener('click', () => {
    if (typeof PrintGuardAppIngest !== 'undefined') PrintGuardAppIngest.applyDraftById('latest');
  });
}

// -------------------------------------------------------------
// Exploded View & Unboxing Dynamic Handlers
// -------------------------------------------------------------
let isExploded = false;
const btnFoldExplode = document.getElementById('btnFoldExplode');
if (btnFoldExplode) {
  btnFoldExplode.addEventListener('click', () => {
    isExploded = !isExploded;
    btnFoldExplode.classList.toggle('bg-amber-500/30', isExploded);
    btnFoldExplode.classList.toggle('text-amber-800', isExploded);
    if (!boxGroup3d) return;

    const dist = isExploded ? 18.0 : 0.0;
    if (state.preset === 'rigid_box' && panels3d.lidBox && panels3d.baseBox) {
      panels3d.lidBox.position.y = isExploded ? 26.0 : ((48 - 42) * 0.25);
      panels3d.baseBox.position.y = isExploded ? -10.0 : 0;
    } else if (state.preset === 'fefco0427') {
      if (panels3d.rearHinge) panels3d.rearHinge.position.z = (-150 * 0.25 / 2) - dist * 0.4;
      if (panels3d.frontHinge) panels3d.frontHinge.position.z = (150 * 0.25 / 2) + dist * 0.4;
      if (panels3d.leftHinge) panels3d.leftHinge.position.x = (-220 * 0.25 / 2) - dist * 0.4;
      if (panels3d.rightHinge) panels3d.rightHinge.position.x = (220 * 0.25 / 2) + dist * 0.4;
    } else {
      const bw = state.preset === 'drawer_sleeve' ? 40 : (state.preset === 'auto_lock' ? 34 : 36);
      const bh = state.preset === 'drawer_sleeve' ? 56 : (state.preset === 'auto_lock' ? 50 : 54);
      if (panels3d.front) panels3d.front.position.z = dist * 0.4;
      if (panels3d.leftHinge) panels3d.leftHinge.position.x = (-bw / 2) - dist * 0.5;
      if (panels3d.rightHinge) panels3d.rightHinge.position.x = (bw / 2) + dist * 0.5;
      if (panels3d.topLidHinge) panels3d.topLidHinge.position.y = (bh / 2) + dist * 0.5;
      if (panels3d.bottomLidHinge) panels3d.bottomLidHinge.position.y = (-bh / 2) - dist * 0.5;
    }
    showToast(isExploded ? '已展开【结构装配公差爆炸图】：各构件分离检视' : '已复位装配闭合状态');
  });
}

let isUnboxed = false;
const btnFoldUnbox = document.getElementById('btnFoldUnbox');
if (btnFoldUnbox) {
  btnFoldUnbox.addEventListener('click', () => {
    isUnboxed = !isUnboxed;
    btnFoldUnbox.classList.toggle('bg-emerald-500/30', isUnboxed);
    btnFoldUnbox.classList.toggle('text-emerald-800', isUnboxed);

    if (state.preset === 'rigid_box' && panels3d.lidBox) {
      tweenFoldAngleTo(isUnboxed ? 0 : 90);
    } else if (state.preset === 'fefco0427' && panels3d.lidHinge) {
      panels3d.lidHinge.rotation.x = isUnboxed ? (25 * Math.PI / 180) : 0;
      if (panels3d.tuckHinge) panels3d.tuckHinge.rotation.x = isUnboxed ? (45 * Math.PI / 180) : 0;
    } else if (panels3d.topLidHinge) {
      // 90°闭合时 rotation.x 为 -Math.PI/2，掀盖 115° 对应旋转至 +25°
      const closedRad = -(state.foldAngleDeg / 90) * (Math.PI / 2);
      panels3d.topLidHinge.rotation.x = isUnboxed ? (25 * Math.PI / 180) : closedRad;
      if (panels3d.topTuckHinge) {
        panels3d.topTuckHinge.rotation.x = isUnboxed ? (-35 * Math.PI / 180) : closedRad;
      }
    }
    showToast(isUnboxed ? '已开启【成品纸盒开箱掀盖】：顶盖与插舌掀起 115°' : '顶盖已扣合闭合');
  });
}

// Keyboard Shortcuts Help Modal & Global Keybindings
const shortcutsModal = document.getElementById('shortcutsModal');
const closeShortcutsModalBtn = document.getElementById('closeShortcutsModalBtn');
const ackShortcutsBtn = document.getElementById('ackShortcutsBtn');
const dockShortcutsBtn = document.getElementById('dockShortcutsBtn');
const bottomShortcutsBtn = document.getElementById('bottomShortcutsBtn');

function openShortcutsModal() {
  if (shortcutsModal) shortcutsModal.classList.remove('hidden');
}
function closeShortcutsModal() {
  if (shortcutsModal) shortcutsModal.classList.add('hidden');
}

if (dockShortcutsBtn) dockShortcutsBtn.addEventListener('click', openShortcutsModal);
if (bottomShortcutsBtn) bottomShortcutsBtn.addEventListener('click', openShortcutsModal);
if (closeShortcutsModalBtn) closeShortcutsModalBtn.addEventListener('click', closeShortcutsModal);
if (ackShortcutsBtn) ackShortcutsBtn.addEventListener('click', closeShortcutsModal);
if (shortcutsModal) {
  shortcutsModal.addEventListener('click', (e) => {
    if (e.target === shortcutsModal) closeShortcutsModal();
  });
}

// Global Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;

  if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
    e.preventDefault();
    openShortcutsModal();
    return;
  }

  if (e.key === 'Escape') {
    if (typeof activeDefect !== 'undefined' && activeDefect) {
      dismissDefectMarker();
      return;
    }
    // reportModal 已统一接管所有审稿单与打印视图
    if (typeof reportModal !== 'undefined' && reportModal && !reportModal.classList.contains('hidden')) {
      reportModal.classList.add('hidden');
      return;
    }
    if (window.caliperInstance && window.caliperInstance.isActive) {
      window.caliperInstance.toggle(false);
      if (toggleCaliperBtn) {
        toggleCaliperBtn.classList.remove('is-active');
      }
      showToast('已退出卡尺模式');
      return;
    }
    if (shortcutsModal && !shortcutsModal.classList.contains('hidden')) {
      closeShortcutsModal();
      return;
    }
    if (dockState.isOpen) {
      collapseDrawerExplicitly();
    }
    return;
  }

  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (window.caliperInstance && window.caliperInstance.fixedRecords.length > 0) {
      e.preventDefault();
      if (e.shiftKey) {
        window.caliperInstance.clear();
        showToast('已清空所有卡尺测距线');
      } else {
        window.caliperInstance.removeLast();
        showToast('已删除最近一条卡尺测距线');
      }
      return;
    }
  }

  if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')) {
    e.preventDefault();
    if (!__pgUndoStack) return;
    const isRedo = e.shiftKey || e.key.toLowerCase() === 'y';
    const did = isRedo ? __pgUndoStack.redo() : __pgUndoStack.undo();
    if (did) showToast(isRedo ? '已重做' : '已撤销', 'success');
    else showToast('没有可' + (isRedo ? '重做' : '撤销') + '的操作', 'warning');
    return;
  }

  if (e.key === 'm' || e.key === 'M') {
    e.preventDefault();
    if (toggleCaliperBtn) toggleCaliperBtn.click();
  } else if (e.key === 'l' || e.key === 'L') {
    e.preventDefault();
    const btn = document.getElementById('toggleLoupeBtn');
    if (btn) btn.click();
  } else if (e.key === 'f' || e.key === 'F') {
    e.preventDefault();
    const btn = document.getElementById('zoomFitBtn');
    if (btn) btn.click();
  } else if (e.key === '+' || e.key === '=') {
    e.preventDefault();
    const btn = document.getElementById('zoomInBtn');
    if (btn) btn.click();
  } else if (e.key === '-' || e.key === '_') {
    e.preventDefault();
    const btn = document.getElementById('zoomOutBtn');
    if (btn) btn.click();
  } else if (e.key === 's' || e.key === 'S') {
    e.preventDefault();
    const btn = document.getElementById('toggleSplitViewBtn');
    if (btn) btn.click();
  } else if (e.key === 'p' || e.key === 'P') {
    e.preventDefault();
    const btn = document.getElementById('btnFoldAutoPlay');
    if (btn) btn.click();
  } else if (e.key === '0') {
    const btn = document.getElementById('btnFold0');
    if (btn) btn.click();
  } else if (e.key === '4') {
    const btn = document.getElementById('btnFold45');
    if (btn) btn.click();
  } else if (e.key === '9') {
    const btn = document.getElementById('btnFold90');
    if (btn) btn.click();
  } else if (e.key === '[') {
    toggleDockPin();
  } else if (e.key === '1') {
    openFlyoutDrawer('intake');
  } else if (e.key === '2') {
    openFlyoutDrawer('preflight');
  } else if (e.key === '3') {
    openFlyoutDrawer('separations');
  } else if (e.key === '5') {
    openFlyoutDrawer('projects');
  } else if (e.key === '6') {
    openFlyoutDrawer('tools');
  }
});

/* ----------------------------------------------------
 * Persistence Layer (js/app-store.js + js/app-ui.js)
 * ---------------------------------------------------- */
function makeThumbnail() {
  try {
    const c = document.getElementById('proofingCanvas');
    if (!c || !c.width || !c.height) return null;
    const t = document.createElement('canvas');
    const scale = Math.min(1, 260 / Math.max(c.width, c.height));
    t.width = Math.max(1, Math.round(c.width * scale));
    t.height = Math.max(1, Math.round(c.height * scale));
    t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
    return t.toDataURL('image/jpeg', 0.6);
  } catch (err) { return null; }
}

/* opts.skipThumbnail: 恢复横幅基线比较等"用完即弃"场景省略缩略图
   （canvas → JPEG dataURL 开销白付）；undefined 字段经 JSON.stringify（localStorage
   兜底）天然不落盘，IndexedDB 结构化克隆下消费方也按 falsy 处理，语义等同缺席。
   自动保存/存工程等需要缩略图的调用方不传 opts，行为不变。 */
function makeSnapshot(opts) {
  const snap = PrintGuardStore.serializeState(state);
  snap.thumbnail = (opts && opts.skipThumbnail) ? undefined : makeThumbnail();
  return snap;
}

async function applySnapshot(snap, isExternal) {
  if (!snap || typeof snap !== 'object') return;
  __pgUndoSuppressed = true; /* 回放不产生撤销步 */
  try {
    const fields = PrintGuardStore.deserializeState(snap) || {};
    Object.assign(state, fields);

    // 重放附件 1：设计稿 dataURL -> Image
    state.customImage = null; state.customImageName = null; state.customSeparationCache = null;
    if (snap._artworkDataUrl) {
      await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => { state.customImage = img; state.customImageName = snap.customImageName || '设计稿'; resolve(); };
        img.onerror = () => resolve();
        img.src = snap._artworkDataUrl;
      });
    }
    // 重放附件 2：DXF 原文 -> 完整导入管线（同步横幅/徽章/渲染）
    state.customDxf = null;
    if (snap._dxfRawText && typeof PrintGuardDxf !== 'undefined' && typeof handleDxfStringImport === 'function') {
      try { handleDxfStringImport(snap._dxfRawText, snap.customDxfName, true); } catch (err) { state.customDxf = null; }
    } else if (state.preset === 'custom_dxf') {
      state.preset = (fields.preset && fields.preset !== 'custom_dxf') ? fields.preset : 'reverse_tuck';
    }

    if (state.customImage || state.customDxf) {
      state.currentJobMeta = state.currentJobMeta || {
        name: state.customImageName || state.customDxfName || snap.name || '已恢复审稿档案',
        sha256: null,
        sourceType: state.customDxf ? 'dxf' : 'image',
        widthMm: null,
        heightMm: null,
        pageIndex: 0,
        pageCount: 1,
        hasArtwork: !!state.customImage
      };
      setWorkMode('REAL_JOB', { silent: true });
    } else if (state.workMode === 'EMPTY') {
      setWorkMode('DEMO_SANDBOX', { silent: true });
    }

    syncControlsFromState();
    updateArtworkCardUI();
    if (typeof updateBarcodeQuietZoneAudit === 'function') updateBarcodeQuietZoneAudit();
    if (typeof updatePreflightUI === 'function') updatePreflightUI();
    resizeCanvas();
    renderWorkbench();
    refreshTruthAudit();
  } finally {
    __pgUndoSuppressed = false;
    if (__pgUndoStack) {
      __pgUndoStack.cancelBatch();
      /* 外部状态加载（恢复横幅/载入工程/导入工程文件）是撤销语义断点：清栈防跨工程回滚 */
      if (isExternal) __pgUndoStack.reset();
    }
  }
}

function syncControlsFromState() {
  const ps = document.getElementById('boxPresetSelect');
  if (ps) {
    let hasOpt = false;
    for (const o of ps.options) { if (o.value === state.preset) { ps.value = state.preset; hasOpt = true; break; } }
    // 派发 change 级联同步 CAD 规格四宫格 / 模规参数 / 工具栏徽章（DXF 路径已自行同步，跳过）
    if (hasOpt && state.preset !== 'custom_dxf') ps.dispatchEvent(new Event('change'));
  }
  document.querySelectorAll('.bleed-btn').forEach(b => {
    if (parseFloat(b.dataset.bleed) === parseFloat(state.bleedMm)) {
      b.className = 'bleed-btn py-1 rounded border border-cadCyan bg-cadCyan/20 text-[11px] text-cadCyan font-mono font-bold transition';
    } else {
      b.className = 'bleed-btn py-1 rounded border border-brandBorder bg-white/55 hover:bg-white text-[11px] text-slate-700 font-mono transition';
    }
  });
  const bv = document.getElementById('bleedValueBadge');
  if (bv) bv.textContent = parseFloat(state.bleedMm).toFixed(1) + ' mm';
  const ms = document.getElementById('misregSlider');
  if (ms) {
    ms.value = state.misregistrationMm;
    const t = document.getElementById('toolbarMisregVal');
    if (t) t.textContent = parseFloat(state.misregistrationMm).toFixed(2) + 'mm';
  }
  const pfs = document.getElementById('pipFoldSlider');
  if (pfs && parseFloat(pfs.value) !== state.foldAngleDeg) {
    pfs.value = state.foldAngleDeg;
    pfs.dispatchEvent(new Event('input'));
  }
  const ts = document.getElementById('trapSelect');
  if (ts) {
    ts.value = state.trapMode;
    const tbTrap = document.getElementById('toolbarTrapVal');
    if (tbTrap) tbTrap.textContent = state.trapMode === 'none' ? '0mm' : (state.trapMode === 'heavy' ? '0.15mm' : '0.08mm');
  }
  const bt = document.getElementById('barcodeTypeSelect');
  if (bt) bt.value = state.barcode.type;
  const bc = document.getElementById('barcodeCodeInput');
  if (bc) bc.value = state.barcode.code;
  const bs = document.getElementById('bwrSlider');
  if (bs && parseFloat(bs.value) !== state.barcode.bwrMm) {
    bs.value = state.barcode.bwrMm;
    bs.dispatchEvent(new Event('input'));
  }
  const pmBtn = document.getElementById('togglePlateModeBtn');
  if (pmBtn) {
    pmBtn.textContent = state.isPlateMonochrome ? '单色CTP版材' : '全彩打样';
    pmBtn.className = state.isPlateMonochrome
      ? 'bg-amber-500/20 text-amber-700 border border-amber-500/40 text-[11px] px-2.5 py-1 rounded font-mono transition'
      : 'bg-brandSurface hover:bg-brandHover text-slate-700 border border-brandBorder text-[11px] px-2.5 py-1 rounded font-mono transition';
  }
  document.querySelectorAll('.plate-card').forEach(c => {
    const isActive = c.dataset.plate === state.activePlate;
    c.classList.toggle('active', isActive);
    c.classList.toggle('border-cadCyan/70', isActive);
    c.classList.toggle('bg-brandCard', isActive);
    c.classList.toggle('bg-white/55', !isActive);
    c.classList.toggle('border-brandBorder', !isActive);
  });
  const layerBtns = { artwork: 'toggleArtLayer', cut: 'toggleCutLayer', crease: 'toggleCreaseLayer', dims: 'toggleDimsLayer' };
  Object.keys(layerBtns).forEach(k => {
    const btn = document.getElementById(layerBtns[k]);
    if (btn) btn.classList.toggle('opacity-35', !state.layers[k]);
  });
  if (state.preset !== 'custom_dxf') {
    const map = {
      reverse_tuck: '医药反插盒 (RTC)', fefco0427: 'FEFCO 0427 飞机盒', rigid_box: '刚性天地盖',
      auto_lock: '自锁底盒', drawer_sleeve: '抽屉套盒', label_roll: '卷筒标签'
    };
    const badge = document.getElementById('activePresetBadge');
    if (badge && map[state.preset]) badge.textContent = map[state.preset];
  }
}

function initPersistence() {
  if (typeof PrintGuardStore === 'undefined') { console.warn('PrintGuardStore 未加载，跳过持久化'); return; }
  __pgAutosaver = PrintGuardStore.createAutosaver({
    debounceMs: 3000,
    buildSnapshot: makeSnapshot,
    onSaved: (ok, err) => { if (!ok && err) console.warn('[PrintGuardStore] 自动保存失败:', err); }
  });
  __pgUndoStack = PrintGuardStore.createUndoStack({
    limit: 30,
    getSnap: function () {
      /* 撤销快照瘦身：剔除附件/资产域（与 UNDO_EXCLUDED_KEYS 对齐），恢复时保留当前资产 */
      var s = PrintGuardStore.serializeState(state);
      delete s._artworkDataUrl; delete s._dxfRawText;
      delete s.customImageName; delete s.customDxfName;
      return s;
    },
    applySnap: function (snap) { applySnapshot(snap); }
  });
  if (typeof PrintGuardAppUI !== 'undefined') {
    PrintGuardAppUI.init({
      state,
      Store: PrintGuardStore,
      makeSnapshot,
      applySnapshot,
      makeThumbnail,
      showToast
    });
  }
  if (typeof PrintGuardAppIngest !== 'undefined') {
    PrintGuardAppIngest.init({
      state,
      applySnapshot,
      showToast,
      onDraftApplied: (draft) => {
        state.ingestDraft = draft;
        state.pdfInspection = null;
        const doc = (draft && draft.doc) || {};
        state.currentJobMeta = {
          name: doc.name || draft.id || 'Illustrator 草稿',
          sha256: null,
          sourceType: 'illustrator',
          widthMm: doc.widthMm || null,
          heightMm: doc.heightMm || null,
          pageIndex: 0,
          pageCount: 1,
          hasArtwork: !!(state.customImage || (draft && draft.artworkDataUrl))
        };
        setWorkMode('REAL_JOB', { silent: true });
        setTimeout(() => {
          refreshTruthAudit();
          if (typeof openFlyoutDrawer === 'function') openFlyoutDrawer('preflight');
        }, 180);
      },
      onSpotCheckUpdated: (spotCheck) => {
        if (spotCheck && spotCheck.result && spotCheck.result.summary) {
          const s = spotCheck.result.summary;
          state.workshopGateResult = {
            checked: true,
            passed: (s.out_of_gamut || 0) === 0,
            processName: spotCheck.result.process_name || spotCheck.result.process_id,
            passportHash: '',
            outOfGamutCount: s.out_of_gamut || 0,
            summaryText: `色域内 ${s.in_gamut || 0} / 临界 ${s.borderline || 0} / 超色域 ${s.out_of_gamut || 0}`
          };
          refreshTruthAudit();
        }
      },
      onServerStatusChange: (online) => {
        const chip = document.getElementById('landingAiStatusChip');
        const loadBtn = document.getElementById('landingLoadLatestAiBtn');
        if (chip) {
          chip.textContent = online ? '● AI 桥接服务在线 (127.0.0.1)' : '○ 本地纯前端离线模式（可随时拖入文件）';
          chip.className = online ? 'font-mono text-[10px] text-emerald-700' : 'font-mono text-[10px] text-slate-500';
        }
        if (online && loadBtn && PrintGuardAppIngest.listDrafts) {
          PrintGuardAppIngest.listDrafts().then((drafts) => {
            if (drafts && drafts.length) {
              loadBtn.classList.remove('hidden');
              loadBtn.textContent = `载入 Illustrator 最新草稿：${drafts[0].name || drafts[0].id}（共 ${drafts.length} 份）`;
            } else {
              loadBtn.classList.add('hidden');
            }
          }).catch(() => {});
        } else if (loadBtn) {
          loadBtn.classList.add('hidden');
        }
      }
    });
  }
}

// Initialization
window.addEventListener('resize', () => {
  resizeCanvas();
  if (typeof clampPipWithinParent === 'function') clampPipWithinParent();
});
window.addEventListener('load', () => {
  autoFitCanvasZoom({ render: false });
  resizeCanvas();
  updateHealthScore();
  init3DViewport();
  updateDieCuttingKerfSpecs();
  updateBarcodeQuietZoneAudit(); /* 首屏同步 GS1 静区审计徽章（原先仅条码控件交互/快照恢复时刷新） */
  /* ---- HUD 首帧真实初值（画布左下密度计 ΔE/TAC 读数）----
     顺序论证：本监听器首行 resizeCanvas() 末尾已调用 renderWorkbench()+drawRulers()
     （见 resizeCanvas() 定义末段），故走到这里时画布已完成首帧渲染，像素采样审计可用。
     computeCanvasDeltaEAudit/computeTacAudit 是同脚本后段的函数声明（提升可用），
     且 load 事件触发时整个脚本早已执行完毕，无 const/let TDZ 风险，可直接调用。
     仅填充 ΔE/TAC 两个测量型读数；hudDensityVal/hudLabVal 是光标语义（无光标时无意义），
     保持静态占位不动；audit 为 null（画布被污染/引擎缺失）时同样保持占位。 */
  const syncHudAuditReadouts = () => {
    const hudDeltaEAudit = computeCanvasDeltaEAudit();
    if (hudDeltaEAudit) {
      const hudDeEl = document.getElementById('hudDeltaEVal');
      if (hudDeEl) {
        hudDeEl.textContent = `ΔE₀₀ ${hudDeltaEAudit.deltaE.toFixed(2)}`;
        hudDeEl.className = hudDeltaEAudit.deltaE <= 1.5 ? 'text-emerald-600 font-bold' : hudDeltaEAudit.deltaE <= 2.5 ? 'text-amber-600 font-bold' : 'text-rose-500 font-bold';
      }
      if (hudDeltaEAudit.evaluation) {
        const hudBadgeEl = document.getElementById('hudDeltaEBadge');
        if (hudBadgeEl) {
          const rawLabel = hudDeltaEAudit.evaluation.labelZh || '';
          const shortStatus = hudDeltaEAudit.deltaE <= 1.5 ? '优秀 PASS' : hudDeltaEAudit.deltaE <= 2.5 ? '商业允收' : '超标 FAIL';
          hudBadgeEl.textContent = shortStatus;
          hudBadgeEl.title = rawLabel;
          hudBadgeEl.className = hudDeltaEAudit.deltaE <= 1.5
            ? 'px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 text-[9px] font-sans font-semibold truncate max-w-[150px]'
            : hudDeltaEAudit.deltaE <= 2.5
            ? 'px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 border border-amber-500/30 text-[9px] font-sans font-semibold truncate max-w-[150px]'
            : 'px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 border border-rose-500/30 text-[9px] font-sans font-semibold truncate max-w-[150px]';
        }
      }
    }
    const hudTacAudit = computeTacAudit();
    if (hudTacAudit) {
      const hudTacEl = document.getElementById('hudTacVal');
      if (hudTacEl) hudTacEl.textContent = `${(hudTacAudit.tacPeak * 100).toFixed(0)}%`;
    }
  };
  const headerHealthBadgeEl = document.getElementById('headerHealthBadge');
  if (headerHealthBadgeEl) {
    headerHealthBadgeEl.addEventListener('click', () => {
      if (typeof toggleHeaderDrawerTrigger === 'function') toggleHeaderDrawerTrigger('preflight');
      else if (typeof openFlyoutDrawer === 'function') openFlyoutDrawer('preflight');
    });
  }
  syncRightDockVisibility();
  syncHudAuditReadouts();
  setTimeout(() => {
    resizeCanvas();
    resize3DViewport();
    syncHudAuditReadouts();
  }, 80);
  switchDockTab('intake');
  initPersistence();
  const hashPanelRaw = (location.hash.match(/panel=([a-z0-9]+)/i) || [])[1];
  const hashPanel = hashPanelRaw ? resolveDockTabKey(hashPanelRaw) : null;
  const hashIngest = (location.hash.match(/ingest=([a-z0-9-]+)/i) || [])[1];
  const hashDemo = (location.hash.match(/demo=([a-z]+)/i) || [])[1];
  const hashSandbox = /sandbox=1/i.test(location.hash);

  if (hashDemo || hashSandbox) {
    enterDemoSandbox(true);
  } else {
    setWorkMode('EMPTY', { silent: true });
  }

  if (hashPanel) {
    switchDockTab(hashPanel);
    if (typeof openFlyoutDrawer === 'function') openFlyoutDrawer(hashPanel);
  }
  if (hashIngest && typeof PrintGuardAppIngest !== 'undefined') {
    switchDockTab('intake');
    if (typeof openFlyoutDrawer === 'function') openFlyoutDrawer('intake');
    setTimeout(() => PrintGuardAppIngest.applyDraftById(hashIngest), 600);
  }
  if (hashDemo === 'toast') setTimeout(() => showToast('已应用 UCR/GCR 底色去除曲线，暗部最大总墨量降至安全值 280%。', 'success'), 600);
  if (hashDemo === 'warning') setTimeout(() => showToast('套印位移 0.50mm 已达工艺上限，建议开启陷印补偿。', 'warning'), 600);
  if (hashDemo === 'report' || hashDemo === 'cert') { const b = document.getElementById('openReportBtn'); if (b) setTimeout(() => b.click(), 500); }
  if (hashDemo === 'help') { if (typeof openShortcutsModal === 'function') setTimeout(() => openShortcutsModal(), 500); }
  if (hashDemo === 'split') { const b = document.getElementById('toggleSplitViewBtn'); if (b) setTimeout(() => b.click(), 500); }
  if (hashDemo === 'pipmin') { const b = document.getElementById('togglePipSizeBtn'); if (b) setTimeout(() => b.click(), 500); }
  if (hashDemo === 'pipmax') { const b = document.getElementById('togglePipMaxBtn'); if (b) setTimeout(() => b.click(), 500); }
  if (hashDemo === 'loupe') { const b = document.getElementById('toggleLoupeBtn'); if (b) setTimeout(() => b.click(), 500); }
  if (hashDemo === 'caliper') { const b = document.getElementById('toggleCaliperBtn'); if (b) setTimeout(() => b.click(), 500); }
  if (hashDemo === 'explode') { const b = document.getElementById('btnFoldExplode'); if (b) setTimeout(() => b.click(), 700); }
  if (hashDemo === 'restore') {
    let pollCount = 0;
    const iv = setInterval(() => {
      const b = document.getElementById('pgRestoreBtn');
      if (b) { clearInterval(iv); b.click(); }
      else if (++pollCount > 60) clearInterval(iv);
    }, 300);
  }
        if (hashDemo === 'banner' && typeof PrintGuardStore !== 'undefined') {
    PrintGuardStore.saveAutosave({ preset: 'rigid_box', foldAngleDeg: 45, isRgbFixed: true, layers: { artwork: true, cut: true, crease: true, dims: true }, barcode: { type: 'EAN-13', code: '6901234567895', bwrMm: 0.025 } }).then(() => { history.replaceState(null, '', location.pathname); location.reload(); });
  }
});

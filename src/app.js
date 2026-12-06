// ------------------------------------------------------------
//  Kaca (Kina-Pet) — Orkestrasi Utama 9 Halaman Widget
// ------------------------------------------------------------

const TABS = [
  { id: 'control', title: 'Pusat Kontrol', expandable: false },
  { id: 'music', title: 'Musik', expandable: false },
  { id: 'focus', title: 'Fokus', expandable: false },
  { id: 'tasks', title: 'Tugas', expandable: true },
  { id: 'notes', title: 'Catatan', expandable: true },
  { id: 'calc', title: 'Kalkulator', expandable: false },
  { id: 'calendar', title: 'Kalender', expandable: false },
  { id: 'shelf', title: 'Rak gambar', expandable: true },
  { id: 'system', title: 'Sistem', expandable: false },
  { id: 'settings', title: 'Pengaturan', expandable: false }
];

const THEME_PRESETS = [
  { name: 'Biru', hex: 0x0A84FF },
  { name: 'Cyan', hex: 0x22D3EE },
  { name: 'Mint', hex: 0x63E6BE },
  { name: 'Hijau', hex: 0x30D158 },
  { name: 'Kuning', hex: 0xFFD60A },
  { name: 'Oranye', hex: 0xFF9F0A },
  { name: 'Merah', hex: 0xFF453A },
  { name: 'Pink', hex: 0xFF375F },
  { name: 'Ungu', hex: 0xBF5AF2 },
  { name: 'Indigo', hex: 0x5E5CE6 },
  { name: 'Putih', hex: 0xE5E5EA },
  { name: 'Abu', hex: 0x8E8E93 }
];

const PROJECT_COLORS = ['#22D3EE', '#60A5FA', '#A78BFA', '#34D399', '#FBBF24', '#FB923C', '#F87171', '#94A3B8'];
const PROJECT_ICONS = ['📁', '💼', '🏠', '📖', '🎓', '💻', '🎨', '🛒', '🏋️', '⭐'];

function contentHeightFor(tab, expanded) {
  switch (tab) {
    case 'control': return 236;
    case 'music': return 196;
    case 'focus': return 226;
    case 'tasks': return expanded ? 520 : 390;
    case 'notes': return expanded ? 430 : 250;
    case 'calc': return 458;
    case 'calendar': return 410;
    case 'shelf': return expanded ? 390 : 220;
    case 'system': return 330;
    case 'settings': return 420;
    default: return 390;
  }
}

// ------------------------------------------------------------
//  State Aplikasi
// ------------------------------------------------------------
let prefs = {};
let activeTab = 'control';
let expandedTabs = new Set();
let swipeBlocked = false;
const pageAnims = new Map();
let hubLayout = {
  growsUp: false,
  anchorTop: 6,
  anchorBottom: 600,
  viewH: 900,
  cardLeftLocal: 0,
  capsule: { enabled: false, xLocal: 0, yLocal: 0, width: 96, height: 160, growsUp: false }
};

const audioEngine = new AmbientAudioEngine();

const hubRoot = document.getElementById('hubRoot');
const hubCard = document.getElementById('hubCard');
const pagerViewport = document.getElementById('pagerViewport');
const quickCapsule = document.getElementById('quickCapsule');

// ------------------------------------------------------------
//  Warna & Tema Dinamis
// ------------------------------------------------------------
function intToHex(n) {
  return '#' + ((Number(n) || 0) & 0xFFFFFF).toString(16).padStart(6, '0').toUpperCase();
}
function isLightHex(n) {
  const v = (Number(n) || 0) & 0xFFFFFF;
  const r = ((v >> 16) & 0xFF) / 255;
  const g = ((v >> 8) & 0xFF) / 255;
  const b = (v & 0xFF) / 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 0.62;
}
function lighterColor(n, frac = 0.35) {
  const v = (Number(n) || 0) & 0xFFFFFF;
  const r = Math.round(((v >> 16) & 0xFF) * (1 - frac) + 255 * frac);
  const g = Math.round(((v >> 8) & 0xFF) * (1 - frac) + 255 * frac);
  const b = Math.round((v & 0xFF) * (1 - frac) + 255 * frac);
  return `rgb(${r},${g},${b})`;
}
function parseHexInput(str) {
  let t = (str || '').trim().toUpperCase();
  if (t.startsWith('#')) t = t.slice(1);
  if (t.length === 3) t = t.split('').map(c => c + c).join('');
  if (!/^[0-9A-F]{6}$/.test(t)) return null;
  return parseInt(t, 16);
}

function applyThemeFromPrefs() {
  const wHex = prefs['theme.widget'] || 0x0A84FF;
  const rHex = prefs['theme.robot'] || 0x22D3EE;
  const root = document.documentElement.style;
  root.setProperty('--accent', intToHex(wHex));
  root.setProperty('--accent-soft', lighterColor(wHex));
  root.setProperty('--on-accent', isLightHex(wHex) ? '#111113' : '#FFFFFF');
  root.setProperty('--robot-color', intToHex(rHex));
  root.setProperty('--robot-soft', lighterColor(rHex));
}

// ------------------------------------------------------------
//  Navigasi Halaman Smooth ala macOS (2-Frame Slide-In + Spring Height)
// ------------------------------------------------------------
// Semua data dari user/file/jaringan wajib lewat esc() sebelum masuk innerHTML
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderPagerDots() {
  const wrap = document.getElementById('pagerDots');
  if (wrap.children.length !== TABS.length) {
    wrap.innerHTML = '';
    for (const t of TABS) {
      const btn = document.createElement('button');
      btn.className = 'pager-dot-btn' + (t.id === activeTab ? ' active' : '');
      btn.setAttribute('data-dot', t.id);
      btn.title = t.title;
      btn.innerHTML = '<span class="pager-dot"></span>';
      btn.addEventListener('click', () => goToTab(t.id));
      wrap.appendChild(btn);
    }
  } else {
    Array.from(wrap.children).forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-dot') === activeTab);
    });
  }
}

function cardYFor(h) {
  const base = hubLayout.growsUp ? (hubLayout.anchorBottom - h) : hubLayout.anchorTop;
  return Math.round(Math.max(6, Math.min(base, hubLayout.viewH - h - 6)));
}

let capsuleAnimPhase = 'open'; // 'open' | 'closing'

function applyQuickCapsuleLayout(instant = false) {
  if (!quickCapsule) return;
  const cap = hubLayout.capsule;
  if (!cap || !cap.enabled) {
    quickCapsule.classList.add('hidden');
    return;
  }
  quickCapsule.classList.remove('hidden');
  if (instant) {
    quickCapsule.classList.add('no-anim');
  }
  quickCapsule.style.transformOrigin = cap.growsUp ? 'bottom center' : 'top center';
  if (capsuleAnimPhase === 'closing') {
    const dy = cap.growsUp ? 12 : -12;
    quickCapsule.style.transform = `translate3d(${cap.xLocal}px, ${cap.yLocal + dy}px, 0) scale(0.84, 0.16)`;
    quickCapsule.style.opacity = '0';
  } else {
    quickCapsule.style.transform = `translate3d(${cap.xLocal}px, ${cap.yLocal}px, 0) scale(1, 1)`;
    quickCapsule.style.opacity = '1';
  }
  if (instant) {
    void quickCapsule.offsetHeight;
    quickCapsule.classList.remove('no-anim');
  }
}

function applyCardGeometry(instant = false) {
  const isExp = expandedTabs.has(activeTab);
  const contentH = contentHeightFor(activeTab, isExp);
  const cardH = contentH + 116;

  if (instant) {
    hubCard.classList.add('no-anim');
  }
  hubCard.style.height = cardH + 'px';
  pagerViewport.style.height = contentH + 'px';
  hubCard.style.transform = `translate3d(${hubLayout.cardLeftLocal || 0}px, ${cardYFor(cardH)}px, 0)`;
  if (instant) {
    void hubCard.offsetHeight;
    hubCard.classList.remove('no-anim');
  }
  applyQuickCapsuleLayout(instant);
}

function cancelPageAnim(tabId) {
  const anim = pageAnims.get(tabId);
  if (anim) {
    try { anim.cancel(); } catch {}
    pageAnims.delete(tabId);
  }
}

function updatePagerLayout(snapInstant = false) {
  applyCardGeometry(snapInstant);

  document.querySelectorAll('.hub-page').forEach((el) => {
    const tabId = el.getAttribute('data-tab');
    const h = contentHeightFor(tabId, expandedTabs.has(tabId));
    el.style.height = h + 'px';
    cancelPageAnim(tabId);
    if (tabId === activeTab) {
      el.classList.remove('parked', 'leaving');
      el.classList.add('active');
    } else {
      el.classList.remove('active', 'leaving');
      el.classList.add('parked');
    }
  });

  document.querySelectorAll('.expand-btn').forEach((btn) => {
    const t = btn.getAttribute('data-expand');
    btn.textContent = expandedTabs.has(t) ? '⤡' : '⤢';
    btn.title = expandedTabs.has(t) ? 'Perkecil' : 'Perbesar';
  });

  renderPagerDots();
  onActiveTabChanged();
}

function goToTab(targetTab) {
  if (targetTab === activeTab) return;
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
  const oldTab = activeTab;
  const oldIdx = TABS.findIndex(t => t.id === oldTab);
  const newIdx = TABS.findIndex(t => t.id === targetTab);
  const dir = newIdx >= oldIdx ? 1 : -1;

  activeTab = targetTab;
  window.kacaAPI.setHubTab(activeTab, Array.from(expandedTabs));
  applyCardGeometry(false);

  document.querySelectorAll('.hub-page').forEach((el) => {
    const tabId = el.getAttribute('data-tab');
    const h = contentHeightFor(tabId, expandedTabs.has(tabId));
    el.style.height = h + 'px';

    if (tabId === activeTab) {
      cancelPageAnim(tabId);
      el.classList.remove('parked', 'leaving');
      el.classList.add('active');
      const inAnim = el.animate(
        [
          { transform: `translate3d(${dir * 32}px, 0, 0)`, opacity: 0 },
          { transform: 'translate3d(0px, 0, 0)', opacity: 1 }
        ],
        { duration: 300, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'both' }
      );
      pageAnims.set(tabId, inAnim);
      inAnim.onfinish = () => {
        if (pageAnims.get(tabId) === inAnim) {
          pageAnims.delete(tabId);
          try { inAnim.cancel(); } catch {}
        }
      };
    } else if (tabId === oldTab) {
      cancelPageAnim(tabId);
      el.classList.remove('active', 'parked');
      el.classList.add('leaving');
      const outAnim = el.animate(
        [
          { transform: 'translate3d(0px, 0, 0)', opacity: 1 },
          { transform: `translate3d(${-dir * 32}px, 0, 0)`, opacity: 0 }
        ],
        { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
      );
      pageAnims.set(tabId, outAnim);
      outAnim.onfinish = () => {
        if (pageAnims.get(tabId) === outAnim) {
          pageAnims.delete(tabId);
          if (activeTab !== tabId) {
            el.classList.remove('leaving', 'active');
            el.classList.add('parked');
          }
          try { outAnim.cancel(); } catch {}
        }
      };
    } else {
      cancelPageAnim(tabId);
      el.classList.remove('active', 'leaving');
      el.classList.add('parked');
    }
  });

  document.querySelectorAll('.expand-btn').forEach((btn) => {
    const t = btn.getAttribute('data-expand');
    btn.textContent = expandedTabs.has(t) ? '⤡' : '⤢';
    btn.title = expandedTabs.has(t) ? 'Perkecil' : 'Perbesar';
  });

  renderPagerDots();
  onActiveTabChanged();
}

function stepTab(delta) {
  const idx = TABS.findIndex(t => t.id === activeTab);
  const next = (idx + delta + TABS.length) % TABS.length;
  goToTab(TABS[next].id);
}

function toggleExpanded(tabId = activeTab) {
  if (expandedTabs.has(tabId)) expandedTabs.delete(tabId);
  else expandedTabs.add(tabId);
  window.kacaAPI.setHubTab(activeTab, Array.from(expandedTabs));
  updatePagerLayout();
}

document.getElementById('prevPageBtn').addEventListener('click', () => stepTab(-1));
document.getElementById('nextPageBtn').addEventListener('click', () => stepTab(1));
document.getElementById('closeHubBtn').addEventListener('click', () => window.kacaAPI.closeHub());
document.getElementById('eqBtn').addEventListener('click', () => goToTab('music'));

document.querySelectorAll('.expand-btn').forEach((btn) => {
  btn.addEventListener('click', () => toggleExpanded(btn.getAttribute('data-expand')));
});

// Swipe 2 jari horizontal di trackpad & SwipeGate
document.querySelectorAll('.swipe-block').forEach((el) => {
  el.addEventListener('mouseenter', () => { swipeBlocked = true; });
  el.addEventListener('mouseleave', () => { swipeBlocked = false; });
});

let swipeAccum = 0;
let swipeResetTimer = null;
window.addEventListener('wheel', (e) => {
  if (swipeBlocked) return;
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.4) {
    swipeAccum += e.deltaX;
    if (Math.abs(swipeAccum) > 65) {
      stepTab(swipeAccum > 0 ? 1 : -1);
      swipeAccum = 0;
    }
    if (swipeResetTimer) clearTimeout(swipeResetTimer);
    swipeResetTimer = setTimeout(() => { swipeAccum = 0; }, 180);
  }
}, { passive: true });

// ------------------------------------------------------------
//  Header: Jam, Tanggal, Equalizer, & Baterai
// ------------------------------------------------------------
let batteryInfo = { percent: 100, charging: true };

async function initBatteryMonitor() {
  if (navigator.getBattery) {
    try {
      const bat = await navigator.getBattery();
      const update = () => {
        batteryInfo.percent = Math.round((bat.level || 1) * 100);
        batteryInfo.charging = Boolean(bat.charging);
        renderHeaderBattery();
      };
      bat.addEventListener('levelchange', update);
      bat.addEventListener('chargingchange', update);
      update();
    } catch {}
  }
}

function renderHeaderBattery() {
  const pct = Math.max(0.02, Math.min(1, batteryInfo.percent / 100));
  const chg = batteryInfo.charging;
  const col = (pct <= 0.2 && !chg) ? '#FF453A' : ((pct <= 0.4 && !chg) ? '#FF9F0A' : '#30D158');
  const arc = document.getElementById('headerBatArc');
  const bolt = document.getElementById('headerBatBolt');
  arc.setAttribute('stroke', col);
  arc.setAttribute('stroke-dashoffset', String(1 - pct));
  bolt.style.display = chg ? 'block' : 'none';
  bolt.style.color = col;
  document.getElementById('headerBatWrap').title = `Baterai ${batteryInfo.percent}%${chg ? ' · mengisi' : ''}`;
}

function updateHeaderClock() {
  const now = new Date();
  document.getElementById('headerDate').textContent = AppCal.headerDate(now);
  document.getElementById('headerTime').textContent = AppCal.headerTime(now);
}
setInterval(updateHeaderClock, 15000);
updateHeaderClock();
initBatteryMonitor();

function updateEqualizerActive() {
  const active = mediaState.playing || ambientState.current !== null;
  document.getElementById('eqBtn').classList.toggle('active', active);
}

// ------------------------------------------------------------
//  Sinkronisasi Status ke MascotWindow
// ------------------------------------------------------------
function syncMascotState() {
  const total = pomoDuration(pomoState.mode);
  let badgeText = null;
  let badgeTint = null;
  let progress = null;
  const modeTint = pomoState.mode === 'focus' ? '#FF453A' : (pomoState.mode === 'short' ? '#0A84FF' : '#64D2FF');

  if (pomoState.isRunning) {
    badgeText = pomoTimeString();
    badgeTint = modeTint;
    progress = pomoState.remaining / Math.max(1, total);
  } else if (pomoState.remaining < total) {
    badgeText = 'jeda ' + pomoTimeString();
    progress = pomoState.remaining / Math.max(1, total);
  }

  const ambNames = ['Hujan', 'Ombak', 'Api unggun', 'White noise', 'Pink noise', 'Brown noise'];
  updateEqualizerActive();
  window.kacaAPI.updateMascotState({
    badgeText,
    badgeTint,
    progress,
    progressColor: modeTint,
    pomoMode: pomoState.mode,
    pomoRunning: pomoState.isRunning,
    pomoTimeStr: pomoTimeString(),
    musicPlaying: Boolean(mediaState.playing),
    ambientOn: ambientState.current !== null,
    rainOn: ambientState.current === 0,
    ambientLabel: ambientState.current !== null ? ambNames[ambientState.current] : null
  });
}

// ============================================================
//  0. MODUL PUSAT KONTROL (Wi-Fi, Bluetooth, Volume Slider, Kecerahan Slider)
// ============================================================
let ctrlState = {
  volume: 70,
  muted: false,
  brightness: 80,
  wifiOn: true,
  wifiSsid: 'Terhubung',
  btOn: true
};
let isDraggingVol = false;
let isDraggingBri = false;

function renderControlTab() {
  const wifiBtn = document.getElementById('ctrlWifiBtn');
  const btBtn = document.getElementById('ctrlBtBtn');
  wifiBtn.classList.toggle('active', Boolean(ctrlState.wifiOn));
  document.getElementById('ctrlWifiSub').textContent = ctrlState.wifiOn ? (ctrlState.wifiSsid || 'Terhubung') : 'Mati';

  btBtn.classList.toggle('active', Boolean(ctrlState.btOn));
  document.getElementById('ctrlBtSub').textContent = ctrlState.btOn ? 'Aktif' : 'Mati';

  const effVol = ctrlState.muted ? 0 : ctrlState.volume;
  document.getElementById('ctrlMuteBtn').textContent = (ctrlState.muted || effVol === 0) ? '🔇' : (effVol < 45 ? '🔉' : '🔊');
  document.getElementById('ctrlVolPct').textContent = ctrlState.muted ? 'Bisu' : `${ctrlState.volume}%`;
  if (!isDraggingVol) {
    document.getElementById('ctrlVolSlider').value = ctrlState.volume;
  }

  document.getElementById('ctrlBriPct').textContent = `${ctrlState.brightness}%`;
  if (!isDraggingBri) {
    document.getElementById('ctrlBriSlider').value = ctrlState.brightness;
  }
  renderQuickCapsuleValues();
}

function renderQuickCapsuleValues() {
  const briFill = document.getElementById('qcBriFill');
  const briPct = document.getElementById('qcBriPct');
  const briTrack = document.getElementById('qcBriTrack');
  const briIcon = document.getElementById('qcBriIcon');
  const volFill = document.getElementById('qcVolFill');
  const volPct = document.getElementById('qcVolPct');
  const volTrack = document.getElementById('qcVolTrack');
  const volIcon = document.getElementById('qcVolIcon');
  if (!briFill || !volFill) return;

  const b = Math.max(0, Math.min(100, parseInt(ctrlState.brightness, 10) || 0));
  briFill.style.height = `${b}%`;
  briPct.textContent = `${b}`;
  briTrack.setAttribute('aria-valuenow', String(b));
  briIcon.textContent = b <= 25 ? '🔅' : '☀️';

  const v = Math.max(0, Math.min(100, parseInt(ctrlState.volume, 10) || 0));
  const effVol = ctrlState.muted ? 0 : v;
  volFill.style.height = `${v}%`;
  volPct.textContent = ctrlState.muted ? 'Bisu' : `${v}`;
  volTrack.classList.toggle('muted', Boolean(ctrlState.muted));
  volTrack.setAttribute('aria-valuenow', String(v));
  volIcon.textContent = (ctrlState.muted || effVol === 0) ? '🔇' : (effVol < 45 ? '🔉' : '🔊');
}

window.kacaAPI.onControlUpdated((st) => {
  ctrlState = Object.assign(ctrlState, st);
  renderControlTab();
});

document.getElementById('ctrlWifiBtn').addEventListener('click', () => {
  ctrlState.wifiOn = !ctrlState.wifiOn;
  ctrlState.wifiSsid = ctrlState.wifiOn ? 'Menghubungkan…' : 'Mati';
  renderControlTab();
  window.kacaAPI.sendControlCmd('WIFI:TOGGLE');
  window.kacaAPI.triggerMascotAction({ type: 'ctrl_radio' });
});

document.getElementById('ctrlBtBtn').addEventListener('click', () => {
  ctrlState.btOn = !ctrlState.btOn;
  renderControlTab();
  window.kacaAPI.sendControlCmd('BT:TOGGLE');
  window.kacaAPI.triggerMascotAction({ type: 'ctrl_radio' });
});

document.getElementById('ctrlMuteBtn').addEventListener('click', () => {
  ctrlState.muted = !ctrlState.muted;
  renderControlTab();
  window.kacaAPI.sendControlCmd('MUTE:TOGGLE');
  window.kacaAPI.triggerMascotAction({ type: 'ctrl_vol' });
});

const volSlider = document.getElementById('ctrlVolSlider');
volSlider.addEventListener('pointerdown', () => { isDraggingVol = true; });
volSlider.addEventListener('pointerup', () => {
  isDraggingVol = false;
  window.kacaAPI.triggerMascotAction({ type: 'ctrl_vol' });
});
volSlider.addEventListener('input', (e) => {
  const v = parseInt(e.target.value, 10) || 0;
  ctrlState.volume = v;
  if (v > 0) ctrlState.muted = false;
  document.getElementById('ctrlVolPct').textContent = `${v}%`;
  document.getElementById('ctrlMuteBtn').textContent = v === 0 ? '🔇' : (v < 45 ? '🔉' : '🔊');
  renderQuickCapsuleValues();
  window.kacaAPI.sendControlCmd('VOL:' + v);
});

const briSlider = document.getElementById('ctrlBriSlider');
briSlider.addEventListener('pointerdown', () => { isDraggingBri = true; });
briSlider.addEventListener('pointerup', (e) => {
  isDraggingBri = false;
  const b = parseInt(e.target.value, 10) || 80;
  if (b >= 80) window.kacaAPI.triggerMascotAction({ type: 'ctrl_bright_high' });
  else if (b <= 25) window.kacaAPI.triggerMascotAction({ type: 'ctrl_bright_low' });
});
briSlider.addEventListener('input', (e) => {
  const b = parseInt(e.target.value, 10) || 80;
  ctrlState.brightness = b;
  document.getElementById('ctrlBriPct').textContent = `${b}%`;
  renderQuickCapsuleValues();
  window.kacaAPI.sendControlCmd('BRI:' + b);
});

// Sinkronisasi Quick Slider Capsule (Volume & Brightness di samping Kina)
function bindQuickSliderTrack(trackId, onValue, onEnd) {
  const track = document.getElementById(trackId);
  if (!track) return;
  let activePid = null;

  const pctFromClientY = (clientY) => {
    const r = track.getBoundingClientRect();
    if (!r.height) return 0;
    const ratio = 1 - (clientY - r.top) / r.height;
    return Math.round(Math.max(0, Math.min(1, ratio)) * 100);
  };

  track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    activePid = e.pointerId;
    track.classList.add('dragging');
    try { track.setPointerCapture(e.pointerId); } catch {}
    window.kacaAPI.setCapsuleDrag(true);
    onValue(pctFromClientY(e.clientY), true);
  });

  track.addEventListener('pointermove', (e) => {
    if (activePid !== e.pointerId) return;
    onValue(pctFromClientY(e.clientY), false);
  });

  const finishDrag = (e) => {
    if (activePid !== e.pointerId) return;
    activePid = null;
    track.classList.remove('dragging');
    try { track.releasePointerCapture(e.pointerId); } catch {}
    window.kacaAPI.setCapsuleDrag(false);
    if (onEnd) onEnd();
  };
  track.addEventListener('pointerup', finishDrag);
  track.addEventListener('pointercancel', finishDrag);

  track.addEventListener('wheel', (e) => {
    e.preventDefault();
    const cur = parseInt(track.getAttribute('aria-valuenow'), 10) || 0;
    const step = e.deltaY < 0 ? 4 : -4;
    const next = Math.max(0, Math.min(100, cur + step));
    onValue(next, false);
  }, { passive: false });
}

bindQuickSliderTrack('qcBriTrack', (b, isStart) => {
  if (isStart) isDraggingBri = true;
  ctrlState.brightness = b;
  renderControlTab();
  window.kacaAPI.sendControlCmd('BRI:' + b);
}, () => {
  isDraggingBri = false;
  const b = parseInt(ctrlState.brightness, 10) || 80;
  if (b >= 80) window.kacaAPI.triggerMascotAction({ type: 'ctrl_bright_high' });
  else if (b <= 25) window.kacaAPI.triggerMascotAction({ type: 'ctrl_bright_low' });
});

bindQuickSliderTrack('qcVolTrack', (v, isStart) => {
  if (isStart) isDraggingVol = true;
  ctrlState.volume = v;
  if (v > 0) ctrlState.muted = false;
  renderControlTab();
  window.kacaAPI.sendControlCmd('VOL:' + v);
}, () => {
  isDraggingVol = false;
  window.kacaAPI.triggerMascotAction({ type: 'ctrl_vol' });
});

const qcVolIconBtn = document.getElementById('qcVolIcon');
if (qcVolIconBtn) {
  qcVolIconBtn.addEventListener('click', () => {
    ctrlState.muted = !ctrlState.muted;
    renderControlTab();
    window.kacaAPI.sendControlCmd('MUTE:TOGGLE');
    window.kacaAPI.triggerMascotAction({ type: 'ctrl_vol' });
  });
}

// ============================================================
//  1. MODUL MUSIK (Terhubung ke Windows SMTC: YouTube Music, Spotify, Browser, dll.)
// ============================================================
let mediaState = {
  hasSession: false,
  playing: false,
  app: '',
  title: '',
  artist: '',
  position: 0,
  duration: 0,
  thumbnail: ''
};

function formatAppName(appId) {
  const a = (appId || '').toLowerCase();
  if (a.includes('youtube_music') || a.includes('youtubemusic') || a.includes('ytm')) return '🎧 YOUTUBE MUSIC';
  if (a.includes('spotify')) return '🎧 SPOTIFY';
  if (a.includes('chrome')) return '🌐 CHROME MEDIA';
  if (a.includes('msedge') || a.includes('edge')) return '🌐 EDGE MEDIA';
  if (a.includes('brave')) return '🌐 BRAVE MEDIA';
  if (a.includes('firefox')) return '🌐 FIREFOX MEDIA';
  if (a.includes('vlc')) return '🎬 VLC PLAYER';
  if (a.includes('applemusic') || a.includes('itunes')) return '🎵 APPLE MUSIC';
  if (a) return '🎵 ' + appId.split('.').pop().replace(/[-_]/g, ' ').toUpperCase().slice(0, 18);
  return '🎧 BACKGROUND MEDIA';
}

function fmtMediaTime(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '00.00';
  const t = Math.floor(sec);
  if (t >= 3600) {
    return `${Math.floor(t / 3600)}.${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}.${String(t % 60).padStart(2, '0')}`;
  }
  return `${String(Math.floor(t / 60)).padStart(2, '0')}.${String(t % 60).padStart(2, '0')}`;
}

let pendingSkip = null;
let selectedMediaPlatform = 'ytm';

const PLATFORM_LABELS = {
  ytm: 'YouTube Music',
  spotify: 'Spotify',
  youtube: 'YouTube'
};

function updatePlatformBtnLabel() {
  const lbl = document.getElementById('openMediaBtnLabel');
  if (lbl) lbl.textContent = PLATFORM_LABELS[selectedMediaPlatform] || 'YouTube Music';
}

function updateScrubBarDOM() {
  const skipActive = Boolean(
    pendingSkip &&
    Date.now() < pendingSkip.until &&
    mediaState.title === pendingSkip.fromTitle
  );
  const hasDur = mediaState.hasSession && mediaState.duration > 0;
  document.getElementById('ytScrubRow').style.opacity = hasDur ? '1' : '0.4';
  const pos = skipActive ? 0 : Math.min(mediaState.duration || 0, Math.max(0, mediaState.position || 0));
  document.getElementById('ytCurTime').textContent = fmtMediaTime(pos);
  document.getElementById('ytDurTime').textContent = fmtMediaTime(mediaState.duration);
  const frac = (hasDur && !skipActive) ? Math.min(1, Math.max(0, pos / mediaState.duration)) : 0;
  document.getElementById('ytScrubFill').style.width = (frac * 100).toFixed(1) + '%';
}

let repeatMode = 'off'; // 'off' | 'all' | 'one'
let repeatLastLoopAt = 0;

function renderRepeatButton() {
  const btn = document.getElementById('mediaRepeatBtn');
  if (!btn) return;
  btn.classList.remove('state-off', 'state-all', 'state-one');
  btn.classList.add('state-' + repeatMode);
  btn.setAttribute('data-repeat', repeatMode);
  const titles = {
    off: 'Ulangi: Mati (klik untuk ulangi daftar)',
    all: 'Ulangi Semua Aktif (klik untuk ulangi 1 lagu)',
    one: 'Ulangi 1 Lagu Aktif (klik untuk matikan)'
  };
  btn.title = titles[repeatMode] || titles.off;
}

const mediaRepeatBtn = document.getElementById('mediaRepeatBtn');
if (mediaRepeatBtn) {
  mediaRepeatBtn.addEventListener('click', () => {
    const order = ['off', 'all', 'one'];
    repeatMode = order[(order.indexOf(repeatMode) + 1) % order.length];
    renderRepeatButton();
    const smtcMode = repeatMode === 'one' ? 'TRACK' : (repeatMode === 'all' ? 'LIST' : 'NONE');
    window.kacaAPI.sendMediaCmd('REPEAT:' + smtcMode);
  });
}

// Interpolator 1 detik agar time bar YouTube di Chrome berjalan mulus real-time + fallback Repeat One
setInterval(() => {
  if (mediaState.hasSession && mediaState.playing && mediaState.duration > 0) {
    mediaState.position = Math.min(mediaState.duration, (Number(mediaState.position) || 0) + 1);
    updateScrubBarDOM();
    if (repeatMode === 'one' && mediaState.duration > 4 && mediaState.position >= mediaState.duration - 0.9) {
      const appLower = (mediaState.app || '').toLowerCase();
      const isBrowser = appLower.includes('chrome') || appLower.includes('edge') || appLower.includes('firefox') || appLower.includes('brave') || appLower.includes('opera');
      if (isBrowser && Date.now() - repeatLastLoopAt > 2500) {
        repeatLastLoopAt = Date.now();
        mediaState.position = 0;
        updateScrubBarDOM();
        window.kacaAPI.sendMediaCmd('SEEK:0');
      }
    }
  }
}, 1000);

function renderMusicUI() {
  const ambNames = ['Hujan', 'Ombak', 'Api unggun', 'White noise', 'Pink noise', 'Brown noise'];
  const cTitle = document.getElementById('ytCompactTitle');
  const cSub = document.getElementById('ytCompactSub');
  const cArt = document.getElementById('ytCompactArt');
  const badge = document.getElementById('mediaSourceBadge');

  const skipActive = Boolean(
    pendingSkip &&
    Date.now() < pendingSkip.until &&
    mediaState.title === pendingSkip.fromTitle
  );
  if (!skipActive && pendingSkip) {
    pendingSkip = null;
  }

  if (mediaState.hasSession && (mediaState.title || mediaState.artist)) {
    badge.textContent = formatAppName(mediaState.app);
    cTitle.textContent = mediaState.title || 'Media sedang aktif';
    cSub.textContent = skipActive ? pendingSkip.label : (mediaState.artist || formatAppName(mediaState.app));
  } else if (ambientState.current !== null) {
    badge.textContent = '🌿 SUARA FOKUS';
    cTitle.textContent = ambNames[ambientState.current];
    cSub.textContent = 'Suara ambient sedang diputar';
  } else {
    badge.textContent = '🎧 BACKGROUND MEDIA';
    cTitle.textContent = 'Belum ada musik';
    cSub.textContent = 'Putar lagu di YouTube Music, Spotify, atau Browser';
  }

  cArt.classList.toggle('skipping', skipActive);
  cArt.innerHTML = mediaState.thumbnail
    ? `<img src="${esc(mediaState.thumbnail)}" alt="" />`
    : '🎵';

  updateScrubBarDOM();
  document.getElementById('ytPlayPauseBtn').textContent = mediaState.playing ? '⏸' : '▶';
}

window.kacaAPI.onMediaUpdated((st) => {
  mediaState = Object.assign(mediaState, st);
  renderMusicUI();
  syncMascotState();
});

document.getElementById('ytPlayPauseBtn').addEventListener('click', () => {
  if (mediaState.hasSession) {
    mediaState.playing = !mediaState.playing;
    renderMusicUI();
    syncMascotState();
    window.kacaAPI.sendMediaCmd('TOGGLE');
  } else {
    window.kacaAPI.launchMediaPlatform(selectedMediaPlatform);
  }
});
document.getElementById('mediaPrevBtn').addEventListener('click', () => {
  pendingSkip = { fromTitle: mediaState.title, label: 'Memuat lagu sebelumnya…', until: Date.now() + 5000 };
  mediaState.position = 0;
  updateScrubBarDOM();
  renderMusicUI();
  setTimeout(renderMusicUI, 5100);
  window.kacaAPI.sendMediaCmd('PREV');
});
document.getElementById('mediaNextBtn').addEventListener('click', () => {
  pendingSkip = { fromTitle: mediaState.title, label: 'Memuat lagu berikutnya…', until: Date.now() + 5000 };
  mediaState.position = 0;
  updateScrubBarDOM();
  renderMusicUI();
  setTimeout(renderMusicUI, 5100);
  window.kacaAPI.sendMediaCmd('NEXT');
});
document.getElementById('ytBack10Btn').addEventListener('click', () => {
  if (!mediaState.hasSession) return;
  const target = Math.max(0, (mediaState.position || 0) - 10);
  mediaState.position = target;
  updateScrubBarDOM();
  window.kacaAPI.sendMediaCmd('SEEK:' + target.toFixed(1));
});
document.getElementById('ytFwd10Btn').addEventListener('click', () => {
  if (!mediaState.hasSession) return;
  const target = Math.min(mediaState.duration || 0, (mediaState.position || 0) + 10);
  mediaState.position = target;
  updateScrubBarDOM();
  window.kacaAPI.sendMediaCmd('SEEK:' + target.toFixed(1));
});
document.getElementById('ytScrubTrack').addEventListener('click', (e) => {
  if (!mediaState.hasSession || mediaState.duration <= 0) return;
  const r = e.currentTarget.getBoundingClientRect();
  const frac = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const target = frac * mediaState.duration;
  mediaState.position = target;
  updateScrubBarDOM();
  window.kacaAPI.sendMediaCmd('SEEK:' + target.toFixed(1));
});
const mediaLauncherWrap = document.getElementById('mediaLauncherWrap');
const openYtmBtn = document.getElementById('openYtmBtn');
const mediaCarpetMenu = document.getElementById('mediaCarpetMenu');
let carpetPinned = false;
let carpetHoverTimer = null;

function openCarpetMenu() {
  if (carpetHoverTimer) {
    clearTimeout(carpetHoverTimer);
    carpetHoverTimer = null;
  }
  mediaLauncherWrap.classList.add('open');
}

function closeCarpetMenu(forceUnpin = false) {
  if (carpetHoverTimer) {
    clearTimeout(carpetHoverTimer);
    carpetHoverTimer = null;
  }
  if (forceUnpin) {
    carpetPinned = false;
    openYtmBtn.classList.remove('pinned');
  }
  if (!carpetPinned) {
    mediaLauncherWrap.classList.remove('open');
  }
}

function scheduleCloseCarpetMenu() {
  if (carpetPinned) return;
  if (carpetHoverTimer) clearTimeout(carpetHoverTimer);
  carpetHoverTimer = setTimeout(() => {
    carpetHoverTimer = null;
    if (!carpetPinned) {
      mediaLauncherWrap.classList.remove('open');
    }
  }, 240);
}

openYtmBtn.addEventListener('mouseenter', openCarpetMenu);
openYtmBtn.addEventListener('mouseleave', scheduleCloseCarpetMenu);
mediaCarpetMenu.addEventListener('mouseenter', openCarpetMenu);
mediaCarpetMenu.addEventListener('mouseleave', scheduleCloseCarpetMenu);

// Klik tombol paling atas: pin/kunci menu pilihan agar tetap terbuka sampai klik di luar 3 pilihan
openYtmBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  carpetPinned = !carpetPinned;
  openYtmBtn.classList.toggle('pinned', carpetPinned);
  if (carpetPinned) {
    openCarpetMenu();
  } else {
    mediaLauncherWrap.classList.remove('open');
  }
});

// Klik di mana saja selain 3 pilihan menu -> tutup menu yang terkunci
document.addEventListener('pointerdown', (e) => {
  if (!mediaLauncherWrap.classList.contains('open')) return;
  if (mediaCarpetMenu.contains(e.target) || openYtmBtn.contains(e.target)) return;
  closeCarpetMenu(true);
});

document.querySelectorAll('[data-launch-platform]').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const plat = btn.getAttribute('data-launch-platform') || 'ytm';
    selectedMediaPlatform = plat;
    updatePlatformBtnLabel();
    closeCarpetMenu(true);
    window.kacaAPI.launchMediaPlatform(plat);
  });
});

// ============================================================
//  2. MODUL FOKUS: POMODORO & AMBIENT DSP (1:1 FocusTab.swift)
// ============================================================
const pomoState = {
  mode: 'focus', // 'focus' | 'short' | 'long'
  remaining: 25 * 60,
  isRunning: false,
  sessionsToday: 0,
  endDate: null,
  timer: null
};

const ambientState = {
  current: null, // 0..5 or null
  volume: 0.5,
  sleepMinutes: 0,
  sleepTimer: null
};

function pomoDuration(mode) {
  if (mode === 'focus') return (Number(prefs['pomo.focus']) || 25) * 60;
  if (mode === 'short') return (Number(prefs['pomo.short']) || 5) * 60;
  return (Number(prefs['pomo.long']) || 15) * 60;
}

function pomoTimeString() {
  const m = Math.floor(pomoState.remaining / 60);
  const s = pomoState.remaining % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function renderPomoUI() {
  const total = Math.max(1, pomoDuration(pomoState.mode));
  const remFrac = Math.min(1, Math.max(0.001, pomoState.remaining / total));
  const tint = pomoState.mode === 'focus' ? '#FF453A' : (pomoState.mode === 'short' ? '#0A84FF' : 'var(--accent-soft)');

  document.getElementById('pomoCaption').textContent =
    pomoState.mode === 'focus' ? 'fokus time' : (pomoState.mode === 'short' ? 'break time' : 'long break');
  document.getElementById('pomoTimeText').textContent = pomoTimeString();

  const fg = document.getElementById('pomoRingFg');
  const bg = document.getElementById('pomoRingBg');
  fg.setAttribute('stroke', tint);
  bg.setAttribute('stroke', pomoState.mode === 'focus' ? 'rgba(255,69,58,0.22)' : 'rgba(10,132,255,0.22)');
  fg.setAttribute('stroke-dashoffset', String(1 - remFrac));

  const playBtn = document.getElementById('pomoToggleBtn');
  playBtn.textContent = pomoState.isRunning ? '⏸' : '▶';
  playBtn.style.background = tint;

  document.getElementById('pomoBreakModeBtn').classList.toggle('active', pomoState.mode !== 'focus');
  document.getElementById('pomoFocusModeBtn').classList.toggle('active', pomoState.mode === 'focus');

  const dotsWrap = document.getElementById('pomoDotsWrap');
  dotsWrap.innerHTML = '';
  const count = Math.max(4, pomoState.sessionsToday);
  for (let i = 0; i < count; i++) {
    const dot = document.createElement('span');
    dot.style.width = '6px';
    dot.style.height = '6px';
    dot.style.borderRadius = '50%';
    dot.style.background = i < pomoState.sessionsToday ? '#FF453A' : 'rgba(255,255,255,0.15)';
    dotsWrap.appendChild(dot);
  }
  syncMascotState();
}

function pomoStart() {
  if (pomoState.isRunning) return;
  if (pomoState.remaining <= 0) pomoState.remaining = pomoDuration(pomoState.mode);
  pomoState.endDate = Date.now() + pomoState.remaining * 1000;
  pomoState.isRunning = true;
  pomoState.timer = setInterval(() => {
    const r = Math.max(0, Math.ceil((pomoState.endDate - Date.now()) / 1000));
    if (r !== pomoState.remaining) {
      pomoState.remaining = r;
      renderPomoUI();
    }
    if (r === 0 && pomoState.isRunning) {
      pomoFinish(true);
    }
  }, 250);
  renderPomoUI();
}

function pomoPause() {
  if (!pomoState.isRunning) return;
  pomoState.isRunning = false;
  if (pomoState.timer) clearInterval(pomoState.timer);
  pomoState.timer = null;
  pomoState.endDate = null;
  renderPomoUI();
}

function pomoToggle() {
  pomoState.isRunning ? pomoPause() : pomoStart();
}

function pomoReset() {
  pomoPause();
  pomoState.remaining = pomoDuration(pomoState.mode);
  renderPomoUI();
}

function pomoSetMode(m) {
  pomoPause();
  pomoState.mode = m;
  pomoState.remaining = pomoDuration(m);
  renderPomoUI();
}

function pomoAdjust(mins) {
  if (pomoState.isRunning && pomoState.endDate) {
    const nextEnd = pomoState.endDate + mins * 60000;
    if (nextEnd - Date.now() < 10000) return;
    pomoState.endDate = nextEnd;
    pomoState.remaining = Math.max(0, Math.ceil((pomoState.endDate - Date.now()) / 1000));
    renderPomoUI();
    return;
  }
  const key = pomoState.mode === 'focus' ? 'pomo.focus' : (pomoState.mode === 'short' ? 'pomo.short' : 'pomo.long');
  const cur = Number(prefs[key]) || 25;
  const next = Math.min(180, Math.max(1, cur + mins));
  prefs[key] = next;
  window.kacaAPI.setPref(key, next);
  pomoState.remaining = next * 60;
  renderPomoUI();
}

function pomoFinish(natural) {
  const finished = pomoState.mode;
  pomoPause();
  if (finished === 'focus' && natural) {
    pomoState.sessionsToday += 1;
    const todayKey = AppCal.dayKey();
    window.kacaAPI.setPref('pomo.day', todayKey);
    window.kacaAPI.setPref('pomo.count', pomoState.sessionsToday);
  }
  const next = finished === 'focus'
    ? ((pomoState.sessionsToday > 0 && pomoState.sessionsToday % 4 === 0) ? 'long' : 'short')
    : 'focus';
  pomoState.mode = next;
  pomoState.remaining = pomoDuration(next);
  renderPomoUI();

  if (natural) {
    audioEngine.playGlassSound();
    window.kacaAPI.triggerCelebrate({
      text: finished === 'focus' ? 'Istirahat dulu!' : 'Ayo fokus!',
      seconds: 5,
      tint: finished === 'focus' ? '#0A84FF' : '#FF453A'
    });
    if (finished === 'focus') {
      window.kacaAPI.notify('Sesi fokus selesai 🎉', `Waktunya istirahat ${Math.round(pomoDuration(next) / 60)} menit.`);
    } else {
      window.kacaAPI.notify('Istirahat selesai', `Yuk lanjut fokus ${prefs['pomo.focus']} menit lagi 💪`);
    }
    if (prefs['pomo.auto']) pomoStart();
  }
}

document.getElementById('pomoToggleBtn').addEventListener('click', pomoToggle);
document.getElementById('pomoResetBtn').addEventListener('click', pomoReset);
document.getElementById('pomoMinusBtn').addEventListener('click', () => pomoAdjust(-1));
document.getElementById('pomoPlusBtn').addEventListener('click', () => pomoAdjust(1));
document.getElementById('pomoBreakModeBtn').addEventListener('click', () => {
  pomoSetMode(pomoState.mode === 'short' ? 'long' : 'short');
});
document.getElementById('pomoFocusModeBtn').addEventListener('click', () => pomoSetMode('focus'));

// Ambient sound buttons
function renderAmbientUI() {
  document.querySelectorAll('#ambientGrid .sound-btn').forEach((btn) => {
    const k = parseInt(btn.getAttribute('data-amb'), 10);
    btn.classList.toggle('active', ambientState.current === k);
  });
  renderMusicUI();
  syncMascotState();
}

document.querySelectorAll('#ambientGrid .sound-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const k = parseInt(btn.getAttribute('data-amb'), 10);
    if (ambientState.current === k) {
      ambientState.current = null;
      audioEngine.stop();
    } else {
      ambientState.current = k;
      audioEngine.play(k, ambientState.volume * ambientState.volume);
    }
    renderAmbientUI();
  });
});

document.getElementById('ambientVolSlider').addEventListener('input', (e) => {
  const v = parseFloat(e.target.value) || 0.5;
  ambientState.volume = v;
  window.kacaAPI.setPref('amb.volume', v);
  if (ambientState.current !== null) {
    audioEngine.setVolume(v * v);
  }
});

document.getElementById('ambientSleepSelect').addEventListener('change', (e) => {
  const mins = parseInt(e.target.value, 10) || 0;
  if (ambientState.sleepTimer) clearTimeout(ambientState.sleepTimer);
  ambientState.sleepMinutes = mins;
  if (mins > 0) {
    ambientState.sleepTimer = setTimeout(() => {
      ambientState.current = null;
      audioEngine.stop();
      e.target.value = '0';
      renderAmbientUI();
    }, mins * 60000);
  }
});

// ============================================================
//  3. MODUL TUGAS (Proyek, Tanggal, Prioritas, NLP QuickParse)
// ============================================================
let todoItems = [];
let todoProjects = [];
let taskScope = 'today'; // 'today' | 'all' | 'upcoming' | 'inbox' | 'proj:<id>'
let showCompletedTasks = false;
let showOverdueTasks = true;
let lastDeletedTask = null;
let lastDeletedTaskIdx = 0;
let undoTimer = null;

// Quick add picker state
let quickPickedDue = null;
let quickPickedHasTime = false;
let quickDueTouched = false;
let quickPickedPriority = null;
let quickPickedProject = null;
let quickProjectTouched = false;
let openQuickPicker = null; // 'date' | 'priority' | 'project' | null

function saveTodos() {
  window.kacaAPI.saveStorage('todos.json', todoItems);
}
function saveProjects() {
  window.kacaAPI.saveStorage('projects.json', todoProjects);
}

function getProject(id) {
  return todoProjects.find(p => p.id === id) || null;
}

function itemInScope(item, scope) {
  if (scope === 'all') return true;
  if (scope === 'inbox') return !item.projectID;
  if (scope === 'upcoming') return Boolean(item.due);
  if (scope === 'today') {
    if (!item.due) return false;
    return new Date(item.due) < AppCal.addDays(new Date(), 1);
  }
  if (scope.startsWith('proj:')) {
    return item.projectID === scope.slice(5);
  }
  return true;
}

function sortTasks(a, b) {
  if ((a.priority || 0) !== (b.priority || 0)) return (b.priority || 0) - (a.priority || 0);
  if (a.due && b.due && a.due !== b.due) return new Date(a.due) - new Date(b.due);
  if (a.due && !b.due) return -1;
  if (!a.due && b.due) return 1;
  return new Date(b.created || 0) - new Date(a.created || 0);
}

function countScope(scope) {
  return todoItems.filter(it => !it.done && itemInScope(it, scope)).length;
}

function getQuickAddEffective() {
  const txt = document.getElementById('taskQuickInput').value;
  const parsed = QuickParse.parse(txt, todoProjects);
  const due = quickDueTouched ? quickPickedDue : (parsed.due || (taskScope === 'today' ? AppCal.startOfDay().toISOString() : null));
  const hasTime = quickDueTouched ? quickPickedHasTime : (parsed.due ? parsed.hasTime : false);
  const priority = quickPickedPriority !== null ? quickPickedPriority : (parsed.priority || 0);
  const defaultProj = taskScope.startsWith('proj:') ? taskScope.slice(5) : null;
  const projectID = quickProjectTouched ? quickPickedProject : (parsed.projectID || defaultProj);
  return { parsed, due, hasTime, priority, projectID };
}

function renderQuickAddTokens() {
  const { due, hasTime, priority, projectID } = getQuickAddEffective();
  const txt = document.getElementById('taskQuickInput').value;
  document.getElementById('taskQuickSubmitBtn').style.display = txt.trim() ? 'inline-flex' : 'none';

  document.getElementById('tokDateLabel').textContent = due ? AppCal.dueLabel(due, hasTime) : 'Tanggal';
  const prioNames = ['Prioritas', 'Rendah', 'Sedang', 'Tinggi'];
  document.getElementById('tokPrioLabel').textContent = prioNames[priority] || 'Prioritas';
  const proj = getProject(projectID);
  document.getElementById('tokProjLabel').textContent = proj ? proj.name : 'Inbox';
}

function renderQuickPicker() {
  const box = document.getElementById('quickPickerBox');
  if (!openQuickPicker) {
    box.style.display = 'none';
    return;
  }
  box.style.display = 'block';
  const eff = getQuickAddEffective();

  if (openQuickPicker === 'date') {
    box.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
        <button class="pill-btn soft" data-qdue="today">☀ Hari ini</button>
        <button class="pill-btn soft" data-qdue="tomorrow">🌅 Besok</button>
        <button class="pill-btn soft" data-qdue="weekend">☕ Akhir pekan</button>
        <button class="pill-btn soft" data-qdue="nextweek">📅 Minggu depan</button>
        <input type="date" id="qCustomDate" style="background:var(--row-hover);color:#fff;border:none;border-radius:8px;padding:4px 6px;font-size:11px;" />
        <button class="pill-btn soft" data-qdue="none">✕ Tanpa</button>
      </div>
      <div style="display:flex;align-items:center;gap:8px;margin-top:8px;">
        <label style="font-size:11.5px;display:flex;align-items:center;gap:4px;">
          <input type="checkbox" id="qHasTimeToggle" ${eff.hasTime ? 'checked' : ''} /> Atur jam
        </label>
        <input type="time" id="qTimeInput" value="${eff.due && eff.hasTime ? AppCal.timeColon(new Date(eff.due)) : '09:00'}"
               style="background:var(--row-hover);color:#fff;border:none;border-radius:6px;padding:3px 6px;font-size:11.5px;" />
      </div>
    `;
    box.querySelectorAll('[data-qdue]').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-qdue');
        quickDueTouched = true;
        if (k === 'today') quickPickedDue = AppCal.startOfDay().toISOString();
        else if (k === 'tomorrow') quickPickedDue = AppCal.addDays(new Date(), 1).toISOString();
        else if (k === 'weekend') quickPickedDue = AppCal.nextWeekday(6).toISOString();
        else if (k === 'nextweek') quickPickedDue = AppCal.nextWeekday(1).toISOString();
        else { quickPickedDue = null; quickPickedHasTime = false; }
        openQuickPicker = null;
        renderQuickPicker();
        renderQuickAddTokens();
      });
    });
    box.querySelector('#qCustomDate')?.addEventListener('change', (e) => {
      if (e.target.value) {
        quickDueTouched = true;
        quickPickedDue = new Date(e.target.value + 'T09:00:00').toISOString();
        openQuickPicker = null;
        renderQuickPicker();
        renderQuickAddTokens();
      }
    });
    box.querySelector('#qHasTimeToggle')?.addEventListener('change', (e) => {
      quickDueTouched = true;
      quickPickedHasTime = e.target.checked;
      const tVal = box.querySelector('#qTimeInput').value || '09:00';
      const base = eff.due ? new Date(eff.due) : new Date();
      const [hh, mm] = tVal.split(':').map(Number);
      base.setHours(hh || 9, mm || 0, 0, 0);
      quickPickedDue = base.toISOString();
      renderQuickAddTokens();
    });
    box.querySelector('#qTimeInput')?.addEventListener('change', (e) => {
      quickDueTouched = true;
      quickPickedHasTime = true;
      const base = eff.due ? new Date(eff.due) : new Date();
      const [hh, mm] = (e.target.value || '09:00').split(':').map(Number);
      base.setHours(hh || 9, mm || 0, 0, 0);
      quickPickedDue = base.toISOString();
      renderQuickAddTokens();
    });
  } else if (openQuickPicker === 'priority') {
    const opts = [
      { v: 0, l: 'Tanpa', c: '#94A3B8' },
      { v: 1, l: 'Rendah', c: '#0A84FF' },
      { v: 2, l: 'Sedang', c: '#FBBF24' },
      { v: 3, l: 'Tinggi', c: '#F87171' }
    ];
    box.innerHTML = `<div style="display:flex;gap:6px;">` +
      opts.map(o => `<button class="pill-btn soft" data-qprio="${o.v}" style="flex:1;color:${o.c};">⚑ ${o.l}</button>`).join('') +
      `</div>`;
    box.querySelectorAll('[data-qprio]').forEach(btn => {
      btn.addEventListener('click', () => {
        quickPickedPriority = parseInt(btn.getAttribute('data-qprio'), 10);
        openQuickPicker = null;
        renderQuickPicker();
        renderQuickAddTokens();
      });
    });
  } else if (openQuickPicker === 'project') {
    box.innerHTML = `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">` +
      `<button class="pill-btn soft" data-qproj="">📥 Inbox</button>` +
      todoProjects.map(p => `<button class="pill-btn soft" data-qproj="${esc(p.id)}">${esc(p.icon || '📁')} ${esc(p.name)}</button>`).join('') +
      `</div>`;
    box.querySelectorAll('[data-qproj]').forEach(btn => {
      btn.addEventListener('click', () => {
        quickProjectTouched = true;
        quickPickedProject = btn.getAttribute('data-qproj') || null;
        openQuickPicker = null;
        renderQuickPicker();
        renderQuickAddTokens();
      });
    });
  }
}

document.getElementById('tokDateBtn').addEventListener('click', () => {
  openQuickPicker = openQuickPicker === 'date' ? null : 'date';
  renderQuickPicker();
});
document.getElementById('tokPrioBtn').addEventListener('click', () => {
  openQuickPicker = openQuickPicker === 'priority' ? null : 'priority';
  renderQuickPicker();
});
document.getElementById('tokProjBtn').addEventListener('click', () => {
  openQuickPicker = openQuickPicker === 'project' ? null : 'project';
  renderQuickPicker();
});

function submitQuickTask() {
  const { parsed, due, hasTime, priority, projectID } = getQuickAddEffective();
  const title = parsed.title.trim();
  if (!title) return;
  todoItems.unshift({
    id: 'task-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    title,
    done: false,
    priority,
    projectID,
    due,
    hasTime,
    notes: '',
    created: new Date().toISOString(),
    completedAt: null
  });
  saveTodos();
  document.getElementById('taskQuickInput').value = '';
  quickPickedDue = null;
  quickPickedHasTime = false;
  quickDueTouched = false;
  quickPickedPriority = null;
  quickPickedProject = null;
  quickProjectTouched = false;
  openQuickPicker = null;
  renderQuickPicker();
  renderTasksTab();
  renderCalendarTab();
}

document.getElementById('taskQuickInput').addEventListener('input', () => {
  renderQuickAddTokens();
  window.kacaAPI.triggerMascotAction({ type: 'task_typing' });
});
document.getElementById('taskQuickInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') submitQuickTask();
});
document.getElementById('taskQuickSubmitBtn').addEventListener('click', submitQuickTask);

function createTaskRowEl(item) {
  const row = document.createElement('div');
  const prioColors = ['#94A3B8', '#0A84FF', '#FBBF24', '#F87171'];
  const prioLabels = ['', 'Rendah', 'Sedang', 'Tinggi'];
  const proj = getProject(item.projectID);

  row.className = 'task-row' + (item.done ? ' done' : '') + (item.priority === 3 && !item.done ? ' high-prio' : '');

  const check = document.createElement('button');
  check.className = 'prio-check' + (item.done ? ' done' : '');
  if (!item.done && item.priority > 0) {
    check.style.borderColor = prioColors[item.priority];
  }
  check.textContent = '✓';
  check.addEventListener('click', (e) => {
    e.stopPropagation();
    const wasDone = item.done;
    if (!wasDone) audioEngine.playPopSound();
    item.done = !item.done;
    item.completedAt = item.done ? new Date().toISOString() : null;
    saveTodos();
    renderTasksTab();
    renderCalendarTab();
    if (!wasDone && item.done) {
      const leftToday = countScope('today');
      window.kacaAPI.triggerMascotAction({ type: leftToday === 0 ? 'task_all_done' : 'task_done' });
    }
  });

  const mid = document.createElement('div');
  mid.style.flex = '1';
  mid.style.minWidth = '0';
  let metaHtml = '';
  const metaParts = [];
  if (item.priority > 0 && !item.done) {
    metaParts.push(`<span style="color:${prioColors[item.priority]};">⚑ ${prioLabels[item.priority]}</span>`);
  }
  if (proj && !taskScope.startsWith('proj:')) {
    metaParts.push(`<span><span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${PROJECT_COLORS[proj.colorIndex % PROJECT_COLORS.length]};margin-right:3px;"></span>${esc(proj.name)}</span>`);
  }
  if (item.notes && item.notes.trim()) {
    metaParts.push(`<span>☰</span>`);
  }
  if (metaParts.length) {
    metaHtml = `<div style="display:flex;gap:8px;font-size:10.5px;color:var(--sub-text);margin-top:2px;">${metaParts.join('')}</div>`;
  }
  mid.innerHTML = `<div style="font-size:13.5px;font-weight:500;color:${item.done ? 'rgba(255,255,255,0.85)' : '#fff'};">${esc(item.title)}</div>${metaHtml}`;

  row.appendChild(check);
  row.appendChild(mid);

  if (item.due) {
    const dueSpan = document.createElement('span');
    dueSpan.style.fontSize = '11.5px';
    dueSpan.style.fontWeight = '600';
    dueSpan.style.color = (!item.done && AppCal.isOverdue(item)) ? 'var(--red)' : 'rgba(255,255,255,0.85)';
    dueSpan.textContent = (item.hasTime && AppCal.isToday(new Date(item.due)))
      ? AppCal.headerTime(new Date(item.due))
      : AppCal.dueLabel(item.due, item.hasTime).replace(':', '.');
    row.appendChild(dueSpan);
  }

  row.addEventListener('click', () => openTaskDetail(item.id));
  return row;
}

function renderTasksTab() {
  // 1. Scope bar
  const bar = document.getElementById('taskScopeBar');
  bar.innerHTML = '';
  const smarts = [
    { id: 'today', icon: '☀', title: 'Hari ini' },
    { id: 'all', icon: '🗂', title: 'Semua' },
    { id: 'upcoming', icon: '📅', title: 'Terjadwal' },
    { id: 'inbox', icon: '📥', title: 'Inbox' }
  ];
  for (const s of smarts) {
    const cnt = countScope(s.id);
    const btn = document.createElement('button');
    btn.className = 'scope-chip' + (taskScope === s.id ? ' active' : '');
    btn.innerHTML = `<span>${s.icon}</span><span>${s.title}</span>${cnt > 0 ? `<span class="scope-count">${cnt}</span>` : ''}`;
    btn.addEventListener('click', () => { taskScope = s.id; renderTasksTab(); });
    bar.appendChild(btn);
  }
  for (const p of todoProjects) {
    const pid = 'proj:' + p.id;
    const cnt = countScope(pid);
    const btn = document.createElement('button');
    btn.className = 'scope-chip' + (taskScope === pid ? ' active' : '');
    btn.innerHTML = `<span>${esc(p.icon || '📁')}</span><span>${esc(p.name)}</span>${cnt > 0 ? `<span class="scope-count">${cnt}</span>` : ''}`;
    btn.addEventListener('click', () => { taskScope = pid; renderTasksTab(); });
    btn.addEventListener('contextmenu', (e) => { e.preventDefault(); openProjectEditor(p); });
    bar.appendChild(btn);
  }
  const addProjBtn = document.createElement('button');
  addProjBtn.className = 'scope-chip';
  addProjBtn.style.border = '1px dashed rgba(255,255,255,0.3)';
  addProjBtn.style.background = 'transparent';
  addProjBtn.textContent = '+ Proyek';
  addProjBtn.addEventListener('click', () => openProjectEditor(null));
  bar.appendChild(addProjBtn);

  // 2. Scope header
  const hdr = document.getElementById('taskScopeHeader');
  const allInScope = todoItems.filter(it => itemInScope(it, taskScope));
  const doneInScope = allInScope.filter(it => it.done).length;
  if (taskScope.startsWith('proj:')) {
    const p = getProject(taskScope.slice(5));
    if (p) {
      hdr.innerHTML = `
        <span style="font-size:16px;">${esc(p.icon || '📁')}</span>
        <span style="font-size:18px;font-weight:700;">${esc(p.name)}</span>
        <button id="editCurProjBtn" style="background:transparent;border:none;color:var(--sub-text);cursor:pointer;">⚙</button>
        <div class="spacer"></div>
        <span style="font-size:11.5px;color:var(--sub-text);">${doneInScope} dari ${allInScope.length} tugas</span>
      `;
      hdr.querySelector('#editCurProjBtn')?.addEventListener('click', () => openProjectEditor(p));
    }
  } else {
    const titles = { today: 'Hari ini', all: 'Semua tugas', upcoming: 'Terjadwal', inbox: 'Inbox' };
    const doneToday = todoItems.filter(it => it.done && it.completedAt && AppCal.isToday(new Date(it.completedAt))).length;
    const leftToday = countScope('today');
    const progText = taskScope === 'today'
      ? `${doneToday} dari ${doneToday + leftToday} tugas`
      : `${doneInScope} dari ${allInScope.length} tugas`;
    hdr.innerHTML = `
      <span style="font-size:13px;color:var(--sub-text);">${new Date().getDate()}</span>
      <span style="font-size:18px;font-weight:700;">${titles[taskScope] || 'Tugas'}</span>
      <div class="spacer"></div>
      <span style="font-size:11.5px;color:var(--sub-text);">${progText}</span>
    `;
  }

  renderQuickAddTokens();

  // 3. Task list
  const listEl = document.getElementById('taskListContainer');
  listEl.innerHTML = '';
  const pending = todoItems.filter(it => !it.done && itemInScope(it, taskScope)).sort(sortTasks);

  if (taskScope === 'today') {
    const overdue = pending.filter(it => AppCal.dueBucket(it.due) === 'overdue');
    const todayList = pending.filter(it => AppCal.dueBucket(it.due) !== 'overdue');
    const doneTodayList = todoItems.filter(it => it.done && it.completedAt && AppCal.isToday(new Date(it.completedAt)));

    if (overdue.length > 0) {
      const ovHdr = document.createElement('button');
      ovHdr.className = 'task-row';
      ovHdr.style.border = 'none';
      ovHdr.style.width = '100%';
      ovHdr.innerHTML = `
        <span style="background:var(--accent);color:var(--on-accent);border-radius:99px;padding:2px 7px;font-size:11px;font-weight:700;">${overdue.length}</span>
        <span style="font-weight:600;">Belum selesai sebelumnya</span>
        <div class="spacer"></div>
        <span style="color:var(--sub-text);">${showOverdueTasks ? '▴' : '▾'}</span>
      `;
      ovHdr.addEventListener('click', () => { showOverdueTasks = !showOverdueTasks; renderTasksTab(); });
      listEl.appendChild(ovHdr);
      if (showOverdueTasks) {
        overdue.forEach(it => listEl.appendChild(createTaskRowEl(it)));
      }
    }
    todayList.forEach(it => listEl.appendChild(createTaskRowEl(it)));
    doneTodayList.forEach(it => listEl.appendChild(createTaskRowEl(it)));

    if (!overdue.length && !todayList.length && !doneTodayList.length) {
      listEl.innerHTML = `<div style="text-align:center;padding:28px 10px;color:var(--sub-text);">
        <div style="font-size:28px;margin-bottom:6px;">☀</div>
        <div style="font-size:14px;font-weight:600;color:#fff;">Hari ini bebas tugas</div>
        <div style="font-size:11.5px;margin-top:4px;">Ketik di kolom atas untuk menambah.<br/>Contoh: “kirim laporan jumat jam 9 !tinggi”</div>
      </div>`;
    }
  } else {
    const buckets = [
      { id: 'overdue', title: 'TERLAMBAT', color: '#F87171' },
      { id: 'today', title: 'HARI INI', color: 'var(--accent)' },
      { id: 'tomorrow', title: 'BESOK', color: '#FF9F0A' },
      { id: 'week', title: '7 HARI KE DEPAN', color: '#0A84FF' },
      { id: 'later', title: 'NANTI', color: '#A78BFA' },
      { id: 'noDate', title: 'TANPA TANGGAL', color: '#94A3B8' }
    ];
    for (const b of buckets) {
      const items = pending.filter(it => AppCal.dueBucket(it.due) === b.id);
      if (!items.length) continue;
      const bh = document.createElement('div');
      bh.className = 'bucket-header';
      bh.innerHTML = `<span style="color:${b.color};">●</span><span>${b.title}</span><span>${items.length}</span><div class="bucket-line"></div>`;
      listEl.appendChild(bh);
      items.forEach(it => listEl.appendChild(createTaskRowEl(it)));
    }
    const doneList = todoItems.filter(it => it.done && itemInScope(it, taskScope));
    if (doneList.length > 0) {
      const dh = document.createElement('div');
      dh.className = 'bucket-header';
      dh.style.cursor = 'pointer';
      dh.innerHTML = `<span>${showCompletedTasks ? '▾' : '▸'}</span><span style="color:var(--mint);">✓ SELESAI</span><span>${doneList.length}</span><div class="bucket-line"></div>`;
      if (showCompletedTasks) {
        const clr = document.createElement('button');
        clr.className = 'pill-btn soft';
        clr.style.padding = '2px 8px';
        clr.style.fontSize = '10.5px';
        clr.textContent = 'Bersihkan';
        clr.addEventListener('click', (e) => {
          e.stopPropagation();
          todoItems = todoItems.filter(it => !(it.done && itemInScope(it, taskScope)));
          saveTodos();
          renderTasksTab();
        });
        dh.appendChild(clr);
      }
      dh.addEventListener('click', () => { showCompletedTasks = !showCompletedTasks; renderTasksTab(); });
      listEl.appendChild(dh);
      if (showCompletedTasks) {
        doneList.forEach(it => listEl.appendChild(createTaskRowEl(it)));
      }
    }
    if (!pending.length && !doneList.length) {
      listEl.innerHTML = `<div style="text-align:center;padding:28px 10px;color:var(--sub-text);">Semua beres!</div>`;
    }
  }
}

function deleteTaskWithUndo(taskId) {
  const idx = todoItems.findIndex(t => t.id === taskId);
  if (idx === -1) return;
  lastDeletedTask = todoItems[idx];
  lastDeletedTaskIdx = idx;
  todoItems.splice(idx, 1);
  saveTodos();
  renderTasksTab();
  renderCalendarTab();

  const toast = document.getElementById('taskUndoToast');
  toast.style.display = 'flex';
  if (undoTimer) clearTimeout(undoTimer);
  undoTimer = setTimeout(() => {
    lastDeletedTask = null;
    toast.style.display = 'none';
  }, 5000);
}

document.getElementById('taskUndoBtn').addEventListener('click', () => {
  if (!lastDeletedTask) return;
  todoItems.splice(Math.min(lastDeletedTaskIdx, todoItems.length), 0, lastDeletedTask);
  lastDeletedTask = null;
  document.getElementById('taskUndoToast').style.display = 'none';
  saveTodos();
  renderTasksTab();
  renderCalendarTab();
});
document.getElementById('taskUndoDismissBtn').addEventListener('click', () => {
  lastDeletedTask = null;
  document.getElementById('taskUndoToast').style.display = 'none';
});

function openTaskDetail(taskId) {
  const item = todoItems.find(t => t.id === taskId);
  if (!item) return;
  const ov = document.getElementById('taskDetailOverlay');
  ov.classList.add('open');
  const dateVal = item.due ? AppCal.dayKey(new Date(item.due)) : '';
  const timeVal = (item.due && item.hasTime) ? AppCal.timeColon(new Date(item.due)) : '09:00';

  ov.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;">
      <button class="pill-btn soft" id="tdBackBtn">‹ Tugas</button>
      <div class="spacer"></div>
      <button class="pill-btn danger-outline" id="tdDelBtn">🗑 Hapus</button>
      <button class="pill-btn" id="tdToggleDoneBtn" style="background:var(--mint);color:#111113;">${item.done ? '↶ Buka lagi' : '✓ Selesai'}</button>
    </div>
    <div class="scroll-area" style="gap:12px;padding-top:4px;">
      <input type="text" id="tdTitle" value="${esc(item.title)}"
             style="background:var(--row-bg);border:none;border-radius:10px;padding:9px 11px;color:#fff;font-size:16px;font-weight:600;" />
      <textarea id="tdNotes" rows="3" placeholder="Tambah catatan, link, atau detail…"
                style="background:var(--row-bg);border:none;border-radius:10px;padding:9px 11px;color:#fff;font-size:12.5px;resize:none;">${esc(item.notes)}</textarea>
      <div class="card-box" style="display:flex;flex-direction:column;gap:8px;">
        <span style="font-size:10.5px;font-weight:700;color:var(--sub-text);">📅 TANGGAL & JAM</span>
        <div style="display:flex;gap:6px;align-items:center;">
          <input type="date" id="tdDate" value="${dateVal}" style="background:var(--row-hover);color:#fff;border:none;border-radius:7px;padding:5px 8px;" />
          <label style="font-size:12px;display:flex;align-items:center;gap:4px;">
            <input type="checkbox" id="tdHasTime" ${item.hasTime ? 'checked' : ''} /> Jam
          </label>
          <input type="time" id="tdTime" value="${timeVal}" style="background:var(--row-hover);color:#fff;border:none;border-radius:7px;padding:5px 8px;" />
        </div>
      </div>
      <div class="card-box" style="display:flex;flex-direction:column;gap:8px;">
        <span style="font-size:10.5px;font-weight:700;color:var(--sub-text);">⚑ PRIORITAS</span>
        <div style="display:flex;gap:6px;">
          ${[0, 1, 2, 3].map(p => `<button class="pill-btn ${item.priority === p ? '' : 'soft'}" data-tdprio="${p}" style="flex:1;">${['Tanpa', 'Rendah', 'Sedang', 'Tinggi'][p]}</button>`).join('')}
        </div>
      </div>
      <div class="card-box" style="display:flex;flex-direction:column;gap:8px;">
        <span style="font-size:10.5px;font-weight:700;color:var(--sub-text);">📁 PROYEK</span>
        <select id="tdProj" style="background:var(--row-hover);color:#fff;border:none;border-radius:8px;padding:7px;">
          <option value="">📥 Inbox</option>
          ${todoProjects.map(p => `<option value="${esc(p.id)}" ${item.projectID === p.id ? 'selected' : ''}>${esc(p.icon || '📁')} ${esc(p.name)}</option>`).join('')}
        </select>
      </div>
    </div>
  `;

  const saveDetail = () => {
    item.title = ov.querySelector('#tdTitle').value.trim() || item.title;
    item.notes = ov.querySelector('#tdNotes').value;
    item.projectID = ov.querySelector('#tdProj').value || null;
    const dVal = ov.querySelector('#tdDate').value;
    const ht = ov.querySelector('#tdHasTime').checked;
    const tVal = ov.querySelector('#tdTime').value || '09:00';
    if (dVal) {
      item.hasTime = ht;
      item.due = new Date(`${dVal}T${ht ? tVal : '00:00'}:00`).toISOString();
    } else {
      item.due = null;
      item.hasTime = false;
    }
    saveTodos();
    renderTasksTab();
    renderCalendarTab();
  };

  // Simpan langsung saat diedit, tidak menunggu tombol kembali
  ov.oninput = saveDetail;
  ov.onchange = saveDetail;

  ov.querySelector('#tdBackBtn').addEventListener('click', () => {
    saveDetail();
    ov.classList.remove('open');
  });
  ov.querySelector('#tdDelBtn').addEventListener('click', () => {
    ov.classList.remove('open');
    deleteTaskWithUndo(item.id);
  });
  ov.querySelector('#tdToggleDoneBtn').addEventListener('click', () => {
    saveDetail();
    item.done = !item.done;
    item.completedAt = item.done ? new Date().toISOString() : null;
    saveTodos();
    ov.classList.remove('open');
    renderTasksTab();
    renderCalendarTab();
  });
  ov.querySelectorAll('[data-tdprio]').forEach(btn => {
    btn.addEventListener('click', () => {
      item.priority = parseInt(btn.getAttribute('data-tdprio'), 10);
      saveDetail();
      openTaskDetail(item.id);
    });
  });
}

function openProjectEditor(proj) {
  const ov = document.getElementById('projectEditorOverlay');
  ov.classList.add('open');
  let colorIndex = proj ? (proj.colorIndex || 0) : (todoProjects.length % PROJECT_COLORS.length);
  let icon = proj ? (proj.icon || '📁') : '📁';

  const renderEditor = () => {
    const curName = ov.querySelector('#peName')?.value ?? (proj ? proj.name : '');
    ov.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <button class="pill-btn soft" id="peCancelBtn">‹ Batal</button>
        <span style="font-weight:700;">${proj ? 'Ubah proyek' : 'Proyek baru'}</span>
        <button class="pill-btn" id="peSaveBtn">Simpan</button>
      </div>
      <div class="card-box" style="display:flex;align-items:center;gap:10px;">
        <span style="width:40px;height:40px;border-radius:11px;background:${PROJECT_COLORS[colorIndex]};display:flex;align-items:center;justify-content:center;font-size:20px;">${esc(icon)}</span>
        <input type="text" id="peName" value="${esc(curName)}" placeholder="Nama proyek, mis. Vanlab"
               style="flex:1;background:transparent;border:none;outline:none;color:#fff;font-size:17px;font-weight:700;" />
      </div>
      <div class="card-box">
        <div class="section-title">🎨 WARNA</div>
        <div style="display:flex;justify-content:space-between;">
          ${PROJECT_COLORS.map((c, idx) => `<button class="swatch-btn ${colorIndex === idx ? 'selected' : ''}" data-pecol="${idx}"><span class="swatch-circle" style="background:${c};">${colorIndex === idx ? '✓' : ''}</span></button>`).join('')}
        </div>
      </div>
      <div class="card-box">
        <div class="section-title">🗂 IKON</div>
        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:8px;">
          ${PROJECT_ICONS.map(ic => `<button class="pill-btn ${icon === ic ? '' : 'soft'}" data-peic="${ic}" style="height:36px;font-size:16px;">${ic}</button>`).join('')}
        </div>
      </div>
      ${proj ? `<button class="pill-btn danger-outline" id="peDelBtn" style="margin-top:auto;">🗑 Hapus proyek (tugas → Inbox)</button>` : ''}
    `;

    ov.querySelector('#peCancelBtn').addEventListener('click', () => ov.classList.remove('open'));
    ov.querySelector('#peSaveBtn').addEventListener('click', () => {
      const name = ov.querySelector('#peName').value.trim();
      if (!name) return;
      if (proj) {
        proj.name = name;
        proj.colorIndex = colorIndex;
        proj.icon = icon;
      } else {
        const np = { id: 'proj-' + Date.now(), name, colorIndex, icon };
        todoProjects.push(np);
        taskScope = 'proj:' + np.id;
      }
      saveProjects();
      ov.classList.remove('open');
      renderTasksTab();
    });
    ov.querySelectorAll('[data-pecol]').forEach(b => {
      b.addEventListener('click', () => { colorIndex = parseInt(b.getAttribute('data-pecol'), 10); renderEditor(); });
    });
    ov.querySelectorAll('[data-peic]').forEach(b => {
      b.addEventListener('click', () => { icon = b.getAttribute('data-peic'); renderEditor(); });
    });
    ov.querySelector('#peDelBtn')?.addEventListener('click', () => {
      todoItems.forEach(it => { if (it.projectID === proj.id) it.projectID = null; });
      todoProjects = todoProjects.filter(p => p.id !== proj.id);
      if (taskScope === 'proj:' + proj.id) taskScope = 'today';
      saveTodos();
      saveProjects();
      ov.classList.remove('open');
      renderTasksTab();
    });
  };
  renderEditor();
}

document.getElementById('newProjectTopBtn').addEventListener('click', () => openProjectEditor(null));

// ============================================================
//  4. MODUL CATATAN (1:1 dengan NotesTab.swift + Undo Delete)
// ============================================================
let notesList = [];
let selectedNoteId = null;
let noteSaveTimer = null;
let confirmNoteDelete = false;
let lastDeletedNote = null;

function getSelectedNote() {
  return notesList.find(n => n.id === selectedNoteId) || notesList[0] || null;
}

function scheduleNotesSave() {
  if (noteSaveTimer) clearTimeout(noteSaveTimer);
  noteSaveTimer = setTimeout(flushNotesSave, 300);
}

function flushNotesSave() {
  if (!noteSaveTimer) return;
  clearTimeout(noteSaveTimer);
  noteSaveTimer = null;
  window.kacaAPI.saveStorage('notes.json', notesList);
}
window.addEventListener('blur', flushNotesSave);
window.addEventListener('pagehide', flushNotesSave);

function countWords(str) {
  const t = (str || '').trim();
  return t ? t.split(/\s+/).length : 0;
}

function flashNoteFeedback(msg) {
  const el = document.getElementById('noteStatusText');
  el.textContent = msg;
  el.style.color = 'var(--mint)';
  setTimeout(() => {
    const n = getSelectedNote();
    el.style.color = 'rgba(255,255,255,0.85)';
    el.textContent = `${countWords(n?.text)} kata`;
  }, 2200);
}

function renderNotesTab() {
  if (!notesList.length) {
    notesList = [{ id: 'note-' + Date.now(), name: 'Catatan hari ini', text: '', updated: new Date().toISOString() }];
  }
  const cur = getSelectedNote();
  selectedNoteId = cur.id;

  document.getElementById('noteTitleInput').value = cur.name || '';
  document.getElementById('noteBodyInput').value = cur.text || '';
  document.getElementById('noteStatusText').textContent = `${countWords(cur.text)} kata`;
  document.getElementById('noteUndoBtn').style.display = lastDeletedNote ? 'inline-flex' : 'none';

  const sel = document.getElementById('noteSelector');
  sel.innerHTML = notesList.map(n =>
    `<option value="${esc(n.id)}" ${n.id === cur.id ? 'selected' : ''}>${esc((n.name || 'Tanpa judul').slice(0, 26))}</option>`
  ).join('');
}

document.getElementById('noteTitleInput').addEventListener('input', (e) => {
  const n = getSelectedNote();
  if (!n) return;
  n.name = e.target.value;
  n.updated = new Date().toISOString();
  scheduleNotesSave();
});

document.getElementById('noteBodyInput').addEventListener('input', (e) => {
  const n = getSelectedNote();
  if (!n) return;
  n.text = e.target.value;
  n.updated = new Date().toISOString();
  document.getElementById('noteStatusText').textContent = `${countWords(n.text)} kata`;
  scheduleNotesSave();
  window.kacaAPI.triggerMascotAction({ type: 'note_typing' });
});

document.getElementById('noteSelector').addEventListener('change', (e) => {
  selectedNoteId = e.target.value;
  renderNotesTab();
});

document.getElementById('noteNewBtn').addEventListener('click', () => {
  const n = {
    id: 'note-' + Date.now(),
    name: 'Catatan ' + AppCal.dayMonth(),
    text: '',
    updated: new Date().toISOString()
  };
  notesList.unshift(n);
  selectedNoteId = n.id;
  window.kacaAPI.saveStorage('notes.json', notesList);
  renderNotesTab();
});

document.getElementById('noteDeleteBtn').addEventListener('click', () => {
  const n = getSelectedNote();
  if (!n) return;
  if (confirmNoteDelete) {
    lastDeletedNote = { ...n };
    notesList = notesList.filter(x => x.id !== n.id);
    if (!notesList.length) {
      notesList = [{ id: 'note-' + Date.now(), name: 'Catatan hari ini', text: '', updated: new Date().toISOString() }];
    }
    selectedNoteId = notesList[0].id;
    confirmNoteDelete = false;
    window.kacaAPI.saveStorage('notes.json', notesList);
    renderNotesTab();
    flashNoteFeedback('Catatan dihapus');
  } else {
    confirmNoteDelete = true;
    window.kacaAPI.triggerMascotAction({ type: 'note_delete_warn' });
    flashNoteFeedback('Klik sampah sekali lagi untuk hapus');
    setTimeout(() => { confirmNoteDelete = false; }, 3000);
  }
});

document.getElementById('noteUndoBtn').addEventListener('click', () => {
  if (!lastDeletedNote) return;
  notesList.unshift(lastDeletedNote);
  selectedNoteId = lastDeletedNote.id;
  lastDeletedNote = null;
  window.kacaAPI.saveStorage('notes.json', notesList);
  renderNotesTab();
  flashNoteFeedback('Catatan dikembalikan ✓');
});

document.getElementById('noteExportBtn').addEventListener('click', async () => {
  const n = getSelectedNote();
  if (!n) return;
  const savedPath = await window.kacaAPI.exportNoteTxt({
    title: (n.name || 'Catatan').trim() || 'Tanpa judul',
    text: n.text || '',
    dayKey: AppCal.dayKey()
  });
  window.kacaAPI.triggerMascotAction({ type: 'note_saved' });
  flashNoteFeedback(savedPath ? 'Tersimpan di KinaData ✓' : 'Gagal export');
});

document.getElementById('noteSaveBtn').addEventListener('click', () => {
  window.kacaAPI.saveStorage('notes.json', notesList);
  window.kacaAPI.triggerMascotAction({ type: 'note_saved' });
  flashNoteFeedback('Tersimpan ✓');
});

// ============================================================
//  5. MODUL KALKULATOR & LIVE FX USD ⇄ IDR (1:1 Calculator.swift)
// ============================================================
const calcState = {
  tokens: [], // { type:'num', value, pct } | { type:'op', op }
  input: '',
  inputPct: false,
  justEvaluated: false,
  lastExpression: '',
  errorText: null,
  history: [],
  showHistory: false,
  mode: 'plain', // 'plain' | 'fx'
  from: 'USD',
  to: 'IDR'
};

const CURRENCIES = {
  IDR: ['Rupiah', 'Rp'], USD: ['Dolar AS', 'US$'], MYR: ['Ringgit', 'RM'], JPY: ['Yen', '¥'],
  CNY: ['Yuan', 'CN¥'], SAR: ['Riyal', 'SR'], SGD: ['Dolar SG', 'S$']
};
const fxFormat = (value, code) => (code === 'IDR' ? IDFormat.idr(value) : IDFormat.usd(value));

const fxState = {
  rate: null,
  updated: null,
  fetched: null,
  source: '',
  live: false,
  loading: false,
  failed: false,
  timer: null
};

const CALC_KEYS = [
  { id: 'clear', label: 'C', cls: 'danger' },
  { id: 'back', label: '⌫', cls: 'fn' },
  { id: 'pct', label: '%', cls: 'fn' },
  { id: 'div', label: '÷', cls: 'op', op: 'div' },
  { id: '7', label: '7', cls: '' },
  { id: '8', label: '8', cls: '' },
  { id: '9', label: '9', cls: '' },
  { id: 'mul', label: '×', cls: 'op', op: 'mul' },
  { id: '4', label: '4', cls: '' },
  { id: '5', label: '5', cls: '' },
  { id: '6', label: '6', cls: '' },
  { id: 'sub', label: '−', cls: 'op', op: 'sub' },
  { id: '1', label: '1', cls: '' },
  { id: '2', label: '2', cls: '' },
  { id: '3', label: '3', cls: '' },
  { id: 'add', label: '+', cls: 'op', op: 'add' },
  { id: '000', label: '000', cls: '' },
  { id: '0', label: '0', cls: '' },
  { id: ',', label: ',', cls: '' },
  { id: 'eq', label: '=', cls: 'eq' }
];

function calcLiveItems() {
  const items = [...calcState.tokens];
  const v = IDFormat.toNumber(calcState.input);
  if (v !== null) items.push({ type: 'num', value: v, pct: calcState.inputPct });
  if (items.length && items[items.length - 1].type === 'op') items.pop();
  return items;
}

function calcCurrentValue() {
  if (calcState.errorText) return null;
  const items = calcLiveItems();
  if (!items.length) return 0;
  try {
    return CalcEngine.evaluate(items);
  } catch {
    return null;
  }
}

function calcExpressionText() {
  const parts = [];
  if (calcState.tokens.length) parts.push(CalcEngine.describe(calcState.tokens));
  if (calcState.input !== '') parts.push(IDFormat.typing(calcState.input) + (calcState.inputPct ? '%' : ''));
  return parts.join(' ');
}

function calcMainText() {
  if (calcState.errorText) return calcState.errorText;
  const s = calcExpressionText();
  return s || '0';
}

function calcSubText() {
  if (calcState.errorText) return '';
  if (calcState.justEvaluated) return calcState.lastExpression + ' =';
  if (calcState.tokens.length) {
    const v = calcCurrentValue();
    if (v !== null) return '= ' + IDFormat.string(v);
  }
  return '';
}

function calcConvert(val) {
  if (!fxState.rate || fxState.rate <= 0 || val === null) return null;
  return calcState.mode === 'fx' ? val * fxState.rate : null;
}

function flashCalcNotice(msg) {
  const el = document.getElementById('calcNotice');
  el.textContent = msg;
  setTimeout(() => { if (el.textContent === msg) el.textContent = ''; }, 1600);
}

function calcStartFreshIfNeeded() {
  if (calcState.errorText || calcState.justEvaluated) {
    calcState.errorText = null;
    calcState.justEvaluated = false;
    calcState.lastExpression = '';
    calcState.tokens = [];
    calcState.input = '';
    calcState.inputPct = false;
  }
}

function calcPress(id) {
  if (id === '000' || /^[0-9]$/.test(id)) {
    calcStartFreshIfNeeded();
    if (calcState.inputPct) return;
    for (const ch of id) {
      const digitsCount = (calcState.input.match(/[0-9]/g) || []).length;
      if (digitsCount >= 15) break;
      const cIdx = calcState.input.indexOf(',');
      if (cIdx !== -1 && (calcState.input.length - 1 - cIdx) >= 8) break;
      if (calcState.input === '0') calcState.input = ch;
      else if (calcState.input === '-0') calcState.input = '-' + ch;
      else calcState.input += ch;
    }
  } else if (id === ',') {
    calcStartFreshIfNeeded();
    if (calcState.inputPct || calcState.input.includes(',')) return;
    if (calcState.input === '') calcState.input = '0,';
    else if (calcState.input === '-') calcState.input = '-0,';
    else calcState.input += ',';
  } else if (['add', 'sub', 'mul', 'div'].includes(id)) {
    if (calcState.errorText) {
      calcState.errorText = null; calcState.tokens = []; calcState.input = ''; calcState.inputPct = false;
    }
    if (calcState.justEvaluated) {
      calcState.justEvaluated = false; calcState.lastExpression = ''; calcState.tokens = [];
    }
    const v = IDFormat.toNumber(calcState.input);
    const last = calcState.tokens[calcState.tokens.length - 1];
    if (v !== null) {
      calcState.tokens.push({ type: 'num', value: v, pct: calcState.inputPct });
      calcState.tokens.push({ type: 'op', op: id });
      calcState.input = '';
      calcState.inputPct = false;
    } else if (last && last.type === 'op') {
      if (id === 'sub' && (last.op === 'mul' || last.op === 'div')) {
        calcState.input = '-';
      } else {
        last.op = id;
      }
    } else if (!calcState.tokens.length) {
      if (id === 'sub') calcState.input = '-';
      else calcState.tokens = [{ type: 'num', value: 0, pct: false }, { type: 'op', op: id }];
    }
  } else if (id === 'pct') {
    if (calcState.errorText) return;
    if (calcState.justEvaluated) {
      calcState.justEvaluated = false; calcState.lastExpression = ''; calcState.tokens = [];
    }
    if (IDFormat.toNumber(calcState.input) !== null) calcState.inputPct = !calcState.inputPct;
  } else if (id === 'eq') {
    if (calcState.errorText) { calcPress('clear'); return; }
    if (calcState.justEvaluated) return;
    const items = calcLiveItems();
    if (items.length <= 1 && !calcState.inputPct) return;
    const expr = CalcEngine.describe(items);
    try {
      const val = CalcEngine.evaluate(items);
      const r = IDFormat.round(val, 10);
      calcState.input = IDFormat.raw(r);
      calcState.inputPct = false;
      calcState.tokens = [];
      calcState.justEvaluated = true;
      calcState.lastExpression = expr;

      let note = null;
      const conv = calcConvert(r);
      if (conv !== null) {
        note = `≈ ${CURRENCIES[calcState.to][1]} ${fxFormat(conv, calcState.to)}`;
      }
      const fromPrefix = calcState.mode === 'fx' ? CURRENCIES[calcState.from][1] + ' ' : '';
      calcState.history.unshift({
        id: 'ch-' + Date.now(),
        expr: fromPrefix + expr,
        result: r,
        note,
        date: new Date().toISOString()
      });
      if (calcState.history.length > 40) calcState.history.length = 40;
      window.kacaAPI.saveStorage('calc-history.json', calcState.history);
      window.kacaAPI.triggerMascotAction({ type: 'calc_eq' });
    } catch (e) {
      calcState.errorText = e.message === 'DIV_ZERO' ? 'Tidak bisa dibagi 0' : 'Angka terlalu besar';
      calcState.tokens = []; calcState.input = ''; calcState.inputPct = false;
      window.kacaAPI.triggerMascotAction({ type: 'calc_err' });
    }
  } else if (id === 'back') {
    if (calcState.errorText) { calcPress('clear'); return; }
    if (calcState.justEvaluated) { calcState.justEvaluated = false; calcState.lastExpression = ''; }
    if (calcState.inputPct) { calcState.inputPct = false; }
    else if (calcState.input.length > 0) { calcState.input = calcState.input.slice(0, -1); }
    else if (calcState.tokens.length && calcState.tokens[calcState.tokens.length - 1].type === 'op') {
      calcState.tokens.pop();
      const prev = calcState.tokens.pop();
      if (prev && prev.type === 'num') {
        calcState.input = IDFormat.raw(prev.value);
        calcState.inputPct = prev.pct;
      }
    }
  } else if (id === 'clear') {
    calcState.tokens = []; calcState.input = ''; calcState.inputPct = false;
    calcState.justEvaluated = false; calcState.lastExpression = ''; calcState.errorText = null;
  }
  renderCalcTab();
}

function renderCalcTab() {
  document.querySelectorAll('[data-calcmode]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-calcmode') === calcState.mode);
  });

  const disp = document.getElementById('calcDisplayArea');
  const mainTxt = calcMainText();
  const subTxt = calcSubText();
  const curVal = calcCurrentValue();

  if (calcState.mode === 'plain') {
    disp.innerHTML = `
      <div class="calc-scroll" style="text-align:right;font-size:13.5px;color:var(--sub-text);min-height:18px;">${esc(subTxt)}</div>
      <div class="calc-scroll" id="calcCopyMain" title="Klik untuk menyalin hasil" style="text-align:right;font-size:${mainTxt.length > 12 ? 28 : 38}px;font-weight:600;color:${calcState.errorText ? 'var(--red)' : '#fff'};cursor:pointer;">${esc(mainTxt)}</div>
    `;
  } else {
    const conv = calcConvert(curVal);
    const convStr = conv !== null ? fxFormat(conv, calcState.to) : '—';
    const picker = (side) => `<select data-fx="${side}" style="background:#3A3A3C;color:#fff;border:none;border-radius:99px;padding:3px 6px;font-size:12px;font-weight:700;cursor:pointer;">${
      Object.keys(CURRENCIES).map((c) => `<option value="${c}" ${calcState[side] === c ? 'selected' : ''}>${c} · ${CURRENCIES[c][0]}</option>`).join('')}</select>`;
    disp.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;height:46px;">
        ${picker('from')}
        <div id="calcCopyMain" style="text-align:right;cursor:pointer;min-width:0;flex:1;margin-left:8px;">
          <div class="calc-scroll" style="font-size:11.5px;color:var(--sub-text);min-height:14px;">${esc(subTxt)}</div>
          <div class="calc-scroll" style="font-size:24px;font-weight:600;">${esc(mainTxt)}</div>
        </div>
      </div>
      <div style="position:relative;height:14px;display:flex;align-items:center;">
        <div style="width:100%;height:1px;background:rgba(255,255,255,0.08);"></div>
        <button id="calcSwapBtn" class="circle-btn" style="position:absolute;left:18px;width:22px;height:22px;font-size:11px;" title="Tukar arah konversi">⇅</button>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;height:30px;">
        ${picker('to')}
        <div class="calc-scroll" id="calcCopyConv" title="Klik untuk menyalin hasil konversi" style="flex:1;margin-left:8px;text-align:right;font-size:21px;font-weight:600;color:var(--accent-soft);cursor:pointer;">${convStr}</div>
      </div>
    `;
    disp.querySelectorAll('[data-fx]').forEach((sel) => {
      sel.addEventListener('change', () => setFxPair(sel.getAttribute('data-fx'), sel.value));
    });
    disp.querySelector('#calcSwapBtn')?.addEventListener('click', () => setFxPair('from', calcState.to));
    disp.querySelector('#calcCopyConv')?.addEventListener('click', () => {
      if (conv === null) return;
      navigator.clipboard.writeText(convStr);
      flashCalcNotice('Disalin ' + convStr);
    });
  }

  disp.querySelector('#calcCopyMain')?.addEventListener('click', () => {
    if (curVal === null) return;
    const s = IDFormat.string(curVal);
    navigator.clipboard.writeText(s);
    flashCalcNotice('Disalin ' + s);
  });

  // Tampilkan digit terakhir; sisanya bisa digeser
  disp.querySelectorAll('.calc-scroll').forEach((el) => { el.scrollLeft = el.scrollWidth; });

  // FX Rate line
  const rateEl = document.getElementById('fxRateText');
  const statEl = document.getElementById('fxStatusText');
  const dotEl = document.getElementById('fxStatusDot');
  if (fxState.rate) {
    rateEl.textContent = `1 ${calcState.from} = ${IDFormat.string(fxState.rate, fxState.rate < 1 ? 6 : 2, 2)} ${calcState.to}`;
    const stamp = fxState.updated ? AppCal.headerTime(new Date(fxState.updated)) : '';
    statEl.textContent = fxState.live ? `live · ${stamp} (${fxState.source})` : `harian · ${fxState.source}`;
    dotEl.style.background = fxState.live ? 'var(--mint)' : 'var(--yellow)';
  } else {
    rateEl.textContent = `Kurs ${calcState.from}/${calcState.to}`;
    statEl.textContent = fxState.loading ? 'memuat…' : (fxState.failed ? 'offline' : 'belum ada data');
    dotEl.style.background = fxState.failed ? 'var(--red)' : 'var(--sub-text)';
  }

  // Keypad vs History
  const kp = document.getElementById('calcKeypadWrap');
  const hw = document.getElementById('calcHistoryWrap');
  document.getElementById('calcHistoryBtn').classList.toggle('active', calcState.showHistory);

  if (calcState.showHistory) {
    kp.style.display = 'none';
    hw.style.display = 'flex';
    hw.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-weight:600;">Riwayat</span>
        ${calcState.history.length ? `<button id="clrCalcHistBtn" style="background:transparent;border:none;color:var(--red);cursor:pointer;font-size:12px;">Hapus semua</button>` : ''}
      </div>
      <div class="scroll-area">
        ${calcState.history.length === 0 ? `<div style="text-align:center;color:var(--sub-text);margin-top:45px;">Belum ada hitungan</div>` :
          calcState.history.map((e, i) => `
            <div class="task-row" data-histidx="${i}" style="flex-direction:column;align-items:flex-end;gap:2px;padding:7px 10px;">
              <div style="font-size:11.5px;color:var(--sub-text);">${esc(e.expr)}</div>
              <div style="display:flex;width:100%;justify-content:space-between;align-items:center;">
                <span style="font-size:11.5px;color:var(--accent-soft);">${esc(e.note)}</span>
                <span style="font-size:16px;font-weight:600;">${IDFormat.string(e.result)}</span>
              </div>
            </div>
          `).join('')}
      </div>
    `;
    hw.querySelector('#clrCalcHistBtn')?.addEventListener('click', () => {
      calcState.history = [];
      window.kacaAPI.saveStorage('calc-history.json', []);
      renderCalcTab();
    });
    hw.querySelectorAll('[data-histidx]').forEach(el => {
      el.addEventListener('click', () => {
        const entry = calcState.history[parseInt(el.getAttribute('data-histidx'), 10)];
        if (!entry) return;
        calcPress('clear');
        calcState.input = IDFormat.raw(entry.result);
        calcState.justEvaluated = true;
        calcState.lastExpression = entry.expr;
        calcState.showHistory = false;
        renderCalcTab();
      });
    });
  } else {
    hw.style.display = 'none';
    kp.style.display = 'grid';
    const lastTok = calcState.tokens[calcState.tokens.length - 1];
    const pendingOp = (calcState.input === '' && lastTok && lastTok.type === 'op') ? lastTok.op : null;
    kp.innerHTML = CALC_KEYS.map(k =>
      `<button class="calc-key ${k.cls} ${pendingOp && k.op === pendingOp ? 'pending' : ''}" data-ckey="${k.id}">${k.label}</button>`
    ).join('');
    kp.querySelectorAll('[data-ckey]').forEach(btn => {
      btn.addEventListener('click', () => calcPress(btn.getAttribute('data-ckey')));
    });
  }
}

document.querySelectorAll('[data-calcmode]').forEach(btn => {
  btn.addEventListener('click', () => {
    calcState.mode = btn.getAttribute('data-calcmode');
    window.kacaAPI.setPref('calc.mode', calcState.mode);
    renderCalcTab();
  });
});
document.getElementById('calcHistoryBtn').addEventListener('click', () => {
  calcState.showHistory = !calcState.showHistory;
  renderCalcTab();
});

// Ganti pasangan mata uang; memilih mata uang yang sama dengan sisi lain berarti tukar
function setFxPair(side, code) {
  const other = side === 'from' ? 'to' : 'from';
  if (calcState[other] === code) calcState[other] = calcState[side];
  calcState[side] = code;
  window.kacaAPI.setPref('calc.from', calcState.from);
  window.kacaAPI.setPref('calc.to', calcState.to);
  fxState.rate = null;
  fxState.fetched = null;
  refreshFXRate();
}

// Kurs live Yahoo Finance, cadangan harian ExchangeRate-API dan Currency API
async function refreshFXRate() {
  const from = calcState.from;
  const to = calcState.to;
  const pair = from + to;
  if (fxState.loading === pair) return;
  fxState.loading = pair;
  renderCalcTab();

  const sane = (r) => (Number.isFinite(r) && r > 0 ? r : null);
  const sources = [
    { url: `https://query1.finance.yahoo.com/v8/finance/chart/${pair}=X?interval=1m&range=1d`, src: 'Yahoo Finance', live: true,
      pick: (j) => j?.chart?.result?.[0]?.meta?.regularMarketPrice, time: (j) => j?.chart?.result?.[0]?.meta?.regularMarketTime * 1000 },
    { url: 'https://open.er-api.com/v6/latest/USD', src: 'ExchangeRate-API', pick: (j) => j?.rates?.[to] / j?.rates?.[from] },
    { url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json', src: 'Currency API',
      pick: (j) => j?.usd?.[to.toLowerCase()] / j?.usd?.[from.toLowerCase()] }
  ];
  let quote = null;
  for (const s of sources) {
    try {
      const j = JSON.parse(await window.kacaAPI.fetchText(s.url));
      const rate = sane(Number(s.pick(j)));
      if (rate) {
        quote = { rate, time: (s.time && s.time(j)) || Date.now(), source: s.src, live: Boolean(s.live) };
        break;
      }
    } catch {}
  }

  if (pair !== calcState.from + calcState.to) return; // pasangan sudah diganti
  fxState.loading = false;
  if (quote) {
    Object.assign(fxState, { rate: quote.rate, updated: quote.time, fetched: Date.now(), source: quote.source, live: quote.live, failed: false });
    window.kacaAPI.setPref('fx.pair', pair);
    window.kacaAPI.setPref('fx.rate', quote.rate);
    window.kacaAPI.setPref('fx.time', quote.time);
    window.kacaAPI.setPref('fx.source', quote.source);
    window.kacaAPI.setPref('fx.live', quote.live);
  } else {
    fxState.failed = true;
  }
  renderCalcTab();
}

document.getElementById('fxRefreshBtn').addEventListener('click', refreshFXRate);

// ============================================================
//  6. MODUL KALENDER (Lokal + Tugas + Import/Subscribe .ics)
// ============================================================
let calDisplayedMonth = new Date();
let calSelectedDay = AppCal.startOfDay(new Date());
let localEvents = [];
let icalFeeds = []; // { id, name, url, events: [] }

function getAllCalendarEvents() {
  const out = [...localEvents];
  for (const f of icalFeeds) {
    if (Array.isArray(f.events)) out.push(...f.events);
  }
  return out;
}

function eventsOnDay(day) {
  const s = AppCal.startOfDay(day);
  const e = AppCal.addDays(s, 1);
  return getAllCalendarEvents().filter(ev => {
    const start = new Date(ev.start);
    const end = new Date(ev.end || ev.start);
    return start < e && end >= s;
  }).sort((a, b) => new Date(a.start) - new Date(b.start));
}

function tasksOnDay(day) {
  return todoItems.filter(it => it.due && AppCal.isSameDay(new Date(it.due), day)).sort(sortTasks);
}

function renderCalendarTab() {
  document.getElementById('calMonthTitle').textContent = AppCal.monthYear(calDisplayedMonth);

  const hdr = document.getElementById('calGridHeader');
  hdr.innerHTML = AppCal.weekdaySymbols.map(s => `<div class="cal-dow">${s}</div>`).join('');

  const monthStart = new Date(calDisplayedMonth.getFullYear(), calDisplayedMonth.getMonth(), 1);
  // Senin = firstWeekday (getDay(): 0=Min, 1=Sen .. 6=Sab)
  const offset = (monthStart.getDay() - 1 + 7) % 7;
  const gridStart = AppCal.addDays(monthStart, -offset);

  const gridEl = document.getElementById('calGridDays');
  gridEl.innerHTML = '';
  for (let i = 0; i < 42; i++) {
    const d = AppCal.addDays(gridStart, i);
    const inMonth = d.getMonth() === calDisplayedMonth.getMonth();
    const isToday = AppCal.isToday(d);
    const isSel = AppCal.isSameDay(d, calSelectedDay);
    const hasItems = eventsOnDay(d).length > 0 || tasksOnDay(d).some(t => !t.done);

    const btn = document.createElement('button');
    btn.className = 'cal-day' +
      (!inMonth ? ' outside' : '') +
      (isToday ? ' today' : '') +
      (isSel ? ' selected' : '') +
      (hasItems ? ' has-items' : '');
    btn.innerHTML = `<span>${d.getDate()}</span><span class="cal-dot"></span>`;
    btn.addEventListener('click', () => {
      calSelectedDay = d;
      if (!inMonth) calDisplayedMonth = new Date(d.getFullYear(), d.getMonth(), 1);
      if (hasItems) window.kacaAPI.triggerMascotAction({ type: 'cal_inspect' });
      renderCalendarTab();
    });
    gridEl.appendChild(btn);
  }

  document.getElementById('calSelectedDayTitle').textContent = AppCal.dayLong(calSelectedDay);

  // Events list
  const evListEl = document.getElementById('calDayEventsList');
  const dayEvs = eventsOnDay(calSelectedDay);
  if (!dayEvs.length) {
    evListEl.innerHTML = `<div style="font-size:12px;color:var(--sub-text);padding:3px 0;">Tidak ada acara di hari ini.</div>`;
  } else {
    evListEl.innerHTML = dayEvs.map(ev => {
      const sub = ev.allDay
        ? 'Sepanjang hari'
        : `${AppCal.timeColon(new Date(ev.start))} – ${AppCal.timeColon(new Date(ev.end))}`;
      return `
        <div style="display:flex;align-items:center;gap:10px;min-height:32px;">
          <span style="width:4px;height:28px;border-radius:2px;background:${esc(ev.color || '#BF5AF2')};"></span>
          <div style="flex:1;min-width:0;">
            <div style="font-size:12.5px;font-weight:600;">${esc(ev.title)}</div>
            <div style="font-size:11px;color:var(--sub-text);">${sub}${ev.location ? ' · ' + esc(ev.location) : ''}${ev.source ? ' · ' + esc(ev.source) : ''}</div>
          </div>
          ${ev.isLocal ? `<button data-delev="${esc(ev.id)}" style="background:transparent;border:none;color:var(--sub-text);cursor:pointer;">✕</button>` : ''}
        </div>
      `;
    }).join('');
    evListEl.querySelectorAll('[data-delev]').forEach(b => {
      b.addEventListener('click', () => {
        localEvents = localEvents.filter(x => x.id !== b.getAttribute('data-delev'));
        window.kacaAPI.saveStorage('events.json', localEvents);
        renderCalendarTab();
      });
    });
  }

  // Tasks on selected day
  const tListEl = document.getElementById('calDayTasksList');
  const dayTasks = tasksOnDay(calSelectedDay);
  tListEl.innerHTML = '';
  dayTasks.forEach(t => {
    const r = document.createElement('div');
    r.style.display = 'flex';
    r.style.alignItems = 'center';
    r.style.gap = '8px';
    r.innerHTML = `
      <button class="prio-check ${t.done ? 'done' : ''}" style="width:18px;height:18px;">✓</button>
      <span style="flex:1;font-size:12.5px;${t.done ? 'text-decoration:line-through;color:var(--sub-text);' : ''}">${esc(t.title)}</span>
      ${t.hasTime ? `<span style="font-size:11px;color:var(--sub-text);">${AppCal.timeColon(new Date(t.due))}</span>` : ''}
    `;
    r.querySelector('button').addEventListener('click', () => {
      t.done = !t.done;
      t.completedAt = t.done ? new Date().toISOString() : null;
      saveTodos();
      renderCalendarTab();
      renderTasksTab();
    });
    tListEl.appendChild(r);
  });

  // Feeds list in .ics panel
  const feedsEl = document.getElementById('calFeedsList');
  feedsEl.innerHTML = icalFeeds.map(f => `
    <div style="display:flex;align-items:center;justify-content:space-between;">
      <span>📅 ${esc(f.name)} (${(f.events || []).length} acara)</span>
      <button data-delfeed="${esc(f.id)}" style="background:transparent;border:none;color:var(--red);cursor:pointer;">Hapus</button>
    </div>
  `).join('');
  feedsEl.querySelectorAll('[data-delfeed]').forEach(b => {
    b.addEventListener('click', () => {
      icalFeeds = icalFeeds.filter(x => x.id !== b.getAttribute('data-delfeed'));
      window.kacaAPI.saveStorage('ical-feeds.json', icalFeeds);
      renderCalendarTab();
    });
  });
}

document.getElementById('calTodayBtn').addEventListener('click', () => {
  calDisplayedMonth = new Date();
  calSelectedDay = AppCal.startOfDay(new Date());
  renderCalendarTab();
});
document.getElementById('calPrevBtn').addEventListener('click', () => {
  calDisplayedMonth = new Date(calDisplayedMonth.getFullYear(), calDisplayedMonth.getMonth() - 1, 1);
  renderCalendarTab();
});
document.getElementById('calNextBtn').addEventListener('click', () => {
  calDisplayedMonth = new Date(calDisplayedMonth.getFullYear(), calDisplayedMonth.getMonth() + 1, 1);
  renderCalendarTab();
});
document.getElementById('calToggleAddBtn').addEventListener('click', () => {
  const f = document.getElementById('calAddForm');
  const open = f.style.display === 'none';
  f.style.display = open ? 'flex' : 'none';
  document.getElementById('calToggleAddBtn').textContent = open ? '✕ Batal' : '+ Acara';
});
document.getElementById('calEvSaveBtn').addEventListener('click', () => {
  const title = document.getElementById('calEvTitleInput').value.trim();
  if (!title) return;
  const allDay = document.getElementById('calEvAllDay').checked;
  const tVal = document.getElementById('calEvTime').value || '09:00';
  const mins = parseInt(document.getElementById('calEvDuration').value, 10) || 60;
  const [hh, mm] = tVal.split(':').map(Number);
  const start = new Date(calSelectedDay);
  if (allDay) start.setHours(0, 0, 0, 0);
  else start.setHours(hh || 9, mm || 0, 0, 0);
  const end = allDay ? new Date(start.getTime() + 86399000) : new Date(start.getTime() + mins * 60000);

  localEvents.push({
    id: 'ev-' + Date.now(),
    title,
    start: start.toISOString(),
    end: end.toISOString(),
    allDay,
    isLocal: true,
    color: '#BF5AF2'
  });
  window.kacaAPI.saveStorage('events.json', localEvents);
  window.kacaAPI.triggerMascotAction({ type: 'cal_saved' });
  document.getElementById('calEvTitleInput').value = '';
  document.getElementById('calAddForm').style.display = 'none';
  document.getElementById('calToggleAddBtn').textContent = '+ Acara';
  renderCalendarTab();
});
document.getElementById('calDayTaskInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const raw = e.target.value.trim();
    if (!raw) return;
    const p = QuickParse.parse(raw, todoProjects);
    todoItems.unshift({
      id: 'task-' + Date.now(),
      title: p.title,
      done: false,
      priority: p.priority || 0,
      projectID: p.projectID || null,
      due: p.due || calSelectedDay.toISOString(),
      hasTime: p.due ? p.hasTime : false,
      notes: '',
      created: new Date().toISOString(),
      completedAt: null
    });
    saveTodos();
    e.target.value = '';
    renderCalendarTab();
    renderTasksTab();
  }
});
document.getElementById('calImportIcsBtn').addEventListener('click', () => {
  const p = document.getElementById('calIcsPanel');
  p.style.display = p.style.display === 'none' ? 'flex' : 'none';
});
document.getElementById('calPickIcsFileBtn').addEventListener('click', async () => {
  const res = await window.kacaAPI.pickIcsFile();
  if (!res) return;
  const evs = ICalParser.parse(res.content, res.name.replace('.ics', ''));
  icalFeeds.push({ id: 'feed-' + Date.now(), name: res.name, url: null, events: evs });
  window.kacaAPI.saveStorage('ical-feeds.json', icalFeeds);
  renderCalendarTab();
});
document.getElementById('calIcsUrlInput').addEventListener('keydown', async (e) => {
  if (e.key === 'Enter') {
    const url = e.target.value.trim();
    if (!url) return;
    const raw = await window.kacaAPI.fetchText(url);
    if (raw) {
      const evs = ICalParser.parse(raw, 'iCal URL');
      icalFeeds.push({ id: 'feed-' + Date.now(), name: 'Kalender Online', url, events: evs });
      window.kacaAPI.saveStorage('ical-feeds.json', icalFeeds);
      e.target.value = '';
      renderCalendarTab();
    }
  }
});
document.getElementById('calRefreshFeedsBtn').addEventListener('click', async () => {
  for (const f of icalFeeds) {
    if (f.url) {
      const raw = await window.kacaAPI.fetchText(f.url);
      if (raw) f.events = ICalParser.parse(raw, f.name);
    }
  }
  window.kacaAPI.saveStorage('ical-feeds.json', icalFeeds);
  renderCalendarTab();
});

// ============================================================
//  7. MODUL RAK GAMBAR / SHELF (1:1 dengan Shelf.swift)
// ============================================================
let shelfItems = [];

function flashShelf(msg) {
  const el = document.getElementById('shelfFeedback');
  el.textContent = msg;
  el.style.color = 'var(--mint)';
  setTimeout(() => {
    el.style.color = 'var(--sub-text)';
    el.textContent = 'Seret sekali, tempel kapan saja';
  }, 2400);
}

async function refreshShelf() {
  shelfItems = await window.kacaAPI.shelfList();
  const emptyEl = document.getElementById('shelfEmptyZone');
  const scrollEl = document.getElementById('shelfGridScroll');
  const gridEl = document.getElementById('shelfGrid');
  const clrBtn = document.getElementById('shelfClearBtn');

  clrBtn.style.display = shelfItems.length ? 'inline-flex' : 'none';
  if (!shelfItems.length) {
    emptyEl.style.display = 'flex';
    scrollEl.style.display = 'none';
    return;
  }
  emptyEl.style.display = 'none';
  scrollEl.style.display = 'flex';
  gridEl.innerHTML = '';

  for (const item of shelfItems) {
    const thumb = document.createElement('div');
    thumb.className = 'shelf-thumb';
    thumb.draggable = true;
    const imgUrl = 'file:///' + item.filePath.replace(/\\/g, '/');
    thumb.innerHTML = `
      <img src="${esc(imgUrl)}" alt="" />
      <div class="shelf-actions">
        <button class="mini-round-btn" data-copy="${esc(item.fileName)}" title="Salin">📋</button>
        <button class="mini-round-btn" data-del="${esc(item.fileName)}" title="Hapus">✕</button>
      </div>
    `;
    thumb.addEventListener('click', async () => {
      await window.kacaAPI.shelfCopyItem(item.fileName);
      flashShelf('Disalin — tinggal Ctrl+V di app lain');
    });
    thumb.addEventListener('dragstart', (e) => {
      e.preventDefault();
      window.kacaAPI.shelfDragStart(item.fileName);
    });
    thumb.querySelector('[data-copy]').addEventListener('click', async (e) => {
      e.stopPropagation();
      await window.kacaAPI.shelfCopyItem(item.fileName);
      flashShelf('Disalin — tinggal Ctrl+V di app lain');
    });
    thumb.querySelector('[data-del]').addEventListener('click', async (e) => {
      e.stopPropagation();
      await window.kacaAPI.shelfRemoveItem(item.fileName);
      refreshShelf();
    });
    gridEl.appendChild(thumb);
  }
}

async function pasteToShelf() {
  const res = await window.kacaAPI.shelfPasteClipboard();
  if (res) {
    window.kacaAPI.triggerMascotAction({ type: 'shelf_drop' });
    flashShelf('Gambar ditempel ✓');
    refreshShelf();
  } else {
    flashShelf('Clipboard tidak berisi gambar');
  }
}

document.getElementById('shelfPasteBtn').addEventListener('click', pasteToShelf);
document.getElementById('shelfClearBtn').addEventListener('click', async () => {
  await window.kacaAPI.shelfClear();
  refreshShelf();
});

const shelfDropArea = document.getElementById('shelfDropArea');
shelfDropArea.addEventListener('dragover', (e) => {
  e.preventDefault();
  document.getElementById('shelfEmptyZone').classList.add('targeted');
  window.kacaAPI.triggerMascotAction({ type: 'shelf_drag', active: true });
});
shelfDropArea.addEventListener('dragleave', () => {
  document.getElementById('shelfEmptyZone').classList.remove('targeted');
  window.kacaAPI.triggerMascotAction({ type: 'shelf_drag', active: false });
});
shelfDropArea.addEventListener('drop', async (e) => {
  e.preventDefault();
  document.getElementById('shelfEmptyZone').classList.remove('targeted');
  const files = Array.from(e.dataTransfer?.files || []);
  let added = false;
  for (const f of files) {
    const fp = window.kacaAPI.getFilePathForFile(f);
    if (fp) {
      const ok = await window.kacaAPI.shelfAddFilePath(fp);
      if (ok) added = true;
    } else if (f.type.startsWith('image/')) {
      const dataUrl = await new Promise((res) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.readAsDataURL(f);
      });
      if (dataUrl) {
        const ok = await window.kacaAPI.shelfAddDataUrl(dataUrl, f.type.split('/')[1]);
        if (ok) added = true;
      }
    }
  }
  if (added) {
    window.kacaAPI.triggerMascotAction({ type: 'shelf_drop' });
    flashShelf('Gambar disimpan ✓');
    refreshShelf();
  } else {
    window.kacaAPI.triggerMascotAction({ type: 'shelf_drag', active: false });
  }
});

// ============================================================
//  8. MODUL SISTEM & CUACA OPEN-METEO (1:1 SystemTab.swift)
// ============================================================
let cpuHistory = [];
let sysPollTimer = null;
let wxLastFetch = 0;

function formatGB(bytes) {
  const gb = bytes / 1073741824;
  return gb >= 100 ? `${gb.toFixed(0)} GB` : `${gb.toFixed(1)} GB`;
}

function drawCpuSparkline() {
  const canvas = document.getElementById('sysSparkCanvas');
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (cpuHistory.length < 2) return;

  const accent = intToHex(prefs['theme.widget'] || 0x0A84FF);
  const step = w / (cpuHistory.length - 1);

  ctx.beginPath();
  cpuHistory.forEach((v, i) => {
    const x = i * step;
    const y = h - Math.min(1, Math.max(0, v)) * (h - 6) - 3;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, accent + '4D');
  grad.addColorStop(1, accent + '05');
  ctx.fillStyle = grad;
  ctx.fill();
}

async function sampleSystemOnce() {
  const s = await window.kacaAPI.sampleSystem();
  if (!s) return;
  cpuHistory.push(s.cpu);
  if (cpuHistory.length > 40) cpuHistory.shift();

  const cpuPct = Math.round(s.cpu * 100);
  document.getElementById('sysCpuPct').textContent = cpuPct + '%';
  document.getElementById('sysCpuDetail').textContent = cpuPct + '% beban';
  document.getElementById('sysCpuArc').setAttribute('stroke-dasharray', `${(0.75 * s.cpu).toFixed(3)} 1`);

  const ramRatio = s.memUsed / Math.max(1, s.memTotal);
  document.getElementById('sysRamPct').textContent = Math.round(ramRatio * 100) + '%';
  document.getElementById('sysRamDetail').textContent = `${formatGB(s.memUsed)} / ${formatGB(s.memTotal)}`;
  document.getElementById('sysRamArc').setAttribute('stroke-dasharray', `${(0.75 * ramRatio).toFixed(3)} 1`);

  document.getElementById('sysBatText').textContent =
    `${batteryInfo.percent}%` + (batteryInfo.charging ? ' · mengisi' : '');
  document.getElementById('sysBatBar').style.width = batteryInfo.percent + '%';

  const diskUsedRatio = 1 - (s.diskFree / Math.max(1, s.diskTotal));
  document.getElementById('sysDiskText').textContent = `${formatGB(s.diskFree)} kosong`;
  document.getElementById('sysDiskBar').style.width = Math.round(diskUsedRatio * 100) + '%';

  const thEl = document.getElementById('sysThermalText');
  if (s.thermal === 'serious') {
    thEl.textContent = 'Panas';
    thEl.style.color = 'var(--warm)';
    window.kacaAPI.triggerMascotAction({ type: 'sys_hot' });
  }
  else if (s.thermal === 'fair') { thEl.textContent = 'Agak hangat'; thEl.style.color = 'var(--yellow)'; }
  else { thEl.textContent = 'Normal'; thEl.style.color = 'var(--mint)'; }

  const mins = Math.floor((s.uptime || 0) / 60);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  document.getElementById('sysUptimeText').textContent =
    d > 0 ? `${d} hari ${h} jam` : (h > 0 ? `${h} jam ${m} mnt` : `${m} menit`);

  drawCpuSparkline();
}

function wxCodeLabel(c) {
  if (c === 0) return { l: 'Cerah', i: '☀' };
  if (c <= 2) return { l: 'Cerah berawan', i: '⛅' };
  if (c === 3) return { l: 'Berawan', i: '☁' };
  if (c === 45 || c === 48) return { l: 'Berkabut', i: '🌫' };
  if (c >= 51 && c <= 57) return { l: 'Gerimis', i: '🌦' };
  if (c >= 61 && c <= 67) return { l: 'Hujan', i: '🌧' };
  if (c >= 80 && c <= 82) return { l: 'Hujan lokal', i: '🌧' };
  if (c >= 95) return { l: 'Badai petir', i: '⛈' };
  return { l: 'Berawan', i: '⛅' };
}

async function refreshWeather(force = false) {
  if (!force && Date.now() - wxLastFetch < 1800000) return;
  const city = prefs['wx.city'] || 'Jakarta';
  try {
    const geoRaw = await window.kacaAPI.fetchText(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=id&format=json`
    );
    if (!geoRaw) throw new Error('offline');
    const geo = JSON.parse(geoRaw);
    const r = geo?.results?.[0];
    if (!r) {
      document.getElementById('wxDetail').textContent = `Kota "${city}" tidak ditemukan`;
      return;
    }
    const wxRaw = await window.kacaAPI.fetchText(
      `https://api.open-meteo.com/v1/forecast?latitude=${r.latitude}&longitude=${r.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=1&timezone=auto`
    );
    if (!wxRaw) throw new Error('offline');
    const wx = JSON.parse(wxRaw);
    const info = wxCodeLabel(wx.current.weather_code);
    document.getElementById('wxIcon').textContent = info.i;
    document.getElementById('wxTemp').textContent = `${Math.round(wx.current.temperature_2m)}°C`;
    document.getElementById('wxLabel').textContent = info.l;

    const parts = [r.name];
    const hi = wx.daily?.temperature_2m_max?.[0];
    const lo = wx.daily?.temperature_2m_min?.[0];
    const rain = wx.daily?.precipitation_probability_max?.[0];
    const hum = wx.current?.relative_humidity_2m;
    if (hi !== undefined && lo !== undefined) parts.push(`↑${Math.round(hi)}° ↓${Math.round(lo)}°`);
    if (rain !== undefined && rain !== null) parts.push(`hujan ${Math.round(rain)}%`);
    if (hum !== undefined) parts.push(`lembap ${Math.round(hum)}%`);
    document.getElementById('wxDetail').textContent = parts.join(' · ');
    wxLastFetch = Date.now();
  } catch {
    document.getElementById('wxDetail').textContent = 'Cuaca offline';
  }
}

document.getElementById('wxRefreshBtn').addEventListener('click', () => refreshWeather(true));

// ============================================================
//  9. MODUL PENGATURAN (Tema Widget/Outline/Body + Color Wheel + Save/Reset)
// ============================================================
const DEFAULT_THEME = { widget: 0x0A84FF, robot: 0x22D3EE, body: 0x2B3548 };
const selectedThemeTargets = new Set(['widget']);
let wheelHSV = { h: 211, s: 0.96, v: 1.0 };

function hsvToRgbInt(h, s, v) {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r1 = 0, g1 = 0, b1 = 0;
  if (h < 60) { r1 = c; g1 = x; }
  else if (h < 120) { r1 = x; g1 = c; }
  else if (h < 180) { g1 = c; b1 = x; }
  else if (h < 240) { g1 = x; b1 = c; }
  else if (h < 300) { r1 = x; b1 = c; }
  else { r1 = c; b1 = x; }
  const r = Math.round((r1 + m) * 255);
  const g = Math.round((g1 + m) * 255);
  const b = Math.round((b1 + m) * 255);
  return (r << 16) | (g << 8) | b;
}

function rgbIntToHsv(num) {
  const n = (Number(num) || 0) & 0xFFFFFF;
  const r = ((n >> 16) & 0xFF) / 255;
  const g = ((n >> 8) & 0xFF) / 255;
  const b = (n & 0xFF) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0.0001) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function drawColorWheelCanvas() {
  const canvas = document.getElementById('colorWheelCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.min(cx, cy) - 1;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const val = Math.max(0.12, wheelHSV.v);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const idx = (y * w + x) * 4;
      if (dist <= radius) {
        let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (deg < 0) deg += 360;
        const sat = Math.min(1, dist / radius);
        const rgb = hsvToRgbInt(deg, sat, val);
        data[idx] = (rgb >> 16) & 0xFF;
        data[idx + 1] = (rgb >> 8) & 0xFF;
        data[idx + 2] = rgb & 0xFF;
        data[idx + 3] = dist > radius - 1.2 ? Math.round(Math.max(0, (radius - dist) / 1.2) * 255) : 255;
      } else {
        data[idx + 3] = 0;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

function syncWheelCursorFromHSV() {
  const canvas = document.getElementById('colorWheelCanvas');
  const cursor = document.getElementById('colorWheelCursor');
  const valEl = document.getElementById('colorWheelVal');
  const preview = document.getElementById('colorWheelPreview');
  const hexIn = document.getElementById('themeHexInput');
  if (!canvas || !cursor) return;

  const r = (canvas.width / 2) - 2;
  const rad = (wheelHSV.h * Math.PI) / 180;
  const dist = wheelHSV.s * r;
  cursor.style.left = `${(canvas.width / 2) + Math.cos(rad) * dist}px`;
  cursor.style.top = `${(canvas.height / 2) + Math.sin(rad) * dist}px`;

  const hexNum = hsvToRgbInt(wheelHSV.h, wheelHSV.s, wheelHSV.v);
  const hexStr = intToHex(hexNum);
  cursor.style.background = hexStr;
  if (valEl) valEl.value = String(Math.round(wheelHSV.v * 100));
  if (preview) preview.style.background = hexStr;
  if (hexIn && document.activeElement !== hexIn) {
    hexIn.value = hexStr;
  }
}

async function applyWheelColorToSelectedTargets(hexNum, persist = true) {
  const targets = selectedThemeTargets.size ? Array.from(selectedThemeTargets) : ['widget'];
  const keyMap = { widget: 'theme.widget', robot: 'theme.robot', body: 'theme.body' };
  for (const t of targets) {
    const k = keyMap[t];
    if (!k) continue;
    prefs[k] = hexNum;
    if (persist) {
      prefs = await window.kacaAPI.setPref(k, hexNum);
    }
  }
  applyThemeFromPrefs();
  renderThemeDotsAndButtons();
}

function renderThemeDotsAndButtons() {
  const wHex = prefs['theme.widget'] || DEFAULT_THEME.widget;
  const rHex = prefs['theme.robot'] || DEFAULT_THEME.robot;
  const bHex = prefs['theme.body'] ?? DEFAULT_THEME.body;

  const dotW = document.getElementById('ttDotWidget');
  const dotR = document.getElementById('ttDotRobot');
  const dotB = document.getElementById('ttDotBody');
  if (dotW) dotW.style.background = intToHex(wHex);
  if (dotR) dotR.style.background = intToHex(rHex);
  if (dotB) dotB.style.background = intToHex(bHex);

  document.querySelectorAll('[data-themetarget]').forEach(btn => {
    const t = btn.getAttribute('data-themetarget');
    btn.classList.toggle('active', selectedThemeTargets.has(t));
  });
}

function renderSettingsTab() {
  renderThemeDotsAndButtons();
  const primaryTarget = selectedThemeTargets.has('widget') ? 'theme.widget'
    : (selectedThemeTargets.has('robot') ? 'theme.robot' : 'theme.body');
  const activeColor = prefs[primaryTarget] ?? DEFAULT_THEME.widget;
  wheelHSV = rgbIntToHsv(activeColor);
  if (wheelHSV.v < 0.12) wheelHSV.v = 0.12;
  drawColorWheelCanvas();
  syncWheelCursorFromHSV();

  // Mode Karakter
  const mMode = prefs['mascot.mode'] || 'kina';
  document.querySelectorAll('[data-mascotmode]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-mascotmode') === mMode);
  });
  const cPath = prefs['mascot.customPath'] || '';
  document.getElementById('customMascotLabel').textContent =
    cPath ? ('File: ' + cPath.split(/[\\/]/).pop()) : 'Mendukung PNG, GIF, WebP, APNG, WebM';

  // Toggles
  document.getElementById('setAutoCloseToggle').checked = !prefs['hub.pinned'];
  document.getElementById('setGenieToggle').checked = Boolean(prefs['anim.genie']);
  document.getElementById('setAgyToggle').checked = prefs['agy.react'] !== false;
  document.getElementById('setMascotVisToggle').checked = Boolean(prefs['mascot.visible']);
  const qsToggle = document.getElementById('setQuickSlidersToggle');
  if (qsToggle) qsToggle.checked = prefs['hub.quickSliders'] !== false;

  const curScale = String(prefs['mascot.scale'] || 1);
  document.querySelectorAll('[data-scale]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-scale') === curScale);
  });

  const animSpd = Math.max(0.4, Math.min(1.6, Number(prefs['mascot.animSpeed']) || 0.85));
  const spdSlider = document.getElementById('setAnimSpeedSlider');
  const spdValEl = document.getElementById('setAnimSpeedVal');
  if (spdSlider) spdSlider.value = String(Math.round(animSpd * 100));
  if (spdValEl) spdValEl.textContent = animSpd.toFixed(2) + 'x';

  document.getElementById('setPomoFocus').value = prefs['pomo.focus'] || 25;
  document.getElementById('setPomoShort').value = prefs['pomo.short'] || 5;
  document.getElementById('setPomoLong').value = prefs['pomo.long'] || 15;
  document.getElementById('setPomoAuto').checked = Boolean(prefs['pomo.auto']);

  const city = prefs['wx.city'] || 'Jakarta';
  document.getElementById('setCityInput').value = city;
  document.getElementById('setCityCurrent').textContent = `Tekan Enter untuk menyimpan. Sekarang: ${city}`;
}

document.querySelectorAll('[data-themetarget]').forEach(btn => {
  btn.addEventListener('click', () => {
    const t = btn.getAttribute('data-themetarget');
    if (selectedThemeTargets.has(t)) {
      if (selectedThemeTargets.size > 1) selectedThemeTargets.delete(t);
    } else {
      selectedThemeTargets.add(t);
    }
    renderSettingsTab();
  });
});

(function bindColorWheel() {
  const canvas = document.getElementById('colorWheelCanvas');
  const valEl = document.getElementById('colorWheelVal');
  const hexIn = document.getElementById('themeHexInput');
  const statusEl = document.getElementById('themeSaveStatus');
  if (!canvas) return;

  let activePid = null;
  let lastLivePush = 0;

  const updateFromPointer = (clientX, clientY, commitNow) => {
    const r = canvas.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const maxR = r.width / 2 - 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    const sat = Math.min(1, Math.hypot(dx, dy) / Math.max(1, maxR));
    wheelHSV.h = deg;
    wheelHSV.s = sat;
    syncWheelCursorFromHSV();
    const hexNum = hsvToRgbInt(wheelHSV.h, wheelHSV.s, wheelHSV.v);
    const now = Date.now();
    if (commitNow || now - lastLivePush > 45) {
      lastLivePush = now;
      applyWheelColorToSelectedTargets(hexNum, commitNow);
    }
    if (statusEl) statusEl.textContent = '';
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    activePid = e.pointerId;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    updateFromPointer(e.clientX, e.clientY, false);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (activePid !== e.pointerId) return;
    updateFromPointer(e.clientX, e.clientY, false);
  });
  const endWheelDrag = (e) => {
    if (activePid !== e.pointerId) return;
    activePid = null;
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
    updateFromPointer(e.clientX, e.clientY, true);
    window.kacaAPI.triggerMascotAction({ type: 'set_color' });
  };
  canvas.addEventListener('pointerup', endWheelDrag);
  canvas.addEventListener('pointercancel', endWheelDrag);

  if (valEl) {
    valEl.addEventListener('input', (e) => {
      wheelHSV.v = Math.max(0.12, Math.min(1, (parseInt(e.target.value, 10) || 100) / 100));
      drawColorWheelCanvas();
      syncWheelCursorFromHSV();
      const hexNum = hsvToRgbInt(wheelHSV.h, wheelHSV.s, wheelHSV.v);
      applyWheelColorToSelectedTargets(hexNum, false);
      if (statusEl) statusEl.textContent = '';
    });
    valEl.addEventListener('change', () => {
      const hexNum = hsvToRgbInt(wheelHSV.h, wheelHSV.s, wheelHSV.v);
      applyWheelColorToSelectedTargets(hexNum, true);
    });
  }

  if (hexIn) {
    hexIn.addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter') return;
      const v = parseHexInput(e.target.value);
      if (v === null) return;
      wheelHSV = rgbIntToHsv(v);
      if (wheelHSV.v < 0.12) wheelHSV.v = 0.12;
      drawColorWheelCanvas();
      syncWheelCursorFromHSV();
      await applyWheelColorToSelectedTargets(v, true);
      window.kacaAPI.triggerMascotAction({ type: 'set_color' });
    });
  }
})();

const saveColorBtn = document.getElementById('setSaveColorBtn');
if (saveColorBtn) {
  saveColorBtn.addEventListener('click', async () => {
    await window.kacaAPI.setPref('theme.widget', prefs['theme.widget'] ?? DEFAULT_THEME.widget);
    await window.kacaAPI.setPref('theme.robot', prefs['theme.robot'] ?? DEFAULT_THEME.robot);
    prefs = await window.kacaAPI.setPref('theme.body', prefs['theme.body'] ?? DEFAULT_THEME.body);
    applyThemeFromPrefs();
    renderSettingsTab();
    window.kacaAPI.triggerMascotAction({ type: 'set_color' });
    const statusEl = document.getElementById('themeSaveStatus');
    if (statusEl) {
      statusEl.textContent = 'Tersimpan ✓';
      setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 2000);
    }
  });
}

document.getElementById('setResetColorBtn').addEventListener('click', async () => {
  await window.kacaAPI.setPref('theme.widget', DEFAULT_THEME.widget);
  await window.kacaAPI.setPref('theme.robot', DEFAULT_THEME.robot);
  prefs = await window.kacaAPI.setPref('theme.body', DEFAULT_THEME.body);
  applyThemeFromPrefs();
  renderSettingsTab();
  window.kacaAPI.triggerMascotAction({ type: 'set_color' });
  const statusEl = document.getElementById('themeSaveStatus');
  if (statusEl) {
    statusEl.textContent = 'Warna standar ✓';
    setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 2000);
  }
});

document.querySelectorAll('[data-mascotmode]').forEach(btn => {
  btn.addEventListener('click', async () => {
    const m = btn.getAttribute('data-mascotmode');
    prefs = await window.kacaAPI.setPref('mascot.mode', m);
    renderSettingsTab();
  });
});
document.getElementById('pickCustomMascotBtn').addEventListener('click', async () => {
  const res = await window.kacaAPI.pickCustomMascot();
  if (res) {
    prefs = await window.kacaAPI.getPrefs();
    renderSettingsTab();
  }
});

document.getElementById('setLoginToggle').addEventListener('change', async (e) => {
  const actual = await window.kacaAPI.setLoginItem(e.target.checked);
  e.target.checked = actual;
});
document.getElementById('setAutoCloseToggle').addEventListener('change', async (e) => {
  prefs = await window.kacaAPI.setPref('hub.pinned', !e.target.checked);
});
document.getElementById('setGenieToggle').addEventListener('change', async (e) => {
  prefs = await window.kacaAPI.setPref('anim.genie', e.target.checked);
});
document.getElementById('setAgyToggle').addEventListener('change', async (e) => {
  prefs = await window.kacaAPI.setPref('agy.react', e.target.checked);
});
document.getElementById('setMascotVisToggle').addEventListener('change', async (e) => {
  await window.kacaAPI.setMascotVisible(e.target.checked);
});
const qsToggleEl = document.getElementById('setQuickSlidersToggle');
if (qsToggleEl) {
  qsToggleEl.addEventListener('change', async (e) => {
    prefs = await window.kacaAPI.setPref('hub.quickSliders', e.target.checked);
  });
}

document.querySelectorAll('[data-scale]').forEach(btn => {
  btn.addEventListener('click', async () => {
    const s = parseFloat(btn.getAttribute('data-scale'));
    await window.kacaAPI.setMascotScale(s);
    prefs['mascot.scale'] = s;
    renderSettingsTab();
    window.kacaAPI.triggerMascotAction({ type: 'set_scale' });
  });
});

const animSpeedSliderEl = document.getElementById('setAnimSpeedSlider');
const animSpeedValEl = document.getElementById('setAnimSpeedVal');
if (animSpeedSliderEl) {
  let lastSpeedPush = 0;
  animSpeedSliderEl.addEventListener('input', (e) => {
    const spd = Math.max(0.4, Math.min(1.6, (parseInt(e.target.value, 10) || 85) / 100));
    if (animSpeedValEl) animSpeedValEl.textContent = spd.toFixed(2) + 'x';
    const now = Date.now();
    if (now - lastSpeedPush > 50) {
      lastSpeedPush = now;
      window.kacaAPI.setPref('mascot.animSpeed', spd).then(p => { prefs = p; });
    }
  });
  animSpeedSliderEl.addEventListener('change', async (e) => {
    const spd = Math.max(0.4, Math.min(1.6, (parseInt(e.target.value, 10) || 85) / 100));
    if (animSpeedValEl) animSpeedValEl.textContent = spd.toFixed(2) + 'x';
    prefs = await window.kacaAPI.setPref('mascot.animSpeed', spd);
  });
}

['Focus', 'Short', 'Long'].forEach(k => {
  document.getElementById('setPomo' + k).addEventListener('change', async (e) => {
    const v = Math.max(1, parseInt(e.target.value, 10) || 5);
    const key = 'pomo.' + k.toLowerCase();
    prefs = await window.kacaAPI.setPref(key, v);
    if (!pomoState.isRunning && pomoState.mode === k.toLowerCase()) {
      pomoState.remaining = v * 60;
      renderPomoUI();
    }
  });
});
document.getElementById('setPomoAuto').addEventListener('change', async (e) => {
  prefs = await window.kacaAPI.setPref('pomo.auto', e.target.checked);
});
document.getElementById('setCityInput').addEventListener('keydown', async (e) => {
  if (e.key === 'Enter') {
    const c = e.target.value.trim();
    if (!c) return;
    prefs = await window.kacaAPI.setPref('wx.city', c);
    renderSettingsTab();
    refreshWeather(true);
  }
});
document.getElementById('sleepAppBtn').addEventListener('click', () => window.kacaAPI.sleepApp());
const updStatusText = document.getElementById('updStatusText');
document.getElementById('updCheckBtn').addEventListener('click', async () => {
  updStatusText.textContent = 'Checking...';
  const r = await window.kacaAPI.checkUpdate();
  if (!r.ok) updStatusText.textContent = 'Gagal mengecek. Periksa koneksi internet.';
  else if (r.newer) updStatusText.textContent = `Versi ${r.latest} tersedia (terpasang ${r.current}).`;
  else updStatusText.textContent = `Sudah terbaru (${r.current}, rilis terakhir ${r.latest}).`;
});
document.getElementById('updOpenBtn').addEventListener('click', () => window.kacaAPI.openReleases());

const quitAppBtn = document.getElementById('quitAppBtn');
if (quitAppBtn) {
  quitAppBtn.addEventListener('click', () => window.kacaAPI.quitApp());
}

let uninstallConfirmUntil = 0;
let uninstallResetTimer = null;
const uninstallBtn = document.getElementById('uninstallAppBtn');
if (uninstallBtn) {
  uninstallBtn.addEventListener('click', () => {
    if (Date.now() < uninstallConfirmUntil) {
      uninstallBtn.textContent = '🗑️ Menjalankan Uninstall…';
      window.kacaAPI.uninstallApp();
      return;
    }
    uninstallConfirmUntil = Date.now() + 4500;
    uninstallBtn.textContent = '🗑️ Yakin Uninstall Kina? (Klik sekali lagi)';
    if (uninstallResetTimer) clearTimeout(uninstallResetTimer);
    uninstallResetTimer = setTimeout(() => {
      uninstallBtn.textContent = '🗑️ Uninstall Kina';
    }, 4500);
  });
}

// ------------------------------------------------------------
//  Aktivasi Resource per Halaman (Hemat CPU & Jaringan)
// ------------------------------------------------------------
function onActiveTabChanged() {
  if (activeTab === 'system') {
    window.kacaAPI.triggerMascotAction({ type: 'sys_scan' });
    sampleSystemOnce();
    refreshWeather(false);
    if (!sysPollTimer) sysPollTimer = setInterval(sampleSystemOnce, 2000);
  } else if (sysPollTimer) {
    clearInterval(sysPollTimer);
    sysPollTimer = null;
  }

  // Polling Kurs FX hanya saat tab Kalkulator aktif
  if (activeTab === 'calc') {
    if (!fxState.rate || (Date.now() - (fxState.fetched || 0) > 60000)) {
      refreshFXRate();
    }
    if (!fxState.timer) fxState.timer = setInterval(refreshFXRate, 60000);
  } else if (fxState.timer) {
    clearInterval(fxState.timer);
    fxState.timer = null;
  }

  if (activeTab === 'settings') {
    window.kacaAPI.getLoginItem().then(on => {
      document.getElementById('setLoginToggle').checked = Boolean(on);
    });
  }
}

// ------------------------------------------------------------
//  Keyboard Shortcuts Global di HubPanel
// ------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (document.getElementById('taskDetailOverlay').classList.contains('open')) {
      document.getElementById('taskDetailOverlay').classList.remove('open');
      return;
    }
    if (document.getElementById('projectEditorOverlay').classList.contains('open')) {
      document.getElementById('projectEditorOverlay').classList.remove('open');
      return;
    }
    window.kacaAPI.closeHub();
    return;
  }

  // Alt + Panah Kiri / Kanan untuk pindah halaman
  if (e.altKey && e.key === 'ArrowLeft') {
    e.preventDefault();
    stepTab(-1);
    return;
  }
  if (e.altKey && e.key === 'ArrowRight') {
    e.preventDefault();
    stepTab(1);
    return;
  }

  const tag = (document.activeElement?.tagName || '').toLowerCase();
  const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';

  // Ctrl+S di halaman Catatan
  if (activeTab === 'notes' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    window.kacaAPI.saveStorage('notes.json', notesList);
    flashNoteFeedback('Tersimpan ✓');
    return;
  }

  // Ctrl+V di halaman Rak Gambar
  if (activeTab === 'shelf' && !isTyping && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
    e.preventDefault();
    pasteToShelf();
    return;
  }

  // Ketik langsung di halaman Kalkulator
  if (activeTab === 'calc' && !isTyping) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      const v = calcCurrentValue();
      if (v !== null) {
        const conv = calcConvert(v);
        const s = (calcState.mode !== 'plain' && conv !== null)
          ? fxFormat(conv, calcState.to)
          : IDFormat.string(v);
        navigator.clipboard.writeText(s);
        flashCalcNotice('Disalin ' + s);
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      navigator.clipboard.readText().then(t => {
        const v = IDFormat.parseClipboard(t);
        if (v !== null) {
          calcStartFreshIfNeeded();
          calcState.input = IDFormat.raw(v);
          calcState.inputPct = false;
          renderCalcTab();
        } else {
          flashCalcNotice('Tidak ada angka untuk ditempel');
        }
      });
      return;
    }
    let keyId = null;
    if (e.key === 'Enter' || e.key === '=') keyId = 'eq';
    else if (e.key === 'Backspace') keyId = 'back';
    else if (e.key === 'Delete' || e.key.toLowerCase() === 'c') keyId = 'clear';
    else if (/^[0-9]$/.test(e.key)) keyId = e.key;
    else if (e.key === ',' || e.key === '.') keyId = ',';
    else if (e.key === '+') keyId = 'add';
    else if (e.key === '-') keyId = 'sub';
    else if (e.key === '*' || e.key.toLowerCase() === 'x') keyId = 'mul';
    else if (e.key === '/' || e.key === ':') keyId = 'div';
    else if (e.key === '%') keyId = 'pct';

    if (keyId) {
      e.preventDefault();
      calcPress(keyId);
      const btn = document.querySelector(`[data-ckey="${keyId}"]`);
      if (btn) {
        btn.classList.add('pulsing');
        setTimeout(() => btn.classList.remove('pulsing'), 130);
      }
    }
  }
});

// ------------------------------------------------------------
//  Persiapan Tampilan Hub Sebelum Genie Overlay Mengambil Snapshot
// ------------------------------------------------------------
window.kacaAPI.onHubPrepareOpen(({ tab, expanded, useGenie, reqId }) => {
  activeTab = tab || activeTab;
  if (Array.isArray(expanded)) expandedTabs = new Set(expanded);
  hubCard.style.opacity = '1';
  capsuleAnimPhase = useGenie ? 'open' : 'closing';
  updatePagerLayout(true);

  if (reqId) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.kacaAPI.hubPrepared(reqId);
      });
    });
  }
});

window.kacaAPI.onHubOpen(({ tab, expanded }) => {
  activeTab = tab || activeTab;
  if (Array.isArray(expanded)) expandedTabs = new Set(expanded);
  hubCard.style.opacity = '1';
  capsuleAnimPhase = 'open';
  updatePagerLayout(false);
});

window.kacaAPI.onHubClose((d) => {
  flushNotesSave();
  if (d && d.useGenie) {
    hubCard.style.opacity = '0';
  }
  capsuleAnimPhase = 'closing';
  applyQuickCapsuleLayout(false);
});

window.kacaAPI.onHubLayoutMeta((d) => {
  if (d && typeof d.viewH === 'number') {
    hubLayout = {
      growsUp: Boolean(d.growsUp),
      anchorTop: Number(d.anchorTopLocal) || 6,
      anchorBottom: Number(d.anchorBottomLocal) || 600,
      viewH: Number(d.viewH),
      cardLeftLocal: Number(d.cardLeftLocal) || 0,
      capsule: d.capsule || { enabled: false, xLocal: 0, yLocal: 0, width: 96, height: 160, growsUp: Boolean(d.growsUp) }
    };
    applyCardGeometry(Boolean(d.instant));
  }
});

window.kacaAPI.onHubSwitchTab((tabId) => {
  goToTab(tabId);
});

window.kacaAPI.onMenuTogglePomo(() => pomoToggle());
window.kacaAPI.onMenuStopAmbient(() => {
  ambientState.current = null;
  audioEngine.stop();
  renderAmbientUI();
});

// ------------------------------------------------------------
//  Inisialisasi Data Awal
// ------------------------------------------------------------
async function bootstrap() {
  prefs = await window.kacaAPI.getPrefs();
  applyThemeFromPrefs();

  activeTab = prefs['hub.page'] || 'tasks';
  calcState.mode = (prefs['calc.mode'] || 'plain') === 'plain' ? 'plain' : 'fx';
  calcState.from = CURRENCIES[prefs['calc.from']] ? prefs['calc.from'] : 'USD';
  calcState.to = CURRENCIES[prefs['calc.to']] ? prefs['calc.to'] : 'IDR';
  ambientState.volume = Number(prefs['amb.volume']) || 0.5;
  document.getElementById('ambientVolSlider').value = ambientState.volume;

  if (prefs['fx.rate'] > 0 && (prefs['fx.pair'] || 'USDIDR') === calcState.from + calcState.to) {
    fxState.rate = prefs['fx.rate'];
    fxState.updated = prefs['fx.time'];
    fxState.source = prefs['fx.source'] || '';
    fxState.live = Boolean(prefs['fx.live']);
  }

  const todayKey = AppCal.dayKey();
  pomoState.sessionsToday = (prefs['pomo.day'] === todayKey) ? (Number(prefs['pomo.count']) || 0) : 0;
  pomoState.remaining = pomoDuration('focus');

  // Load JSON stores
  const savedProjects = await window.kacaAPI.loadStorage('projects.json', null);
  todoProjects = savedProjects || [
    { id: 'proj-work', name: 'Kerja', colorIndex: 0, icon: '💼' },
    { id: 'proj-home', name: 'Pribadi', colorIndex: 3, icon: '🏠' }
  ];

  const savedTodos = await window.kacaAPI.loadStorage('todos.json', null);
  todoItems = savedTodos || [
    {
      id: 't-1',
      title: 'Klik Kina untuk membuka panel widget',
      done: false,
      priority: 2,
      projectID: null,
      due: AppCal.startOfDay().toISOString(),
      hasTime: false,
      notes: '',
      created: new Date().toISOString()
    },
    {
      id: 't-2',
      title: 'Coba ketik: Rapat klien besok jam 10 !tinggi #kerja',
      done: false,
      priority: 3,
      projectID: todoProjects[0]?.id || null,
      due: null,
      hasTime: false,
      notes: '',
      created: new Date().toISOString()
    },
    {
      id: 't-3',
      title: 'Seret robot ke mana saja di layar',
      done: false,
      priority: 1,
      projectID: null,
      due: null,
      hasTime: false,
      notes: '',
      created: new Date().toISOString()
    }
  ];

  const savedNotes = await window.kacaAPI.loadStorage('notes.json', null);
  notesList = (savedNotes && savedNotes.length) ? savedNotes : [
    { id: 'note-1', name: 'Catatan hari ini', text: 'Tulis apa saja di sini — tersimpan otomatis.', updated: new Date().toISOString() }
  ];
  selectedNoteId = notesList[0].id;

  calcState.history = await window.kacaAPI.loadStorage('calc-history.json', []);
  localEvents = await window.kacaAPI.loadStorage('events.json', []);
  icalFeeds = await window.kacaAPI.loadStorage('ical-feeds.json', []);
  const initMedia = await window.kacaAPI.getMediaState();
  if (initMedia) mediaState = Object.assign(mediaState, initMedia);
  const initCtrl = await window.kacaAPI.getControlState();
  if (initCtrl) ctrlState = Object.assign(ctrlState, initCtrl);

  renderControlTab();
  renderMusicUI();
  renderPomoUI();
  renderTasksTab();
  renderNotesTab();
  renderCalcTab();
  renderCalendarTab();
  refreshShelf();
  renderSettingsTab();
  updatePagerLayout();
}

window.kacaAPI.onPrefsUpdated((newPrefs) => {
  prefs = newPrefs;
  applyThemeFromPrefs();
  renderSettingsTab();
});

bootstrap();

// Geser angka kalkulator dengan roda mouse atau tarik
(() => {
  const area = document.getElementById('calcDisplayArea');
  let drag = null;
  area.addEventListener('wheel', (e) => {
    const el = e.target.closest('.calc-scroll');
    if (!el) return;
    e.preventDefault();
    el.scrollLeft += e.deltaX || e.deltaY;
  }, { passive: false });
  area.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.calc-scroll');
    drag = el ? { el, x: e.clientX, left: el.scrollLeft, moved: false } : null;
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag || !e.buttons) return;
    if (Math.abs(e.clientX - drag.x) > 3) drag.moved = true;
    drag.el.scrollLeft = drag.left - (e.clientX - drag.x);
  });
  // Selesai menarik jangan dianggap klik salin
  area.addEventListener('click', (e) => {
    if (drag && drag.moved) e.stopPropagation();
    drag = null;
  }, true);
})();

// Mode pelangi di Hub
(() => {
  const toggle = document.getElementById('setRgbToggle');
  const speed = document.getElementById('setRgbSpeed');
  const boxes = [...document.querySelectorAll('[data-rgbtarget]')];
  let timer = null;
  let sig = '';

  function paint() {
    const c = KinaRGB.settings(prefs);
    if (document.hidden || !c.targets.includes('widget')) return;
    const color = KinaRGB.color(c.period, 55);
    const root = document.documentElement.style;
    root.setProperty('--accent', intToHex(color));
    root.setProperty('--accent-soft', lighterColor(color));
    root.setProperty('--on-accent', isLightHex(color) ? '#111113' : '#FFFFFF');
  }

  function sync() {
    const c = KinaRGB.settings(prefs);
    toggle.checked = c.on;
    boxes.forEach((b) => { b.checked = c.targets.includes(b.dataset.rgbtarget); });
    speed.value = String(32 - c.period); // geser ke kanan = lebih cepat
    document.getElementById('rgbSpeedText').textContent = `Kecepatan: ${c.period} detik per putaran`;
    const next = `${c.on}|${c.targets}`;
    if (next !== sig) {
      sig = next;
      applyThemeFromPrefs();
    }
    clearInterval(timer);
    if (c.on) timer = setInterval(paint, 80);
  }

  async function save(key, value) {
    prefs = await window.kacaAPI.setPref(key, value);
    sync();
  }
  toggle.addEventListener('change', () => save('rgb.on', toggle.checked));
  speed.addEventListener('change', () => save('rgb.period', 32 - Number(speed.value)));
  boxes.forEach((b) => b.addEventListener('change', () => save('rgb.targets', boxes.filter((x) => x.checked).map((x) => x.dataset.rgbtarget))));
  window.kacaAPI.onPrefsUpdated((p) => { prefs = p; sync(); });
  window.kacaAPI.getPrefs().then((p) => { prefs = p; sync(); });
})();

// Waktu lepas jendela genie
(() => {
  const sel = document.getElementById('setGenieIdle');
  const show = (p) => { sel.value = String(p['genie.idleSec'] || 60); };
  sel.addEventListener('change', async () => { prefs = await window.kacaAPI.setPref('genie.idleSec', Number(sel.value)); });
  window.kacaAPI.onPrefsUpdated(show);
  window.kacaAPI.getPrefs().then(show);
})();

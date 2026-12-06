// ------------------------------------------------------------
//  MascotView Controller — Kina Neko (Mulut Kucing, Kumis, 2 Paw,
//  Idle Garuk-Garuk, Proyeksi Hologram Mata, Headphone, & Interaksi 9 Menu)
// ------------------------------------------------------------
const stage = document.getElementById('stage');
const jumpLayer = document.getElementById('jumpLayer');
const squishLayer = document.getElementById('squishLayer');
const visorGroup = document.getElementById('visorGroup');
const mouthPath = document.getElementById('mouthPath');
const catTongue = document.getElementById('catTongue');
const catWhiskers = document.getElementById('catWhiskers');
const pawLeft = document.getElementById('pawLeft');
const pawRight = document.getElementById('pawRight');
const shineBar = document.getElementById('shineBar');
const glintLine = document.getElementById('glintLine');
const badgeEl = document.getElementById('badge');
const actionPropBadge = document.getElementById('actionPropBadge');

const vectorMascot = document.getElementById('vectorMascot');
const antennaGroup = document.getElementById('antennaGroup');
const nekoEars = document.getElementById('nekoEars');
const kinaEyes = document.getElementById('kinaEyes');
const eyesNormal = document.getElementById('eyesNormal');
const eyesExpressive = document.getElementById('eyesExpressive');
const expEyeL = document.getElementById('expEyeL');
const expEyeR = document.getElementById('expEyeR');
const pupilL = document.getElementById('pupilL');
const pupilR = document.getElementById('pupilR');
const sysScanLine = document.getElementById('sysScanLine');

const propHeadphones = document.getElementById('propHeadphones');
const propHeadband = document.getElementById('propHeadband');
const propMug = document.getElementById('propMug');
const propUmbrella = document.getElementById('propUmbrella');
const propCrown = document.getElementById('propCrown');
const propSleepCap = document.getElementById('propSleepCap');
const propGrenade = document.getElementById('propGrenade');
const smokeOverlaySvg = document.getElementById('smokeOverlaySvg');
const bobLayer = document.getElementById('bobLayer');
const shadowEl = document.getElementById('shadow');

const bodyRimIdle = document.getElementById('bodyRimIdle');
const pomoRingSvg = document.getElementById('pomoRingSvg');
const bodyRimProgress = document.getElementById('bodyRimProgress');

const customContainer = document.getElementById('customContainer');
const customImg = document.getElementById('customImg');
const customVideo = document.getElementById('customVideo');

let isOpen = false;
let opensToRight = true;
let mascotMode = 'kina';
let isSleeping = false;
let headphonesOn = false;
let pendingBadgeText = null;
let pendingBadgeTint = null;
let transientUntil = 0;
let propTimer = null;
let eyeTimer = null;
let typeTimer = null;

function intToHexColor(num) {
  const n = (Number(num) || 0x22D3EE) & 0xFFFFFF;
  return '#' + n.toString(16).padStart(6, '0').toUpperCase();
}

function mixHex(num, targetRgb, frac) {
  const n = (Number(num) || 0x22D3EE) & 0xFFFFFF;
  const r = Math.round(((n >> 16) & 0xFF) * (1 - frac) + targetRgb[0] * frac);
  const g = Math.round(((n >> 8) & 0xFF) * (1 - frac) + targetRgb[1] * frac);
  const b = Math.round((n & 0xFF) * (1 - frac) + targetRgb[2] * frac);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase();
}

function setRobotAndBodyColors(accentInt, bodyInt) {
  const hex = intToHexColor(accentInt);
  const light = mixHex(accentInt, [255, 255, 255], 0.35);
  document.documentElement.style.setProperty('--robot-color', hex);
  document.documentElement.style.setProperty('--robot-light', light);
  document.getElementById('vtStop0')?.setAttribute('stop-color', hex);
  document.getElementById('vtStop1')?.setAttribute('stop-color', hex);
  document.getElementById('shineMid')?.setAttribute('stop-color', light);
  badgeEl.style.borderColor = hex + '73';

  // Warna Badan Keseluruhan (Gradasi 3D otomatis dari warna yang dipilih Player)
  const bVal = (bodyInt !== undefined && bodyInt !== null) ? bodyInt : 0x2B3548;
  const topStop = mixHex(bVal, [255, 255, 255], 0.16);
  const botStop = mixHex(bVal, [8, 12, 20], 0.52);
  document.getElementById('bodyStop0')?.setAttribute('stop-color', topStop);
  document.getElementById('bodyStop1')?.setAttribute('stop-color', botStop);
}

let currentAnimSpeed = 0.85;

function applyMascotPrefs(prefs) {
  if (!prefs) return;
  const s = Number(prefs['mascot.scale']) || 1.0;
  currentAnimSpeed = Math.max(0.4, Math.min(1.6, Number(prefs['mascot.animSpeed']) || 0.85));
  stage.style.setProperty('--cur-scale', String(s));
  stage.style.setProperty('--anim-speed', String(currentAnimSpeed));
  stage.style.transform = `scale(${s})`;
  setRobotAndBodyColors(prefs['theme.robot'] || 0x22D3EE, prefs['theme.body'] ?? 0x2B3548);

  mascotMode = prefs['mascot.mode'] || 'kina';
  if (mascotMode === 'custom' && prefs['mascot.customPath']) {
    vectorMascot.style.display = 'none';
    customContainer.style.display = 'flex';
    const fileUrl = 'file:///' + prefs['mascot.customPath'].replace(/\\/g, '/') + '?t=' + Date.now();
    if (prefs['mascot.customType'] === 'video') {
      customImg.style.display = 'none';
      customVideo.style.display = 'block';
      if (customVideo.src !== fileUrl) customVideo.src = fileUrl;
    } else {
      customVideo.style.display = 'none';
      customImg.style.display = 'block';
      customImg.src = fileUrl;
    }
  } else {
    customContainer.style.display = 'none';
    vectorMascot.style.display = 'block';
    const isKina = mascotMode !== 'robot';
    antennaGroup.style.display = isKina ? 'none' : 'block';
    nekoEars.style.display = isKina ? 'block' : 'none';
    kinaEyes.style.display = isKina ? 'block' : 'none';
    catWhiskers.style.display = isKina ? 'block' : 'none';
    pawLeft.style.display = isKina ? '' : 'none';
    pawRight.style.display = isKina ? '' : 'none';
    setMouth(isOpen, isOpen);
  }
}

// ------------------------------------------------------------
//  Mulut Kucing (ω) & Ekspresi Mata
// ------------------------------------------------------------
function setMouth(happy, openSlightly = false) {
  const isKina = mascotMode !== 'robot';
  if (isKina) {
    // Bentuk mulut kucing klasik dua lengkungan (ω)
    mouthPath.setAttribute('d', happy
      ? 'M 47 75 Q 51.5 80.2 56 75.8 Q 60.5 80.2 65 75'
      : 'M 48 75.5 Q 52 79.5 56 76 Q 60 79.5 64 75.5');
    catTongue.style.display = openSlightly ? 'block' : 'none';
  } else {
    catTongue.style.display = 'none';
    mouthPath.setAttribute('d', happy
      ? 'M 46 74 Q 56 83 66 74'
      : 'M 48 76 Q 56 80.5 65 73.5');
  }
}

function showExpressiveEyes(type, durationMs = 1300) {
  if (eyeTimer) clearTimeout(eyeTimer);
  eyesNormal.style.display = 'none';
  eyesExpressive.style.display = 'block';

  if (type === 'happy') {
    // ^ ω ^
    expEyeL.setAttribute('d', 'M 37 55 Q 42 48 47 55');
    expEyeR.setAttribute('d', 'M 65 55 Q 70 48 75 55');
  } else if (type === 'winkR') {
    // ● ω < (saat garuk-garuk atau hormat)
    expEyeL.setAttribute('d', 'M 38 54 Q 42 50 46 54');
    expEyeR.setAttribute('d', 'M 74 50 L 66 54 L 74 58');
  } else if (type === 'sleep') {
    // ︶ ω ︶
    expEyeL.setAttribute('d', 'M 37 53 Q 42 58 47 53');
    expEyeR.setAttribute('d', 'M 65 53 Q 70 58 75 53');
  } else if (type === 'dizzy') {
    // > ω <
    expEyeL.setAttribute('d', 'M 38 50 L 46 54 L 38 58');
    expEyeR.setAttribute('d', 'M 74 50 L 66 54 L 74 58');
  }

  if (durationMs > 0) {
    eyeTimer = setTimeout(() => {
      if (!isSleeping) {
        eyesExpressive.style.display = 'none';
        eyesNormal.style.display = 'block';
      }
    }, durationMs);
  }
}

function showFloatingProp(emoji, durationMs = 1500) {
  if (propTimer) {
    clearTimeout(propTimer);
    propTimer = null;
  }
  actionPropBadge.textContent = emoji;
  actionPropBadge.classList.add('show');
  if (durationMs > 0) {
    propTimer = setTimeout(() => {
      actionPropBadge.classList.remove('show');
      propTimer = null;
    }, durationMs);
  }
}

function clearFloatingProp() {
  if (propTimer) {
    clearTimeout(propTimer);
    propTimer = null;
  }
  actionPropBadge.classList.remove('show');
}

function setAgyBadge(text) {
  transientUntil = Infinity;
  applyBadge(text, null);
}

function clearAgyBadge() {
  transientUntil = 0;
  applyBadge(pendingBadgeText, pendingBadgeTint);
}

const AGY_CLASSES = ['agy-thinking', 'agy-typing', 'agy-detective', 'agy-coffee', 'agy-attention'];
let pomoMugWanted = false;

function hasActiveAgyClass() {
  return AGY_CLASSES.some(c => stage.classList.contains(c));
}

function applyAgyState(payload) {
  if (isSleeping) return;
  const mode = (payload && payload.mode) || 'idle';
  AGY_CLASSES.forEach(c => stage.classList.remove(c));
  propMug.style.display = pomoMugWanted ? 'block' : 'none';

  switch (mode) {
    case 'thinking':
      stage.classList.add('agy-thinking');
      showFloatingProp('💭', 0);
      setAgyBadge('Mikir…');
      break;
    case 'typing':
      stage.classList.add('agy-typing');
      showFloatingProp('⌨️', 0);
      setAgyBadge('Ngetik…');
      sweepShine();
      break;
    case 'detective':
      stage.classList.add('agy-detective');
      showFloatingProp('🔍', 0);
      setAgyBadge('Baca file…');
      break;
    case 'busy':
      stage.classList.add('agy-typing');
      showFloatingProp('⚙️', 0);
      setAgyBadge('Jalanin perintah…');
      break;
    case 'coffee':
      stage.classList.add('agy-coffee');
      propMug.style.display = 'block';
      showFloatingProp('☕', 0);
      setAgyBadge('Proses lama ☕');
      break;
    case 'attention':
      stage.classList.add('agy-attention');
      showExpressiveEyes('dizzy', 1200);
      showFloatingProp('❓', 0);
      setAgyBadge('Cek Antigravity ya?');
      break;
    case 'done':
      clearFloatingProp();
      celebrate();
      showExpressiveEyes('happy', 1600);
      pawRight.classList.add('saluting');
      setTimeout(() => pawRight.classList.remove('saluting'), 1300);
      showFloatingProp('✨', 1500);
      clearAgyBadge();
      flashBadge('Siap, Player! 😸', 3);
      break;
    case 'error':
      clearFloatingProp();
      jumpLayer.classList.remove('shaking');
      void jumpLayer.offsetWidth;
      jumpLayer.classList.add('shaking');
      showExpressiveEyes('dizzy', 1500);
      showFloatingProp('❗', 2500);
      clearAgyBadge();
      flashBadge('Ada error 🙀', 3.5);
      break;
    case 'cancel':
      clearFloatingProp();
      clearAgyBadge();
      flashBadge('Oke, dibatalin 😿', 2);
      break;
    default:
      clearFloatingProp();
      clearAgyBadge();
      break;
  }
}

// ------------------------------------------------------------
//  Idle Animasi Garuk-Garuk Badan oleh Paw Kanan (Tiap ~10 Detik)
// ------------------------------------------------------------
setInterval(() => {
  if (isSleeping || isOpen || isDown || headphonesOn || hasActiveAgyClass()) return;
  if (pawRight.classList.contains('scratching') || pawRight.classList.contains('reaching-hp')) return;
  pawRight.classList.add('scratching');
  showExpressiveEyes('winkR', 1300);
  setTimeout(() => {
    pawRight.classList.remove('scratching');
  }, 1400);
}, 10500);

// ------------------------------------------------------------
//  Pose Saat Panel Buka / Tutup (Tanpa Sinar Hologram)
// ------------------------------------------------------------
function setOpenState(open, toRight) {
  isOpen = open;
  opensToRight = toRight;
  stage.classList.toggle('panel-open', Boolean(open));

  if (open) {
    visorGroup.style.transform = `translate(${toRight ? 1.8 : -1.8}px, -1.0px)`;
  } else {
    visorGroup.style.transform = 'translate(0px, 0px)';
  }
  setMouth(open, open);
}

// ------------------------------------------------------------
//  Animasi Pasang / Lepas Headphone & Variasi Joget Musik Berkala
// ------------------------------------------------------------
let musicStopTimer = null;
let musicVibeTimer = null;
let musicVibeClearTimer = null;
let musicVibeLiftTimer = null;
let musicVibeLowerTimer = null;
let musicVibeStep = 0;

function clearMusicVibes(immediate = false) {
  if (musicVibeClearTimer) { clearTimeout(musicVibeClearTimer); musicVibeClearTimer = null; }
  if (musicVibeLiftTimer) { clearTimeout(musicVibeLiftTimer); musicVibeLiftTimer = null; }
  if (musicVibeLowerTimer) { clearTimeout(musicVibeLowerTimer); musicVibeLowerTimer = null; }
  stage.classList.remove('music-sway', 'music-headbang');
  pawLeft.classList.remove('paw-dance-l', 'paw-headbang-l');
  pawRight.classList.remove('paw-dance-r', 'paw-headbang-r');
  if (immediate) {
    pawLeft.classList.remove('paw-hp-hold');
    pawRight.classList.remove('paw-hp-hold');
  } else {
    // Turunkan paw mulus kembali ke sisi badan lewat CSS transition
    musicVibeLowerTimer = setTimeout(() => {
      musicVibeLowerTimer = null;
      pawLeft.classList.remove('paw-hp-hold');
      pawRight.classList.remove('paw-hp-hold');
    }, 18);
  }
}

function scheduleNextMusicVibe() {
  if (musicVibeTimer) {
    clearTimeout(musicVibeTimer);
    musicVibeTimer = null;
  }
  if (!stage.classList.contains('music-grooving')) return;
  const spd = Math.max(0.4, Math.min(1.6, Number(currentAnimSpeed) || 0.85));
  const delay = Math.round((4600 + Math.floor(Math.random() * 2600)) / spd);
  musicVibeTimer = setTimeout(() => {
    musicVibeTimer = null;
    if (!stage.classList.contains('music-grooving')) return;
    if (!isSleeping && !isDown && !hasActiveAgyClass()) {
      clearMusicVibes(true);
      const curSpd = Math.max(0.4, Math.min(1.6, Number(currentAnimSpeed) || 0.85));
      const mode = musicVibeStep % 3;
      musicVibeStep++;
      if (mode === 0) {
        // Mata n n (^ w ^) + goyang kiri-kanan santai (2 siklus x 1550ms -> balik 0,0 tanpa snap)
        const dur = Math.round(3100 / curSpd);
        showExpressiveEyes('happy', dur);
        stage.classList.add('music-sway');
        musicVibeClearTimer = setTimeout(() => clearMusicVibes(false), dur);
      } else if (mode === 1) {
        // Angkat paw mulus ke headphone, lalu headbang santai (3 x 1120ms), lalu turunkan mulus
        const liftMs = Math.round(380 / curSpd);
        const loopMs = Math.round(3360 / curSpd);
        showExpressiveEyes('sleep', liftMs + loopMs);
        pawLeft.classList.add('paw-hp-hold');
        pawRight.classList.add('paw-hp-hold');
        musicVibeLiftTimer = setTimeout(() => {
          musicVibeLiftTimer = null;
          if (!stage.classList.contains('music-grooving')) return;
          stage.classList.add('music-headbang');
          pawLeft.classList.add('paw-headbang-l');
          pawRight.classList.add('paw-headbang-r');
        }, liftMs);
        musicVibeClearTimer = setTimeout(() => clearMusicVibes(false), liftMs + loopMs);
      } else {
        // Mata n n + paw naik-turun lembut (3 siklus x 1150ms -> balik 0,0 tanpa snap)
        const dur = Math.round(3450 / curSpd);
        showExpressiveEyes('happy', dur);
        stage.classList.add('music-sway');
        pawLeft.classList.add('paw-dance-l');
        pawRight.classList.add('paw-dance-r');
        musicVibeClearTimer = setTimeout(() => clearMusicVibes(false), dur);
      }
    }
    scheduleNextMusicVibe();
  }, delay);
}

function setMusicState(playing, ambientOn, rainOn) {
  const anyAudio = Boolean(playing || ambientOn);
  stage.classList.toggle('music-on', anyAudio);
  stage.classList.toggle('music-grooving', Boolean(playing));
  propUmbrella.style.display = rainOn ? 'block' : 'none';

  if (playing) {
    if (musicStopTimer) {
      clearTimeout(musicStopTimer);
      musicStopTimer = null;
    }
    if (!musicVibeTimer) {
      scheduleNextMusicVibe();
    }
    // Pasang headphone hanya sekali saat musik baru mulai; jangan lepas-pasang saat ganti lagu
    if (!headphonesOn) {
      headphonesOn = true;
      pawRight.classList.remove('reaching-hp');
      pawLeft.classList.remove('reaching-hp');
      propHeadphones.classList.remove('putting-on');
      void pawRight.offsetWidth;
      propHeadphones.style.display = 'block';
      pawRight.classList.add('reaching-hp');
      pawLeft.classList.add('reaching-hp');
      propHeadphones.classList.add('putting-on');
      showExpressiveEyes('happy', 1400);
      setTimeout(() => {
        pawRight.classList.remove('reaching-hp');
        pawLeft.classList.remove('reaching-hp');
      }, 1500);
    }
  } else {
    if (musicVibeTimer) {
      clearTimeout(musicVibeTimer);
      musicVibeTimer = null;
    }
    clearMusicVibes();
    // Tunggu 2.4 detik sebelum lepas headphone agar transisi ganti lagu tidak lepas-pasang
    if (headphonesOn && !musicStopTimer) {
      musicStopTimer = setTimeout(() => {
        musicStopTimer = null;
        if (stage.classList.contains('music-grooving') || !headphonesOn) return;
        headphonesOn = false;
        pawRight.classList.add('reaching-hp');
        setTimeout(() => {
          if (!headphonesOn) {
            propHeadphones.style.display = 'none';
            propHeadphones.classList.remove('putting-on');
          }
        }, 550);
        setTimeout(() => {
          pawRight.classList.remove('reaching-hp');
        }, 1200);
      }, 2400);
    }
  }
}

// ------------------------------------------------------------
//  Katalog Reaksi Kontekstual 9 Menu (1-2 Detik)
// ------------------------------------------------------------
function triggerMenuAction(payload) {
  if (!payload || isSleeping) return;
  const type = payload.type;

  switch (type) {
    case 'task_done':
      // Centang tugas selesai: lompat + mata bahagia + paw jempol/bintang
      celebrate();
      showExpressiveEyes('happy', 1400);
      showFloatingProp('🐾✨', 1500);
      break;

    case 'task_all_done':
      // Semua tugas hari ini beres: mahkota emas
      celebrate();
      propCrown.style.display = 'block';
      showFloatingProp('👑🎉', 2800);
      setTimeout(() => { propCrown.style.display = 'none'; }, 3200);
      break;

    case 'task_typing':
      // Mata melirik kiri-kanan mengikuti ketikan
      const shift = (Date.now() % 2 === 0) ? 1.5 : -1.5;
      pupilL.setAttribute('cx', String(40.8 + shift));
      pupilR.setAttribute('cx', String(68.8 + shift));
      if (typeTimer) clearTimeout(typeTimer);
      typeTimer = setTimeout(() => {
        pupilL.setAttribute('cx', '40.8');
        pupilR.setAttribute('cx', '68.8');
      }, 600);
      break;

    case 'note_typing':
      // Kedua paw mengetik cepat di udara
      stage.classList.add('typing-notes');
      if (typeTimer) clearTimeout(typeTimer);
      typeTimer = setTimeout(() => {
        stage.classList.remove('typing-notes');
      }, 750);
      break;

    case 'note_saved':
      // Hormat (salute) + kedip mata
      pawRight.classList.add('saluting');
      showExpressiveEyes('winkR', 1200);
      showFloatingProp('💾✓', 1300);
      setTimeout(() => pawRight.classList.remove('saluting'), 1200);
      break;

    case 'note_delete_warn':
      // Kaget + kedua paw tutup mulut
      stage.classList.add('shock-delete');
      showFloatingProp('🙀❗', 1600);
      setTimeout(() => stage.classList.remove('shock-delete'), 1600);
      break;

    case 'calc_key':
      // Mengetuk hitung
      squish();
      showFloatingProp(payload.symbol || '🧮', 700);
      break;

    case 'calc_eq':
      // Hasil '=' -> Lampu ide menyala
      squish();
      showExpressiveEyes('happy', 1100);
      showFloatingProp('💡✨', 1400);
      break;

    case 'calc_err':
      // Bagi 0 -> Mata pusing + geleng kepala
      jumpLayer.classList.remove('shaking');
      void jumpLayer.offsetWidth;
      jumpLayer.classList.add('shaking');
      showExpressiveEyes('dizzy', 1500);
      showFloatingProp('🌀❓', 1500);
      break;

    case 'cal_inspect':
      // Cek tanggal -> Kaca pembesar
      showFloatingProp('🔍📅', 1300);
      break;

    case 'cal_saved':
      // Simpan acara -> Lonceng berbunyi
      celebrate();
      showFloatingProp('🔔✨', 1500);
      break;

    case 'shelf_drag':
      // Siap menangkap gambar
      stage.classList.toggle('shelf-catching', Boolean(payload.active));
      setMouth(true, Boolean(payload.active));
      break;

    case 'shelf_drop':
      // Memeluk gambar yang masuk
      stage.classList.remove('shelf-catching');
      stage.classList.add('shelf-hugging');
      squish();
      showExpressiveEyes('happy', 1300);
      showFloatingProp('🖼💖', 1400);
      setTimeout(() => stage.classList.remove('shelf-hugging'), 1300);
      break;

    case 'sys_scan':
      // Garis laser scanner di visor saat buka tab Sistem
      sysScanLine.style.display = 'block';
      sysScanLine.animate(
        [{ transform: 'translateY(0px)' }, { transform: 'translateY(18px)' }, { transform: 'translateY(0px)' }],
        { duration: 1200, easing: 'ease-in-out' }
      );
      setTimeout(() => { sysScanLine.style.display = 'none'; }, 1250);
      break;

    case 'sys_hot':
      // CPU panas -> Elap keringat
      showFloatingProp('💦🌡', 1600);
      break;

    case 'set_color':
      // Sapuan kuas cat + kilau warna baru
      squish();
      showExpressiveEyes('happy', 1200);
      showFloatingProp('🖌✨', 1300);
      break;

    case 'set_scale':
      // Stretching halus ganti ukuran tanpa keluar frame
      showExpressiveEyes('happy', 900);
      showFloatingProp('🐾↕', 1100);
      break;

    case 'ctrl_bright_high':
      // Kecerahan tinggi -> kacamata hitam keren
      showExpressiveEyes('happy', 1100);
      showFloatingProp('😎☀️', 1200);
      break;

    case 'ctrl_bright_low':
      // Kecerahan rendah -> mode redup nyaman
      showFloatingProp('🌙✨', 1200);
      break;

    case 'ctrl_vol':
      // Geser volume -> telinga goyang & speaker
      squish();
      showFloatingProp('🔊🐾', 900);
      break;

    case 'ctrl_radio':
      // Toggle Wi-Fi / Bluetooth -> pancaran sinyal
      squish();
      showFloatingProp('📡✨', 1300);
      break;
  }
}

// ------------------------------------------------------------
//  Animasi Ambil Topi Tidur & Stay Tidur di Layar (Tidak Menghilang!)
// ------------------------------------------------------------
function playSleepStartAnimation() {
  if (isSleeping) return;
  applyAgyState({ mode: 'idle' });
  isSleeping = true;
  stage.classList.remove('panel-open', 'music-grooving', 'sleeping-fade');

  // 1. Paw kanan merogoh ke balik badan & memasangkan Topi Tidur ke kepala
  pawRight.classList.remove('reaching-cap', 'scratching', 'reaching-hp');
  propSleepCap.classList.remove('putting-on-cap', 'taking-off-cap');
  void pawRight.offsetWidth;

  propSleepCap.style.display = 'block';
  pawRight.classList.add('reaching-cap');
  propSleepCap.classList.add('putting-on-cap');
  setMouth(false, false);

  // 2. Saat topi tidur mendarat di kepala (750ms), mata menutup & balon Zzz muncul
  setTimeout(() => {
    if (!isSleeping) return;
    showExpressiveEyes('sleep', 0);
    stage.classList.add('sleeping');
    flashBadge('Zzz… 💤', 3.0);
  }, 750);

  setTimeout(() => {
    pawRight.classList.remove('reaching-cap');
  }, 1400);
}

function playSleepWakeAnimation() {
  if (!isSleeping) return;
  isSleeping = false;
  stage.classList.remove('sleeping', 'sleeping-fade');

  // Paw kanan melepas Topi Tidur & menyimpannya kembali ke balik badan
  pawRight.classList.add('reaching-cap');
  propSleepCap.classList.remove('putting-on-cap');
  propSleepCap.classList.add('taking-off-cap');

  eyesExpressive.style.display = 'none';
  eyesNormal.style.display = 'block';
  showExpressiveEyes('happy', 1300);
  celebrate();
  flashBadge('Mrrreowh~ 😸', 3.2);

  setTimeout(() => {
    if (!isSleeping) {
      propSleepCap.style.display = 'none';
      propSleepCap.classList.remove('taking-off-cap');
    }
    pawRight.classList.remove('reaching-cap');
  }, 780);
}

function squish() {
  squishLayer.classList.remove('squishing');
  void squishLayer.offsetWidth;
  squishLayer.classList.add('squishing');
}

function celebrate() {
  jumpLayer.classList.remove('jumping');
  void jumpLayer.offsetWidth;
  jumpLayer.classList.add('jumping');
  setTimeout(() => squish(), 450);
  setMouth(true, true);
  setTimeout(() => setMouth(isOpen, isOpen), 2000);
}

function sweepShine() {
  if (isSleeping) return;
  shineBar.animate(
    [
      { transform: 'skewX(-25deg) translateX(0px)' },
      { transform: 'skewX(-25deg) translateX(155px)' }
    ],
    { duration: 620, easing: 'ease-in-out' }
  );
}
setInterval(sweepShine, 5500);

stage.addEventListener('mouseenter', () => {
  glintLine.setAttribute('opacity', '1.0');
  sweepShine();
});
stage.addEventListener('mouseleave', () => {
  glintLine.setAttribute('opacity', '0.8');
});

function setProgress(p, colorHex, pomoMode, pomoRunning) {
  if (typeof p === 'number' && p >= 0) {
    const clamped = Math.min(Math.max(p, 0.005), 1);
    bodyRimIdle.style.display = 'none';
    pomoRingSvg.style.display = 'block';
    bodyRimProgress.setAttribute('stroke', colorHex || '#FF453A');
    bodyRimProgress.style.color = colorHex || '#FF453A';
    bodyRimProgress.setAttribute('stroke-dashoffset', String(1 - clamped));

    propHeadband.style.display = (pomoRunning && pomoMode === 'focus') ? 'block' : 'none';
    pomoMugWanted = Boolean(pomoRunning && pomoMode !== 'focus');
    propMug.style.display = (pomoMugWanted || stage.classList.contains('agy-coffee')) ? 'block' : 'none';
  } else {
    pomoRingSvg.style.display = 'none';
    bodyRimIdle.style.display = 'block';
    propHeadband.style.display = 'none';
    pomoMugWanted = false;
    propMug.style.display = stage.classList.contains('agy-coffee') ? 'block' : 'none';
  }
}

function applyBadge(text, tint) {
  if (!text) {
    badgeEl.classList.remove('visible');
    return;
  }
  badgeEl.textContent = text;
  badgeEl.style.backgroundColor = tint || 'rgba(15, 23, 42, 0.92)';
  badgeEl.classList.add('visible');
}

function setBadge(text, tint = null) {
  pendingBadgeText = text;
  pendingBadgeTint = tint;
  if (Date.now() < transientUntil) return;
  applyBadge(text, tint);
}

function flashBadge(text, seconds = 3, tint = null) {
  transientUntil = Date.now() + seconds * 1000;
  applyBadge(text, tint);
  setTimeout(() => {
    if (Date.now() >= transientUntil) {
      applyBadge(pendingBadgeText, pendingBadgeTint);
    }
  }, seconds * 1000 + 50);
}

// ------------------------------------------------------------
//  Pointer Drag & Click (Win32 SetCapture + Main Process 1:1 Tracking)
// ------------------------------------------------------------
let isDown = false;
let activePointerId = null;

stage.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.kacaAPI.mascotContextMenu();
});

stage.addEventListener('pointerdown', (e) => {
  if (e.button === 2) {
    e.preventDefault();
    return;
  }
  if (e.button !== 0) return;
  isDown = true;
  activePointerId = e.pointerId;
  try {
    stage.setPointerCapture(e.pointerId);
  } catch {}
  window.kacaAPI.mascotDragStart();
});

function finishPointerDrag() {
  if (!isDown) return;
  isDown = false;
  if (activePointerId !== null) {
    try {
      if (stage.hasPointerCapture(activePointerId)) {
        stage.releasePointerCapture(activePointerId);
      }
    } catch {}
    activePointerId = null;
  }
  window.kacaAPI.mascotDragEnd();
}

stage.addEventListener('pointerup', (e) => {
  if (e.button !== 0) return;
  finishPointerDrag();
});

stage.addEventListener('pointercancel', finishPointerDrag);
stage.addEventListener('lostpointercapture', finishPointerDrag);
window.addEventListener('blur', finishPointerDrag);

// ------------------------------------------------------------
//  Bindings ke Main Process
// ------------------------------------------------------------
let lastMascotPrefSig = '';
window.kacaAPI.getPrefs().then((p) => {
  lastMascotPrefSig = `${p?.['mascot.mode']}|${p?.['theme.robot']}|${p?.['theme.body']}|${p?.['mascot.customPath']}`;
  applyMascotPrefs(p);
});
window.kacaAPI.onPrefsUpdated((prefs) => {
  const sig = `${prefs?.['mascot.mode']}|${prefs?.['theme.robot']}|${prefs?.['theme.body']}|${prefs?.['mascot.customPath']}`;
  applyMascotPrefs(prefs);
  if (sig !== lastMascotPrefSig) {
    lastMascotPrefSig = sig;
    squish();
  }
});
window.kacaAPI.onMascotCelebrate(() => celebrate());
window.kacaAPI.onMascotSquish(() => squish());
window.kacaAPI.onMascotFlashBadge(({ text, seconds, tint }) => flashBadge(text, seconds, tint));
window.kacaAPI.onMascotSetOpen(({ open, toRight }) => setOpenState(open, toRight));
let scaleAnimTimer = null;
window.kacaAPI.onMascotSetScale((payload) => {
  const isObj = payload && typeof payload === 'object';
  const s = Number(isObj ? payload.scale : payload) || 1.0;
  const animate = isObj ? Boolean(payload.animate) : false;
  stage.style.setProperty('--cur-scale', String(s));

  if (scaleAnimTimer) {
    clearTimeout(scaleAnimTimer);
    scaleAnimTimer = null;
  }
  if (animate) {
    stage.classList.add('scale-animating');
    void stage.offsetWidth;
    stage.style.transform = `scale(${s})`;
    scaleAnimTimer = setTimeout(() => {
      stage.classList.remove('scale-animating');
      scaleAnimTimer = null;
    }, 480);
  } else {
    stage.classList.remove('scale-animating');
    stage.style.transform = `scale(${s})`;
  }
});
window.kacaAPI.onMascotState((st) => {
  if ('badgeText' in st) setBadge(st.badgeText, st.badgeTint || null);
  if ('progress' in st) setProgress(st.progress, st.progressColor, st.pomoMode, st.pomoRunning);
  if ('musicPlaying' in st || 'ambientOn' in st) {
    setMusicState(Boolean(st.musicPlaying), Boolean(st.ambientOn), Boolean(st.rainOn));
  }
});
window.kacaAPI.onMascotAction((payload) => triggerMenuAction(payload));
let isExitingWithGrenade = false;
function playGrenadeExitAnimation() {
  if (isExitingWithGrenade) return;
  isExitingWithGrenade = true;
  isSleeping = false;
  stage.classList.remove('panel-open', 'music-grooving', 'sleeping', 'sleeping-fade');
  clearFloatingProp();

  // 1. Ekspresi fokus/nakal (> w <) sambil paw kanan mengambil granat & membantingnya ke lantai
  showExpressiveEyes('dizzy', 0);
  setMouth(true, true);
  pawRight.classList.remove('reaching-cap', 'scratching', 'reaching-hp', 'throwing-grenade');
  propGrenade.classList.remove('throwing-grenade');
  void pawRight.offsetWidth;

  pawRight.classList.add('throwing-grenade');
  propGrenade.classList.add('throwing-grenade');

  // 2. Saat granat menghantam lantai (580ms): getaran impact + ledakan kartun & kepulan asap tebal
  setTimeout(() => {
    stage.classList.add('grenade-impact');
    smokeOverlaySvg.classList.add('active');
  }, 580);

  // 3. Saat asap sedang paling tebal (740ms): Kina lenyap di balik kepulan asap, sementara asap memudar perlahan
  setTimeout(() => {
    bobLayer.classList.add('vanished-in-smoke');
    shadowEl.classList.add('vanished-in-smoke');
    badgeEl.classList.add('vanished-in-smoke');
  }, 740);
}

window.kacaAPI.onMascotSleepStart(() => playSleepStartAnimation());
window.kacaAPI.onMascotSleepWake(() => playSleepWakeAnimation());
window.kacaAPI.onMascotAgyState((payload) => applyAgyState(payload));
window.kacaAPI.onMascotGrenadeExit(() => playGrenadeExitAnimation());

// Mode pelangi di maskot; berhenti saat Kina tidur
(() => {
  let current = null;
  let timer = null;
  let asleep = false;

  function paint() {
    const c = KinaRGB.settings(current);
    const robot = c.targets.includes('robot') ? KinaRGB.color(c.period, 55) : (current['theme.robot'] || 0x22D3EE);
    const body = c.targets.includes('body') ? KinaRGB.color(c.period, 28) : (current['theme.body'] ?? 0x2B3548);
    setRobotAndBodyColors(robot, body);
  }
  function sync() {
    clearInterval(timer);
    if (!current) return;
    if (!asleep && KinaRGB.settings(current).on) timer = setInterval(paint, 100);
    else setRobotAndBodyColors(current['theme.robot'] || 0x22D3EE, current['theme.body'] ?? 0x2B3548);
  }
  window.kacaAPI.onPrefsUpdated((p) => { current = p; sync(); });
  window.kacaAPI.onMascotSleepStart(() => { asleep = true; sync(); });
  window.kacaAPI.onMascotSleepWake(() => { asleep = false; sync(); });
  window.kacaAPI.getPrefs().then((p) => { current = p; sync(); });
})();

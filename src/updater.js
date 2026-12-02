const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const { spawn } = require('child_process');

const DEFAULT_REPO = 'sikoteng1/Kina-Pet';
const USER_AGENT = 'Kina-Pet-Updater/1.0';

function readLocalManifest(appRoot) {
  try {
    const vp = path.join(__dirname, 'version.json');
    if (fs.existsSync(vp)) {
      const data = JSON.parse(fs.readFileSync(vp, 'utf8'));
      if (data && data.version) return data;
    }
  } catch {}
  try {
    const pp = path.join(appRoot, 'package.json');
    if (fs.existsSync(pp)) {
      const pkg = JSON.parse(fs.readFileSync(pp, 'utf8'));
      return {
        version: pkg.version || '1.0.2',
        minBinaryVersion: pkg.version || '1.0.2',
        repo: DEFAULT_REPO
      };
    }
  } catch {}
  return { version: '1.0.2', minBinaryVersion: '1.0.2', repo: DEFAULT_REPO };
}

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

/**
 * STD-01: Request HTTPS dengan redirect aman (melepas Authorization saat redirect CDN/S3).
 */
function httpGetBuffer(urlStr, { headers = {}, timeoutMs = 10000, signal = null, maxRedirects = 6 } = {}) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) return reject(new Error('Dibatalkan'));

    const visit = (curUrl, redirectsLeft, isRedirected) => {
      let parsed;
      try { parsed = new URL(curUrl); } catch (err) { return reject(err); }

      const reqHeaders = Object.assign({ 'User-Agent': USER_AGENT, 'Cache-Control': 'no-cache' }, headers);
      if (isRedirected) {
        delete reqHeaders.Authorization;
        delete reqHeaders.authorization;
      }

      const req = https.get({
        hostname: parsed.hostname,
        path: parsed.pathname + parsed.search,
        port: parsed.port || 443,
        headers: reqHeaders,
        timeout: timeoutMs
      }, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, curUrl).toString();
          return visit(nextUrl, redirectsLeft - 1, true);
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({ statusCode: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
        });
      });

      if (signal) {
        signal.onAbort = () => {
          try { req.destroy(new Error('Dibatalkan')); } catch {}
        };
      }
      req.on('timeout', () => {
        try { req.destroy(new Error('Koneksi timeout')); } catch {}
      });
      req.on('error', reject);
    };

    visit(urlStr, maxRedirects, false);
  });
}

function streamDownloadToFile(urlStr, destPath, { onProgress, signal, timeoutMs = 15000, maxRedirects = 6 } = {}) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) return reject(new Error('Dibatalkan'));

    const visit = (curUrl, redirectsLeft, isRedirected) => {
      let parsed;
      try { parsed = new URL(curUrl); } catch (err) { return reject(err); }

      const reqHeaders = { 'User-Agent': USER_AGENT, 'Cache-Control': 'no-cache' };
      const req = https.get({
        hostname: parsed.hostname,
        path: parsed.pathname + parsed.search,
        port: parsed.port || 443,
        headers: reqHeaders,
        timeout: timeoutMs
      }, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, curUrl).toString();
          return visit(nextUrl, redirectsLeft - 1, true);
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }

        const totalBytes = parseInt(res.headers['content-length'] || '0', 10) || 0;
        let receivedBytes = 0;
        let lastReport = 0;
        const out = fs.createWriteStream(destPath);

        res.on('data', (chunk) => {
          receivedBytes += chunk.length;
          const now = Date.now();
          if (onProgress && (now - lastReport > 120 || (totalBytes > 0 && receivedBytes >= totalBytes))) {
            lastReport = now;
            onProgress(receivedBytes, totalBytes);
          }
        });
        res.pipe(out);
        out.on('finish', () => {
          out.close(() => resolve({ bytes: receivedBytes }));
        });
        out.on('error', (err) => {
          try { fs.unlinkSync(destPath); } catch {}
          reject(err);
        });
        res.on('error', (err) => {
          try { out.destroy(); } catch {}
          try { fs.unlinkSync(destPath); } catch {}
          reject(err);
        });
      });

      if (signal) {
        signal.onAbort = () => {
          try { req.destroy(new Error('Dibatalkan')); } catch {}
        };
      }
      req.on('timeout', () => {
        try { req.destroy(new Error('Koneksi timeout')); } catch {}
      });
      req.on('error', reject);
    };

    visit(urlStr, maxRedirects, false);
  });
}

function createUpdater({ app, APP_ROOT, INSTALL_ROOT, sendStatus, releaseBeforeExit }) {
  let state = {
    stage: 'idle', // 'idle' | 'checking' | 'available' | 'uptodate' | 'downloading' | 'validating' | 'installing' | 'error'
    currentVersion: readLocalManifest(APP_ROOT).version,
    latestVersion: '',
    mode: 'none', // 'hot' | 'binary' | 'none'
    percent: 0,
    receivedMB: 0,
    totalMB: 0,
    message: '',
    releaseNotes: '',
    installerUrl: '',
    installerSize: 0
  };

  let activeCancel = null;

  function emit(patch) {
    state = Object.assign({}, state, patch);
    if (typeof sendStatus === 'function') sendStatus(state);
    return state;
  }

  function getInfo() {
    const manifest = readLocalManifest(APP_ROOT);
    state.currentVersion = manifest.version || state.currentVersion;
    return state;
  }

  function cancelUpdate() {
    if (activeCancel) {
      activeCancel.aborted = true;
      if (typeof activeCancel.onAbort === 'function') {
        activeCancel.onAbort();
      }
      activeCancel = null;
    }
    return emit({ stage: state.latestVersion && compareSemver(state.latestVersion, state.currentVersion) > 0 ? 'available' : 'idle', percent: 0, message: 'Pembaruan dibatalkan.' });
  }

  async function checkForUpdates() {
    if (state.stage === 'downloading' || state.stage === 'validating' || state.stage === 'installing') {
      return state;
    }
    const local = readLocalManifest(APP_ROOT);
    const repo = local.repo || DEFAULT_REPO;
    emit({
      stage: 'checking',
      currentVersion: local.version,
      percent: 0,
      message: 'Memeriksa pembaruan dari GitHub…'
    });

    try {
      const [verRes, relRes] = await Promise.all([
        httpGetBuffer(`https://raw.githubusercontent.com/${repo}/main/src/version.json`, { timeoutMs: 8000 }).catch(() => null),
        httpGetBuffer(`https://api.github.com/repos/${repo}/releases/latest`, {
          headers: { Accept: 'application/vnd.github+json' },
          timeoutMs: 8000
        }).catch(() => null)
      ]);

      let remoteManifest = null;
      if (verRes && verRes.statusCode === 200) {
        try { remoteManifest = JSON.parse(verRes.body.toString('utf8')); } catch {}
      }

      let releaseData = null;
      if (relRes && relRes.statusCode === 200) {
        try { releaseData = JSON.parse(relRes.body.toString('utf8')); } catch {}
      }

      const manifestVer = remoteManifest && remoteManifest.version ? remoteManifest.version : '0.0.0';
      const releaseVer = releaseData && releaseData.tag_name ? String(releaseData.tag_name).replace(/^v/i, '') : '0.0.0';
      const latestVersion = compareSemver(releaseVer, manifestVer) >= 0 ? releaseVer : manifestVer;

      if (!latestVersion || latestVersion === '0.0.0') {
        return emit({ stage: 'error', message: 'Gagal membaca versi terbaru dari GitHub.' });
      }

      const setupAsset = releaseData && Array.isArray(releaseData.assets)
        ? releaseData.assets.find(a => /\.exe$/i.test(a.name || ''))
        : null;

      if (compareSemver(latestVersion, local.version) <= 0) {
        return emit({
          stage: 'uptodate',
          latestVersion,
          mode: 'none',
          installerUrl: setupAsset ? setupAsset.browser_download_url : '',
          installerSize: setupAsset ? Number(setupAsset.size) || 0 : 0,
          message: `Kina sudah versi terbaru (v${local.version}).`
        });
      }

      const remoteMinBin = (remoteManifest && remoteManifest.minBinaryVersion) || latestVersion;
      const localBin = local.minBinaryVersion || local.version;
      const needsBinary = Boolean(setupAsset) && compareSemver(remoteMinBin, localBin) > 0;
      const mode = needsBinary ? 'binary' : 'hot';

      return emit({
        stage: 'available',
        latestVersion,
        mode,
        releaseNotes: (releaseData && releaseData.body) ? String(releaseData.body).slice(0, 400) : '',
        installerUrl: setupAsset ? setupAsset.browser_download_url : '',
        installerSize: setupAsset ? Number(setupAsset.size) || 0 : 0,
        message: mode === 'binary'
          ? `Tersedia v${latestVersion} (Update Installer Penuh)`
          : `Tersedia v${latestVersion} (Hot-Update Cepat ~400 KB)`
      });
    } catch (err) {
      return emit({ stage: 'error', message: `Gagal memeriksa update: ${err.message}` });
    }
  }

  function resolveSrcTargets() {
    const targets = new Set();
    const tMain = path.join(APP_ROOT, 'src');
    if (fs.existsSync(tMain)) targets.add(tMain);

    const instAppSrc = path.join(INSTALL_ROOT, 'resources', 'app', 'src');
    if (fs.existsSync(instAppSrc)) targets.add(instAppSrc);

    const instRuntimeSrc = path.join(INSTALL_ROOT, 'resources', 'runtime', 'resources', 'app', 'src');
    if (fs.existsSync(instRuntimeSrc)) targets.add(instRuntimeSrc);

    return Array.from(targets);
  }

  function writeAtomicFile(targetPath, buf) {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const tmp = targetPath + '.upd.tmp';
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, targetPath);
  }

  async function applyHotUpdate(repo, signal) {
    const listRes = await httpGetBuffer(`https://api.github.com/repos/${repo}/contents/src`, {
      headers: { Accept: 'application/vnd.github+json' },
      timeoutMs: 10000,
      signal
    });
    if (listRes.statusCode !== 200) {
      throw new Error(`GitHub API HTTP ${listRes.statusCode}`);
    }
    const entries = JSON.parse(listRes.body.toString('utf8'));
    if (!Array.isArray(entries)) throw new Error('Daftar file src tidak valid');

    const files = entries.filter(e => e.type === 'file' && e.download_url);
    if (!files.length) throw new Error('Folder src kosong');

    const stagingDir = path.join(os.tmpdir(), 'kina-hot-update-' + Date.now());
    fs.mkdirSync(stagingDir, { recursive: true });

    try {
      let done = 0;
      const downloaded = [];
      for (const f of files) {
        if (signal.aborted) throw new Error('Dibatalkan');
        const res = await httpGetBuffer(f.download_url, { timeoutMs: 15000, signal });
        if (res.statusCode !== 200 || !res.body || res.body.length === 0) {
          throw new Error(`Gagal unduh ${f.name} (HTTP ${res.statusCode})`);
        }
        const stgPath = path.join(stagingDir, f.name);
        fs.writeFileSync(stgPath, res.body);
        downloaded.push({ name: f.name, buf: res.body });
        done++;
        emit({
          stage: 'downloading',
          percent: Math.round((done / files.length) * 100),
          message: `Mengunduh modul (${done}/${files.length}): ${f.name}`
        });
      }

      emit({ stage: 'validating', percent: 100, message: 'Memvalidasi sintaks modul di staging…' });
      for (const item of downloaded) {
        if (/\.js$/i.test(item.name)) {
          new vm.Script(item.buf.toString('utf8'), { filename: item.name });
        }
      }

      emit({ stage: 'installing', percent: 100, message: 'Menerapkan pembaruan (KinaData aman)…' });
      const targets = resolveSrcTargets();
      for (const dir of targets) {
        for (const item of downloaded) {
          // STD-01: Jangan pernah sentuh KinaData/ atau user config
          writeAtomicFile(path.join(dir, item.name), item.buf);
        }
      }

      if (typeof releaseBeforeExit === 'function') releaseBeforeExit();
      const outerExe = path.join(INSTALL_ROOT, 'Kina.exe');
      if (fs.existsSync(outerExe)) {
        app.relaunch({ execPath: outerExe, args: [] });
      } else {
        app.relaunch();
      }
      setTimeout(() => app.exit(0), 180);
      return state;
    } finally {
      try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch {}
    }
  }

  async function applyBinaryUpdate(installerUrl, signal) {
    const destExe = path.join(os.tmpdir(), `Kina-Setup-v${state.latestVersion || 'update'}.exe`);
    try { if (fs.existsSync(destExe)) fs.unlinkSync(destExe); } catch {}

    await streamDownloadToFile(installerUrl, destExe, {
      signal,
      onProgress: (rec, tot) => {
        const recMB = +(rec / 1048576).toFixed(1);
        const totMB = tot > 0 ? +(tot / 1048576).toFixed(1) : +(state.installerSize / 1048576).toFixed(1);
        const pct = tot > 0 ? Math.min(100, Math.round((rec / tot) * 100)) : 0;
        emit({
          stage: 'downloading',
          percent: pct,
          receivedMB: recMB,
          totalMB: totMB,
          message: totMB > 0 ? `Mengunduh installer… ${recMB} / ${totMB} MB (${pct}%)` : `Mengunduh installer… ${recMB} MB`
        });
      }
    });

    emit({ stage: 'validating', percent: 100, message: 'Memverifikasi integritas installer…' });
    const stat = fs.statSync(destExe);
    if (stat.size < 5 * 1024 * 1024) {
      throw new Error('File installer tidak lengkap (< 5 MB).');
    }
    const fd = fs.openSync(destExe, 'r');
    const magic = Buffer.alloc(2);
    fs.readSync(fd, magic, 0, 2, 0);
    fs.closeSync(fd);
    if (magic[0] !== 0x4D || magic[1] !== 0x5A) {
      throw new Error('Header executable installer tidak valid.');
    }

    emit({ stage: 'installing', percent: 100, message: 'Menjalankan Inno Setup senyap & memulai ulang…' });
    if (typeof releaseBeforeExit === 'function') releaseBeforeExit();

    const child = spawn(destExe, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/RELAUNCH=1'], {
      cwd: os.tmpdir(),
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
    setTimeout(() => app.exit(0), 220);
    return state;
  }

  async function installUpdate() {
    if (state.stage === 'downloading' || state.stage === 'validating' || state.stage === 'installing') {
      return state;
    }
    if (state.stage !== 'available') {
      await checkForUpdates();
    }
    if (state.stage !== 'available') return state;

    const local = readLocalManifest(APP_ROOT);
    const repo = local.repo || DEFAULT_REPO;
    const signal = { aborted: false, onAbort: null };
    activeCancel = signal;

    emit({ stage: 'downloading', percent: 0, receivedMB: 0, totalMB: 0, message: 'Menyiapkan unduhan…' });

    try {
      if (state.mode === 'binary' && state.installerUrl) {
        return await applyBinaryUpdate(state.installerUrl, signal);
      }
      return await applyHotUpdate(repo, signal);
    } catch (err) {
      if (signal.aborted || err.message === 'Dibatalkan') {
        return emit({ stage: 'available', percent: 0, message: 'Pembaruan dibatalkan.' });
      }
      return emit({ stage: 'error', percent: 0, message: `Gagal memperbarui: ${err.message}` });
    } finally {
      activeCancel = null;
    }
  }

  return { getInfo, checkForUpdates, installUpdate, cancelUpdate };
}

module.exports = { createUpdater };

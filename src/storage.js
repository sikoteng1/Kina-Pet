// Penyimpanan data user: di luar folder instalasi, atomik, dengan cadangan
const fs = require('fs');
const path = require('path');

const KEEP_DAYS = 7;

function createStorage(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });

  function log(message) {
    try {
      const dir = path.join(dataDir, 'logs');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, 'kina.log');
      if (fs.existsSync(file) && fs.statSync(file).size > 512 * 1024) fs.renameSync(file, file + '.old');
      fs.appendFileSync(file, `${new Date().toISOString()} ${message}\n`, 'utf8');
    } catch {}
  }

  function readValid(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }

  function dailyDirs() {
    try {
      return fs.readdirSync(path.join(dataDir, 'backups')).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    } catch {
      return [];
    }
  }

  function loadJSON(fileName, fallback) {
    const file = path.join(dataDir, fileName);
    if (fs.existsSync(file)) {
      try {
        return readValid(file);
      } catch (err) {
        log(`Data rusak: ${fileName} (${err.message})`);
        try { fs.renameSync(file, `${file}.corrupt-${Date.now()}`); } catch {}
      }
    }
    const candidates = [file + '.bak', ...dailyDirs().reverse().map((d) => path.join(dataDir, 'backups', d, fileName))];
    for (const c of candidates) {
      try {
        const data = readValid(c);
        fs.copyFileSync(c, file);
        log(`Dipulihkan: ${fileName} dari ${c}`);
        return data;
      } catch {}
    }
    return fallback;
  }

  function backup(file, fileName) {
    try {
      readValid(file); // jangan menimpa cadangan bagus dengan file rusak
      fs.copyFileSync(file, file + '.bak');
      const day = new Date().toISOString().slice(0, 10);
      const dir = path.join(dataDir, 'backups', day);
      const target = path.join(dir, fileName);
      if (fs.existsSync(target)) return;
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(file, target);
      for (const old of dailyDirs().slice(0, -KEEP_DAYS)) {
        fs.rmSync(path.join(dataDir, 'backups', old), { recursive: true, force: true });
      }
    } catch {}
  }

  function saveJSON(fileName, data) {
    try {
      const file = path.join(dataDir, fileName);
      const tmp = file + '.tmp';
      const fd = fs.openSync(tmp, 'w');
      try {
        fs.writeFileSync(fd, JSON.stringify(data, null, 2), 'utf8');
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      if (fs.existsSync(file)) backup(file, fileName);
      fs.renameSync(tmp, file);
      return true;
    } catch (err) {
      log(`Gagal simpan ${fileName}: ${err.message}`);
      return false;
    }
  }

  // Salin data lama (di folder instalasi) satu kali per sumber, tanpa menimpa yang sudah ada
  function migrateFrom(legacyDir) {
    try {
      if (path.resolve(legacyDir) === path.resolve(dataDir) || !fs.existsSync(legacyDir)) return false;
      const done = loadJSON('migrated.json', []);
      if (done.includes(legacyDir)) return false;
      fs.cpSync(legacyDir, dataDir, { recursive: true, force: false, errorOnExist: false });
      saveJSON('migrated.json', [...done, legacyDir]);
      log(`Migrasi data dari ${legacyDir}`);
      return true;
    } catch (err) {
      log(`Migrasi gagal: ${err.message}`);
      return false;
    }
  }

  return { loadJSON, saveJSON, migrateFrom, log };
}

module.exports = { createStorage };

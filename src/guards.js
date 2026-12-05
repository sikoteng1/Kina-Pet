// Validasi input yang datang dari renderer
const https = require('https');
const dns = require('dns');
const net = require('net');

const STORAGE_FILES = new Set(['todos.json', 'projects.json', 'notes.json', 'calc-history.json', 'events.json', 'ical-feeds.json']);
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;

const blocked = new net.BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]]) {
  blocked.addSubnet(ip, bits, 'ipv4');
}

function isPublicAddress(ip) {
  const family = net.isIP(ip);
  if (family === 4) return !blocked.check(ip, 'ipv4');
  // IPv6: hanya global unicast (2000::/3)
  if (family === 6) return /^[23][0-9a-f]{3}:/i.test(ip);
  return false;
}

const isStorageFile = (name) => STORAGE_FILES.has(name);

const isShelfFile = (name) => typeof name === 'string' && /^[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(name);

function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (err, list) => {
    if (err) return callback(err);
    if (!list.length || !list.every((a) => isPublicAddress(a.address))) {
      return callback(new Error('Alamat jaringan lokal ditolak'));
    }
    if (options && options.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}

function parseSafeUrl(input) {
  try {
    const u = new URL(String(input).replace(/^webcal:/i, 'https:'));
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) && !isPublicAddress(host)) return null;
    return u;
  } catch {
    return null;
  }
}

function fetchUrlText(urlStr, timeoutMs = 8000, redirects = 0) {
  return new Promise((resolve) => {
    const u = parseSafeUrl(urlStr);
    if (!u) return resolve(null);
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
      'Accept': 'application/json, text/calendar, text/plain, */*'
    };
    const req = https.get(u, { timeout: timeoutMs, headers, lookup: safeLookup }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirects >= MAX_REDIRECTS) return resolve(null);
        let next;
        try { next = new URL(res.headers.location, u).toString(); } catch { return resolve(null); }
        return fetchUrlText(next, timeoutMs, redirects + 1).then(resolve);
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        return resolve(null);
      }
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > MAX_BYTES) {
          req.destroy();
          return resolve(null);
        }
        chunks.push(c);
      });
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', () => resolve(null));
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
  });
}

module.exports = { isStorageFile, isShelfFile, isPublicAddress, parseSafeUrl, fetchUrlText };

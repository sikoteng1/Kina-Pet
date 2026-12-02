// ------------------------------------------------------------
//  AppCal, QuickParse (NLP Bahasa Indonesia), IDFormat, CalcEngine, & iCal Parser
// ------------------------------------------------------------

const AppCal = {
  monthsLong: ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'],
  monthsShort: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
  daysLong: ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
  daysShort: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'],
  weekdaySymbols: ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'],

  startOfDay(d = new Date()) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  },

  addDays(d, n) {
    const x = this.startOfDay(d);
    x.setDate(x.getDate() + n);
    return x;
  },

  isSameDay(a, b) {
    if (!a || !b) return false;
    const da = new Date(a);
    const db = new Date(b);
    return da.getFullYear() === db.getFullYear() &&
           da.getMonth() === db.getMonth() &&
           da.getDate() === db.getDate();
  },

  isToday(d) {
    return this.isSameDay(d, new Date());
  },

  dayKey(d = new Date()) {
    const x = new Date(d);
    const y = x.getFullYear();
    const m = String(x.getMonth() + 1).padStart(2, '0');
    const day = String(x.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },

  headerDate(d = new Date()) {
    const x = new Date(d);
    return `${this.daysShort[x.getDay()]} ${x.getDate()} ${this.monthsShort[x.getMonth()]} ${x.getFullYear()}`;
  },

  headerTime(d = new Date()) {
    const x = new Date(d);
    return `${String(x.getHours()).padStart(2, '0')}.${String(x.getMinutes()).padStart(2, '0')}`;
  },

  timeColon(d = new Date()) {
    const x = new Date(d);
    return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`;
  },

  dayMonth(d = new Date()) {
    const x = new Date(d);
    return `${x.getDate()} ${this.monthsShort[x.getMonth()]}`;
  },

  dayMonthYear(d = new Date()) {
    const x = new Date(d);
    return `${x.getDate()} ${this.monthsShort[x.getMonth()]} ${x.getFullYear()}`;
  },

  dayLong(d = new Date()) {
    const x = new Date(d);
    return `${this.daysLong[x.getDay()]}, ${x.getDate()} ${this.monthsLong[x.getMonth()]}`;
  },

  monthYear(d = new Date()) {
    const x = new Date(d);
    return `${this.monthsLong[x.getMonth()]} ${x.getFullYear()}`;
  },

  nextWeekday(targetDow, from = new Date()) {
    // targetDow: 0=Minggu .. 6=Sabtu
    const cur = from.getDay();
    let diff = (targetDow - cur + 7) % 7;
    if (diff === 0) diff = 7;
    return this.addDays(from, diff);
  },

  dueBucket(dueIso, now = new Date()) {
    if (!dueIso) return 'noDate';
    const d = this.startOfDay(new Date(dueIso));
    const today = this.startOfDay(now);
    const diff = Math.round((d - today) / 86400000);
    if (diff < 0) return 'overdue';
    if (diff === 0) return 'today';
    if (diff === 1) return 'tomorrow';
    if (diff <= 7) return 'week';
    return 'later';
  },

  isOverdue(item, now = new Date()) {
    if (!item.due || item.done) return false;
    const d = new Date(item.due);
    return item.hasTime ? (d < now) : (this.startOfDay(d) < this.startOfDay(now));
  },

  dueLabel(dueIso, hasTime, now = new Date()) {
    const d = new Date(dueIso);
    const diff = Math.round((this.startOfDay(d) - this.startOfDay(now)) / 86400000);
    let s = '';
    if (diff === 0) s = 'Hari ini';
    else if (diff === 1) s = 'Besok';
    else if (diff === -1) s = 'Kemarin';
    else if (diff >= 2 && diff <= 6) s = this.daysLong[d.getDay()];
    else s = (d.getFullYear() === now.getFullYear()) ? this.dayMonth(d) : this.dayMonthYear(d);
    if (hasTime) s += ' ' + this.timeColon(d);
    return s;
  }
};

// ------------------------------------------------------------
//  QuickParse — Parser Bahasa Alami Tugas (1:1 dengan Tasks.swift)
//  Contoh: "Kirim proposal besok jam 14 !tinggi #kerja"
// ------------------------------------------------------------
const QuickParse = {
  parse(input, projects = [], now = new Date()) {
    let s = ' ' + input + ' ';
    const result = {
      title: input.trim(),
      due: null,
      hasTime: false,
      priority: null,
      projectID: null
    };
    const today = AppCal.startOfDay(now);

    // 1. Prioritas: !tinggi !sedang !rendah, !!! !! !, p1 p2 p3
    const prioRe = /(?<!\S)(!tinggi|!sedang|!rendah|!!!|!!|!|p1|p2|p3)(?!\S)/i;
    const pm = prioRe.exec(s);
    if (pm) {
      const tok = pm[1].toLowerCase();
      if (tok === '!tinggi' || tok === '!!!' || tok === 'p1') result.priority = 3;
      else if (tok === '!sedang' || tok === '!!' || tok === 'p2') result.priority = 2;
      else result.priority = 1;
      s = s.replace(pm[0], ' ');
    }

    // 2. Proyek: #nama
    const projRe = /(?<!\S)#([\p{L}\p{N}_\-]+)(?!\S)/iu;
    const prm = projRe.exec(s);
    if (prm) {
      const tok = prm[1].toLowerCase();
      const norm = (x) => (x || '').toLowerCase().replace(/\s+/g, '');
      const found = projects.find(p => norm(p.name) === tok) ||
                    projects.find(p => norm(p.name).startsWith(tok));
      if (found) {
        result.projectID = found.id;
        s = s.replace(prm[0], ' ');
      }
    }

    // 3. Jam: "jam 14", "pukul 9.30", "14:00", "jam 7 malam"
    let hour = null;
    let minute = 0;
    const tRe1 = /(?<!\S)(?:jam|pukul|pkl)\s*(\d{1,2})(?:[:.](\d{2}))?(?:\s+(pagi|siang|sore|malam))?(?!\S)/i;
    const tRe2 = /(?<!\S)(\d{1,2})[:.](\d{2})(?:\s+(pagi|siang|sore|malam))?(?!\S)/i;
    const tm = tRe1.exec(s) || tRe2.exec(s);
    if (tm) {
      let hh = parseInt(tm[1], 10);
      const mm = tm[2] ? parseInt(tm[2], 10) : 0;
      const period = (tm[3] || '').toLowerCase();
      if (hh < 24 && mm < 60) {
        if ((period === 'sore' || period === 'malam') && hh < 12) hh += 12;
        if (period === 'siang' && hh < 6) hh += 12;
        if (period === 'pagi' && hh === 12) hh = 0;
        hour = hh;
        minute = mm;
        s = s.replace(tm[0], ' ');
      }
    }

    // 4. Tanggal
    let day = null;
    const dToday = /(?<!\S)(hari\s*ini|sekarang)(?!\S)/i;
    const dTom = /(?<!\S)(besok|bsk)(?!\S)/i;
    const dLusa = /(?<!\S)lusa(?!\S)/i;
    const dNextW = /(?<!\S)minggu\s+depan(?!\S)/i;
    const dNextM = /(?<!\S)bulan\s+depan(?!\S)/i;
    const dSlash = /(?<!\S)(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?!\S)/i;
    const dMonthName = /(?<!\S)(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|jan|feb|mar|apr|jun|jul|agu|agt|ags|sep|sept|okt|nov|des)(?:\s+(\d{4}))?(?!\S)/i;
    const dTgl = /(?<!\S)(?:tgl|tanggal)\s*(\d{1,2})(?!\S)/i;
    const dDow = /(?<!\S)(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu)(?!\S)/i;

    let m = null;
    if ((m = dToday.exec(s))) {
      day = today; s = s.replace(m[0], ' ');
    } else if ((m = dTom.exec(s))) {
      day = AppCal.addDays(now, 1); s = s.replace(m[0], ' ');
    } else if ((m = dLusa.exec(s))) {
      day = AppCal.addDays(now, 2); s = s.replace(m[0], ' ');
    } else if ((m = dNextW.exec(s))) {
      day = AppCal.nextWeekday(1, now); s = s.replace(m[0], ' ');
    } else if ((m = dNextM.exec(s))) {
      const nm = new Date(today); nm.setMonth(nm.getMonth() + 1);
      day = nm; s = s.replace(m[0], ' ');
    } else if ((m = dSlash.exec(s))) {
      const dd = parseInt(m[1], 10);
      const mo = parseInt(m[2], 10);
      let yy = m[3] ? parseInt(m[3], 10) : now.getFullYear();
      if (yy < 100) yy += 2000;
      const cand = new Date(yy, mo - 1, dd);
      if (cand.getMonth() === mo - 1 && cand.getDate() === dd) {
        if (!m[3] && cand < today) cand.setFullYear(cand.getFullYear() + 1);
        day = cand;
        s = s.replace(m[0], ' ');
      }
    } else if ((m = dMonthName.exec(s))) {
      const dd = parseInt(m[1], 10);
      const pref = m[2].toLowerCase().slice(0, 3);
      const map = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, jun: 6, jul: 7, agu: 8, agt: 8, ags: 8, sep: 9, okt: 10, nov: 11, des: 12 };
      const mo = map[pref];
      const yy = m[3] ? parseInt(m[3], 10) : now.getFullYear();
      if (mo) {
        const cand = new Date(yy, mo - 1, dd);
        if (cand.getMonth() === mo - 1 && cand.getDate() === dd) {
          if (!m[3] && cand < today) cand.setFullYear(cand.getFullYear() + 1);
          day = cand;
          s = s.replace(m[0], ' ');
        }
      }
    } else if ((m = dTgl.exec(s))) {
      const dd = parseInt(m[1], 10);
      const cand = new Date(now.getFullYear(), now.getMonth(), dd);
      if (cand.getDate() === dd) {
        if (cand < today) cand.setMonth(cand.getMonth() + 1);
        day = cand;
        s = s.replace(m[0], ' ');
      }
    } else if ((m = dDow.exec(s))) {
      const name = m[1].toLowerCase();
      const map = { minggu: 0, senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, "jum'at": 5, sabtu: 6 };
      if (name in map) {
        day = AppCal.nextWeekday(map[name], now);
        s = s.replace(m[0], ' ');
      }
    }

    if (hour !== null) {
      const base = day ? new Date(day) : new Date(today);
      base.setHours(hour, minute, 0, 0);
      if (!day && base < now) {
        base.setDate(base.getDate() + 1);
      }
      result.due = base.toISOString();
      result.hasTime = true;
    } else if (day) {
      result.due = AppCal.startOfDay(day).toISOString();
    }

    result.title = s.trim().replace(/\s+/g, ' ');
    return result;
  }
};

// ------------------------------------------------------------
//  IDFormat & CalcEngine (1:1 dengan Calculator.swift)
//  Format Angka Indonesia: 1.234.567,89
// ------------------------------------------------------------
const IDFormat = {
  group(digits) {
    const chars = String(digits).split('');
    let out = '';
    for (let i = 0; i < chars.length; i++) {
      if (i > 0 && (chars.length - i) % 3 === 0) out += '.';
      out += chars[i];
    }
    return out;
  },

  round(num, scale = 8) {
    if (!Number.isFinite(num)) return NaN;
    const f = Math.pow(10, scale);
    return Math.round((num + Number.EPSILON) * f) / f;
  },

  parts(num, maxFraction = 8) {
    if (!Number.isFinite(num)) return null;
    const r = this.round(num, maxFraction);
    const neg = r < 0 && Math.abs(r) > 1e-12;
    const abs = Math.abs(r);
    const fixed = abs.toFixed(maxFraction);
    const [intStr, rawFrac = ''] = fixed.split('.');
    const frac = rawFrac.replace(/0+$/, '');
    return { neg, int: intStr || '0', frac };
  },

  string(num, maxFraction = 8, minFraction = 0) {
    const p = this.parts(num, maxFraction);
    if (!p) return '–';
    while (p.frac.length < minFraction) p.frac += '0';
    let out = this.group(p.int);
    if (p.frac.length > 0) out += ',' + p.frac;
    return (p.neg ? '−' : '') + out;
  },

  idr(num) {
    if (Math.abs(num) >= 1000) return this.string(num, 0);
    const cents = this.round(num, 2);
    return cents === this.round(cents, 0) ? this.string(num, 0) : this.string(num, 2, 2);
  },

  usd(num) {
    const a = Math.abs(num);
    if (a > 0 && a < 1) return this.string(num, 4, 2);
    return this.string(num, 2, 2);
  },

  typing(raw) {
    let s = String(raw);
    let neg = false;
    if (s.startsWith('-')) {
      neg = true;
      s = s.slice(1);
    }
    const p = s.split(',');
    const intPart = p[0] || '';
    let out = intPart === '' ? (p.length > 1 ? '0' : '') : this.group(intPart);
    if (p.length > 1) out += ',' + p[1];
    return (neg ? '−' : '') + out;
  },

  raw(num) {
    const p = this.parts(num, 10);
    if (!p) return '';
    let out = p.int;
    if (p.frac) out += ',' + p.frac;
    return (p.neg ? '-' : '') + out;
  },

  toNumber(raw) {
    let s = String(raw).replace(',', '.');
    if (s.endsWith('.')) s = s.slice(0, -1);
    if (!s || s === '-') return null;
    const v = Number(s);
    return Number.isFinite(v) ? v : null;
  },

  parseClipboard(text) {
    if (!text) return null;
    let s = String(text).trim();
    for (const junk of ['US$', 'USD', 'IDR', 'Rp.', 'Rp', 'rp', 'RP', '$', ' ', '\u00A0', '\u202F', "'", '_']) {
      s = s.split(junk).join('');
    }
    s = s.replace(/−/g, '-');
    if (s.endsWith(',-') || s.endsWith('.-')) s = s.slice(0, -2);
    let neg = false;
    if (s.startsWith('-')) {
      neg = true;
      s = s.slice(1);
    }
    if (!s || !/^[0-9.,]+$/.test(s)) return null;

    let decimalSep = null;
    const lastDot = s.lastIndexOf('.');
    const lastComma = s.lastIndexOf(',');
    if (lastDot !== -1 && lastComma !== -1) {
      decimalSep = lastDot > lastComma ? '.' : ',';
    } else if (lastComma !== -1) {
      const count = (s.match(/,/g) || []).length;
      decimalSep = count === 1 ? ',' : null;
    } else if (lastDot !== -1) {
      const count = (s.match(/\./g) || []).length;
      const after = s.length - 1 - lastDot;
      decimalSep = (count === 1 && after !== 3) ? '.' : null;
    }

    let intPart = s;
    let frac = '';
    if (decimalSep) {
      const idx = s.lastIndexOf(decimalSep);
      intPart = s.slice(0, idx);
      frac = s.slice(idx + 1);
    }
    intPart = intPart.replace(/[^0-9]/g, '');
    frac = frac.replace(/[^0-9]/g, '');
    if (!intPart && !frac) return null;
    const numStr = (neg ? '-' : '') + (intPart || '0') + (frac ? '.' + frac : '');
    const v = Number(numStr);
    return Number.isFinite(v) ? v : null;
  }
};

const CalcEngine = {
  opSymbol(op) {
    switch (op) {
      case 'add': return '+';
      case 'sub': return '−';
      case 'mul': return '×';
      case 'div': return '÷';
      default: return '';
    }
  },

  evaluate(items) {
    const nums = [];
    const ops = [];
    for (const t of items) {
      if (t.type === 'op') {
        ops.push(t.op);
      } else if (t.type === 'num') {
        let val = t.value;
        if (t.pct) {
          const lastOp = ops[ops.length - 1];
          if ((lastOp === 'add' || lastOp === 'sub') && nums.length > 0 && nums.length === ops.length) {
            const base = this.reduce(nums, ops.slice(0, -1));
            val = (base * val) / 100;
          } else {
            val = val / 100;
          }
        }
        nums.push(val);
      }
    }
    while (ops.length > 0 && ops.length >= nums.length) ops.pop();
    return this.reduce(nums, ops);
  },

  reduce(nums, ops) {
    if (!nums.length) return 0;
    const terms = [nums[0]];
    const signs = [];
    for (let i = 0; i < ops.length && i + 1 < nums.length; i++) {
      const o = ops[i];
      const n = nums[i + 1];
      if (o === 'mul') {
        terms[terms.length - 1] *= n;
      } else if (o === 'div') {
        if (Math.abs(n) < 1e-15) throw new Error('DIV_ZERO');
        terms[terms.length - 1] /= n;
      } else {
        signs.push(o);
        terms.push(n);
      }
    }
    let res = terms[0];
    for (let i = 0; i < signs.length; i++) {
      res = signs[i] === 'add' ? (res + terms[i + 1]) : (res - terms[i + 1]);
    }
    if (!Number.isFinite(res)) throw new Error('OVERFLOW');
    return res;
  },

  describe(items) {
    return items.map(t => {
      if (t.type === 'num') return IDFormat.string(t.value) + (t.pct ? '%' : '');
      return this.opSymbol(t.op);
    }).join(' ');
  }
};

// ------------------------------------------------------------
//  iCal (.ics) Parser untuk Tab Kalender Windows
// ------------------------------------------------------------
const ICalParser = {
  parse(icsText, sourceName = 'iCal') {
    if (!icsText) return [];
    // Unfold multi-line RFC 5545
    const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
    const lines = unfolded.split(/\r?\n/);
    const events = [];
    let cur = null;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line === 'BEGIN:VEVENT') {
        cur = {};
      } else if (line === 'END:VEVENT') {
        if (cur && cur.start) {
          events.push({
            id: cur.uid || `ics-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            title: cur.summary || '(Tanpa judul)',
            location: cur.location || '',
            start: cur.start.toISOString(),
            end: (cur.end || new Date(cur.start.getTime() + 3600000)).toISOString(),
            allDay: Boolean(cur.allDay),
            source: sourceName,
            color: '#0A84FF'
          });
        }
        cur = null;
      } else if (cur) {
        const colonIdx = line.indexOf(':');
        if (colonIdx === -1) continue;
        const keyPart = line.slice(0, colonIdx).toUpperCase();
        const val = line.slice(colonIdx + 1);
        const keyName = keyPart.split(';')[0];

        if (keyName === 'SUMMARY') {
          cur.summary = val.replace(/\\,/g, ',').replace(/\\n/gi, ' ').replace(/\\;/g, ';');
        } else if (keyName === 'LOCATION') {
          cur.location = val.replace(/\\,/g, ',').replace(/\\n/gi, ' ');
        } else if (keyName === 'UID') {
          cur.uid = val;
        } else if (keyName === 'DTSTART') {
          const parsed = this.parseDate(val, keyPart);
          if (parsed) {
            cur.start = parsed.date;
            cur.allDay = parsed.allDay;
          }
        } else if (keyName === 'DTEND') {
          const parsed = this.parseDate(val, keyPart);
          if (parsed) cur.end = parsed.date;
        }
      }
    }
    return events;
  },

  parseDate(val, keyPart) {
    const clean = val.trim();
    // YYYYMMDD (All day)
    if (/^\d{8}$/.test(clean) || keyPart.includes('VALUE=DATE')) {
      const y = parseInt(clean.slice(0, 4), 10);
      const m = parseInt(clean.slice(4, 6), 10) - 1;
      const d = parseInt(clean.slice(6, 8), 10);
      return { date: new Date(y, m, d, 0, 0, 0), allDay: true };
    }
    // YYYYMMDDTHHMMSSZ or local
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?/.exec(clean);
    if (m) {
      const y = parseInt(m[1], 10);
      const mo = parseInt(m[2], 10) - 1;
      const d = parseInt(m[3], 10);
      const h = parseInt(m[4], 10);
      const mi = parseInt(m[5], 10);
      const s = parseInt(m[6], 10);
      const date = m[7] === 'Z'
        ? new Date(Date.UTC(y, mo, d, h, mi, s))
        : new Date(y, mo, d, h, mi, s);
      return { date, allDay: false };
    }
    return null;
  }
};

window.AppCal = AppCal;
window.QuickParse = QuickParse;
window.IDFormat = IDFormat;
window.CalcEngine = CalcEngine;
window.ICalParser = ICalParser;

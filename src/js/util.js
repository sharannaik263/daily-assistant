// Shared helpers.
window.App = window.App || {};

(function () {
  const U = {};

  U.$ = (sel, root = document) => root.querySelector(sel);
  U.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  U.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.sleep = (ms) => new Promise(r => setTimeout(r, ms));
  U.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  U.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  U.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  U.shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  U.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  U.cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

  // ---- tiny event bus ----
  const handlers = {};
  U.on = (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); };
  U.emit = (ev, data) => { (handlers[ev] || []).forEach(fn => { try { fn(data); } catch (e) { console.error(ev, e); } }); };

  // ---- network (through the main process, so CORS never gets in the way) ----
  U.getText = async (url, opts = {}) => {
    const r = await window.native.http(Object.assign({ url }, opts));
    if (!r.ok) throw new Error(`HTTP ${r.status} ${r.error || ''} for ${url}`);
    return r.text;
  };
  U.getJSON = async (url, opts = {}) => JSON.parse(await U.getText(url, opts));
  U.postJSON = async (url, body, opts = {}) => {
    const r = await window.native.http(Object.assign({ url, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, opts));
    if (!r.ok) throw new Error(`HTTP ${r.status} ${r.error || ''}`);
    return JSON.parse(r.text);
  };

  // ---- time formatting ----
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  U.DAYS = DAYS; U.MONTHS = MONTHS;
  const use24 = () => App.settings && App.settings.get('clock24');

  U.fmtTime = (d, { seconds = false, ampm = true } = {}) => {
    d = new Date(d);
    let h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const s = seconds ? ':' + String(d.getSeconds()).padStart(2, '0') : '';
    if (use24()) return `${String(h).padStart(2, '0')}:${m}${s}`;
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${m}${s}${ampm ? ' ' + ap : ''}`;
  };
  U.fmtHour = (d) => {
    d = new Date(d);
    const h = d.getHours();
    if (use24()) return String(h).padStart(2, '0');
    return `${h % 12 || 12}${h >= 12 ? 'pm' : 'am'}`;
  };
  U.sameDay = (a, b) => { a = new Date(a); b = new Date(b); return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); };
  U.fmtDay = (d) => {
    d = new Date(d);
    const now = new Date();
    const tmr = new Date(now); tmr.setDate(now.getDate() + 1);
    if (U.sameDay(d, now)) return 'Today';
    if (U.sameDay(d, tmr)) return 'Tomorrow';
    const diff = (d - now) / 86400000;
    if (diff > 0 && diff < 6) return DAYS[d.getDay()];
    return `${DAYS[d.getDay()].slice(0, 3)}, ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
  };
  U.fmtWhen = (d) => `${U.fmtDay(d)}, ${U.fmtTime(d)}`;
  U.spokenWhen = (d) => {
    d = new Date(d);
    const day = U.fmtDay(d);
    const t = U.fmtTime(d).replace(':00', '').replace(' AM', ' a.m.').replace(' PM', ' p.m.');
    return day === 'Today' ? `at ${t}` : `${day.toLowerCase() === 'tomorrow' ? 'tomorrow' : 'on ' + day} at ${t}`;
  };
  U.relTime = (ts) => {
    const diff = (Date.now() - ts) / 1000;
    if (diff < 60) return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  };
  U.countdown = (ms) => {
    ms = Math.max(0, ms);
    const s = Math.round(ms / 1000);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    if (h) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    return `${m}:${String(sec).padStart(2, '0')}`;
  };
  U.spokenDuration = (ms) => {
    let s = Math.round(ms / 1000);
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    const parts = [];
    if (h) parts.push(`${h} hour${h > 1 ? 's' : ''}`);
    if (m) parts.push(`${m} minute${m > 1 ? 's' : ''}`);
    if (s && !h) parts.push(`${s} second${s > 1 ? 's' : ''}`);
    return parts.join(' and ') || 'less than a second';
  };

  // ---- speech text normalisation ----
  // Vosk returns words ("remind me at five thirty p m"); turn them into "remind me at 5 30 pm".
  const ONES = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
  const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30 };

  U.wordsToNumbers = (text) => {
    const words = text.split(/\s+/);
    const out = [];
    let i = 0;
    while (i < words.length) {
      const w = words[i];
      // "oh" only counts as zero inside a time like "seven oh five"
      if (w === 'oh' && !(i > 0 && /^\d+$/.test(out[out.length - 1] || '') && (ONES[words[i + 1]] !== undefined))) { out.push(w); i++; continue; }
      if (ONES[w] !== undefined || TENS[w] !== undefined) {
        let val = 0;
        if (TENS[w] !== undefined) {
          val = TENS[w]; i++;
          if (ONES[words[i]] !== undefined && ONES[words[i]] > 0 && ONES[words[i]] < 10) { val += ONES[words[i]]; i++; }
          else if (ORD[words[i]] !== undefined && ORD[words[i]] < 10) { val += ORD[words[i]]; i++; out.push(String(val) + 'th'); continue; }
        } else {
          val = ONES[w]; i++;
          if (w === 'oh' && ONES[words[i]] !== undefined) { val = ONES[words[i]]; i++; out.push('0' + val); continue; }
        }
        if (words[i] === 'hundred') { val *= 100; i++; if (words[i] === 'and') i++; if (TENS[words[i]] !== undefined) { val += TENS[words[i]]; i++; } if (ONES[words[i]] !== undefined) { val += ONES[words[i]]; i++; } }
        if (words[i] === 'thousand') { val *= 1000; i++; }
        out.push(String(val));
        continue;
      }
      if (ORD[w] !== undefined && i > 0 && /^(the|on|of)$/.test(words[i - 1])) { out.push(ORD[w] + 'th'); i++; continue; }
      out.push(w); i++;
    }
    return out.join(' ');
  };

  U.normalize = (text) => {
    let t = ' ' + String(text || '').toLowerCase()
      .replace(/[’`]/g, "'")
      .replace(/[^\w\s:'.%+*\/-]/g, ' ')
      .replace(/\s+/g, ' ') + ' ';
    t = t.replace(/ a\.m\.? /g, ' am ').replace(/ p\.m\.? /g, ' pm ')
      .replace(/ a m /g, ' am ').replace(/ p m /g, ' pm ')
      .replace(/ o'?clock /g, ' ')
      .replace(/ half an hour /g, ' 30 minutes ').replace(/ half hour /g, ' 30 minutes ')
      .replace(/ an hour and a half /g, ' 90 minutes ').replace(/ a minute /g, ' 1 minute ').replace(/ an hour /g, ' 1 hour ')
      .replace(/ a couple of /g, ' 2 ').replace(/ a few /g, ' 3 ');
    t = U.wordsToNumbers(t.trim());
    // "5 30 pm" -> keep; "5:30pm" -> "5:30 pm"
    t = t.replace(/(\d)(am|pm)\b/g, '$1 $2');
    return t.replace(/\s+/g, ' ').trim();
  };

  // Hide list children that would be cut off at the bottom of their (overflow:hidden) container.
  U.fitChildren = (container) => {
    if (!container) return 0;
    const kids = Array.from(container.children);
    kids.forEach(k => k.classList.remove('fit-hide'));
    const bottom = container.getBoundingClientRect().bottom + 1;
    let visible = 0;
    kids.forEach(k => { if (k.getBoundingClientRect().bottom > bottom) k.classList.add('fit-hide'); else visible++; });
    return visible;
  };

  // ---- toast ----
  let toastT;
  U.toast = (msg, ms = 3500) => {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove('show'), ms);
  };

  // ---- sounds (generated, no files needed) ----
  let actx;
  U.chime = (kind = 'wake') => {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const now = actx.currentTime;
      const notes = kind === 'wake' ? [880, 1320] : kind === 'done' ? [1320, 880] : kind === 'error' ? [330, 247] : [784, 988, 1175, 1568];
      notes.forEach((f, i) => {
        const o = actx.createOscillator();
        const g = actx.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        const t0 = now + i * (kind === 'alert' ? 0.16 : 0.09);
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(kind === 'alert' ? 0.25 : 0.12, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + (kind === 'alert' ? 0.6 : 0.35));
        o.connect(g).connect(actx.destination);
        o.start(t0);
        o.stop(t0 + 0.7);
      });
    } catch (e) { /* audio not available */ }
  };

  App.util = U;
})();

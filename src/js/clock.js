// Clock, world clocks (time zones), greeting, date, night dimming.
window.App = window.App || {};

(function () {
  const U = App.util;
  const S = App.settings;

  function greeting(d) {
    const h = d.getHours();
    const part = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 22 ? 'Good evening' : 'Good night';
    const name = (S.get('name') || '').trim();
    return name ? `${part}, ${name}` : part;
  }
  const dateLine = (d) => `${U.DAYS[d.getDay()]}, ${U.MONTHS[d.getMonth()]} ${d.getDate()}`;

  // ---------------------------------------------------------------- time zones
  const fmtCache = {};
  function partsIn(tz, d = new Date()) {
    const key = tz;
    fmtCache[key] = fmtCache[key] || new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23', weekday: 'long' });
    const p = {};
    fmtCache[key].formatToParts(d).forEach(x => { p[x.type] = x.value; });
    return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second, weekday: p.weekday };
  }
  // offset of tz relative to local time, in minutes
  function offsetMinutes(tz, d = new Date()) {
    const p = partsIn(tz, d);
    const asUTC = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
    const local = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());
    return Math.round((asUTC - local) / 60000);
  }
  function zoneInfo(tz, d = new Date()) {
    try {
      const p = partsIn(tz, d);
      const h24 = S.get('clock24');
      const mm = String(p.mi).padStart(2, '0');
      const time = h24 ? `${String(p.h).padStart(2, '0')}:${mm}` : `${p.h % 12 || 12}:${mm}`;
      const ampm = h24 ? '' : (p.h >= 12 ? 'PM' : 'AM');
      const off = offsetMinutes(tz, d);
      const dayDiff = Math.round((Date.UTC(p.y, p.mo - 1, p.d) - Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
      const dayLabel = dayDiff === 1 ? 'Tomorrow' : dayDiff === -1 ? 'Yesterday' : 'Today';
      const sign = off >= 0 ? '+' : '−';
      const a = Math.abs(off);
      const offLabel = off === 0 ? 'Same time' : `${sign}${Math.floor(a / 60)}${a % 60 ? ':' + String(a % 60).padStart(2, '0') : ''} hr`;
      return { time, ampm, hour: p.h, weekday: p.weekday, dayLabel, offLabel, night: p.h < 6 || p.h >= 22, ok: true };
    } catch (e) {
      return { time: '--:--', ampm: '', ok: false };
    }
  }
  function cityOf(tz) { return tz.split('/').pop().replace(/_/g, ' '); }
  function allZones() {
    try { return Intl.supportedValuesOf('timeZone'); } catch (e) { return ['UTC', 'Asia/Kolkata', 'Europe/London', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Asia/Dubai', 'Asia/Tokyo', 'Australia/Sydney']; }
  }
  const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

  // Common names → time zones (for "what time is it in India", and the clock search box)
  const ALIASES = {
    india: 'Asia/Kolkata', delhi: 'Asia/Kolkata', 'new delhi': 'Asia/Kolkata', mumbai: 'Asia/Kolkata', bombay: 'Asia/Kolkata', bangalore: 'Asia/Kolkata', bengaluru: 'Asia/Kolkata', chennai: 'Asia/Kolkata', hyderabad: 'Asia/Kolkata', pune: 'Asia/Kolkata', goa: 'Asia/Kolkata', kolkata: 'Asia/Kolkata', calcutta: 'Asia/Kolkata', ahmedabad: 'Asia/Kolkata',
    uk: 'Europe/London', england: 'Europe/London', britain: 'Europe/London', 'united kingdom': 'Europe/London', ireland: 'Europe/Dublin', france: 'Europe/Paris', germany: 'Europe/Berlin', spain: 'Europe/Madrid', italy: 'Europe/Rome', netherlands: 'Europe/Amsterdam',
    dubai: 'Asia/Dubai', uae: 'Asia/Dubai', 'abu dhabi': 'Asia/Dubai', qatar: 'Asia/Qatar', 'saudi arabia': 'Asia/Riyadh', pakistan: 'Asia/Karachi', nepal: 'Asia/Kathmandu', 'sri lanka': 'Asia/Colombo', bangladesh: 'Asia/Dhaka',
    singapore: 'Asia/Singapore', china: 'Asia/Shanghai', beijing: 'Asia/Shanghai', japan: 'Asia/Tokyo', korea: 'Asia/Seoul', 'south korea': 'Asia/Seoul', philippines: 'Asia/Manila', thailand: 'Asia/Bangkok', indonesia: 'Asia/Jakarta', malaysia: 'Asia/Kuala_Lumpur', 'hong kong': 'Asia/Hong_Kong',
    australia: 'Australia/Sydney', 'new zealand': 'Pacific/Auckland', canada: 'America/Toronto', mexico: 'America/Mexico_City', brazil: 'America/Sao_Paulo',
    'new york': 'America/New_York', 'east coast': 'America/New_York', 'west coast': 'America/Los_Angeles', california: 'America/Los_Angeles', 'los angeles': 'America/Los_Angeles', 'san francisco': 'America/Los_Angeles', seattle: 'America/Los_Angeles', texas: 'America/Chicago', dallas: 'America/Chicago', houston: 'America/Chicago', chicago: 'America/Chicago', denver: 'America/Denver', arizona: 'America/Phoenix', florida: 'America/New_York', hawaii: 'Pacific/Honolulu', alaska: 'America/Anchorage',
    nigeria: 'Africa/Lagos', kenya: 'Africa/Nairobi', 'south africa': 'Africa/Johannesburg', egypt: 'Africa/Cairo', russia: 'Europe/Moscow', moscow: 'Europe/Moscow', turkey: 'Europe/Istanbul'
  };
  function findZone(name) {
    const n = String(name || '').toLowerCase().trim().replace(/^the /, '');
    if (!n) return null;
    const own = (S.get('clocks') || []).find(c => (c.label || '').toLowerCase() === n);
    if (own) return { tz: own.tz, label: own.label };
    if (ALIASES[n]) return { tz: ALIASES[n], label: n.replace(/\b\w/g, c => c.toUpperCase()) };
    const hit = allZones().find(z => cityOf(z).toLowerCase() === n) || allZones().find(z => z.toLowerCase().includes(n.replace(/ /g, '_')));
    return hit ? { tz: hit, label: cityOf(hit) } : null;
  }
  function searchZones(q) {
    q = q.toLowerCase().trim();
    if (!q) return [];
    const out = [];
    Object.entries(ALIASES).forEach(([k, tz]) => { if (k.startsWith(q) && !out.some(o => o.label.toLowerCase() === k)) out.push({ tz, label: k.replace(/\b\w/g, c => c.toUpperCase()) }); });
    allZones().forEach(z => { if (z.toLowerCase().replace(/_/g, ' ').includes(q)) out.push({ tz: z, label: cityOf(z) }); });
    return out.slice(0, 12);
  }
  const homeClocks = () => (S.get('clocks') || []).filter(c => c.home);

  // ---------------------------------------------------------------- tick
  function tick() {
    const d = new Date();
    const h24 = S.get('clock24');
    const h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const hm = h24 ? `${String(h).padStart(2, '0')}:${m}` : `${h % 12 || 12}:${m}`;
    U.$('#tHM').textContent = hm;
    U.$('#tAmpm').textContent = h24 ? '' : (h >= 12 ? 'PM' : 'AM');
    U.$('#tSec').textContent = S.get('showSeconds') ? String(d.getSeconds()).padStart(2, '0') : '';
    U.$('#greet').textContent = greeting(d);
    U.$('#tDate').textContent = dateLine(d);

    // extra clocks on the dashboard clock card
    const zones = homeClocks();
    U.$('#dashZones').innerHTML = zones.map(c => {
      const z = zoneInfo(c.tz, d);
      return `<div class="dz"><span>${U.esc(c.label)}</span><b>${z.time}<small>${z.ampm}</small></b><em>${z.dayLabel === 'Today' ? '' : z.weekday.slice(0, 3)}</em></div>`;
    }).join('');
    updateDim(d);
    U.emit('tick', d);
  }

  function updateDim(d) {
    const dim = U.$('#dim');
    if (!S.get('nightDim')) { dim.style.opacity = 0; return; }
    const h = d.getHours() + d.getMinutes() / 60;
    const start = Number(S.get('dimStart')), end = Number(S.get('dimEnd'));
    const night = start > end ? (h >= start || h < end) : (h >= start && h < end);
    dim.style.opacity = night ? S.get('dimLevel') : 0;
  }

  App.clock = {
    greeting, dateLine, zoneInfo, findZone, searchZones, cityOf, localZone, homeClocks, offsetMinutes,
    start() {
      tick();
      setTimeout(() => { tick(); setInterval(tick, 1000); }, 1000 - (Date.now() % 1000));
    },
    tick
  };
})();

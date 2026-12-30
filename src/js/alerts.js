// Severe weather alerts from the US National Weather Service (api.weather.gov – free, no key).
// Shown on the dashboard and in the weather details. Only life-threatening warnings
// (tornado, extreme wind, flash-flood emergency…) interrupt the home screen, and that can be switched off.
window.App = window.App || {};

(function () {
  const U = App.util;
  const S = App.settings;

  let alerts = [];
  let timer = null;
  let lastError = null;

  const RANK = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1, Unknown: 0 };
  // These interrupt even the home screen (if "speak urgent warnings" is on).
  const URGENT = /tornado warning|tornado emergency|extreme wind warning|flash flood emergency|hurricane warning|storm surge warning|tsunami warning|dust storm warning|particularly dangerous/i;

  function level(a) {
    if (URGENT.test(a.event) || a.severity === 'Extreme') return 'extreme';
    if (/warning/i.test(a.event) || a.severity === 'Severe') return 'warning';
    if (/watch/i.test(a.event)) return 'watch';
    return 'advisory';
  }
  const isUrgent = (a) => level(a) === 'extreme';

  function parse(json) {
    return (json.features || []).map(f => f.properties || {})
      .filter(p => p.status === 'Actual' && p.messageType !== 'Cancel' && p.event)
      .map(p => ({
        id: p.id || p['@id'] || (p.event + p.effective),
        event: p.event,
        severity: p.severity || 'Unknown',
        urgency: p.urgency || '',
        headline: p.headline || p.event,
        description: (p.description || '').trim(),
        instruction: (p.instruction || '').trim(),
        start: new Date(p.onset || p.effective || Date.now()).getTime(),
        end: p.ends || p.expires ? new Date(p.ends || p.expires).getTime() : null,
        sender: p.senderName || 'National Weather Service',
        area: p.areaDesc || ''
      }))
      // the same alert can be issued for several zones – keep one per event
      .filter((a, i, arr) => arr.findIndex(b => b.event === a.event && b.end === a.end) === i)
      .sort((a, b) => (RANK[b.severity] || 0) - (RANK[a.severity] || 0) || a.start - b.start);
  }

  async function refresh() {
    const loc = S.get('location');
    const cc = String(loc.countryCode || '').toUpperCase();
    if (!S.get('alertsEnabled') || loc.lat == null || (cc && cc !== 'US')) {
      set([]);
      return;
    }
    try {
      const r = await window.native.http({
        url: `https://api.weather.gov/alerts/active?point=${(+loc.lat).toFixed(4)},${(+loc.lon).toFixed(4)}`,
        headers: { 'User-Agent': 'DailyAssistant/1.1 (personal home display)', Accept: 'application/geo+json' },
        timeout: 15000
      });
      if (!r.ok) throw new Error('NWS ' + r.status);
      lastError = null;
      set(parse(JSON.parse(r.text)));
    } catch (e) {
      lastError = e.message;
      console.warn('alerts', e.message);
    }
    schedule();
  }

  function set(list) {
    alerts = list.filter(a => !a.end || a.end > Date.now());
    if (App.weather) App.weather.render();
    U.emit('alerts', alerts);
    announceNew();
  }

  function schedule() {
    clearTimeout(timer);
    // check more often while something serious is going on
    const mins = alerts.some(a => level(a) !== 'advisory') ? 2 : 5;
    timer = setTimeout(refresh, mins * 60e3);
  }

  // ---------- life-threatening warnings: speak once + overlay ----------
  function announceNew() {
    if (!S.get('alertsSpeak')) return;
    const seen = new Set(S.get('alertsAnnounced') || []);
    const fresh = alerts.filter(a => isUrgent(a) && !seen.has(a.id));
    if (!fresh.length) return;
    const a = fresh[0];
    fresh.forEach(x => seen.add(x.id));
    S.set('alertsAnnounced', Array.from(seen).slice(-50));
    showWarning(a);
  }

  function firstSentence(s) {
    const m = String(s || '').replace(/\s+/g, ' ').match(/^.*?[.!](\s|$)/);
    return (m ? m[0] : s || '').trim();
  }
  // first two sentences, e.g. "TAKE COVER NOW! Move to a basement or an interior room…"
  function shortInstruction(s) {
    const parts = String(s || '').replace(/\s+/g, ' ').match(/[^.!]+[.!]+/g) || [s || ''];
    return parts.slice(0, 2).join(' ').trim().slice(0, 260);
  }

  function showWarning(a) {
    U.$('#wxWarnKind').textContent = 'Weather warning';
    U.$('#wxWarnTitle').textContent = a.event;
    U.$('#wxWarnTime').textContent = a.end ? `Until ${U.fmtWhen(a.end)}` : '';
    U.$('#wxWarnInstr').textContent = shortInstruction(a.instruction) || firstSentence(a.description);
    const el = U.$('#wxWarn');
    el.classList.remove('hidden');
    App.paintIcons(el);
    requestAnimationFrame(() => el.classList.add('open'));
    window.native.focus();
    if (S.get('desktopNotifications')) window.native.notify(a.event, a.headline);
    U.chime('alert');
    U.emit('alert', a);
    const instr = shortInstruction(a.instruction);
    setTimeout(() => App.speech && App.speech.say(`Weather warning. A ${a.event} is in effect for your area${a.end ? ' until ' + U.fmtTime(a.end) : ''}. ${instr}`), 900);
  }
  function hideWarning() {
    const el = U.$('#wxWarn');
    el.classList.remove('open');
    setTimeout(() => el.classList.add('hidden'), 300);
    if (App.speech) App.speech.stopSpeaking();
    U.emit('alert-closed');
  }

  // ---------- rendering helpers used by weather.js ----------
  function whenText(a) {
    if (!a.end) return '';
    return a.start > Date.now() ? `from ${U.fmtWhen(a.start)}` : `until ${U.fmtWhen(a.end)}`;
  }
  function bannerHTML() {
    if (!alerts.length) return '';
    const a = alerts[0];
    const more = alerts.length - 1;
    return `<button class="wx-alert ${level(a)}" data-open="weather">${App.icon('zap')}<span><b>${U.esc(a.event)}</b> ${U.esc(whenText(a))}</span>${more > 0 ? `<em>+${more}</em>` : ''}</button>`;
  }
  function detailHTML() {
    if (!alerts.length) {
      const cc = String(S.get('location').countryCode || '').toUpperCase();
      return cc && cc !== 'US' ? '' : `<div class="wa-none">${App.icon('check')}No weather alerts for your area${lastError ? ' (couldn\'t check just now)' : ''}.</div>`;
    }
    return `<div class="wa-list">${alerts.map(a => `
      <div class="wa ${level(a)}">
        <div class="wa-head">${App.icon('zap')}<b>${U.esc(a.event)}</b><span>${U.esc(whenText(a))}</span></div>
        ${a.instruction ? `<p class="wa-instr">${U.esc(a.instruction).replace(/\n+/g, '<br>')}</p>` : ''}
        <details><summary>Full details from ${U.esc(a.sender)}</summary><p>${U.esc(a.description).replace(/\n\n+/g, '<br><br>')}</p><p class="wa-area">${U.esc(a.area)}</p></details>
      </div>`).join('')}</div>`;
  }
  function spoken() {
    if (!alerts.length) {
      const cc = String(S.get('location').countryCode || '').toUpperCase();
      return cc && cc !== 'US' ? `Weather alerts are only available for the United States.` : `There are no weather alerts for your area right now.`;
    }
    const parts = alerts.slice(0, 3).map(a => `a ${a.event}${a.end ? ' ' + whenText(a).replace(/(\d):00 /, '$1 ') : ''}`);
    let s = `There ${alerts.length === 1 ? 'is' : 'are'} ${alerts.length} weather alert${alerts.length > 1 ? 's' : ''}: ${parts.join('; ')}.`;
    const ins = firstSentence(alerts[0].instruction);
    if (ins) s += ' ' + ins;
    return s;
  }

  App.alerts = {
    refresh, bannerHTML, detailHTML, spoken, level, showWarning, hideWarning,
    get list() { return alerts; },
    // test helper: inject alerts shaped like the NWS feed
    _inject(json) { set(parse(json)); },
    start() {
      U.$('#wxWarnOk').onclick = hideWarning;
      U.$('#wxWarnDetails').onclick = () => { hideWarning(); App.home.go(1); App.home.openSheet('weather'); };
      // banner in the weather card opens the details
      document.addEventListener('click', (e) => { if (e.target.closest('.wx-alert')) { e.stopPropagation(); App.home.openSheet('weather'); } });
      S.onChange(k => { if (k === 'location' || k === 'alertsEnabled') refresh(); });
      setTimeout(refresh, 3000);
    }
  };
})();

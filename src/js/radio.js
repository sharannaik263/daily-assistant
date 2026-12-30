// Internet radio via the free Radio Browser directory (radio-browser.info, no key).
// Lives on the dashboard; on the home screen it just plays quietly in the background.
window.App = window.App || {};

(function () {
  const U = App.util;
  const S = App.settings;

  const HOSTS = ['https://de1.api.radio-browser.info', 'https://fi1.api.radio-browser.info', 'https://all.api.radio-browser.info'];
  const PLAYABLE = /^(MP3|AAC|AAC\+|OGG|OPUS)$/i;

  // spoken / typed words → Radio Browser tags
  const GENRES = {
    jazz: 'jazz', 'smooth jazz': 'smooth jazz', rock: 'rock', 'classic rock': 'classic rock', pop: 'pop', classical: 'classical',
    country: 'country', news: 'news', 'hip hop': 'hip hop', hiphop: 'hip hop', rap: 'hip hop', 'r&b': 'rnb', rnb: 'rnb', soul: 'soul',
    bollywood: 'bollywood', hindi: 'hindi', indian: 'bollywood', punjabi: 'punjabi', tamil: 'tamil', telugu: 'telugu',
    lofi: 'lofi', 'lo fi': 'lofi', 'lo-fi': 'lofi', study: 'lofi', chill: 'chillout', chillout: 'chillout', relaxing: 'relax', relax: 'relax',
    sleep: 'sleep', ambient: 'ambient', piano: 'piano', blues: 'blues', christmas: 'christmas', '80s': '80s', '90s': '90s', '70s': '70s',
    '60s': '60s', oldies: 'oldies', talk: 'talk', sports: 'sports', edm: 'edm', dance: 'dance', electronic: 'electronic', house: 'house',
    reggae: 'reggae', metal: 'metal', latin: 'latin', 'k-pop': 'k-pop', kpop: 'k-pop', gospel: 'gospel', christian: 'christian',
    folk: 'folk', indie: 'indie', alternative: 'alternative', funk: 'funk', disco: 'disco', npr: 'npr', 'public radio': 'npr'
  };
  const CHIPS = [['Jazz', 'jazz'], ['Pop', 'pop'], ['News', 'news'], ['Classical', 'classical'], ['Bollywood', 'bollywood'], ['Lo-fi', 'lofi'], ['Country', 'country'], ['Rock', 'rock']];

  const audio = new Audio();
  audio.preload = 'none';
  let current = null;        // station object
  let queue = [];            // other results for "next station"
  let qIndex = 0;
  let status = 'idle';       // idle | loading | playing | error
  let ducked = false;
  let failCount = 0;

  // ---------------------------------------------------------------- directory
  async function api(path) {
    let lastErr;
    for (const h of HOSTS) {
      try { return await U.getJSON(h + path, { timeout: 10000, headers: { 'User-Agent': 'DailyAssistant/1.1' } }); } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('radio directory unavailable');
  }
  // HLS (.m3u8) streams – e.g. All India Radio / Vividh Bharati – play through hls.js
  const hlsOK = () => !!(window.Hls && window.Hls.isSupported());
  const isHls = (s) => !!s.hls || /\.m3u8(\?|$)/i.test(s.url_resolved || s.url || '');
  function clean(list) {
    const seen = new Set();
    return (list || [])
      .filter(s => s.url_resolved && s.lastcheckok !== 0 &&
        (isHls(s) ? hlsOK() && /^https:/i.test(s.url_resolved) : PLAYABLE.test(s.codec || '')))
      .map(s => ({
        hls: isHls(s),
        id: s.stationuuid, name: String(s.name || '').trim().replace(/\s+/g, ' '), url: s.url_resolved,
        favicon: /^https:/.test(s.favicon || '') ? s.favicon : '',
        tags: String(s.tags || '').split(',').map(t => t.trim()).filter(Boolean).slice(0, 3),
        country: s.countrycode || '', state: s.state || '', codec: s.codec, bitrate: s.bitrate || 0, votes: s.clickcount || 0
      }))
      .filter(s => { const k = s.name.toLowerCase(); if (!s.name || seen.has(k)) return false; seen.add(k); return true; });
  }
  const q = (o) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const base = { limit: 25, hidebroken: 'true', order: 'clickcount', reverse: 'true' };

  // Best match first: exact/prefix name matches, then stations from your country and state, then popularity.
  function rank(list, query) {
    const loc = S.get('location');
    const cc = String(loc.countryCode || '').toUpperCase();
    const region = String(loc.region || '').toLowerCase();
    const qn = query.toLowerCase();
    const score = (s) => {
      const n = s.name.toLowerCase(), sn = shortName(s).toLowerCase();
      let k = 0;
      if (sn === qn || n === qn) k += 60; else if (n.startsWith(qn) || sn.startsWith(qn)) k += 35; else if (new RegExp(`\\b${qn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(n)) k += 15;
      // every word of the request that appears in the name counts ("akashvani fm gold" → "Akashvani AIR FM Gold")
      qn.split(/\s+/).filter(w => w.length > 1).forEach(w => { if (n.includes(w)) k += 8; });
      if (cc && s.country === cc) k += 12;
      if (region && s.state && s.state.toLowerCase().includes(region)) k += 12;
      return k + Math.log10(1 + s.votes) * 3;
    };
    return list.map(s => [score(s), s]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  }

  async function search(text) {
    const raw = String(text || '').toLowerCase().trim();
    const t = raw.replace(/\b(radio|station|stations|music|channel|some|the|a|songs?|gaane|gane|geet|fm)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t) return clean(await api(`/json/stations/search?${q(Object.assign({}, base, { countrycode: (S.get('location').countryCode || 'US') }))}`));
    // "indian radio", "desi music", "radio from india" → popular stations in India
    if (/^(from )?(india|indian|desi)$/.test(t)) return clean(await api(`/json/stations/search?${q(Object.assign({}, base, { limit: 40, countrycode: 'IN' }))}`));
    if (/^(old|purane|classic|retro|evergreen)( hindi| bollywood)?$/.test(t) && /hindi|bollywood|purane/.test(raw)) {
      // old Hindi film songs: retro / evergreen / legend stations first
      const pool = clean([].concat(
        await api(`/json/stations/search?${q(Object.assign({}, base, { limit: 80, tag: 'bollywood' }))}`).catch(() => []),
        await api(`/json/stations/search?${q(Object.assign({}, base, { limit: 80, tag: 'hindi' }))}`).catch(() => [])));
      const retro = /purane|old|retro|evergreen|golden|gold|classic|nostalgi|lata|kishore|rafi|mukesh|asha|vintage|70s|80s|90s|sadabahar/i;
      return pool.filter(s => retro.test(s.name + ' ' + s.tags.join(' '))).concat(pool.filter(s => !retro.test(s.name + ' ' + s.tags.join(' ')))).slice(0, 25);
    }
    const tag = GENRES[t];
    if (tag) return rank(clean(await api(`/json/stations/search?${q(Object.assign({}, base, { limit: 60, tag, tagExact: 'false' }))}`)), t).slice(0, 25);
    // keep words like "the" and "radio" for names ("The Current", "BBC Radio 1")
    const nameQ = raw.replace(/^(some|a)\s+/, '').replace(/\s+(radio )?station$/, '').trim();
    let res = clean(await api(`/json/stations/search?${q(Object.assign({}, base, { limit: 60, name: nameQ }))}`));
    if (!res.length && nameQ !== t) res = clean(await api(`/json/stations/search?${q(Object.assign({}, base, { limit: 60, name: t }))}`));
    if (!res.length) res = clean(await api(`/json/stations/search?${q(Object.assign({}, base, { tag: t }))}`));
    if (!res.length && t.split(' ').length > 1) {
      // "minnesota public" → try the most distinctive word
      const word = t.split(' ').sort((a, b) => b.length - a.length)[0];
      res = clean(await api(`/json/stations/search?${q(Object.assign({}, base, { name: word }))}`));
    }
    return rank(res, nameQ).slice(0, 25);
  }

  // "The Current - 89.3 KCMP Minnesota Public Radio" → name "The Current", detail "89.3 KCMP Minnesota Public Radio"
  function shortName(s) {
    const parts = String(s && s.name || '').split(/\s+[-|–—:]\s+/);
    return parts[0].length >= 3 && parts.length > 1 ? parts[0] : String(s && s.name || '');
  }
  function nameDetail(s) {
    const parts = String(s && s.name || '').split(/\s+[-|–—:]\s+/);
    return parts.length > 1 && parts[0].length >= 3 ? parts.slice(1).join(' · ') : '';
  }

  // ---------------------------------------------------------------- playback
  const streamUrl = (s) => /^https:/i.test(s.url) ? s.url : `radio://stream/?u=${encodeURIComponent(s.url)}`;
  const targetVolume = () => Math.max(0, Math.min(1, Number(S.get('radioVolume')) || 0));

  let hls = null;
  function dropHls() { if (hls) { try { hls.destroy(); } catch (e) {} hls = null; } }

  function playStation(s, list) {
    if (!s) return;
    if (list) { queue = list; qIndex = Math.max(0, list.findIndex(x => x.id === s.id)); }
    current = s;
    status = 'loading';
    failCount = list ? 0 : failCount;
    dropHls();
    audio.volume = ducked ? targetVolume() * 0.15 : targetVolume();
    if (s.hls && hlsOK()) {
      hls = new window.Hls({ enableWorker: true, lowLatencyMode: false, maxBufferLength: 30 });
      hls.on(window.Hls.Events.ERROR, (ev, data) => {
        if (!data.fatal) return;
        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && !s.__recovered) { s.__recovered = true; hls.recoverMediaError(); return; }
        onFail();
      });
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => audio.play().catch(() => {}));
      hls.loadSource(s.url);
      hls.attachMedia(audio);
    } else {
      audio.src = streamUrl(s);
      audio.play().catch(() => { /* handled by the error event */ });
    }
    S.set('radioLast', s);
    api(`/json/url/${encodeURIComponent(s.id)}`).catch(() => {});   // counts the click (directory etiquette)
    render();
  }
  async function playQuery(text) {
    const list = await search(text);
    if (!list.length) return null;
    playStation(list[0], list);
    return list[0];
  }
  function resume() {
    const s = current || S.get('radioLast');
    if (!s) return false;
    playStation(s, queue.length ? null : [s]);
    return true;
  }
  function stop() {
    dropHls();
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    window.native.radioStop();
    status = 'idle';
    render();
  }
  function next(d = 1) {
    if (queue.length < 2) return false;
    qIndex = (qIndex + d + queue.length) % queue.length;
    playStation(queue[qIndex]);
    return true;
  }
  function setVolume(v) {
    v = Math.max(0, Math.min(1, v));
    S.set('radioVolume', +v.toFixed(2));
    if (!ducked) audio.volume = v;
    render(true);
  }

  audio.addEventListener('playing', () => { status = 'playing'; failCount = 0; render(); });
  audio.addEventListener('pause', () => { if (status === 'playing') { status = 'idle'; render(); } });
  // broken stream → quietly try the next one
  function onFail() {
    failCount++;
    if (failCount <= 4 && queue.length > 1) { next(1); return; }
    dropHls();
    status = 'error';
    render();
  }
  audio.addEventListener('error', () => {
    if (hls || !audio.getAttribute('src')) return;   // hls.js reports its own errors
    onFail();
  });

  // turn the music down while the assistant is listening/talking or an alarm rings
  function duck(on) {
    ducked = on;
    if (status === 'idle') return;
    const to = on ? targetVolume() * 0.15 : targetVolume();
    const from = audio.volume;
    const t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 400);
      audio.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k < 1) requestAnimationFrame(step);
    };
    step();
  }

  // ---------------------------------------------------------------- favourites
  const favs = () => S.get('radioFavorites') || [];
  const isFav = (s) => !!s && favs().some(f => f.id === s.id);
  function toggleFav(s = current) {
    if (!s) return false;
    const list = favs();
    S.set('radioFavorites', isFav(s) ? list.filter(f => f.id !== s.id) : list.concat([s]));
    render();
    return isFav(s);
  }

  // ---------------------------------------------------------------- dashboard card
  function art(s) {
    return s && s.favicon ? `<span class="rc-art" style="background-image:url('${U.esc(s.favicon)}')"></span>` : `<span class="rc-art noimg">${App.icon('radio')}</span>`;
  }
  function render(volumeOnly = false) {
    const card = U.$('#radioCard');
    if (!card) return;
    if (volumeOnly && card.querySelector('.rc-vol input')) { card.querySelector('.rc-vol input').value = targetVolume(); return; }
    const s = current || S.get('radioLast');
    const playing = status === 'playing' || status === 'loading';
    const sub = status === 'loading' ? 'Tuning in…' : status === 'error' ? 'Couldn\'t play this station' : s ? (nameDetail(s) || [s.tags.join(', '), s.country].filter(Boolean).join(' · ') || 'Radio') : 'Say “play jazz” or pick a genre';
    card.classList.toggle('playing', status === 'playing');
    card.innerHTML = `
      ${art(s)}
      <div class="rc-info">
        <div class="rc-name"><span>${s ? U.esc(shortName(s)) : 'Radio'}</span>${status === 'playing' ? '<span class="eq"><i></i><i></i><i></i></span>' : ''}</div>
        <div class="rc-sub">${U.esc(sub)}</div>
      </div>
      ${playing || s ? `
      <div class="rc-ctl">
        <button class="icon-btn sm" data-r="toggle" title="${playing ? 'Stop' : 'Play'}">${App.icon(playing ? 'pause' : 'play')}</button>
        <button class="icon-btn sm" data-r="next" title="Next station" ${queue.length > 1 ? '' : 'disabled'}>${App.icon('next')}</button>
        <button class="icon-btn sm ${isFav(s) ? 'fav' : ''}" data-r="fav" title="Favourite">${App.icon('star')}</button>
        <label class="rc-vol" title="Volume">${App.icon('volume')}<input type="range" min="0" max="1" step="0.05" value="${targetVolume()}"></label>
      </div>` : ''}
      ${!s ? `<div class="rc-chips">${CHIPS.slice(0, 6).map(([l, t]) => `<button class="chip-btn" data-genre="${t}">${l}</button>`).join('')}</div>` : ''}
      <button class="icon-btn sm rc-browse" data-r="browse" title="Browse stations">${App.icon('search')}</button>`;
  }

  function bindCard() {
    const card = U.$('#radioCard');
    card.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-r], [data-genre]');
      if (!b) return;
      if (b.dataset.genre) { status = 'loading'; current = { name: 'Finding ' + b.textContent + ' stations…', tags: [], id: '' }; render(); if (!await playQuery(b.dataset.genre)) { status = 'error'; render(); } return; }
      const r = b.dataset.r;
      if (r === 'toggle') { if (status === 'playing' || status === 'loading') stop(); else resume(); }
      if (r === 'next') next(1);
      if (r === 'fav') toggleFav();
      if (r === 'browse') App.home.openSheet('radio');
    });
    card.addEventListener('input', (e) => { if (e.target.type === 'range') setVolume(+e.target.value); });
  }

  // ---------------------------------------------------------------- browse sheet
  function renderSheet(body) {
    const stationRow = (s, i, listName) => `
      <li data-i="${i}" data-list="${listName}" class="${current && current.id === s.id && status !== 'idle' ? 'now' : ''}">
        ${art(s)}
        <div class="rs-main"><b>${U.esc(s.name)}</b><span>${U.esc([s.tags.join(', '), s.country, s.bitrate ? s.bitrate + ' kbps' : ''].filter(Boolean).join(' · '))}</span></div>
        <button class="icon-btn xs rs-fav ${isFav(s) ? 'fav' : ''}" title="Favourite">${App.icon('star')}</button>
      </li>`;
    let results = [];
    body.innerHTML = `
      <div class="rs-search">${App.icon('search')}<input id="rsInput" placeholder="Search stations, e.g. “The Current”, “BBC”, “jazz”…" autocomplete="off"><button class="btn sm" id="rsGo">Search</button></div>
      <div class="rs-chips">${CHIPS.concat([['Hindi', 'hindi'], ['India', 'india'], ['Old Hindi', 'old hindi songs'], ['All India Radio', 'all india radio'], ['Chill', 'chillout'], ['80s', '80s'], ['Talk', 'talk']]).map(([l, t]) => `<button class="chip-btn" data-genre="${t}">${l}</button>`).join('')}</div>
      ${favs().length ? `<h3 class="wd-h">Favourites</h3><ul class="rs-list" id="rsFavs">${favs().map((s, i) => stationRow(s, i, 'favs')).join('')}</ul>` : ''}
      <h3 class="wd-h" id="rsTitle">Popular near you</h3>
      <ul class="rs-list" id="rsResults"><li class="rs-empty">Loading…</li></ul>`;
    const show = (list, title) => {
      results = list;
      U.$('#rsTitle').textContent = title;
      U.$('#rsResults').innerHTML = list.length ? list.map((s, i) => stationRow(s, i, 'results')).join('') : '<li class="rs-empty">No stations found. Try another search.</li>';
    };
    const run = async (text, title) => {
      U.$('#rsResults').innerHTML = '<li class="rs-empty">Searching…</li>';
      try { show(await search(text), title || `Results for “${text}”`); } catch (e) { U.$('#rsResults').innerHTML = '<li class="rs-empty">Couldn\'t reach the radio directory. Check the internet connection.</li>'; }
    };
    run('', 'Popular near you');
    U.$('#rsGo').onclick = () => { const v = U.$('#rsInput').value.trim(); if (v) run(v); };
    U.$('#rsInput').onkeydown = (e) => { if (e.key === 'Enter') { const v = e.target.value.trim(); if (v) run(v); } };
    body.onclick = (e) => {
      const g = e.target.closest('[data-genre]');
      if (g) { run(g.dataset.genre, `${g.textContent} stations`); return; }
      const li = e.target.closest('li[data-i]');
      if (!li) return;
      const list = li.dataset.list === 'favs' ? favs() : results;
      const s = list[+li.dataset.i];
      if (e.target.closest('.rs-fav')) { const on = toggleFav(s); e.target.closest('.rs-fav').classList.toggle('fav', on); return; }
      playStation(s, list);
      U.$$('.rs-list li').forEach(x => x.classList.remove('now'));
      li.classList.add('now');
    };
  }

  App.radio = {
    search, playQuery, playStation, resume, stop, next, setVolume, toggleFav, renderSheet, shortName,
    get playing() { return status === 'playing' || status === 'loading'; },
    get current() { return current; },
    get favorites() { return favs(); },
    get volume() { return targetVolume(); },
    start() {
      bindCard();
      render();
      U.on('voice-state', (st) => duck(['listening', 'thinking', 'speaking'].includes(st)));
      U.on('alert', () => duck(true));
      U.on('alert-closed', () => duck(['listening', 'thinking', 'speaking'].includes(App.speech.state)));
    }
  };
})();

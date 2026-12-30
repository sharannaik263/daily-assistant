// Home screen (ambient photo frame), page swiping, detail sheets, world clocks, first-run setup.
window.App = window.App || {};

(function () {
  const U = App.util;
  const S = App.settings;

  let page = 0;
  const pageCount = 2;

  // ================================================================ pager
  function go(p, { instant = false } = {}) {
    page = U.clamp(p, 0, pageCount - 1);
    const track = U.$('#track');
    track.style.transition = instant ? 'none' : '';
    track.style.transform = `translateX(${-page * 100}vw)`;
    U.$('#pager').dataset.page = page;
    document.body.dataset.page = page;
    U.$$('#pagerDots button').forEach(b => b.classList.toggle('active', +b.dataset.page === page));
    if (page === 1) requestAnimationFrame(() => { App.weather.fit(); U.fitChildren(U.$('#newsList')); });
    U.emit('page', page);
  }

  function bindSwipe() {
    const pager = U.$('#pager');
    const track = U.$('#track');
    let sx = 0, sy = 0, dx = 0, dragging = false, down = false, t0 = 0, pid = null;
    let onNews = false;   // drag started on the home-screen headline → swipe through stories instead of pages
    const W = () => window.innerWidth;
    const newsEl = U.$('#homeNews');

    pager.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('input, textarea, select')) return;
      down = true; dragging = false; sx = e.clientX; sy = e.clientY; dx = 0; t0 = Date.now(); pid = e.pointerId;
      onNews = page === 0 && !!e.target.closest('#homeNews') && (App.news.items || []).length > 1;
    });
    window.addEventListener('pointermove', (e) => {
      if (!down || e.pointerId !== pid) return;
      dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (!dragging) {
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          dragging = true;
          if (onNews) newsEl.style.transition = 'none'; else track.style.transition = 'none';
          try { pager.setPointerCapture(pid); } catch (err) {}
        } else return;
      }
      if (onNews) {
        newsEl.style.transform = `translateX(${dx * 0.6}px)`;
        newsEl.style.opacity = String(Math.max(0.15, 1 - Math.abs(dx) / 500));
        return;
      }
      let off = -page * W() + dx;
      // rubber band at the ends
      if (off > 0) off = off * 0.3;
      const min = -(pageCount - 1) * W();
      if (off < min) off = min + (off - min) * 0.3;
      track.style.transform = `translateX(${off}px)`;
    });
    const end = (e) => {
      if (!down || (e && e.pointerId !== pid)) return;
      down = false;
      if (!dragging) return;
      dragging = false;
      const fast = Math.abs(dx) / Math.max(1, Date.now() - t0) > 0.5;
      if (onNews) {
        newsEl.style.transition = '';
        newsEl.style.transform = '';
        newsEl.style.opacity = '';
        if (Math.abs(dx) > 60 || (fast && Math.abs(dx) > 25)) stepNews(dx < 0 ? 1 : -1);
        const stopN = (ev) => { ev.stopPropagation(); ev.preventDefault(); window.removeEventListener('click', stopN, true); };
        window.addEventListener('click', stopN, true);
        setTimeout(() => window.removeEventListener('click', stopN, true), 50);
        return;
      }
      let target = page;
      if (dx < -W() * 0.18 || (fast && dx < -40)) target = page + 1;
      if (dx > W() * 0.18 || (fast && dx > 40)) target = page - 1;
      go(target);
      // swallow the click that follows a drag
      const stop = (ev) => { ev.stopPropagation(); ev.preventDefault(); window.removeEventListener('click', stop, true); };
      window.addEventListener('click', stop, true);
      setTimeout(() => window.removeEventListener('click', stop, true), 50);
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);

    // two-finger swipe on a touchpad / horizontal mouse wheel
    let acc = 0, lock = false, accT = null;
    pager.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || lock) return;
      acc += e.deltaX;
      clearTimeout(accT); accT = setTimeout(() => { acc = 0; }, 200);
      if (Math.abs(acc) > 80) {
        go(page + (acc > 0 ? 1 : -1));
        acc = 0; lock = true; setTimeout(() => { lock = false; }, 700);
      }
    }, { passive: true });

    U.$$('#pagerDots button').forEach(b => b.onclick = () => go(+b.dataset.page));
  }

  // ================================================================ home overlays
  function renderTime(d) {
    const h24 = S.get('clock24');
    const h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    U.$('#homeTime').textContent = h24 ? `${String(h).padStart(2, '0')}:${m}` : `${h % 12 || 12}:${m}`;
    U.$('#homeDay').textContent = U.DAYS[d.getDay()].slice(0, 3);
    const zones = App.clock.homeClocks();
    const zEl = U.$('#homeZones');
    zEl.classList.toggle('hidden', !zones.length);
    zEl.innerHTML = zones.map(c => {
      const z = App.clock.zoneInfo(c.tz, d);
      return `<span class="hz"><b>${U.esc(c.label)}</b>${z.time} ${z.ampm}${z.dayLabel !== 'Today' ? ` <em>${z.weekday.slice(0, 3)}</em>` : ''}</span>`;
    }).join('');
  }

  function renderWeather() {
    const el = U.$('#homeWx');
    const w = App.weather.data;
    if (!w || !S.get('homeWeather')) { el.innerHTML = ''; el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const info = App.icons.weatherInfo(w.current.code, w.current.isDay);
    el.innerHTML = `<span class="hw-temp">${App.weather.T(w.current.temp)}°</span><span class="hw-icon">${info.svg}</span>`;
    el.title = `${info.label} · tap for details`;
  }

  // one headline at a time, rotating, fresh stories first
  const NEWS_MAX = 10;
  let newsIdx = 0, newsT = null, newsAnimT = null;
  function renderNews(animate = true, dir = 1) {
    const el = U.$('#homeNews');
    const items = (App.news.items || []).slice(0, NEWS_MAX);
    if (!items.length || !S.get('homeNews')) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    newsIdx = ((newsIdx % items.length) + items.length) % items.length;
    const it = items[newsIdx];
    const html = `
      ${it.image ? `<span class="hn-img" style="background-image:url('${U.esc(it.image)}')"></span>` : `<span class="hn-img noimg">${App.icon('news')}</span>`}
      <span class="hn-text">
        <span class="hn-title">${U.esc(it.title)}</span>
        <span class="hn-src">${it.fresh ? '<b>New</b> · ' : ''}${U.esc(it.source)} · ${U.relTime(it.date)}</span>
        <span class="hn-dots">${items.map((_, i) => `<i class="${i === newsIdx ? 'on' : ''}"></i>`).join('')}</span>
      </span>`;
    clearTimeout(newsAnimT);
    if (!animate) { el.innerHTML = html; return; }
    el.classList.remove('in-left', 'in-right');
    el.classList.add(dir > 0 ? 'out-left' : 'out-right');
    newsAnimT = setTimeout(() => {
      el.innerHTML = html;
      el.classList.remove('out-left', 'out-right');
      el.classList.add(dir > 0 ? 'in-right' : 'in-left');
      void el.offsetWidth;
      el.classList.remove('in-left', 'in-right');
    }, 280);
  }
  function startNewsRotation() {
    clearInterval(newsT);
    const secs = Math.max(5, Number(S.get('newsInterval')) || 20);
    newsT = setInterval(() => { newsIdx++; renderNews(true, 1); }, secs * 1000);
  }
  // swipe / arrow through the stories; restarts the timer so the one you picked stays up
  function stepNews(d) {
    newsIdx += d;
    renderNews(true, d);
    startNewsRotation();
  }

  function renderReminder() {
    const el = U.$('#homeRem');
    const next = App.reminders.upcoming().find(r => r.due - Date.now() < 24 * 3600e3);
    if (!next) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const icon = next.kind === 'timer' ? 'timer' : next.kind === 'alarm' ? 'alarm' : 'bell';
    const left = next.due - Date.now();
    const when = left < 3600e3 ? `in ${U.countdown(left)}` : U.fmtTime(next.due);
    const more = App.reminders.upcoming().length - 1;
    el.innerHTML = `${App.icon(icon)}<span>${U.esc(next.text)}</span><b>${when}</b>${more > 0 ? `<em>+${more}</em>` : ''}`;
  }

  // ================================================================ sheets
  let sheetKind = null;
  function openSheet(kind) {
    sheetKind = kind;
    const body = U.$('#sheetBody');
    const actions = U.$('#sheetActions');
    actions.innerHTML = '';
    body.onclick = null;
    U.$('#sheet').dataset.kind = kind;
    if (kind === 'weather') {
      U.$('#sheetTitle').textContent = 'Weather';
      App.weather.renderDetail(body);
    } else if (kind === 'news') {
      U.$('#sheetTitle').textContent = 'Top news';
      actions.innerHTML = `<button class="btn sm ghost" id="sheetRefresh">${App.icon('refresh')}Refresh</button>`;
      U.$('#sheetRefresh').onclick = async () => { await App.news.refresh(); App.news.renderDetail(body); };
      App.news.renderDetail(body);
    } else if (kind === 'radio') {
      U.$('#sheetTitle').textContent = 'Radio';
      App.radio.renderSheet(body);
    } else if (kind === 'clocks') {
      U.$('#sheetTitle').textContent = 'Clocks';
      renderClocks(body);
    }
    App.paintIcons(U.$('#sheet'));
    U.$('#sheet').classList.remove('hidden');
    U.$('#sheetScrim').classList.remove('hidden');
    requestAnimationFrame(() => { U.$('#sheet').classList.add('open'); U.$('#sheetScrim').classList.add('open'); });
  }
  function closeSheet() {
    if (!sheetKind) return;
    sheetKind = null;
    U.$('#sheet').classList.remove('open');
    U.$('#sheetScrim').classList.remove('open');
    setTimeout(() => { if (!sheetKind) { U.$('#sheet').classList.add('hidden'); U.$('#sheetScrim').classList.add('hidden'); } }, 300);
  }

  // ---------------------------------------------------------------- world clocks
  function renderClocks(body) {
    const local = App.clock.localZone();
    body.innerHTML = `
      <div class="cl-local">
        <div class="cl-big" data-tz="">--:--</div>
        <div class="cl-date">${App.clock.dateLine(new Date())} · ${U.esc(App.clock.cityOf(local))} (local)</div>
      </div>
      <div class="cl-grid" id="clGrid"></div>
      <div class="cl-add">
        <div class="cl-add-row">${App.icon('globe')}<input id="clSearch" placeholder="Add a clock: type a city or country (e.g. India, London, Tokyo)…" autocomplete="off"></div>
        <div class="cl-results" id="clResults"></div>
      </div>`;
    drawClockCards();
    const input = U.$('#clSearch');
    input.oninput = () => {
      const res = App.clock.searchZones(input.value);
      U.$('#clResults').innerHTML = res.map((r, i) => {
        const z = App.clock.zoneInfo(r.tz);
        return `<button class="cl-res" data-i="${i}"><b>${U.esc(r.label)}</b><span>${U.esc(r.tz.replace(/_/g, ' '))}</span><em>${z.time} ${z.ampm}</em></button>`;
      }).join('');
      U.$('#clResults').onclick = (e) => {
        const b = e.target.closest('.cl-res');
        if (!b) return;
        const r = res[+b.dataset.i];
        const clocks = (S.get('clocks') || []).slice();
        clocks.push({ id: U.uid(), tz: r.tz, label: r.label, home: clocks.filter(c => c.home).length < 2 });
        S.set('clocks', clocks);
        input.value = ''; U.$('#clResults').innerHTML = '';
        drawClockCards();
        App.clock.tick();
      };
    };
    tickClocks();
  }
  function drawClockCards() {
    const grid = U.$('#clGrid');
    if (!grid) return;
    const clocks = S.get('clocks') || [];
    grid.innerHTML = clocks.length ? clocks.map(c => `
      <div class="cl-card" data-id="${c.id}">
        <div class="cl-top">
          <input class="cl-label" value="${U.esc(c.label)}" title="Rename">
          <button class="icon-btn xs cl-del" title="Remove">${App.icon('trash')}</button>
        </div>
        <div class="cl-time" data-tz="${U.esc(c.tz)}">--:--</div>
        <div class="cl-sub" data-sub="${U.esc(c.tz)}"></div>
        <label class="cl-home"><input type="checkbox" ${c.home ? 'checked' : ''}><span>Show on home screen</span></label>
      </div>`).join('') : `<p class="s-note">No extra clocks yet. Add one below.</p>`;
    grid.oninput = grid.onchange = (e) => {
      const card = e.target.closest('.cl-card');
      if (!card) return;
      const clocks2 = (S.get('clocks') || []).map(c => Object.assign({}, c));
      const c = clocks2.find(x => x.id === card.dataset.id);
      if (!c) return;
      if (e.target.classList.contains('cl-label')) c.label = e.target.value.trim() || App.clock.cityOf(c.tz);
      if (e.target.type === 'checkbox') c.home = e.target.checked;
      S.set('clocks', clocks2);
      App.clock.tick();
    };
    grid.onclick = (e) => {
      const del = e.target.closest('.cl-del');
      if (!del) return;
      const id = del.closest('.cl-card').dataset.id;
      S.set('clocks', (S.get('clocks') || []).filter(c => c.id !== id));
      drawClockCards();
      App.clock.tick();
    };
    tickClocks();
  }
  function tickClocks() {
    if (sheetKind !== 'clocks') return;
    const d = new Date();
    const big = U.$('.cl-big');
    if (big) big.innerHTML = `${U.fmtTime(d, { ampm: false })}<small>${S.get('clock24') ? '' : (d.getHours() >= 12 ? 'PM' : 'AM')}</small>`;
    U.$$('.cl-time[data-tz]').forEach(el => {
      const z = App.clock.zoneInfo(el.dataset.tz, d);
      el.innerHTML = `${z.time}<small>${z.ampm}</small>`;
      el.closest('.cl-card').classList.toggle('night', !!z.night);
    });
    U.$$('.cl-sub[data-sub]').forEach(el => {
      const z = App.clock.zoneInfo(el.dataset.sub, d);
      el.textContent = `${z.dayLabel === 'Today' ? 'Today' : z.weekday + ' (' + z.dayLabel.toLowerCase() + ')'} · ${z.offLabel}`;
    });
  }

  // ================================================================ cursor / controls autohide
  let idleT = null;
  function poke() {
    document.body.classList.add('active');
    document.body.classList.remove('hide-cursor');
    clearTimeout(idleT);
    idleT = setTimeout(() => {
      if (U.$('#powerMenu') && !U.$('#powerMenu').classList.contains('hidden')) return;
      document.body.classList.remove('active');
      if (page === 0 && !sheetKind && !App.settingsUI.isOpen) document.body.classList.add('hide-cursor');
    }, document.body.classList.contains('touch') ? 5000 : 3000);
  }

  // ================================================================ first-run setup
  function maybeSetup() {
    if (S.get('setupDone')) return;
    const el = U.$('#setup');
    el.classList.remove('hidden');
    App.paintIcons(el);
    U.$('#setupName').value = S.get('name') || '';
    U.$('#setupWake').value = S.get('wakeWord') || 'hey surface';
    U.$('#setupIndia').checked = (S.get('clocks') || []).some(c => c.tz === 'Asia/Kolkata' && c.home);
    let folder = S.get('photoFolder');
    const label = () => { if (!folder) U.$('#setupFolder').textContent = `Pictures folder (${App.photos.count} photos)`; };
    if (folder) U.$('#setupFolder').textContent = folder; else label();
    U.on('photos', label);
    U.$('#setupChoose').onclick = async () => {
      const f = await window.native.chooseFolder();
      if (f) { folder = f; U.$('#setupFolder').textContent = f; }
    };
    U.$('#setupDone').onclick = async () => {
      const wake = U.$('#setupWake').value.trim().toLowerCase() || 'hey surface';
      const bad = await App.speech.unknownWords(wake);
      if (bad.length) { U.toast(`The voice model doesn't know "${bad.join(', ')}". Pick a different wake word.`, 5000); return; }
      S.set('name', U.$('#setupName').value.trim());
      if (wake !== S.get('wakeWord')) {
        S.set('wakeWord', wake);
        if (!/surface/.test(wake)) S.set('wakeAliases', '');
      }
      let clocks = (S.get('clocks') || []).filter(c => c.tz !== 'Asia/Kolkata');
      if (U.$('#setupIndia').checked) clocks = [{ id: 'india', tz: 'Asia/Kolkata', label: 'India', home: true }].concat(clocks);
      S.set('clocks', clocks);
      if (folder && folder !== S.get('photoFolder')) S.set('photoFolder', folder);
      S.set('setupDone', true);
      el.classList.add('hidden');
      App.clock.tick();
      U.toast(`All set! Say “${App.speech.wakeLabel()}” any time.`, 5000);
    };
  }

  App.home = {
    go, openSheet, closeSheet, poke, maybeSetup, stepNews,
    get newsIndex() { return newsIdx; },
    get page() { return page; },
    get sheetOpen() { return !!sheetKind; },
    start() {
      bindSwipe();
      go(0, { instant: true });
      U.on('tick', (d) => { renderTime(d); tickClocks(); if (d.getSeconds() % 1 === 0) renderReminder(); });
      U.on('weather-render', renderWeather);
      U.on('news', () => {
        const items = App.news.items || [];
        const fresh = items.slice(0, 10).findIndex(i => i.fresh);
        newsIdx = fresh >= 0 ? fresh : 0;
        renderNews();
        startNewsRotation();
      });
      U.on('reminders', renderReminder);
      S.onChange((k) => {
        if (k === 'homeNews') renderNews(false);
        if (k === 'newsInterval') startNewsRotation();
        if (k === 'homeWeather' || k === 'tempUnit') renderWeather();
      });

      U.$('#homeClockBtn').addEventListener('click', (e) => { if (!e.target.closest('#homeWx')) openSheet('clocks'); });
      U.$('#homeWx').addEventListener('click', (e) => { e.stopPropagation(); openSheet('weather'); });
      U.$('#homeZones').onclick = () => openSheet('clocks');
      U.$('#homeNews').onclick = () => openSheet('news');
      U.$('#homeRem').onclick = () => go(1);
      U.$('#clockCard').addEventListener('click', () => openSheet('clocks'));
      U.$('#sheetClose').onclick = closeSheet;
      U.$('#sheetScrim').onclick = closeSheet;

      ['mousemove', 'pointerdown', 'keydown', 'wheel'].forEach(ev => document.addEventListener(ev, poke, { passive: true }));
      poke();
      renderTime(new Date());
    }
  };
})();

// Settings drawer.
window.App = window.App || {};

(function () {
  const U = App.util;
  const S = App.settings;

  let built = false;

  // ---------- control builders ----------
  function row(label, control, hint) {
    return `<div class="s-row"><div class="s-label"><span>${label}</span>${hint ? `<small>${hint}</small>` : ''}</div><div class="s-ctl">${control}</div></div>`;
  }
  const toggle = (key) => `<label class="switch"><input type="checkbox" data-key="${key}" ${S.get(key) ? 'checked' : ''}><span></span></label>`;
  const select = (key, opts) => `<select data-key="${key}">${opts.map(([v, l]) => `<option value="${U.esc(v)}" ${String(S.get(key)) === String(v) ? 'selected' : ''}>${U.esc(l)}</option>`).join('')}</select>`;
  const text = (key, ph = '') => `<input type="text" data-key="${key}" value="${U.esc(S.get(key))}" placeholder="${U.esc(ph)}">`;
  const range = (key, min, max, step, suffix = '') => `<div class="range"><input type="range" data-key="${key}" data-num="1" min="${min}" max="${max}" step="${step}" value="${S.get(key)}"><output>${S.get(key)}${suffix}</output></div>`;
  const section = (title, icon, body) => `<section class="s-sec"><h3>${App.icon(icon)}${title}</h3>${body}</section>`;

  const hours = Array.from({ length: 24 }, (_, h) => [h, U.fmtTime(new Date(2020, 0, 1, h, 0))]);

  function build() {
    const loc = S.get('location');
    const body = U.$('#settingsBody');
    body.innerHTML =
      section('General', 'settings',
        row('Your name', text('name', 'e.g. Sharan'), 'Used in greetings') +
        row('24-hour clock', toggle('clock24')) +
        row('Show seconds', toggle('showSeconds')) +
        row('Temperature', select('tempUnit', [['auto', 'Automatic'], ['C', 'Celsius (°C)'], ['F', 'Fahrenheit (°F)']])) +
        row('Wind speed', select('windUnit', [['auto', 'Automatic'], ['kmh', 'km/h'], ['mph', 'mph']]))
      ) +
      section('Location', 'pin',
        `<div class="s-note" id="locNow">${loc.name ? `Current: <b>${U.esc(loc.name)}${loc.country ? ', ' + U.esc(loc.country) : ''}</b> (${loc.mode === 'auto' ? 'detected automatically' : 'set manually'})` : 'Location not set yet'}</div>
         <div class="s-inline"><input type="text" id="locSearch" placeholder="Search a city…"><button class="btn" id="locGo">Search</button><button class="btn ghost" id="locAuto">Use automatic</button></div>
         <div class="loc-results" id="locResults"></div>` +
        `<h4 class="s-sub">Severe weather alerts (US)</h4>` +
        row('Weather alerts', toggle('alertsEnabled'), 'Official National Weather Service warnings, shown on the dashboard') +
        row('Speak urgent warnings', toggle('alertsSpeak'), 'Tornado warnings and other life‑threatening alerts interrupt the home screen once')
      ) +
      section('Home screen', 'clock',
        row('Show a news headline', toggle('homeNews'), 'One headline that rotates and updates as news comes in. Swipe it to see the next story') +
        row('Change headline every', select('newsInterval', [[10, '10 seconds'], [15, '15 seconds'], [20, '20 seconds'], [30, '30 seconds'], [45, '45 seconds'], [60, '1 minute'], [120, '2 minutes'], [300, '5 minutes']])) +
        row('Show the weather', toggle('homeWeather')) +
        row('Extra clocks', `<button class="btn sm" id="manageClocks">Manage clocks…</button>`, (App.clock.homeClocks().map(c => c.label).join(', ') || 'None') + ' shown on the home screen') +
        row('Return to home screen', select('idleReturnMinutes', [[0, 'Never'], [1, 'After 1 minute idle'], [2, 'After 2 minutes idle'], [5, 'After 5 minutes idle'], [10, 'After 10 minutes idle']]), 'Swipe left (or press D) to see the detailed dashboard')
      ) +
      section('Photos', 'photo',
        `<div class="s-note">Folder: <b id="photoFolderLbl">${U.esc(S.get('photoFolder') || 'Pictures (default)')}</b> · <span id="photoCount">${App.photos.count}</span> photos</div>
         <div class="s-inline"><button class="btn" id="photoChoose">Choose folder…</button><button class="btn ghost" id="photoReload">Rescan</button></div>` +
        row('Change photo every', select('photoInterval', [[5, '5 seconds'], [8, '8 seconds'], [10, '10 seconds'], [15, '15 seconds'], [20, '20 seconds'], [30, '30 seconds'], [45, '45 seconds'], [60, '1 minute'], [120, '2 minutes'], [300, '5 minutes'], [600, '10 minutes'], [1800, '30 minutes']])) +
        row('Shuffle', toggle('photoShuffle')) +
        row('Slow zoom (Ken Burns)', toggle('photoKenBurns')) +
        row('Home screen photos', select('photoFit', [['cover', 'Fill the screen'], ['contain', 'Show whole photo']]), 'Portrait photos are always shown whole')
      ) +
      section('News', 'news',
        `<div class="s-checks">${Object.entries(App.news.SOURCES).map(([k, v]) => `<label class="chk"><input type="checkbox" data-news="${k}" ${(S.get('newsSources') || []).includes(k) ? 'checked' : ''}><span>${U.esc(v.label)}</span></label>`).join('')}</div>` +
        row('Google News region', select('newsRegion', Object.entries(App.news.REGIONS))) +
        row('Extra RSS feeds', `<textarea data-key="customFeeds" rows="2" placeholder="https://example.com/rss (one per line)">${U.esc(S.get('customFeeds'))}</textarea>`)
      ) +
      section('Voice', 'mic',
        row('Voice commands', toggle('voiceEnabled'), 'Offline speech recognition, nothing is sent online') +
        row('Wake phrase', `<input type="text" id="wakeInput" value="${U.esc(S.get('wakeWord'))}" placeholder="hey surface">`, 'Anything you like, e.g. “hey computer”, “ok jarvis”, “hey friday”') +
        `<div class="s-note" id="wakeMsg"></div>` +
        row('Sound-alike words', text('wakeAliases', 'e.g. service, surfaces'), 'Words it mishears your wake word as (comma separated)') +
        `<div class="heard" id="heardBox"><span>Live test: say your wake phrase…</span><b id="heardText"></b></div>` +
        row('Microphone', `<select id="micSel"><option value="">Default microphone</option></select>`) +
        row('Microphone sensitivity', select('micSensitivity', [['low', 'Low (noisy room)'], ['normal', 'Normal'], ['high', 'High (recommended)'], ['max', 'Maximum (hears from far away)']]), 'Higher hears quieter and farther voices, but may wake up by mistake more often') +
        `<div class="mic-meter" id="micMeter"><span>Mic level</span><div class="mm-bar"><i id="mmFill"></i></div><em id="mmGain"></em></div>` +
        row('Noise suppression', toggle('micNoiseSuppression'), 'Turn off if it struggles to hear you from across the room') +
        row('Speak replies', toggle('ttsEnabled')) +
        row('Voice', `<div class="s-inline tight"><select id="voiceSel"><option value="">Automatic</option></select><button class="btn ghost sm" id="voiceTest">Test</button></div>`) +
        row('Speaking speed', range('ttsRate', 0.6, 1.6, 0.05, '×')) +
        row('Read reminders aloud', toggle('speakReminders')) +
        row('Windows notifications', toggle('desktopNotifications'), 'Also pop up a notification for reminders')
      ) +
      section('Assistant brain (AI)', 'smile',
        `<p class="s-note">Built-in commands (time, weather, news, reminders, notes, photos) always work. The AI is only used for open questions.</p>` +
        row('Answer questions with', select('aiProvider', [['auto', 'Automatic (best available)'], ['ollama', 'Ollama only (local, private)'], ['cloud', 'Free cloud AI (needs free key)'], ['free', 'Pollinations (no key, unreliable)'], ['wiki', 'Wikipedia only'], ['off', 'Off (built-in commands only)']]), 'Automatic tries Ollama → cloud AI → Pollinations → Wikipedia') +
        `<h4 class="s-sub">Ollama (runs on your PC, free & private)</h4>` +
        row('Ollama address', text('ollamaUrl', 'http://localhost:11434'), 'Can be another PC on your network') +
        row('Ollama model', `<div class="s-inline tight"><select id="ollamaSel"><option value="">First available</option></select></div>`) +
        `<h4 class="s-sub">Free cloud AI (optional)</h4>` +
        `<p class="s-note">Gemini, Groq and OpenRouter give a free API key. No card needed. Get one, paste it here. <a href="#" id="cloudKeyLink">Get a key ↗</a></p>` +
        row('Service', select('cloudPreset', Object.entries(App.brain.CLOUD_PRESETS).map(([k, v]) => [k, v.label]))) +
        row('API key', `<input type="password" data-key="cloudKey" value="${U.esc(S.get('cloudKey'))}" placeholder="paste key here" autocomplete="off">`) +
        row('Model', text('cloudModel', 'leave blank for default'), 'Optional') +
        `<div id="cloudUrlRow" class="${S.get('cloudPreset') === 'custom' ? '' : 'hidden'}">${row('API base URL', text('cloudUrl', 'https://…/v1'))}</div>` +
        `<div class="s-inline"><button class="btn" id="aiTest">Test AI</button></div>` +
        `<div class="s-note" id="ollamaStatus"></div>`
      ) +
      section('Display', 'eye',
        row('Dim at night', toggle('nightDim')) +
        row('Dim from', select('dimStart', hours)) +
        row('Dim until', select('dimEnd', hours)) +
        row('Dim strength', range('dimLevel', 0.2, 0.85, 0.05)) +
        row('Keep screen awake', toggle('keepAwake'), 'Stops Windows turning the display off') +
        row('Start in full screen', toggle('startFullscreen')) +
        row('Start with Windows', toggle('launchAtStartup')) +
        row('Reduce effects', toggle('reduceEffects'), 'Turn on for older or slower PCs') +
        row('Touch-friendly layout', select('touchMode', [['auto', 'Automatic'], ['on', 'Always on'], ['off', 'Off']]), 'Bigger buttons for fingers. Automatic turns on with a touchscreen')
      ) +
      section('About', 'globe',
        `<div class="s-note" id="aboutInfo"></div>
         <div class="s-note">Shortcuts: <kbd>Space</kbd> talk · <kbd>/</kbd> type · <kbd>D</kbd> dashboard · <kbd>H</kbd> home · <kbd>←</kbd><kbd>→</kbd> photos · <kbd>P</kbd> pause photos · <kbd>F11</kbd> full screen · <kbd>Ctrl</kbd>+<kbd>,</kbd> settings · <kbd>Esc</kbd> close · <kbd>Ctrl</kbd>+<kbd>Q</kbd> quit</div>
         <div class="s-inline"><button class="btn ghost" id="rerunSetup">Run first-time setup again</button></div>
         <div class="s-inline"><button class="btn danger" id="quitBtn">Quit app</button></div>`
      );
    App.paintIcons(body);
    wire(body);
    built = true;
  }

  function wire(body) {
    body.addEventListener('input', (e) => {
      const el = e.target;
      if (el.type === 'range') { const o = el.parentElement.querySelector('output'); if (o) o.textContent = el.value + (el.dataset.key === 'photoInterval' ? 's' : el.dataset.key === 'ttsRate' ? '×' : ''); }
    });
    body.addEventListener('change', (e) => {
      const el = e.target;
      const key = el.dataset.key;
      if (key) {
        let v = el.type === 'checkbox' ? el.checked : el.value;
        if (el.dataset.num || el.type === 'range' || ['dimStart', 'dimEnd', 'idleReturnMinutes', 'photoInterval', 'newsInterval'].includes(key)) v = Number(v);
        S.set(key, v);
        if (key === 'launchAtStartup') window.native.setLoginItem(v);
        if (key === 'keepAwake') window.native.keepAwake(v);
        if (['newsRegion', 'customFeeds'].includes(key)) App.news.refresh();
        if (['tempUnit', 'windUnit', 'clock24'].includes(key)) { App.weather.render(); App.reminders.render(); }
        if (key === 'showSeconds' || key === 'clock24' || key.startsWith('dim') || key === 'nightDim') App.clock.tick();
        if (key === 'aiProvider' || key === 'ollamaUrl') refreshOllama();
        if (key === 'cloudPreset') { U.$('#cloudUrlRow').classList.toggle('hidden', v !== 'custom'); S.set('cloudModel', ''); const m = U.$('[data-key="cloudModel"]'); if (m) m.value = ''; }
      }
      if (el.dataset.news) {
        const set = new Set(S.get('newsSources'));
        if (el.checked) set.add(el.dataset.news); else set.delete(el.dataset.news);
        S.set('newsSources', Array.from(set));
        App.news.refresh();
      }
      if (el.id === 'micSel') S.set('micDeviceId', el.value);
      if (el.id === 'voiceSel') S.set('ttsVoice', el.value);
      if (el.id === 'ollamaSel') S.set('ollamaModel', el.value);
    });

    // Location
    const doSearch = async () => {
      const q = U.$('#locSearch').value.trim();
      if (!q) return;
      const box = U.$('#locResults');
      box.innerHTML = '<div class="s-note">Searching…</div>';
      try {
        const res = await App.weather.searchPlaces(q);
        box.innerHTML = res.length ? res.map((r, i) => `<button class="loc-item" data-i="${i}">${App.icon('pin')}<span><b>${U.esc(r.name)}</b> ${U.esc([r.region, r.country].filter(Boolean).join(', '))}</span></button>`).join('') : '<div class="s-note">No places found.</div>';
        box.onclick = (e) => {
          const b = e.target.closest('.loc-item');
          if (!b) return;
          const r = res[+b.dataset.i];
          S.set('location', Object.assign({ mode: 'manual', fetchedAt: Date.now() }, r));
          U.$('#locNow').innerHTML = `Current: <b>${U.esc(r.name)}, ${U.esc(r.country)}</b> (set manually)`;
          box.innerHTML = '';
          App.weather.refresh();
          U.toast(`Location set to ${r.name}`);
        };
      } catch (e) { box.innerHTML = `<div class="s-note">Search failed: ${U.esc(e.message)}</div>`; }
    };
    U.$('#locGo').onclick = doSearch;
    U.$('#locSearch').onkeydown = (e) => { if (e.key === 'Enter') doSearch(); };
    U.$('#locAuto').onclick = async () => {
      S.set('location', Object.assign({}, S.get('location'), { mode: 'auto', fetchedAt: 0 }));
      const l = await App.weather.resolveLocation(true);
      U.$('#locNow').innerHTML = l ? `Current: <b>${U.esc(l.name)}${l.country ? ', ' + U.esc(l.country) : ''}</b> (detected automatically)` : 'Could not detect location';
      App.weather.refresh();
    };

    // Photos
    U.$('#photoChoose').onclick = async () => {
      const f = await App.photos.chooseFolder();
      if (f) { U.$('#photoFolderLbl').textContent = f; setTimeout(() => U.$('#photoCount').textContent = App.photos.count, 1500); }
    };
    U.$('#photoReload').onclick = async () => { const n = await App.photos.load(); U.$('#photoCount').textContent = n; U.toast(`Found ${n} photos`); };

    // Voice test
    U.$('#voiceTest').onclick = () => App.speech.say(`Hi${S.get('name') ? ' ' + S.get('name') : ''}! This is how I sound.`);

    U.$('#cloudKeyLink').onclick = (e) => {
      e.preventDefault();
      const p = App.brain.CLOUD_PRESETS[S.get('cloudPreset')];
      window.native.openExternal(p && p.keyUrl ? p.keyUrl : 'https://aistudio.google.com/apikey');
    };
    U.$('#aiTest').onclick = async () => {
      const st = U.$('#ollamaStatus');
      const lines = [];
      const show = () => { st.innerHTML = lines.join('<br>'); };
      const test = async (name, label) => {
        lines.push(`${label}: testing…`); show();
        const t0 = Date.now();
        try {
          const a = await App.brain.providers[name]('Say hello in five words.');
          lines[lines.length - 1] = a ? `${label}: ✔ working (${((Date.now() - t0) / 1000).toFixed(1)}s) “${U.esc(a)}”` : `${label}: not available`;
        } catch (e) { lines[lines.length - 1] = `${label}: ✖ ${U.esc(e.message.slice(0, 140))}`; }
        show();
      };
      await refreshOllama();
      const models = await App.brain.ollamaAvailable();
      if (!models) { lines.push(`Ollama: not running at ${U.esc(S.get('ollamaUrl'))}`); show(); }
      else if (!models.length) { lines.push('Ollama: running but no models. Run <code>ollama pull llama3.2</code>'); show(); }
      else await test('ollama', 'Ollama');
      if (S.get('cloudKey')) await test('cloud', 'Cloud AI'); else { lines.push('Cloud AI: no key set'); show(); }
      await test('free', 'Pollinations');
    };

    U.$('#quitBtn').onclick = () => window.native.quit();
    U.$('#rerunSetup').onclick = () => { close(); S.set('setupDone', false); App.home.maybeSetup(); };
    U.$('#manageClocks').onclick = () => { close(); App.home.openSheet('clocks'); };

    // Wake phrase: check every word is one the offline model knows, then apply.
    const wakeInput = U.$('#wakeInput');
    const applyWake = async () => {
      const v = wakeInput.value.trim().toLowerCase().replace(/\s+/g, ' ');
      const msg = U.$('#wakeMsg');
      if (!v) { msg.textContent = ''; return; }
      const bad = await App.speech.unknownWords(v);
      if (bad.length) {
        msg.innerHTML = `<span class="bad">The offline voice model doesn't know “${U.esc(bad.join(', '))}”, so it could never hear it. Try another word.</span>`;
        return;
      }
      if (v !== S.get('wakeWord')) {
        const wasSurface = /surface/.test(S.get('wakeWord'));
        S.set('wakeWord', v);
        // the default sound-alikes only make sense for "surface"
        if (wasSurface && !/surface/.test(v)) { S.set('wakeAliases', ''); const a = U.$('[data-key="wakeAliases"]'); if (a) a.value = ''; }
      }
      msg.innerHTML = `<span class="good">✔ Say “${U.esc(App.speech.wakeLabel())}” then your request. Short, distinctive words work best.</span>`;
    };
    wakeInput.addEventListener('change', applyWake);
    wakeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyWake(); } });

    // live microphone level (after the automatic boost)
    U.on('mic-level', ({ level, gain, speaking }) => {
      const fill = U.$('#mmFill');
      if (!fill || !isOpenNow()) return;
      fill.style.width = Math.round(level * 100) + '%';
      fill.classList.toggle('speech', !!speaking);
      U.$('#mmGain').textContent = gain > 1.3 ? `boost ×${gain.toFixed(1)}` : '';
    });

    // live "what did it hear" box
    U.on('heard', ({ text, wake }) => {
      const t = U.$('#heardText');
      if (!t || !isOpenNow()) return;
      t.textContent = text;
      U.$('#heardBox').classList.toggle('wake', !!wake);
    });
  }

  const isOpenNow = () => !U.$('#settings').classList.contains('hidden');

  async function fillDevices() {
    try {
      const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
      const sel = U.$('#micSel');
      sel.innerHTML = `<option value="">Default microphone</option>` + devs.map((d, i) => `<option value="${U.esc(d.deviceId)}" ${S.get('micDeviceId') === d.deviceId ? 'selected' : ''}>${U.esc(d.label || 'Microphone ' + (i + 1))}</option>`).join('');
    } catch (e) { /* ignore */ }
    const vs = App.speech.voices || [];
    U.$('#voiceSel').innerHTML = `<option value="">Automatic</option>` + vs.map(v => `<option value="${U.esc(v.name)}" ${S.get('ttsVoice') === v.name ? 'selected' : ''}>${U.esc(v.name)} (${U.esc(v.lang)})</option>`).join('');
  }

  async function refreshOllama() {
    const models = await App.brain.ollamaAvailable();
    const sel = U.$('#ollamaSel');
    const st = U.$('#ollamaStatus');
    if (!sel) return;
    sel.innerHTML = `<option value="">First available</option>` + (models || []).map(m => `<option ${S.get('ollamaModel') === m ? 'selected' : ''}>${U.esc(m)}</option>`).join('');
    st.innerHTML = models ? `Ollama is running with ${models.length} model${models.length === 1 ? '' : 's'}.` : `Ollama not detected at ${U.esc(S.get('ollamaUrl'))}.${S.get('aiProvider') === 'auto' ? ' Other options will be used instead.' : ''}`;
  }

  async function open() {
    if (!built) build();
    U.$('#settings').classList.remove('hidden');
    U.$('#settingsScrim').classList.remove('hidden');
    requestAnimationFrame(() => { U.$('#settings').classList.add('open'); U.$('#settingsScrim').classList.add('open'); });
    U.$('#photoCount').textContent = App.photos.count;
    fillDevices();
    refreshOllama();
    const info = await window.native.info();
    U.$('#aboutInfo').innerHTML = `Daily Assistant ${info.version} · Electron ${info.electron} · Windows ${U.esc(info.osRelease)}<br>Your data is stored in <code>${U.esc(info.dataDir)}</code>`;
  }
  function close() {
    U.$('#settings').classList.remove('open');
    U.$('#settingsScrim').classList.remove('open');
    setTimeout(() => { U.$('#settings').classList.add('hidden'); U.$('#settingsScrim').classList.add('hidden'); }, 300);
  }

  App.settingsUI = {
    open, close,
    get isOpen() { return !U.$('#settings').classList.contains('hidden'); },
    start() {
      U.$('#btnSettings').onclick = open;
      U.$('#settingsClose').onclick = close;
      U.$('#settingsScrim').onclick = close;
    }
  };
})();

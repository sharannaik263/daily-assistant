// Voice: offline speech recognition (Vosk, runs locally – no internet or API) + wake word + Windows text-to-speech.
//
// Audio path:  microphone → automatic gain (quiet / far-away speech is boosted) → two recognisers:
//   • a wake-word recogniser restricted to the wake phrase (very sensitive, few false alarms)
//   • a full recogniser for the actual request
// Word timestamps let us cut the request off exactly where the wake phrase ended.
window.App = window.App || {};

(function () {
  const U = App.util;
  const S = App.settings;

  // (a larger model was tested: far slower than real time and ~1.8 GB of memory, so the small one is used)
  const MODEL_URL = 'models/vosk-model-small-en-us-0.15.tar.gz';
  const LISTEN_MS = 8000;

  // sensitivity → how much quiet speech may be boosted, and how sure the wake listener must be
  const SENS = {
    low: { maxGain: 4, conf: 0.92 },
    normal: { maxGain: 10, conf: 0.8 },
    high: { maxGain: 20, conf: 0.65 },
    max: { maxGain: 32, conf: 0.5 }
  };
  const sens = () => SENS[S.get('micSensitivity')] || SENS.high;

  let model = null, modelKind = null;
  let fullRec = null, wakeRec = null, recRate = 0;
  let ctx = null, stream = null, source = null, proc = null;
  let state = 'loading';
  let muted = false;
  let listenT = null;
  let wakeRe = null;
  let speakingQueue = 0;
  let unmuteT = null;
  let lastLevel = 0;
  let initializing = false;
  let wakeEnd = null;        // stream time (s) where the last detected wake phrase ended
  let wakeAt = 0;            // Date.now() of that detection
  let lastFinalAt = 0;
  let lastDispatchAt = 0;
  let pendingFinal = null;   // full-recogniser text waiting to see if the wake listener claims it
  const resultCount = { full: 0, wake: 0, at: 0 };

  // ---------------------------------------------------------------- UI state
  const LABELS = {
    off: 'Voice is off · type a command',
    loading: 'Loading voice…',
    idle: () => `Say “${wakeLabel()}”`,
    listening: 'Listening…',
    thinking: 'Thinking…',
    speaking: 'Speaking…',
    error: 'Microphone unavailable · type a command'
  };

  function wakeLabel() {
    const w = (S.get('wakeWord') || 'hey surface').trim();
    return w.replace(/\b\w/g, c => c.toUpperCase());
  }

  function setState(s, detail) {
    state = s;
    const bar = U.$('#bar');
    bar.dataset.state = s;
    U.$('#orb').dataset.state = s;
    const label = typeof LABELS[s] === 'function' ? LABELS[s]() : LABELS[s];
    U.$('#barStatus').textContent = detail || label;
    const micIcon = (s === 'off' || s === 'error') ? 'micOff' : 'mic';
    [U.$('#orb .orb-mic'), U.$('#btnTalk')].forEach(mic => {
      if (mic && mic.__icon !== micIcon) { mic.setAttribute('data-icon', micIcon); mic.__icon = null; App.paintIcons(mic.parentElement); }
    });
    const tb = U.$('#btnTalk');
    if (tb) tb.title = (s === 'off' || s === 'error') ? (detail || label) : `Talk (Space) · ${wakeLabel()}`;
    updateBar();
    U.emit('voice-state', s);
  }

  // The bar is invisible until the assistant is in use.
  let barHideT = null;
  let typingMode = false;
  function setTyping(on) { typingMode = !!on; updateBar(); }
  function updateBar() {
    const bar = U.$('#bar');
    const typing = typingMode || document.activeElement === U.$('#askInput');
    const voiceBusy = ['listening', 'thinking', 'speaking'].includes(state);
    const active = voiceBusy || typing;
    bar.classList.toggle('typing', typing);
    clearTimeout(barHideT);
    if (active) { bar.classList.add('show'); document.body.classList.add('assistant-on'); }
    else barHideT = setTimeout(() => { bar.classList.remove('show'); document.body.classList.remove('assistant-on'); }, 1200);
  }

  function setTranscript(t, cls = '') {
    const el = U.$('#barTranscript');
    el.textContent = t || '';
    el.className = 'bar-transcript ' + cls;
  }

  // ---------------------------------------------------------------- wake phrase
  const GREET = /^(hey|hi|hello|ok|okay|yo) /;
  function wakeCores() {
    const clean = (w) => U.normalize(w).replace(GREET, '').trim();
    return [S.get('wakeWord') || 'surface'].concat((S.get('wakeAliases') || '').split(','))
      .map(clean).filter(Boolean);
  }
  function buildWake() {
    const words = wakeCores().map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    wakeRe = new RegExp(`(?:^|\\s)(?:(?:hey|hi|hay|ok|okay|a|yo|hello|they|say|hate|pay) )?(?:${words.join('|')})(?:\\s|$)`);
  }
  function splitWake(text) {
    const m = wakeRe.exec(' ' + text + ' ');
    if (!m) return null;
    return (' ' + text + ' ').slice(m.index + m[0].length).trim();
  }
  // Grammar for the wake listener: the phrase with/without a greeting, plus "[unk]" for everything else.
  function wakeGrammar() {
    const phrases = new Set();
    wakeCores().forEach(c => { phrases.add(c); ['hey', 'hi', 'okay', 'ok'].forEach(g => phrases.add(`${g} ${c}`)); });
    phrases.add('[unk]');
    return JSON.stringify(Array.from(phrases));
  }

  // ---------------------------------------------------------------- audio front-end (automatic gain)
  let agcGain = 1, speechLevel = 0.05, noiseFloor = 0.004, levelEmitAt = 0;
  function frontEnd(data) {
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    // noise floor: falls quickly, rises slowly
    noiseFloor = rms < noiseFloor ? noiseFloor * 0.8 + rms * 0.2 : noiseFloor * 0.997 + rms * 0.003;
    const speaking = rms > noiseFloor * 2.2 && rms > 0.0008;
    if (speaking) speechLevel = speechLevel * 0.85 + rms * 0.15;
    // boost speech towards a steady level, but never blow the room noise up to speech level
    const target = 0.09;
    const noiseCap = 0.025 / Math.max(noiseFloor, 1e-5);
    const want = Math.max(1, Math.min(sens().maxGain, noiseCap, target / Math.max(speechLevel, 1e-5)));
    agcGain += (want - agcGain) * (want < agcGain ? 0.5 : 0.12);
    const out = new Float32Array(data.length);
    const g = agcGain;
    for (let i = 0; i < data.length; i++) {
      const x = data[i] * g;
      out[i] = x > 0.9 ? 0.9 + (x - 0.9) / (1 + (x - 0.9) * 10) : x < -0.9 ? -0.9 + (x + 0.9) / (1 - (x + 0.9) * 10) : x;   // soft limiter
    }
    lastLevel = rms * g;
    const now = performance.now();
    if (now - levelEmitAt > 100) { levelEmitAt = now; U.emit('mic-level', { level: Math.min(1, lastLevel * 6), gain: g, speaking }); }
    return out;
  }

  // ---------------------------------------------------------------- recognisers
  function makeRecognisers(rate) {
    removeRecognisers();
    recRate = rate;
    fullRec = new model.KaldiRecognizer(rate);
    fullRec.setWords(true);
    fullRec.on('result', (m) => { resultCount.full++; resultCount.at = Date.now(); if (window.__voiceDebug) console.log('VD full ' + JSON.stringify(m.result && m.result.text) + ' state=' + state); onFull(m.result || {}); });
    fullRec.on('partialresult', (m) => onPartial((m.result && m.result.partial) || ''));
    try {
      wakeRec = new model.KaldiRecognizer(rate, wakeGrammar());
      wakeRec.setWords(true);
      wakeRec.on('result', (m) => { resultCount.wake++; resultCount.at = Date.now(); if (window.__voiceDebug) console.log('VD wake ' + JSON.stringify(m.result && m.result.result && m.result.result.map(w => w.word + ':' + (w.conf||0).toFixed(2) + '@' + w.start.toFixed(2) + '-' + w.end.toFixed(2)))); onWake(m.result || {}); });
    } catch (e) { wakeRec = null; console.warn('wake grammar unavailable', e); }
  }
  function removeRecognisers() {
    try { if (fullRec) fullRec.remove(); } catch (e) {}
    try { if (wakeRec) wakeRec.remove(); } catch (e) {}
    fullRec = wakeRec = null;
  }
  function feed(data, rate) {
    if (muted || !fullRec) return;
    const d = frontEnd(data);
    try { fullRec.acceptWaveformFloat(d, rate); } catch (e) {}
    try { if (wakeRec) wakeRec.acceptWaveformFloat(d, rate); } catch (e) {}
  }

  // ---------------------------------------------------------------- recognition logic
  const FILLER = /^(the|a|uh|um|huh|hmm|oh|ah|and|but|so|it|i|you|yeah|no|yes|mm|hey|hi|okay|ok)$/;

  function wakeDetected(end) {
    wakeEnd = end;
    wakeAt = Date.now();
    if (state === 'idle') startListening(true);
  }

  // dedicated wake listener
  function onWake(r) {
    if (muted) return;
    const words = (r.result || []).filter(w => w.word !== '[unk]');
    if (!words.length) return;
    const text = words.map(w => w.word).join(' ');
    if (!wakeCores().some(c => (' ' + text + ' ').includes(' ' + c.split(' ').slice(-1)[0] + ' '))) return;
    // if the wake phrase starts with "hey"/"ok", the listener must hear that too – this stops
    // "...we should service the car" from waking it
    const needsGreeting = GREET.test(U.normalize(S.get('wakeWord') || 'hey surface') + ' ');
    if (needsGreeting && !/^(hey|hi|okay|ok) /.test(text + ' ')) return;
    const conf = words.reduce((a, w) => a + (w.conf || 0), 0) / words.length;
    U.emit('heard', { text: `(${text})`, partial: false, wake: conf >= sens().conf });
    if (conf < sens().conf) return;
    // the full recogniser already handled this sentence ("hey surface what's the weather")
    if (state !== 'idle' || Date.now() - lastDispatchAt < 2000) return;
    const end = words[words.length - 1].end;
    // the full recogniser's text for this same sentence arrived first (with the wake word misheard)
    if (pendingFinal && Date.now() - pendingFinal.at < 2500) {
      const pf = pendingFinal;
      pendingFinal = null;
      const after = pf.words.filter(w => w.start >= end - 0.08).map(w => w.word).join(' ').replace(/^(hey|hi|okay|ok|a|the)\s+/, '');
      if (after && !FILLER.test(after)) { dispatch(after); return; }
    }
    wakeDetected(end);
  }

  function onPartial(p) {
    if (!p || muted) return;
    const hasWake = wakeRe.test(' ' + p + ' ');
    U.emit('heard', { text: p, partial: true, wake: hasWake });
    if (state === 'idle') {
      if (hasWake) { wakeDetected(null); setTranscript(splitWake(p) || ''); }
    } else if (state === 'listening') {
      const rest = splitWake(p);
      setTranscript(rest !== null ? rest : p);
      armListenTimeout();
    }
  }

  // full recogniser: final text with word timings
  function onFull(r) {
    const text = (r.text || '').trim();
    lastFinalAt = Date.now();
    if (!text || muted) return;
    const words = r.result || [];
    U.emit('heard', { text, partial: false, wake: wakeRe.test(' ' + text + ' ') });

    // while an alarm/reminder/warning is up, "stop" / "snooze" work without the wake word
    if (state === 'idle' && (App.reminders.alerting || !U.$('#wxWarn').classList.contains('hidden')) && /\b(stop|snooze|dismiss|done|okay|ok|got it|thanks|thank you)\b/.test(text)) { dispatch(text); return; }

    // 1) the wake phrase is in the text itself
    let cmd = splitWake(text);
    // 2) the wake listener heard it: take only the words spoken after it
    if (cmd === null && wakeEnd != null && Date.now() - wakeAt < 15000 && words.length) {
      const after = words.filter(w => w.start >= wakeEnd - 0.08).map(w => w.word);
      if (after.length < words.length) cmd = after.join(' ');
    }
    if (state === 'idle') {
      // no wake word heard (yet) – keep it a moment in case the wake listener recognised it
      if (cmd === null) { pendingFinal = { words, text, at: Date.now() }; return; }
      wakeEnd = null;
      if (cmd && !FILLER.test(cmd)) dispatch(cmd);
      else startListening(true);
      return;
    }
    if (state === 'listening') {
      if (cmd === null) cmd = text;
      wakeEnd = null;
      // strip a stray greeting left over from the wake phrase ("hey ... what's the weather")
      cmd = cmd.replace(/^(hey|hi|okay|ok|a|the)\s+/, '');
      if (!cmd || FILLER.test(cmd)) { armListenTimeout(); return; }
      dispatch(cmd);
    }
  }

  function startListening(fromWake = false) {
    if (state === 'off' || state === 'error' || state === 'loading') {
      U.$('#askInput').focus();
      return;
    }
    stopSpeaking();
    if (state !== 'listening') U.chime('wake');
    setState('listening');
    setTranscript('');
    armListenTimeout();
    U.emit('listening', fromWake);
  }

  function armListenTimeout() {
    clearTimeout(listenT);
    listenT = setTimeout(() => {
      if (state === 'listening') { setState('idle'); setTranscript(''); U.chime('done'); }
    }, LISTEN_MS);
  }

  async function dispatch(cmd) {
    lastDispatchAt = Date.now();
    pendingFinal = null;
    wakeEnd = null;
    clearTimeout(listenT);
    setTranscript(`“${cmd}”`, 'heard');
    setState('thinking');
    let res = null;
    try { res = await App.brain.handle(cmd, { source: 'voice' }); } catch (e) { console.error(e); }
    await whenQuiet();
    if (res && res.expectReply) startListening(false);
    else if (state !== 'listening') setState(fullRec ? 'idle' : (S.get('voiceEnabled') ? 'error' : 'off'));
  }

  // ---------------------------------------------------------------- init
  async function loadModel() {
    if (model) return;
    const buf = await (await fetch(MODEL_URL)).arrayBuffer();
    model = await Vosk.createModel(URL.createObjectURL(new Blob([buf], { type: 'application/gzip' })), -1);
    modelKind = 'standard';
  }

  async function init() {
    if (initializing) return;
    initializing = true;
    buildWake();
    await shutdown();
    if (!S.get('voiceEnabled')) { setState('off'); initializing = false; return; }
    try {
      setState('loading', 'Loading speech model…');
      await loadModel();
      setState('loading', 'Connecting microphone…');
      const dev = S.get('micDeviceId');
      stream = await navigator.mediaDevices.getUserMedia({
        audio: Object.assign({
          echoCancellation: true,
          noiseSuppression: S.get('micNoiseSuppression') !== false,
          autoGainControl: true,
          channelCount: 1
        }, dev ? { deviceId: { exact: dev } } : {}),
        video: false
      });
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      makeRecognisers(ctx.sampleRate);
      source = ctx.createMediaStreamSource(stream);
      proc = ctx.createScriptProcessor(4096, 1, 1);
      proc.onaudioprocess = (e) => feed(e.inputBuffer.getChannelData(0), ctx.sampleRate);
      source.connect(proc);
      proc.connect(ctx.destination);
      setState('idle');
      animateLevel();
    } catch (e) {
      console.error('voice init failed', e);
      setState('error', /Permission|NotAllowed/i.test(String(e)) ? 'Microphone blocked · check Windows privacy settings' : /NotFound|Requested device/i.test(String(e)) ? 'No microphone found · type a command' : 'Voice unavailable · type a command');
    }
    initializing = false;
  }

  async function shutdown() {
    clearTimeout(listenT);
    try { if (proc) { proc.disconnect(); proc.onaudioprocess = null; } } catch (e) {}
    try { if (source) source.disconnect(); } catch (e) {}
    try { if (stream) stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    removeRecognisers();
    try { if (ctx) await ctx.close(); } catch (e) {}
    proc = source = stream = ctx = null;
  }

  let rafOn = false;
  function animateLevel() {
    if (rafOn) return;
    rafOn = true;
    const orb = U.$('#orb');
    let smooth = 0;
    const loop = () => {
      smooth = smooth * 0.7 + Math.min(1, lastLevel * 10) * 0.3;
      orb.style.setProperty('--level', smooth.toFixed(3));
      requestAnimationFrame(loop);
    };
    loop();
  }

  // ---------------------------------------------------------------- text to speech
  let voices = [];
  function loadVoices() { voices = speechSynthesis.getVoices(); }
  if ('speechSynthesis' in window) {
    loadVoices();
    speechSynthesis.onvoiceschanged = loadVoices;
  }
  function pickVoice() {
    const want = S.get('ttsVoice');
    if (want) { const v = voices.find(x => x.name === want); if (v) return v; }
    return voices.find(v => /zira|aria|jenny|hazel|susan/i.test(v.name) && /en/i.test(v.lang)) ||
           voices.find(v => /^en/i.test(v.lang) && v.localService) || voices[0] || null;
  }

  function say(text) {
    return new Promise((resolve) => {
      if (!text || !S.get('ttsEnabled') || !('speechSynthesis' in window)) return resolve();
      const clean = String(text).replace(/[*_#`>]/g, '').replace(/\s+/g, ' ').trim();
      const parts = clean.match(/[^.!?;]+[.!?;]*|.+$/g) || [clean];
      const chunks = [];
      let buf = '';
      parts.forEach(p => { if ((buf + p).length > 180 && buf) { chunks.push(buf); buf = p; } else buf += p; });
      if (buf.trim()) chunks.push(buf);
      const voice = pickVoice();
      muted = true;
      clearTimeout(unmuteT);
      if (state !== 'listening') setState('speaking');
      speakingQueue += chunks.length;
      chunks.forEach((c, i) => {
        const u = new SpeechSynthesisUtterance(c.trim());
        if (voice) u.voice = voice;
        u.rate = Number(S.get('ttsRate')) || 1;
        u.onend = u.onerror = () => {
          speakingQueue = Math.max(0, speakingQueue - 1);
          if (i === chunks.length - 1 || speakingQueue === 0) { finishSpeaking(); resolve(); }
        };
        speechSynthesis.speak(u);
      });
    });
  }
  function finishSpeaking() {
    clearTimeout(unmuteT);
    unmuteT = setTimeout(() => {
      muted = false;
      if (state === 'speaking') setState(fullRec ? 'idle' : (S.get('voiceEnabled') ? 'error' : 'off'));
    }, 450);
  }
  function stopSpeaking() {
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    speakingQueue = 0;
    finishSpeaking();
  }
  function whenQuiet() {
    return new Promise((resolve) => {
      const iv = setInterval(() => {
        if (!speechSynthesis.speaking && speakingQueue === 0 && !muted) { clearInterval(iv); resolve(); }
      }, 150);
      setTimeout(() => { clearInterval(iv); resolve(); }, 60000);
    });
  }

  // ---------------------------------------------------------------- test helper
  // Feed an audio file through exactly the same path as the microphone (used for automated testing).
  async function testFile(url) {
    if (!model) throw new Error('model not loaded');
    const tctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 16000, 16000);
    const audio = await tctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
    const rate = audio.sampleRate;
    if (!fullRec || recRate !== rate) { makeRecognisers(rate); if (state === 'loading') setState('idle'); }
    const data = audio.getChannelData(0);
    const step = 4096;
    for (let i = 0; i < data.length; i += step) { feed(data.slice(i, i + step), rate); await U.sleep(5); }
    for (let i = 0; i < 6; i++) { feed(new Float32Array(step).map(() => (Math.random() - 0.5) * 0.002), rate); await U.sleep(5); }
    // audio and the flush request travel on different channels – let the audio drain first
    await U.sleep(Math.max(1200, data.length / rate * 600));
    // flush both recognisers and wait until each has delivered this clip's final result
    const f0 = resultCount.full, w0 = resultCount.wake;
    try { if (wakeRec) wakeRec.retrieveFinalResult(); } catch (e) {}
    try { fullRec.retrieveFinalResult(); } catch (e) {}
    const until = Date.now() + 20000;
    while (Date.now() < until && (resultCount.full === f0 || (wakeRec && resultCount.wake === w0) || Date.now() - resultCount.at < 700)) await U.sleep(50);
  }

  // Which words of a phrase the offline model can't recognise (so we can warn about bad wake words).
  let vocab = null;
  async function unknownWords(phrase) {
    if (!vocab) {
      try { vocab = new Set((await (await fetch('models/words.txt')).text()).split('\n')); } catch (e) { return []; }
    }
    return U.normalize(phrase).split(' ').filter(w => w && !/^\d+$/.test(w) && !vocab.has(w));
  }

  App.speech = {
    unknownWords,
    init, say, stopSpeaking, startListening, setState, setTranscript, updateBar, wakeLabel, setTyping,
    get state() { return state; },
    get voices() { return voices.length ? voices : speechSynthesis.getVoices(); },
    get modelKind() { return modelKind; },
    settle() { if (state === 'thinking') setState(fullRec ? 'idle' : (S.get('voiceEnabled') ? (initializing ? 'loading' : 'error') : 'off')); },
    cancelListening() { if (state === 'listening') { clearTimeout(listenT); setState('idle'); setTranscript(''); } },
    toggle() {
      if (state === 'speaking') stopSpeaking();
      else if (state === 'listening') { clearTimeout(listenT); setState('idle'); setTranscript(''); }
      else startListening(false);
    },
    testFile,
    resetForTest() { wakeEnd = null; wakeAt = 0; pendingFinal = null; lastDispatchAt = 0; },
    loadModelOnly: async () => { buildWake(); await loadModel(); return true; },
    start() {
      S.onChange((k) => {
        if (['voiceEnabled', 'micDeviceId', 'micNoiseSuppression'].includes(k)) init();
        if (['wakeWord', 'wakeAliases'].includes(k)) {
          buildWake();
          if (fullRec && recRate) makeRecognisers(recRate);   // rebuild the wake listener's grammar
          if (state === 'idle') setState('idle');
        }
      });
      init();
    }
  };
})();

// The assistant's brain: built-in commands (work offline, no AI needed) + optional AI for open questions.
window.App = window.App || {};

(function () {
  const U = App.util;
  const S = App.settings;

  let pending = null;           // follow-up question we're waiting on
  const history = [];           // short conversation memory for the AI
  let replyHideT = null;

  // ================================================================ reply bubble
  function showReply(q, bodyHtml, ms) {
    const el = U.$('#reply');
    U.$('#replyQ').textContent = q ? `“${q}”` : '';
    U.$('#replyBody').innerHTML = bodyHtml;
    el.classList.remove('hidden');
    requestAnimationFrame(() => el.classList.add('open'));
    clearTimeout(replyHideT);
    const len = U.$('#replyBody').textContent.length;
    replyHideT = setTimeout(hideReply, ms || Math.min(45000, 9000 + len * 60));
    if (App.speech) App.speech.updateBar();
  }
  function hideReply() {
    const el = U.$('#reply');
    el.classList.remove('open');
    setTimeout(() => {
      if (!el.classList.contains('open')) el.classList.add('hidden');
      if (App.speech) App.speech.updateBar();
    }, 300);
  }

  // respond: show + speak
  async function respond(q, { say, html, expectReply = false, ms } = {}) {
    say = (say || '').replace(/\.\.+/g, '.').replace(/\?\./g, '?');
    showReply(q, html || `<p>${U.esc(say)}</p>`, ms);
    say = say.replace(/(\d)°[CF]?/g, '$1 degrees');
    if (App.speech) {
      if (say && S.get('ttsEnabled')) App.speech.say(say);
      else App.speech.settle();
    }
    return { text: say, expectReply };
  }

  // ================================================================ small offline extras
  const JOKES = [
    "Why don't scientists trust atoms? Because they make up everything.",
    "I told my computer I needed a break, and it said: no problem, I'll go to sleep.",
    "Why did the scarecrow win an award? He was outstanding in his field.",
    "What do you call a fake noodle? An impasta.",
    "Why did the math book look sad? It had too many problems.",
    "How does a penguin build its house? Igloos it together.",
    "Why can't a bicycle stand up by itself? It's two tired.",
    "What do you call a bear with no teeth? A gummy bear.",
    "Why did the coffee file a police report? It got mugged.",
    "I'm reading a book about anti-gravity. It's impossible to put down.",
    "What did the ocean say to the beach? Nothing, it just waved.",
    "Why do cows wear bells? Because their horns don't work.",
    "Parallel lines have so much in common. It's a shame they'll never meet.",
    "Why did the cloud break up with the fog? It needed some space... and a little more clarity."
  ];

  function calc(t) {
    // "15 percent of 80"
    let m = t.match(/(-?\d+(?:\.\d+)?) ?(?:percent|%) of (-?\d+(?:\.\d+)?)/);
    if (m) return +(parseFloat(m[1]) * parseFloat(m[2]) / 100).toFixed(4);
    m = t.match(/(?:square root of|root of) (\d+(?:\.\d+)?)/);
    if (m) return +Math.sqrt(parseFloat(m[1])).toFixed(4);
    let e = t.replace(/^(what's|what is|whats|calculate|compute|how much is|what does)\s*/, '').replace(/ (equal|equals)\s*$/, '')
      .replace(/multiplied by|times| x /g, ' * ').replace(/divided by|over/g, ' / ').replace(/plus|and/g, ' + ').replace(/minus/g, ' - ')
      .replace(/squared/g, ' ** 2 ').replace(/cubed/g, ' ** 3 ').replace(/to the power of/g, ' ** ');
    e = e.replace(/\s+/g, ' ').trim();
    if (!/^[-\d.\s+*/()]+$/.test(e) || !/\d\s*[-+*/]/.test(e)) return null;
    try { const v = Function(`"use strict";return (${e})`)(); return Number.isFinite(v) ? +v.toFixed(6) : null; } catch (err) { return null; }
  }

  // ================================================================ AI providers
  async function ollamaAvailable() {
    try {
      const j = await U.getJSON(`${S.get('ollamaUrl').replace(/\/$/, '')}/api/tags`, { timeout: 1500 });
      return (j.models || []).map(m => m.name);
    } catch (e) { return null; }
  }

  function contextBlurb() {
    const d = new Date();
    const w = App.weather.data;
    const wtxt = w ? `${Math.round(S.tempUnit() === 'F' ? w.current.temp * 9 / 5 + 32 : w.current.temp)}°${S.tempUnit()} and ${App.icons.weatherInfo(w.current.code, w.current.isDay).label.toLowerCase()}` : 'unknown';
    const loc = S.get('location');
    const name = (S.get('name') || '').trim();
    return `Today is ${U.DAYS[d.getDay()]}, ${U.MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}, and the time is ${U.fmtTime(d)}. ` +
      `The user${name ? ` (${name})` : ''} is in ${loc.name || 'an unknown place'}${loc.country ? ', ' + loc.country : ''}. Current weather: ${wtxt}.`;
  }
  const assistantName = () => (S.get('wakeWord') || 'surface').replace(/^(hey|hi|hello|ok|okay|yo)\s+/i, '').replace(/\b\w/g, ch => ch.toUpperCase());
  const SYSTEM = () => `You are ${assistantName()}, a warm, helpful voice assistant running on a home display. ${contextBlurb()} ` +
    `Answers are read aloud, so reply in plain conversational text: no markdown, no lists, no emojis, no URLs. Keep it brief, 1 to 3 sentences (under 70 words), unless the user asks for detail. If you are unsure or it needs live information you don't have, say so briefly.`;

  function cleanAI(s) {
    return String(s || '')
      .replace(/<think>[\s\S]*?<\/think>/g, '')
      .split(/\n-{3,}|\n\*\*Sponsor|\n🌸|\nSupport Pollinations/i)[0]
      .replace(/[*_#`]+/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1')
      .replace(/\n{2,}/g, '\n').trim();
  }

  const providers = {
    async ollama(q) {
      const models = await ollamaAvailable();
      if (!models || !models.length) return null;
      const model = S.get('ollamaModel') && models.includes(S.get('ollamaModel')) ? S.get('ollamaModel') : models[0];
      const messages = [{ role: 'system', content: SYSTEM() }].concat(history.slice(-6), [{ role: 'user', content: q }]);
      const r = await window.native.http({
        url: `${S.get('ollamaUrl').replace(/\/$/, '')}/api/chat`, method: 'POST', timeout: 120000,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages, stream: false, options: { temperature: 0.6, num_predict: 220 } })
      });
      if (!r.ok) throw new Error('ollama ' + r.status);
      return cleanAI(JSON.parse(r.text).message.content);
    },
    async cloud(q) {
      // Any OpenAI-compatible service. Gemini, Groq and OpenRouter all have free tiers (free sign-up key, no card).
      const key = (S.get('cloudKey') || '').trim();
      if (!key) return null;
      const preset = CLOUD_PRESETS[S.get('cloudPreset')] || CLOUD_PRESETS.gemini;
      const base = (S.get('cloudPreset') === 'custom' ? S.get('cloudUrl') : preset.base).replace(/\/$/, '');
      const messages = [{ role: 'system', content: SYSTEM() }].concat(history.slice(-6), [{ role: 'user', content: q }]);
      const call = async (model) => window.native.http({
        url: `${base}/chat/completions`, method: 'POST', timeout: 30000,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, messages, max_tokens: 300, temperature: 0.6 })
      });
      let model = (S.get('cloudModel') || '').trim() || preset.model;
      let r = await call(model);
      if (!r.ok && (r.status === 404 || r.status === 400)) {
        // model name out of date – ask the service which models exist and pick a sensible one
        const list = await window.native.http({ url: `${base}/models`, headers: { Authorization: `Bearer ${key}` }, timeout: 10000 });
        if (list.ok) {
          const ids = (JSON.parse(list.text).data || []).map(m => String(m.id).replace(/^models\//, ''));
          const pick = ids.find(id => preset.prefer.test(id)) || ids[0];
          if (pick && pick !== model) { model = pick; S.set('cloudModel', pick); r = await call(model); }
        }
      }
      if (!r.ok) throw new Error(`cloud ${r.status}: ${(r.text || r.error || '').slice(0, 200)}`);
      const j = JSON.parse(r.text);
      return cleanAI(j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content);
    },
    async free(q) {
      // Pollinations.ai – free, no key. Context goes inside the prompt.
      const convo = history.slice(-4).map(h => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content}`).join('\n');
      const prompt = `${SYSTEM()}\n${convo ? 'Conversation so far:\n' + convo + '\n' : ''}User: ${q}\nAssistant:`;
      const r = await window.native.http({ url: `https://text.pollinations.ai/${encodeURIComponent(prompt.slice(0, 1800))}?model=openai`, timeout: 15000 });
      if (!r.ok || !r.text || /^\s*[{<]/.test(r.text)) return null;
      return cleanAI(r.text).slice(0, 900);
    },
    async wiki(q) {
      const topic = q.toLowerCase().replace(/^(tell me |can you tell me |do you know |i want to know )?(about |who|what|where|when|which)( is| are| was| were|'s)?( a| an| the)? /i, '').replace(/[?.!]+$/, '').trim();
      if (!topic || topic.split(' ').length > 9) return null;
      // short names ("albert einstein") → title lookup; longer questions → full-text search
      let title = null;
      if (topic.split(' ').length <= 3) {
        const s = await U.getJSON(`https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(topic)}&limit=1&namespace=0&format=json`, { timeout: 8000 });
        title = s && s[1] && s[1][0];
      }
      if (!title) {
        const s = await U.getJSON(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(topic)}&srlimit=5&format=json`, { timeout: 8000 });
        const hits = ((s.query && s.query.search) || []).map(h => h.title);
        title = hits.find(h => !/^(list|lists|outline|index|timeline) of/i.test(h)) || hits[0];
      }
      if (!title) return null;
      const p = await U.getJSON(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`, { timeout: 8000 });
      if (!p.extract || p.type === 'disambiguation') return null;
      const sentences = p.extract.match(/[^.!?]+[.!?]+/g) || [p.extract];
      return `According to Wikipedia: ${sentences.slice(0, 2).join(' ').trim()}`;
    }
  };

  const CLOUD_PRESETS = {
    gemini: { label: 'Google Gemini (free key)', base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash', prefer: /flash(?!.*(image|tts|audio|live|thinking))/i, keyUrl: 'https://aistudio.google.com/apikey' },
    groq: { label: 'Groq (free key)', base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', prefer: /llama.*(versatile|instant)/i, keyUrl: 'https://console.groq.com/keys' },
    openrouter: { label: 'OpenRouter free models (free key)', base: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.3-70b-instruct:free', prefer: /:free$/i, keyUrl: 'https://openrouter.ai/keys' },
    custom: { label: 'Custom (OpenAI-compatible)', base: '', model: '', prefer: /./, keyUrl: '' }
  };

  const PROVIDER_LABEL = { ollama: 'Ollama', cloud: 'Cloud AI', free: 'Pollinations', wiki: 'Wikipedia' };

  async function askAI(q) {
    const p = S.get('aiProvider');
    const order = p === 'auto' ? ['ollama', 'cloud', 'free', 'wiki'] : p === 'off' ? [] : p === 'wiki' ? ['wiki'] : [p, 'wiki'];
    for (const name of order) {
      try {
        if (App.speech) App.speech.setState('thinking', name === 'wiki' ? 'Searching Wikipedia…' : `Thinking (${PROVIDER_LABEL[name]})…`);
        const a = await providers[name](q);
        if (a) {
          history.push({ role: 'user', content: q }, { role: 'assistant', content: a });
          while (history.length > 12) history.shift();
          return { text: a, via: name };
        }
      } catch (e) { console.warn('AI provider failed', name, e.message); }
    }
    return null;
  }

  // ================================================================ intents
  const has = (t, re) => re.test(t);

  // Common ways the offline recogniser mishears requests.
  const MISHEARS = [
    [/\bset a time (for|of)\b/g, 'set a timer for'], [/\b(time are|timber|tyler) for\b/g, 'timer for'],
    [/\bwhat time is it (an|and|on|at)\b/g, 'what time is it in'], [/\btime (an|and) (india|london)\b/g, 'time in $2'],
    [/\b(really|read be|rid me|with me|red me) the news\b/g, 'read me the news'], [/\bwhat am i reminders\b/g, 'what are my reminders'], [/\breed me\b/g, 'read me'],
    [/\b(whether|wether|wet her)\b/g, 'weather'], [/\b(remained|remain) me\b/g, 'remind me'], [/\breminder me\b/g, 'remind me'],
    [/\bremind me too\b/g, 'remind me to'], [/\b(at|and) milk\b/g, 'add milk'], [/\bmilk do my\b/g, 'milk to my'],
    [/\b(place|plays|played) (some )?(jazz|music|radio)\b/g, 'play $2$3'], [/\bstop (the )?musics?\b/g, 'stop the music'],
    [/\bnext stations?\b/g, 'next station'], [/\b(louder|lauder)\b/g, 'louder']
  ];
  function fixMishears(t) {
    MISHEARS.forEach(([re, to]) => { t = t.replace(re, to); });
    return t.replace(/\s+/g, ' ').trim();
  }

  async function handle(raw, opts = {}) {
    const q = String(raw || '').trim();
    if (!q) return null;
    const t = opts.source === 'voice' ? fixMishears(U.normalize(q)) : U.normalize(q);
    if (App.speech && App.speech.state !== 'listening') App.speech.setState('thinking');

    // ---- an alert is ringing ----
    if (App.reminders.alerting) {
      const sm = t.match(/snooze(?: (?:it|that))?(?: for)?(?: (\d+) (minute|hour)s?)?/);
      if (sm) {
        const mins = sm[1] ? parseInt(sm[1], 10) * (sm[2] === 'hour' ? 60 : 1) : 10;
        App.reminders.snooze(mins);
        return respond(q, { say: `Okay, I'll remind you again in ${mins} minutes.` });
      }
      if (has(t, /^(stop|ok|okay|dismiss|done|thanks|thank you|got it|turn (it )?off|cancel|i'm up|im up|shut up|quiet|enough|alright)/)) {
        App.reminders.closeAlert(true);
        return respond(q, { say: 'Okay.', ms: 3000 });
      }
    }

    // ---- follow-ups ----
    if (pending) {
      const p = pending;
      pending = null;
      if (has(t, /^(never ?mind|cancel|forget it|stop|nothing)$/)) return respond(q, { say: 'Okay, cancelled.' });
      if (p.type === 'reminderTime') {
        const r = App.reminders.parse(`${p.kind === 'timer' ? 'timer for' : 'remind me'} ${t}`);
        if (r.hasTime) {
          const item = App.reminders.add({ text: p.text, due: r.due, repeat: r.repeat || p.repeat, kind: p.kind });
          return confirmReminder(q, item);
        }
        pending = p;
        return respond(q, { say: `Sorry, I didn't catch a time. You can say something like "at 5 pm" or "in 20 minutes".`, expectReply: true });
      }
      if (p.type === 'noteText') {
        const n = App.reminders.addNote(q.replace(/^(that|to) /i, ''), p.list);
        App.reminders.setTab('notes');
        return respond(q, { say: p.list ? `Added ${n.text} to your ${p.list} list.` : `Noted: ${n.text}.` });
      }
      if (p.type === 'confirmClear') {
        if (has(t, /^(yes|yeah|yep|sure|do it|ok|okay|please|confirm)/)) {
          if (p.what === 'notes') App.reminders.clearNotes(p.list); else App.reminders.clearAll(p.kind);
          return respond(q, { say: `Done. ${p.what === 'notes' ? 'Notes' : 'Reminders'} cleared.` });
        }
        return respond(q, { say: `Okay, I'll leave them.` });
      }
    }

    // ---- a weather warning is on screen ----
    if (!U.$('#wxWarn').classList.contains('hidden') && has(t, /^(stop|ok|okay|dismiss|done|thanks|thank you|got it|close|alright)/)) {
      App.alerts.hideWarning();
      return respond(q, { say: '', html: '<p>Okay.</p>', ms: 2000 });
    }

    // ---- stop / cancel ----
    if (has(t, /^(stop|cancel|never ?mind|be quiet|shut up|quiet|silence|stop talking|that's all|thats all|nothing|no thanks|no thank you|pause)$/)) {
      const wasSpeaking = App.speech && App.speech.state === 'speaking';
      if (App.speech) { App.speech.stopSpeaking(); App.speech.settle(); }
      hideReply();
      // "stop" with nothing being said stops the radio
      if (!wasSpeaking && App.radio.playing) App.radio.stop();
      return { text: '' };
    }

    // ---- radio ----
    if (has(t, /^(stop|pause|turn off|switch off|kill|end)( the| this)? (radio|music|station|stream|song|playing)$|^stop playing( music)?$/)) {
      App.radio.stop();
      return respond(q, { say: '', html: '<p>Radio off.</p>', ms: 2000 });
    }
    if (has(t, /(volume up|turn it up|louder|turn up the (volume|music|radio)|increase (the )?volume)/)) {
      App.radio.setVolume(App.radio.volume + 0.15);
      return respond(q, { say: '', html: `<p>Volume ${Math.round(App.radio.volume * 100)}%</p>`, ms: 2000 });
    }
    if (has(t, /(volume down|turn it down|quieter|softer|turn down the (volume|music|radio)|lower (the )?volume|decrease (the )?volume)/)) {
      App.radio.setVolume(App.radio.volume - 0.15);
      return respond(q, { say: '', html: `<p>Volume ${Math.round(App.radio.volume * 100)}%</p>`, ms: 2000 });
    }
    let rm = t.match(/(?:set )?(?:the )?volume (?:to |at )?(\d{1,3})(?: percent| %)?$/);
    if (rm) {
      App.radio.setVolume(Math.min(100, parseInt(rm[1], 10)) / 100);
      return respond(q, { say: '', html: `<p>Volume ${Math.round(App.radio.volume * 100)}%</p>`, ms: 2000 });
    }
    if (has(t, /^(next|change|skip|another|different)( the)? (station|channel|radio station)$|^(change|switch) (the )?(station|channel)$/)) {
      if (!App.radio.next(1)) return respond(q, { say: `There's no other station to switch to. Try "play jazz".` });
      return respond(q, { say: '', html: `<p>Switching station…</p>`, ms: 2500 });
    }
    if (has(t, /(what('s| is) (playing|this station|on the radio|this song)|which station is (this|playing)|what station is (this|playing))/)) {
      const s = App.radio.current;
      return respond(q, { say: App.radio.playing && s ? `You're listening to ${App.radio.shortName(s)}.` : `The radio isn't playing right now.` });
    }
    if (has(t, /((save|favou?rite|like|add|remember) (this |the )?(station|radio station)( to (my )?favou?rites)?|add (this|it) to (my )?favou?rites)/)) {
      if (!App.radio.current) return respond(q, { say: `Nothing is playing to save.` });
      const on = App.radio.toggleFav();
      return respond(q, { say: on ? `Saved ${App.radio.shortName(App.radio.current)} to your favourites.` : `Removed ${App.radio.shortName(App.radio.current)} from your favourites.` });
    }
    rm = t.match(/^(?:can you |could you |please )?(?:play|put on|start|turn on|listen to|tune (?:in )?to|switch to)\s+(.+?)(?: on the radio| please)?$/);
    if (rm && !/(photos?|pictures?|slide ?show|gallery|memories|video|movie)/.test(rm[1])) {
      let what = rm[1].replace(/^(some|a|an|the)\s+/, '').trim();
      if (/^(my )?favou?rite( station| radio)?$/.test(what)) {
        const f = App.radio.favorites[0];
        if (!f) return respond(q, { say: `You don't have a favourite station yet. While something's playing, say "save this station".` });
        App.radio.playStation(f, App.radio.favorites);
        return respond(q, { say: `Playing ${App.radio.shortName(f)}.` });
      }
      if (/^(radio|music|the radio|the music|radio station)$/.test(what) && App.radio.resume()) {
        return respond(q, { say: `Playing ${App.radio.shortName(App.radio.current)}.` });
      }
      if (/^(radio|music)$/.test(what)) what = '';
      try {
        const s = await App.radio.playQuery(what);
        if (!s) return respond(q, { say: `Sorry, I couldn't find a radio station for ${what}.` });
        return respond(q, { say: `Playing ${App.radio.shortName(s)}.`, html: `<div class="reply-confirm">${App.icon('radio')}<div><b>${U.esc(s.name)}</b><span>${U.esc(s.tags.join(', ') || 'Radio')} · say "next station" to switch</span></div></div>` });
      } catch (e) {
        return respond(q, { say: `Sorry, I couldn't reach the radio directory. Check the internet connection.` });
      }
    }

    // ---- severe weather alerts ----
    if (has(t, /(any|are there|is there|what|check|read|tell me)\b.*\b(weather )?(alerts?|warnings?|watch(es)?|advisor(y|ies))\b|^(weather )?(alerts|warnings)$|tornado|blizzard|winter storm warning/)) {
      await App.alerts.refresh();
      const list = App.alerts.list;
      return respond(q, {
        say: App.alerts.spoken(),
        html: list.length ? `<ul class="reply-list">${list.slice(0, 4).map(a => `<li><b>${U.esc(a.event)}</b><span>${a.end ? 'until ' + U.fmtWhen(a.end) : ''}</span></li>`).join('')}</ul>` : null
      });
    }

    // ---- help ----
    if (has(t, /(what can you do|what do you do|help me|^help$|what commands|how do i use you|what can i (say|ask))/)) {
      const html = `<p>Here are some things you can ask me:</p><ul class="help-list">
        <li>“What's the weather?” · “Will it rain tomorrow?” · “Do I need a jacket?”</li>
        <li>“Read me the news” · “More news” · “News about technology”</li>
        <li>“Remind me to call mom at 5 pm” · “Remind me tomorrow at 9 to pay the bill”</li>
        <li>“Set a timer for 10 minutes” · “Wake me up at 7 am”</li>
        <li>“Note down buy milk” · “Add eggs to my shopping list” · “Read my notes”</li>
        <li>“What are my reminders?” · “Cancel my timer”</li>
        <li>“What time is it in India?” · “Add a clock for London” · “Show my clocks”</li>
        <li>“Show the dashboard” · “Go home” · “Next photo” · “Show the weather”</li>
        <li>“Play jazz” · “Play Minnesota Public Radio” · “Next station” · “Louder” · “Stop the music”</li>
        <li>“Any weather alerts?” · “Is there a tornado warning?”</li>
        <li>“Tell me a joke” · “What's 15 percent of 80?” · or ask any question</li></ul>`;
      return respond(q, { say: "I can tell you the time and weather, read the news, set reminders, timers and alarms, take notes, show your photos, and answer questions. Here's a list of examples.", html, ms: 30000 });
    }

    // ---- world clocks ----
    let zm = t.match(/(?:what(?:'s| is)? the )?time (?:is it )?(?:in|for|at) (?:the )?([a-z][a-z ]+?)(?: right now| now)?$/) || t.match(/what time is it (?:in|for) ([a-z][a-z ]+?)(?: right now| now)?$/);
    if (zm) {
      const z = App.clock.findZone(zm[1]);
      if (!z) return respond(q, { say: `Sorry, I don't know the time zone for ${zm[1]}.` });
      const info = App.clock.zoneInfo(z.tz);
      const day = info.dayLabel === 'Today' ? '' : ` on ${info.weekday}`;
      return respond(q, { say: `It's ${info.time} ${info.ampm}${day} in ${z.label}.`, html: `<div class="reply-confirm">${App.icon('globe')}<div><b>${U.esc(z.label)} · ${info.time} ${info.ampm}</b><span>${info.weekday} · ${info.offLabel}</span></div></div>` });
    }
    zm = t.match(/^(?:add|set up|create|show)(?: a| me a| another)? (?:world )?clock (?:for|in) (?:the )?([a-z][a-z ]+)$/);
    if (zm) {
      const z = App.clock.findZone(zm[1]);
      if (!z) return respond(q, { say: `Sorry, I couldn't find a time zone for ${zm[1]}.` });
      const clocks = (S.get('clocks') || []).slice();
      if (!clocks.some(c => c.tz === z.tz)) clocks.push({ id: U.uid(), tz: z.tz, label: z.label, home: clocks.filter(c => c.home).length < 2 });
      S.set('clocks', clocks);
      App.clock.tick();
      App.home.openSheet('clocks');
      return respond(q, { say: `Added a clock for ${z.label}.` });
    }
    if (has(t, /^(show|open)( me)?( the| my)? (world )?(clocks|time zones|timezones)/)) { App.home.openSheet('clocks'); return respond(q, { say: '', html: '<p>Here are your clocks.</p>', ms: 2500 }); }

    // ---- time & date ----
    if (has(t, /(what('s| is)? the time|what time is it|time is it|current time|tell me the time|^time$|got the time)/)) {
      const d = new Date();
      return respond(q, { say: `It's ${U.fmtTime(d)}.` });
    }
    if (has(t, /(what('s| is)? (the |today's |todays )?date|what day is (it|today)|what's today|which day is it|^date$)/)) {
      const d = new Date();
      return respond(q, { say: `Today is ${U.DAYS[d.getDay()]}, ${U.MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}.` });
    }

    // ---- reminders: list / cancel / time left ----
    if (has(t, /(how much time|how long).*(left|remaining)|time left/)) {
      const timers = App.reminders.upcoming().filter(r => r.kind === 'timer');
      if (!timers.length) return respond(q, { say: `You don't have any timers running.` });
      return respond(q, { say: timers.map(r => `${r.text === 'Timer' ? 'Your timer' : r.text} has ${U.spokenDuration(r.due - Date.now())} left.`).join(' ') });
    }
    if (has(t, /(what|which|list|show|read|tell me|any|do i have|check)\b.*\b(reminders?|alarms?|timers?|schedule|agenda|to ?dos?)/) && !has(t, /^(remind|set|add|create)/)) {
      App.reminders.setTab('reminders');
      const kind = /alarm/.test(t) ? 'alarm' : /timer/.test(t) ? 'timer' : null;
      let list = App.reminders.upcoming();
      if (kind) list = list.filter(r => r.kind === kind);
      if (/today/.test(t)) list = list.filter(r => U.sameDay(r.due, Date.now()));
      if (/tomorrow/.test(t)) list = list.filter(r => U.sameDay(r.due, Date.now() + 86400e3));
      const noun = kind || 'reminder';
      if (!list.length) return respond(q, { say: `You don't have any ${noun}s${/today/.test(t) ? ' today' : /tomorrow/.test(t) ? ' tomorrow' : ''}.` });
      const items = list.slice(0, 6).map(r => `${App.reminders.swapPerson(r.text.toLowerCase())} ${U.spokenWhen(r.due)}`);
      const html = `<ul class="reply-list">${list.slice(0, 8).map(r => `<li><b>${U.esc(r.text)}</b><span>${U.fmtWhen(r.due)}</span></li>`).join('')}</ul>`;
      return respond(q, { say: `You have ${list.length} ${noun}${list.length > 1 ? 's' : ''}: ${items.join('; ')}.`, html });
    }
    if (has(t, /(cancel|delete|remove|clear|turn off|stop|get rid of|dismiss)\b.*\b(reminders?|alarms?|timers?)/)) {
      const kind = /alarm/.test(t) ? 'alarm' : /timer/.test(t) ? 'timer' : 'reminder';
      const all = /\ball\b|every|reminders|alarms|timers/.test(t);
      const about = (t.match(/(?:about|to|for|called) (.+)$/) || [])[1];
      let list = App.reminders.upcoming().filter(r => kind === 'reminder' ? true : r.kind === kind);
      if (about) {
        const words = about.split(' ').filter(w => w.length > 2);
        const hit = list.find(r => words.some(w => r.text.toLowerCase().includes(w)));
        if (hit) { App.reminders.remove(hit.id); return respond(q, { say: `Okay, I've cancelled "${hit.text}".` }); }
      }
      if (!list.length) return respond(q, { say: `You don't have any ${kind}s to cancel.` });
      if (list.length === 1) { App.reminders.remove(list[0].id); return respond(q, { say: `Okay, I've cancelled "${list[0].text}".` }); }
      if (all) {
        pending = { type: 'confirmClear', what: 'reminders', kind: kind === 'reminder' ? null : kind };
        return respond(q, { say: `You have ${list.length} ${kind}s. Should I delete all of them?`, expectReply: true });
      }
      const first = list[0];
      App.reminders.remove(first.id);
      return respond(q, { say: `Okay, I've cancelled your next ${kind}, "${first.text}".` });
    }

    // ---- reminders / timers / alarms: create ----
    if (has(t, /(remind|reminder|timer|alarm|wake me|countdown|don't let me forget|dont let me forget|do not let me forget)/)) {
      const r = App.reminders.parse(q);
      if (!r.hasTime) {
        pending = { type: 'reminderTime', text: r.text, kind: r.kind, repeat: r.repeat };
        const ask = r.kind === 'timer' ? 'How long should the timer be?' : r.kind === 'alarm' ? 'What time should I set the alarm for?' : `When should I remind you${r.text && r.text !== 'Reminder' ? ' to ' + App.reminders.swapPerson(r.text.toLowerCase()) : ''}?`;
        return respond(q, { say: ask, expectReply: true });
      }
      const item = App.reminders.add(r);
      return confirmReminder(q, item);
    }

    // ---- notes & lists ----
    let m = t.match(/^(?:please )?(?:add|put) (.+?) (?:to|on|in) (?:my |the )?([a-z]+(?: [a-z]+)?) list$/);
    if (m) {
      const list = m[2].replace(/^(grocery|groceries)$/, 'shopping');
      const items = m[1].split(/,| and /).map(s => s.trim()).filter(Boolean);
      items.forEach(i => App.reminders.addNote(i, list));
      App.reminders.setTab('notes');
      return respond(q, { say: `Added ${items.join(' and ')} to your ${list} list.` });
    }
    m = t.match(/what(?:'s| is| do i have)? (?:on|in) (?:my |the )?([a-z]+(?: [a-z]+)?) list/) || t.match(/(?:read|show|tell me) (?:me )?(?:my |the )?([a-z]+) list/);
    if (m) {
      const list = m[1].replace(/^(grocery|groceries)$/, 'shopping');
      const items = App.reminders.notes.filter(n => n.list === list && !n.done);
      App.reminders.setTab('notes');
      if (!items.length) return respond(q, { say: `Your ${list} list is empty.` });
      return respond(q, { say: `On your ${list} list: ${items.map(i => i.text).join(', ')}.`, html: `<p>Your ${U.esc(list)} list:</p><ul class="reply-list">${items.map(i => `<li><b>${U.esc(i.text)}</b></li>`).join('')}</ul>` });
    }
    if (has(t, /(read|what are|what's in|show|list|tell me|check)\b.*\bnotes?\b/) && !has(t, /^(take|make|write|add)/)) {
      const items = App.reminders.notes.filter(n => !n.done);
      App.reminders.setTab('notes');
      if (!items.length) return respond(q, { say: `You don't have any notes.` });
      return respond(q, { say: `You have ${items.length} note${items.length > 1 ? 's' : ''}: ${items.slice(0, 8).map(i => i.text).join('; ')}.`, html: `<ul class="reply-list">${items.slice(0, 10).map(i => `<li><b>${U.esc(i.text)}</b><span>${U.relTime(i.created)}</span></li>`).join('')}</ul>` });
    }
    if (has(t, /(clear|delete|remove|erase|wipe)\b.*\bnotes?\b/)) {
      const n = App.reminders.notes.length;
      if (!n) return respond(q, { say: `You don't have any notes.` });
      pending = { type: 'confirmClear', what: 'notes' };
      return respond(q, { say: `Delete all ${n} notes?`, expectReply: true });
    }
    m = t.match(/^(?:please )?(?:(?:take|make|write|add|jot|save|create)(?: down)?(?: a| me a)? (?:quick )?note(?: that| saying| to say| of| about|:)?|note (?:down|that)|note:|jot (?:this |that )?down|write (?:this |that )?down|remember (?:that|this)|don't forget (?:that)?)\s*(.*)$/);
    if (m) {
      const text = q.replace(/^(please )?((take|make|write|add|jot|save|create)( down)?( a| me a)?( quick)? note( that| saying| to say| of| about|:)?|note (down|that)|note:|jot (this |that )?down|write (this |that )?down|remember (that|this)|don't forget( that)?)\s*/i, '').trim();
      if (!text) { pending = { type: 'noteText' }; return respond(q, { say: 'Sure, what should I note down?', expectReply: true }); }
      const n = App.reminders.addNote(text);
      App.reminders.setTab('notes');
      return respond(q, { say: `Got it, I've noted: ${n.text}.` });
    }

    // ---- weather ----
    if (has(t, /(weather|forecast|temperature|how (hot|cold|warm)|is it (hot|cold|warm|sunny|raining|snowing|windy)|rain|umbrella|snow|jacket|coat|sunscreen|degrees outside|outside today|what to wear|should i wear|humid)/)) {
      const W = App.weather;
      if (!W.data) await W.refresh();
      const dayMatch = t.match(/(sunday|monday|tuesday|wednesday|thursday|friday|saturday)/);
      let say;
      if (/week|weekend|next few days|coming days/.test(t)) say = W.summaryWeek();
      else if (/tomorrow/.test(t)) say = /rain|umbrella/.test(t) ? (W.data.daily[1].pop >= 40 ? `Yes, there's a ${W.data.daily[1].pop} percent chance of rain tomorrow. ` : `Rain isn't likely tomorrow, only ${W.data.daily[1].pop} percent. `) + W.summaryDay(1) : W.summaryDay(1);
      else if (dayMatch) {
        const target = U.DAYS.map(d => d.toLowerCase()).indexOf(dayMatch[1]);
        const idx = W.data ? W.data.daily.findIndex(d => new Date(d.date).getDay() === target) : -1;
        say = idx > 0 ? W.summaryDay(idx) : idx === 0 ? W.summaryNow() : `I don't have a forecast for ${dayMatch[1]} yet.`;
      }
      else if (/rain|umbrella/.test(t)) say = W.rainAnswer();
      else if (/jacket|coat|wear|sunscreen|cold|hot|warm/.test(t)) {
        const tips = W.suggestions().filter(s => /coat|shirt|sun|thermo|water|umbrella/.test(s.icon));
        say = `It's ${Math.round(S.tempUnit() === 'F' ? W.data.current.feels * 9 / 5 + 32 : W.data.current.feels)} degrees out, feeling-wise. ` + (tips.length ? tips.slice(0, 2).map(x => x.text).join(' ') : `No jacket needed. It's comfortable out.`);
      }
      else say = W.summaryNow();
      if (/^(show|open)/.test(t)) App.home.openSheet('weather');
      return respond(q, { say });
    }

    // ---- news ----
    if (has(t, /^(show|open)( me)?( the)? (news|headlines)$/)) { App.home.openSheet('news'); return respond(q, { say: '', html: '<p>Here are the latest headlines.</p>', ms: 2500 }); }
    if (has(t, /(news|headlines|what's happening|whats happening|what is happening in the world)/)) {
      const lead = /^(?:(?:what's|what is|whats|read|tell|give|show|get|me|the|any|some|latest|top|today's|todays|any|is|there|other)\s+)*/;
      const topic = (t.match(/(?:news|headlines) (?:about|on|regarding|for|from) (.+)$/) || t.replace(lead, '').match(/^([a-z]+(?: [a-z]+)?) news$/) || [])[1];
      if (topic && !/^(the|top|latest|today's|todays|some|me|morning|world|daily|more|next|other|breaking|local|todays top|evening|the latest)$/.test(topic)) {
        const list = await App.news.search(topic);
        if (!list.length) return respond(q, { say: `I couldn't find any news about ${topic}.` });
        return respond(q, {
          say: `Here's the latest on ${topic}. ` + list.slice(0, 4).map(i => `${i.title}.`).join(' '),
          html: newsHtml(list.slice(0, 6)), ms: 40000
        });
      }
      const more = /more|next|other|else/.test(t);
      const list = App.news.headlines(5, more);
      if (!list || !list.length) return respond(q, { say: more ? `That's all the headlines I have right now.` : `I couldn't load the news. Check the internet connection.` });
      return respond(q, {
        say: `${more ? 'More headlines' : 'Here are the top headlines'}. ` + list.map(i => `From ${i.source}: ${i.title}.`).join(' ') + ` Say "more news" for more.`,
        html: newsHtml(list), ms: 45000
      });
    }

    // ---- photos & screen ----
    if (has(t, /((show|open|start|play|display|put on|view)( me)?( my| the| some)? (photos?|pictures?|slide ?show|photo mode|gallery|memories)|^(photo mode|slideshow|slide show)$|full ?screen (photos?|pictures?|slide ?show)|(go|back) (to )?(the )?home( screen)?|^go back$)/)) {
      App.home.closeSheet();
      App.home.go(0);
      return respond(q, { say: App.photos.count ? '' : 'You need to choose a photo folder first. Open settings, then Photos.', html: '<p>Home screen</p>', ms: 2000 });
    }
    if (has(t, /((show|open)( me)?( the)? (dashboard|details|detailed view|everything|overview|my day)|^dashboard$)/)) {
      App.home.closeSheet();
      App.home.go(1);
      return respond(q, { say: '', html: '<p>Dashboard</p>', ms: 2000 });
    }
    if (has(t, /^(next|skip)( photo| picture| one| image)?$|^(show (me )?(the )?)?next (photo|picture|image)/)) { App.photos.next(); return respond(q, { say: '', html: '<p>Next photo</p>', ms: 1500 }); }
    if (has(t, /^(previous|go back one|last|back)( photo| picture| one| image)?$|previous (photo|picture|image)/)) { App.photos.prev(); return respond(q, { say: '', html: '<p>Previous photo</p>', ms: 1500 }); }
    if (has(t, /(pause|stop) (the )?(slide ?show|photos?)/)) { App.photos.setPlaying(false); return respond(q, { say: 'Slideshow paused.', ms: 2500 }); }
    if (has(t, /(resume|play|continue|start) (the )?(slide ?show|photos?)/)) { App.photos.setPlaying(true); return respond(q, { say: 'Slideshow resumed.', ms: 2500 }); }
    if (has(t, /(open|show) (the )?settings/)) { App.settingsUI.open(); return respond(q, { say: 'Opening settings.', ms: 2500 }); }

    // ---- small talk ----
    if (has(t, /^(hi|hello|hey|hiya|howdy|yo|good (morning|afternoon|evening))( there)?$/)) {
      const name = (S.get('name') || '').trim();
      return respond(q, { say: `${App.clock.greeting(new Date()).replace(/^Good night/, 'Hello')}! How can I help?`.replace(`, ${name}!`, `, ${name}!`), expectReply: true });
    }
    if (has(t, /^(good night|goodnight)$/)) return respond(q, { say: `Good night${S.get('name') ? ', ' + S.get('name') : ''}. Sleep well!` });
    if (has(t, /how are you|how's it going|how are things/)) return respond(q, { say: `I'm doing great, thanks for asking! What can I do for you?`, expectReply: true });
    if (has(t, /^(thanks|thank you|cheers|nice|great|awesome|perfect|cool)( so much| very much)?$/)) return respond(q, { say: U.pick(["You're welcome!", 'Any time!', 'Happy to help!']) });
    if (has(t, /(who are you|what('s| is) your name|what are you)/)) return respond(q, { say: `I'm ${assistantName()}, your daily assistant. I can help with the weather, news, reminders, notes and more.` });
    if (has(t, /(tell me a joke|say something funny|make me laugh|^joke$|another joke)/)) return respond(q, { say: U.pick(JOKES) });
    if (has(t, /(flip a coin|heads or tails)/)) return respond(q, { say: `It's ${Math.random() < 0.5 ? 'heads' : 'tails'}.` });
    if (has(t, /roll (a |the )?(die|dice)/)) return respond(q, { say: `You rolled a ${1 + Math.floor(Math.random() * 6)}.` });

    // ---- maths ----
    const v = calc(t);
    if (v !== null && v !== undefined) return respond(q, { say: `That's ${v}.` });

    // ---- everything else: AI ----
    if (S.get('aiProvider') === 'off') return respond(q, { say: `Sorry, I don't know how to help with that. Say "what can you do" to hear some examples.` });
    const ai = await askAI(q);
    if (ai) {
      const via = PROVIDER_LABEL[ai.via];
      return respond(q, { say: ai.text, html: `<p>${U.esc(ai.text).replace(/\n/g, '<br>')}</p><div class="via">${via}</div>` });
    }
    return respond(q, { say: `Sorry, I couldn't find an answer to that. For open questions, start Ollama or add a free AI key in Settings.` });
  }

  function confirmReminder(q, item) {
    const what = App.reminders.swapPerson(item.text.toLowerCase());
    App.reminders.setTab('reminders');
    let say;
    if (item.kind === 'timer') say = `Timer set for ${U.spokenDuration(item.due - Date.now() + 500)}.`;
    else if (item.kind === 'alarm') say = `Alarm set for ${U.spokenWhen(item.due).replace(/^at /, '')}.`;
    else say = `Okay, I'll remind you to ${what.replace(/^(to |that )/, '')} ${U.spokenWhen(item.due)}.`;
    if (item.repeat) say += ` This repeats ${item.repeat === 'daily' ? 'every day' : item.repeat === 'weekdays' ? 'every weekday' : 'every week'}.`;
    return respond(q, { say, html: `<div class="reply-confirm">${App.icon(item.kind === 'timer' ? 'timer' : item.kind === 'alarm' ? 'alarm' : 'bell')}<div><b>${U.esc(item.text)}</b><span>${item.kind === 'timer' ? 'in ' + U.countdown(item.due - Date.now()) : U.fmtWhen(item.due)}${item.repeat ? ' · repeats ' + item.repeat : ''}</span></div></div>` });
  }

  function newsHtml(list) {
    return `<ul class="reply-news">${list.map(i => `<li data-link="${U.esc(i.link)}">${i.image ? `<i style="background-image:url('${U.esc(i.image)}')"></i>` : ''}<div><b>${U.esc(i.title)}</b><span>${U.esc(i.source)} · ${U.relTime(i.date)}</span></div></li>`).join('')}</ul>`;
  }

  App.brain = { handle, askAI, fixMishears, providers, ollamaAvailable, hideReply, calc, CLOUD_PRESETS, get pending() { return pending; } };
})();

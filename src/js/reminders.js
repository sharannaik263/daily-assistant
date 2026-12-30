// Reminders, timers, alarms and notes – stored locally, with natural language time parsing.
window.App = window.App || {};

(function () {
  const U = App.util;
  const S = App.settings;

  let reminders = [];
  let notes = [];
  let alertQueue = [];
  let current = null;       // reminder currently being alerted
  let alertRepeatT = null;
  let alertAutoCloseT = null;
  let activeTab = 'reminders';

  const saveR = () => window.native.storeSet('reminders', reminders);
  const saveN = () => window.native.storeSet('notes', notes);

  // ===================================================================
  // Natural language time parsing
  // ===================================================================
  const DOW = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const MON = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const PARTS = { morning: 9, afternoon: 14, evening: 18, tonight: 20, night: 20, noon: 12, midday: 12, lunch: 12, lunchtime: 12, midnight: 0, dinner: 18, breakfast: 8 };

  function swapPerson(s) {
    return s.replace(/\b(my|me|i|i'm|i am|myself|mine)\b/g, m => ({ my: 'your', me: 'you', i: 'you', "i'm": "you're", 'i am': 'you are', myself: 'yourself', mine: 'yours' }[m]));
  }

  /**
   * Parse a reminder/timer/alarm request.
   * Returns { text, due, repeat, kind, hasTime } – due is null if no time could be found.
   */
  function parse(raw, nowTs = Date.now()) {
    const now = new Date(nowTs);
    let t = ' ' + U.normalize(raw) + ' ';
    let kind = 'reminder';
    let repeat = null;
    let due = null;
    const cut = (re) => { t = t.replace(re, ' ').replace(/\s+/g, ' '); };

    // --- kind ---
    if (/ (timer|countdown) /.test(t)) kind = 'timer';
    else if (/ (alarm|wake me( up)?) /.test(t)) kind = 'alarm';

    // --- repetition ---
    let weeklyDay = null;
    if (/ every ?(single )?(day|morning|night|evening|afternoon) | daily /.test(t)) {
      repeat = 'daily';
      const pm = t.match(/ every ?(morning|night|evening|afternoon) /);
      if (pm) t = t.replace(pm[0], ` ${pm[1] === 'night' ? 'tonight' : pm[1]} `);
      cut(/ every ?(single )?day | daily /);
    } else if (/ (every weekday|on weekdays|weekdays) /.test(t)) {
      repeat = 'weekdays'; cut(/ (every weekday|on weekdays|weekdays) /);
    } else {
      const wm = t.match(/ every (sunday|monday|tuesday|wednesday|thursday|friday|saturday) /);
      if (wm) { repeat = 'weekly'; weeklyDay = DOW.indexOf(wm[1]); cut(wm[0]); }
    }

    // --- relative ("in 10 minutes", "10 minutes from now", timers "for 5 minutes") ---
    const UNIT = { s: 1e3, sec: 1e3, secs: 1e3, second: 1e3, seconds: 1e3, m: 60e3, min: 60e3, mins: 60e3, minute: 60e3, minutes: 60e3, h: 3600e3, hr: 3600e3, hrs: 3600e3, hour: 3600e3, hours: 3600e3, day: 86400e3, days: 86400e3, week: 604800e3, weeks: 604800e3 };
    const unitRe = '(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?)';
    let rel = 0;
    let relMatched = false;
    const relRe = new RegExp(` (?:in|after|for|within)? ?(\\d+(?:\\.\\d+)?) ${unitRe}(?: and (?:a half|(\\d+) ${unitRe}))?(?: from now| later)? `);
    let m = t.match(relRe);
    if (m && (/ (in|after|for|within) /.test(m[0]) || / from now| later/.test(m[0]) || kind === 'timer')) {
      rel = parseFloat(m[1]) * UNIT[m[2]];
      if (/a half/.test(m[0])) rel += 0.5 * UNIT[m[2]];
      if (m[3]) rel += parseFloat(m[3]) * UNIT[m[4]];
      relMatched = true;
      cut(m[0]);
    } else {
      // "5 minute timer"
      m = t.match(/ (\d+) (second|minute|hour)s? (timer|countdown|alarm) /);
      if (m) { rel = parseInt(m[1], 10) * UNIT[m[2]]; relMatched = true; kind = 'timer'; t = t.replace(m[0], ` ${m[3]} `); }
    }
    if (relMatched) due = nowTs + rel;

    // --- absolute date ---
    let date = null;            // Date at midnight of target day
    let dateExplicit = false;
    const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const addDays = (n) => { const d = new Date(today0); d.setDate(d.getDate() + n); return d; };

    if (/ (the )?day after tomorrow /.test(t)) { date = addDays(2); dateExplicit = true; cut(/ (the )?day after tomorrow /); }
    else if (/ tomorrow /.test(t) || / tmrw /.test(t)) { date = addDays(1); dateExplicit = true; cut(/ (tomorrow|tmrw) /); }
    else if (/ today /.test(t)) { date = addDays(0); dateExplicit = true; cut(/ today /); }
    else if (/ next week /.test(t)) { date = addDays(7); dateExplicit = true; cut(/ next week /); }

    m = t.match(/ (?:on |this |next |coming )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday) /);
    if (m && !date) {
      const target = DOW.indexOf(m[1]);
      let diff = (target - now.getDay() + 7) % 7;
      if (diff === 0) diff = 7;
      date = addDays(diff); dateExplicit = true; cut(m[0]);
    }
    m = t.match(new RegExp(` (?:on )?(?:the )?(${MON.join('|')}) (?:the )?(\\d{1,2})(?:st|nd|rd|th)? `)) ||
        t.match(new RegExp(` (?:on )?the (\\d{1,2})(?:st|nd|rd|th)(?: of (${MON.join('|')}))? `));
    if (m && !date) {
      let month, day;
      if (isNaN(parseInt(m[1], 10))) { month = MON.indexOf(m[1]); day = parseInt(m[2], 10); }
      else { day = parseInt(m[1], 10); month = m[2] ? MON.indexOf(m[2]) : now.getMonth(); }
      let d = new Date(now.getFullYear(), month, day);
      if (d < today0) d = m[2] || isNaN(parseInt(m[1], 10)) ? new Date(now.getFullYear() + 1, month, day) : new Date(now.getFullYear(), month + 1, day);
      if (day >= 1 && day <= 31) { date = d; dateExplicit = true; cut(m[0]); }
    }

    // --- time of day ---
    let hour = null, minute = 0, meridiem = null;
    m = t.match(/ (?:at |by |around )?(half|quarter) (past|after|to) (\d{1,2}) ?(am|pm)? /);
    if (m) {
      hour = parseInt(m[3], 10); meridiem = m[4] || null;
      const q = m[1] === 'half' ? 30 : 15;
      if (m[2] === 'to') { hour = (hour + 23) % 24; minute = 60 - q; } else minute = q;
      cut(m[0]);
    }
    if (hour === null) {
      // "for 7" only means a time for alarms ("alarm for 7"), not "dinner for 4 people"
      m = t.match(new RegExp(` (?:${kind === 'alarm' ? 'at|by|around|for|@' : 'at|by|around|@'}) (\\d{1,2})(?:[: ](\\d{2}))?(?: (am|pm))? `)) ||
          t.match(/ (\d{1,2})(?:[: ](\d{2}))? (am|pm) /) ||
          t.match(/ (\d{1,2}):(\d{2}) /);
      if (m) {
        const h = parseInt(m[1], 10), mm = m[2] ? parseInt(m[2], 10) : 0;
        if (h <= 23 && mm <= 59) { hour = h; minute = mm; meridiem = m[3] || null; cut(m[0]); }
      }
    }
    let part = null;
    m = t.match(/ (?:in the |this |at |tomorrow )?(morning|afternoon|evening|tonight|night|noon|midday|midnight|lunchtime|lunch|dinner|breakfast)(?: time)? /);
    // meal words are only a time when no clock time was given ("at lunch" vs "buy dinner at 6")
    if (m && !(hour !== null && /lunch|dinner|breakfast/.test(m[1]))) {
      part = m[1];
      if (part === 'tonight' && !date) { date = addDays(0); }
      cut(m[0]);
    }

    if (hour !== null || part !== null || date !== null) {
      if (hour === null) { hour = part ? PARTS[part] : 9; minute = 0; }
      else if (hour <= 12) {
        if (meridiem === 'pm' && hour < 12) hour += 12;
        else if (meridiem === 'am' && hour === 12) hour = 0;
        else if (!meridiem) {
          if (part && ['afternoon', 'evening', 'tonight', 'night', 'dinner'].includes(part) && hour < 12) hour += 12;
          else if (part && ['morning', 'breakfast'].includes(part)) { /* keep am */ }
          else if (kind === 'alarm') { /* "wake me up at 7" means 7 am */ }
          else if (dateExplicit) { if (hour >= 1 && hour <= 6) hour += 12; }
          else {
            // pick the next upcoming of h am / h pm today
            const c1 = new Date(today0); c1.setHours(hour === 12 ? 12 : hour, minute);
            const c2 = new Date(today0); c2.setHours(hour === 12 ? 0 : hour + 12, minute);
            if (c1 > now) hour = c1.getHours();
            else if (c2 > now && hour !== 12) hour = c2.getHours();
            else if (kind === 'alarm') { /* tomorrow morning */ }
          }
        }
      }
      const d = new Date(date || today0);
      d.setHours(hour, minute, 0, 0);
      if (d <= now && !dateExplicit) d.setDate(d.getDate() + 1);
      if (!relMatched) due = d.getTime();
      else if (date && relMatched) { /* "tomorrow in 2 hours" – rare, keep relative */ }
    }

    // weekly on a specific day
    if (repeat === 'weekly' && weeklyDay !== null && due) {
      const d = new Date(due);
      while (d.getDay() !== weeklyDay || d <= now) d.setDate(d.getDate() + 1);
      due = d.getTime();
    }
    if (repeat === 'weekdays' && due) {
      const d = new Date(due);
      while (d.getDay() === 0 || d.getDay() === 6 || d <= now) d.setDate(d.getDate() + 1);
      due = d.getTime();
    }

    // --- the task text ---
    let text = t
      .replace(/ (please|could you|can you|would you|will you|hey|okay|ok) /g, ' ')
      .replace(/^ ?(set|create|add|make|start|schedule)( me)?( up)? (a |an |the )?(new )?/, ' ')
      .replace(/ ?(remind(er)?s?|alarm|timer|countdown) (me )?(to |that |about |for |of )?/, ' ')
      .replace(/^ ?(remind me|wake me up|wake me|don't let me forget|do not let me forget|make sure i|tell me) (to |that |about )?/, ' ')
      .replace(/^ ?(to|that|about|for|of|me) /, ' ')
      .replace(/ (at|on|by|in|for|and)\s*$/, ' ')
      .replace(/\s+/g, ' ').trim();
    if (/^(to|that|about) /.test(text)) text = text.replace(/^(to|that|about) /, '');
    if (!text) text = kind === 'timer' ? 'Timer' : kind === 'alarm' ? 'Alarm' : 'Reminder';
    else if (kind === 'alarm' && /^(up|me up)$/.test(text)) text = 'Wake up';
    else if (kind === 'timer' && !/timer/i.test(text)) text = U.cap(text) + ' timer';

    return { text: U.cap(text), due, repeat, kind, hasTime: due != null };
  }

  // ===================================================================
  // Data operations
  // ===================================================================
  function add({ text, due, repeat = null, kind = 'reminder' }) {
    const r = { id: U.uid(), text, due, repeat, kind, created: Date.now(), fired: false };
    reminders.push(r);
    reminders.sort((a, b) => a.due - b.due);
    saveR(); render();
    return r;
  }
  function remove(id) { reminders = reminders.filter(r => r.id !== id); saveR(); render(); }
  function clearAll(kind) { reminders = kind ? reminders.filter(r => r.kind !== kind) : []; saveR(); render(); }
  function upcoming() { return reminders.filter(r => !r.fired).sort((a, b) => a.due - b.due); }

  function addNote(text, list = null) {
    const n = { id: U.uid(), text: U.cap(text.trim()), list, created: Date.now(), done: false };
    notes.unshift(n); saveN(); render();
    return n;
  }
  function removeNote(id) { notes = notes.filter(n => n.id !== id); saveN(); render(); }
  function toggleNote(id) { const n = notes.find(x => x.id === id); if (n) { n.done = !n.done; saveN(); render(); } }
  function clearNotes(list) { notes = list ? notes.filter(n => n.list !== list) : []; saveN(); render(); }

  function nextOccurrence(r) {
    const d = new Date(r.due);
    const now = Date.now();
    do {
      if (r.repeat === 'weekly') d.setDate(d.getDate() + 7);
      else d.setDate(d.getDate() + 1);
      if (r.repeat === 'weekdays') while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
    } while (d.getTime() <= now);
    return d.getTime();
  }

  // ===================================================================
  // Scheduler & alerts
  // ===================================================================
  function check() {
    const now = Date.now();
    let changed = false;
    for (const r of reminders) {
      if (!r.fired && r.due <= now) {
        const late = now - r.due;
        alertQueue.push(Object.assign({}, r, { late }));
        if (r.repeat) { r.due = nextOccurrence(r); }
        else r.fired = true;
        changed = true;
      }
    }
    if (changed) { saveR(); render(); }
    if (!current && alertQueue.length) showAlert(alertQueue.shift());
    tickCountdowns();
  }

  function showAlert(r) {
    current = r;
    const kindLabel = r.kind === 'timer' ? "Time's up" : r.kind === 'alarm' ? 'Alarm' : (r.late > 5 * 60e3 ? 'Missed reminder' : 'Reminder');
    U.$('#alertKind').textContent = kindLabel;
    U.$('#alertText').textContent = r.text;
    U.$('#alertTime').textContent = r.late > 5 * 60e3 ? `Was due ${U.fmtWhen(r.due)}` : U.fmtTime(r.due);
    const el = U.$('#alert');
    el.classList.remove('hidden');
    requestAnimationFrame(() => el.classList.add('open'));
    window.native.focus();
    if (S.get('desktopNotifications')) window.native.notify(kindLabel, r.text);
    U.emit('alert', r);

    let count = 0;
    const ring = () => {
      U.chime('alert');
      if (count === 0 || count % 3 === 0) {
        if (S.get('speakReminders') && App.speech) {
          const phrase = r.kind === 'timer' ? (r.text === 'Timer' ? 'Your timer is done.' : `Your ${r.text.toLowerCase()} is done.`) : r.kind === 'alarm' ? `It's ${U.fmtTime(Date.now())}. ${r.text === 'Alarm' ? 'Time to get up!' : r.text}` : `Reminder: ${swapPerson(r.text.toLowerCase())}`;
          setTimeout(() => App.speech.say(phrase), 900);
        }
      }
      count++;
    };
    ring();
    clearInterval(alertRepeatT);
    alertRepeatT = setInterval(ring, r.kind === 'alarm' ? 5000 : 10000);
    clearTimeout(alertAutoCloseT);
    alertAutoCloseT = setTimeout(() => closeAlert(false), (r.kind === 'alarm' ? 5 : 2) * 60e3);
  }

  function closeAlert(done = true) {
    if (!current) return;
    clearInterval(alertRepeatT);
    clearTimeout(alertAutoCloseT);
    if (App.speech) App.speech.stopSpeaking();
    const r = reminders.find(x => x.id === current.id);
    if (done && r && !r.repeat) { reminders = reminders.filter(x => x.id !== r.id); saveR(); }
    const el = U.$('#alert');
    el.classList.remove('open');
    setTimeout(() => el.classList.add('hidden'), 300);
    current = null;
    render();
    U.emit('alert-closed');
    setTimeout(check, 600);
  }

  function snooze(minutes = 10) {
    if (!current) return false;
    const r = reminders.find(x => x.id === current.id);
    if (r && !r.repeat) { r.due = Date.now() + minutes * 60e3; r.fired = false; }
    else add({ text: current.text, due: Date.now() + minutes * 60e3, kind: current.kind });
    saveR();
    const was = current;
    current = null;
    clearInterval(alertRepeatT);
    clearTimeout(alertAutoCloseT);
    if (App.speech) App.speech.stopSpeaking();
    const el = U.$('#alert');
    el.classList.remove('open');
    setTimeout(() => el.classList.add('hidden'), 300);
    render();
    U.emit('alert-closed');
    U.toast(`Snoozed "${was.text}" for ${minutes} minutes`);
    return true;
  }

  // ===================================================================
  // Rendering
  // ===================================================================
  function whenLabel(r) {
    const left = r.due - Date.now();
    if (r.fired) return `<span class="missed">Missed · ${U.fmtWhen(r.due)}</span>`;
    if (left < 3600e3 && left > 0) return `<span class="cd" data-due="${r.due}">in ${U.countdown(left)}</span>`;
    return U.fmtWhen(r.due);
  }

  function render() {
    const rl = U.$('#remList');
    const list = reminders.slice().sort((a, b) => (a.fired - b.fired) || (a.due - b.due));
    rl.innerHTML = list.length ? list.map(r => `
      <li class="item ${r.fired ? 'fired' : ''}" data-id="${r.id}">
        <span class="item-ico ${r.kind}">${App.icon(r.kind === 'timer' ? 'timer' : r.kind === 'alarm' ? 'alarm' : 'bell')}</span>
        <div class="item-main">
          <div class="item-text">${U.esc(r.text)}</div>
          <div class="item-sub">${whenLabel(r)}${r.repeat ? ` · ${App.icon('repeat')} ${r.repeat}` : ''}</div>
        </div>
        <button class="icon-btn xs del" title="Delete">${App.icon('trash')}</button>
      </li>`).join('') : `<li class="empty">No reminders. Try saying<br><em>“Hey Surface, remind me to call mom at 5 pm”</em></li>`;

    const nl = U.$('#noteList');
    nl.innerHTML = notes.length ? notes.map(n => `
      <li class="item note ${n.done ? 'done' : ''}" data-id="${n.id}">
        <button class="check" title="Mark done">${n.done ? App.icon('check') : ''}</button>
        <div class="item-main">
          <div class="item-text">${U.esc(n.text)}</div>
          <div class="item-sub">${n.list ? `<span class="chip">${U.esc(n.list)} list</span>` : ''}${U.relTime(n.created)}</div>
        </div>
        <button class="icon-btn xs del" title="Delete">${App.icon('trash')}</button>
      </li>`).join('') : `<li class="empty">No notes yet. Try saying<br><em>“Hey Surface, note down buy milk”</em></li>`;

    const active = reminders.filter(r => !r.fired).length;
    U.$('#remCount').textContent = active ? active : '';
    U.$('#noteCount').textContent = notes.filter(n => !n.done).length || '';

    const nxt = upcoming()[0];
    const before = U.$('#nextUp').innerHTML === '';
    U.$('#nextUp').innerHTML = nxt ? `${App.icon(nxt.kind === 'timer' ? 'timer' : nxt.kind === 'alarm' ? 'alarm' : 'bell')}<span>${U.esc(nxt.text)}</span><b>${nxt.due - Date.now() < 3600e3 ? `<span class="cd" data-due="${nxt.due}">in ${U.countdown(nxt.due - Date.now())}</span>` : U.fmtWhen(nxt.due)}</b>` : '';
    // the "next up" line changes the height of the left column – re-fit the weather card
    if (before !== !nxt && App.weather) App.weather.fit();

    // no reminders and no notes → no card at all (news gets the whole column)
    const card = U.$('#tasksCard');
    const empty = !reminders.length && !notes.length;
    if (card.classList.contains('hidden') !== empty) {
      card.classList.toggle('hidden', empty);
      requestAnimationFrame(() => U.fitChildren(U.$('#newsList')));
    }
    U.emit('reminders', upcoming());
  }

  function tickCountdowns() {
    U.$$('.cd[data-due]').forEach(el => {
      const left = Number(el.dataset.due) - Date.now();
      el.textContent = left > 0 ? `in ${U.countdown(left)}` : 'now';
    });
  }

  function setTab(tab) {
    activeTab = tab;
    U.$$('.tasks-card .tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    U.$('#tabReminders').classList.toggle('hidden', tab !== 'reminders');
    U.$('#tabNotes').classList.toggle('hidden', tab !== 'notes');
    U.$('#quickInput').placeholder = tab === 'reminders' ? 'Add a reminder… e.g. call mom at 5pm' : 'Add a note…';
  }

  function bind() {
    U.$$('.tasks-card .tab').forEach(b => b.onclick = () => setTab(b.dataset.tab));
    U.$('#remList').addEventListener('click', (e) => {
      const li = e.target.closest('li[data-id]');
      if (li && e.target.closest('.del')) remove(li.dataset.id);
    });
    U.$('#noteList').addEventListener('click', (e) => {
      const li = e.target.closest('li[data-id]');
      if (!li) return;
      if (e.target.closest('.del')) removeNote(li.dataset.id);
      else if (e.target.closest('.check')) toggleNote(li.dataset.id);
    });
    U.$('#quickAdd').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = U.$('#quickInput').value.trim();
      if (!v) return;
      if (activeTab === 'notes') { addNote(v); U.$('#quickInput').value = ''; return; }
      const p = parse(v);
      if (!p.hasTime) { U.toast('Add a time, e.g. "at 5pm", "tomorrow at 9" or "in 20 minutes"'); return; }
      add(p);
      U.$('#quickInput').value = '';
      U.toast(`Reminder set for ${U.fmtWhen(p.due)}`);
    });
    U.$('#alertDone').onclick = () => closeAlert(true);
    U.$('#alertSnooze').onclick = () => snooze(10);
  }

  App.reminders = {
    parse, add, remove, clearAll, upcoming, swapPerson,
    addNote, removeNote, clearNotes, toggleNote,
    snooze, closeAlert, setTab, render,
    get list() { return reminders; },
    get notes() { return notes; },
    get alerting() { return !!current; },
    async start() {
      reminders = (await window.native.storeGet('reminders', [])) || [];
      notes = (await window.native.storeGet('notes', [])) || [];
      // drop very old missed one-off reminders
      const weekAgo = Date.now() - 7 * 86400e3;
      reminders = reminders.filter(r => !(r.fired && r.due < weekAgo));
      bind();
      render();
      setInterval(check, 1000);
      setInterval(render, 60e3);
      setTimeout(check, 1500);
    }
  };
})();

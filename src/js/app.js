// App bootstrap, keyboard shortcuts, toolbar, idle → home screen.
window.App = window.App || {};

(async function () {
  const U = App.util;
  const S = App.settings;

  await S.load();
  App.paintIcons();
  document.body.classList.toggle('lite', !!S.get('reduceEffects'));

  App.home.start();
  App.clock.start();
  App.weather.start();
  App.news.start();
  App.photos.start();
  await App.reminders.start();
  App.alerts.start();
  App.radio.start();
  App.settingsUI.start();
  App.speech.start();

  // ---------- touch mode ----------
  // Bigger tap targets etc. On "auto" it switches on when the screen reports touch, or the first time a finger is used.
  function applyTouch(seenTouch) {
    const mode = S.get('touchMode');
    const on = mode === 'on' || (mode === 'auto' && (seenTouch || navigator.maxTouchPoints > 0 || document.body.classList.contains('touch')));
    document.body.classList.toggle('touch', on);
  }
  applyTouch(false);
  document.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !document.body.classList.contains('touch')) applyTouch(true); }, true);
  S.onChange((k) => { if (k === 'touchMode') { document.body.classList.remove('touch'); applyTouch(false); } });

  // Keep text boxes in Settings / the clock search clear of the on-screen keyboard.
  document.addEventListener('focusin', (e) => {
    if (!document.body.classList.contains('touch')) return;
    const el = e.target;
    if (!/^(INPUT|TEXTAREA)$/.test(el.tagName) || /checkbox|range/.test(el.type)) return;
    if (el.closest('.settings-body, .sheet-body')) setTimeout(() => el.scrollIntoView({ block: 'start', behavior: 'smooth' }), 150);
  });

  // ---------- assistant bar (hidden until used) ----------
  const ask = U.$('#askInput');
  function openTyping(prefill = '') {
    App.speech.setTyping(true);
    if (prefill) ask.value = prefill;
    // focus straight away (inside the tap) so Windows shows the touch keyboard
    ask.focus();
    try { ask.setSelectionRange(ask.value.length, ask.value.length); } catch (e) { /* ignore */ }
  }
  function closeTyping() { ask.value = ''; ask.blur(); App.speech.setTyping(false); }
  U.$('#orb').onclick = () => App.speech.toggle();
  U.$('#btnTalk').onclick = () => App.speech.toggle();
  U.$('#btnType').onclick = () => openTyping();
  U.$('#barClose').onclick = closeTyping;
  ask.addEventListener('focus', () => App.speech.updateBar());
  ask.addEventListener('blur', () => setTimeout(() => App.speech.updateBar(), 100));
  // On touch screens the reminder box sits where the on-screen keyboard appears – use the top bar instead.
  U.$('#quickInput').addEventListener('focus', (e) => {
    if (!document.body.classList.contains('touch')) return;
    e.target.blur();
    const notes = !U.$('#tabNotes').classList.contains('hidden');
    openTyping(notes ? 'note down ' : 'remind me to ');
  });
  U.$('#askForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = ask.value.trim();
    if (!v) return;
    ask.value = '';
    ask.blur();
    App.speech.setTyping(false);
    App.speech.cancelListening();
    App.speech.setTranscript(`“${v}”`, 'heard');
    await App.brain.handle(v, { source: 'typed' });
  });

  // ---------- toolbar ----------
  U.$$('[data-act="chooseFolder"]').forEach(b => b.onclick = () => App.photos.chooseFolder());
  U.$('#btnFullscreen').onclick = async () => syncFullscreenIcon(await window.native.toggleFullscreen());
  async function syncFullscreenIcon(fs) {
    if (fs === undefined) fs = await window.native.isFullscreen();
    const b = U.$('#btnFullscreen');
    b.setAttribute('data-icon', fs ? 'shrink' : 'expand'); b.__icon = null; App.paintIcons(U.$('#toolbar'));
    U.$('#powerMenu [data-act="fullscreen"]').textContent = fs ? 'Exit full screen' : 'Full screen';
  }
  syncFullscreenIcon();

  const pm = U.$('#powerMenu');
  U.$('#btnPower').onclick = (e) => { e.stopPropagation(); pm.classList.toggle('hidden'); syncFullscreenIcon(); };
  document.addEventListener('click', (e) => { if (!e.target.closest('#powerMenu')) pm.classList.add('hidden'); });
  pm.addEventListener('click', async (e) => {
    const act = e.target.dataset.act;
    pm.classList.add('hidden');
    if (act === 'minimize') window.native.minimize();
    if (act === 'fullscreen') syncFullscreenIcon(await window.native.toggleFullscreen());
    if (act === 'reload') location.reload();
    if (act === 'quit') window.native.quit();
  });

  // reply bubble
  U.$('#replyClose').onclick = () => App.brain.hideReply();
  U.$('#replyBody').addEventListener('click', (e) => {
    const li = e.target.closest('[data-link]');
    if (li && li.dataset.link) window.native.openExternal(li.dataset.link);
  });

  // ---------- keyboard ----------
  document.addEventListener('keydown', async (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (e.ctrlKey && (e.key === 'q' || e.key === 'Q')) { window.native.quit(); return; }
    if (e.ctrlKey && e.key === ',') { e.preventDefault(); App.settingsUI.open(); return; }
    if (e.key === 'F11') { e.preventDefault(); syncFullscreenIcon(await window.native.toggleFullscreen()); return; }
    if (e.key === 'F5') { location.reload(); return; }
    if (e.key === 'Escape') {
      if (typing) { if (document.activeElement === ask) closeTyping(); else document.activeElement.blur(); return; }
      if (App.reminders.alerting) { App.reminders.closeAlert(true); return; }
      if (!U.$('#wxWarn').classList.contains('hidden')) { App.alerts.hideWarning(); return; }
      if (App.settingsUI.isOpen) { App.settingsUI.close(); return; }
      if (App.home.sheetOpen) { App.home.closeSheet(); return; }
      if (!U.$('#reply').classList.contains('hidden')) { App.brain.hideReply(); App.speech.stopSpeaking(); return; }
      if (App.speech.state === 'listening') { App.speech.cancelListening(); return; }
      App.home.go(0);
      return;
    }
    if (typing || App.settingsUI.isOpen) return;
    if (e.key === ' ' || e.key === 'm' || e.key === 'M') { e.preventDefault(); if (!e.repeat) App.speech.toggle(); return; }
    if (e.key === '/' || e.key === 't' || e.key === 'T') { e.preventDefault(); openTyping(); return; }
    if (e.key === 'PageDown' || e.key === 'ArrowDown' || e.key === 'd' || e.key === 'D') { App.home.go(App.home.page === 0 ? 1 : 0); return; }
    if (e.key === 'PageUp' || e.key === 'ArrowUp' || e.key === 'h' || e.key === 'H' || e.key === 'Home') { App.home.go(0); return; }
    if (e.key === 'ArrowRight') { App.photos.next(); return; }
    if (e.key === 'ArrowLeft') { App.photos.prev(); return; }
    if (e.key === 'p' || e.key === 'P') { App.photos.setPlaying(!App.photos.playing); return; }
  });

  // ---------- idle on the dashboard → back to the home screen ----------
  let lastActivity = Date.now();
  const poke = () => { lastActivity = Date.now(); };
  ['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel', 'pointerdown'].forEach(ev => document.addEventListener(ev, poke, { passive: true }));
  U.on('listening', poke);
  U.on('alert', poke);
  setInterval(() => {
    const mins = Number(S.get('idleReturnMinutes'));
    if (!mins || App.settingsUI.isOpen || App.reminders.alerting) return;
    if (['listening', 'thinking', 'speaking'].includes(App.speech.state) || !U.$('#reply').classList.contains('hidden')) { poke(); return; }
    if (Date.now() - lastActivity > mins * 60e3) {
      if (App.home.sheetOpen) App.home.closeSheet();
      if (App.home.page !== 0) App.home.go(0);
    }
  }, 5000);

  App.home.maybeSetup();
  if (S.get('setupDone') && !App.photos.count && !S.get('photoFolder')) {
    setTimeout(() => { if (!App.photos.count) U.toast('Tip: open Settings → Photos to choose your photo folder', 6000); }, 4000);
  }

  window.__ready = true;
})();

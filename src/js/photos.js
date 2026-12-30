// Photo slideshow: fills the home screen, mirrors into the dashboard card, and tints the dashboard background.
window.App = window.App || {};

(function () {
  const U = App.util;
  const S = App.settings;

  let photos = [];
  let order = [];
  let pos = -1;
  let playing = true;
  let timer = null;
  let ambientFlip = 0;

  function captionFor(p) {
    if (!p) return '';
    const camera = /^(img|dsc|dscn|pxl|photo|image|mvimg|p\d|wp_|screenshot)[\s_-]?\d/i.test(p.name) || /^\d{6,}/.test(p.name);
    return camera ? p.folder : `${p.name}${p.folder ? ' · ' + p.folder : ''}`;
  }

  async function load() {
    let folder = S.get('photoFolder');
    if (!folder) folder = await window.native.defaultPhotoFolder();
    photos = await window.native.scanPhotos(folder);
    order = photos.map((_, i) => i);
    if (S.get('photoShuffle')) order = U.shuffle(order);
    pos = -1;
    U.$('#phEmpty').classList.toggle('hidden', photos.length > 0);
    U.$('#homeEmpty').classList.toggle('hidden', photos.length > 0);
    U.$('#photoCard').classList.toggle('empty', !photos.length);
    U.$('#home').classList.toggle('empty', !photos.length);
    if (photos.length) show(1); else { U.$('#phStage').innerHTML = ''; U.$('#homeStage').innerHTML = ''; U.$('#phCaption').textContent = ''; setAmbient(null); }
    restartTimer();
    U.emit('photos', photos.length);
    return photos.length;
  }

  function slideHTML(p, fit) {
    const fx = !S.get('reduceEffects');
    const kb = fx && S.get('photoKenBurns');
    const ox = Math.round(20 + Math.random() * 60), oy = Math.round(20 + Math.random() * 60);
    const dur = Math.max(8, Math.min(120, Number(S.get('photoInterval')) + 4));
    const url = p.url.replace(/'/g, '%27');
    return `
      ${fx && fit === 'contain' ? `<div class="slide-bg" style="background-image:url('${url}')"></div>` : ''}
      <img class="slide-img ${kb ? 'kb' : ''}" draggable="false" style="object-fit:${fit};transform-origin:${ox}% ${oy}%;animation-duration:${dur}s" src="${url}" alt="">`;
  }

  async function putSlide(stage, p, fit) {
    const slide = document.createElement('div');
    slide.className = 'slide';
    slide.innerHTML = slideHTML(p, fit);
    const img = slide.querySelector('img');
    try { await img.decode(); } catch (e) { return false; }
    // portrait photos never get cropped on the home screen – show them whole over a blurred fill
    if (fit === 'cover' && img.naturalHeight > img.naturalWidth * 1.05 && stage.clientWidth > stage.clientHeight) {
      slide.innerHTML = slideHTML(p, 'contain');
      try { await slide.querySelector('img').decode(); } catch (e) { /* ignore */ }
    }
    stage.appendChild(slide);
    void slide.offsetWidth;
    slide.classList.add('show');
    const old = Array.from(stage.children).filter(c => c !== slide);
    setTimeout(() => old.forEach(o => o.remove()), 1800);
    return true;
  }

  function setAmbient(p) {
    const layers = U.$$('#ambient .amb-layer');
    if (!p || S.get('reduceEffects')) { layers.forEach(l => l.classList.remove('show')); return; }
    ambientFlip = 1 - ambientFlip;
    const next = layers[ambientFlip], prev = layers[1 - ambientFlip];
    next.style.backgroundImage = `url('${p.url.replace(/'/g, '%27')}')`;
    next.classList.add('show');
    prev.classList.remove('show');
  }

  let busy = false;
  async function show(step = 1, tries = 0) {
    if (!photos.length || busy) return;
    busy = true;
    pos = (pos + step + order.length) % order.length;
    const p = photos[order[pos]];
    const ok = await putSlide(U.$('#homeStage'), p, S.get('photoFit'));
    if (!ok) {
      busy = false;
      if (tries < 10) return show(step >= 0 ? 1 : -1, tries + 1);
      return;
    }
    putSlide(U.$('#phStage'), p, 'contain');
    U.$('#phCaption').textContent = captionFor(p);
    setAmbient(p);
    busy = false;
  }

  function restartTimer() {
    clearInterval(timer);
    if (playing && photos.length > 1) timer = setInterval(() => show(1), Math.max(3, Number(S.get('photoInterval'))) * 1000);
    const icon = playing ? 'pause' : 'play';
    ['#phPlay', '#hPlay'].forEach(sel => { const b = U.$(sel); b.setAttribute('data-icon', icon); b.__icon = null; });
    App.paintIcons();
  }

  function setPlaying(v) { playing = v; restartTimer(); }
  function next() { show(1); restartTimer(); }
  function prev() { show(-1); restartTimer(); }

  async function chooseFolder() {
    const f = await window.native.chooseFolder();
    if (f) { S.set('photoFolder', f); U.toast('Loading photos…'); }
    return f;
  }

  function bind() {
    U.$('#phPrev').onclick = prev;
    U.$('#phNext').onclick = next;
    U.$('#phPlay').onclick = () => setPlaying(!playing);
    U.$('#phFull').onclick = () => App.home.go(0);
    U.$('#hPrev').onclick = (e) => { e.stopPropagation(); prev(); };
    U.$('#hNext').onclick = (e) => { e.stopPropagation(); next(); };
    U.$('#hPlay').onclick = (e) => { e.stopPropagation(); setPlaying(!playing); };
    S.onChange((k) => {
      if (k === 'photoInterval') restartTimer();
      if (k === 'photoFolder' || k === 'photoShuffle') load();
      if (k === 'reduceEffects') document.body.classList.toggle('lite', !!S.get('reduceEffects'));
    });
  }

  App.photos = {
    load, next, prev, chooseFolder, setPlaying,
    // "photo mode" is now simply the home screen
    openMode() { App.home.go(0); },
    closeMode() { App.home.go(1); },
    get isOpen() { return App.home && App.home.page === 0; },
    get playing() { return playing; },
    get count() { return photos.length; },
    start() { bind(); load(); }
  };
})();

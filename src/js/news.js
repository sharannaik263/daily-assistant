// Top news from free RSS feeds (no API key).
window.App = window.App || {};

(function () {
  const U = App.util;
  const S = App.settings;

  const SOURCES = {
    google: { label: 'Google News (top stories)', url: () => { const r = S.get('newsRegion') || 'US'; return `https://news.google.com/rss?hl=en-${r}&gl=${r}&ceid=${r}:en`; } },
    bbc: { label: 'BBC News', url: () => 'https://feeds.bbci.co.uk/news/rss.xml' },
    bbcworld: { label: 'BBC World', url: () => 'https://feeds.bbci.co.uk/news/world/rss.xml' },
    bbctech: { label: 'BBC Technology', url: () => 'https://feeds.bbci.co.uk/news/technology/rss.xml' },
    npr: { label: 'NPR', url: () => 'https://feeds.npr.org/1001/rss.xml' },
    guardian: { label: 'The Guardian (world)', url: () => 'https://www.theguardian.com/world/rss' },
    aljazeera: { label: 'Al Jazeera', url: () => 'https://www.aljazeera.com/xml/rss/all.xml' }
  };
  const REGIONS = { US: 'United States', GB: 'United Kingdom', CA: 'Canada', AU: 'Australia', IN: 'India', IE: 'Ireland', NZ: 'New Zealand', ZA: 'South Africa', SG: 'Singapore', PH: 'Philippines', NG: 'Nigeria', KE: 'Kenya' };

  let items = [];
  let featureIdx = 0;
  let readPos = 0;
  let featureTimer = null;

  function text(node, sel) {
    const n = node.querySelector(sel);
    return n ? n.textContent.trim() : '';
  }
  function stripHtml(s) {
    const d = document.createElement('div');
    d.innerHTML = s || '';
    return (d.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function parseFeed(xml, fallbackSource) {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    const channelTitle = text(doc, 'channel > title') || text(doc, 'feed > title') || fallbackSource;
    const nodes = Array.from(doc.querySelectorAll('item, entry'));
    return nodes.map(n => {
      let title = text(n, 'title');
      let source = channelTitle.replace(/ - (Top stories|News)$/i, '').replace(/^BBC News.*$/i, 'BBC News');
      const srcEl = n.querySelector('source');
      if (srcEl && srcEl.textContent.trim()) {
        source = srcEl.textContent.trim();
        const suffix = ' - ' + source;
        if (title.endsWith(suffix)) title = title.slice(0, -suffix.length);
      }
      let link = text(n, 'link');
      const linkEl = n.querySelector('link[href]');
      if (!link && linkEl) link = linkEl.getAttribute('href');
      const dateStr = text(n, 'pubDate') || text(n, 'published') || text(n, 'updated');
      let image = '';
      const media = n.getElementsByTagName('media:thumbnail')[0] || n.getElementsByTagName('media:content')[0] || n.querySelector('enclosure[type^="image"]');
      if (media) image = media.getAttribute('url') || '';
      return {
        title: stripHtml(title),
        summary: stripHtml(text(n, 'description') || text(n, 'summary')).slice(0, 280),
        link, source, image,
        date: dateStr ? new Date(dateStr).getTime() || Date.now() : Date.now()
      };
    }).filter(i => i.title);
  }

  async function fetchFeed(url, label) {
    try {
      const xml = await U.getText(url, { timeout: 15000 });
      return parseFeed(xml, label);
    } catch (e) {
      console.warn('feed failed', url, e.message);
      return [];
    }
  }

  function feedList() {
    const list = (S.get('newsSources') || []).filter(k => SOURCES[k]).map(k => ({ url: SOURCES[k].url(), label: SOURCES[k].label }));
    (S.get('customFeeds') || '').split(/\s*[\n,]\s*/).filter(u => /^https?:\/\//.test(u)).forEach(u => list.push({ url: u, label: new URL(u).hostname.replace(/^www\./, '') }));
    if (!list.length) list.push({ url: SOURCES.google.url(), label: 'Google News' });
    return list;
  }

  // Interleave feeds so no single source dominates, drop duplicates and stale stories.
  function merge(lists) {
    const seen = new Set();
    const out = [];
    const cutoff = Date.now() - 3 * 86400e3;
    const max = Math.max(0, ...lists.map(l => l.length));
    for (let i = 0; i < max; i++) {
      for (const l of lists) {
        const it = l[i];
        if (!it || it.date < cutoff) continue;
        const key = it.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(it);
      }
    }
    return out;
  }

  async function refresh() {
    const feeds = feedList();
    const lists = await Promise.all(feeds.map(f => fetchFeed(f.url, f.label)));
    const merged = merge(lists);
    if (merged.length) {
      const oldKeys = new Set(items.map(i => i.title));
      // newest stories first among the interleaved list, so fresh news shows up on the home screen
      items = merged.slice(0, 40);
      items.forEach(i => { i.fresh = oldKeys.size > 0 && !oldKeys.has(i.title); });
      readPos = 0;
    }
    render();
    U.emit('news', items);
    return items;
  }

  async function search(topic) {
    const r = S.get('newsRegion') || 'US';
    const list = await fetchFeed(`https://news.google.com/rss/search?q=${encodeURIComponent(topic)}&hl=en-${r}&gl=${r}&ceid=${r}:en`, 'Google News');
    return list.sort((a, b) => b.date - a.date).slice(0, 8);
  }

  function render() {
    const feat = U.$('#newsFeature');
    const list = U.$('#newsList');
    if (!items.length) {
      feat.innerHTML = '';
      list.innerHTML = `<li class="empty">Couldn't load the news. Check your internet connection.</li>`;
      return;
    }
    const withImg = items.slice(0, 12).filter(i => i.image);
    const f = withImg.length ? withImg[featureIdx % withImg.length] : items[0];
    feat.innerHTML = `
      <a class="nf ${f.image ? '' : 'noimg'}" data-link="${U.esc(f.link)}">
        ${f.image ? `<div class="nf-img" style="background-image:url('${U.esc(f.image)}')"></div>` : ''}
        <div class="nf-text">
          <div class="nf-src">${U.esc(f.source)} · ${U.relTime(f.date)}</div>
          <div class="nf-title">${U.esc(f.title)}</div>
        </div>
      </a>`;
    const rest = items.filter(i => i !== f).slice(0, 8);
    list.innerHTML = rest.map(i => `
      <li data-link="${U.esc(i.link)}">
        <div class="nl-title">${U.esc(i.title)}</div>
        <div class="nl-src">${U.esc(i.source)} · ${U.relTime(i.date)}</div>
      </li>`).join('');
    U.fitChildren(list);
    const img = feat.querySelector('.nf-img');
    if (img) {
      // re-fit once the picture has loaded (it doesn't change height, but fonts may)
      requestAnimationFrame(() => U.fitChildren(list));
    }
  }
  window.addEventListener('resize', U.debounce(() => U.fitChildren(U.$('#newsList')), 200));

  function bindClicks() {
    const open = (e) => {
      const el = e.target.closest('[data-link]');
      if (el && el.dataset.link) window.native.openExternal(el.dataset.link);
    };
    U.$('#newsFeature').addEventListener('click', open);
    U.$('#newsList').addEventListener('click', open);
    U.$('#newsRefresh').addEventListener('click', async () => {
      U.$('#newsRefresh').classList.add('spin');
      await refresh();
      U.$('#newsRefresh').classList.remove('spin');
    });
  }

  // For the voice assistant
  function headlines(n = 5, more = false) {
    if (!items.length) return null;
    if (!more) readPos = 0;
    const slice = items.slice(readPos, readPos + n);
    readPos += slice.length;
    return slice;
  }

  function renderDetail(el) {
    if (!items.length) { el.innerHTML = `<p class="s-note">No news loaded yet. Check your internet connection.</p>`; return; }
    el.innerHTML = `<ul class="nd-list">${items.slice(0, 30).map(i => `
      <li data-link="${U.esc(i.link)}">
        ${i.image ? `<i style="background-image:url('${U.esc(i.image)}')"></i>` : `<i class="noimg">${App.icon('news')}</i>`}
        <div>
          <div class="nd-src">${U.esc(i.source)} · ${U.relTime(i.date)}${i.fresh ? ' · <b>New</b>' : ''}</div>
          <div class="nd-title">${U.esc(i.title)}</div>
          ${i.summary && i.summary !== i.title ? `<div class="nd-sum">${U.esc(i.summary)}</div>` : ''}
        </div>
      </li>`).join('')}</ul>`;
    el.onclick = (e) => { const li = e.target.closest('[data-link]'); if (li && li.dataset.link) window.native.openExternal(li.dataset.link); };
  }

  App.news = {
    SOURCES, REGIONS, refresh, search, headlines, render, renderDetail,
    get items() { return items; },
    start() {
      bindClicks();
      refresh();
      setInterval(refresh, 10 * 60e3);
      featureTimer = setInterval(() => { featureIdx++; render(); }, 15000);
    }
  };
})();

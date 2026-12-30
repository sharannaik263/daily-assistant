// Inline SVG icons (no network needed).
window.App = window.App || {};

(function () {
  const ui = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;

  const UI = {
    mic: ui('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>'),
    micOff: ui('<path d="M3 3l18 18"/><path d="M9 9v2a3 3 0 0 0 5.1 2.1M15 9.3V6a3 3 0 0 0-5.7-1.3"/><path d="M5 11a7 7 0 0 0 11.5 5.3M19 11a7 7 0 0 1-.6 2.8"/><path d="M12 18v3"/>'),
    settings: ui('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    expand: ui('<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
    shrink: ui('<path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"/>'),
    power: ui('<path d="M18.4 6.6a9 9 0 1 1-12.8 0"/><path d="M12 2v10"/>'),
    close: ui('<path d="M18 6L6 18M6 6l12 12"/>'),
    photo: ui('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>'),
    prev: ui('<path d="M15 18l-6-6 6-6"/>'),
    next: ui('<path d="M9 18l6-6-6-6"/>'),
    play: ui('<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>'),
    pause: ui('<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/>'),
    refresh: ui('<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>'),
    news: ui('<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8M15 18h-5M10 6h8v4h-8z"/>'),
    bell: ui('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>'),
    note: ui('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>'),
    plus: ui('<path d="M12 5v14M5 12h14"/>'),
    trash: ui('<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>'),
    check: ui('<path d="M20 6L9 17l-5-5"/>'),
    clock: ui('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    timer: ui('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>'),
    alarm: ui('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M5 3L2 6M22 6l-3-3"/>'),
    repeat: ui('<path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>'),
    pin: ui('<path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 1 1 18 0z"/><circle cx="12" cy="10" r="3"/>'),
    drop: ui('<path d="M12 2.7l5.7 5.6a8 8 0 1 1-11.3 0z"/>'),
    wind: ui('<path d="M9.6 4.6A2 2 0 1 1 11 8H2M12.6 19.4A2 2 0 1 0 14 16H2M17.7 7.7A2.5 2.5 0 1 1 19.5 12H2"/>'),
    sunrise: ui('<path d="M17 18a5 5 0 0 0-10 0M12 2v7M4.2 10.2l1.4 1.4M1 18h2M21 18h2M18.4 11.6l1.4-1.4M23 22H1M8 6l4-4 4 4"/>'),
    sunset: ui('<path d="M17 18a5 5 0 0 0-10 0M12 9V2M4.2 10.2l1.4 1.4M1 18h2M21 18h2M18.4 11.6l1.4-1.4M23 22H1M16 5l-4 4-4-4"/>'),
    thermo: ui('<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z"/>'),
    umbrella: ui('<path d="M23 12a11 11 0 0 0-22 0zM18 12v6.5a2.5 2.5 0 0 1-5 0"/><path d="M12 1v1"/>'),
    sun: ui('<circle cx="12" cy="12" r="4.5"/><path d="M12 1.5v2M12 20.5v2M4.6 4.6L6 6M18 18l1.4 1.4M1.5 12h2M20.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>'),
    shirt: ui('<path d="M20.4 3.5L16 2a4 4 0 0 1-8 0L3.6 3.5a2 2 0 0 0-1.3 2.2l.6 3.5A1 1 0 0 0 4 10h2v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V10h2a1 1 0 0 0 1-.8l.6-3.5a2 2 0 0 0-1.3-2.2z"/>'),
    coat: ui('<path d="M8 2l4 3 4-3 5 4-2 5h-2v11H7V11H5L3 6z"/><path d="M12 5v17"/>'),
    snowflake: ui('<path d="M12 2v20M4.9 4.9l14.2 14.2M2 12h20M4.9 19.1L19.1 4.9M9 3l3 3 3-3M9 21l3-3 3 3M3 9l3 3-3 3M21 9l-3 3 3 3"/>'),
    zap: ui('<path d="M13 2L3 14h9l-1 8 10-12h-9z"/>'),
    eye: ui('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>'),
    leaf: ui('<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10z"/><path d="M2 21c0-3 1.9-5.4 5.1-6"/>'),
    mask: ui('<path d="M3 8c3-1 6-1.5 9-1.5S18 7 21 8v5c-2 4-5.5 6-9 6s-7-2-9-6z"/><path d="M8 12h8"/>'),
    smile: ui('<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>'),
    car: ui('<path d="M5 17h14M5 17a2 2 0 1 1-4 0v-5l2.5-6h17L23 12v5a2 2 0 1 1-4 0"/><path d="M3 12h18"/>'),
    water: ui('<path d="M7 16.3c2.2 0 4-1.8 4-4 0-1.2-.6-2.3-1.8-3.3S7.1 6.6 7 5.3c-.2 1.3-1 2.6-2.2 3.6S3 11.1 3 12.3c0 2.2 1.8 4 4 4z"/><path d="M12.6 6.6A11 11 0 0 0 14 3c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a7 7 0 0 1-11.9 4.9"/>'),
    send: ui('<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>'),
    globe: ui('<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>'),
    radio: ui('<rect x="2" y="8" width="20" height="13" rx="2"/><path d="M6 8l11-5"/><circle cx="16" cy="14.5" r="3"/><path d="M6 12h4M6 16h4"/>'),
    star: ui('<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>'),
    volume: ui('<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>'),
    search: ui('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
    keyboard: ui('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M18 13h.01M10 13h4M7 16h10"/>'),
    list: ui('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>')
  };

  // ---- Weather illustrations (coloured, lightly animated via CSS classes) ----
  const sunCore = (cx = 32, cy = 32, r = 11) => `
    <g class="wx-sun">
      <g class="wx-rays" stroke="#FFC857" stroke-width="3" stroke-linecap="round">
        ${[0, 45, 90, 135, 180, 225, 270, 315].map(a => {
          const rad = a * Math.PI / 180;
          const x1 = cx + Math.cos(rad) * (r + 5), y1 = cy + Math.sin(rad) * (r + 5);
          const x2 = cx + Math.cos(rad) * (r + 10), y2 = cy + Math.sin(rad) * (r + 10);
          return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
        }).join('')}
      </g>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#gSun)"/>
    </g>`;
  const moonCore = (cx = 32, cy = 30, r = 13) => {
    const id = `mMoon${cx}_${cy}_${r}`;
    return `<mask id="${id}"><rect width="64" height="64" fill="#fff"/><circle cx="${cx + r * 0.55}" cy="${cy - r * 0.45}" r="${r * 0.9}" fill="#000"/></mask>
    <g class="wx-moon"><circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#gMoon)" mask="url(#${id})"/></g>`;
  };
  const cloud = (dx = 0, dy = 0, s = 1, fill = 'url(#gCloud)', cls = 'wx-cloud') => `
    <g class="${cls}" transform="translate(${dx} ${dy}) scale(${s})">
      <path d="M46 46H20a10 10 0 0 1-1.5-19.9A14 14 0 0 1 45.2 24 11 11 0 0 1 46 46z" fill="${fill}"/>
    </g>`;
  const defs = `<defs>
    <radialGradient id="gSun" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#FFE29A"/><stop offset="1" stop-color="#FFA62B"/></radialGradient>
    <linearGradient id="gMoon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F4F1FF"/><stop offset="1" stop-color="#B9B4E0"/></linearGradient>
    <linearGradient id="gCloud" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#C9D6E8"/></linearGradient>
    <linearGradient id="gDark" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A9B6C8"/><stop offset="1" stop-color="#6E7C91"/></linearGradient>
  </defs>`;
  const wrap = (inner) => `<svg viewBox="0 0 64 64" class="wx">${defs}${inner}</svg>`;
  const drops = (n = 3, color = '#6EC1FF', cls = 'wx-drop') => {
    let s = '';
    const xs = n === 2 ? [26, 38] : n === 4 ? [21, 29, 37, 45] : [24, 33, 42];
    xs.forEach((x, i) => { s += `<line class="${cls}" style="animation-delay:${i * 0.25}s" x1="${x}" y1="50" x2="${x - 3}" y2="58" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`; });
    return s;
  };
  const flakes = () => [22, 32, 42].map((x, i) => `<circle class="wx-flake" style="animation-delay:${i * 0.4}s" cx="${x}" cy="54" r="2.6" fill="#E8F4FF"/>`).join('');
  const bolt = `<path class="wx-bolt" d="M33 44l-6 10h6l-3 9 10-13h-6l4-6z" fill="#FFD43B"/>`;
  const fogLines = `<g stroke="#C9D6E8" stroke-width="3" stroke-linecap="round" class="wx-fog"><line x1="12" y1="48" x2="52" y2="48"/><line x1="18" y1="55" x2="46" y2="55"/></g>`;

  const WX = {
    clearDay: () => wrap(sunCore()),
    clearNight: () => wrap(moonCore()),
    partlyDay: () => wrap(sunCore(24, 24, 9) + cloud(4, 6, 0.95)),
    partlyNight: () => wrap(moonCore(26, 22, 10) + cloud(4, 6, 0.95)),
    cloudy: () => wrap(cloud(-6, -2, 0.85, 'url(#gDark)', 'wx-cloud back') + cloud(4, 4, 1)),
    fog: () => wrap(cloud(2, -4, 0.95) + fogLines),
    drizzle: () => wrap(cloud(2, -6, 1) + drops(2, '#8FD0FF')),
    rain: () => wrap(cloud(2, -6, 1, 'url(#gDark)') + drops(3)),
    heavyRain: () => wrap(cloud(2, -6, 1, 'url(#gDark)') + drops(4, '#4FA8F0')),
    showersDay: () => wrap(sunCore(22, 20, 8) + cloud(4, -2, 0.95) + drops(2)),
    snow: () => wrap(cloud(2, -6, 1) + flakes()),
    sleet: () => wrap(cloud(2, -6, 1) + drops(2, '#8FD0FF') + `<circle class="wx-flake" cx="32" cy="54" r="2.6" fill="#E8F4FF"/>`),
    thunder: () => wrap(cloud(2, -8, 1, 'url(#gDark)') + bolt)
  };

  // WMO weather codes (Open-Meteo) -> label + illustration
  function weatherInfo(code, isDay = 1) {
    const d = !!isDay;
    const m = {
      0: ['Clear', d ? 'clearDay' : 'clearNight'],
      1: ['Mostly clear', d ? 'clearDay' : 'clearNight'],
      2: ['Partly cloudy', d ? 'partlyDay' : 'partlyNight'],
      3: ['Overcast', 'cloudy'],
      45: ['Fog', 'fog'], 48: ['Freezing fog', 'fog'],
      51: ['Light drizzle', 'drizzle'], 53: ['Drizzle', 'drizzle'], 55: ['Heavy drizzle', 'drizzle'],
      56: ['Freezing drizzle', 'sleet'], 57: ['Freezing drizzle', 'sleet'],
      61: ['Light rain', 'rain'], 63: ['Rain', 'rain'], 65: ['Heavy rain', 'heavyRain'],
      66: ['Freezing rain', 'sleet'], 67: ['Freezing rain', 'sleet'],
      71: ['Light snow', 'snow'], 73: ['Snow', 'snow'], 75: ['Heavy snow', 'snow'], 77: ['Snow grains', 'snow'],
      80: ['Light showers', d ? 'showersDay' : 'rain'], 81: ['Showers', 'rain'], 82: ['Violent showers', 'heavyRain'],
      85: ['Snow showers', 'snow'], 86: ['Heavy snow showers', 'snow'],
      95: ['Thunderstorm', 'thunder'], 96: ['Thunderstorm with hail', 'thunder'], 99: ['Severe thunderstorm', 'thunder']
    };
    const [label, key] = m[code] || ['Unknown', 'cloudy'];
    return { label, svg: WX[key](), key };
  }

  App.icons = { UI, WX, weatherInfo };
  App.icon = (name) => UI[name] || '';
  // Fill any element that has data-icon="name"
  App.paintIcons = (root = document) => {
    root.querySelectorAll('[data-icon]').forEach(el => {
      const n = el.getAttribute('data-icon');
      if (el.__icon === n) return;
      const svg = UI[n];
      if (!svg) return;
      // keep any text that follows the icon (e.g. tab labels)
      const existing = el.querySelector(':scope > svg');
      if (existing) existing.remove();
      el.insertAdjacentHTML('afterbegin', svg);
      el.__icon = n;
    });
  };
})();

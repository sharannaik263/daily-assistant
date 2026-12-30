// Weather via Open-Meteo (free, no API key) + practical suggestions.
window.App = window.App || {};

(function () {
  const U = App.util;
  const S = App.settings;
  const I = App.icons;

  let wx = null;
  let lastError = null;

  // ---------- units ----------
  const cToF = c => c * 9 / 5 + 32;
  const T = (c) => Math.round(S.tempUnit() === 'F' ? cToF(c) : c);
  const deg = (c) => `${T(c)}°`;
  const wind = (kmh) => S.windUnit() === 'mph' ? `${Math.round(kmh * 0.621371)} mph` : `${Math.round(kmh)} km/h`;

  // ---------- location ----------
  async function resolveLocation(force = false) {
    const loc = S.get('location');
    if (loc.mode === 'manual' && loc.lat != null) return loc;
    const fresh = loc.lat != null && loc.fetchedAt && Date.now() - loc.fetchedAt < 6 * 3600e3;
    if (fresh && !force) return loc;
    let found = null;
    try {
      const j = await U.getJSON('https://ipwho.is/');
      if (j && j.success !== false && j.latitude != null) found = { name: j.city || j.region, region: j.region, country: j.country, countryCode: j.country_code, lat: j.latitude, lon: j.longitude };
    } catch (e) { console.warn('ipwho failed', e.message); }
    if (!found) {
      try {
        const j = await U.getJSON('https://get.geojs.io/v1/ip/geo.json');
        if (j && j.latitude) found = { name: j.city || j.region, region: j.region, country: j.country, countryCode: j.country_code, lat: +j.latitude, lon: +j.longitude };
      } catch (e) { console.warn('geojs failed', e.message); }
    }
    if (found) {
      const next = Object.assign({}, found, { mode: 'auto', fetchedAt: Date.now() });
      S.set('location', next);
      return next;
    }
    return loc.lat != null ? loc : null;
  }

  async function searchPlaces(q) {
    const j = await U.getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`);
    return (j.results || []).map(r => ({ name: r.name, region: r.admin1 || '', country: r.country || '', countryCode: r.country_code || '', lat: r.latitude, lon: r.longitude }));
  }

  // ---------- fetch ----------
  async function refresh() {
    try {
      const loc = await resolveLocation();
      if (!loc) throw new Error('Could not determine your location. Set it in Settings.');
      const q = [
        `latitude=${loc.lat}`, `longitude=${loc.lon}`, 'timezone=auto', 'forecast_days=7',
        'current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,uv_index',
        'hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,is_day,uv_index,wind_gusts_10m',
        'daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_min,precipitation_probability_max,precipitation_sum,snowfall_sum,sunrise,sunset,uv_index_max,wind_speed_10m_max,wind_gusts_10m_max'
      ].join('&');
      const j = await U.getJSON(`https://api.open-meteo.com/v1/forecast?${q}`);
      let aqi = null;
      try {
        const a = await U.getJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${loc.lat}&longitude=${loc.lon}&current=us_aqi,pm2_5`, { timeout: 8000 });
        aqi = a.current ? a.current.us_aqi : null;
      } catch (e) { /* optional */ }

      const c = j.current;
      const hourly = j.hourly.time.map((t, i) => ({
        t: new Date(t).getTime(), temp: j.hourly.temperature_2m[i], feels: j.hourly.apparent_temperature[i],
        pop: j.hourly.precipitation_probability[i] || 0, precip: j.hourly.precipitation[i] || 0,
        code: j.hourly.weather_code[i], isDay: j.hourly.is_day[i], uv: j.hourly.uv_index[i] || 0, gust: j.hourly.wind_gusts_10m[i] || 0
      }));
      const daily = j.daily.time.map((t, i) => ({
        date: new Date(t + 'T12:00').getTime(), code: j.daily.weather_code[i],
        max: j.daily.temperature_2m_max[i], min: j.daily.temperature_2m_min[i], feelsMin: j.daily.apparent_temperature_min[i],
        pop: j.daily.precipitation_probability_max[i] || 0, precip: j.daily.precipitation_sum[i] || 0, snow: j.daily.snowfall_sum[i] || 0,
        sunrise: new Date(j.daily.sunrise[i]).getTime(), sunset: new Date(j.daily.sunset[i]).getTime(),
        uv: j.daily.uv_index_max[i] || 0, wind: j.daily.wind_speed_10m_max[i] || 0, gust: j.daily.wind_gusts_10m_max[i] || 0
      }));
      wx = {
        place: loc.name || 'Your location',
        current: { temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m, isDay: c.is_day, code: c.weather_code, wind: c.wind_speed_10m, gust: c.wind_gusts_10m, uv: c.uv_index || 0, precip: c.precipitation },
        hourly, daily, aqi, fetchedAt: Date.now()
      };
      lastError = null;
    } catch (e) {
      console.error('weather', e);
      lastError = e.message;
    }
    render();
    U.emit('weather', wx);
    return wx;
  }

  // ---------- suggestions ----------
  function suggestions(w = wx) {
    if (!w) return [];
    const out = [];
    const now = Date.now();
    const next = w.hourly.filter(h => h.t >= now - 3600e3 && h.t <= now + 14 * 3600e3);
    const today = w.daily[0];
    const tomorrow = w.daily[1];
    const isEvening = new Date().getHours() >= 19;
    const add = (icon, text, level = 'info', score = 1) => out.push({ icon, text, level, score });

    // Rain / snow / storms
    const wet = next.filter(h => h.pop >= 50 && h.code >= 51);
    const storm = next.find(h => h.code >= 95);
    const snowy = next.find(h => [71, 73, 75, 77, 85, 86].includes(h.code));
    if (storm) add('zap', `Thunderstorms possible around ${U.fmtHour(storm.t)}. Head indoors if you hear thunder.`, 'warn', 10);
    if (snowy) add('snowflake', `Snow expected around ${U.fmtHour(snowy.t)}. Allow extra travel time and wear boots.`, 'warn', 9);
    if (wet.length) {
      const first = wet[0];
      const raining = first.t <= now;
      const maxPop = Math.max(...wet.map(h => h.pop));
      add('umbrella', raining ? `It's wet out (${maxPop}% chance of rain). Take an umbrella.` : `Take an umbrella. ${maxPop}% chance of rain from about ${U.fmtHour(first.t)}.`, 'warn', 8);
    } else {
      const maybe = next.filter(h => h.pop >= 30 && h.code >= 51);
      if (maybe.length) add('umbrella', `Small chance of showers around ${U.fmtHour(maybe[0].t)}. A compact umbrella wouldn't hurt.`, 'info', 4);
    }

    // Temperature / clothing (based on what it will feel like during the next hours)
    const feels = next.length ? next.map(h => h.feels) : [w.current.feels];
    const minF = Math.min(...feels), maxF = Math.max(...feels);
    if (minF <= -10) add('coat', `Dangerously cold (feels like ${deg(minF)}). Cover up fully: hat, gloves, scarf.`, 'warn', 9);
    else if (minF <= 0) add('coat', `Freezing out. Feels like ${deg(minF)}. Wear a warm coat and gloves.`, 'warn', 7);
    else if (minF <= 9) add('coat', `Chilly. Feels like ${deg(minF)} at the coldest, so take a jacket.`, 'info', 6);
    else if (minF <= 15 && maxF > 18) add('shirt', `Cool start, warmer later. Dress in layers.`, 'info', 5);
    else if (minF <= 15) add('shirt', `A bit cool. A light sweater or hoodie is a good idea.`, 'info', 4);
    if (maxF >= 38) add('thermo', `Extreme heat (up to ${deg(maxF)}). Stay indoors in the afternoon and drink plenty of water.`, 'warn', 10);
    else if (maxF >= 31) add('water', `Hot today. Feels like up to ${deg(maxF)}. Stay hydrated and seek shade.`, 'warn', 7);
    if (today && today.max - today.min >= 13 && !isEvening) add('shirt', `Big temperature swing today (${deg(today.min)} to ${deg(today.max)}). Layers will help.`, 'info', 3);

    // UV
    const uvMax = Math.max(0, ...next.map(h => h.uv));
    if (uvMax >= 8) add('sun', `Very high UV (${Math.round(uvMax)}). Sunscreen, sunglasses and a hat are a must.`, 'warn', 7);
    else if (uvMax >= 6) add('sun', `High UV (${Math.round(uvMax)}) around midday. Wear sunscreen.`, 'info', 6);
    else if (uvMax >= 3 && !wet.length) add('sun', `Moderate UV. Sunglasses recommended if you're out at midday.`, 'info', 2);

    // Wind / fog / air
    const gust = Math.max(0, ...next.map(h => h.gust));
    if (gust >= 60) add('wind', `Strong gusts up to ${wind(gust)}. Secure loose items outside.`, 'warn', 8);
    else if (gust >= 40) add('wind', `Breezy, with gusts up to ${wind(gust)}.`, 'info', 3);
    if (next.slice(0, 4).some(h => h.code === 45 || h.code === 48)) add('car', `Foggy. Drive slowly and use low beams.`, 'warn', 6);
    if (w.aqi != null) {
      if (w.aqi > 150) add('mask', `Air quality is unhealthy (AQI ${w.aqi}). Limit time outdoors.`, 'warn', 8);
      else if (w.aqi > 100) add('mask', `Air quality is poor for sensitive groups (AQI ${w.aqi}).`, 'info', 5);
    }

    // Nice-day nudge
    if (!out.some(o => o.level === 'warn' || o.icon === 'coat') && minF >= 12 && maxF >= 16 && maxF <= 28 && !wet.length && !isEvening && [0, 1, 2].includes(w.current.code)) {
      add('leaf', `Lovely weather. A great day to get outside for a walk.`, 'good', 3);
    }

    // Tomorrow heads-up in the evening
    if (isEvening && tomorrow) {
      const diff = Math.round(T(tomorrow.max) - T(today.max));
      if (tomorrow.pop >= 50) add('umbrella', `Tomorrow: ${tomorrow.pop}% chance of rain. Keep an umbrella by the door.`, 'info', 6);
      else if (Math.abs(diff) >= 5) add('thermo', `Tomorrow will be ${Math.abs(diff)}° ${diff > 0 ? 'warmer' : 'cooler'} (high ${deg(tomorrow.max)}).`, 'info', 4);
    }

    if (!out.length) add('smile', `No weather worries today. Enjoy your day!`, 'good', 1);
    return out.sort((a, b) => b.score - a.score);
  }

  // ---------- render ----------
  function render() {
    const el = U.$('#weather');
    if (!wx) {
      el.innerHTML = `<div class="wx-error"><div>${App.icon('globe')}</div><p>${U.esc(lastError || 'Loading weather…')}</p><button class="btn" id="wxRetry">Retry</button></div>`;
      const b = U.$('#wxRetry'); if (b) b.onclick = refresh;
      U.emit('weather-render', null);
      return;
    }
    const c = wx.current;
    const info = I.weatherInfo(c.code, c.isDay);
    const today = wx.daily[0];
    const now = Date.now();
    const hours = wx.hourly.filter(h => h.t >= now - 1800e3).slice(0, 8);
    const days = wx.daily.slice(0, 6);
    const wkMin = Math.min(...days.map(d => d.min)), wkMax = Math.max(...days.map(d => d.max));
    const span = Math.max(1, wkMax - wkMin);
    const tips = suggestions().slice(0, 3);
    const sunNext = now < today.sunrise ? ['sunrise', today.sunrise] : now < today.sunset ? ['sunset', today.sunset] : ['sunrise', wx.daily[1] ? wx.daily[1].sunrise : today.sunrise];

    el.innerHTML = `
      <div class="wx-top">
        <div class="wx-place">${App.icon('pin')}<span>${U.esc(wx.place)}</span></div>
        <div class="wx-updated">${lastError ? 'Offline · ' : ''}Updated ${U.fmtTime(wx.fetchedAt)}</div>
      </div>
      ${App.alerts ? App.alerts.bannerHTML() : ''}
      <div class="wx-main">
        <div class="wx-icon">${info.svg}</div>
        <div class="wx-temp">${T(c.temp)}<span class="wx-unit">°${S.tempUnit()}</span></div>
        <div class="wx-desc">
          <div class="wx-cond">${info.label}</div>
          <div class="wx-sub">Feels like ${deg(c.feels)}</div>
          <div class="wx-sub">H ${deg(today.max)} · L ${deg(today.min)}</div>
        </div>
      </div>
      <div class="wx-stats">
        <div>${App.icon('drop')}<span>${Math.round(c.humidity)}%</span><small>Humidity</small></div>
        <div>${App.icon('wind')}<span>${wind(c.wind)}</span><small>Wind</small></div>
        <div>${App.icon('sun')}<span>${Math.round(c.uv)}</span><small>UV</small></div>
        <div>${App.icon(sunNext[0])}<span>${U.fmtTime(sunNext[1])}</span><small>${U.cap(sunNext[0])}</small></div>
      </div>
      <div class="wx-hourly">
        ${hours.map((h, i) => `
          <div class="wx-hour">
            <div class="wx-h-t">${i === 0 ? 'Now' : U.fmtHour(h.t)}</div>
            <div class="wx-h-i">${I.weatherInfo(h.code, h.isDay).svg}</div>
            <div class="wx-h-temp">${deg(h.temp)}</div>
            <div class="wx-h-pop ${h.pop >= 30 ? '' : 'faint'}">${App.icon('drop')}${h.pop}%</div>
          </div>`).join('')}
      </div>
      <div class="wx-tips">
        ${tips.map(t => `<div class="tip ${t.level}">${App.icon(t.icon)}<span>${U.esc(t.text)}</span></div>`).join('')}
      </div>
      <div class="wx-daily">
        ${days.map(d => {
          const l = ((d.min - wkMin) / span) * 100, r = ((d.max - wkMin) / span) * 100;
          return `<div class="wx-day">
            <span class="wx-d-name">${U.fmtDay(d.date) === 'Today' ? 'Today' : U.DAYS[new Date(d.date).getDay()].slice(0, 3)}</span>
            <span class="wx-d-icon">${I.weatherInfo(d.code, 1).svg}</span>
            <span class="wx-d-pop">${d.pop >= 20 ? d.pop + '%' : ''}</span>
            <span class="wx-d-min">${deg(d.min)}</span>
            <span class="wx-d-bar"><i style="left:${l}%;right:${100 - r}%"></i></span>
            <span class="wx-d-max">${deg(d.max)}</span>
          </div>`;
        }).join('')}
      </div>`;

    fit();
    U.emit('weather-render', wx);
  }

  // Full detail view (opened from the home screen)
  function renderDetail(el) {
    if (!wx) { el.innerHTML = `<div class="wx-error"><p>${U.esc(lastError || 'Loading weather…')}</p></div>`; return; }
    const c = wx.current;
    const info = I.weatherInfo(c.code, c.isDay);
    const today = wx.daily[0];
    const now = Date.now();
    const hours = wx.hourly.filter(h => h.t >= now - 1800e3).slice(0, 24);
    const days = wx.daily.slice(0, 7);
    const wkMin = Math.min(...days.map(d => d.min)), wkMax = Math.max(...days.map(d => d.max));
    const span = Math.max(1, wkMax - wkMin);
    el.innerHTML = `
      ${App.alerts ? App.alerts.detailHTML() : ''}
      <div class="wd">
        <div class="wd-left">
          <div class="wx-place">${App.icon('pin')}<span>${U.esc(wx.place)}</span></div>
          <div class="wd-now">
            <div class="wd-icon">${info.svg}</div>
            <div>
              <div class="wd-temp">${T(c.temp)}<span>°${S.tempUnit()}</span></div>
              <div class="wd-cond">${info.label}</div>
              <div class="wx-sub">Feels like ${deg(c.feels)} · H ${deg(today.max)} · L ${deg(today.min)}</div>
            </div>
          </div>
          <div class="wx-stats wd-stats">
            <div>${App.icon('drop')}<span>${Math.round(c.humidity)}%</span><small>Humidity</small></div>
            <div>${App.icon('wind')}<span>${wind(c.wind)}</span><small>Wind</small></div>
            <div>${App.icon('sun')}<span>${Math.round(c.uv)}</span><small>UV index</small></div>
            <div>${App.icon('mask')}<span>${wx.aqi != null ? wx.aqi : '–'}</span><small>Air quality</small></div>
            <div>${App.icon('sunrise')}<span>${U.fmtTime(today.sunrise)}</span><small>Sunrise</small></div>
            <div>${App.icon('sunset')}<span>${U.fmtTime(today.sunset)}</span><small>Sunset</small></div>
          </div>
          <h3 class="wd-h">Suggestions</h3>
          <div class="wx-tips">${suggestions().map(t => `<div class="tip ${t.level}">${App.icon(t.icon)}<span>${U.esc(t.text)}</span></div>`).join('')}</div>
        </div>
        <div class="wd-right">
          <h3 class="wd-h">Next 24 hours</h3>
          <div class="wd-hourly">
            ${hours.map((h, i) => `
              <div class="wx-hour">
                <div class="wx-h-t">${i === 0 ? 'Now' : U.fmtHour(h.t)}</div>
                <div class="wx-h-i">${I.weatherInfo(h.code, h.isDay).svg}</div>
                <div class="wx-h-temp">${deg(h.temp)}</div>
                <div class="wx-h-pop ${h.pop >= 30 ? '' : 'faint'}">${App.icon('drop')}${h.pop}%</div>
              </div>`).join('')}
          </div>
          <h3 class="wd-h">7-day forecast</h3>
          <div class="wx-daily wd-daily">
            ${days.map(d => {
              const l = ((d.min - wkMin) / span) * 100, r = ((d.max - wkMin) / span) * 100;
              return `<div class="wx-day">
                <span class="wx-d-name">${U.fmtDay(d.date) === 'Today' ? 'Today' : U.DAYS[new Date(d.date).getDay()].slice(0, 3)}</span>
                <span class="wx-d-icon">${I.weatherInfo(d.code, 1).svg}</span>
                <span class="wx-d-pop">${d.pop >= 20 ? d.pop + '%' : ''}</span>
                <span class="wx-d-min">${deg(d.min)}</span>
                <span class="wx-d-bar"><i style="left:${l}%;right:${100 - r}%"></i></span>
                <span class="wx-d-max">${deg(d.max)}</span>
              </div>`;
            }).join('')}
          </div>
          <div class="wx-updated">Updated ${U.fmtTime(wx.fetchedAt)} · Open-Meteo</div>
        </div>
      </div>`;
  }

  // Show as many forecast days as fit; drop the least important tip if the forecast gets too squeezed.
  function fit() {
    const el = U.$('#weather');
    const daily = el.querySelector('.wx-daily');
    if (!daily) return;
    U.$$('.tip', el).forEach(t => t.classList.remove('fit-hide'));
    let rows = U.fitChildren(daily);
    const tips = U.$$('.tip', el);
    for (let i = tips.length - 1; i >= 1 && rows < 4; i--) {
      tips[i].classList.add('fit-hide');
      rows = U.fitChildren(daily);
    }
  }
  window.addEventListener('resize', U.debounce(() => fit(), 200));

  // ---------- spoken summaries ----------
  function summaryNow() {
    if (!wx) return lastError ? `Sorry, I couldn't get the weather. ${lastError}` : `I'm still loading the weather.`;
    const c = wx.current, d = wx.daily[0];
    const info = I.weatherInfo(c.code, c.isDay);
    const tip = suggestions()[0];
    let s = `Right now in ${wx.place} it's ${T(c.temp)} degrees and ${info.label.toLowerCase()}`;
    if (Math.abs(T(c.feels) - T(c.temp)) >= 3) s += `, feeling like ${T(c.feels)}`;
    s += `. Today's high is ${T(d.max)} with a low of ${T(d.min)}`;
    s += d.pop >= 20 ? `, and a ${d.pop} percent chance of rain.` : '.';
    if (tip) s += ' ' + tip.text;
    const al = App.alerts && App.alerts.list;
    if (al && al.length) s += ` Also, there's a ${al[0].event} in effect.`;
    return s;
  }
  function summaryDay(offset = 1) {
    if (!wx) return summaryNow();
    const d = wx.daily[offset];
    if (!d) return `I only have a forecast for the next week.`;
    const info = I.weatherInfo(d.code, 1);
    const name = offset === 1 ? 'Tomorrow' : `On ${U.DAYS[new Date(d.date).getDay()]}`;
    let s = `${name} expect ${info.label.toLowerCase()}, with a high of ${T(d.max)} and a low of ${T(d.min)}`;
    s += d.pop >= 20 ? `. There's a ${d.pop} percent chance of rain.` : '.';
    if (d.pop >= 50) s += ' Bring an umbrella.';
    if (d.uv >= 6) s += ' UV will be high, so wear sunscreen.';
    if (d.feelsMin <= 5) s += ' It will be cold, so wear a warm jacket.';
    return s;
  }
  function summaryWeek() {
    if (!wx) return summaryNow();
    const parts = wx.daily.slice(1, 6).map(d => `${U.DAYS[new Date(d.date).getDay()]}, ${I.weatherInfo(d.code, 1).label.toLowerCase()}, ${T(d.max)}`);
    return `Here's the week ahead: ${parts.join('; ')}.`;
  }
  function rainAnswer() {
    if (!wx) return summaryNow();
    const now = Date.now();
    const next = wx.hourly.filter(h => h.t >= now - 1800e3 && h.t <= now + 24 * 3600e3);
    const wet = next.filter(h => h.pop >= 40 && h.code >= 51);
    if (!wet.length) {
      const maxPop = Math.max(0, ...next.map(h => h.pop));
      return `It doesn't look like rain in the next 24 hours. The highest chance is ${maxPop} percent.`;
    }
    const f = wet[0];
    const when = f.t <= now ? 'right now' : `around ${U.fmtHour(f.t).replace('am', ' a.m.').replace('pm', ' p.m.')}${U.sameDay(f.t, now) ? '' : ' tomorrow'}`;
    return `Yes. Rain is likely ${when}, with up to a ${Math.max(...wet.map(h => h.pop))} percent chance. Take an umbrella.`;
  }

  App.weather = {
    refresh, render, renderDetail, fit, suggestions, searchPlaces, resolveLocation, T, deg,
    summaryNow, summaryDay, summaryWeek, rainAnswer,
    get data() { return wx; },
    start() {
      refresh();
      setInterval(refresh, 15 * 60e3);
      S.onChange(k => { if (['tempUnit', 'windUnit', 'clock24'].includes(k)) render(); if (k === 'location') { /* refreshed by caller */ } });
    }
  };
})();

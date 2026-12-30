// Settings with defaults, persisted to %APPDATA%/daily-assistant/settings.json
window.App = window.App || {};

(function () {
  const DEFAULTS = {
    name: '',
    clock24: false,
    showSeconds: true,

    tempUnit: 'auto',          // auto | C | F
    windUnit: 'auto',          // auto | kmh | mph
    location: { mode: 'auto', name: '', lat: null, lon: null, country: '', countryCode: '' },

    setupDone: false,
    clocks: [{ id: 'india', tz: 'Asia/Kolkata', label: 'India', home: true }],
    homeNews: true,
    newsInterval: 20,          // seconds each headline stays on the home screen
    homeWeather: true,

    photoFolder: '',
    photoInterval: 15,         // seconds
    photoShuffle: true,
    photoKenBurns: true,
    photoFit: 'cover',         // contain | cover
    idleReturnMinutes: 2,      // return to the home screen after this much inactivity (0 = never)

    newsSources: ['google', 'bbc'],
    newsRegion: 'US',
    customFeeds: '',

    voiceEnabled: true,
    wakeWord: 'hey surface',   // any phrase; a leading "hey"/"ok" is optional when speaking
    wakeAliases: 'surfaces',
    micDeviceId: '',
    micSensitivity: 'high',    // low | normal | high | max
    micNoiseSuppression: true,
    ttsEnabled: true,
    ttsVoice: '',
    ttsRate: 1,
    speakReminders: true,
    desktopNotifications: true,

    aiProvider: 'auto',        // auto | ollama | cloud | free | wiki | off
    ollamaUrl: 'http://localhost:11434',
    ollamaModel: '',
    cloudPreset: 'gemini',     // gemini | groq | openrouter | custom
    cloudKey: '',
    cloudModel: '',
    cloudUrl: '',

    radioVolume: 0.6,
    radioLast: null,           // last station played
    radioFavorites: [],

    alertsEnabled: true,       // US National Weather Service warnings
    alertsSpeak: true,         // speak life-threatening warnings (tornado etc.) even on the home screen
    alertsAnnounced: [],       // ids already announced

    nightDim: true,
    dimStart: 22,
    dimEnd: 6,
    dimLevel: 0.5,
    keepAwake: true,
    launchAtStartup: false,
    startFullscreen: true,
    reduceEffects: false,
    touchMode: 'auto'          // auto | on | off – bigger buttons and touch-friendly layout
  };

  let data = {};
  const listeners = [];

  const S = {
    DEFAULTS,
    async load() {
      const saved = await window.native.storeGet('settings', {});
      data = Object.assign({}, JSON.parse(JSON.stringify(DEFAULTS)), saved || {});
      // the old default sound-alikes ("service"…) caused false wake-ups with the new wake listener
      if (data.wakeAliases === 'service, surfaces, surf face, serve us') data.wakeAliases = DEFAULTS.wakeAliases;
      return data;
    },
    get(key) { return key ? data[key] : data; },
    set(key, value) {
      const old = data[key];
      data[key] = value;
      save();
      listeners.forEach(fn => fn(key, value, old));
    },
    onChange(fn) { listeners.push(fn); },

    // Units resolved from location when set to "auto".
    tempUnit() {
      if (data.tempUnit !== 'auto') return data.tempUnit;
      return ['US', 'LR', 'MM', 'BS', 'BZ', 'KY', 'PW'].includes((data.location.countryCode || '').toUpperCase()) ? 'F' : 'C';
    },
    windUnit() {
      if (data.windUnit !== 'auto') return data.windUnit;
      return ['US', 'GB', 'LR', 'MM'].includes((data.location.countryCode || '').toUpperCase()) ? 'mph' : 'kmh';
    }
  };

  const save = App.util.debounce(() => window.native.storeSet('settings', data), 300);

  App.settings = S;
})();

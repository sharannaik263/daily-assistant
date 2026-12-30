# Daily Assistant

A full screen "smart display" for Windows 7 / 8 / 8.1 / 10 / 11: clock, weather with practical
suggestions, top news, a photo slideshow (with full screen photo mode), reminders, timers, alarms,
notes, and hands‑free voice control with a wake word ("Hey Surface").

Everything is free. No accounts are needed for the core features.

| Feature | How it works | Needs internet? | Cost |
|---|---|---|---|
| Voice recognition + wake word | [Vosk](https://alphacephei.com/vosk/) runs **inside the app** | No | Free |
| Spoken replies | Windows' built‑in voices | No | Free |
| Reminders, timers, alarms, notes, lists | Built‑in, saved on your PC | No | Free |
| Weather + suggestions | [Open‑Meteo](https://open-meteo.com) | Yes | Free, no key |
| News | Google News / BBC / NPR / Guardian / Al Jazeera RSS | Yes | Free, no key |
| Internet radio | [Radio Browser](https://www.radio-browser.info) directory | Yes | Free, no key |
| Severe weather alerts (US) | [National Weather Service](https://www.weather.gov) | Yes | Free, no key |
| Answering open questions | Ollama → free cloud key → Pollinations → Wikipedia | Depends | Free |

## Install

Download one of these from the **[latest release](https://github.com/sharannaik263/daily-assistant/releases/latest)**:

* **`Daily-Assistant-Setup-1.3.0.exe`**: a normal installer with Start menu and desktop shortcuts.
* **`DailyAssistant-Portable-1.3.0-x64.exe`**: a single file you can run from anywhere, even a USB stick.

Needs 64‑bit Windows. SmartScreen may warn because the app isn't code‑signed: click **More info → Run anyway**.
The first launch shows a one‑screen setup (name, wake phrase, photo folder, optional India clock).

## The two screens

* **Home screen** (what you see most of the time): your photos fill the screen, with just the time, the weather,
  your extra clocks (e.g. India) and one news headline that rotates (every 20 seconds by default, adjustable in Settings → Home screen) and updates as new stories arrive. Swipe the headline left or right to flip through the top 10 stories.
  A reminder chip appears only when something is due in the next 24 hours.
  Tap the **time** for clocks & time zones, the **weather** for the full forecast, or the **headline** for all the news.
* **Dashboard**: swipe left (drag with a finger or mouse, two‑finger swipe on a touchpad, or press **D**) for the
  detailed view. The reminders card only appears when you have reminders or notes. It returns to the home screen
  by itself after a couple of idle minutes (adjustable).

Move the mouse (or tap the screen) to reveal the toolbar: talk, type, settings, full screen, quit.
The assistant bar stays hidden until you use it.

### Touchscreens

Everything works by touch: swipe between the screens, tap the time, weather or headline, and tap the screen to
bring up the toolbar and photo controls. Buttons get bigger automatically the first time you touch the screen
(*Settings → Display → Touch‑friendly layout*). When you type on the on‑screen keyboard, the text box moves to the
top of the screen so the keyboard never covers it.

* Start swipes a little in from the edge. Swiping from the very edge opens Windows' own menus (charms on Windows 8).
* If the on‑screen keyboard doesn't appear when you tap a text box (e.g. a Type Cover is attached), tap the keyboard
  icon in the Windows taskbar, or turn on *Settings → Devices → Typing → Show the touch keyboard when not in tablet
  mode and there's no keyboard attached* (Windows 10).

## Radio and weather alerts (on the dashboard)

* **Radio**: say "play jazz", "play The Current", "play Minnesota Public Radio", "play my favourite station",
  "next station", "louder", "set volume to 30", "what's playing?", "save this station" or "stop the music".
  The dashboard has a small player (play/stop, next, favourite, volume) and a search button to browse stations.
  The music turns down while the assistant listens or talks. On the home screen it just plays in the background.
  Indian stations work too: "play Hindi songs", "play old Hindi songs", "play Radio Mirchi", "play Indian radio",
  "play Vividh Bharati", "play All India Radio News", "play Akashvani FM Gold".
* **Severe weather alerts**: official National Weather Service warnings, watches and advisories for your location
  show as a coloured banner in the dashboard weather card. Tap it for the full details and instructions, or ask
  "any weather alerts?". Only **life‑threatening** warnings (tornado warning, extreme wind, flash‑flood
  emergency…) interrupt the home screen, once, with a spoken warning. You can turn that off in
  *Settings → Location → Speak urgent warnings*. Alerts are US‑only and follow your location, so check
  that *Settings → Location* shows the right city. Don't rely on this app as your only source of emergency warnings.

## Using it

Say **"Hey Surface"**, wait for the chime, then speak. You can also say it in one breath:
"Hey Surface, what's the weather?" Or click the glowing orb, press **Space**, or type in the box.

Things to try:

* "What's the weather?" · "Will it rain tomorrow?" · "Do I need a jacket?" · "Weather this week"
* "Read me the news" · "More news" · "News about technology"
* "Remind me to call mom at 5 pm" · "Remind me tomorrow at 9 to pay the bill" · "Remind me in 20 minutes to check the oven"
* "Remind me to take my vitamins every day at 8 am" · "…every weekday at 7:45"
* "Set a timer for 10 minutes" · "How much time is left?" · "Wake me up at 6:30"
* "Note down the garage code is on the fridge" · "Add eggs and bread to my shopping list" · "What's on my shopping list?"
* "What are my reminders?" · "Cancel my timer" · "Read my notes"
* "What time is it in India?" · "Add a clock for London" · "Show my clocks"
* "Show the dashboard" · "Go home" · "Next photo" · "Show the weather" · "Show the news"
* "What's 15 percent of 80?" · "Tell me a joke" · "Who is Albert Einstein?" · "What can you do?"

When a reminder goes off, say **"stop"** or **"snooze"** (no wake word needed while it rings).

**If it doesn't hear you well:** *Settings → Voice → Microphone sensitivity* (High is the default; Maximum hears
from farther away). The *Mic level* bar shows what it hears and how much it's boosting your voice, and the
*Live test* box shows the words it recognised. If it struggles from across the room, try turning *Noise suppression*
off. Quiet speech is boosted automatically, and a dedicated wake‑word listener catches "Hey Surface" even when
spoken softly.

### Keyboard

| Key | Action |
|---|---|
| Space or M | Talk / stop talking |
| / or T | Type a command |
| D / H | Dashboard / home screen |
| P | Pause / resume slideshow |
| ← → | Previous / next photo |
| F11 | Toggle full screen |
| Ctrl + , | Settings |
| Esc | Close whatever is open |
| Ctrl + Q | Quit |

## Settings worth changing (gear icon in the toolbar)

* **Photos → Choose folder…**: by default it uses your Pictures folder.
* **Photos → Change photo every**: anywhere from 5 seconds to 30 minutes.
* **Home screen**: show/hide the headline and weather, manage extra clocks, and set when it returns home.
* **Location**: auto‑detected from your internet connection; search for your city if it's wrong.
* **Voice → Wake phrase**: anything you like ("hey computer", "ok jarvis", "hey friday"…). It warns you if a
  word isn't in the offline vocabulary, and the *Live test* box shows exactly what it hears, so you can
  add any mishearings to *Sound‑alike words*.
* **Display**: dims at night, keeps the screen awake, and can start with Windows.
* **Reduce effects**: turn on for older/slower hardware (removes blur and animations).

## Giving it a "brain" for open questions (optional, free)

Built‑in commands never need AI. For anything else (e.g. "how do I get red wine out of a carpet?"):

1. **Ollama (best, private, free).** Install from [ollama.com](https://ollama.com), then run
   `ollama pull llama3.2` (or `llama3.2:1b` on slower PCs). The app finds it automatically.
   *Ollama needs Windows 10 or newer.* On a Windows 8 Surface you can run Ollama on another PC
   on your network: on that PC set the environment variable `OLLAMA_HOST=0.0.0.0`, restart Ollama,
   then put `http://<that-pc-ip>:11434` in **Settings → Ollama address**.
2. **Free cloud AI key.** Google Gemini ([get key](https://aistudio.google.com/apikey)), Groq
   ([get key](https://console.groq.com/keys)) and OpenRouter ([get key](https://openrouter.ai/keys))
   all have free tiers with no card. Paste the key in **Settings → Free cloud AI**. Works on Windows 8.
3. **No setup.** Without either, it tries Pollinations (free, no key, but often rate‑limited)
   and then Wikipedia.

Use **Settings → Test AI** to check what's working.

## Windows 8 notes

* Built on Electron 22, the last version that supports Windows 7, 8 and 8.1. That version no longer gets
  security updates. Tested on Windows 10; not yet tested on a real Windows 7 or 8 device.
* Works on 64‑bit Windows 8 / 8.1 devices such as the Surface Pro, Pro 2 and Pro 3.
  **Surface RT and Surface 2 (Windows RT) cannot run desktop apps.**
* For 32‑bit Windows, build with `npm run dist:all` (adds an ia32 build).
* If the mic doesn't work on Windows 10/11: *Settings → Privacy → Microphone →
  Allow desktop apps to access your microphone*.

## Your data

Settings, reminders and notes (and any AI key you add) are stored as plain JSON in `%APPDATA%\Daily Assistant\`.
There are no accounts, analytics or tracking. Voice audio is processed on the PC and never uploaded.

What does go online:

* **Location**: your approximate location is looked up from your IP address (ipwho.is / geojs.io) unless you set a city.
  It is sent to Open‑Meteo for the weather and, in the US, to the National Weather Service for alerts.
* **News and radio** are fetched from the sources listed above.
* **Open questions** (anything that isn't a built‑in command) go, as text, to the first service that answers: Ollama,
  your cloud AI if you added a key, Pollinations, then Wikipedia. AI services also get your first name (if set), city,
  the time and the weather for context. To keep questions offline, set *Settings → Answer questions with* to **Off**.

## For developers

```
npm install
npm start          # run full screen
npm run dev        # windowed, with console logging
npm run dist       # build installer + portable exe into dist/
```

Code layout: `main.js` (window, storage, network), `preload.js`, and `src/` (UI). In `src/js/`:
`brain.js` (commands + AI), `speech.js` (Vosk + wake word + TTS), `reminders.js` (time parsing,
alerts), `weather.js`, `news.js`, `photos.js`, `settings-ui.js`.

If `npm run dist` fails with "Cannot create symbolic link", enable Windows Developer Mode, or extract
`%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\*.7z` into a `winCodeSign-2.6.0` folder next to it.

## Licence

[MIT](LICENSE). Bundled third‑party components keep their own licences: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

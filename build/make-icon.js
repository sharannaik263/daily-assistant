// Generates build/icon.png and build/icon.ico. Run with:  npx electron build/make-icon.js
const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b2a4a"/><stop offset="1" stop-color="#2a1d45"/></linearGradient>
    <radialGradient id="orb" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#d6efff"/><stop offset="0.45" stop-color="#6aa8ff"/><stop offset="1" stop-color="#8b5cf6"/></radialGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0.55" stop-color="#79c7ff" stop-opacity="0.55"/><stop offset="1" stop-color="#79c7ff" stop-opacity="0"/></radialGradient>
  </defs>
  <rect x="8" y="8" width="240" height="240" rx="56" fill="url(#bg)"/>
  <circle cx="128" cy="128" r="96" fill="url(#glow)"/>
  <circle cx="128" cy="128" r="66" fill="url(#orb)"/>
  <g fill="none" stroke="#0b1020" stroke-width="10" stroke-linecap="round">
    <rect x="113" y="88" width="30" height="52" rx="15" fill="#0b1020"/>
    <path d="M96 124a32 32 0 0 0 64 0"/>
    <path d="M128 156v14"/>
  </g>
</svg>`;

function ico(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4);
  const entries = [];
  let offset = 6 + 16 * pngs.length;
  for (const { size, buf } of pngs) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0); e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2); e.writeUInt8(0, 3); e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(buf.length, 8); e.writeUInt32LE(offset, 12);
    offset += buf.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...pngs.map(p => p.buf)]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 256, height: 256, show: false, transparent: true, frame: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`));
  await new Promise(r => setTimeout(r, 500));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 256, height: 256 });
  const base = img.resize({ width: 256, height: 256 });
  fs.writeFileSync(path.join(__dirname, 'icon.png'), base.toPNG());
  const sizes = [256, 64, 48, 32, 24, 16];
  const pngs = sizes.map(size => ({ size, buf: (size === 256 ? base : base.resize({ width: size, height: size, quality: 'best' })).toPNG() }));
  fs.writeFileSync(path.join(__dirname, 'icon.ico'), ico(pngs));
  console.log('icon written');
  app.quit();
});

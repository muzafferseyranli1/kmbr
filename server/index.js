// Sunucuyu başlatır: veritabanı, kurallar, bildirimler ve HTTP.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createAuth, newPairingCode } from './auth.js';
import { openDb } from './db.js';
import { createCore } from './logic.js';
import { createNotifier } from './notify.js';
import { createPush } from './push.js';
import { createSse } from './sse.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || '0.0.0.0';
const dataDir = path.resolve(process.env.DATA_DIR || path.join(root, 'data'));
const distDir = path.resolve(process.env.DIST_DIR || path.join(root, 'dist'));
fs.mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });

const db = openDb(path.join(dataDir, 'kumbara.db'));
let handler = () => {};
const emit = (ev) => handler(ev);
const core = createCore(db, { emit });
const auth = createAuth(db, core, { emit });
const sse = createSse();

const publicUrl = process.env.PUBLIC_URL || `http://localhost:${port}`;
const subject = process.env.VAPID_SUBJECT || (publicUrl.startsWith('https://') ? publicUrl : 'mailto:kumbara@example.invalid');
const push = createPush({ dataDir, subject, auth });
handler = createNotifier({ core, push, sse });

// Kurulum kodu: ilk kurulumu yalnızca sunucuya erişimi olan kişi yapabilsin diye.
let setupToken = process.env.SETUP_TOKEN;
if (!setupToken) {
  const file = path.join(dataDir, 'setup-code.txt');
  if (!fs.existsSync(file)) fs.writeFileSync(file, newPairingCode(), { mode: 0o600 });
  setupToken = fs.readFileSync(file, 'utf8').trim();
}

const app = createApp({ core, auth, push, sse, dataDir, distDir, setupToken });

core.settle();
setInterval(() => {
  try {
    core.tick();
    auth.cleanup();
  } catch (e) {
    console.error('[tick]', e);
  }
}, 60 * 1000);

app.listen(port, host, () => {
  console.log(`Kumbara çalışıyor: ${publicUrl} (port ${port})`);
  if (!core.isSetup()) {
    const pretty = setupToken.length === 8 ? `${setupToken.slice(0, 4)}-${setupToken.slice(4)}` : setupToken;
    console.log(`İlk kurulum kodu: ${pretty}`);
  }
});

function shutdown() {
  try {
    db.close();
  } finally {
    process.exit(0);
  }
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

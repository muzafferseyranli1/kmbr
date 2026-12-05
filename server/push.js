// Web Push (VAPID). Anahtarlar ilk çalıştırmada üretilir ve data klasöründe saklanır.
import fs from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';

export function createPush({ dataDir, subject, auth, log = console }) {
  const file = path.join(dataDir, 'vapid.json');
  let keys;
  if (fs.existsSync(file)) {
    keys = JSON.parse(fs.readFileSync(file, 'utf8'));
  } else {
    keys = webpush.generateVAPIDKeys();
    fs.writeFileSync(file, JSON.stringify(keys, null, 2), { mode: 0o600 });
  }
  webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);

  async function sendTo(role, payload, filter = {}) {
    const targets = auth.pushTargets(role, filter);
    await Promise.all(targets.map(async (d) => {
      try {
        await webpush.sendNotification(JSON.parse(d.push_sub), JSON.stringify(payload), { TTL: 6 * 3600, urgency: 'high' });
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) auth.setPushSub(d.id, null);
        else log.warn('[push] gönderilemedi:', err.statusCode || err.message);
      }
    }));
  }

  return { publicKey: keys.publicKey, sendTo };
}

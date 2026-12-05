// HTTP API ve PWA dosyalarının sunulması.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { normalizeCode, sha256 } from './auth.js';
import { AppError, bad } from './errors.js';

function limiter(max, windowMs) {
  const hits = new Map();
  return (req) => {
    const t = Date.now();
    let h = hits.get(req.ip);
    if (!h || h.reset < t) {
      h = { n: 0, reset: t + windowMs };
      hits.set(req.ip, h);
    }
    if (h.n >= max) throw new AppError(429, 'too_many', 'Çok fazla deneme yapıldı. Biraz sonra tekrar dene.');
    return () => { h.n += 1; };
  };
}

const IMAGE_TYPES = {
  'image/jpeg': { ext: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 },
  'image/png': { ext: 'png', magic: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  'image/webp': { ext: 'webp', magic: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
};

export function createApp({ core, auth, push, sse, dataDir, distDir, setupToken, log = console }) {
  const app = express();
  const uploadsDir = path.join(dataDir, 'uploads');
  app.disable('x-powered-by');
  app.set('trust proxy', process.env.TRUST_PROXY || 'loopback, uniquelocal');
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'no-referrer');
    res.set('X-Frame-Options', 'DENY');
    next();
  });

  const api = express.Router();
  api.use(express.json({ limit: '64kb' }));
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const h = req.get('authorization') || '';
    req.device = h.startsWith('Bearer ') ? auth.deviceByToken(h.slice(7)) : null;
    req.session = req.device ? auth.sessionFor(req.device, req.get('x-session')) : null;
    next();
  });

  const route = (fn) => (req, res, next) => {
    try {
      res.json(fn(req, res) ?? { ok: true });
    } catch (e) {
      next(e);
    }
  };
  const needDevice = (req) => {
    if (!req.device) throw new AppError(401, 'no_device', 'Bu telefon bağlı değil.');
    return req.device;
  };
  const needChild = (req) => {
    if (needDevice(req).role !== 'child') throw new AppError(403, 'forbidden', 'Bu işlem çocuğun telefonundan yapılır.');
  };
  const needParent = (req) => {
    needDevice(req);
    if (!req.session) throw new AppError(401, 'no_session', 'PIN ile giriş yapman gerekiyor.');
    return req.session.parentId;
  };
  const needChildOrParent = (req) => {
    if (req.session) return;
    needChild(req);
  };
  const idParam = (req) => {
    const n = Number(req.params.id);
    if (!Number.isInteger(n) || n < 1) throw bad('Geçersiz kayıt.');
    return n;
  };
  const setupLimit = limiter(10, 15 * 60000);
  const pairLimit = limiter(10, 15 * 60000);

  // ---------- durum, kurulum, eşleme ----------
  api.get('/state', route((req) => {
    if (!core.isSetup()) return { setup: false };
    const d = req.device;
    if (!d) return { setup: true, device: null };
    const s = core.settings();
    const parents = core.parents();
    return {
      setup: true,
      device: { role: d.role, name: d.name, parentId: d.parent_id },
      childName: core.childName(),
      parents: parents.filter((p) => p.hasPin).map(({ id, name }) => ({ id, name })),
      parentLogin: d.role === 'parent' || !s.hideParentOnChild,
      needsPin: d.role === 'parent' && !parents.find((p) => p.id === d.parent_id)?.hasPin,
      shuffleKeypad: s.shuffleKeypad,
      lock: auth.lockInfo(d),
      session: req.session,
      vapidKey: push.publicKey,
    };
  }));

  api.post('/setup', route((req) => {
    const fail = setupLimit(req);
    const given = sha256(normalizeCode(req.body?.setupToken));
    const want = sha256(normalizeCode(setupToken));
    if (!timingSafeEqual(Buffer.from(given), Buffer.from(want))) {
      fail();
      throw new AppError(403, 'bad_setup_token', 'Kurulum kodu yanlış. Kod, sunucunun kayıtlarında (log) yazıyor.');
    }
    const { childName, parentName, pin } = req.body;
    return auth.setup({ childName, parentName, pin });
  }));

  api.post('/pair', route((req) => {
    const fail = pairLimit(req);
    try {
      return auth.pair(req.body?.code);
    } catch (e) {
      fail();
      throw e;
    }
  }));

  api.post('/pin/init', route((req) => auth.initPin(needDevice(req), String(req.body?.pin ?? ''))));
  api.post('/login', route((req) => auth.login(needDevice(req), req.body?.parentId, String(req.body?.pin ?? ''))));
  api.post('/logout', route((req) => auth.logout(needDevice(req), req.get('x-session'))));

  // ---------- canlı güncelleme ve bildirim ----------
  api.get('/events', (req, res, next) => {
    try {
      needDevice(req);
    } catch (e) {
      return next(e);
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');
    const remove = sse.add(res, req.device);
    req.on('close', remove);
  });

  api.post('/push', route((req) => {
    const d = needDevice(req);
    const sub = req.body?.subscription ?? null;
    if (sub && (typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth)) {
      throw bad('Bildirim aboneliği geçersiz.');
    }
    auth.setPushSub(d.id, sub && { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
  }));

  // ---------- özet ----------
  api.get('/summary', route((req) => {
    const d = needDevice(req);
    if (req.session) return { ...core.summary({ forParent: true }), me: req.session };
    if (d.role === 'child') return core.summary();
    throw new AppError(401, 'no_session', 'PIN ile giriş yapman gerekiyor.');
  }));

  // ---------- çocuk ----------
  api.post('/self', route((req) => {
    needChild(req);
    return core.selfReport(String(req.body?.wordId ?? ''));
  }));
  api.post('/tx/:id/objection', route((req) => {
    needChild(req);
    return core.object(idParam(req), req.body?.reason);
  }));
  api.post('/goal/celebrated', route((req) => {
    needChild(req);
    return core.celebrate(req.body?.milestone);
  }));
  api.put('/goal', route((req) => {
    needChildOrParent(req);
    return core.setGoal({ name: req.body?.name, price: req.body?.price });
  }));
  api.post('/goal/photo', express.raw({ type: Object.keys(IMAGE_TYPES), limit: '3mb' }), route((req) => {
    needChildOrParent(req);
    const type = IMAGE_TYPES[req.get('content-type')?.split(';')[0]];
    const body = req.body;
    if (!type || !Buffer.isBuffer(body) || body.length < 12 || !type.magic(body)) throw bad('Fotoğraf JPEG, PNG ya da WEBP olmalı.');
    const file = `goal-${randomBytes(12).toString('hex')}.${type.ext}`;
    fs.writeFileSync(path.join(uploadsDir, file), body);
    const { old } = core.setGoalPhoto(file);
    if (old && /^goal-[a-f0-9]+\.(jpg|png|webp)$/.test(old)) fs.rm(path.join(uploadsDir, old), { force: true }, () => {});
    return { photo: `/uploads/${file}` };
  }));

  // ---------- ebeveyn ----------
  api.post('/press', route((req) => core.pressWord(needParent(req), String(req.body?.wordId ?? ''))));
  api.post('/grade', route((req) => core.grade(needParent(req), req.body?.which, req.body?.note)));
  api.post('/bonus', route((req) => core.bonus(needParent(req), req.body?.amount, req.body?.reason)));
  api.post('/tx/:id/undo', route((req) => core.undo(needParent(req), idParam(req))));
  api.post('/tx/:id/resolve', route((req) => core.resolve(needParent(req), idParam(req), !!req.body?.approve)));
  api.post('/goal/purchase', route((req) => core.purchase(needParent(req))));
  api.get('/report', route((req) => {
    needParent(req);
    return core.report(Number(req.query.week) || 0);
  }));
  api.put('/settings', route((req) => {
    needParent(req);
    return core.updateSettings(req.body || {});
  }));
  api.put('/allowance', route((req) => {
    needParent(req);
    return core.setAllowance(req.body?.amount);
  }));
  api.post('/pairing-codes', route((req) => auth.createPairingCode(needParent(req), { role: req.body?.role, name: req.body?.name })));
  api.get('/devices', route((req) => {
    needParent(req);
    return { devices: auth.devices(req.device.id) };
  }));
  api.delete('/devices/:id', route((req) => {
    needParent(req);
    return auth.revokeDevice(idParam(req));
  }));
  api.post('/devices/:id/unlock', route((req) => {
    needParent(req);
    return auth.unlockDevice(idParam(req));
  }));
  api.put('/pin', route((req) => auth.changePin(needParent(req), String(req.body?.current ?? ''), String(req.body?.next ?? ''))));

  api.use((req, res) => res.status(404).json({ error: 'not_found', message: 'Böyle bir istek yok.' }));
  // eslint-disable-next-line no-unused-vars
  api.use((err, req, res, next) => {
    if (err instanceof AppError) return res.status(err.status).json({ error: err.code, message: err.message, ...err.extra });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'too_large', message: 'Dosya çok büyük.' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'bad_json', message: 'İstek okunamadı.' });
    log.error('[api]', err);
    return res.status(500).json({ error: 'server', message: 'Sunucuda bir hata oldu.' });
  });

  app.use('/api', api);
  app.use('/uploads', express.static(uploadsDir, { maxAge: '30d', immutable: true, fallthrough: false }));
  app.use(express.static(distDir, {
    index: false,
    setHeaders(res, file) {
      const base = path.basename(file);
      if (base === 'sw.js' || base === 'index.html' || base.endsWith('.webmanifest')) res.set('Cache-Control', 'no-cache');
      else if (file.includes(`${path.sep}assets${path.sep}`)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
    },
  }));
  app.get(/^\/(?!api\/|uploads\/).*/, (req, res) => {
    const index = path.join(distDir, 'index.html');
    if (!fs.existsSync(index)) return res.status(503).send('Arayüz derlenmemiş. Önce "npm run build" çalıştır.');
    return res.sendFile(index, { headers: { 'Cache-Control': 'no-cache' } });
  });
  return app;
}

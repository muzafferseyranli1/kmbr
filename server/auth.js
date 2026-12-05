// Cihaz eşleme, ebeveyn PIN'i, oturumlar ve PIN deneme kilidi.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { transaction } from './db.js';
import { AppError, bad, notFound } from './errors.js';

export const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

export function hashPin(pin) {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, 32);
  return `s1$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPin(pin, stored) {
  if (!stored || typeof pin !== 'string') return false;
  const [, salt, hash] = stored.split('$');
  const calc = scryptSync(pin, Buffer.from(salt, 'base64'), 32);
  const want = Buffer.from(hash, 'base64');
  return calc.length === want.length && timingSafeEqual(calc, want);
}

const COMMON_PINS = new Set([
  '1212', '2580', '0852', '1122', '6969', '1004', '2525', '1313', '4545', '7777', '2468', '1357', '1010', '2020', '1221',
  '121212', '112233', '123123', '159753', '147258', '654321', '696969', '111222', '101010', '202020',
]);

/** PIN uygunsa null, değilse Türkçe hata mesajı döner. */
export function pinProblem(pin) {
  if (typeof pin !== 'string' || !/^\d{4,6}$/.test(pin)) return 'PIN 4-6 rakamdan oluşmalı.';
  if (/^(\d)\1+$/.test(pin)) return 'Tüm rakamları aynı olan PIN kolay tahmin edilir.';
  if ('0123456789'.includes(pin) || '9876543210'.includes(pin)) return 'Sıralı rakamlar kolay tahmin edilir.';
  if (COMMON_PINS.has(pin)) return 'Bu PIN çok yaygın, başka bir tane seç.';
  if (pin.length === 4 && /^(19|20)\d\d$/.test(pin)) return 'Yıl gibi görünen PIN kolay tahmin edilir.';
  return null;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 harf: karışan 0/O, 1/I yok
export function newPairingCode() {
  let code = '';
  for (const b of randomBytes(8)) code += CODE_ALPHABET[b % 32];
  return code;
}
export const normalizeCode = (c) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const PIN_FREE_TRIES = 3; // 3 yanlışta kilit
const FIRST_LOCK_MIN = 5; // ilk kilit 5 dk
const NEXT_LOCK_MIN = 30; // sonraki her yanlışta 30 dk
const BLOCK_AFTER = 10; // 10 yanlıştan sonra ebeveyn açana kadar kapalı
const PAIR_CODE_MIN = 15;

const cleanName = (v, max = 30) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function createAuth(db, core, opts = {}) {
  const now = opts.now || (() => new Date());
  const emit = opts.emit || (() => {});
  const get = (sql, ...p) => db.prepare(sql).get(...p);
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const run = (sql, ...p) => db.prepare(sql).run(...p);
  const iso = (ms = 0) => new Date(now().getTime() + ms).toISOString();

  function createDevice({ role, parentId = null, name }) {
    const token = newToken();
    const r = run(
      'INSERT INTO devices(token_hash, role, parent_id, name, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?)',
      sha256(token), role, parentId, cleanName(name, 40) || (role === 'child' ? 'Çocuğun telefonu' : 'Ebeveyn telefonu'), iso(), iso(),
    );
    return { token, deviceId: Number(r.lastInsertRowid) };
  }

  function createSession(deviceId, parentId) {
    const token = newToken();
    const minutes = core.settings().sessionMinutes;
    run('INSERT INTO sessions(token_hash, device_id, parent_id, expires_at) VALUES (?, ?, ?, ?)', sha256(token), deviceId, parentId, iso(minutes * 60000));
    return token;
  }

  function deviceByToken(token) {
    if (!token) return null;
    const d = get('SELECT * FROM devices WHERE token_hash = ? AND revoked_at IS NULL', sha256(token));
    if (!d) return null;
    if (!d.last_seen || now().getTime() - Date.parse(d.last_seen) > 5 * 60000) {
      run('UPDATE devices SET last_seen = ? WHERE id = ?', iso(), d.id);
    }
    return d;
  }

  function sessionFor(device, token) {
    if (!device || !token) return null;
    const s = get('SELECT * FROM sessions WHERE token_hash = ? AND device_id = ? AND expires_at > ?', sha256(token), device.id, iso());
    if (!s) return null;
    if (device.role === 'child' && core.settings().hideParentOnChild) return null;
    const minutes = core.settings().sessionMinutes;
    run('UPDATE sessions SET expires_at = ? WHERE token_hash = ?', iso(minutes * 60000), s.token_hash);
    return { parentId: s.parent_id, parentName: core.parentName(s.parent_id) };
  }

  function lockInfo(device) {
    if (device.pin_blocked) return { blocked: true };
    if (device.pin_lock_until && Date.parse(device.pin_lock_until) > now().getTime()) return { lockUntil: device.pin_lock_until };
    return null;
  }

  function setup({ childName, parentName, pin, deviceName }) {
    const problem = pinProblem(pin);
    if (problem) throw bad(problem);
    return transaction(db, () => {
      const parentId = core.setup({ childName, parentName, pinHash: hashPin(pin) });
      const { token, deviceId } = createDevice({ role: 'parent', parentId, name: deviceName || `${cleanName(parentName, 20)} telefonu` });
      return { deviceToken: token, sessionToken: createSession(deviceId, parentId) };
    });
  }

  function login(device, parentId, pin) {
    if (device.role === 'child' && core.settings().hideParentOnChild) {
      throw new AppError(403, 'hidden', 'Bu telefonda ebeveyn girişi kapalı.');
    }
    const lock = lockInfo(device);
    if (lock?.blocked) throw new AppError(423, 'blocked', 'Çok fazla yanlış deneme. Ebeveyn girişi bu cihazda kapatıldı; diğer telefondan Ayarlar > Cihazlar bölümünden açılabilir.', lock);
    if (lock) throw new AppError(423, 'locked', 'Ebeveyn girişi geçici olarak kilitli.', lock);
    const parent = get('SELECT * FROM parents WHERE id = ?', Number(parentId));
    if (!parent || !parent.pin_hash) throw notFound('Ebeveyn bulunamadı.');

    if (verifyPin(String(pin ?? ''), parent.pin_hash)) {
      run('UPDATE devices SET pin_fails = 0, pin_total_fails = 0, pin_lock_until = NULL WHERE id = ?', device.id);
      return { sessionToken: createSession(device.id, parent.id), parentId: parent.id, parentName: parent.name };
    }

    const fails = device.pin_fails + 1;
    const total = device.pin_total_fails + 1;
    let lockMinutes = 0;
    if (fails >= PIN_FREE_TRIES) lockMinutes = fails === PIN_FREE_TRIES ? FIRST_LOCK_MIN : NEXT_LOCK_MIN;
    const blocked = total >= BLOCK_AFTER;
    const lockUntil = lockMinutes ? iso(lockMinutes * 60000) : null;
    run('UPDATE devices SET pin_fails = ?, pin_total_fails = ?, pin_lock_until = ?, pin_blocked = ? WHERE id = ?', fails, total, lockUntil, blocked ? 1 : 0, device.id);
    emit({ type: 'pin_fail', deviceId: device.id, deviceName: device.name, parentName: parent.name, fails: total, lockMinutes, blocked });

    if (blocked) throw new AppError(423, 'blocked', 'Çok fazla yanlış deneme. Ebeveyn girişi bu cihazda kapatıldı.', { blocked: true });
    if (lockMinutes) throw new AppError(423, 'locked', `${fails} kez yanlış PIN girildi. Giriş ${lockMinutes} dakika kilitlendi.`, { lockUntil, lockMinutes });
    throw new AppError(401, 'wrong_pin', 'Yanlış PIN.', { remaining: PIN_FREE_TRIES - fails });
  }

  function logout(device, sessionToken) {
    if (sessionToken) run('DELETE FROM sessions WHERE token_hash = ? AND device_id = ?', sha256(sessionToken), device.id);
  }

  function createPairingCode(byParentId, { role, name }) {
    if (!['child', 'parent'].includes(role)) throw bad('Cihaz türü geçersiz.');
    let parentId = null;
    let parentName = null;
    if (role === 'parent') {
      parentName = cleanName(name, 20);
      if (!parentName) throw bad('Ebeveynin adını yaz (ör. Baba).');
      const existing = get('SELECT id FROM parents WHERE lower(name) = lower(?)', parentName);
      parentId = existing ? existing.id : null;
    }
    const code = newPairingCode();
    run('DELETE FROM pairing_codes WHERE expires_at < ? OR used_at IS NOT NULL', iso());
    run(
      'INSERT INTO pairing_codes(code_hash, role, parent_id, parent_name, device_name, created_by, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      sha256(code), role, parentId, parentName, role === 'child' ? 'Çocuğun telefonu' : `${parentName} telefonu`, byParentId, iso(PAIR_CODE_MIN * 60000),
    );
    return { code: `${code.slice(0, 4)}-${code.slice(4)}`, expiresAt: iso(PAIR_CODE_MIN * 60000), role, parentName };
  }

  function pair(rawCode) {
    const code = normalizeCode(rawCode);
    return transaction(db, () => {
      const pc = code.length === 8 ? get('SELECT * FROM pairing_codes WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?', sha256(code), iso()) : null;
      if (!pc) throw new AppError(404, 'bad_code', 'Kod geçersiz ya da süresi dolmuş. Ebeveyn telefonundan yeni kod al.');
      run('UPDATE pairing_codes SET used_at = ? WHERE code_hash = ?', iso(), pc.code_hash);
      let parentId = pc.parent_id;
      if (pc.role === 'parent' && !parentId) {
        const r = run('INSERT INTO parents(name, pin_hash, created_at) VALUES (?, NULL, ?)', pc.parent_name, iso());
        parentId = Number(r.lastInsertRowid);
      }
      const { token } = createDevice({ role: pc.role, parentId, name: pc.device_name });
      const needsPin = pc.role === 'parent' && !get('SELECT pin_hash FROM parents WHERE id = ?', parentId).pin_hash;
      emit({ type: 'changed' });
      return { deviceToken: token, role: pc.role, needsPin };
    });
  }

  function initPin(device, pin) {
    if (device.role !== 'parent') throw new AppError(403, 'forbidden', 'Yalnızca ebeveyn telefonunda PIN belirlenebilir.');
    const parent = get('SELECT * FROM parents WHERE id = ?', device.parent_id);
    if (!parent) throw notFound('Ebeveyn bulunamadı.');
    if (parent.pin_hash) throw new AppError(409, 'pin_exists', 'Bu ebeveynin PIN’i zaten var.');
    const problem = pinProblem(pin);
    if (problem) throw bad(problem);
    run('UPDATE parents SET pin_hash = ? WHERE id = ?', hashPin(pin), parent.id);
    return { sessionToken: createSession(device.id, parent.id), parentId: parent.id, parentName: parent.name };
  }

  function changePin(parentId, current, next) {
    const parent = get('SELECT * FROM parents WHERE id = ?', parentId);
    if (!verifyPin(String(current ?? ''), parent.pin_hash)) throw new AppError(401, 'wrong_pin', 'Mevcut PIN yanlış.');
    const problem = pinProblem(next);
    if (problem) throw bad(problem);
    run('UPDATE parents SET pin_hash = ? WHERE id = ?', hashPin(next), parentId);
    return { ok: true };
  }

  function devices(currentDeviceId) {
    return all('SELECT devices.*, parents.name AS parent_name FROM devices LEFT JOIN parents ON parents.id = devices.parent_id WHERE revoked_at IS NULL ORDER BY devices.id').map((d) => ({
      id: d.id,
      role: d.role,
      name: d.name,
      parentName: d.parent_name,
      lastSeen: d.last_seen,
      hasPush: !!d.push_sub,
      locked: !!d.pin_blocked || (!!d.pin_lock_until && Date.parse(d.pin_lock_until) > now().getTime()),
      fails: d.pin_total_fails,
      isMe: d.id === currentDeviceId,
    }));
  }

  function revokeDevice(id) {
    const d = get('SELECT * FROM devices WHERE id = ? AND revoked_at IS NULL', Number(id));
    if (!d) throw notFound('Cihaz bulunamadı.');
    run('UPDATE devices SET revoked_at = ?, push_sub = NULL WHERE id = ?', iso(), d.id);
    run('DELETE FROM sessions WHERE device_id = ?', d.id);
    return { ok: true };
  }

  function unlockDevice(id) {
    const r = run('UPDATE devices SET pin_fails = 0, pin_total_fails = 0, pin_lock_until = NULL, pin_blocked = 0 WHERE id = ? AND revoked_at IS NULL', Number(id));
    if (!r.changes) throw notFound('Cihaz bulunamadı.');
    return { ok: true };
  }

  function setPushSub(deviceId, sub) {
    run('UPDATE devices SET push_sub = ? WHERE id = ?', sub ? JSON.stringify(sub) : null, deviceId);
  }

  function pushTargets(role, { exceptParentId = null } = {}) {
    return all('SELECT id, parent_id, push_sub FROM devices WHERE role = ? AND revoked_at IS NULL AND push_sub IS NOT NULL', role)
      .filter((d) => !exceptParentId || d.parent_id !== exceptParentId);
  }

  function cleanup() {
    run('DELETE FROM sessions WHERE expires_at < ?', iso());
    run('DELETE FROM pairing_codes WHERE expires_at < ?', iso(-86400000));
  }

  return {
    setup, login, logout, deviceByToken, sessionFor, lockInfo, createPairingCode, pair, initPin, changePin,
    devices, revokeDevice, unlockDevice, setPushSub, pushTargets, cleanup,
  };
}

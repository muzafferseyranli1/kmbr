// Kumbaranın kuralları: harçlık, cezalar, seri, hedef, itiraz, rapor.
// Tutarlar her yerde kuruş cinsinden tam sayıdır (200 TL = 20000).
import { transaction } from './db.js';
import { AppError, bad, notFound } from './errors.js';
import { addDays, dayDiff, dayOf, hourOf, localToDate, minutesOfDay, mondayOf, weekday } from './time.js';

export const DEFAULT_ALLOWANCE = 20000;

export const DEFAULT_SETTINGS = {
  words: [
    { id: 'w1', label: 'Si…tir', amount: 1500 },
    { id: 'w2', label: 'Bok', amount: 1000 },
    { id: 'w3', label: 'Kes', amount: 500 },
    { id: 'other', label: 'Diğer', amount: 1000 },
  ],
  gradeLow: { label: '50 altı not', amount: 2000 },
  gradeHigh: { label: '70 üstü not', amount: 5000 },
  streak: [
    { days: 3, amount: 5000 },
    { days: 7, amount: 10000 },
  ],
  dailyCap: true,
  selfReportHalf: true,
  lockMinutes: 10,
  undoSeconds: 5,
  allowNegative: false,
  hideParentOnChild: true,
  pinAlert: true,
  shuffleKeypad: true,
  sessionMinutes: 60,
};

// Geri alınmamış ve itirazı onaylanmamış kayıtlar bakiyeye sayılır.
const EFFECTIVE = "undone_at IS NULL AND (objection_status IS NULL OR objection_status <> 'approved')";
const SLIP_KINDS = "('word', 'self')";
const PENALTY_KINDS = "('word', 'self', 'grade_low')";
const OBJECTABLE = new Set(['word', 'grade_low']);
const OBJECTION_DAYS = 7;

export function fmtTL(kurus) {
  return (kurus / 100).toLocaleString('tr-TR', {
    minimumFractionDigits: kurus % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

function fmtMinSec(sec) {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

export function streakBonus(streak, rules) {
  if (!streak || !rules.length) return null;
  const sorted = [...rules].sort((a, b) => a.days - b.days);
  const exact = sorted.find((r) => r.days === streak);
  if (exact) return exact.amount > 0 ? exact : null;
  const last = sorted[sorted.length - 1];
  if (streak > last.days && streak % last.days === 0 && last.amount > 0) return last;
  return null;
}

export function nextStreakBonus(current, rules) {
  if (!rules.length) return null;
  const max = Math.max(...rules.map((r) => r.days));
  for (let s = current + 1; s <= current + max; s++) {
    const b = streakBonus(s, rules);
    if (b) return { days: s, amount: b.amount };
  }
  return null;
}

export function milestoneOf(pct) {
  if (pct >= 100) return 100;
  if (pct >= 75) return 75;
  if (pct >= 50) return 50;
  if (pct >= 25) return 25;
  return 0;
}

const int = (v) => (typeof v === 'number' && Number.isInteger(v) ? v : NaN);
const inRange = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const cleanText = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function createCore(db, opts = {}) {
  const now = opts.now || (() => new Date());
  const emit = opts.emit || (() => {});

  const stmts = new Map();
  const st = (sql) => {
    let s = stmts.get(sql);
    if (!s) {
      s = db.prepare(sql);
      stmts.set(sql, s);
    }
    return s;
  };
  const get = (sql, ...p) => st(sql).get(...p);
  const all = (sql, ...p) => st(sql).all(...p);
  const run = (sql, ...p) => st(sql).run(...p);

  // Olaylar işlem bittikten sonra yayılır, böylece geri alınan bir işlem bildirim göndermez.
  let pending = null;
  function queue(ev) {
    if (pending) pending.push(ev);
    else emit(ev);
  }
  function atomic(fn) {
    if (pending) return transaction(db, fn);
    pending = [];
    let events;
    try {
      const out = transaction(db, fn);
      events = pending;
      return out;
    } finally {
      pending = null;
      if (events) {
        for (const ev of events) emit(ev);
        if (events.length) emit({ type: 'changed' });
      }
    }
  }

  // ---------- meta & ayarlar ----------
  function meta(key) {
    const r = get('SELECT value FROM meta WHERE key = ?', key);
    return r ? r.value : null;
  }
  function setMeta(key, value) {
    run('INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, String(value));
  }
  function settings() {
    const raw = meta('settings');
    return { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) };
  }
  const isSetup = () => !!meta('start_day');
  const childName = () => meta('child_name') || 'Çocuk';
  const parents = () => all('SELECT id, name, pin_hash IS NOT NULL AS has_pin FROM parents ORDER BY id').map((p) => ({ id: p.id, name: p.name, hasPin: !!p.has_pin }));
  const parentName = (id) => (id ? get('SELECT name FROM parents WHERE id = ?', id)?.name : null) || 'Ebeveyn';

  // ---------- temel hesaplar ----------
  function allowanceFor(day) {
    return get('SELECT amount FROM allowance_history WHERE effective_day <= ? ORDER BY effective_day DESC LIMIT 1', day)?.amount ?? 0;
  }
  const balance = () => get(`SELECT COALESCE(SUM(amount), 0) AS s FROM tx WHERE ${EFFECTIVE}`).s;
  const penaltyOn = (day) => get(`SELECT COALESCE(-SUM(amount), 0) AS s FROM tx WHERE day = ? AND kind IN ${PENALTY_KINDS} AND ${EFFECTIVE}`, day).s;
  const hasSlip = (day) => !!get(`SELECT 1 AS x FROM tx WHERE day = ? AND kind IN ${SLIP_KINDS} AND ${EFFECTIVE} LIMIT 1`, day);

  function insertTx({ kind, label, wordId = null, amount, base = null, actor, parentId = null, at = now(), uniq = null }) {
    const r = run(
      `INSERT ${uniq ? 'OR IGNORE ' : ''}INTO tx(at, day, kind, label, word_id, amount, base_amount, actor, parent_id, uniq)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      at.toISOString(), dayOf(at), kind, label, wordId, amount, base, actor, parentId, uniq,
    );
    return r.changes ? Number(r.lastInsertRowid) : null;
  }

  function wordById(id) {
    const w = settings().words.find((x) => x.id === id);
    if (!w) throw notFound('Bu kelime artık listede yok.');
    return w;
  }

  function lockRemaining(wordId) {
    const s = settings();
    if (!s.lockMinutes) return 0;
    const ms = s.lockMinutes * 60000;
    const since = new Date(now().getTime() - ms).toISOString();
    const r = get(`SELECT at FROM tx WHERE kind = 'self' AND word_id = ? AND at > ? AND ${EFFECTIVE} ORDER BY at DESC LIMIT 1`, wordId, since);
    if (!r) return 0;
    return Math.max(0, Math.ceil((Date.parse(r.at) + ms - now().getTime()) / 1000));
  }

  // ---------- kurulum ----------
  function setup({ childName: cName, parentName: pName, pinHash }) {
    const c = cleanText(cName, 30);
    const p = cleanText(pName, 20);
    if (!c || !p) throw bad('Çocuğun ve ebeveynin adını yaz.');
    return atomic(() => {
      if (isSetup()) throw new AppError(409, 'already_setup', 'Kurulum zaten yapılmış.');
      const today = dayOf(now());
      setMeta('child_name', c);
      setMeta('start_day', today);
      setMeta('settings', JSON.stringify(DEFAULT_SETTINGS));
      run('INSERT INTO allowance_history(effective_day, amount) VALUES (?, ?)', today, DEFAULT_ALLOWANCE);
      const r = run('INSERT INTO parents(name, pin_hash, created_at) VALUES (?, ?, ?)', p, pinHash, now().toISOString());
      return Number(r.lastInsertRowid);
    });
  }

  // ---------- gün kapanışı: harçlık + seri ----------
  function settle() {
    if (!isSetup()) return;
    const n = now();
    const today = dayOf(n);
    const start = meta('start_day');
    atomic(() => {
      // 1) Günlük harçlık: her gün 00:01'de. Sunucu kapalı kalsa da kaçan günler eklenir.
      const lastCredit = minutesOfDay(n) >= 1 ? today : addDays(today, -1);
      let d = meta('allowance_day') ? addDays(meta('allowance_day'), 1) : start;
      let credited = null;
      while (d <= lastCredit) {
        const amount = allowanceFor(d);
        if (amount > 0) {
          insertTx({ kind: 'allowance', label: 'Günlük harçlık', amount, actor: 'system', at: localToDate(d, 0, 1), uniq: `allowance:${d}` });
        }
        credited = d;
        d = addDays(d, 1);
      }
      if (credited) setMeta('allowance_day', credited);

      // 2) Biten günlerin serisi ve seri bonusu.
      const rules = settings().streak;
      let s = meta('settled_day') ? addDays(meta('settled_day'), 1) : start;
      let settled = null;
      while (s < today) {
        const prev = get('SELECT streak FROM days WHERE day = ?', addDays(s, -1));
        const clean = !hasSlip(s);
        const streak = clean ? (prev ? prev.streak : 0) + 1 : 0;
        run('INSERT OR REPLACE INTO days(day, clean, streak) VALUES (?, ?, ?)', s, clean ? 1 : 0, streak);
        const bonus = clean ? streakBonus(streak, rules) : null;
        if (bonus) {
          const id = insertTx({
            kind: 'streak', label: `Seri bonusu: ${streak} temiz gün`, amount: bonus.amount,
            actor: 'system', at: localToDate(s, 23, 59, 59), uniq: `streak:${s}`,
          });
          if (id) queue({ type: 'streak', txId: id, streak, amount: bonus.amount });
        }
        settled = s;
        s = addDays(s, 1);
      }
      if (settled) setMeta('settled_day', settled);
      checkGoalReached();
    });
  }

  // ---------- ceza uygulama ----------
  function applyPenalty({ kind, label, wordId = null, base, actor, parentId = null }) {
    const s = settings();
    const today = dayOf(now());
    let cut = base;
    let reason = null;
    if (s.dailyCap) {
      const room = Math.max(0, allowanceFor(today) - penaltyOn(today));
      if (room < cut) {
        cut = room;
        reason = 'cap';
      }
    }
    if (!s.allowNegative) {
      const bal = Math.max(0, balance());
      if (bal < cut) {
        cut = bal;
        reason = reason || 'balance';
      }
    }
    if (cut <= 0) {
      throw reason === 'cap'
        ? new AppError(409, 'cap', 'Günlük ceza sınırı doldu. Bugün başka kesinti yapılamaz.')
        : new AppError(409, 'balance', 'Kumbarada kesilecek para kalmadı.');
    }
    const id = insertTx({ kind, label, wordId, amount: -cut, base: -base, actor, parentId });
    return { id, cut, capped: cut < base ? reason : null };
  }

  function pressWord(parentId, wordId) {
    settle();
    const word = wordById(wordId);
    return atomic(() => {
      const rem = lockRemaining(wordId);
      if (rem > 0) {
        throw new AppError(423, 'locked', `${word.label} ${fmtMinSec(rem)} daha kilitli: çocuk kendisi söyledi ve yarım cezayı ödedi.`, { remaining: rem });
      }
      const out = applyPenalty({ kind: 'word', label: word.label, wordId, base: word.amount, actor: 'parent', parentId });
      queue({ type: 'penalty', txId: out.id, parentId });
      return { txId: out.id, cut: out.cut, capped: out.capped };
    });
  }

  function selfReport(wordId) {
    settle();
    const word = wordById(wordId);
    const s = settings();
    return atomic(() => {
      const since = new Date(now().getTime() - Math.max(1, s.lockMinutes) * 60000).toISOString();
      const pressed = get(`SELECT 1 AS x FROM tx WHERE kind = 'word' AND word_id = ? AND at > ? AND ${EFFECTIVE} LIMIT 1`, wordId, since);
      if (pressed) {
        throw new AppError(409, 'parent_first', 'Annen ya da baban bu kelime için az önce butona bastı. Haksız bulursan geçmiş ekranından itiraz edebilirsin.');
      }
      const base = s.selfReportHalf ? Math.round(word.amount / 2) : word.amount;
      const out = applyPenalty({ kind: 'self', label: word.label, wordId, base, actor: 'child' });
      queue({ type: 'self', txId: out.id });
      return { txId: out.id, cut: out.cut, full: word.amount, lockMinutes: s.lockMinutes, capped: out.capped };
    });
  }

  function grade(parentId, which, note) {
    settle();
    const s = settings();
    const extra = cleanText(note, 40);
    return atomic(() => {
      if (which === 'low') {
        const g = s.gradeLow;
        const out = applyPenalty({ kind: 'grade_low', label: extra ? `${g.label} (${extra})` : g.label, base: g.amount, actor: 'parent', parentId });
        queue({ type: 'penalty', txId: out.id, parentId });
        return { txId: out.id, cut: out.cut, capped: out.capped };
      }
      if (which === 'high') {
        const g = s.gradeHigh;
        const id = insertTx({ kind: 'grade_high', label: extra ? `${g.label} (${extra})` : g.label, amount: g.amount, actor: 'parent', parentId });
        queue({ type: 'credit', txId: id, parentId });
        checkGoalReached();
        return { txId: id, cut: g.amount };
      }
      throw bad('Geçersiz not türü.');
    });
  }

  function bonus(parentId, amount, reason) {
    settle();
    const a = int(amount);
    if (!inRange(a, 100, 100000)) throw bad('Bonus 1 TL ile 1.000 TL arasında olmalı.');
    const why = cleanText(reason, 60);
    return atomic(() => {
      const id = insertTx({ kind: 'bonus', label: why ? `Bonus: ${why}` : 'Bonus', amount: a, actor: 'parent', parentId });
      queue({ type: 'credit', txId: id, parentId, bonus: true });
      checkGoalReached();
      return { txId: id, cut: a };
    });
  }

  function undo(parentId, txId) {
    const s = settings();
    return atomic(() => {
      const t = get('SELECT * FROM tx WHERE id = ?', txId);
      if (!t || t.actor !== 'parent' || t.parent_id !== parentId || t.kind === 'purchase') throw notFound('Bu işlem geri alınamaz.');
      if (t.undone_at) throw new AppError(409, 'already_undone', 'Bu işlem zaten geri alındı.');
      if (now().getTime() - Date.parse(t.at) > (s.undoSeconds + 15) * 1000) {
        throw new AppError(409, 'undo_expired', 'Geri alma süresi doldu. Gerekirse bonus ile telafi edebilirsin.');
      }
      run('UPDATE tx SET undone_at = ? WHERE id = ?', now().toISOString(), txId);
      queue({ type: 'undo', txId });
      return { ok: true };
    });
  }

  // ---------- itiraz ----------
  function object(txId, reason) {
    const why = cleanText(reason, 300);
    if (why.length < 3) throw bad('Neden haksız olduğunu kısaca yaz.');
    return atomic(() => {
      const t = get('SELECT * FROM tx WHERE id = ?', txId);
      if (!t || !OBJECTABLE.has(t.kind) || t.undone_at) throw notFound('Bu kayda itiraz edilemez.');
      if (t.objection_status) throw new AppError(409, 'already_objected', 'Bu kayda zaten itiraz ettin.');
      if (now().getTime() - Date.parse(t.at) > OBJECTION_DAYS * 86400000) {
        throw new AppError(409, 'objection_expired', `İtiraz süresi (${OBJECTION_DAYS} gün) geçti.`);
      }
      run("UPDATE tx SET objection_status = 'pending', objection_reason = ?, objection_at = ? WHERE id = ?", why, now().toISOString(), txId);
      queue({ type: 'objection', txId });
      return { ok: true };
    });
  }

  function resolve(parentId, txId, approve) {
    return atomic(() => {
      const t = get('SELECT * FROM tx WHERE id = ?', txId);
      if (!t || t.objection_status !== 'pending') throw notFound('Bekleyen bir itiraz bulunamadı.');
      run('UPDATE tx SET objection_status = ?, resolved_at = ?, resolved_by = ? WHERE id = ?', approve ? 'approved' : 'rejected', now().toISOString(), parentId, txId);
      queue({ type: 'resolved', txId, approve: !!approve, parentId });
      if (approve) checkGoalReached();
      return { ok: true };
    });
  }

  // ---------- hedef ----------
  const activeGoal = () => get('SELECT * FROM goals WHERE purchased_at IS NULL ORDER BY id DESC LIMIT 1');
  const goalPct = (g, bal) => (g.price > 0 ? Math.min(100, Math.floor((Math.max(0, bal) * 100) / g.price)) : 0);

  function checkGoalReached() {
    const g = activeGoal();
    if (!g || g.reached_notified) return;
    if (balance() >= g.price) {
      run('UPDATE goals SET reached_notified = 1 WHERE id = ?', g.id);
      queue({ type: 'goal_reached', goalId: g.id, name: g.name });
    }
  }

  function setGoal({ name, price }) {
    const n = cleanText(name, 40);
    const p = int(price);
    if (!n) throw bad('Hedefinin adını yaz.');
    if (!inRange(p, 100, 10000000)) throw bad('Fiyat 1 TL ile 100.000 TL arasında olmalı.');
    return atomic(() => {
      const g = activeGoal();
      if (g) {
        run('UPDATE goals SET name = ?, price = ?, reached_notified = CASE WHEN ? > price THEN 0 ELSE reached_notified END WHERE id = ?', n, p, p, g.id);
      } else {
        run('INSERT INTO goals(name, price, created_at) VALUES (?, ?, ?)', n, p, now().toISOString());
      }
      checkGoalReached();
      queue({ type: 'goal' });
      return { ok: true };
    });
  }

  function setGoalPhoto(file) {
    return atomic(() => {
      const g = activeGoal();
      if (!g) throw bad('Önce hedefinin adını ve fiyatını kaydet.');
      run('UPDATE goals SET photo = ? WHERE id = ?', file, g.id);
      queue({ type: 'goal' });
      return { old: g.photo };
    });
  }

  function celebrate(milestone) {
    const m = int(milestone);
    if (![25, 50, 75, 100].includes(m)) throw bad('Geçersiz kutlama.');
    return atomic(() => {
      const g = activeGoal();
      if (!g) return { ok: true };
      if (m <= milestoneOf(goalPct(g, balance()))) run('UPDATE goals SET celebrated = MAX(celebrated, ?) WHERE id = ?', m, g.id);
      return { ok: true };
    });
  }

  function purchase(parentId) {
    return atomic(() => {
      const g = activeGoal();
      if (!g) throw notFound('Aktif bir hedef yok.');
      if (balance() < g.price) throw new AppError(409, 'not_enough', 'Kumbarada hedef için yeterli para yok.');
      const id = insertTx({ kind: 'purchase', label: `Hediye alındı: ${g.name}`, amount: -g.price, actor: 'parent', parentId });
      run('UPDATE goals SET purchased_at = ?, purchased_by = ? WHERE id = ?', now().toISOString(), parentId, g.id);
      queue({ type: 'purchase', txId: id, name: g.name, price: g.price, parentId });
      return { ok: true };
    });
  }

  // ---------- ayarlar ----------
  function updateSettings(patch) {
    const cur = settings();
    const next = { ...cur };
    if (patch.words !== undefined) {
      if (!Array.isArray(patch.words) || patch.words.length < 1 || patch.words.length > 12) throw bad('1 ile 12 arasında kelime olmalı.');
      const seen = new Set();
      next.words = patch.words.map((w) => {
        const label = cleanText(w.label, 20);
        const amount = int(w.amount);
        if (!label) throw bad('Kelime boş olamaz.');
        if (!inRange(amount, 100, 100000)) throw bad(`"${label}" için ceza 1 TL ile 1.000 TL arasında olmalı.`);
        let id = typeof w.id === 'string' && /^[a-z0-9_-]{1,24}$/i.test(w.id) ? w.id : null;
        if (!id || seen.has(id)) id = `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
        seen.add(id);
        return { id, label, amount };
      });
    }
    for (const key of ['gradeLow', 'gradeHigh']) {
      if (patch[key] !== undefined) {
        const label = cleanText(patch[key].label, 30);
        const amount = int(patch[key].amount);
        if (!label || !inRange(amount, 0, 100000)) throw bad('Not tutarı 0 ile 1.000 TL arasında olmalı.');
        next[key] = { label, amount };
      }
    }
    if (patch.streak !== undefined) {
      if (!Array.isArray(patch.streak) || patch.streak.length > 5) throw bad('En fazla 5 seri ödülü olabilir.');
      const days = new Set();
      next.streak = patch.streak.map((r) => {
        const d = int(r.days);
        const a = int(r.amount);
        if (!inRange(d, 1, 60) || !inRange(a, 0, 100000) || days.has(d)) throw bad('Seri ödülleri geçersiz.');
        days.add(d);
        return { days: d, amount: a };
      }).sort((a, b) => a.days - b.days);
    }
    for (const key of ['dailyCap', 'selfReportHalf', 'allowNegative', 'hideParentOnChild', 'pinAlert', 'shuffleKeypad']) {
      if (patch[key] !== undefined) next[key] = !!patch[key];
    }
    const ranges = { lockMinutes: [0, 60], undoSeconds: [3, 30], sessionMinutes: [5, 720] };
    for (const [key, [lo, hi]] of Object.entries(ranges)) {
      if (patch[key] !== undefined) {
        const v = int(patch[key]);
        if (!inRange(v, lo, hi)) throw bad('Ayar değeri geçersiz.');
        next[key] = v;
      }
    }
    return atomic(() => {
      setMeta('settings', JSON.stringify(next));
      queue({ type: 'settings' });
      return next;
    });
  }

  function setAllowance(amount) {
    const a = int(amount);
    if (!inRange(a, 0, 100000)) throw bad('Günlük harçlık 0 ile 1.000 TL arasında olmalı.');
    return atomic(() => {
      const tomorrow = addDays(dayOf(now()), 1);
      run('DELETE FROM allowance_history WHERE effective_day > ?', tomorrow);
      run('INSERT OR REPLACE INTO allowance_history(effective_day, amount) VALUES (?, ?)', tomorrow, a);
      queue({ type: 'settings' });
      return { effectiveDay: tomorrow, amount: a };
    });
  }

  // ---------- görünümler ----------
  function txView(t) {
    const age = now().getTime() - Date.parse(t.at);
    return {
      id: t.id,
      at: t.at,
      day: t.day,
      kind: t.kind,
      label: t.label,
      amount: t.amount,
      base: t.base_amount,
      actor: t.actor,
      parentId: t.parent_id,
      parentName: t.parent_name || null,
      objection: t.objection_status,
      objectionReason: t.objection_reason,
      undone: !!t.undone_at,
      canObject: OBJECTABLE.has(t.kind) && !t.objection_status && !t.undone_at && age < OBJECTION_DAYS * 86400000,
    };
  }
  const TX_SELECT = 'SELECT tx.*, parents.name AS parent_name FROM tx LEFT JOIN parents ON parents.id = tx.parent_id';
  const txById = (id) => {
    const t = get(`${TX_SELECT} WHERE tx.id = ?`, id);
    return t ? txView(t) : null;
  };

  function summary({ forParent = false } = {}) {
    settle();
    const s = settings();
    const n = now();
    const today = dayOf(n);
    const start = meta('start_day');
    const bal = balance();
    const allowance = allowanceFor(today);

    const lastSettled = meta('settled_day');
    const settledStreak = lastSettled === addDays(today, -1) ? get('SELECT streak FROM days WHERE day = ?', lastSettled)?.streak ?? 0 : 0;
    const todaySlip = hasSlip(today);
    const base = todaySlip ? 0 : settledStreak;
    const next = nextStreakBonus(base, s.streak);

    const mon = mondayOf(today);
    const week = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(mon, i);
      let status;
      if (d < start) status = 'none';
      else if (d < today) {
        const r = get('SELECT clean FROM days WHERE day = ?', d);
        status = r ? (r.clean ? 'clean' : 'slip') : 'none';
      } else if (d === today) status = todaySlip ? 'slip' : 'today';
      else status = 'future';
      return { day: d, status };
    });

    const g = activeGoal();
    let goal = null;
    if (g) {
      const pct = goalPct(g, bal);
      const from = addDays(today, -6) > start ? addDays(today, -6) : start;
      const span = dayDiff(from, today) + 1;
      const net = get(`SELECT COALESCE(SUM(amount), 0) AS s FROM tx WHERE day >= ? AND kind <> 'purchase' AND ${EFFECTIVE}`, from).s;
      const perDay = net / span;
      const left = g.price - bal;
      goal = {
        id: g.id,
        name: g.name,
        price: g.price,
        photo: g.photo ? `/uploads/${g.photo}` : null,
        pct,
        milestone: milestoneOf(pct),
        celebrated: g.celebrated,
        left: Math.max(0, left),
        etaDays: left <= 0 ? 0 : perDay > 0 ? Math.ceil(left / perDay) : null,
        canPurchase: bal >= g.price,
      };
    }

    const words = s.words.map((w) => ({ id: w.id, label: w.label, amount: w.amount, lockRemaining: lockRemaining(w.id) }));
    const tx = all(`${TX_SELECT} WHERE tx.undone_at IS NULL ORDER BY tx.at DESC, tx.id DESC LIMIT 150`).map(txView);

    const out = {
      childName: childName(),
      balance: bal,
      allowance,
      tomorrowAllowance: allowanceFor(addDays(today, 1)),
      today: { day: today, penalty: penaltyOn(today), cap: s.dailyCap ? allowance : null },
      streak: { current: base, todaySlip, next: next ? { days: next.days, amount: next.amount, remaining: next.days - base } : null },
      week,
      goal,
      words,
      gradeLow: s.gradeLow,
      gradeHigh: s.gradeHigh,
      lockMinutes: s.lockMinutes,
      selfReportHalf: s.selfReportHalf,
      streakRules: s.streak,
      allowNegative: s.allowNegative,
      tx,
      serverTime: n.toISOString(),
    };
    if (forParent) {
      out.pending = all(`${TX_SELECT} WHERE tx.objection_status = 'pending' AND tx.undone_at IS NULL ORDER BY tx.objection_at`).map(txView);
      out.selfReports = all(`${TX_SELECT} WHERE tx.kind = 'self' AND ${EFFECTIVE} ORDER BY tx.at DESC LIMIT 10`).map(txView);
      out.settings = s;
      out.parents = parents();
      out.undoSeconds = s.undoSeconds;
    }
    return out;
  }

  const BUCKETS = [
    { key: 'sabah', label: 'Sabah', range: '06:00–12:00', test: (h) => h >= 6 && h < 12 },
    { key: 'ogle', label: 'Öğle', range: '12:00–15:00', test: (h) => h >= 12 && h < 15 },
    { key: 'okul', label: 'Okul sonrası', range: '15:00–18:00', test: (h) => h >= 15 && h < 18 },
    { key: 'aksam', label: 'Akşam', range: '18:00–22:00', test: (h) => h >= 18 && h < 22 },
    { key: 'gece', label: 'Gece', range: '22:00–06:00', test: (h) => h >= 22 || h < 6 },
  ];
  const DAY_LABELS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

  function slipsBetween(a, b) {
    return all(`SELECT * FROM tx WHERE day BETWEEN ? AND ? AND kind IN ${SLIP_KINDS} AND ${EFFECTIVE}`, a, b);
  }

  function report(weekOffset = 0) {
    settle();
    const off = inRange(weekOffset, 0, 52) ? weekOffset : 0;
    const today = dayOf(now());
    const start = meta('start_day');
    const mon = addDays(mondayOf(today), -7 * off);
    const sun = addDays(mon, 6);
    const slips = slipsBetween(mon, sun);
    const lastWeek = slipsBetween(addDays(mon, -7), addDays(mon, -1)).length;

    const days = DAY_LABELS.map((label, i) => {
      const d = addDays(mon, i);
      const count = slips.filter((t) => t.day === d).length;
      const status = d > today ? 'future' : d < start ? 'none' : count ? 'slip' : 'clean';
      return { day: d, label, count, status };
    });

    const byWord = new Map(settings().words.map((w) => [w.label, { label: w.label, count: 0, self: 0 }]));
    for (const t of slips) {
      const w = byWord.get(t.label) || { label: t.label, count: 0, self: 0 };
      w.count += 1;
      if (t.kind === 'self') w.self += 1;
      byWord.set(t.label, w);
    }
    const buckets = BUCKETS.map((b) => ({ key: b.key, label: b.label, range: b.range, count: slips.filter((t) => b.test(hourOf(new Date(t.at)))).length }));
    const peak = buckets.reduce((m, b) => (b.count > (m?.count ?? 0) ? b : m), null);

    const sums = get(
      `SELECT COALESCE(-SUM(CASE WHEN amount < 0 AND kind IN ${PENALTY_KINDS} THEN amount END), 0) AS penalties,
              COALESCE(SUM(CASE WHEN amount > 0 THEN amount END), 0) AS earnings
       FROM tx WHERE day BETWEEN ? AND ? AND ${EFFECTIVE}`, mon, sun);

    return {
      from: mon,
      to: sun,
      weekOffset: off,
      count: slips.length,
      selfCount: slips.filter((t) => t.kind === 'self').length,
      lastWeek,
      penalties: sums.penalties,
      earnings: sums.earnings,
      days,
      words: [...byWord.values()].sort((a, b) => b.count - a.count),
      buckets,
      peak,
      hasEarlier: mon > start,
    };
  }

  // Dakikada bir çağrılır: gün kapanışı ve pazar akşamı haftalık rapor bildirimi.
  function tick() {
    if (!isSetup()) return;
    settle();
    const n = now();
    const today = dayOf(n);
    if (weekday(today) === 6 && minutesOfDay(n) >= 20 * 60) {
      const mon = mondayOf(today);
      if (meta('weekly_sent') !== mon) {
        setMeta('weekly_sent', mon);
        const r = report(0);
        emit({ type: 'weekly', count: r.count, lastWeek: r.lastWeek });
      }
    }
  }

  return {
    // okuma
    isSetup, settings, childName, parents, parentName, balance, summary, report, txById, activeGoal,
    // yazma
    setup, settle, tick, pressWord, selfReport, grade, bonus, undo, object, resolve,
    setGoal, setGoalPhoto, celebrate, purchase, updateSettings, setAllowance,
    // test ve iç kullanım
    meta, setMeta, allowanceFor, penaltyOn,
  };
}

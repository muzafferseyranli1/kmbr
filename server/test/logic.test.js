import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { createAuth, hashPin, pinProblem } from '../auth.js';
import { openDb } from '../db.js';
import { createCore, streakBonus } from '../logic.js';
import { localToDate } from '../time.js';

let clock;
let core;
let auth;
let events;
const setClock = (s) => { clock = new Date(s); };

function fresh(start = '2026-12-01T09:00:00+03:00') {
  setClock(start);
  events = [];
  const db = openDb(':memory:');
  const opts = { now: () => clock, emit: (e) => events.push(e) };
  core = createCore(db, opts);
  auth = createAuth(db, core, opts);
  const parentId = core.setup({ childName: 'Deniz', parentName: 'Anne', pinHash: hashPin('4826') });
  return parentId;
}

const bal = () => core.balance();
const TL = (n) => n * 100;

describe('zaman', () => {
  test('İstanbul 00:01 doğru UTC anına çevrilir', () => {
    assert.equal(localToDate('2026-12-05', 0, 1).toISOString(), '2026-12-04T21:01:00.000Z');
  });
});

describe('günlük harçlık', () => {
  test('kurulum günü harçlık yatar, ertesi gün 00:01\'de yeniden yatar', () => {
    fresh();
    core.settle();
    assert.equal(bal(), TL(200));
    setClock('2026-12-02T00:00:30+03:00');
    core.settle();
    assert.equal(bal(), TL(200), '00:01 olmadan yatmamalı');
    setClock('2026-12-02T00:01:00+03:00');
    core.settle();
    assert.equal(bal(), TL(400));
  });

  test('sunucu kapalı kalsa da kaçan günler eklenir', () => {
    fresh();
    setClock('2026-12-05T10:00:00+03:00');
    core.settle();
    assert.equal(bal(), TL(1000) + TL(50), '5 gün harçlık + 3 temiz gün bonusu');
  });

  test('harçlık değişikliği yarından itibaren geçerli', () => {
    const p = fresh();
    core.setAllowance(TL(150));
    core.settle();
    assert.equal(bal(), TL(200));
    setClock('2026-12-02T08:00:00+03:00');
    core.settle();
    assert.equal(bal(), TL(350));
    assert.ok(p);
  });
});

describe('cezalar', () => {
  test('kelime butonu tutarı keser', () => {
    const p = fresh();
    core.pressWord(p, 'w2');
    assert.equal(bal(), TL(190));
    core.pressWord(p, 'other');
    assert.equal(bal(), TL(180));
  });

  test('günlük ceza harçlığı geçemez', () => {
    const p = fresh();
    setClock('2026-12-03T09:00:00+03:00'); // 3 günlük harçlık = 600 TL
    for (let i = 0; i < 13; i++) core.pressWord(p, 'w1'); // 195 TL
    const r = core.pressWord(p, 'w1'); // kalan 5 TL
    assert.equal(r.cut, TL(5));
    assert.equal(r.capped, 'cap');
    assert.throws(() => core.pressWord(p, 'w3'), { code: 'cap' });
    assert.equal(core.penaltyOn('2026-12-03'), TL(200));
  });

  test('kumbara eksiye düşmez', () => {
    const p = fresh();
    core.updateSettings({ dailyCap: false });
    for (let i = 0; i < 13; i++) core.pressWord(p, 'w1');
    const r = core.pressWord(p, 'w1');
    assert.equal(r.cut, TL(5));
    assert.equal(bal(), 0);
    assert.throws(() => core.pressWord(p, 'w2'), { code: 'balance' });
  });

  test('geri al: süre içinde iade, süre dolunca olmaz', () => {
    const p = fresh();
    const r = core.pressWord(p, 'w2');
    core.undo(p, r.txId);
    assert.equal(bal(), TL(200));
    const r2 = core.pressWord(p, 'w2');
    setClock(new Date(clock.getTime() + 30000));
    assert.throws(() => core.undo(p, r2.txId), { code: 'undo_expired' });
  });

  test('notlar: 50 altı ceza, 70 üstü ödül', () => {
    const p = fresh();
    core.grade(p, 'low', 'Fen 40');
    core.grade(p, 'high');
    assert.equal(bal(), TL(200) - TL(20) + TL(50));
  });
});

describe('kendini yakalama', () => {
  test('yarım ceza keser ve o kelimeyi 10 dk kilitler', () => {
    const p = fresh();
    const r = core.selfReport('w1');
    assert.equal(r.cut, 750);
    assert.equal(bal(), TL(200) - 750);
    assert.throws(() => core.pressWord(p, 'w1'), { code: 'locked' });
    core.pressWord(p, 'w2'); // başka kelime kilitli değil
    setClock(new Date(clock.getTime() + 9 * 60000));
    assert.throws(() => core.pressWord(p, 'w1'), { code: 'locked' });
    setClock(new Date(clock.getTime() + 61000));
    core.pressWord(p, 'w1');
  });

  test('ebeveyn önce bastıysa indirim olmaz', () => {
    const p = fresh();
    core.pressWord(p, 'w3');
    assert.throws(() => core.selfReport('w3'), { code: 'parent_first' });
  });
});

describe('temiz gün serisi', () => {
  test('3 gün +50, 7 gün +100, sonra her 7 günde +100', () => {
    const rules = [{ days: 3, amount: 5000 }, { days: 7, amount: 10000 }];
    assert.equal(streakBonus(3, rules).amount, 5000);
    assert.equal(streakBonus(7, rules).amount, 10000);
    assert.equal(streakBonus(10, rules), null);
    assert.equal(streakBonus(14, rules).amount, 10000);
  });

  test('argo günü seriyi bozar, kendini yakalamak da sayılır', () => {
    fresh();
    core.selfReport('w3'); // 1. gün bozuk
    setClock('2026-12-05T09:00:00+03:00'); // 2,3,4. günler temiz
    const s = core.summary();
    assert.equal(s.streak.current, 3);
    const streakTx = s.tx.filter((t) => t.kind === 'streak');
    assert.equal(streakTx.length, 1);
    assert.equal(streakTx[0].day, '2026-12-04');
    assert.equal(s.streak.next.days, 7);
    assert.equal(s.streak.next.remaining, 4);
    // çocuğun "Nasıl çalışır?" ekranı seri kurallarını özetten okur
    assert.deepEqual(s.streakRules, [{ days: 3, amount: 5000 }, { days: 7, amount: 10000 }]);
    assert.equal(s.allowNegative, false);
  });
});

describe('itiraz', () => {
  test('onaylanan itiraz parayı geri yükler, reddedilen yüklemez', () => {
    const p = fresh();
    const a = core.pressWord(p, 'w2');
    const b = core.pressWord(p, 'w3');
    core.object(a.txId, 'Ben söylemedim');
    core.object(b.txId, 'Makas için dedim');
    assert.throws(() => core.object(a.txId, 'tekrar'), { code: 'already_objected' });
    core.resolve(p, a.txId, true);
    core.resolve(p, b.txId, false);
    assert.equal(bal(), TL(200) - TL(5));
  });

  test('çocuğun kendi bildirimine itiraz edilemez', () => {
    fresh();
    const r = core.selfReport('w2');
    assert.throws(() => core.object(r.txId, 'deneme'), { code: 'not_found' });
  });
});

describe('hedef', () => {
  test('yüzde, kilometre taşı ve hediye alımı', () => {
    const p = fresh();
    setClock('2026-12-04T09:00:00+03:00');
    core.setGoal({ name: 'Parfüm', price: TL(1000) });
    let g = core.summary().goal;
    assert.equal(g.pct, 85); // 800 + 50 seri bonusu
    assert.equal(g.milestone, 75);
    core.celebrate(75);
    assert.equal(core.summary().goal.celebrated, 75);
    assert.throws(() => core.purchase(p), { code: 'not_enough' });
    setClock('2026-12-05T09:00:00+03:00');
    g = core.summary().goal;
    assert.equal(g.canPurchase, true);
    assert.ok(events.some((e) => e.type === 'goal_reached'));
    core.purchase(p);
    assert.equal(core.summary().goal, null);
    assert.equal(bal(), TL(1050) - TL(1000));
  });
});

describe('PIN güvenliği', () => {
  test('kolay PIN kabul edilmez', () => {
    for (const pin of ['1234', '0000', '9876', '1990', '2580', '12a4', '123']) assert.ok(pinProblem(pin), pin);
    assert.equal(pinProblem('4826'), null);
  });

  test('3 yanlışta 5 dk, sonra her yanlışta 30 dk kilit', () => {
    const p = fresh();
    const { deviceToken } = (() => {
      const { code } = auth.createPairingCode(p, { role: 'child' });
      return auth.pair(code);
    })();
    core.updateSettings({ hideParentOnChild: false });
    const dev = () => auth.deviceByToken(deviceToken);
    assert.throws(() => auth.login(dev(), p, '1111'), { code: 'wrong_pin' });
    assert.throws(() => auth.login(dev(), p, '2222'), { code: 'wrong_pin' });
    assert.throws(() => auth.login(dev(), p, '3333'), (e) => e.code === 'locked' && e.extra.lockMinutes === 5);
    assert.throws(() => auth.login(dev(), p, '4826'), { code: 'locked' }, 'kilitliyken doğru PIN de işe yaramaz');
    setClock(new Date(clock.getTime() + 5 * 60000 + 1000));
    assert.throws(() => auth.login(dev(), p, '5555'), (e) => e.code === 'locked' && e.extra.lockMinutes === 30);
    setClock(new Date(clock.getTime() + 30 * 60000 + 1000));
    assert.ok(auth.login(dev(), p, '4826').sessionToken);
    assert.equal(events.filter((e) => e.type === 'pin_fail').length, 4);
  });

  test('çocuğun telefonunda ebeveyn girişi varsayılan olarak kapalı', () => {
    const p = fresh();
    const { code } = auth.createPairingCode(p, { role: 'child' });
    const { deviceToken } = auth.pair(code);
    assert.throws(() => auth.login(auth.deviceByToken(deviceToken), p, '4826'), { code: 'hidden' });
  });

  test('eşleme kodu tek kullanımlık ve süreli', () => {
    const p = fresh();
    const { code } = auth.createPairingCode(p, { role: 'parent', name: 'Baba' });
    const r = auth.pair(code.toLowerCase());
    assert.equal(r.role, 'parent');
    assert.equal(r.needsPin, true);
    assert.throws(() => auth.pair(code), { code: 'bad_code' });
    const second = auth.createPairingCode(p, { role: 'child' });
    setClock(new Date(clock.getTime() + 16 * 60000));
    assert.throws(() => auth.pair(second.code), { code: 'bad_code' });
  });
});

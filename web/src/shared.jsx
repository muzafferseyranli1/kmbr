import { useEffect, useState } from 'preact/hooks';
import { enablePush, pushStatus } from './api.js';
import { TL, dayLabel, timeOf } from './format.js';
import { Bell, Download, Flame, Gift } from './icons.jsx';
import { useInstallPrompt } from './ui.jsx';

// ---------- bildirim izni ----------
export function usePushState(vapidKey) {
  const [status, setStatus] = useState('unknown');
  const [error, setError] = useState('');
  useEffect(() => {
    pushStatus().then(setStatus).catch(() => setStatus('unsupported'));
  }, []);
  const enable = async () => {
    setError('');
    try {
      await enablePush(vapidKey);
      setStatus('on');
    } catch (e) {
      setError(e.message);
      setStatus(await pushStatus().catch(() => 'unsupported'));
    }
  };
  return { status, enable, error };
}

/** Bildirim kapalıysa açma kartı; açıksa hiçbir şey göstermez. */
export function PushCard({ vapidKey, text }) {
  const { status, enable, error } = usePushState(vapidKey);
  if (status === 'on' || status === 'unknown') return null;
  return (
    <div class="card" style={{ background: 'var(--blue-soft)' }}>
      <div class="row" style={{ alignItems: 'flex-start' }}>
        <span style={{ color: 'var(--blue)' }}><Bell size={26} /></span>
        <div class="grow stack" style={{ gap: '4px' }}>
          <span class="h3" style={{ color: 'var(--blue-dark)' }}>Bildirimleri aç</span>
          <span class="small" style={{ color: 'var(--blue-dark)' }}>{text}</span>
        </div>
      </div>
      {status === 'unsupported' ? (
        <p class="small">Bu tarayıcı bildirim desteklemiyor. Android'de Chrome ile açıp ana ekrana ekle.</p>
      ) : status === 'denied' ? (
        <p class="small">Bildirim izni engellenmiş. Telefonun Ayarlar › Uygulamalar › Chrome › Bildirimler bölümünden izin ver.</p>
      ) : (
        <button class="btn blue small" onClick={enable}>Bildirimleri aç</button>
      )}
      {error && <p class="error">{error}</p>}
    </div>
  );
}

export function InstallCard() {
  const install = useInstallPrompt();
  if (!install) return null;
  return (
    <button class="card row" style={{ border: 0, textAlign: 'left' }} onClick={install}>
      <span style={{ color: 'var(--green)' }}><Download size={26} /></span>
      <span class="grow stack" style={{ gap: '2px' }}>
        <span class="h3">Ana ekrana ekle</span>
        <span class="small">Uygulama gibi açılsın, bildirimler daha güvenilir gelsin.</span>
      </span>
    </button>
  );
}

// ---------- işlem satırı ----------
const ICONS = {
  allowance: { ico: '₺', cls: 'plus' },
  word: { ico: '!', cls: 'minus' },
  grade_low: { ico: '✎', cls: 'minus' },
  self: { ico: '✋', cls: 'self' },
  grade_high: { ico: '★', cls: 'plus' },
  bonus: { ico: '+', cls: 'plus' },
  streak: { ico: <Flame size={20} />, cls: 'self' },
  purchase: { ico: <Gift size={20} />, cls: 'plus' },
};

function who(tx, view, childName) {
  if (tx.actor === 'system') return 'Otomatik';
  if (tx.actor === 'child') return view === 'child' ? 'Kendin söyledin' : `${childName || 'Çocuk'} kendisi söyledi`;
  return tx.parentName || 'Ebeveyn';
}

export function TxRow({ tx, view = 'child', childName, onObject, showDay, today }) {
  const k = ICONS[tx.kind] || { ico: '•', cls: tx.amount < 0 ? 'minus' : 'plus' };
  const refunded = tx.objection === 'approved';
  const changed = tx.base != null && tx.base !== tx.amount && tx.kind !== 'self';
  return (
    <div class="list-row">
      <div class={`tx-ico ${k.cls}`}>{k.ico}</div>
      <div class="grow stack" style={{ gap: '3px' }}>
        <span class="h3" style={{ fontSize: '15px', overflowWrap: 'anywhere' }}>{tx.label}</span>
        <span class="tiny">
          {showDay && today ? `${dayLabel(tx.day, today)} ` : ''}
          {timeOf(tx.at)} · {who(tx, view, childName)}
          {changed && ` · ${TL(-tx.base)} yerine (günlük sınır)`}
        </span>
        {tx.objection === 'pending' && <span><span class="pill blue">İtiraz bekliyor</span></span>}
        {tx.objection === 'approved' && <span><span class="pill green">İtiraz kabul edildi · iade</span></span>}
        {tx.objection === 'rejected' && <span><span class="pill grey">İtiraz reddedildi</span></span>}
        {tx.canObject && onObject && (
          <span>
            <button class="link-btn" onClick={() => onObject(tx)}>Haksız mı? İtiraz et</button>
          </span>
        )}
      </div>
      <span class={`amount-col ${tx.amount < 0 ? 'minus' : 'plus'}${refunded ? ' strike' : ''}`}>{TL(tx.amount, { sign: true })}</span>
    </div>
  );
}

/** İşlemleri günlere göre gruplar: [{day, items}] */
export function groupByDay(list) {
  const out = [];
  for (const t of list) {
    const last = out[out.length - 1];
    if (last && last.day === t.day) last.items.push(t);
    else out.push({ day: t.day, items: [t] });
  }
  return out;
}

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { post, put } from './api.js';
import { TL, dayLabel, initial, mmss, parseTL, timeOf, tl } from './format.js';
import { ChatAlert, Chart, Check, Gift, Grid, Lock, Logout, Pencil, Plus, Sliders } from './icons.jsx';
import { useElapsed, useLive } from './live.js';
import { Report } from './report.jsx';
import { Settings } from './settings.jsx';
import { PushCard, TxRow, groupByDay } from './shared.jsx';
import { AlertBanner, Bar, Sheet, Spinner, ToastHost, useToast } from './ui.jsx';

const TABS = [
  { key: 'buttons', label: 'Butonlar', Icon: Grid },
  { key: 'activity', label: 'Hareketler', Icon: ChatAlert },
  { key: 'report', label: 'Rapor', Icon: Chart },
  { key: 'settings', label: 'Ayarlar', Icon: Sliders },
];

export function ParentApp({ state, onLogout }) {
  const [tab, setTab] = useState('buttons');
  const [alert, setAlert] = useState(null);
  const onAlert = useCallback((ev) => {
    if (ev.kind === 'security' && navigator.vibrate) navigator.vibrate([200, 100, 200]);
    setAlert({ ...ev, key: Date.now() });
  }, []);
  const closeAlert = useCallback(() => setAlert(null), []);
  const live = useLive({ onAlert });
  const { data } = live;

  useEffect(() => window.scrollTo(0, 0), [tab]);

  if (!data) {
    return (
      <div class="app">
        {live.error ? (
          <div class="screen center" style={{ gap: '16px' }}>
            <h1 class="h1">Bağlanılamadı</h1>
            <p class="sub">{live.error.message}</p>
            <button class="btn green" onClick={live.reload}>Tekrar dene</button>
          </div>
        ) : (
          <Spinner />
        )}
      </div>
    );
  }

  const me = data.me || state.session;
  const props = { data, me, state, reload: live.reload, fetchedAt: live.fetchedAt, onLogout, setTab };
  return (
    <ToastHost hasNav>
      <div class="app">
        {tab === 'buttons' && <Buttons {...props} />}
        {tab === 'activity' && <Activity {...props} />}
        {tab === 'report' && <Report {...props} />}
        {tab === 'settings' && <Settings {...props} />}
      </div>
      <nav class="bottom-nav" aria-label="Bölümler">
        {TABS.map(({ key, label, Icon }) => (
          <button aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>
            <Icon size={24} />
            {label}
            {key === 'activity' && data.pending.length > 0 && <span class="badge">{data.pending.length}</span>}
          </button>
        ))}
      </nav>
      <AlertBanner alert={alert} onClose={closeAlert} />
    </ToastHost>
  );
}

// ---------- butonlar ----------
function Buttons({ data, me, state, reload, fetchedAt, onLogout }) {
  const toast = useToast();
  const elapsed = useElapsed(fetchedAt);
  const [busy, setBusy] = useState(null);
  const [bonusOpen, setBonusOpen] = useState(false);
  const last = useRef(0);
  const today = data.today;
  const capPct = today.cap ? (today.penalty * 100) / today.cap : 0;

  const undo = async (txId) => {
    try {
      await post(`/tx/${txId}/undo`);
      toast('Geri alındı');
    } catch (e) {
      toast(e.message);
    }
    reload();
  };

  async function act(key, path, body, describe) {
    if (busy || Date.now() - last.current < 700) return;
    last.current = Date.now();
    setBusy(key);
    try {
      const r = await post(path, body);
      if (navigator.vibrate) navigator.vibrate(40);
      toast({ text: describe(r), action: 'Geri al', onAction: () => undo(r.txId), duration: data.undoSeconds * 1000 });
      reload();
    } catch (e) {
      toast(e.message);
      reload();
    } finally {
      setBusy(null);
    }
  }

  const capNote = (r) => (r.capped === 'cap' ? ' (günlük sınır)' : r.capped === 'balance' ? ' (kumbarada kalan)' : '');
  const locks = data.words.filter((w) => w.lockRemaining - elapsed > 0);

  return (
    <div class="screen with-nav">
      <div class="row">
        <div class="avatar">{initial(me?.parentName)}</div>
        <div class="grow">
          <div class="h2">Merhaba {me?.parentName}</div>
          <div class="small">{data.childName} için ceza ve ödül</div>
        </div>
        <button class="icon-btn" aria-label="Çıkış yap" onClick={onLogout}><Logout /></button>
      </div>

      <PushCard vapidKey={state.vapidKey} text="Çocuğun kendini yakaladığında, itiraz ettiğinde ve yanlış PIN denendiğinde haber al." />

      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="small">{data.childName}'in kumbarası</div>
            <div style={{ fontSize: '30px', fontWeight: 900, lineHeight: 1.1 }}>{TL(data.balance)}</div>
          </div>
          {data.goal && (
            <div class="stack" style={{ gap: '2px', alignItems: 'flex-end', maxWidth: '50%' }}>
              <span class="pill green"><Gift size={14} /> %{data.goal.pct}</span>
              <span class="tiny" style={{ textAlign: 'right', overflowWrap: 'anywhere' }}>{data.goal.name}</span>
            </div>
          )}
        </div>
        {today.cap != null && (
          <div class="stack" style={{ gap: '6px' }}>
            <div class="row small" style={{ justifyContent: 'space-between' }}>
              <span>Bugünkü kesinti</span>
              <span><b class="minus">{TL(today.penalty)}</b> / {TL(today.cap)}</span>
            </div>
            <Bar pct={capPct} tone="red" thin />
          </div>
        )}
      </div>

      {locks.map((w) => (
        <div class="notice orange" role="status">
          <Lock size={20} />
          <span>{data.childName} "{w.label}" dediğini kendisi söyledi ve yarım cezayı ödedi. <b>{mmss(w.lockRemaining - elapsed)}</b> boyunca bu kelime için ceza verilemez.</span>
        </div>
      ))}

      <span class="label">Argo</span>
      <div class="grid2">
        {data.words.map((w) => {
          const rem = w.lockRemaining - elapsed;
          const locked = rem > 0;
          return (
            <button
              class={`tile${locked ? ' locked' : ''}${busy === w.id ? ' busy' : ''}`}
              disabled={locked}
              aria-label={locked ? `${w.label}, ${mmss(rem)} kilitli` : `${w.label}, eksi ${tl(w.amount)} lira`}
              onClick={() => act(w.id, '/press', { wordId: w.id }, (r) => `${w.label}: −${TL(r.cut)}${capNote(r)}`)}
            >
              <span class="name">{w.label}</span>
              {locked ? <span class="amt row" style={{ gap: '4px' }}><Lock size={14} width={2.5} />{mmss(rem)}</span> : <span class="amt">−{TL(w.amount)}</span>}
            </button>
          );
        })}
      </div>

      <span class="label">Okul</span>
      <div class="grid2">
        <button class={`tile${busy === 'low' ? ' busy' : ''}`} onClick={() => act('low', '/grade', { which: 'low' }, (r) => `${data.gradeLow.label}: −${TL(r.cut)}${capNote(r)}`)}>
          <span class="name" style={{ fontSize: '18px', textAlign: 'center' }}>{data.gradeLow.label}</span>
          <span class="amt">−{TL(data.gradeLow.amount)}</span>
        </button>
        <button class={`tile good${busy === 'high' ? ' busy' : ''}`} onClick={() => act('high', '/grade', { which: 'high' }, (r) => `${data.gradeHigh.label}: +${TL(r.cut)}`)}>
          <span class="name" style={{ fontSize: '18px', textAlign: 'center' }}>{data.gradeHigh.label}</span>
          <span class="amt">+{TL(data.gradeHigh.amount)}</span>
        </button>
      </div>

      <button class="btn green block" onClick={() => setBonusOpen(true)}>
        <Plus size={22} /> Bonus ver
      </button>

      <BonusSheet
        open={bonusOpen}
        onClose={() => setBonusOpen(false)}
        onGive={(amount, reason) => {
          setBonusOpen(false);
          act('bonus', '/bonus', { amount, reason }, (r) => `Bonus: +${TL(r.cut)}`);
        }}
      />
    </div>
  );
}

const BONUS_CHIPS = [1000, 2500, 5000, 10000];
const BONUS_REASONS = ['Ödevini yaptı', 'Yardım etti', 'Güzel konuştu', 'Kardeşine iyi davrandı'];

function BonusSheet({ open, onClose, onGive }) {
  const [amount, setAmount] = useState('25');
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (open) {
      setAmount('25');
      setReason('');
    }
  }, [open]);
  const value = parseTL(amount);
  return (
    <Sheet open={open} onClose={onClose} title="Bonus ver">
      <div class="row" style={{ flexWrap: 'wrap', gap: '8px' }}>
        {BONUS_CHIPS.map((k) => (
          <button class="chip" aria-pressed={value === k ? 'true' : 'false'} onClick={() => setAmount(tl(k))}>+{TL(k)}</button>
        ))}
      </div>
      <div class="field">
        <label for="bamount">Tutar (TL)</label>
        <input id="bamount" class="input" inputmode="decimal" value={amount} onInput={(e) => setAmount(e.currentTarget.value)} />
      </div>
      <div class="field">
        <label for="breason">Neden? (çocuk görür)</label>
        <input id="breason" class="input" maxLength={60} value={reason} onInput={(e) => setReason(e.currentTarget.value)} placeholder="ör. Ödevini kendi yaptı" />
        <div class="row" style={{ flexWrap: 'wrap', gap: '8px' }}>
          {BONUS_REASONS.map((r) => <button class="chip" aria-pressed={reason === r ? 'true' : 'false'} onClick={() => setReason(r)}>{r}</button>)}
        </div>
      </div>
      <button class="btn green block" disabled={value < 100 || value > 100000} onClick={() => onGive(value, reason)}>
        +{TL(value)} ver
      </button>
    </Sheet>
  );
}

// ---------- hareketler: hedef, itirazlar, geçmiş ----------
function Activity({ data, reload }) {
  const toast = useToast();
  const [goalOpen, setGoalOpen] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const [limit, setLimit] = useState(40);
  const g = data.goal;

  async function resolve(tx, approve) {
    setBusy(tx.id);
    try {
      await post(`/tx/${tx.id}/resolve`, { approve });
      toast(approve ? `İtiraz onaylandı, ${TL(-tx.amount)} iade edildi` : 'İtiraz reddedildi');
    } catch (e) {
      toast(e.message);
    }
    setBusy(null);
    reload();
  }

  async function purchase() {
    try {
      await post('/goal/purchase');
      toast('Hediye alındı olarak işaretlendi');
    } catch (e) {
      toast(e.message);
    }
    setBuyOpen(false);
    reload();
  }

  const groups = groupByDay(data.tx.slice(0, limit));
  return (
    <div class="screen with-nav">
      <h1 class="h1">Hareketler</h1>

      <div class="card">
        <div class="row">
          <div class="goal-thumb" style={{ background: 'var(--green-soft)' }}>
            {g?.photo ? <img src={g.photo} alt="" /> : <Gift size={28} />}
          </div>
          <div class="grow">
            <div class="small">{data.childName}'in hedefi</div>
            {g ? (
              <>
                <div class="h3" style={{ overflowWrap: 'anywhere' }}>{g.name}</div>
                <div class="small">{TL(g.price)} · %{g.pct}{g.left > 0 ? ` · ${TL(g.left)} kaldı` : ''}{g.etaDays ? ` · ~${g.etaDays} gün` : ''}</div>
              </>
            ) : (
              <div class="h3">Henüz hedef yok</div>
            )}
          </div>
          {g && <button class="icon-btn" style={{ background: 'var(--bg)' }} aria-label="Hedefi düzenle" onClick={() => setGoalOpen(true)}><Pencil /></button>}
        </div>
        {g && <Bar pct={g.pct} />}
        {g?.canPurchase && (
          <button class="btn green block" onClick={() => setBuyOpen(true)}>
            <Gift size={22} /> Hediye alındı
          </button>
        )}
        {!g && <p class="small">{data.childName} kendi telefonundan bir hedef (ör. parfüm, oyuncak) girdiğinde burada görünecek.</p>}
      </div>

      <span class="label">Bekleyen itirazlar{data.pending.length ? ` (${data.pending.length})` : ''}</span>
      {data.pending.length === 0 && <div class="card"><p class="small">Bekleyen itiraz yok.</p></div>}
      {data.pending.map((t) => (
        <div class="card">
          <div class="row">
            <div class="grow">
              <div class="h3">{t.label}</div>
              <div class="tiny">{dayLabel(t.day, data.today.day)} {timeOf(t.at)} · {t.parentName || 'Ebeveyn'} bastı</div>
            </div>
            <span class="amount-col minus">{TL(t.amount, { sign: true })}</span>
          </div>
          <div class="notice blue">
            <ChatAlert size={20} />
            <span>"{t.objectionReason}"</span>
          </div>
          <div class="grid2">
            <button class="btn white small" disabled={busy === t.id} onClick={() => resolve(t, false)}>Reddet</button>
            <button class="btn green small" disabled={busy === t.id} onClick={() => resolve(t, true)}><Check size={18} /> İade et</button>
          </div>
        </div>
      ))}

      <span class="label">Geçmiş</span>
      {groups.length === 0 && <div class="card"><p class="small">Henüz hareket yok.</p></div>}
      {groups.map((gr) => (
        <div class="stack" style={{ gap: '6px' }}>
          <span class="tiny" style={{ fontWeight: 900 }}>{dayLabel(gr.day, data.today.day)}</span>
          <div class="card tight">
            {gr.items.map((t) => <TxRow tx={t} view="parent" childName={data.childName} />)}
          </div>
        </div>
      ))}
      {data.tx.length > limit && <button class="btn white" onClick={() => setLimit((l) => l + 60)}>Daha fazla göster</button>}

      <GoalSheet open={goalOpen} goal={g} onClose={() => setGoalOpen(false)} onSaved={() => { setGoalOpen(false); toast('Hedef güncellendi'); reload(); }} />
      <Sheet open={buyOpen} onClose={() => setBuyOpen(false)} title="Hediye alındı mı?">
        {g && (
          <>
            <p class="sub" style={{ lineHeight: 1.5 }}>"{g.name}" alındıysa kumbaradan <b class="minus">{TL(g.price)}</b> düşülecek. {data.childName} yeni bir hedef belirleyebilir.</p>
            <button class="btn green block" onClick={purchase}>Evet, alındı</button>
            <button class="btn ghost" onClick={() => setBuyOpen(false)}>Vazgeç</button>
          </>
        )}
      </Sheet>
    </div>
  );
}

function GoalSheet({ open, goal, onClose, onSaved }) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (open && goal) {
      setName(goal.name);
      setPrice(tl(goal.price));
      setError('');
    }
  }, [open, goal?.id]);
  async function save() {
    try {
      await put('/goal', { name, price: parseTL(price) });
      onSaved();
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Hedefi düzenle">
      <div class="field">
        <label for="pgname">Hedef</label>
        <input id="pgname" class="input" maxLength={40} value={name} onInput={(e) => setName(e.currentTarget.value)} />
      </div>
      <div class="field">
        <label for="pgprice">Gerçek fiyatı (TL)</label>
        <input id="pgprice" class="input" inputmode="decimal" value={price} onInput={(e) => setPrice(e.currentTarget.value)} />
      </div>
      {error && <p class="error">{error}</p>}
      <button class="btn green block" disabled={!name.trim() || parseTL(price) <= 0} onClick={save}>Kaydet</button>
    </Sheet>
  );
}

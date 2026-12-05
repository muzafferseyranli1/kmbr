import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api, post, put, shrinkImage } from './api.js';
import { SHORT_DAYS, TL, dayLabel, parseTL, tl } from './format.js';
import { Camera, Check, Flame, Gift, Lock, Pencil, Star } from './icons.jsx';
import { ChildHelp, helpSeen } from './help.jsx';
import { useElapsed, useLive } from './live.js';
import { InstallCard, PushCard, TxRow, groupByDay } from './shared.jsx';
import { AlertBanner, Confetti, Sheet, Spinner, ToastHost, TopBar, useNav, useToast } from './ui.jsx';

const MEDALS = { 25: 'Çeyrek Yol', 50: 'Yarı Yol', 75: 'Son Düzlük', 100: 'Hedef Avcısı' };

export function ChildApp({ state, onParentLogin }) {
  const [alert, setAlert] = useState(null);
  const onAlert = useCallback((ev) => {
    if (ev.kind === 'penalty' && navigator.vibrate) navigator.vibrate([250, 120, 250]);
    setAlert({ ...ev, key: Date.now() });
  }, []);
  const closeAlert = useCallback(() => setAlert(null), []);
  const live = useLive({ onAlert });
  const nav = useNav('home');
  const { data } = live;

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

  const g = data.goal;
  const celebrate = nav.current.name === 'home' && g && g.milestone > g.celebrated;
  const screens = {
    home: <ChildHome data={data} state={state} nav={nav} onParentLogin={onParentLogin} />,
    self: <SelfReport data={data} nav={nav} reload={live.reload} />,
    goal: <GoalEdit data={data} nav={nav} reload={live.reload} />,
    history: <History data={data} nav={nav} reload={live.reload} />,
    help: <ChildHelp data={data} nav={nav} />,
  };

  return (
    <ToastHost>
      <div class="app">{screens[nav.current.name] || screens.home}</div>
      <AlertBanner alert={alert} onClose={closeAlert} />
      {celebrate && (
        <Celebration
          key={g.milestone}
          goal={g}
          onClose={async () => {
            await post('/goal/celebrated', { milestone: g.milestone }).catch(() => {});
            live.reload();
          }}
        />
      )}
    </ToastHost>
  );
}

// ---------- ana ekran ----------
function ChildHome({ data, state, nav, onParentLogin }) {
  const g = data.goal;
  const today = data.today.day;
  const streak = data.streak;
  return (
    <div class="screen">
      <div class="row">
        <div class="grow">
          <h1 class="h1">Merhaba {data.childName}!</h1>
          <span class="sub">{new Date(`${today}T12:00:00Z`).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</span>
        </div>
        <span class="streak-pill" aria-label={`${streak.current} günlük temiz seri`}>
          <Flame size={22} />
          {streak.current}
        </span>
      </div>

      {!helpSeen() && (
        <button class="card row help-intro" onClick={() => nav.push('help')}>
          <span class="help-ico gold" style={{ fontSize: '22px' }}>?</span>
          <span class="grow stack" style={{ gap: '2px', textAlign: 'left' }}>
            <span class="h3">Kumbara nasıl çalışır?</span>
            <span class="small">Paranın nasıl arttığını ve azaldığını 1 dakikada öğren.</span>
          </span>
        </button>
      )}
      <PushCard vapidKey={state.vapidKey} text="Annen ya da baban ceza ya da bonus verdiğinde hemen haber al." />
      <InstallCard />

      <div class="hero rise">
        <div class="row" style={{ alignItems: 'flex-start' }}>
          <div class="grow">
            <div class="sub" style={{ color: 'rgba(255,255,255,.85)' }}>Kumbaram</div>
            <div class="amount">{TL(data.balance)}</div>
          </div>
          <button class="goal-thumb" onClick={() => nav.push('goal')} aria-label={g ? 'Hedefimi düzenle' : 'Hedef belirle'}>
            {g?.photo ? <img src={g.photo} alt="" /> : (
              <>
                <Gift size={26} />
                {g ? 'Hedef' : 'Ekle'}
              </>
            )}
          </button>
        </div>
        {g ? (
          <>
            <div class="row" style={{ justifyContent: 'space-between', fontWeight: 900 }}>
              <span style={{ overflowWrap: 'anywhere' }}>{g.name}</span>
              <span>%{g.pct}</span>
            </div>
            <div class="track" role="progressbar" aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Hedefe ilerleme">
              <div class="fill" style={{ width: `${g.pct}%` }} />
              {[25, 50, 75, 100].map((m) => (
                <span class={`dot${g.pct >= m ? ' on' : ''}`} style={{ left: m === 100 ? 'calc(100% - 12px)' : `${m}%` }}>
                  {g.pct >= m && <Star size={12} color="var(--gold-text)" />}
                </span>
              ))}
            </div>
            <div class="small" style={{ color: 'rgba(255,255,255,.9)' }}>
              {g.left > 0
                ? <>Hedefe <b>{TL(g.left)}</b> kaldı{g.etaDays ? <> · bu hızla <b>{g.etaDays} gün</b></> : ''}</>
                : <>Hedefe ulaştın! Annen ya da baban hediyeni aldığında buradan düşecek.</>}
            </div>
          </>
        ) : (
          <button class="btn white" onClick={() => nav.push('goal')}>
            <Gift size={22} /> Bir hedef belirle
          </button>
        )}
        <div class="tiny" style={{ color: 'rgba(255,255,255,.85)' }}>Her gece 00:01'de +{TL(data.tomorrowAllowance)} harçlık eklenir.</div>
      </div>

      <div class="card">
        <div class="row">
          <Flame size={30} />
          <div class="grow">
            <div class="h3">{streak.current > 0 ? `${streak.current} gün temiz seri` : streak.todaySlip ? 'Seri bugün bozuldu' : 'Bugün temiz kal, seri başlasın'}</div>
            {streak.next && <div class="small">{streak.next.remaining} gün daha temiz kalırsan <b class="plus">+{TL(streak.next.amount)}</b> bonus</div>}
          </div>
        </div>
        <div class="week">
          {data.week.map((d, i) => (
            <div class={`d ${d.status}`}>
              <div class="c" aria-label={`${SHORT_DAYS[i]}: ${{ clean: 'temiz', slip: 'argo vardı', today: 'bugün', future: 'gelecek', none: '' }[d.status]}`}>
                {d.status === 'clean' && <Check size={16} />}
                {d.status === 'slip' && '!'}
                {d.status === 'today' && <Flame size={18} />}
              </div>
              {SHORT_DAYS[i]}
            </div>
          ))}
        </div>
        {data.today.penalty > 0 && <div class="small">Bugün kesilen: <b class="minus">{TL(data.today.penalty)}</b>{data.today.cap ? ` (en fazla ${TL(data.today.cap)})` : ''}</div>}
      </div>

      <div class="card tight">
        <div class="row" style={{ padding: '10px 0 2px' }}>
          <span class="h3 grow">Son hareketler</span>
          <button class="link-btn" onClick={() => nav.push('history')}>Tümünü gör</button>
        </div>
        {data.tx.length === 0 && <p class="small" style={{ padding: '8px 0 12px' }}>Henüz hareket yok. İlk harçlık bu gece 00:01'de gelecek.</p>}
        {data.tx.slice(0, 3).map((t) => <TxRow tx={t} showDay today={today} />)}
      </div>

      <button class="report-btn" onClick={() => nav.push('self')}>
        ✋ Ağzımdan kaçtı, kendim söylüyorum
      </button>
      {data.selfReportHalf && <p class="small" style={{ textAlign: 'center', marginTop: '-4px' }}>Kendin söylersen cezanın yarısını ödersin.</p>}

      <button class="btn ghost" onClick={() => nav.push('help')}>
        <span class="help-ico gold" style={{ width: '28px', height: '28px', fontSize: '16px' }}>?</span> Nasıl çalışır?
      </button>

      {onParentLogin && (
        <button class="btn ghost push-bottom" onClick={onParentLogin}>
          <Lock size={18} /> Ebeveyn girişi
        </button>
      )}
    </div>
  );
}

// ---------- kendini yakalama ----------
function SelfReport({ data, nav, reload }) {
  const [wordId, setWordId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const half = data.selfReportHalf;

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const r = await post('/self', { wordId });
      setDone({ ...r, label: data.words.find((w) => w.id === wordId)?.label });
      reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div class="screen" style={{ alignItems: 'center', textAlign: 'center', gap: '18px', paddingTop: 'calc(48px + var(--safe-top))' }}>
        <div class="pulse" style={{ width: '110px', height: '110px', borderRadius: '50%', background: 'var(--orange-soft)', color: 'var(--orange)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Check size={60} />
        </div>
        <h1 class="h1">Dürüst olduğun için teşekkürler!</h1>
        <div class="card" style={{ width: '100%' }}>
          <div class="row" style={{ justifyContent: 'space-between' }}>
            <span class="h3">{done.label}</span>
            <span class="amount-col minus" style={{ fontSize: '22px' }}>−{TL(done.cut)}</span>
          </div>
          {half && done.full !== done.cut && <div class="small">Annen ya da baban bassaydı <span class="strike">{TL(done.full)}</span> kesilecekti.</div>}
          {done.capped && <div class="small">Günlük sınır yüzünden daha az kesildi.</div>}
        </div>
        {done.lockMinutes > 0 && (
          <div class="notice green" style={{ textAlign: 'left' }}>
            <Lock size={20} />
            <span>{done.lockMinutes} dakika boyunca "{done.label}" için annen ya da baban ceza veremez.</span>
          </div>
        )}
        <button class="btn green block push-bottom" onClick={nav.back}>Tamam</button>
      </div>
    );
  }

  return (
    <div class="screen">
      <TopBar title="Kendini yakala" onBack={nav.back} />
      <div class="notice orange">
        <span style={{ fontSize: '20px' }}>✋</span>
        <span>
          Ağzından kaçtıysa kendin söyle.{' '}
          {half ? 'Cezanın yarısını ödersin' : 'Ceza aynı kalır ama dürüstlüğün kayda geçer'}
          {data.lockMinutes > 0 ? ` ve ${data.lockMinutes} dakika boyunca o kelime için sana ceza verilemez.` : '.'}
        </span>
      </div>
      <h2 class="h2">Hangi kelime?</h2>
      <div class="stack">
        {data.words.map((w) => {
          const cut = half ? Math.round(w.amount / 2) : w.amount;
          return (
            <button class="word-opt" aria-pressed={wordId === w.id ? 'true' : 'false'} onClick={() => setWordId(w.id)}>
              <span class="radio" />
              <span class="grow h3" style={{ fontSize: '19px' }}>{w.label}</span>
              <span class="stack" style={{ gap: 0, alignItems: 'flex-end' }}>
                {half && <span class="tiny strike">−{tl(w.amount)} TL</span>}
                <span class="amount-col minus">−{TL(cut)}</span>
              </span>
            </button>
          );
        })}
      </div>
      {error && (
        <div class="notice red" role="alert">
          <span>{error}</span>
        </div>
      )}
      <button class="btn orange block push-bottom" disabled={!wordId || busy} onClick={submit}>
        {busy ? 'Gönderiliyor…' : 'Söyledim, cezamı öderim'}
      </button>
    </div>
  );
}

// ---------- hedef ----------
const GOAL_IDEAS = ['Parfüm', 'Oyuncak', 'Kulaklık', 'Lego', 'Kitap', 'Ayakkabı'];

function GoalEdit({ data, nav, reload }) {
  const g = data.goal;
  const toast = useToast();
  const [name, setName] = useState(g?.name || '');
  const [price, setPrice] = useState(g ? tl(g.price) : '');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);
  const input = useRef();

  async function save() {
    setBusy(true);
    setError('');
    try {
      await put('/goal', { name, price: parseTL(price) });
      if (file) {
        const blob = await shrinkImage(file, 1024);
        await api('POST', '/goal/photo', undefined, { blob });
      }
      reload();
      toast('Hedefin kaydedildi');
      nav.back();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const photo = preview || g?.photo;
  return (
    <div class="screen">
      <TopBar title="Hedefim" onBack={nav.back} />
      <button class="photo-box" onClick={() => input.current.click()}>
        {photo && <img src={photo} alt="Hedef fotoğrafı" />}
        {!photo && (
          <>
            <Camera size={34} />
            Fotoğraf ekle
          </>
        )}
        {photo && (
          <span class="pill grey" style={{ position: 'absolute', right: '10px', bottom: '10px', background: '#fff' }}>
            <Pencil size={14} /> Değiştir
          </span>
        )}
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => setFile(e.currentTarget.files?.[0] || null)} />
      <div class="field">
        <label for="gname">Ne almak istiyorsun?</label>
        <input id="gname" class="input" maxLength={40} value={name} onInput={(e) => setName(e.currentTarget.value)} placeholder="ör. Parfüm" />
        <div class="row" style={{ flexWrap: 'wrap', gap: '8px' }}>
          {GOAL_IDEAS.map((n) => <button type="button" class="chip" aria-pressed={name === n ? 'true' : 'false'} onClick={() => setName(n)}>{n}</button>)}
        </div>
      </div>
      <div class="field">
        <label for="gprice">Fiyatı (TL)</label>
        <input id="gprice" class="input" inputmode="decimal" value={price} onInput={(e) => setPrice(e.currentTarget.value)} placeholder="ör. 1500" />
        {parseTL(price) > 0 && data.allowance > 0 && (
          <p class="small">Hiç ceza almazsan yaklaşık {Math.max(1, Math.ceil(Math.max(0, parseTL(price) - data.balance) / data.allowance))} günde biriktirirsin.</p>
        )}
      </div>
      <p class="small">Annen ve baban hedefini görebilir. Hedefe ulaşınca hediyeni onlar alır ve tutar kumbaradan düşer.</p>
      {error && <p class="error" role="alert">{error}</p>}
      <button class="btn green block push-bottom" disabled={busy || !name.trim() || parseTL(price) <= 0} onClick={save}>
        {busy ? 'Kaydediliyor…' : 'Hedefi kaydet'}
      </button>
    </div>
  );
}

// ---------- geçmiş ve itiraz ----------
const OBJECTION_REASONS = ['Ben söylemedim', 'Yanlış kelimeye basıldı', 'Kendim söylemiştim', 'Notum yanlış girildi'];

function History({ data, nav, reload }) {
  const [filter, setFilter] = useState('all');
  const [target, setTarget] = useState(null);
  const list = data.tx.filter((t) => (filter === 'all' ? true : filter === 'minus' ? t.amount < 0 : t.amount > 0));
  const groups = groupByDay(list);
  return (
    <div class="screen">
      <TopBar title="Geçmiş" onBack={nav.back} />
      <div class="row" style={{ gap: '8px' }}>
        {[['all', 'Tümü'], ['minus', 'Kesintiler'], ['plus', 'Kazançlar']].map(([k, l]) => (
          <button class="chip" aria-pressed={filter === k ? 'true' : 'false'} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      {groups.length === 0 && <p class="sub" style={{ textAlign: 'center', padding: '30px 0' }}>Burada henüz bir şey yok.</p>}
      {groups.map((gr) => (
        <div class="stack" style={{ gap: '6px' }}>
          <span class="label">{dayLabel(gr.day, data.today.day)}</span>
          <div class="card tight">
            {gr.items.map((t) => <TxRow tx={t} onObject={setTarget} />)}
          </div>
        </div>
      ))}
      <ObjectionSheet tx={target} onClose={() => setTarget(null)} onDone={reload} />
    </div>
  );
}

function ObjectionSheet({ tx, onClose, onDone }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setReason('');
    setError('');
  }, [tx?.id]);
  async function send() {
    setBusy(true);
    setError('');
    try {
      await post(`/tx/${tx.id}/objection`, { reason });
      toast('İtirazın annene ve babana gönderildi');
      onDone();
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open={!!tx} onClose={onClose} title="İtiraz et">
      {tx && (
        <>
          <div class="row">
            <span class="h3 grow">{tx.label}</span>
            <span class="amount-col minus">{TL(tx.amount, { sign: true })}</span>
          </div>
          <p class="small">Neden haksız olduğunu yaz. Annen ya da baban onaylarsa para geri gelir.</p>
          <div class="row" style={{ flexWrap: 'wrap', gap: '8px' }}>
            {OBJECTION_REASONS.map((r) => <button class="chip" aria-pressed={reason === r ? 'true' : 'false'} onClick={() => setReason(r)}>{r}</button>)}
          </div>
          <textarea class="input" maxLength={300} value={reason} onInput={(e) => setReason(e.currentTarget.value)} placeholder="Kısaca anlat…" aria-label="İtiraz nedeni" />
          {error && <p class="error">{error}</p>}
          <button class="btn blue block" disabled={busy || reason.trim().length < 3} onClick={send}>{busy ? 'Gönderiliyor…' : 'İtirazı gönder'}</button>
        </>
      )}
    </Sheet>
  );
}

// ---------- kutlama ----------
function useCountUp(to, from = 0, ms = 1200) {
  const [v, setV] = useState(from);
  useEffect(() => {
    let raf;
    const t0 = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, from, ms]);
  return v;
}

function Celebration({ goal, onClose }) {
  const m = goal.milestone;
  const shown = useCountUp(m, goal.celebrated || 0);
  const elapsed = useElapsed(useMemo(() => Date.now(), []));
  useEffect(() => {
    if (navigator.vibrate) navigator.vibrate([80, 60, 80, 60, 160]);
  }, []);
  const r = 88;
  const c = 2 * Math.PI * r;
  const title = m === 100 ? 'Hedefine ulaştın!' : `%${m} tamam!`;
  const text = m === 100
    ? `"${goal.name}" için gereken para birikti. Annene ya da babana haber ver!`
    : `"${goal.name}" hedefinin ${m === 25 ? 'dörtte birine' : m === 50 ? 'yarısına' : 'dörtte üçüne'} geldin. ${TL(goal.left)} kaldı, böyle devam!`;
  return (
    <div class="celebrate" role="dialog" aria-modal="true" aria-label={title}>
      <Confetti count={m === 100 ? 40 : 28} />
      <div class="inner">
        <div class="ring">
          <svg width="200" height="200" viewBox="0 0 200 200" aria-hidden="true">
            <circle cx="100" cy="100" r={r} fill="none" stroke="var(--green-dark)" stroke-width="16" />
            <circle cx="100" cy="100" r={r} fill="none" stroke="var(--gold)" stroke-width="16" stroke-linecap="round" stroke-dasharray={c} stroke-dashoffset={c * (1 - shown / 100)} transform="rotate(-90 100 100)" />
          </svg>
          <div class="num">
            <span style={{ fontSize: '54px', fontWeight: 900, lineHeight: 1 }}>%{shown}</span>
            <span style={{ fontWeight: 800, opacity: 0.9 }}>{goal.name}</span>
          </div>
        </div>
        <h1 class="h1" style={{ fontSize: '32px' }}>{title}</h1>
        <p style={{ fontSize: '17px', fontWeight: 700, lineHeight: 1.45, opacity: 0.95 }}>{text}</p>
        <div class="medal">
          <Star size={22} color="var(--gold-text)" /> {MEDALS[m]} rozeti
        </div>
        <div class="steps">
          {[25, 50, 75, 100].map((s) => (
            <div class={`s${s <= m ? ' on' : ''}`}>
              <div class="c">{s <= m ? <Star size={20} color="var(--gold-text)" /> : null}</div>%{s}
            </div>
          ))}
        </div>
        <button class="btn white block push-bottom" onClick={onClose} disabled={elapsed < 1}>Devam et</button>
      </div>
    </div>
  );
}


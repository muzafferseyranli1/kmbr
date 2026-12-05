import { useState } from 'preact/hooks';
import { post, tokens } from './api.js';
import { initial, mmss } from './format.js';
import { Lock, Phone } from './icons.jsx';
import { PinPad, useCountdown } from './ui.jsx';

function Logo({ sub }) {
  return (
    <div class="stack" style={{ alignItems: 'center', textAlign: 'center', gap: '12px' }}>
      <div style={{ width: '72px', height: '72px', borderRadius: '24px', background: 'var(--green)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '38px', fontWeight: 900, boxShadow: '0 6px 0 var(--green-dark)' }}>₺</div>
      <h1 class="h1" style={{ fontSize: '32px' }}>Kumbara</h1>
      {sub && <p class="sub" style={{ fontSize: '16px' }}>{sub}</p>}
    </div>
  );
}

function PinFields({ pin, setPin, pin2, setPin2 }) {
  return (
    <>
      <div class="field">
        <label for="pin1">PIN (4-6 rakam)</label>
        <input id="pin1" class="input" type="password" inputmode="numeric" autocomplete="new-password" maxLength={6} value={pin} onInput={(e) => setPin(e.currentTarget.value.replace(/\D/g, ''))} />
      </div>
      <div class="field">
        <label for="pin2">PIN tekrar</label>
        <input id="pin2" class="input" type="password" inputmode="numeric" autocomplete="new-password" maxLength={6} value={pin2} onInput={(e) => setPin2(e.currentTarget.value.replace(/\D/g, ''))} />
      </div>
      <p class="small">Çocuğun bilmediği, tahmin edemeyeceği bir PIN seç. 1234, 0000, doğum yılı gibi PIN'ler kabul edilmez.</p>
    </>
  );
}

// ---------- ilk kurulum ----------
export function Setup({ onDone }) {
  const [form, setForm] = useState({ setupToken: '', childName: '', parentName: 'Anne' });
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.currentTarget.value });

  async function submit(e) {
    e.preventDefault();
    if (pin !== pin2) return setError('İki PIN aynı değil.');
    setBusy(true);
    setError('');
    try {
      const r = await post('/setup', { ...form, pin });
      tokens.device = r.deviceToken;
      tokens.session = r.sessionToken;
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="app">
      <form class="screen" onSubmit={submit}>
        <Logo sub="İlk kurulum: bu telefon ebeveyn telefonu olacak." />
        <div class="field">
          <label for="code">Kurulum kodu</label>
          <input id="code" class="input code" autocomplete="off" placeholder="XXXX-XXXX" value={form.setupToken} onInput={set('setupToken')} />
          <p class="small">Sunucu ilk açıldığında kayıtlarına (log) yazar. Kurulumu yalnızca sunucuya erişimi olan kişi yapabilsin diye var.</p>
        </div>
        <div class="field">
          <label for="child">Çocuğun adı</label>
          <input id="child" class="input" maxLength={30} value={form.childName} onInput={set('childName')} />
        </div>
        <div class="field">
          <label for="parent">Senin adın</label>
          <div class="row" style={{ flexWrap: 'wrap', gap: '8px' }}>
            {['Anne', 'Baba'].map((n) => (
              <button type="button" class="chip" aria-pressed={form.parentName === n ? 'true' : 'false'} onClick={() => setForm({ ...form, parentName: n })}>{n}</button>
            ))}
          </div>
          <input id="parent" class="input" maxLength={20} value={form.parentName} onInput={set('parentName')} />
        </div>
        <PinFields pin={pin} setPin={setPin} pin2={pin2} setPin2={setPin2} />
        {error && <p class="error" role="alert">{error}</p>}
        <button class="btn green block" disabled={busy || !form.setupToken || !form.childName || !form.parentName || pin.length < 4}>{busy ? 'Kuruluyor…' : 'Kurulumu bitir'}</button>
      </form>
    </div>
  );
}

// ---------- telefonu bağlama ----------
export function Pair({ onDone }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await post('/pair', { code });
      tokens.device = r.deviceToken;
      tokens.session = null;
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="app">
      <form class="screen" onSubmit={submit} style={{ justifyContent: 'center', gap: '20px' }}>
        <Logo sub="Bu telefonu aileye bağla" />
        <div class="notice blue">
          <Phone />
          <span>Ebeveyn telefonunda <b>Ayarlar › Cihazlar › Cihaz bağla</b>'ya bas. Çıkan 8 haneli kodu buraya yaz.</span>
        </div>
        <div class="field">
          <label for="pair">Bağlantı kodu</label>
          <input id="pair" class="input code" autocomplete="off" placeholder="XXXX-XXXX" maxLength={9} value={code} onInput={(e) => setCode(e.currentTarget.value.toUpperCase())} />
        </div>
        {error && <p class="error" role="alert">{error}</p>}
        <button class="btn green block" disabled={busy || code.replace(/[^A-Z0-9]/gi, '').length !== 8}>{busy ? 'Bağlanıyor…' : 'Bağla'}</button>
      </form>
    </div>
  );
}

// ---------- yeni ebeveynin PIN'i ----------
export function PinInit({ state, onDone }) {
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    if (pin !== pin2) return setError('İki PIN aynı değil.');
    setBusy(true);
    setError('');
    try {
      const r = await post('/pin/init', { pin });
      tokens.session = r.sessionToken;
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div class="app">
      <form class="screen" onSubmit={submit}>
        <Logo sub={`Hoş geldin! Bu telefon bağlandı (${state.device.name}).`} />
        <h2 class="h2">Kendi PIN'ini belirle</h2>
        <PinFields pin={pin} setPin={setPin} pin2={pin2} setPin2={setPin2} />
        {error && <p class="error" role="alert">{error}</p>}
        <button class="btn green block" disabled={busy || pin.length < 4}>{busy ? 'Kaydediliyor…' : 'PIN’i kaydet'}</button>
      </form>
    </div>
  );
}

// ---------- ebeveyn girişi (PIN) ----------
function LockedView({ lock, onExpired, onBack }) {
  const secs = lock.lockUntil ? Math.max(0, Math.ceil((Date.parse(lock.lockUntil) - Date.now()) / 1000)) : 0;
  const left = useCountdown(secs);
  if (lock.lockUntil && left <= 0) setTimeout(onExpired, 300);
  return (
    <div class="stack" style={{ alignItems: 'center', textAlign: 'center', gap: '16px', paddingTop: '40px', flex: 1 }}>
      <div style={{ width: '112px', height: '112px', borderRadius: '50%', background: 'var(--orange-soft)', color: 'var(--orange-text)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Lock size={56} width={2} />
      </div>
      <h1 class="h1">Ebeveyn girişi kilitlendi</h1>
      {lock.blocked ? (
        <p class="sub" style={{ lineHeight: 1.5 }}>Çok fazla yanlış PIN girildi. Bu cihazda ebeveyn girişi kapatıldı. Diğer ebeveyn telefonundan <b>Ayarlar › Cihazlar</b> bölümünden açılabilir.</p>
      ) : (
        <>
          <span style={{ fontSize: '48px', fontWeight: 900, color: 'var(--orange-text)', lineHeight: 1 }}>{mmss(left)}</span>
          <p class="sub" style={{ lineHeight: 1.5 }}>Yanlış PIN denemeleri yüzünden giriş kilitlendi.<br />Anne ve babaya bildirim gitti.<br />Bir sonraki yanlış denemede kilit 30 dakika olur.</p>
        </>
      )}
      {onBack && <button class="btn green block push-bottom" onClick={onBack}>Geri dön</button>}
    </div>
  );
}

export function ParentGate({ state, onBack, onDone }) {
  const parents = state.parents || [];
  const own = parents.find((p) => p.id === state.device.parentId);
  const [chosen, setChosen] = useState(parents.length === 1 ? parents[0] : own || null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [lock, setLock] = useState(state.lock);

  async function login(pin) {
    setBusy(true);
    try {
      const r = await post('/login', { parentId: chosen.id, pin });
      tokens.session = r.sessionToken;
      onDone();
    } catch (err) {
      if (err.code === 'wrong_pin') setError(`Yanlış PIN · ${err.body.remaining} hakkın kaldı`);
      else if (err.code === 'locked' || err.code === 'blocked') setLock(err.body);
      else setError(err.message);
      setShakeKey((k) => k + 1);
    } finally {
      setBusy(false);
    }
  }

  if (lock && (lock.blocked || (lock.lockUntil && Date.parse(lock.lockUntil) > Date.now()))) {
    return (
      <div class="app">
        <div class="screen">
          <LockedView lock={lock} onBack={onBack} onExpired={() => { setLock(null); setError(''); }} />
        </div>
      </div>
    );
  }

  return (
    <div class="app">
      <div class="screen" style={{ gap: '22px', paddingTop: 'calc(40px + var(--safe-top))' }}>
        {!chosen ? (
          <>
            <Logo sub="Kim giriyor?" />
            <div class="grid2">
              {parents.map((p) => (
                <button class="profile" onClick={() => setChosen(p)}>
                  <div class="avatar" style={{ width: '52px', height: '52px', fontSize: '22px' }}>{initial(p.name)}</div>
                  <span class="h3" style={{ fontSize: '18px' }}>{p.name}</span>
                  <span class="tiny row" style={{ gap: '4px' }}><Lock size={14} width={2.5} />PIN ile</span>
                </button>
              ))}
            </div>
            {onBack && <button class="btn white block" onClick={onBack}>Çocuk ekranına dön</button>}
          </>
        ) : (
          <>
            <div class="stack" style={{ textAlign: 'center', gap: '4px' }}>
              <h1 class="h1">{chosen.name} olarak giriş</h1>
              <span class="sub">PIN'ini gir</span>
            </div>
            <PinPad
              onSubmit={login}
              busy={busy}
              shuffle={state.shuffleKeypad}
              error={error}
              shakeKey={shakeKey}
              onCancel={parents.length > 1 || onBack ? () => (parents.length > 1 ? setChosen(null) : onBack()) : null}
            />
            {state.shuffleKeypad && <p class="small" style={{ textAlign: 'center' }}>Tuşların yeri her açılışta değişir; parmağının yerinden PIN tahmin edilemez.</p>}
          </>
        )}
      </div>
    </div>
  );
}

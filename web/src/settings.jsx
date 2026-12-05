import { useCallback, useEffect, useState } from 'preact/hooks';
import { del, get, post, put } from './api.js';
import { TL, ago, mmss, parseTL, tl } from './format.js';
import { Logout, Phone, Plus, Shield, Trash } from './icons.jsx';
import { InstallCard, usePushState } from './shared.jsx';
import { Sheet, Switch, useCountdown, useToast } from './ui.jsx';

export function Settings({ data, me, state, reload, onLogout }) {
  const toast = useToast();
  const s = data.settings;
  const save = useCallback(async (patch, msg = 'Kaydedildi') => {
    try {
      await put('/settings', patch);
      toast(msg);
      reload();
      return true;
    } catch (e) {
      toast(e.message);
      return false;
    }
  }, [toast, reload]);

  return (
    <div class="screen with-nav">
      <h1 class="h1">Ayarlar</h1>
      <Allowance key={`${data.allowance}-${data.tomorrowAllowance}`} data={data} reload={reload} />
      <Words key={JSON.stringify(s.words)} words={s.words} save={save} />
      <Grades key={JSON.stringify([s.gradeLow, s.gradeHigh])} s={s} save={save} />
      <Streaks key={JSON.stringify(s.streak)} streak={s.streak} save={save} />
      <Rules s={s} save={save} />
      <Security s={s} save={save} />
      <Devices me={me} />
      <ThisPhone state={state} onLogout={onLogout} />
    </div>
  );
}

function Section({ title, sub, children }) {
  return (
    <div class="stack" style={{ gap: '6px' }}>
      <span class="label">{title}</span>
      <div class="card">
        {sub && <p class="small">{sub}</p>}
        {children}
      </div>
    </div>
  );
}

function MoneyInput({ value, onChange, label, id }) {
  return <input id={id} class="input sm" inputmode="decimal" aria-label={label} value={value} onInput={(e) => onChange(e.currentTarget.value)} style={{ width: '96px', textAlign: 'right' }} />;
}

// ---------- harçlık ----------
function Allowance({ data, reload }) {
  const toast = useToast();
  const [v, setV] = useState(data.tomorrowAllowance);
  const changed = v !== data.tomorrowAllowance;
  async function saveIt() {
    try {
      await put('/allowance', { amount: v });
      toast('Yeni harçlık yarından itibaren geçerli');
      reload();
    } catch (e) {
      toast(e.message);
    }
  }
  return (
    <Section title="Günlük harçlık" sub="Her gece 00:01'de kumbaraya eklenir. Değişiklik yarından itibaren geçerli olur.">
      <div class="stepper">
        <button aria-label="10 TL azalt" onClick={() => setV((x) => Math.max(0, x - 1000))}>−</button>
        <output>{TL(v)}</output>
        <button aria-label="10 TL artır" onClick={() => setV((x) => Math.min(100000, x + 1000))}>+</button>
      </div>
      <div class="small">Bugün: {TL(data.allowance)}{data.tomorrowAllowance !== data.allowance ? ` · Yarından itibaren: ${TL(data.tomorrowAllowance)}` : ''}</div>
      {changed && <button class="btn green block small" onClick={saveIt}>Kaydet</button>}
    </Section>
  );
}

// ---------- kelimeler ----------
function Words({ words, save }) {
  const [list, setList] = useState(() => words.map((w) => ({ ...w, money: tl(w.amount) })));
  const dirty = JSON.stringify(list.map((w) => [w.id, w.label, parseTL(w.money)])) !== JSON.stringify(words.map((w) => [w.id, w.label, w.amount]));
  const set = (i, patch) => setList((l) => l.map((w, j) => (j === i ? { ...w, ...patch } : w)));
  return (
    <Section title="Yasaklı kelimeler" sub="Butonlarda görünen kelimeler ve ceza tutarları.">
      {list.map((w, i) => (
        <div class="row" style={{ gap: '8px' }}>
          <input class="input sm grow" maxLength={20} aria-label="Kelime" value={w.label} onInput={(e) => set(i, { label: e.currentTarget.value })} />
          <span class="small">−</span>
          <MoneyInput label={`${w.label} ceza tutarı`} value={w.money} onChange={(m) => set(i, { money: m })} />
          <span class="small">TL</span>
          <button class="icon-btn" style={{ background: 'var(--bg)' }} aria-label={`${w.label} sil`} disabled={list.length <= 1} onClick={() => setList((l) => l.filter((_, j) => j !== i))}><Trash size={20} /></button>
        </div>
      ))}
      {list.length < 12 && (
        <button class="btn white small" onClick={() => setList((l) => [...l, { id: null, label: '', money: '10' }])}><Plus size={18} /> Kelime ekle</button>
      )}
      {dirty && (
        <div class="grid2">
          <button class="btn white small" onClick={() => setList(words.map((w) => ({ ...w, money: tl(w.amount) })))}>Vazgeç</button>
          <button class="btn green small" onClick={() => save({ words: list.map((w) => ({ id: w.id, label: w.label, amount: parseTL(w.money) })) })}>Kaydet</button>
        </div>
      )}
    </Section>
  );
}

// ---------- notlar ----------
function Grades({ s, save }) {
  const [low, setLow] = useState({ label: s.gradeLow.label, money: tl(s.gradeLow.amount) });
  const [high, setHigh] = useState({ label: s.gradeHigh.label, money: tl(s.gradeHigh.amount) });
  const dirty = low.label !== s.gradeLow.label || parseTL(low.money) !== s.gradeLow.amount || high.label !== s.gradeHigh.label || parseTL(high.money) !== s.gradeHigh.amount;
  return (
    <Section title="Okul notları">
      <div class="row" style={{ gap: '8px' }}>
        <input class="input sm grow" maxLength={30} aria-label="Düşük not etiketi" value={low.label} onInput={(e) => setLow({ ...low, label: e.currentTarget.value })} />
        <span class="small minus">−</span>
        <MoneyInput label="Düşük not cezası" value={low.money} onChange={(m) => setLow({ ...low, money: m })} />
        <span class="small">TL</span>
      </div>
      <div class="row" style={{ gap: '8px' }}>
        <input class="input sm grow" maxLength={30} aria-label="Yüksek not etiketi" value={high.label} onInput={(e) => setHigh({ ...high, label: e.currentTarget.value })} />
        <span class="small plus">+</span>
        <MoneyInput label="Yüksek not ödülü" value={high.money} onChange={(m) => setHigh({ ...high, money: m })} />
        <span class="small">TL</span>
      </div>
      {dirty && (
        <button class="btn green small" onClick={() => save({ gradeLow: { label: low.label, amount: parseTL(low.money) }, gradeHigh: { label: high.label, amount: parseTL(high.money) } })}>Kaydet</button>
      )}
    </Section>
  );
}

// ---------- seri ----------
function Streaks({ streak, save }) {
  const [list, setList] = useState(() => streak.map((r) => ({ days: String(r.days), money: tl(r.amount) })));
  const norm = list.map((r) => ({ days: parseInt(r.days, 10) || 0, amount: parseTL(r.money) }));
  const dirty = JSON.stringify(norm) !== JSON.stringify(streak);
  const set = (i, patch) => setList((l) => l.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const top = streak[streak.length - 1];
  return (
    <Section title="Temiz gün serisi" sub={top ? `Seri ${top.days} günü geçince her ${top.days} günde bir +${TL(top.amount)} tekrar verilir. Kendini yakalamak da seriyi bozar.` : 'Seri ödülü yok.'}>
      {list.map((r, i) => (
        <div class="row" style={{ gap: '8px' }}>
          <input class="input sm" inputmode="numeric" aria-label="Gün sayısı" value={r.days} onInput={(e) => set(i, { days: e.currentTarget.value.replace(/\D/g, '') })} style={{ width: '64px', textAlign: 'center' }} />
          <span class="small grow">gün temiz →</span>
          <span class="small plus">+</span>
          <MoneyInput label="Seri ödülü" value={r.money} onChange={(m) => set(i, { money: m })} />
          <span class="small">TL</span>
          <button class="icon-btn" style={{ background: 'var(--bg)' }} aria-label="Seri ödülünü sil" onClick={() => setList((l) => l.filter((_, j) => j !== i))}><Trash size={20} /></button>
        </div>
      ))}
      {list.length < 5 && <button class="btn white small" onClick={() => setList((l) => [...l, { days: '14', money: '200' }])}><Plus size={18} /> Seri ödülü ekle</button>}
      {dirty && <button class="btn green small" onClick={() => save({ streak: norm })}>Kaydet</button>}
    </Section>
  );
}

// ---------- kurallar ----------
function Toggle({ title, text, checked, onChange }) {
  return (
    <div class="set-row">
      <div class="t">
        <b>{title}</b>
        {text && <span class="small">{text}</span>}
      </div>
      <Switch checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

function Choice({ title, text, value, options, onChange }) {
  return (
    <div class="set-row">
      <div class="t">
        <b>{title}</b>
        {text && <span class="small">{text}</span>}
      </div>
      <select class="select" aria-label={title} value={value} onChange={(e) => onChange(Number(e.currentTarget.value))}>
        {options.map(([v, l]) => <option value={v}>{l}</option>)}
      </select>
    </div>
  );
}

function Rules({ s, save }) {
  return (
    <Section title="Kurallar">
      <div>
        <Toggle title="Günlük ceza sınırı" text="Bir günde kesilen ceza, o günün harçlığını geçmez." checked={s.dailyCap} onChange={(v) => save({ dailyCap: v })} />
        <Toggle title="Kendini yakalayınca yarım ceza" text="Çocuk kendisi söylerse cezanın yarısını öder." checked={s.selfReportHalf} onChange={(v) => save({ selfReportHalf: v })} />
        <Choice
          title="Kendini yakalama kilidi"
          text="Bu süre boyunca aynı kelime için ebeveyn ceza veremez."
          value={s.lockMinutes}
          options={[[0, 'Kapalı'], [5, '5 dk'], [10, '10 dk'], [15, '15 dk'], [20, '20 dk'], [30, '30 dk']]}
          onChange={(v) => save({ lockMinutes: v })}
        />
        <Choice title="Geri alma süresi" text="Yanlış basınca geri almak için süre." value={s.undoSeconds} options={[[3, '3 sn'], [5, '5 sn'], [10, '10 sn'], [15, '15 sn']]} onChange={(v) => save({ undoSeconds: v })} />
        <Toggle title="Eksi bakiyeye izin ver" text="Kapalıyken kumbara 0 TL'nin altına düşmez." checked={s.allowNegative} onChange={(v) => save({ allowNegative: v })} />
      </div>
    </Section>
  );
}

function Security({ s, save }) {
  return (
    <Section title="PIN güvenliği">
      <div>
        <Toggle title="Çocuğun telefonunda ebeveyn girişini gizle" text="Açıkken çocuğun telefonunda PIN ekranı hiç görünmez." checked={s.hideParentOnChild} onChange={(v) => save({ hideParentOnChild: v })} />
        <Toggle title="Yanlış PIN bildirimi" text="Biri yanlış PIN girerse iki ebeveyne de bildirim gider." checked={s.pinAlert} onChange={(v) => save({ pinAlert: v })} />
        <Toggle title="Karışık tuş takımı" text="PIN tuşlarının yeri her seferinde değişir." checked={s.shuffleKeypad} onChange={(v) => save({ shuffleKeypad: v })} />
        <Choice
          title="Oturum süresi"
          text="Bu kadar süre kullanılmazsa PIN tekrar sorulur."
          value={s.sessionMinutes}
          options={[[15, '15 dk'], [30, '30 dk'], [60, '1 saat'], [240, '4 saat'], [720, '12 saat']]}
          onChange={(v) => save({ sessionMinutes: v })}
        />
      </div>
      <div class="notice blue">
        <Shield size={20} />
        <span>3 yanlış PIN'de giriş 5 dakika, sonraki her yanlışta 30 dakika kilitlenir. 10 yanlıştan sonra cihazda ebeveyn girişi kapanır; buradan açabilirsiniz.</span>
      </div>
    </Section>
  );
}

// ---------- cihazlar ----------
function Devices({ me }) {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [pairOpen, setPairOpen] = useState(false);
  const [removing, setRemoving] = useState(null);
  const load = useCallback(() => get('/devices').then((r) => setList(r.devices)).catch((e) => toast(e.message)), [toast]);
  useEffect(() => {
    load();
  }, [load]);

  async function unlock(d) {
    try {
      await post(`/devices/${d.id}/unlock`);
      toast(`${d.name} kilidi açıldı`);
      load();
    } catch (e) {
      toast(e.message);
    }
  }
  async function remove(d) {
    try {
      await del(`/devices/${d.id}`);
      toast(`${d.name} kaldırıldı`);
      setRemoving(null);
      load();
    } catch (e) {
      toast(e.message);
    }
  }

  return (
    <Section title="Cihazlar">
      {!list && <p class="small">Yükleniyor…</p>}
      <div>
        {list?.map((d) => (
          <div class="set-row">
            <span style={{ color: d.role === 'child' ? 'var(--green)' : 'var(--blue)' }}><Phone size={26} /></span>
            <div class="t">
              <b>{d.name}{d.isMe ? ' (bu telefon)' : ''}</b>
              <span class="tiny">
                {d.role === 'child' ? 'Çocuk' : `Ebeveyn · ${d.parentName || ''}`} · {ago(d.lastSeen)}{d.hasPush ? ' · bildirim açık' : ' · bildirim kapalı'}
              </span>
              {d.locked && <span><span class="pill red">PIN kilitli · {d.fails} yanlış</span></span>}
            </div>
            {d.locked && <button class="btn white small" onClick={() => unlock(d)}>Kilidi aç</button>}
            {!d.isMe && <button class="icon-btn" style={{ background: 'var(--bg)' }} aria-label={`${d.name} kaldır`} onClick={() => setRemoving(d)}><Trash size={20} /></button>}
          </div>
        ))}
      </div>
      <button class="btn blue small" onClick={() => setPairOpen(true)}><Plus size={18} /> Cihaz bağla</button>
      <PairSheet open={pairOpen} me={me} onClose={() => { setPairOpen(false); load(); }} />
      <Sheet open={!!removing} onClose={() => setRemoving(null)} title="Cihaz kaldırılsın mı?">
        {removing && (
          <>
            <p class="sub" style={{ lineHeight: 1.5 }}>"{removing.name}" artık uygulamayı kullanamaz. Tekrar bağlamak için yeni kod gerekir.</p>
            <button class="btn red block" onClick={() => remove(removing)}>Kaldır</button>
            <button class="btn ghost" onClick={() => setRemoving(null)}>Vazgeç</button>
          </>
        )}
      </Sheet>
    </Section>
  );
}

function PairSheet({ open, me, onClose }) {
  const [role, setRole] = useState('child');
  const [name, setName] = useState('');
  const [code, setCode] = useState(null);
  const [error, setError] = useState('');
  const secs = code ? Math.max(0, Math.round((Date.parse(code.expiresAt) - Date.now()) / 1000)) : 0;
  const left = useCountdown(secs);
  useEffect(() => {
    if (open) {
      setRole('child');
      setName(me?.parentName === 'Anne' ? 'Baba' : me?.parentName === 'Baba' ? 'Anne' : '');
      setCode(null);
      setError('');
    }
  }, [open, me?.parentName]);

  async function create() {
    setError('');
    try {
      setCode(await post('/pairing-codes', { role, name }));
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Cihaz bağla">
      {!code ? (
        <>
          <div class="grid2">
            <button class="chip" aria-pressed={role === 'child' ? 'true' : 'false'} onClick={() => setRole('child')}>Çocuğun telefonu</button>
            <button class="chip" aria-pressed={role === 'parent' ? 'true' : 'false'} onClick={() => setRole('parent')}>Ebeveyn telefonu</button>
          </div>
          {role === 'parent' && (
            <div class="field">
              <label for="pname">Kimin telefonu?</label>
              <input id="pname" class="input" maxLength={20} value={name} onInput={(e) => setName(e.currentTarget.value)} placeholder="ör. Baba" />
              <p class="small">Yeni bir isimse yeni ebeveyn eklenir ve kendi PIN'ini o telefonda belirler. Kendi adınızı yazarsanız ikinci telefonunuz olur.</p>
            </div>
          )}
          {error && <p class="error">{error}</p>}
          <button class="btn blue block" disabled={role === 'parent' && !name.trim()} onClick={create}>Kod oluştur</button>
        </>
      ) : (
        <>
          <p class="sub" style={{ lineHeight: 1.5 }}>
            {role === 'child' ? 'Çocuğun telefonunda' : `${code.parentName} telefonunda`} uygulamanın adresini Chrome ile aç ve bu kodu gir:
          </p>
          <div class="big-code">{code.code}</div>
          <p class="small" style={{ textAlign: 'center' }}>{left > 0 ? `Kod ${mmss(left)} içinde geçersiz olur · tek kullanımlık` : 'Kodun süresi doldu. Yeni kod oluştur.'}</p>
          <div class="small" style={{ background: 'var(--bg)', padding: '10px 12px', borderRadius: '12px', userSelect: 'all', textAlign: 'center' }}>{location.origin}</div>
          {left <= 0 && <button class="btn blue block" onClick={create}>Yeni kod</button>}
          <button class="btn white block" onClick={onClose}>Tamam</button>
        </>
      )}
    </Sheet>
  );
}

// ---------- bu telefon ----------
function ThisPhone({ state, onLogout }) {
  const push = usePushState(state.vapidKey);
  const [pinOpen, setPinOpen] = useState(false);
  return (
    <Section title="Bu telefon">
      <div>
        <div class="set-row">
          <div class="t">
            <b>Bildirimler</b>
            <span class="small">{{ on: 'Açık', off: 'Kapalı', denied: 'Engellenmiş (telefon ayarlarından izin ver)', unsupported: 'Bu tarayıcıda desteklenmiyor', unknown: '…' }[push.status]}</span>
          </div>
          {push.status === 'off' && <button class="btn blue small" onClick={push.enable}>Aç</button>}
        </div>
        {push.error && <p class="error">{push.error}</p>}
      </div>
      <InstallCard />
      <button class="btn white small" onClick={() => setPinOpen(true)}>PIN'imi değiştir</button>
      <button class="btn white small" onClick={onLogout}><Logout size={18} /> Çıkış yap</button>
      <PinSheet open={pinOpen} onClose={() => setPinOpen(false)} />
    </Section>
  );
}

function PinSheet({ open, onClose }) {
  const toast = useToast();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [next2, setNext2] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) {
      setCur('');
      setNext('');
      setNext2('');
      setError('');
    }
  }, [open]);
  async function saveIt() {
    if (next !== next2) return setError('Yeni PIN\'ler aynı değil.');
    try {
      await put('/pin', { current: cur, next });
      toast('PIN değiştirildi');
      onClose();
    } catch (e) {
      setError(e.message);
    }
  }
  const digits = (fn) => (e) => fn(e.currentTarget.value.replace(/\D/g, ''));
  return (
    <Sheet open={open} onClose={onClose} title="PIN'imi değiştir">
      <div class="field">
        <label for="pcur">Mevcut PIN</label>
        <input id="pcur" class="input" type="password" inputmode="numeric" autocomplete="current-password" maxLength={6} value={cur} onInput={digits(setCur)} />
      </div>
      <div class="field">
        <label for="pnew">Yeni PIN</label>
        <input id="pnew" class="input" type="password" inputmode="numeric" autocomplete="new-password" maxLength={6} value={next} onInput={digits(setNext)} />
      </div>
      <div class="field">
        <label for="pnew2">Yeni PIN tekrar</label>
        <input id="pnew2" class="input" type="password" inputmode="numeric" autocomplete="new-password" maxLength={6} value={next2} onInput={digits(setNext2)} />
      </div>
      {error && <p class="error">{error}</p>}
      <button class="btn green block" disabled={cur.length < 4 || next.length < 4} onClick={saveIt}>Değiştir</button>
    </Sheet>
  );
}

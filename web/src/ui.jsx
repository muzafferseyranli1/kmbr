import { createContext } from 'preact';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Back, Backspace, Undo } from './icons.jsx';

// ---------- gezinme (Android geri tuşu ile uyumlu) ----------
export function useNav(root) {
  const [stack, setStack] = useState([{ name: root }]);
  useEffect(() => {
    const onPop = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const push = useCallback((name, params = {}) => {
    history.pushState({ kumbara: Date.now() }, '');
    setStack((s) => [...s, { name, params }]);
    window.scrollTo(0, 0);
  }, []);
  const back = useCallback(() => history.back(), []);
  const reset = useCallback((name) => {
    setStack([{ name }]);
    window.scrollTo(0, 0);
  }, []);
  return { current: stack[stack.length - 1], depth: stack.length, push, back, reset };
}

export function TopBar({ title, onBack, right }) {
  return (
    <div class="topbar">
      {onBack && (
        <button class="icon-btn" aria-label="Geri" onClick={onBack}>
          <Back />
        </button>
      )}
      <h1 class="h1 grow">{title}</h1>
      {right}
    </div>
  );
}

// ---------- alt pencere ----------
export function Sheet({ open, onClose, title, children }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div class="backdrop" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div class="grip" />
        {title && <h2 class="h2">{title}</h2>}
        {children}
      </div>
    </div>
  );
}

// ---------- bildirim çubuğu (toast) ----------
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastHost({ children, hasNav }) {
  const [toast, setToast] = useState(null);
  const timer = useRef();
  const show = useCallback((t) => {
    clearTimeout(timer.current);
    const item = typeof t === 'string' ? { text: t } : t;
    const duration = item.duration ?? 3500;
    setToast({ ...item, key: Date.now(), duration });
    timer.current = setTimeout(() => setToast(null), duration);
  }, []);
  const hide = () => {
    clearTimeout(timer.current);
    setToast(null);
  };
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast && (
        <div class={`toast${hasNav ? '' : ' no-nav'}`} role="status" key={toast.key}>
          <div class="body">
            <span class="grow">{toast.text}</span>
            {toast.action && (
              <button
                class="act"
                onClick={() => {
                  hide();
                  toast.onAction?.();
                }}
              >
                <Undo size={18} />
                {toast.action}
              </button>
            )}
          </div>
          {toast.action && <div class="timer" style={{ animationDuration: `${toast.duration}ms` }} />}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

// ---------- üstten düşen uyarı (uygulama açıkken gelen bildirim) ----------
export function AlertBanner({ alert, onClose }) {
  useEffect(() => {
    if (!alert) return undefined;
    const t = setTimeout(onClose, 6000);
    return () => clearTimeout(t);
  }, [alert, onClose]);
  if (!alert) return null;
  const color = alert.kind === 'penalty' || alert.kind === 'security' ? 'var(--red-text)' : alert.kind === 'self' ? 'var(--orange)' : alert.kind === 'credit' ? 'var(--green)' : 'var(--blue)';
  return (
    <div class="banner" role="alert" onClick={onClose} key={alert.key}>
      <div class="ico" style={{ background: color }}>₺</div>
      <div class="grow">
        <div class="h3">{alert.title}</div>
        <div class="small" style={{ color: 'var(--text-2)' }}>{alert.body}</div>
      </div>
    </div>
  );
}

// ---------- küçük parçalar ----------
export function Switch({ checked, onChange, label, disabled }) {
  return (
    <button type="button" class="switch" role="switch" aria-checked={checked ? 'true' : 'false'} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

export function Bar({ pct, tone = '', thin }) {
  return (
    <div class={`bar ${tone}${thin ? ' thin' : ''}`}>
      <div style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}

export function Spinner({ text = 'Yükleniyor…' }) {
  return (
    <div class="screen center" style={{ alignItems: 'center' }}>
      <div class="sub">{text}</div>
    </div>
  );
}

/** Rakam tuş takımı. shuffle: tuşların yeri her açılışta değişir. */
export function PinPad({ onSubmit, shuffle, busy, onCancel, cancelLabel = 'Vazgeç', submitLabel = 'Giriş', error, shakeKey }) {
  const [pin, setPin] = useState('');
  const order = useMemo(() => {
    const d = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
    if (!shuffle) return d;
    for (let i = d.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [d[i], d[j]] = [d[j], d[i]];
    }
    return d;
  }, [shuffle, shakeKey]);
  useEffect(() => setPin(''), [shakeKey]);
  const press = (d) => setPin((p) => {
    const next = p.length < 6 ? p + d : p;
    if (next.length === 6) setTimeout(() => onSubmit(next), 80);
    return next;
  });
  const slots = Math.max(4, pin.length);
  return (
    <div class="stack" style={{ gap: '16px' }}>
      <div class={`pin-dots${error ? ' shake' : ''}`} key={shakeKey} aria-label={`${pin.length} rakam girildi`}>
        {Array.from({ length: slots }, (_, i) => <span class={i < pin.length ? 'on' : ''} />)}
      </div>
      {error && <div class="error" style={{ textAlign: 'center' }}>{error}</div>}
      <div class="keypad">
        {order.slice(0, 9).map((d) => <button type="button" onClick={() => press(d)} disabled={busy}>{d}</button>)}
        <button type="button" class="flat" onClick={onCancel} style={{ visibility: onCancel ? 'visible' : 'hidden' }}>{cancelLabel}</button>
        <button type="button" onClick={() => press(order[9])} disabled={busy}>{order[9]}</button>
        <button type="button" class="flat" aria-label="Son rakamı sil" onClick={() => setPin((p) => p.slice(0, -1))}>
          <Backspace size={26} />
        </button>
      </div>
      <button class="btn blue block" disabled={pin.length < 4 || busy} onClick={() => onSubmit(pin)}>{busy ? 'Kontrol ediliyor…' : submitLabel}</button>
    </div>
  );
}

/** Konfeti parçaları (kutlama ekranı) */
export function Confetti({ count = 28 }) {
  const palette = ['#FFC233', '#FFFFFF', '#FF8A1F', '#7CE0A3', '#8AB4FF'];
  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {Array.from({ length: count }, (_, i) => (
        <div
          class="conf"
          style={{
            left: `${(i * 37) % 100}%`,
            width: `${8 + (i % 3) * 2}px`,
            height: `${12 + (i % 4) * 2}px`,
            background: palette[i % palette.length],
            animationDuration: `${(2.6 + ((i * 0.53) % 1.8)).toFixed(2)}s`,
            animationDelay: `${(-((i * 0.29) % 2.6)).toFixed(2)}s`,
          }}
        />
      ))}
    </div>
  );
}

/** Saniye sayacı: hedef zamana kalan saniye */
export function useCountdown(seconds) {
  const [left, setLeft] = useState(seconds);
  const startRef = useRef({ at: Date.now(), seconds });
  useEffect(() => {
    startRef.current = { at: Date.now(), seconds };
    setLeft(seconds);
  }, [seconds]);
  useEffect(() => {
    const t = setInterval(() => {
      const { at, seconds: s } = startRef.current;
      setLeft(Math.max(0, s - Math.floor((Date.now() - at) / 1000)));
    }, 1000);
    return () => clearInterval(t);
  }, []);
  return left;
}

/** PWA "ana ekrana ekle" isteği */
export function useInstallPrompt() {
  const [evt, setEvt] = useState(window.__kumbaraInstall || null);
  useEffect(() => {
    const on = () => setEvt(window.__kumbaraInstall || null);
    window.addEventListener('kumbara:install', on);
    return () => window.removeEventListener('kumbara:install', on);
  }, []);
  if (!evt) return null;
  return async () => {
    evt.prompt();
    await evt.userChoice.catch(() => null);
    window.__kumbaraInstall = null;
    setEvt(null);
  };
}

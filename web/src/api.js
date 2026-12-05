// Sunucu ile konuşma: cihaz anahtarı, ebeveyn oturumu, canlı olaylar ve bildirim aboneliği.
const DEVICE_KEY = 'kumbara.device';
const SESSION_KEY = 'kumbara.session';

export const tokens = {
  get device() {
    return localStorage.getItem(DEVICE_KEY);
  },
  set device(v) {
    if (v) localStorage.setItem(DEVICE_KEY, v);
    else localStorage.removeItem(DEVICE_KEY);
  },
  get session() {
    return sessionStorage.getItem(SESSION_KEY);
  },
  set session(v) {
    if (v) sessionStorage.setItem(SESSION_KEY, v);
    else sessionStorage.removeItem(SESSION_KEY);
  },
};

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || 'Bir şeyler ters gitti.');
    this.status = status;
    this.code = body?.error;
    this.body = body || {};
  }
}

function headers(extra = {}) {
  const h = { ...extra };
  if (tokens.device) h.Authorization = `Bearer ${tokens.device}`;
  if (tokens.session) h['X-Session'] = tokens.session;
  return h;
}

export async function api(method, path, body, { blob } = {}) {
  const init = { method, headers: headers() };
  if (blob) {
    init.headers['Content-Type'] = blob.type;
    init.body = blob;
  } else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError(0, { error: 'offline', message: 'Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.' });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.error === 'no_session' && tokens.session) {
      tokens.session = null;
      window.dispatchEvent(new Event('kumbara:reload'));
    }
    if (data.error === 'no_device' && tokens.device) {
      tokens.device = null;
      window.dispatchEvent(new Event('kumbara:reload'));
    }
    throw new ApiError(res.status, data);
  }
  return data;
}

export const get = (p) => api('GET', p);
export const post = (p, b) => api('POST', p, b ?? {});
export const put = (p, b) => api('PUT', p, b ?? {});
export const del = (p) => api('DELETE', p);

/** Sunucu olaylarını dinler (bağlantı koparsa yeniden bağlanır). Durdurmak için dönen fonksiyonu çağır. */
export function subscribeEvents(onEvent) {
  let stopped = false;
  let ctrl;
  (async () => {
    while (!stopped) {
      ctrl = new AbortController();
      try {
        const res = await fetch('/api/events', { headers: headers(), signal: ctrl.signal });
        if (!res.ok || !res.body) throw new Error('events');
        onEvent({ type: 'connected' });
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += value;
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const chunk = buf.slice(0, i);
            buf = buf.slice(i + 2);
            const data = chunk.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
            if (data) {
              try {
                onEvent(JSON.parse(data));
              } catch {
                /* bozuk olay */
              }
            }
          }
        }
      } catch {
        if (stopped) return;
      }
      await new Promise((r) => setTimeout(r, 3000));
    }
  })();
  return () => {
    stopped = true;
    ctrl?.abort();
  };
}

function urlB64ToUint8Array(base64) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function pushStatus() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && (await reg.pushManager.getSubscription());
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

export async function enablePush(vapidKey) {
  if (!pushSupported()) throw new Error('Bu tarayıcı bildirimleri desteklemiyor. Chrome ile aç ve ana ekrana ekle.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Bildirim izni verilmedi. Telefonun Ayarlar > Uygulamalar bölümünden izin verebilirsin.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(vapidKey) });
  await post('/push', { subscription: sub.toJSON() });
}

/** İzin zaten verilmişse aboneliği sessizce sunucuya tekrar bildirir. */
export async function syncPush() {
  try {
    if ((await pushStatus()) !== 'on') return;
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await post('/push', { subscription: sub.toJSON() });
  } catch {
    /* sessiz */
  }
}

/** Fotoğrafı telefonda küçültüp JPEG'e çevirir (en fazla 1024 px). */
export async function shrinkImage(file, max = 1024) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
}

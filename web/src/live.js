import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { get, subscribeEvents } from './api.js';

/** Özet verisini yükler; sunucudan "değişti" olayı gelince ve uygulama öne gelince yeniler. */
export function useLive({ onAlert } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [fetchedAt, setFetchedAt] = useState(Date.now());
  const alertRef = useRef(onAlert);
  alertRef.current = onAlert;

  const load = useCallback(async () => {
    try {
      const d = await get('/summary');
      setData(d);
      setFetchedAt(Date.now());
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, []);

  useEffect(() => {
    load();
    let t;
    const stop = subscribeEvents((ev) => {
      if (ev.type === 'changed' || ev.type === 'connected') {
        clearTimeout(t);
        t = setTimeout(load, 120);
      } else if (ev.type === 'alert') {
        alertRef.current?.(ev);
      }
    });
    const onVis = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVis);
    const iv = setInterval(load, 60000);
    return () => {
      stop();
      clearTimeout(t);
      clearInterval(iv);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [load]);

  return { data, error, reload: load, fetchedAt };
}

/** Her saniye artan "veri yüklendiğinden beri geçen saniye" */
export function useElapsed(since) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return Math.max(0, Math.floor((now - since) / 1000));
}

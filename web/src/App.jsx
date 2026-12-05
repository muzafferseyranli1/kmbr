import { useCallback, useEffect, useState } from 'preact/hooks';
import { get, post, syncPush, tokens } from './api.js';
import { ChildApp } from './child.jsx';
import { ParentApp } from './parent.jsx';
import { ParentGate, Pair, PinInit, Setup } from './setup.jsx';
import { Spinner } from './ui.jsx';

export function App() {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [parentMode, setParentMode] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = await get('/state');
      if (s.setup && !s.device && tokens.device) tokens.device = null;
      if (s.device && !s.session) tokens.session = null;
      setState(s);
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, []);

  useEffect(() => {
    load();
    const on = () => load();
    window.addEventListener('kumbara:reload', on);
    return () => window.removeEventListener('kumbara:reload', on);
  }, [load]);

  const role = state?.device?.role;
  useEffect(() => {
    if (role) syncPush();
  }, [role]);

  if (!state) {
    if (!error) return <div class="app"><Spinner /></div>;
    return (
      <div class="app">
        <div class="screen center" style={{ gap: '16px' }}>
          <h1 class="h1">Bağlanılamadı</h1>
          <p class="sub">{error.message}</p>
          <button class="btn green" onClick={load}>Tekrar dene</button>
        </div>
      </div>
    );
  }
  if (!state.setup) return <Setup onDone={load} />;
  if (!state.device) return <Pair onDone={load} />;
  if (state.needsPin) return <PinInit state={state} onDone={load} />;

  if (state.session) {
    const logout = async () => {
      await post('/logout').catch(() => {});
      tokens.session = null;
      setParentMode(false);
      load();
    };
    return <ParentApp state={state} onLogout={logout} />;
  }
  if (role === 'child' && !parentMode) {
    return <ChildApp state={state} onParentLogin={state.parentLogin ? () => setParentMode(true) : null} />;
  }
  return <ParentGate state={state} onBack={role === 'child' ? () => setParentMode(false) : null} onDone={load} />;
}

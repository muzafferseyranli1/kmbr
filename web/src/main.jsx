import { render } from 'preact';
import '@fontsource-variable/nunito';
import './styles.css';
import { App } from './App.jsx';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

// Android'de "ana ekrana ekle" isteğini sonra göstermek için sakla.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__kumbaraInstall = e;
  window.dispatchEvent(new Event('kumbara:install'));
});

render(<App />, document.getElementById('app'));

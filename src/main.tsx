import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const PRELOAD_RELOAD_KEY = 'books_and_friends_vite_preload_reloaded';
let hasReloadedInMemory = false;

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    let alreadyReloaded = hasReloadedInMemory;
    try {
      if (window.sessionStorage.getItem(PRELOAD_RELOAD_KEY) === '1') {
        alreadyReloaded = true;
      } else {
        window.sessionStorage.setItem(PRELOAD_RELOAD_KEY, '1');
      }
    } catch {
      // sessionStorage unavailable; rely on in-memory flag
    }

    if (!alreadyReloaded) {
      hasReloadedInMemory = true;
      event.preventDefault();
      window.location.reload();
    }
  });
}

function mount() {
  const container = document.getElementById('root');
  if (!container) return;
  const root = createRoot(container);
  root.render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount);
} else {
  mount();
}


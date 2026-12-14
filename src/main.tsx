import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppLayout } from './components/layout/AppLayout';
import { initPersistence } from './store/persistence';
import { $persistenceEnabled } from './store/uiStore';
import './styles/global.css';

const agentMode = new URLSearchParams(location.search).has('agent');
if (agentMode) $persistenceEnabled.set(false);
else if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // A page keeps running the code it loaded. When a new version takes over, reload once
  // so the user sees the new build. A first visit has no previous controller, so it does not reload.
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  if (hadController) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
  }
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(console.error), { once: true });
}
const restored = agentMode ? Promise.resolve() : initPersistence();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppLayout />
  </StrictMode>
);

import('./agent/api').then(({ installAgentApi }) => installAgentApi(restored));

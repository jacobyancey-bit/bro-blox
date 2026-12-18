import React from 'react';
import ReactDOM from 'react-dom/client';
import { bootstrapTestSaveFromUrl, installWindowTestApi } from './testing/testSaveManager';
import './index.css';

async function startApp() {
  // Apply ?testSave=<id> or ?restoreRealSave=1 BEFORE importing App/Zustand stores
  // so every store hydrates cleanly from the requested test save on first mount!
  await bootstrapTestSaveFromUrl();
  installWindowTestApi();

  const { default: App } = await import('./App');
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

void startApp();

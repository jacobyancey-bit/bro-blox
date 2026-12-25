// Must run before any store module reads its save (one-time cache cleanup).
import './boot/purgeOldCaches';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { bootstrapTestSaveFromUrl, installWindowTestApi } from './testing/testSaveManager';
import './index.css';

async function startApp() {
  const isDev = Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  if (isDev && new URLSearchParams(window.location.search).get('hairGallery') === '1') {
    const { default: HairstyleGallery } = await import('./components/dev/HairstyleGallery');
    ReactDOM.createRoot(document.getElementById('root')!).render(
      <React.StrictMode>
        <HairstyleGallery />
      </React.StrictMode>
    );
    return;
  }
  if (isDev && new URLSearchParams(window.location.search).get('avatarGallery') === '1') {
    const { default: AvatarGallery } = await import('./components/dev/AvatarGallery');
    ReactDOM.createRoot(document.getElementById('root')!).render(
      <React.StrictMode>
        <AvatarGallery />
      </React.StrictMode>
    );
    return;
  }

  if (new URLSearchParams(window.location.search).has('avatar-rules')) {
    const { default: Page } = await import('./components/ui/AvatarMenu');
    ReactDOM.createRoot(document.getElementById('root')!).render(<Page />);
    return;
  }
  if (new URLSearchParams(window.location.search).has('avatar-lineup')) {
    const { default: Lineup } = await import('./components/dev/AvatarLineup');
    ReactDOM.createRoot(document.getElementById('root')!).render(<Lineup />);
    return;
  }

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

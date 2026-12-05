// Installable/offline app glue: service-worker registration, update prompt, install button
// and offline status. Everything here is progressive enhancement; failures are silent.
import { h } from './dom.js';

const $ = (id) => document.getElementById(id);

function showUpdate(reg) {
  if (document.querySelector('.toast')) return;
  const toast = h('div', { class: 'toast', role: 'status' }, 'A new version of UtilityKit is ready.',
    h('button', { type: 'button', class: 'btn small', onclick: () => reg.waiting?.postMessage({ type: 'activate' }) }, 'Reload'),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Dismiss', onclick: () => toast.remove() }, '✕'));
  document.body.append(toast);
}

function setOffline(text, success = true) {
  const el = $('offline-status');
  if (el) {
    el.textContent = text;
    el.className = success ? 'small ok' : 'small';
    el.hidden = false;
  }
}

export function initPwa() {
  const install = $('install');
  let deferred = null;
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    if (install) install.hidden = false;
  });
  if (install) {
    install.onclick = async () => {
      if (!deferred) return;
      try {
        deferred.prompt();
        await deferred.userChoice;
      } catch (error) {
        console.warn('App installation prompt failed:', error);
      } finally {
        deferred = null;
        install.hidden = true;
      }
    };
  }
  addEventListener('appinstalled', () => { if (install) install.hidden = true; });

  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!('serviceWorker' in navigator)) {
    setOffline('Offline support is unavailable in this browser.', false);
    return;
  }
  if (!secure) {
    setOffline('Offline support requires HTTPS or localhost.', false);
    return;
  }
  addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      if (!reg) {
        console.warn('Service worker registration did not return a registration.');
        setOffline('Offline setup could not be started in this browser.', false);
        return;
      }
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); });
      const track = (w) => w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdate(reg);
        if (w.state === 'activated') setOffline('✓ Saved for offline use: every tool works without internet.');
      });
      if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg);
      reg.addEventListener('updatefound', () => track(reg.installing));
      track(reg.installing);
      if (reg.active && !reg.installing) setOffline('✓ Saved for offline use: every tool works without internet.');
    } catch (error) {
      console.error('Service worker registration failed:', error);
      setOffline('Offline setup failed. Reload while online to try again.', false);
    }
  });
}

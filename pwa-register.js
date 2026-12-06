/* Registro do PWA, aviso de atualização e atalho de instalação do Chrome. */
(() => {
  'use strict';

  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;

  const script = document.currentScript || document.querySelector('[data-pwa-register]');
  const scriptUrl = script && script.src ? script.src : new URL('./pwa-register.js', location.href).href;
  const appBase = new URL('./', scriptUrl);
  const workerUrl = new URL('service-worker.js', appBase).href;
  let deferredInstallPrompt = null;
  let notice = null;
  let reloadingForUpdate = false;

  const styles = document.createElement('style');
  styles.textContent = `
    #pwaNotice { position: fixed; z-index: 2147483000; left: 16px; right: 16px;
      bottom: calc(16px + env(safe-area-inset-bottom, 0px)); margin: 0 auto; width: min(440px, calc(100% - 32px));
      display: flex; align-items: center; gap: 12px; padding: 12px 14px; border: 1px solid #475569;
      border-radius: 14px; background: #1e293b; color: #f8fafc; box-shadow: 0 12px 32px #0008;
      font: 14px/1.35 Arial, sans-serif; }
    #pwaNotice[hidden] { display: none; }
    #pwaNotice .pwa-copy { flex: 1; }
    #pwaNotice .pwa-title { display: block; margin-bottom: 2px; font-weight: 700; }
    #pwaNotice button { min-height: 40px; padding: 8px 12px; border: 0; border-radius: 9px;
      background: #24577a; color: #fff; font: 700 14px Arial, sans-serif; cursor: pointer; }
    #pwaNotice .pwa-dismiss { min-width: 36px; padding: 8px; background: transparent; color: #cbd5e1; font-size: 20px; }
    @media (display-mode: standalone) { #pwaNotice { bottom: calc(16px + env(safe-area-inset-bottom, 0px)); } }
  `;
  document.head.appendChild(styles);

  function getNotice() {
    if (notice) return notice;
    notice = document.createElement('aside');
    notice.id = 'pwaNotice';
    notice.setAttribute('role', 'status');
    notice.setAttribute('aria-live', 'polite');
    notice.hidden = true;
    notice.innerHTML = '<div class="pwa-copy"><span class="pwa-title"></span><span class="pwa-message"></span></div><button class="pwa-action" type="button"></button><button class="pwa-dismiss" type="button" aria-label="Fechar">×</button>';
    notice.querySelector('.pwa-dismiss').addEventListener('click', () => { notice.hidden = true; });
    document.body.appendChild(notice);
    return notice;
  }

  function showNotice(title, message, actionLabel, action) {
    const panel = getNotice();
    panel.querySelector('.pwa-title').textContent = title;
    panel.querySelector('.pwa-message').textContent = message;
    const button = panel.querySelector('.pwa-action');
    button.textContent = actionLabel;
    button.onclick = action;
    panel.hidden = false;
  }

  function showUpdate(registration) {
    if (!registration.waiting || !navigator.serviceWorker.controller) return;
    showNotice('Atualização disponível', 'Atualize para carregar a versão mais recente do Inventário CB Pontal.', 'Atualizar', () => {
      if (!registration.waiting) return;
      reloadingForUpdate = true;
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    });
  }

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadingForUpdate) location.reload();
  });

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    showNotice('Instale o aplicativo', 'Adicione o Inventário CB Pontal à tela inicial do Android.', 'Instalar', async () => {
      if (!deferredInstallPrompt) return;
      const installEvent = deferredInstallPrompt;
      deferredInstallPrompt = null;
      await installEvent.prompt();
      getNotice().hidden = true;
    });
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (notice) notice.hidden = true;
  });

  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register(workerUrl, {
        scope: appBase.pathname,
        updateViaCache: 'none'
      });

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed') setTimeout(() => showUpdate(registration), 0);
        });
      });

      if (registration.waiting) showUpdate(registration);
      await registration.update().catch(() => {});

      // Verifica novas versões quando o app volta ao primeiro plano.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registration.update().catch(() => {});
      });
    } catch (error) {
      // O app continua funcionando normalmente se o navegador não aceitar o SW.
      console.warn('Não foi possível ativar o modo PWA:', error);
    }
  }, { once: true });
})();

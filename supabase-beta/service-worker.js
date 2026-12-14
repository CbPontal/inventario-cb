<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#0f172a">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="Inventário CB Pontal">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <link rel="manifest" href="./manifest.json">
  <link rel="icon" type="image/png" sizes="192x192" href="./icons/icon-192.png">
  <link rel="apple-touch-icon" href="./icons/icon-192.png">
  <title>Leitor QR - Inventário CB Pontal</title>
  <script src="https://unpkg.com/html5-qrcode"></script>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; padding: 18px; display: grid; place-items: center; background: #0f172a; color: #f8fafc; font-family: Arial, sans-serif; }
    .card { width: 100%; max-width: 480px; padding: 20px; border-radius: 16px; background: #1e293b; text-align: center; box-shadow: 0 10px 25px #0006; }
    h1 { margin: 0 0 8px; font-size: 21px; }
    p { color: #cbd5e1; font-size: 14px; line-height: 1.45; }
    #reader { width: 100%; margin: 14px 0; overflow: hidden; border-radius: 12px; background: #000; }
    button { width: 100%; padding: 14px; border: 0; border-radius: 10px; background: #24577a; color: white; font-size: 16px; font-weight: bold; cursor: pointer; }
    button:disabled { opacity: .6; cursor: wait; }
    select { width: 100%; margin: 0 0 10px; padding: 13px; border: 1px solid #475569; border-radius: 10px; background: #0f172a; color: #f8fafc; font-size: 15px; }
    .cancel { margin-top: 10px; background: #e8eef2; color: #17324d; }
    #status { color: #7dd3fc; }
    .loading { position: fixed; inset: 0; z-index: 5; display: grid; place-items: center; padding: 20px; background: #0f172ae8; }
    .loading-card { width: min(340px, 100%); padding: 22px; border-radius: 16px; background: #1e293b; text-align: center; box-shadow: 0 12px 35px #0008; }
    .spinner { width: 38px; height: 38px; margin: 0 auto 14px; border: 4px solid #475569; border-top-color: #38bdf8; border-radius: 50%; animation: spin .8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .hidden { display: none !important; }
    .photo-upload-bar { position: fixed; z-index: 8; left: 12px; right: 12px; bottom: calc(12px + env(safe-area-inset-bottom, 0px)); width: min(620px, calc(100% - 24px)); margin: 0 auto; padding: 11px 13px; border: 1px solid #3b82f6; border-radius: 12px; background: #172554; color: #eff6ff; box-shadow: 0 10px 30px #0008; text-align: left; }
    .photo-upload-line { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 12px; font-weight: 700; }
    .photo-upload-line button { width: auto; min-height: 30px; padding: 5px 10px; background: #e8eef2; color: #1e293b; font-size: 12px; }
    .photo-upload-track { height: 6px; margin-top: 8px; overflow: hidden; border-radius: 99px; background: #334155; }
    .photo-upload-fill { width: 35%; height: 100%; border-radius: inherit; background: #38bdf8; animation: upload-slide 1.2s ease-in-out infinite alternate; }
    .photo-upload-bar.complete .photo-upload-fill { width: 100%; animation: none; background: #4ade80; }
    .photo-upload-bar.error { border-color: #b91c1c; background: #450a0a; }
    .photo-upload-bar.error .photo-upload-fill { width: 100%; animation: none; background: #f87171; }
    @keyframes upload-slide { from { transform: translateX(-25%); } to { transform: translateX(190%); } }
  </style>
</head>
<body>
  <main class="card">
    <h1>Inventário CB Pontal</h1>
    <p>Aponte a câmera para a etiqueta QR (PTL-XXXX).</p>
    <div id="reader"></div>
    <select id="cameraSelect" class="hidden" aria-label="Selecionar câmera"></select>
    <button id="retryButton" class="hidden" type="button" onclick="retryScanner()">Tentar novamente</button>
    <p id="status" role="status" aria-live="polite"></p>
    <button id="cancelButton" class="cancel" type="button" onclick="cancelScanner()">Cancelar</button>
  </main>
  <div id="loadingOverlay" class="loading" role="alert" aria-live="assertive" aria-busy="true">
    <div class="loading-card"><div class="spinner" aria-hidden="true"></div><strong>Iniciando câmera</strong><p>Aguarde enquanto preparamos a leitura do QR Code.</p></div>
  </div>
  <div id="photoUploadBar" class="photo-upload-bar hidden" role="status" aria-live="polite">
    <div class="photo-upload-line"><span id="photoUploadText">ENVIANDO FOTO...</span><button id="retryPhotoUploadBtn" class="hidden" type="button" onclick="retryPhotoUploads()">Tentar novamente</button></div>
    <div class="photo-upload-track"><div id="photoUploadFill" class="photo-upload-fill"></div></div>
  </div>
  <script src="./supabase-config.js"></script>
  <script>
    const APP_URL = 'https://cbpontal.github.io/inventario-cb/supabase-beta/';
    let qrReader = null;
    let redirecting = false;
    let preferredRearCameraId = '';
    let photoQueueRunning = false;
    let photoQueueDbPromise = null;
    const R2_PHOTO_WORKER_URL = 'https://inventario-cb-fotos.danilo-zarimniak.workers.dev';

    const scannerConfig = { fps: 10, qrbox: { width: 250, height: 250 } };

    function photoQueueDb_() {
      if (photoQueueDbPromise) return photoQueueDbPromise;
      photoQueueDbPromise = new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) { reject(new Error('Este navegador não permite guardar a fila de fotos.')); return; }
        const request = indexedDB.open('inventario-cb-supabase-photo-queue', 1);
        request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('uploads')) request.result.createObjectStore('uploads', { keyPath: 'jobId' }); };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('Não foi possível abrir a fila de fotos.'));
      });
      return photoQueueDbPromise;
    }

    async function photoQueueList_() {
      const db = await photoQueueDb_();
      return new Promise((resolve, reject) => {
        const request = db.transaction('uploads', 'readonly').objectStore('uploads').getAll();
        request.onsuccess = () => resolve((request.result || []).sort((a, b) => a.createdAt - b.createdAt));
        request.onerror = () => reject(request.error || new Error('Não foi possível ler a fila de fotos.'));
      });
    }

    async function photoQueueStore_(task) {
      const db = await photoQueueDb_();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('uploads', 'readwrite'); tx.objectStore('uploads').put(task);
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error || new Error('Não foi possível atualizar a fila.'));
      });
    }

    async function photoQueueRemove_(jobId) {
      const db = await photoQueueDb_();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('uploads', 'readwrite'); tx.objectStore('uploads').delete(jobId);
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error || new Error('Não foi possível atualizar a fila.'));
      });
    }

    function photoQueueBar_(message, state) {
      const bar = document.getElementById('photoUploadBar'); bar.classList.remove('hidden', 'complete', 'error');
      if (state) bar.classList.add(state);
      document.getElementById('photoUploadText').textContent = message;
      document.getElementById('retryPhotoUploadBtn').classList.toggle('hidden', state !== 'error');
    }

    async function photoQueueUpload_(task) {
      const base = String(R2_PHOTO_WORKER_URL || '').trim().replace(/\/$/, '');
      if (!base || base.includes('COLE_AQUI')) throw new Error('Configure a URL do Cloudflare Worker para enviar fotos.');
      if (!/^PTL-\d{4,}$/i.test(String(task.id || '')) || !/^[a-f0-9]{32}$/i.test(String(task.jobId || ''))) throw new Error('Dados do envio de foto inválidos.');
      const response = await fetch(base + '/upload', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: String(task.id).toUpperCase(), jobId: task.jobId, photoDataUrl: task.dataUrl })
      });
      let result = {};
      try { result = await response.json(); } catch (_) {}
      if (!response.ok || !result.success || !result.url) throw new Error(result.error || 'Não foi possível salvar a foto no Cloudflare R2.');
      return result;
    }
    async function photoQueueSaveUrl_(task, url) {
      const config = window.INVENTARIO_SUPABASE_CONFIG || {}, base = String(config.url || '').replace(/\/$/, ''), key = String(config.publishableKey || '');
      if (!base || !key) throw new Error('A configuração do Supabase não está disponível no leitor.');
      const headers = { apikey: key, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
      if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key;
      const response = await fetch(base + '/rest/v1/patrimonios?id=eq.' + encodeURIComponent(task.id), {
        method: 'PATCH', headers, body: JSON.stringify({ foto_url: url, updated_at: new Date().toISOString() })
      });
      if (!response.ok) throw new Error('Não foi possível vincular a foto ao cadastro no Supabase.');
    }

    async function processPhotoQueue_(retryFailed) {
      if (photoQueueRunning) return;
      photoQueueRunning = true;
      try {
        let tasks = await photoQueueList_();
        if (retryFailed) {
          for (const task of tasks.filter(item => item.state === 'failed')) { task.state = 'queued'; task.error = ''; await photoQueueStore_(task); }
          tasks = await photoQueueList_();
        }
        let completedLast = false;
        while (tasks.length) {
          const task = tasks[0];
          if (task.state === 'failed') { photoQueueBar_('FALHA AO ENVIAR FOTO DE ' + task.id + '. TOQUE PARA TENTAR NOVAMENTE.', 'error'); break; }
          photoQueueBar_('ENVIANDO FOTO DE ' + task.id + '. VOCÊ PODE CONTINUAR CADASTRANDO.');
          try {
            const photo = await photoQueueUpload_(task);
            await photoQueueSaveUrl_(task, photo.url);
            await photoQueueRemove_(task.jobId); tasks = await photoQueueList_();
            if (!tasks.length) { photoQueueBar_('FOTO DE ' + task.id + ' ENVIADA E VINCULADA.', 'complete'); completedLast = true; setTimeout(() => document.getElementById('photoUploadBar').classList.add('hidden'), 2800); }
          } catch (error) {
            task.state = 'failed'; task.error = error && error.message ? error.message : String(error); await photoQueueStore_(task);
            photoQueueBar_('FALHA AO ENVIAR FOTO DE ' + task.id + '. TOQUE PARA TENTAR NOVAMENTE.', 'error'); break;
          }
        }
        if (!tasks.length && !completedLast) document.getElementById('photoUploadBar').classList.add('hidden');
      } catch (error) { photoQueueBar_('NÃO FOI POSSÍVEL ACESSAR A FILA LOCAL DE FOTOS.', 'error'); }
      finally { photoQueueRunning = false; }
    }

    function retryPhotoUploads() { processPhotoQueue_(true); }

    async function startScanner(cameraId, fallbackAttempt) {
      const status = document.getElementById('status');
      const button = document.getElementById('retryButton');
      const cameraSelect = document.getElementById('cameraSelect');
      button.classList.add('hidden');
      document.getElementById('loadingOverlay').classList.remove('hidden');
      if (!window.isSecureContext) {
        status.textContent = 'A câmera exige HTTPS. Abra este leitor pelo endereço HTTPS do GitHub Pages.';
        document.getElementById('loadingOverlay').classList.add('hidden');
        button.classList.remove('hidden');
        return;
      }
      if (!window.Html5Qrcode) {
        status.textContent = 'O leitor QR não carregou. Verifique a internet e recarregue a página.';
        document.getElementById('loadingOverlay').classList.add('hidden');
        button.classList.remove('hidden');
        return;
      }
      button.disabled = true;
      status.textContent = cameraId ? 'Abrindo a câmera selecionada...' : 'Solicitando acesso à câmera...';
      try {
        if (qrReader) {
          try { await qrReader.clear(); } catch (clearErr) {}
        }
        qrReader = new Html5Qrcode('reader');
        const cameraConfig = cameraId ? { deviceId: { exact: cameraId } } : { facingMode: 'environment' };
        await qrReader.start(cameraConfig, scannerConfig, onQrDecoded, () => {});
        document.getElementById('loadingOverlay').classList.add('hidden');
        cameraSelect.classList.add('hidden');
        status.textContent = 'Câmera ativa. Aponte para o QR Code.';
      } catch (err) {
        document.getElementById('loadingOverlay').classList.add('hidden');
        button.disabled = false;
        button.classList.remove('hidden');
        try { if (qrReader) await qrReader.clear(); } catch (clearErr) {}
        qrReader = null;
        const cameras = await loadCameraChoices();
        if (!fallbackAttempt && cameras.length) {
          await startScanner(cameras[0].id, true);
          return;
        }
        const detail = err && err.message ? err.message : String(err || 'Erro desconhecido');
        status.textContent = cameras.length
          ? 'Não foi possível iniciar a câmera traseira. Feche outros programas que possam estar usando a câmera (Meet, Zoom, Teams ou Câmera) e tente novamente. Detalhe: ' + detail
          : 'Não foi possível iniciar a câmera. Confira a permissão do navegador e se outro programa está usando a webcam. Detalhe: ' + detail;
      }
    }

    async function loadCameraChoices() {
      const cameraSelect = document.getElementById('cameraSelect');
      cameraSelect.innerHTML = '';
      try {
        const cameras = await Html5Qrcode.getCameras();
        if (!cameras || !cameras.length) {
          cameraSelect.classList.add('hidden');
          return 0;
        }
        const rearCameras = cameras.filter(camera => /back|rear|environment|traseir|posterior|facing back/i.test(camera.label || ''));
        const frontCameras = cameras.filter(camera => /front|user|frontal|frente|selfie|facing user/i.test(camera.label || ''));
        const availableCameras = rearCameras.length
          ? rearCameras
          : cameras.filter(camera => !frontCameras.includes(camera));
        if (!availableCameras.length) {
          cameraSelect.classList.add('hidden');
          return [];
        }
        preferredRearCameraId = availableCameras[0].id;
        cameraSelect.classList.add('hidden');
        return availableCameras;
      } catch (err) {
        cameraSelect.classList.add('hidden');
        return [];
      }
    }

    function retryScanner() {
      startScanner(preferredRearCameraId, Boolean(preferredRearCameraId));
    }

    async function onQrDecoded(decodedText) {
      if (redirecting) return;
      const match = String(decodedText || '').toUpperCase().match(/PTL-\d{4,}/);
      if (!match) return;
      redirecting = true;
      document.getElementById('loadingOverlay').classList.remove('hidden');
      document.getElementById('loadingOverlay').querySelector('strong').textContent = 'QR Code identificado';
      document.getElementById('loadingOverlay').querySelector('p').textContent = 'Abrindo a ficha do patrimônio…';
      document.getElementById('status').textContent = 'ID ' + match[0] + ' identificado. Abrindo ficha...';
      try { if (qrReader) await qrReader.stop(); } catch (err) {}
      window.location.href = APP_URL + '?ptl=' + encodeURIComponent(match[0]) + '&via=qr';
    }

    async function cancelScanner() {
      document.getElementById('loadingOverlay').classList.remove('hidden');
      document.getElementById('loadingOverlay').querySelector('strong').textContent = 'Voltando ao início';
      document.getElementById('loadingOverlay').querySelector('p').textContent = 'Aguarde…';
      try { if (qrReader && qrReader.isScanning) await qrReader.stop(); } catch (err) {}
      window.location.href = APP_URL + '?manual=1';
    }

    window.addEventListener('load', startScanner);
    window.addEventListener('load', () => processPhotoQueue_(false));
  </script>
  <script src="./pwa-register.js" data-pwa-register defer></script>
</body>
</html>


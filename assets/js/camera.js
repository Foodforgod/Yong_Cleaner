/**
 * Clear Scanner Camera Interface Module
 * Uses navigator.mediaDevices.getUserMedia() with camera switching,
 * live edge detection overlay, multi-page capture, and gallery import.
 */
window.ClearScannerCamera = (function () {
  let stream = null;
  let videoDevices = [];
  let currentDeviceIdx = 0;
  let useRearPreferred = true;
  let rafId = null;
  let capturedPages = []; // [{ canvas, dataUrl, corners }]
  let onCompleteCallback = null;

  function open(options = {}) {
    capturedPages = Array.isArray(options.initialPages) ? options.initialPages.slice() : [];
    onCompleteCallback = options.onComplete || null;

    const modal = document.getElementById('cameraOverlay');
    const errBox = document.getElementById('cameraErrorBox');
    if (errBox) {
      errBox.classList.add('d-none');
      errBox.textContent = '';
    }
    if (modal) {
      modal.classList.remove('d-none');
    }

    renderStrip();
    startCamera();
  }

  async function enumerateCameras() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return [];
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      videoDevices = devices.filter((d) => d.kind === 'videoinput');
      return videoDevices;
    } catch (e) {
      return [];
    }
  }

  async function startCamera() {
    stopStreamOnly();

    const videoEl = document.getElementById('cameraVideo');
    const errBox = document.getElementById('cameraErrorBox');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCameraError('Camera API (getUserMedia) is not supported in this browser or context. Use HTTPS or localhost, or import images from your gallery.');
      return;
    }

    await enumerateCameras();

    let constraints;
    if (videoDevices.length > 0 && currentDeviceIdx < videoDevices.length && !useRearPreferred) {
      constraints = {
        video: { deviceId: { exact: videoDevices[currentDeviceIdx].deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      };
    } else {
      constraints = {
        video: {
          facingMode: useRearPreferred ? { ideal: 'environment' } : { ideal: 'user' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      };
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (videoEl) {
        videoEl.srcObject = stream;
        await videoEl.play();
      }
      if (errBox) errBox.classList.add('d-none');
      await enumerateCameras();
      startOverlayLoop();
    } catch (err) {
      // Fallback attempt with basic video constraint
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play();
        }
        if (errBox) errBox.classList.add('d-none');
        startOverlayLoop();
      } catch (err2) {
        showCameraError('Unable to access camera (' + (err2.message || err.message || 'Permission denied') + '). You can still import images from your gallery.');
      }
    }
  }

  function showCameraError(msg) {
    const errBox = document.getElementById('cameraErrorBox');
    if (errBox) {
      errBox.textContent = msg;
      errBox.classList.remove('d-none');
    }
  }

  function startOverlayLoop() {
    stopOverlayLoop();
    const videoEl = document.getElementById('cameraVideo');
    const overlayCanvas = document.getElementById('cameraOverlayCanvas');
    if (!videoEl || !overlayCanvas) return;

    const workCanvas = document.createElement('canvas');
    const workCtx = workCanvas.getContext('2d');

    let lastDetectTime = 0;
    let currentCorners = null;

    function tick(now) {
      if (videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        const rect = videoEl.getBoundingClientRect();
        const cw = Math.max(1, Math.round(rect.width));
        const ch = Math.max(1, Math.round(rect.height));
        if (overlayCanvas.width !== cw || overlayCanvas.height !== ch) {
          overlayCanvas.width = cw;
          overlayCanvas.height = ch;
        }

        if (now - lastDetectTime > 260) {
          lastDetectTime = now;
          const sw = 320;
          const sh = Math.max(1, Math.round((videoEl.videoHeight / videoEl.videoWidth) * sw));
          workCanvas.width = sw;
          workCanvas.height = sh;
          workCtx.drawImage(videoEl, 0, 0, sw, sh);
          const detected = window.ClearScannerVision.detectDocumentCorners(workCanvas);
          currentCorners = detected.map((pt) => ({
            x: (pt.x / sw) * cw,
            y: (pt.y / sh) * ch,
          }));
        }

        const octx = overlayCanvas.getContext('2d');
        octx.clearRect(0, 0, cw, ch);

        if (currentCorners && currentCorners.length === 4) {
          octx.save();
          octx.strokeStyle = '#42a5f5';
          octx.lineWidth = 3;
          octx.fillStyle = 'rgba(21, 101, 192, 0.16)';
          octx.beginPath();
          octx.moveTo(currentCorners[0].x, currentCorners[0].y);
          for (let i = 1; i < 4; i++) {
            octx.lineTo(currentCorners[i].x, currentCorners[i].y);
          }
          octx.closePath();
          octx.fill();
          octx.stroke();

          for (const pt of currentCorners) {
            octx.beginPath();
            octx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
            octx.fillStyle = '#ffffff';
            octx.fill();
            octx.strokeStyle = '#1565c0';
            octx.lineWidth = 2;
            octx.stroke();
          }
          octx.restore();
        }
      }
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
  }

  function stopOverlayLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function stopStreamOnly() {
    stopOverlayLoop();
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
  }

  function close() {
    stopStreamOnly();
    const modal = document.getElementById('cameraOverlay');
    if (modal) modal.classList.add('d-none');
  }

  async function switchCamera() {
    if (videoDevices.length > 1) {
      currentDeviceIdx = (currentDeviceIdx + 1) % videoDevices.length;
      useRearPreferred = false;
    } else {
      useRearPreferred = !useRearPreferred;
    }
    await startCamera();
  }

  function captureFrame() {
    const videoEl = document.getElementById('cameraVideo');
    if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth <= 0) {
      showCameraError('Camera is not ready yet.');
      return;
    }

    const capCanvas = document.createElement('canvas');
    capCanvas.width = videoEl.videoWidth;
    capCanvas.height = videoEl.videoHeight;
    const ctx = capCanvas.getContext('2d');
    ctx.drawImage(videoEl, 0, 0, capCanvas.width, capCanvas.height);

    const corners = window.ClearScannerVision.detectDocumentCorners(capCanvas);
    capturedPages.push({
      canvas: capCanvas,
      dataUrl: capCanvas.toDataURL('image/jpeg', 0.92),
      corners: corners,
      filter: 'Original',
      rotation: 0,
    });

    renderStrip();
  }

  function addImportedCanvases(canvases) {
    for (const c of canvases) {
      const corners = window.ClearScannerVision.detectDocumentCorners(c);
      capturedPages.push({
        canvas: c,
        dataUrl: c.toDataURL('image/jpeg', 0.92),
        corners: corners,
        filter: 'Original',
        rotation: 0,
      });
    }
    renderStrip();
  }

  function renderStrip() {
    const countEl = document.getElementById('cameraPageCount');
    const stripEl = document.getElementById('cameraThumbStrip');
    const nextBtn = document.getElementById('btnCameraNext');

    if (countEl) {
      countEl.textContent = String(capturedPages.length);
    }
    if (nextBtn) {
      nextBtn.disabled = capturedPages.length === 0;
    }
    if (!stripEl) return;

    stripEl.innerHTML = '';
    capturedPages.forEach((p, idx) => {
      const img = document.createElement('img');
      img.src = p.dataUrl;
      img.className = 'cs-thumb-item';
      img.title = 'Captured Page ' + (idx + 1);
      stripEl.appendChild(img);
    });
  }

  function proceedToEditor() {
    if (capturedPages.length === 0) return;
    const items = capturedPages.slice();
    close();
    if (typeof onCompleteCallback === 'function') {
      onCompleteCallback(items);
    }
  }

  return {
    open,
    close,
    switchCamera,
    captureFrame,
    addImportedCanvases,
    proceedToEditor,
  };
})();

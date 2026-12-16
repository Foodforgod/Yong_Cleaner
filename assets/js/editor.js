/**
 * Clear Scanner Crop & Image Editor Module
 * Supports:
 * - Mode A: Crop Mode (4 draggable corners, Auto Detect, Reset, Rotate Left/Right, Apply Crop)
 * - Mode B: Filter / Enhancement Mode (Original, Photo, Document, Clear, Color, Black & White + Crop, Rotate Left/Right, Apply All, Done)
 * - Batch Page Editing (page thumbnails, switch pages, add more via camera/import, save to backend)
 */
window.ClearScannerEditor = (function () {
  const FILTERS = ['Original', 'Photo', 'Document', 'Clear', 'Color', 'Black & White'];

  let pages = []; // each: { id?, originalCanvas, workingCanvas, filteredCanvas, corners, filter, rotation }
  let activeIdx = 0;
  let mode = 'crop'; // 'crop' | 'filter'
  let targetDocId = null;
  let targetFolderId = null;
  let defaultTitle = '';
  let onSavedCallback = null;

  let draggingCornerIdx = -1;

  function open(config = {}) {
    targetDocId = config.documentId || null;
    targetFolderId = config.folderId || null;
    defaultTitle = config.defaultTitle || '';
    onSavedCallback = config.onSaved || null;

    const rawItems = Array.isArray(config.items) ? config.items : [];
    pages = rawItems.map((item) => {
      const orig = cloneCanvas(item.canvas);
      const work = cloneCanvas(item.canvas);
      const corners = item.corners && item.corners.length === 4
        ? window.ClearScannerVision.orderCorners(item.corners)
        : window.ClearScannerVision.detectDocumentCorners(work);
      const filter = FILTERS.includes(item.filter) ? item.filter : 'Original';
      const rotation = Number(item.rotation || 0);
      const filtered = window.ClearScannerVision.applyFilter(work, filter);
      return {
        pageId: item.pageId || null,
        originalCanvas: orig,
        workingCanvas: work,
        filteredCanvas: filtered,
        corners: corners,
        filter: filter,
        rotation: rotation,
      };
    });

    activeIdx = 0;
    mode = config.initialMode === 'filter' ? 'filter' : 'crop';

    const overlay = document.getElementById('editorOverlay');
    if (overlay) overlay.classList.remove('d-none');

    bindCornerEvents();
    switchMode(mode);
    renderThumbnails();
    renderStage();
  }

  function close() {
    unbindCornerEvents();
    const overlay = document.getElementById('editorOverlay');
    if (overlay) overlay.classList.add('d-none');
  }

  function cloneCanvas(src) {
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  }

  function currentPage() {
    return pages[activeIdx] || null;
  }

  function switchMode(newMode) {
    mode = newMode === 'filter' ? 'filter' : 'crop';
    const cropPanel = document.getElementById('editorCropControls');
    const filterPanel = document.getElementById('editorFilterControls');
    const btnCropTab = document.getElementById('btnModeCrop');
    const btnFilterTab = document.getElementById('btnModeFilter');

    if (mode === 'crop') {
      cropPanel?.classList.remove('d-none');
      filterPanel?.classList.add('d-none');
      btnCropTab?.classList.add('active');
      btnFilterTab?.classList.remove('active');
    } else {
      cropPanel?.classList.add('d-none');
      filterPanel?.classList.remove('d-none');
      btnCropTab?.classList.remove('active');
      btnFilterTab?.classList.add('active');
    }

    renderFilterButtons();
    renderStage();
  }

  function renderFilterButtons() {
    const container = document.getElementById('editorFilterList');
    if (!container) return;
    const p = currentPage();
    const activeFilter = p ? p.filter : 'Original';

    container.innerHTML = '';
    FILTERS.forEach((fName) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-sm ' + (fName === activeFilter ? 'btn-primary' : 'btn-outline-light');
      btn.textContent = fName;
      btn.onclick = () => {
        if (!p) return;
        p.filter = fName;
        p.filteredCanvas = window.ClearScannerVision.applyFilter(p.workingCanvas, p.filter);
        renderFilterButtons();
        renderThumbnails();
        renderStage();
      };
      container.appendChild(btn);
    });
  }

  function renderThumbnails() {
    const strip = document.getElementById('editorThumbStrip');
    if (!strip) return;
    strip.innerHTML = '';

    pages.forEach((p, idx) => {
      const img = document.createElement('img');
      img.src = p.filteredCanvas.toDataURL('image/jpeg', 0.75);
      img.className = 'cs-thumb-item' + (idx === activeIdx ? ' active' : '');
      img.title = 'Page ' + (idx + 1);
      img.onclick = () => {
        activeIdx = idx;
        renderThumbnails();
        renderFilterButtons();
        renderStage();
      };
      strip.appendChild(img);
    });
  }

  function renderStage() {
    const p = currentPage();
    const canvas = document.getElementById('editorCanvas');
    const handlesWrap = document.getElementById('editorHandlesWrap');
    if (!p || !canvas || !handlesWrap) return;

    const displaySrc = mode === 'crop' ? p.workingCanvas : p.filteredCanvas;
    canvas.width = displaySrc.width;
    canvas.height = displaySrc.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(displaySrc, 0, 0);

    handlesWrap.innerHTML = '';
    if (mode !== 'crop') {
      return;
    }

    // Draw polygon overlay on canvas
    if (p.corners && p.corners.length === 4) {
      ctx.save();
      ctx.strokeStyle = '#42a5f5';
      ctx.lineWidth = Math.max(2, Math.round(canvas.width / 250));
      ctx.fillStyle = 'rgba(21, 101, 192, 0.14)';
      ctx.beginPath();
      ctx.moveTo(p.corners[0].x, p.corners[0].y);
      for (let i = 1; i < 4; i++) {
        ctx.lineTo(p.corners[i].x, p.corners[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const rect = canvas.getBoundingClientRect();
      const scaleX = rect.width / canvas.width;
      const scaleY = rect.height / canvas.height;

      p.corners.forEach((pt, idx) => {
        const handle = document.createElement('div');
        handle.className = 'cs-corner-handle';
        handle.style.left = (pt.x * scaleX) + 'px';
        handle.style.top = (pt.y * scaleY) + 'px';
        handle.dataset.cornerIndex = String(idx);
        handle.onpointerdown = (e) => {
          e.preventDefault();
          e.stopPropagation();
          draggingCornerIdx = idx;
        };
        handlesWrap.appendChild(handle);
      });
    }
  }

  function onPointerMove(e) {
    if (draggingCornerIdx < 0) return;
    const p = currentPage();
    const canvas = document.getElementById('editorCanvas');
    if (!p || !canvas) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = Math.max(0, Math.min(canvas.width, ((e.clientX - rect.left) / rect.width) * canvas.width));
    const ny = Math.max(0, Math.min(canvas.height, ((e.clientY - rect.top) / rect.height) * canvas.height));

    p.corners[draggingCornerIdx] = { x: nx, y: ny };
    renderStage();
  }

  function onPointerUp() {
    if (draggingCornerIdx >= 0) {
      const p = currentPage();
      if (p) {
        p.corners = window.ClearScannerVision.orderCorners(p.corners);
      }
      draggingCornerIdx = -1;
      renderStage();
    }
  }

  function bindCornerEvents() {
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  }

  function unbindCornerEvents() {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
  }

  function autoDetect() {
    const p = currentPage();
    if (!p) return;
    p.corners = window.ClearScannerVision.detectDocumentCorners(p.workingCanvas);
    renderStage();
  }

  function resetCrop() {
    const p = currentPage();
    if (!p) return;
    p.workingCanvas = cloneCanvas(p.originalCanvas);
    p.rotation = 0;
    p.corners = window.ClearScannerVision.detectDocumentCorners(p.workingCanvas);
    p.filteredCanvas = window.ClearScannerVision.applyFilter(p.workingCanvas, p.filter);
    renderThumbnails();
    renderStage();
  }

  function rotate(deg) {
    const p = currentPage();
    if (!p) return;
    p.workingCanvas = window.ClearScannerVision.rotateCanvas(p.workingCanvas, deg);
    p.originalCanvas = window.ClearScannerVision.rotateCanvas(p.originalCanvas, deg);
    p.rotation = (((p.rotation + deg) % 360) + 360) % 360;
    p.corners = window.ClearScannerVision.detectDocumentCorners(p.workingCanvas);
    p.filteredCanvas = window.ClearScannerVision.applyFilter(p.workingCanvas, p.filter);
    renderThumbnails();
    renderStage();
  }

  function applyCrop() {
    const p = currentPage();
    if (!p || !p.corners || p.corners.length !== 4) return;
    const cropped = window.ClearScannerVision.applyPerspectiveCrop(p.workingCanvas, p.corners);
    p.workingCanvas = cropped;
    p.corners = [
      { x: 0, y: 0 },
      { x: cropped.width, y: 0 },
      { x: cropped.width, y: cropped.height },
      { x: 0, y: cropped.height },
    ];
    p.filteredCanvas = window.ClearScannerVision.applyFilter(p.workingCanvas, p.filter);
    switchMode('filter');
    renderThumbnails();
  }

  function applyFilterToAll() {
    const p = currentPage();
    if (!p) return;
    const chosen = p.filter;
    pages.forEach((item) => {
      item.filter = chosen;
      item.filteredCanvas = window.ClearScannerVision.applyFilter(item.workingCanvas, chosen);
    });
    renderThumbnails();
    renderStage();
  }

  function appendPages(newCanvases) {
    for (const c of newCanvases) {
      const orig = cloneCanvas(c);
      const work = cloneCanvas(c);
      const corners = window.ClearScannerVision.detectDocumentCorners(work);
      const filtered = window.ClearScannerVision.applyFilter(work, 'Original');
      pages.push({
        pageId: null,
        originalCanvas: orig,
        workingCanvas: work,
        filteredCanvas: filtered,
        corners,
        filter: 'Original',
        rotation: 0,
      });
    }
    activeIdx = Math.max(0, pages.length - newCanvases.length);
    renderThumbnails();
    renderStage();
  }

  async function savePages() {
    if (pages.length === 0) return;

    let docId = targetDocId;
    if (!docId) {
      const title = defaultTitle || ('Scan ' + new Date().toISOString().slice(0, 16).replace('T', ' '));
      const res = await fetch('api/documents.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, folder_id: targetFolderId }),
      });
      const data = await res.json();
      if (!data.success) {
        alert(data.error || 'Failed to create document.');
        return;
      }
      docId = data.document.id;
    }

    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const procBlob = await window.ClearScannerVision.canvasToBlob(p.filteredCanvas, 'image/jpeg', 0.92);
      const origBlob = await window.ClearScannerVision.canvasToBlob(p.originalCanvas, 'image/jpeg', 0.92);

      const fd = new FormData();
      fd.append('image', procBlob, 'page_' + (i + 1) + '.jpg');
      fd.append('original_image', origBlob, 'orig_' + (i + 1) + '.jpg');
      fd.append('filter_type', p.filter);
      fd.append('rotation', String(p.rotation));
      fd.append('crop_corners', JSON.stringify(p.corners));

      let url = 'api/pages.php';
      let method = 'POST';
      if (p.pageId) {
        fd.append('page_id', String(p.pageId));
        method = 'PUT';
      } else {
        fd.append('document_id', String(docId));
      }

      const r = await fetch(url, { method, body: fd });
      const j = await r.json();
      if (!j.success) {
        alert(j.error || 'Failed saving page ' + (i + 1));
        return;
      }
    }

    close();
    if (typeof onSavedCallback === 'function') {
      onSavedCallback(docId);
    }
  }

  return {
    open,
    close,
    switchMode,
    autoDetect,
    resetCrop,
    rotate,
    applyCrop,
    applyFilterToAll,
    appendPages,
    savePages,
  };
})();

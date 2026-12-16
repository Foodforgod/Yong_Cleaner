/**
 * Clear Scanner OCR Module (Tesseract.js)
 */
window.ClearScannerOCR = (function () {
  let currentDocId = null;
  let currentPages = [];
  let currentPageId = null;

  async function openForDocument(doc) {
    currentDocId = doc.id;
    currentPages = Array.isArray(doc.pages) ? doc.pages : [];
    currentPageId = currentPages.length > 0 ? currentPages[0].id : null;

    const modalEl = document.getElementById('ocrModal');
    const sel = document.getElementById('ocrPageSelect');
    const txtArea = document.getElementById('ocrTextArea');
    const statusEl = document.getElementById('ocrStatusText');

    if (sel) {
      sel.innerHTML = '';
      currentPages.forEach((p, idx) => {
        const opt = document.createElement('option');
        opt.value = String(p.id);
        opt.textContent = 'Page ' + (idx + 1);
        sel.appendChild(opt);
      });
      if (currentPageId) sel.value = String(currentPageId);
      sel.onchange = async () => {
        currentPageId = Number(sel.value);
        await loadSavedOcr(currentPageId);
      };
    }

    if (statusEl) statusEl.textContent = 'Ready (English - eng)';
    if (txtArea) txtArea.value = '';
    if (currentPageId) await loadSavedOcr(currentPageId);
    if (modalEl && window.bootstrap) window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }

  async function loadSavedOcr(pageId) {
    const txtArea = document.getElementById('ocrTextArea');
    const statusEl = document.getElementById('ocrStatusText');
    try {
      const res = await fetch('api/ocr.php?page_id=' + encodeURIComponent(pageId) + '&language=eng');
      const data = await res.json();
      if (data.success && data.ocr) {
        if (txtArea) txtArea.value = data.ocr.extracted_text || '';
        if (statusEl) {
          statusEl.textContent = data.ocr.updated_at
            ? ('Saved OCR (eng) • Updated ' + data.ocr.updated_at)
            : 'No saved OCR yet (eng)';
        }
      }
    } catch (e) {
      if (statusEl) statusEl.textContent = 'Could not load OCR record.';
    }
  }

  async function runRecognitionOnPage(page) {
    const statusEl = document.getElementById('ocrStatusText');
    if (!page) return '';
    const imgUrl = 'api/file.php?token=' + encodeURIComponent(page.file_token) + '&type=page';
    if (typeof window.Tesseract !== 'undefined' && typeof window.Tesseract.recognize === 'function') {
      if (statusEl) statusEl.textContent = 'Recognizing text with Tesseract.js (eng)...';
      const result = await window.Tesseract.recognize(imgUrl, 'eng', {
        langPath: 'libraries/tesseract',
        logger: (m) => {
          if (m && m.status && statusEl) {
            const pct = typeof m.progress === 'number' ? ' (' + Math.round(m.progress * 100) + '%)' : '';
            statusEl.textContent = m.status + pct;
          }
        },
      });
      return (result && result.data && result.data.text) ? result.data.text.trim() : '';
    }
    if (statusEl) {
      statusEl.textContent = 'Tesseract.js library not found in libraries/tesseract/. Enter or edit extracted text manually and save.';
    }
    return '';
  }

  async function recognizeCurrentPage() {
    const page = currentPages.find((p) => Number(p.id) === Number(currentPageId)) || currentPages[0];
    if (!page) return;
    const txtArea = document.getElementById('ocrTextArea');
    const text = await runRecognitionOnPage(page);
    if (txtArea && text) txtArea.value = text;
  }

  async function recognizeAllPages() {
    if (currentPages.length === 0) return;
    const txtArea = document.getElementById('ocrTextArea');
    const statusEl = document.getElementById('ocrStatusText');
    const combined = [];
    for (let i = 0; i < currentPages.length; i++) {
      const p = currentPages[i];
      if (statusEl) statusEl.textContent = 'Processing page ' + (i + 1) + ' of ' + currentPages.length + '...';
      const text = await runRecognitionOnPage(p);
      if (text) {
        await saveOcrForPage(p.id, text);
        combined.push('--- Page ' + (i + 1) + ' ---\n' + text);
      }
    }
    if (txtArea) txtArea.value = combined.join('\n\n');
    if (statusEl) statusEl.textContent = 'Completed full document OCR for ' + currentPages.length + ' page(s).';
  }

  async function saveOcrForPage(pageId, text) {
    const res = await fetch('api/ocr.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        document_id: currentDocId,
        page_id: pageId,
        language: 'eng',
        extracted_text: text,
      }),
    });
    return res.json();
  }

  async function saveCurrentText() {
    const txtArea = document.getElementById('ocrTextArea');
    const statusEl = document.getElementById('ocrStatusText');
    if (!currentPageId || !txtArea) return;
    const data = await saveOcrForPage(currentPageId, txtArea.value);
    if (data.success && statusEl) statusEl.textContent = 'Saved OCR text to database.';
  }

  async function copyText() {
    const txtArea = document.getElementById('ocrTextArea');
    if (!txtArea) return;
    try {
      await navigator.clipboard.writeText(txtArea.value);
      const statusEl = document.getElementById('ocrStatusText');
      if (statusEl) statusEl.textContent = 'Copied OCR text to clipboard.';
    } catch (e) {
      txtArea.select();
      document.execCommand('copy');
    }
  }

  return { openForDocument, recognizeCurrentPage, recognizeAllPages, saveCurrentText, copyText };
})();

/**
 * Clear Scanner PDF & JPG Export / Merge / Share / Print Module
 */
window.ClearScannerPdf = (function () {
  const PAGE_SIZES = {
    A4: [595.28, 841.89],
    Letter: [612.0, 792.0],
    Legal: [612.0, 1008.0],
  };

  let lastGeneratedBlob = null;
  let lastGeneratedFilename = 'ClearScanner.pdf';

  async function fetchImageArrayBuffer(token, type = 'page') {
    const url = 'api/file.php?token=' + encodeURIComponent(token) + '&type=' + encodeURIComponent(type);
    const res = await fetch(url);
    if (!res.ok) throw new Error('Failed to load page image');
    const buf = await res.arrayBuffer();
    const mime = res.headers.get('Content-Type') || 'image/jpeg';
    return { buf, mime };
  }

  async function buildPdfBlobFromPages(pages, pageSize = 'A4', title = 'Clear Scanner Document') {
    const dims = PAGE_SIZES[pageSize] || PAGE_SIZES.A4;
    const [pageW, pageH] = dims;
    const margin = 24;

    if (typeof window.PDFLib !== 'undefined' && window.PDFLib.PDFDocument) {
      const { PDFDocument } = window.PDFLib;
      const pdfDoc = await PDFDocument.create();
      pdfDoc.setTitle(title);

      for (const p of pages) {
        const { buf, mime } = await fetchImageArrayBuffer(p.file_token, 'page');
        const embedded = mime.includes('png') ? await pdfDoc.embedPng(buf) : await pdfDoc.embedJpg(buf);
        const pdfPage = pdfDoc.addPage([pageW, pageH]);
        const availW = pageW - margin * 2;
        const availH = pageH - margin * 2;
        const scale = Math.min(availW / embedded.width, availH / embedded.height);
        const drawW = embedded.width * scale;
        const drawH = embedded.height * scale;
        const x = (pageW - drawW) / 2;
        const y = (pageH - drawH) / 2;
        pdfPage.drawImage(embedded, { x, y, width: drawW, height: drawH });
      }

      const bytes = await pdfDoc.save();
      return new Blob([bytes], { type: 'application/pdf' });
    }

    const objects = [];
    const addObj = (content) => {
      objects.push(content);
      return objects.length;
    };

    const catalogId = addObj('');
    const pagesId = addObj('');
    const pageObjIds = [];

    for (const p of pages) {
      const canvas = await window.ClearScannerVision.loadImageToCanvas(
        'api/file.php?token=' + encodeURIComponent(p.file_token) + '&type=page'
      );
      const blob = await window.ClearScannerVision.canvasToBlob(canvas, 'image/jpeg', 0.88);
      const imgBytes = new Uint8Array(await blob.arrayBuffer());
      const imgId = addObj(null);
      const contentId = addObj('');
      const pObjId = addObj('');
      pageObjIds.push({ pObjId, imgId, contentId, imgW: canvas.width, imgH: canvas.height, imgBytes });
    }

    const kidRefs = pageObjIds.map((item) => item.pObjId + ' 0 R').join(' ');
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${kidRefs}] /Count ${pageObjIds.length} >>`;
    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;

    for (const item of pageObjIds) {
      const availW = pageW - margin * 2;
      const availH = pageH - margin * 2;
      const scale = Math.min(availW / item.imgW, availH / item.imgH);
      const drawW = (item.imgW * scale).toFixed(2);
      const drawH = (item.imgH * scale).toFixed(2);
      const x = ((pageW - item.imgW * scale) / 2).toFixed(2);
      const y = ((pageH - item.imgH * scale) / 2).toFixed(2);

      const streamStr = `q ${drawW} 0 0 ${drawH} ${x} ${y} cm /Im1 Do Q\n`;
      objects[item.contentId - 1] = `<< /Length ${streamStr.length} >>\nstream\n${streamStr}endstream`;
      objects[item.pObjId - 1] = `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im1 ${item.imgId} 0 R >> >> /Contents ${item.contentId} 0 R >>`;
      objects[item.imgId - 1] = {
        dict: `<< /Type /XObject /Subtype /Image /Width ${item.imgW} /Height ${item.imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${item.imgBytes.length} >>\nstream\n`,
        bytes: item.imgBytes,
      };
    }

    const chunks = [];
    const header = '%PDF-1.4\n';
    chunks.push(new TextEncoder().encode(header));
    const offsets = [0];
    let currentOffset = header.length;

    for (let i = 0; i < objects.length; i++) {
      offsets.push(currentOffset);
      const objHeader = `${i + 1} 0 obj\n`;
      const objFooter = `\nendobj\n`;
      const val = objects[i];
      if (typeof val === 'string') {
        const enc = new TextEncoder().encode(objHeader + val + objFooter);
        chunks.push(enc);
        currentOffset += enc.length;
      } else {
        const hEnc = new TextEncoder().encode(objHeader + val.dict);
        const fEnc = new TextEncoder().encode('\nendstream' + objFooter);
        chunks.push(hEnc);
        chunks.push(val.bytes);
        chunks.push(fEnc);
        currentOffset += hEnc.length + val.bytes.length + fEnc.length;
      }
    }

    const xrefPos = currentOffset;
    let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) {
      xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    }
    xref += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
    chunks.push(new TextEncoder().encode(xref));

    return new Blob(chunks, { type: 'application/pdf' });
  }

  async function openPdfPreview(pages, title = 'Document', pageSize = 'A4') {
    if (!Array.isArray(pages) || pages.length === 0) {
      alert('No pages available to export.');
      return;
    }
    const blob = await buildPdfBlobFromPages(pages, pageSize, title);
    const safeName = title.replace(/[^a-zA-Z0-9_\-]/g, '_') + '.pdf';
    lastGeneratedBlob = blob;
    lastGeneratedFilename = safeName;

    const url = URL.createObjectURL(blob);
    const modalEl = document.getElementById('pdfPreviewModal');
    const frame = document.getElementById('pdfPreviewFrame');
    if (frame) frame.src = url;
    if (modalEl && window.bootstrap) window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }

  function downloadLastPdf() {
    if (lastGeneratedBlob) triggerDownload(lastGeneratedBlob, lastGeneratedFilename);
  }

  function printLastPdf() {
    if (!lastGeneratedBlob) return;
    const url = URL.createObjectURL(lastGeneratedBlob);
    const win = window.open(url, '_blank');
    if (win) win.onload = () => { try { win.print(); } catch (e) {} };
  }

  async function shareOrEmailFile(blob, filename, subject = 'Clear Scanner Document', bodyText = 'Shared from Clear Scanner') {
    if (!blob) return;
    const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ title: subject, text: bodyText, files: [file] });
        return;
      } catch (e) {}
    }
    triggerDownload(blob, filename);
    const body = encodeURIComponent(bodyText + '\n\n(Please attach the downloaded file: ' + filename + ')');
    window.location.href = 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + body;
  }

  async function shareLastPdf() {
    await shareOrEmailFile(lastGeneratedBlob, lastGeneratedFilename, lastGeneratedFilename, 'Sharing PDF generated with Clear Scanner.');
  }

  async function emailLastPdf() {
    await shareOrEmailFile(lastGeneratedBlob, lastGeneratedFilename, lastGeneratedFilename, 'Please find the attached PDF from Clear Scanner.');
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function exportPagesAsJpg(pages, docTitle = 'Page') {
    if (!Array.isArray(pages) || pages.length === 0) return;
    const previewModal = document.getElementById('jpgPreviewModal');
    const previewContainer = document.getElementById('jpgPreviewList');
    if (previewContainer) previewContainer.innerHTML = '';

    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const canvas = await window.ClearScannerVision.loadImageToCanvas(
        'api/file.php?token=' + encodeURIComponent(p.file_token) + '&type=page'
      );
      const blob = await window.ClearScannerVision.canvasToBlob(canvas, 'image/jpeg', 0.92);
      const url = URL.createObjectURL(blob);
      const fname = `${docTitle.replace(/[^a-zA-Z0-9_\-]/g, '_')}_page_${p.page_order || (i + 1)}.jpg`;

      if (previewContainer) {
        const card = document.createElement('div');
        card.className = 'card p-2 mb-3';
        card.innerHTML = `
          <img src="${url}" class="img-fluid rounded mb-2" alt="${fname}">
          <div class="d-flex flex-wrap gap-2 justify-content-between align-items-center">
            <span class="small fw-semibold">${fname}</span>
            <div class="d-flex gap-2">
              <button type="button" class="btn btn-sm btn-primary btn-dl"><i class="fas fa-download me-1"></i>Download</button>
              <button type="button" class="btn btn-sm btn-outline-primary btn-share"><i class="fas fa-share-alt me-1"></i>Share</button>
              <button type="button" class="btn btn-sm btn-outline-secondary btn-email"><i class="fas fa-envelope me-1"></i>Email</button>
            </div>
          </div>
        `;
        card.querySelector('.btn-dl').onclick = () => triggerDownload(blob, fname);
        card.querySelector('.btn-share').onclick = () => shareOrEmailFile(blob, fname, fname, 'Shared JPG from Clear Scanner');
        card.querySelector('.btn-email').onclick = () => shareOrEmailFile(blob, fname, fname, 'Attached JPG from Clear Scanner');
        previewContainer.appendChild(card);
      } else {
        triggerDownload(blob, fname);
      }
    }

    if (previewModal && window.bootstrap) window.bootstrap.Modal.getOrCreateInstance(previewModal).show();
  }

  return {
    buildPdfBlobFromPages,
    openPdfPreview,
    downloadLastPdf,
    printLastPdf,
    shareLastPdf,
    emailLastPdf,
    exportPagesAsJpg,
    triggerDownload,
  };
})();

/**
 * Clear Scanner Vision & Image Processing Module
 */
window.ClearScannerVision = (function () {
  function isOpenCvReady() {
    return typeof window.cv !== 'undefined' && typeof window.cv.Mat === 'function';
  }

  function orderCorners(points) {
    if (!Array.isArray(points) || points.length !== 4) return points;
    const pts = points.map((p) => ({ x: Number(p.x), y: Number(p.y) }));
    pts.sort((a, b) => a.y - b.y);
    const top = pts.slice(0, 2).sort((a, b) => a.x - b.x);
    const bottom = pts.slice(2, 4).sort((a, b) => a.x - b.x);
    return [
      { x: top[0].x, y: top[0].y },
      { x: top[1].x, y: top[1].y },
      { x: bottom[1].x, y: bottom[1].y },
      { x: bottom[0].x, y: bottom[0].y },
    ];
  }

  function detectDocumentCorners(sourceCanvas) {
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const padX = Math.round(w * 0.06);
    const padY = Math.round(h * 0.06);
    const fallbackRect = [
      { x: padX, y: padY },
      { x: w - padX, y: padY },
      { x: w - padX, y: h - padY },
      { x: padX, y: h - padY },
    ];
    if (!w || !h) return fallbackRect;

    if (isOpenCvReady()) {
      try {
        const cv = window.cv;
        const src = cv.imread(sourceCanvas);
        const gray = new cv.Mat();
        const blurred = new cv.Mat();
        const edged = new cv.Mat();
        const contours = new cv.MatVector();
        const hierarchy = new cv.Mat();

        cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY, 0);
        cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0);
        cv.Canny(blurred, edged, 50, 150);

        const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));
        cv.dilate(edged, edged, kernel);
        cv.findContours(edged, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);

        let bestQuad = null;
        let bestArea = w * h * 0.15;

        for (let i = 0; i < contours.size(); i++) {
          const cnt = contours.get(i);
          const area = cv.contourArea(cnt);
          if (area > bestArea && area < w * h * 0.98) {
            const peri = cv.arcLength(cnt, true);
            const approx = new cv.Mat();
            cv.approxPolyDP(cnt, approx, 0.02 * peri, true);
            if (approx.rows === 4) {
              bestArea = area;
              bestQuad = [
                { x: approx.data32S[0], y: approx.data32S[1] },
                { x: approx.data32S[2], y: approx.data32S[3] },
                { x: approx.data32S[4], y: approx.data32S[5] },
                { x: approx.data32S[6], y: approx.data32S[7] },
              ];
            }
            approx.delete();
          }
          cnt.delete();
        }

        src.delete();
        gray.delete();
        blurred.delete();
        edged.delete();
        contours.delete();
        hierarchy.delete();
        kernel.delete();

        if (bestQuad) return orderCorners(bestQuad);
      } catch (e) {}
    }

    try {
      const sampleW = Math.min(320, w);
      const sampleH = Math.max(1, Math.round((h / w) * sampleW));
      const tmp = document.createElement('canvas');
      tmp.width = sampleW;
      tmp.height = sampleH;
      const tctx = tmp.getContext('2d');
      tctx.drawImage(sourceCanvas, 0, 0, sampleW, sampleH);
      const imgData = tctx.getImageData(0, 0, sampleW, sampleH).data;

      const lum = new Float32Array(sampleW * sampleH);
      for (let i = 0; i < sampleW * sampleH; i++) {
        const idx = i * 4;
        lum[i] = 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
      }

      const rowEnergy = new Float32Array(sampleH);
      const colEnergy = new Float32Array(sampleW);

      for (let y = 1; y < sampleH - 1; y++) {
        for (let x = 1; x < sampleW - 1; x++) {
          const i = y * sampleW + x;
          const mag = Math.hypot(lum[i + 1] - lum[i - 1], lum[i + sampleW] - lum[i - sampleW]);
          rowEnergy[y] += mag;
          colEnergy[x] += mag;
        }
      }

      let topY = Math.floor(sampleH * 0.04);
      let maxTop = -1;
      for (let y = topY; y < Math.floor(sampleH * 0.35); y++) {
        if (rowEnergy[y] > maxTop) { maxTop = rowEnergy[y]; topY = y; }
      }

      let bottomY = Math.floor(sampleH * 0.96);
      let maxBot = -1;
      for (let y = Math.floor(sampleH * 0.65); y < bottomY; y++) {
        if (rowEnergy[y] > maxBot) { maxBot = rowEnergy[y]; bottomY = y; }
      }

      let leftX = Math.floor(sampleW * 0.04);
      let maxLeft = -1;
      for (let x = leftX; x < Math.floor(sampleW * 0.35); x++) {
        if (colEnergy[x] > maxLeft) { maxLeft = colEnergy[x]; leftX = x; }
      }

      let rightX = Math.floor(sampleW * 0.96);
      let maxRight = -1;
      for (let x = Math.floor(sampleW * 0.65); x < rightX; x++) {
        if (colEnergy[x] > maxRight) { maxRight = colEnergy[x]; rightX = x; }
      }

      if (rightX - leftX > sampleW * 0.35 && bottomY - topY > sampleH * 0.35) {
        const sx = w / sampleW;
        const sy = h / sampleH;
        return orderCorners([
          { x: Math.round(leftX * sx), y: Math.round(topY * sy) },
          { x: Math.round(rightX * sx), y: Math.round(topY * sy) },
          { x: Math.round(rightX * sx), y: Math.round(bottomY * sy) },
          { x: Math.round(leftX * sx), y: Math.round(bottomY * sy) },
        ]);
      }
    } catch (e) {}

    return fallbackRect;
  }

  function solveLinearSystem(A, b) {
    const n = b.length;
    const M = A.map((row, i) => row.slice().concat(b[i]));
    for (let col = 0; col < n; col++) {
      let pivotRow = col;
      for (let row = col + 1; row < n; row++) {
        if (Math.abs(M[row][col]) > Math.abs(M[pivotRow][col])) pivotRow = row;
      }
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
      if (Math.abs(M[col][col]) < 1e-12) continue;
      for (let row = col + 1; row < n; row++) {
        const factor = M[row][col] / M[col][col];
        for (let k = col; k <= n; k++) M[row][k] -= factor * M[col][k];
      }
    }
    const x = new Array(n).fill(0);
    for (let row = n - 1; row >= 0; row--) {
      let sum = M[row][n];
      for (let col = row + 1; col < n; col++) sum -= M[row][col] * x[col];
      x[row] = Math.abs(M[row][row]) < 1e-12 ? 0 : sum / M[row][row];
    }
    return x;
  }

  function computeHomography(srcPts, dstPts) {
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const sx = srcPts[i].x, sy = srcPts[i].y;
      const dx = dstPts[i].x, dy = dstPts[i].y;
      A.push([dx, dy, 1, 0, 0, 0, -sx * dx, -sx * dy]);
      b.push(sx);
      A.push([0, 0, 0, dx, dy, 1, -sy * dx, -sy * dy]);
      b.push(sy);
    }
    const h = solveLinearSystem(A, b);
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }

  function applyPerspectiveCrop(sourceCanvas, corners) {
    const ordered = orderCorners(corners);
    const [tl, tr, br, bl] = ordered;
    const widthTop = Math.hypot(tr.x - tl.x, tr.y - tl.y);
    const widthBot = Math.hypot(br.x - bl.x, br.y - bl.y);
    const heightLeft = Math.hypot(bl.x - tl.x, bl.y - tl.y);
    const heightRight = Math.hypot(br.x - tr.x, br.y - tr.y);

    const outW = Math.max(100, Math.min(2400, Math.round(Math.max(widthTop, widthBot))));
    const outH = Math.max(100, Math.min(3200, Math.round(Math.max(heightLeft, heightRight))));

    if (isOpenCvReady()) {
      try {
        const cv = window.cv;
        const src = cv.imread(sourceCanvas);
        const srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [tl.x, tl.y, tr.x, tr.y, br.x, br.y, bl.x, bl.y]);
        const dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, outW, 0, outW, outH, 0, outH]);
        const M = cv.getPerspectiveTransform(srcTri, dstTri);
        const dst = new cv.Mat();
        cv.warpPerspective(src, dst, M, new cv.Size(outW, outH), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255, 255, 255, 255));
        const outCanvas = document.createElement('canvas');
        outCanvas.width = outW;
        outCanvas.height = outH;
        cv.imshow(outCanvas, dst);
        src.delete(); srcTri.delete(); dstTri.delete(); M.delete(); dst.delete();
        return outCanvas;
      } catch (e) {}
    }

    const H = computeHomography(ordered, [
      { x: 0, y: 0 }, { x: outW, y: 0 }, { x: outW, y: outH }, { x: 0, y: outH }
    ]);
    const sPixels = sourceCanvas.getContext('2d').getImageData(0, 0, sourceCanvas.width, sourceCanvas.height).data;
    const sw = sourceCanvas.width, sh = sourceCanvas.height;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    const outImg = outCtx.createImageData(outW, outH);
    const dPixels = outImg.data;

    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        const denom = H[6] * x + H[7] * y + H[8];
        if (Math.abs(denom) < 1e-9) continue;
        const sx = (H[0] * x + H[1] * y + H[2]) / denom;
        const sy = (H[3] * x + H[4] * y + H[5]) / denom;
        const ix = Math.floor(sx), iy = Math.floor(sy);
        const dstIdx = (y * outW + x) * 4;

        if (ix >= 0 && ix < sw - 1 && iy >= 0 && iy < sh - 1) {
          const fx = sx - ix, fy = sy - iy;
          const i00 = (iy * sw + ix) * 4;
          const i10 = (iy * sw + (ix + 1)) * 4;
          const i01 = ((iy + 1) * sw + ix) * 4;
          const i11 = ((iy + 1) * sw + (ix + 1)) * 4;
          for (let c = 0; c < 3; c++) {
            const topVal = sPixels[i00 + c] * (1 - fx) + sPixels[i10 + c] * fx;
            const botVal = sPixels[i01 + c] * (1 - fx) + sPixels[i11 + c] * fx;
            dPixels[dstIdx + c] = Math.round(topVal * (1 - fy) + botVal * fy);
          }
          dPixels[dstIdx + 3] = 255;
        } else {
          dPixels[dstIdx] = 255; dPixels[dstIdx + 1] = 255; dPixels[dstIdx + 2] = 255; dPixels[dstIdx + 3] = 255;
        }
      }
    }
    outCtx.putImageData(outImg, 0, 0);
    return outCanvas;
  }

  function rotateCanvas(sourceCanvas, angleDeg) {
    const norm = ((Number(angleDeg) % 360) + 360) % 360;
    const out = document.createElement('canvas');
    if (norm === 0) {
      out.width = sourceCanvas.width;
      out.height = sourceCanvas.height;
      out.getContext('2d').drawImage(sourceCanvas, 0, 0);
      return out;
    }
    if (norm === 90 || norm === 270) {
      out.width = sourceCanvas.height;
      out.height = sourceCanvas.width;
    } else {
      out.width = sourceCanvas.width;
      out.height = sourceCanvas.height;
    }
    const ctx = out.getContext('2d');
    ctx.translate(out.width / 2, out.height / 2);
    ctx.rotate((norm * Math.PI) / 180);
    ctx.drawImage(sourceCanvas, -sourceCanvas.width / 2, -sourceCanvas.height / 2);
    return out;
  }

  function clampByte(v) {
    return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
  }

  function applyFilter(sourceCanvas, filterName) {
    const out = document.createElement('canvas');
    out.width = sourceCanvas.width;
    out.height = sourceCanvas.height;
    const ctx = out.getContext('2d');
    ctx.drawImage(sourceCanvas, 0, 0);

    const name = filterName || 'Original';
    if (name === 'Original') return out;

    const imgData = ctx.getImageData(0, 0, out.width, out.height);
    const d = imgData.data;

    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], g = d[i + 1], b = d[i + 2];
      if (name === 'Photo') {
        const avg = (r + g + b) / 3;
        r = (avg + (r - avg) * 1.18 - 128) * 1.1 + 132;
        g = (avg + (g - avg) * 1.14 - 128) * 1.1 + 130;
        b = (avg + (b - avg) * 1.08 - 128) * 1.1 + 128;
      } else if (name === 'Document') {
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        r = g = b = gray > 215 ? 255 : (gray - 115) * 1.55 + 128;
      } else if (name === 'Clear') {
        r = (r - 128) * 1.2 + 138;
        g = (g - 128) * 1.2 + 138;
        b = (b - 128) * 1.2 + 138;
      } else if (name === 'Color') {
        const avg = (r + g + b) / 3;
        r = (avg + (r - avg) * 1.42 - 128) * 1.15 + 134;
        g = (avg + (g - avg) * 1.42 - 128) * 1.15 + 132;
        b = (avg + (b - avg) * 1.42 - 128) * 1.15 + 132;
      } else if (name === 'Black & White') {
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        r = g = b = gray >= 145 ? 255 : Math.max(0, (gray - 60) * 1.65);
      }
      d[i] = clampByte(r);
      d[i + 1] = clampByte(g);
      d[i + 2] = clampByte(b);
    }

    ctx.putImageData(imgData, 0, 0);
    return out;
  }

  function loadImageToCanvas(srcUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        resolve(c);
      };
      img.onerror = (err) => reject(err);
      img.src = srcUrl;
    });
  }

  function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.9) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    });
  }

  return {
    orderCorners,
    detectDocumentCorners,
    applyPerspectiveCrop,
    rotateCanvas,
    applyFilter,
    loadImageToCanvas,
    canvasToBlob,
  };
})();

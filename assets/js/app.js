/**
 * Clear Scanner Main Application Controller (Enhanced Edition)
 */
(function () {
  const state = {
    viewMode: localStorage.getItem('cs_view_mode') || 'grid',
    sort: 'recent',
    folderId: null,
    breadcrumbs: [],
    folders: [],
    allFolders: [],
    documents: [],
    searchQuery: '',
    selectionMode: false,
    selectedDocIds: new Set(),
    activeDoc: null,
    viewerSelectedPageIds: new Set(),
    mergeOrderedDocIds: [],
  };

  function showToast(message, type = 'info') {
    const container = document.getElementById('csToastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'cs-toast ' + type;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 3000);
  }

  function openTextModal({ title, label = '', defaultValue = '', placeholder = '' }) {
    return new Promise((resolve) => {
      const modalEl = document.getElementById('inputPromptModal');
      const titleEl = document.getElementById('inputPromptTitle');
      const labelEl = document.getElementById('inputPromptLabel');
      const inputEl = document.getElementById('inputPromptField');
      const confirmBtn = document.getElementById('btnConfirmInputPrompt');
      if (!modalEl || !inputEl || !confirmBtn) {
        resolve(prompt(title, defaultValue));
        return;
      }

      titleEl.textContent = title;
      labelEl.textContent = label;
      inputEl.value = defaultValue;
      inputEl.placeholder = placeholder;

      const modal = window.bootstrap.Modal.getOrCreateInstance(modalEl);
      let settled = false;

      const finish = (val) => {
        if (settled) return;
        settled = true;
        confirmBtn.removeEventListener('click', onConfirm);
        inputEl.removeEventListener('keydown', onKey);
        modal.hide();
        resolve(val);
      };

      const onConfirm = () => finish(inputEl.value);
      const onKey = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(inputEl.value);
        }
      };

      confirmBtn.addEventListener('click', onConfirm);
      inputEl.addEventListener('keydown', onKey);
      modal.show();
      setTimeout(() => { inputEl.focus(); inputEl.select(); }, 60);
    });
  }

  function buildFolderHierarchyOptions(excludeFolderId = null) {
    const byId = new Map();
    state.allFolders.forEach((f) => byId.set(f.id, f));

    function getFullPath(folder) {
      const parts = [folder.name];
      let cur = folder;
      const seen = new Set([folder.id]);
      while (cur.parent_id && byId.has(cur.parent_id) && !seen.has(cur.parent_id)) {
        seen.add(cur.parent_id);
        cur = byId.get(cur.parent_id);
        parts.unshift(cur.name);
      }
      return parts.join(' / ');
    }

    const opts = [{ id: '', label: 'Documents (Root)' }];
    state.allFolders
      .filter((f) => f.id !== excludeFolderId)
      .map((f) => ({ id: String(f.id), label: getFullPath(f) }))
      .sort((a, b) => a.label.localeCompare(b.label))
      .forEach((o) => opts.push(o));
    return opts;
  }

  function openFolderPickerModal({ title = 'Move To Folder', currentFolderId = null, excludeFolderId = null }) {
    return new Promise((resolve) => {
      const modalEl = document.getElementById('moveTargetModal');
      const titleEl = document.getElementById('moveTargetModalTitle');
      const selectEl = document.getElementById('moveTargetSelect');
      const confirmBtn = document.getElementById('btnConfirmMoveTarget');
      if (!modalEl || !selectEl || !confirmBtn) {
        resolve(undefined);
        return;
      }

      titleEl.innerHTML = `<i class="fas fa-folder me-2 text-primary"></i>${escapeHtml(title)}`;
      selectEl.innerHTML = '';
      const options = buildFolderHierarchyOptions(excludeFolderId);
      options.forEach((opt) => {
        const el = document.createElement('option');
        el.value = opt.id;
        el.textContent = opt.label;
        if ((currentFolderId === null && opt.id === '') || String(currentFolderId) === opt.id) {
          el.selected = true;
        }
        selectEl.appendChild(el);
      });

      const modal = window.bootstrap.Modal.getOrCreateInstance(modalEl);
      let settled = false;
      const onConfirm = () => {
        if (settled) return;
        settled = true;
        confirmBtn.removeEventListener('click', onConfirm);
        modal.hide();
        resolve(selectEl.value === '' ? null : Number(selectEl.value));
      };
      confirmBtn.addEventListener('click', onConfirm);
      applyIconFallbacks();
      modal.show();
    });
  }

  function applyIconFallbacks() {
    const svgMap = {
      'fa-check-square': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12l3 3 5-6"/></svg>',
      'fa-object-group': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M11 7h4v4M7 11v4h4"/></svg>',
      'fa-database': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/></svg>',
      'fa-scanner': '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18"/></svg>',
      'fa-sync-alt': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 0 1-15 6.7L3 16m0-4a9 9 0 0 1 15-6.7L21 8"/></svg>',
      'fa-images': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="15" height="13" rx="2"/><circle cx="8" cy="10" r="1.5"/><path d="M21 9v10a2 2 0 0 1-2 2H7"/></svg>',
      'fa-arrow-right': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>',
      'fa-times': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>',
      'fa-check': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20 6L9 17l-5-5"/></svg>',
      'fa-magic': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 4l5 5L8 21l-5-5L15 4z"/></svg>',
      'fa-undo': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>',
      'fa-rotate-left': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5"/></svg>',
      'fa-rotate-right': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-3-6.7L21 8m0-5v5h-5"/></svg>',
      'fa-crop': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2v16h16M2 6h16v16"/></svg>',
      'fa-layer-group': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>',
      'fa-file-image': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
      'fa-envelope': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
      'fa-print': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>',
      'fa-download': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m-4-4l4 4 4-4M4 19h16"/></svg>',
      'fa-upload': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 15V3m-4 4l4-4 4 4M4 19h16"/></svg>',
      'fa-share-alt': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>',
      'fa-copy': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
      'fa-save': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg>',
      'fa-arrows-alt': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/></svg>',
      'fa-file-medical': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M12 11v6m-3-3h6"/></svg>',
      'fa-text-height': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 5h12M9 5v14m9-11v11m-2-9l2-2 2 2m-4 7l2 2 2-2"/></svg>',
      'fa-bars': '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/></svg>',
      'fa-search': '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>',
      'fa-list': '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M4 6h2v2H4zm4 0h12v2H8zm-4 5h2v2H4zm4 0h12v2H8zm-4 5h2v2H4zm4 0h12v2H8z"/></svg>',
      'fa-th-large': '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z"/></svg>',
      'fa-ellipsis-v': '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>',
      'fa-folder-plus': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7h6l2 2h10v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/><path d="M12 12v6m-3-3h6"/></svg>',
      'fa-folder-open': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7h6l2 2h10v2H3z"/><path d="M3 11h18l-2 8H5l-2-8z"/></svg>',
      'fa-folder': '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z"/></svg>',
      'fa-home': '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M12 3l9 8h-3v9h-4v-6h-4v6H6v-9H3l9-8z"/></svg>',
      'fa-camera': '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h4l2-3h4l2 3h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="3.5"/></svg>',
      'fa-file-import': '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 14h8m-3-3l3 3-3 3"/></svg>',
      'fa-file-alt': '<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
      'fa-arrow-left': '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M19 12H5m6-6-6 6 6 6"/></svg>',
      'fa-pen': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
      'fa-font': '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M5 4h14v3h-5.5v13h-3V7H5V4z"/></svg>',
      'fa-file-pdf': '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 15h8"/></svg>',
      'fa-trash': '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-9 0v14h10V6"/></svg>',
      'fa-crop-alt': '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2v16h16M2 6h16v16"/></svg>'
    };
    document.querySelectorAll('i.fas, i.far, i.fab').forEach((el) => {
      if (el.dataset.svgApplied) return;
      for (const cls of Object.keys(svgMap)) {
        if (el.classList.contains(cls)) {
          el.innerHTML = svgMap[cls];
          el.dataset.svgApplied = '1';
          break;
        }
      }
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    applyViewModeUI();
    applyIconFallbacks();
    bindGlobalEvents();
    await loadFoldersAndDocuments();
  });

  function applyViewModeUI() {
    const icon = document.getElementById('viewModeIcon');
    if (icon) {
      delete icon.dataset.svgApplied;
      icon.className = state.viewMode === 'list' ? 'fas fa-th-large' : 'fas fa-list';
    }
    applyIconFallbacks();
  }

  function bindGlobalEvents() {
    document.getElementById('btnToggleSearch')?.addEventListener('click', () => {
      const bar = document.getElementById('searchBarCollapse');
      const input = document.getElementById('searchInput');
      if (!bar) return;
      bar.classList.toggle('d-none');
      if (!bar.classList.contains('d-none') && input) input.focus();
    });

    document.getElementById('searchInput')?.addEventListener('input', (e) => {
      state.searchQuery = e.target.value.trim();
      loadDocuments();
    });

    document.getElementById('btnClearSearch')?.addEventListener('click', () => {
      const input = document.getElementById('searchInput');
      if (input) input.value = '';
      state.searchQuery = '';
      loadDocuments();
    });

    document.getElementById('btnToggleView')?.addEventListener('click', () => {
      state.viewMode = state.viewMode === 'grid' ? 'list' : 'grid';
      localStorage.setItem('cs_view_mode', state.viewMode);
      applyViewModeUI();
      renderDocuments();
    });

    document.getElementById('sortSelect')?.addEventListener('change', (e) => {
      state.sort = e.target.value;
      loadDocuments();
    });

    document.querySelectorAll('[data-nav-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const act = el.getAttribute('data-nav-action');
        const drawerEl = document.getElementById('navDrawer');
        if (drawerEl && window.bootstrap) window.bootstrap.Offcanvas.getInstance(drawerEl)?.hide();
        handleNavAction(act);
      });
    });

    document.querySelectorAll('[data-more-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        handleNavAction(el.getAttribute('data-more-action'));
      });
    });

    document.getElementById('btnQuickNewFolder')?.addEventListener('click', () => openNewFolderModal(state.folderId));
    document.getElementById('btnManageFolders')?.addEventListener('click', openFolderManagerModal);
    document.getElementById('fabCamera')?.addEventListener('click', openCameraScanner);
    document.getElementById('fabImport')?.addEventListener('click', () => triggerFileImport(null));
    document.getElementById('importFileInput')?.addEventListener('change', handleFileImportSelected);

    document.getElementById('btnBatchCancel')?.addEventListener('click', exitSelectionMode);
    document.getElementById('btnBatchMove')?.addEventListener('click', openBatchMoveModal);
    document.getElementById('btnBatchMerge')?.addEventListener('click', () => openMergeModal(Array.from(state.selectedDocIds)));
    document.getElementById('btnBatchDelete')?.addEventListener('click', batchDeleteSelected);

    document.getElementById('btnCameraCancel')?.addEventListener('click', () => window.ClearScannerCamera.close());
    document.getElementById('btnCameraSwitch')?.addEventListener('click', () => window.ClearScannerCamera.switchCamera());
    document.getElementById('btnCameraGallery')?.addEventListener('click', () => triggerFileImport('camera'));
    document.getElementById('btnCameraCapture')?.addEventListener('click', () => window.ClearScannerCamera.captureFrame());
    document.getElementById('btnCameraNext')?.addEventListener('click', () => window.ClearScannerCamera.proceedToEditor());

    document.getElementById('btnEditorClose')?.addEventListener('click', () => window.ClearScannerEditor.close());
    document.getElementById('btnModeCrop')?.addEventListener('click', () => window.ClearScannerEditor.switchMode('crop'));
    document.getElementById('btnModeFilter')?.addEventListener('click', () => window.ClearScannerEditor.switchMode('filter'));
    document.getElementById('btnAutoDetect')?.addEventListener('click', () => window.ClearScannerEditor.autoDetect());
    document.getElementById('btnResetCrop')?.addEventListener('click', () => window.ClearScannerEditor.resetCrop());
    document.getElementById('btnRotateLeft')?.addEventListener('click', () => window.ClearScannerEditor.rotate(-90));
    document.getElementById('btnRotateRight')?.addEventListener('click', () => window.ClearScannerEditor.rotate(90));
    document.getElementById('btnApplyCrop')?.addEventListener('click', () => window.ClearScannerEditor.applyCrop());
    document.getElementById('btnFilterCrop')?.addEventListener('click', () => window.ClearScannerEditor.switchMode('crop'));
    document.getElementById('btnFilterRotLeft')?.addEventListener('click', () => window.ClearScannerEditor.rotate(-90));
    document.getElementById('btnFilterRotRight')?.addEventListener('click', () => window.ClearScannerEditor.rotate(90));
    document.getElementById('btnApplyAllFilter')?.addEventListener('click', () => window.ClearScannerEditor.applyFilterToAll());
    document.getElementById('btnEditorDone')?.addEventListener('click', () => window.ClearScannerEditor.savePages());
    document.getElementById('btnEditorAddCamera')?.addEventListener('click', () => {
      window.ClearScannerCamera.open({
        onComplete: (captured) => {
          window.ClearScannerEditor.appendPages(captured.map((c) => c.canvas));
        },
      });
    });
    document.getElementById('btnEditorAddImport')?.addEventListener('click', () => triggerFileImport('editor'));

    document.getElementById('btnViewerBack')?.addEventListener('click', closeDocumentViewer);
    document.getElementById('btnViewerRename')?.addEventListener('click', renameActiveDocument);
    document.getElementById('btnViewerOcr')?.addEventListener('click', () => {
      if (state.activeDoc) window.ClearScannerOCR.openForDocument(state.activeDoc);
    });
    document.getElementById('btnViewerPdf')?.addEventListener('click', openPdfSizeModalForActiveDoc);
    document.getElementById('btnConfirmPdfExport')?.addEventListener('click', async () => {
      if (!state.activeDoc || !state.activeDoc.pages.length) return;
      const sizeSel = document.getElementById('pdfPageSizeSelect');
      const chosenSize = sizeSel ? sizeSel.value : 'A4';
      const modalEl = document.getElementById('pdfSizeModal');
      if (modalEl && window.bootstrap) window.bootstrap.Modal.getInstance(modalEl)?.hide();
      await window.ClearScannerPdf.openPdfPreview(state.activeDoc.pages, state.activeDoc.title, chosenSize);
    });
    document.getElementById('btnViewerAddCamera')?.addEventListener('click', () => {
      if (!state.activeDoc) return;
      window.ClearScannerCamera.open({
        onComplete: (captured) => {
          window.ClearScannerEditor.open({
            documentId: state.activeDoc.id,
            items: captured.map((c) => ({ canvas: c.canvas, corners: c.corners })),
            onSaved: async () => {
              showToast('Pages added to document.', 'success');
              await openDocumentViewer(state.activeDoc.id);
              await loadDocuments();
            },
          });
        },
      });
    });
    document.getElementById('btnViewerAddImport')?.addEventListener('click', () => triggerFileImport('viewer'));
    document.getElementById('btnViewerExportJpg')?.addEventListener('click', () => {
      if (!state.activeDoc) return;
      window.ClearScannerPdf.exportPagesAsJpg(getSelectedOrAllViewerPages(), state.activeDoc.title);
    });
    document.getElementById('btnViewerMoveFolder')?.addEventListener('click', () => {
      if (state.activeDoc) openMoveDocumentModal(state.activeDoc.id, state.activeDoc.folder_id);
    });
    document.getElementById('btnViewerEmailDoc')?.addEventListener('click', async () => {
      if (!state.activeDoc || !state.activeDoc.pages.length) return;
      await window.ClearScannerPdf.openPdfPreview(state.activeDoc.pages, state.activeDoc.title, 'A4');
      await window.ClearScannerPdf.emailLastPdf();
    });
    document.getElementById('btnViewerPrintPdf')?.addEventListener('click', async () => {
      if (!state.activeDoc || !state.activeDoc.pages.length) return;
      await window.ClearScannerPdf.openPdfPreview(state.activeDoc.pages, state.activeDoc.title, 'A4');
      window.ClearScannerPdf.printLastPdf();
    });
    document.getElementById('btnViewerDeleteDoc')?.addEventListener('click', async () => {
      if (!state.activeDoc) return;
      if (!confirm('Delete "' + state.activeDoc.title + '" and all its pages?')) return;
      const res = await fetch('api/documents.php', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: state.activeDoc.id }),
      });
      const data = await res.json();
      if (data.success) {
        showToast('Document deleted.', 'success');
        closeDocumentViewer();
        await loadFoldersAndDocuments();
      }
    });

    document.getElementById('btnExtractCancel')?.addEventListener('click', () => {
      state.viewerSelectedPageIds.clear();
      renderViewerPages();
    });
    document.getElementById('btnExtractNewDoc')?.addEventListener('click', extractSelectedToNewDocument);
    document.getElementById('btnExtractPdf')?.addEventListener('click', extractSelectedToPdf);

    document.getElementById('btnRunPageOcr')?.addEventListener('click', () => window.ClearScannerOCR.recognizeCurrentPage());
    document.getElementById('btnRunAllOcr')?.addEventListener('click', () => window.ClearScannerOCR.recognizeAllPages());
    document.getElementById('btnSaveOcr')?.addEventListener('click', async () => {
      await window.ClearScannerOCR.saveCurrentText();
      await loadDocuments();
    });
    document.getElementById('btnCopyOcr')?.addEventListener('click', () => window.ClearScannerOCR.copyText());

    document.getElementById('btnPdfDownload')?.addEventListener('click', () => window.ClearScannerPdf.downloadLastPdf());
    document.getElementById('btnPdfPrint')?.addEventListener('click', () => window.ClearScannerPdf.printLastPdf());
    document.getElementById('btnPdfShare')?.addEventListener('click', () => window.ClearScannerPdf.shareLastPdf());
    document.getElementById('btnPdfEmail')?.addEventListener('click', () => window.ClearScannerPdf.emailLastPdf());

    document.getElementById('btnDownloadBackup')?.addEventListener('click', () => {
      window.location.href = 'api/backup.php';
    });
    document.getElementById('btnRestoreBackup')?.addEventListener('click', handleRestoreBackup);
  }

  function handleNavAction(action) {
    switch (action) {
      case 'documents':
        state.folderId = null;
        state.searchQuery = '';
        const si = document.getElementById('searchInput');
        if (si) si.value = '';
        loadFoldersAndDocuments();
        break;
      case 'folders': openFolderManagerModal(); break;
      case 'camera': openCameraScanner(); break;
      case 'import': triggerFileImport(null); break;
      case 'search':
        document.getElementById('searchBarCollapse')?.classList.remove('d-none');
        document.getElementById('searchInput')?.focus();
        break;
      case 'merge': openMergeModal([]); break;
      case 'backup': openBackupModal(); break;
      case 'select_multiple': enterSelectionMode(); break;
      case 'new_folder': openNewFolderModal(state.folderId); break;
    }
  }

  async function loadFoldersAndDocuments() {
    await Promise.all([loadFolders(), loadDocuments()]);
  }

  async function loadFolders() {
    try {
      const param = state.folderId === null ? 'root' : String(state.folderId);
      const res = await fetch('api/folders.php?parent_id=' + encodeURIComponent(param));
      const data = await res.json();
      if (data.success) {
        state.folders = data.folders || [];
        state.allFolders = data.all_folders || [];
        state.breadcrumbs = data.breadcrumbs || [];
        renderBreadcrumbs();
        renderSubfolderChips();
      }
    } catch (e) {}
  }

  async function loadDocuments() {
    const params = new URLSearchParams();
    params.set('sort', state.sort);
    if (state.searchQuery !== '') {
      params.set('q', state.searchQuery);
    } else if (state.folderId !== null) {
      params.set('folder_id', String(state.folderId));
    } else {
      params.set('folder_id', 'root');
    }

    try {
      const res = await fetch('api/documents.php?' + params.toString());
      const data = await res.json();
      state.documents = data.success ? (data.documents || []) : [];
    } catch (e) {
      state.documents = [];
    }
    renderDocuments();
  }

  function renderBreadcrumbs() {
    const bc = document.getElementById('folderBreadcrumb');
    if (!bc) return;
    bc.innerHTML = '';

    const rootLink = document.createElement('a');
    rootLink.innerHTML = '<i class="fas fa-home me-1"></i>Documents';
    rootLink.onclick = () => { state.folderId = null; loadFoldersAndDocuments(); };
    bc.appendChild(rootLink);

    state.breadcrumbs.forEach((b, idx) => {
      const sep = document.createElement('span');
      sep.className = 'text-muted';
      sep.textContent = '/';
      bc.appendChild(sep);

      if (idx === state.breadcrumbs.length - 1) {
        const cur = document.createElement('span');
        cur.className = 'current';
        cur.textContent = b.name;
        bc.appendChild(cur);
      } else {
        const link = document.createElement('a');
        link.textContent = b.name;
        link.onclick = () => { state.folderId = b.id; loadFoldersAndDocuments(); };
        bc.appendChild(link);
      }
    });
    applyIconFallbacks();
  }

  function renderSubfolderChips() {
    const wrap = document.getElementById('subfolderChips');
    if (!wrap) return;
    wrap.innerHTML = '';

    state.folders.forEach((f) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'cs-folder-chip';
      chip.innerHTML = `<i class="fas fa-folder"></i><span>${escapeHtml(f.name)}</span><span class="badge bg-primary-subtle text-primary">${f.document_count}</span>`;
      chip.onclick = () => { state.folderId = f.id; loadFoldersAndDocuments(); };
      wrap.appendChild(chip);
    });
    applyIconFallbacks();
  }

  function renderDocuments() {
    const container = document.getElementById('documentsContainer');
    const emptyState = document.getElementById('emptyDocumentsState');
    if (!container || !emptyState) return;

    container.innerHTML = '';
    if (state.documents.length === 0) {
      emptyState.classList.remove('d-none');
      applyIconFallbacks();
      return;
    }
    emptyState.classList.add('d-none');

    if (state.viewMode === 'list') {
      container.className = 'border rounded-3 overflow-hidden bg-white';
      state.documents.forEach((doc) => {
        const isSelected = state.selectedDocIds.has(doc.id);
        const row = document.createElement('div');
        row.className = 'cs-list-row' + (isSelected ? ' selected' : '');
        const thumbSrc = doc.first_token ? 'api/file.php?token=' + encodeURIComponent(doc.first_token) + '&type=thumb' : '';
        const checkboxHtml = state.selectionMode ? `<input type="checkbox" class="form-check-input me-1 doc-select-chk" ${isSelected ? 'checked' : ''}>` : '';
        const ocrBadge = doc.has_ocr ? `<span class="badge bg-info-subtle text-info-emphasis ms-2"><i class="fas fa-font me-1"></i>OCR</span>` : '';

        row.innerHTML = `
          ${checkboxHtml}
          ${thumbSrc ? `<img src="${thumbSrc}" class="cs-list-thumb" alt="">` : `<div class="cs-list-thumb d-flex align-items-center justify-content-center text-muted"><i class="fas fa-file-alt"></i></div>`}
          <div class="flex-grow-1 min-w-0">
            <div class="cs-doc-title mb-0">${escapeHtml(doc.title)}${ocrBadge}</div>
            <div class="cs-doc-meta">
              <span>${doc.page_count} page(s) • ${escapeHtml((doc.updated_at || '').slice(0, 10))}</span>
              ${doc.folder_name ? `<span class="text-primary"><i class="fas fa-folder me-1"></i>${escapeHtml(doc.folder_name)}</span>` : ''}
            </div>
          </div>
          <div class="dropdown">
            <button class="btn btn-sm btn-light" type="button" data-bs-toggle="dropdown"><i class="fas fa-ellipsis-v"></i></button>
            <ul class="dropdown-menu dropdown-menu-end">
              <li><a class="dropdown-item act-open" href="#"><i class="fas fa-folder-open me-2"></i>Open</a></li>
              <li><a class="dropdown-item act-rename" href="#"><i class="fas fa-pen me-2"></i>Rename</a></li>
              <li><a class="dropdown-item act-move" href="#"><i class="fas fa-folder me-2"></i>Move</a></li>
              <li><hr class="dropdown-divider"></li>
              <li><a class="dropdown-item text-danger act-delete" href="#"><i class="fas fa-trash me-2"></i>Delete</a></li>
            </ul>
          </div>
        `;

        row.querySelector('.doc-select-chk')?.addEventListener('change', (e) => toggleDocSelection(doc.id, e.target.checked));
        row.querySelector('.cs-doc-title').onclick = () => {
          if (state.selectionMode) toggleDocSelection(doc.id, !state.selectedDocIds.has(doc.id));
          else openDocumentViewer(doc.id);
        };
        row.querySelector('.act-open').onclick = (e) => { e.preventDefault(); openDocumentViewer(doc.id); };
        row.querySelector('.act-rename').onclick = (e) => { e.preventDefault(); renameDocumentById(doc.id, doc.title); };
        row.querySelector('.act-move').onclick = (e) => { e.preventDefault(); openMoveDocumentModal(doc.id, doc.folder_id); };
        row.querySelector('.act-delete').onclick = (e) => { e.preventDefault(); deleteDocumentById(doc.id, doc.title); };
        container.appendChild(row);
      });
    } else {
      container.className = 'cs-doc-grid';
      state.documents.forEach((doc) => {
        const isSelected = state.selectedDocIds.has(doc.id);
        const card = document.createElement('div');
        card.className = 'cs-doc-card' + (isSelected ? ' selected' : '');
        const thumbSrc = doc.first_token ? 'api/file.php?token=' + encodeURIComponent(doc.first_token) + '&type=thumb' : '';
        const ocrBadge = doc.has_ocr ? `<span class="badge bg-info-subtle text-info-emphasis" title="OCR text available"><i class="fas fa-font"></i> OCR</span>` : '';

        card.innerHTML = `
          ${state.selectionMode ? `<input type="checkbox" class="form-check-input position-absolute top-0 start-0 m-2 doc-select-chk" style="z-index:5;" ${isSelected ? 'checked' : ''}>` : ''}
          <div class="cs-doc-thumb-wrap">
            ${thumbSrc ? `<img src="${thumbSrc}" alt="${escapeHtml(doc.title)}">` : `<i class="fas fa-file-alt fa-2x text-secondary"></i>`}
          </div>
          <div class="cs-doc-body">
            <div class="cs-doc-title" title="${escapeHtml(doc.title)}">${escapeHtml(doc.title)}</div>
            <div class="cs-doc-meta">
              <span>${doc.page_count}p • ${escapeHtml((doc.updated_at || '').slice(0, 10))}</span>
              <div class="d-flex align-items-center gap-1">
                ${ocrBadge}
                <div class="dropdown">
                  <button type="button" class="btn btn-sm p-0 px-1 text-muted" data-bs-toggle="dropdown"><i class="fas fa-ellipsis-v"></i></button>
                  <ul class="dropdown-menu dropdown-menu-end">
                    <li><a class="dropdown-item act-open" href="#"><i class="fas fa-folder-open me-2"></i>Open</a></li>
                    <li><a class="dropdown-item act-rename" href="#"><i class="fas fa-pen me-2"></i>Rename</a></li>
                    <li><a class="dropdown-item act-move" href="#"><i class="fas fa-folder me-2"></i>Move</a></li>
                    <li><hr class="dropdown-divider"></li>
                    <li><a class="dropdown-item text-danger act-delete" href="#"><i class="fas fa-trash me-2"></i>Delete</a></li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        `;

        card.querySelector('.doc-select-chk')?.addEventListener('change', (e) => toggleDocSelection(doc.id, e.target.checked));
        card.querySelector('.cs-doc-thumb-wrap').onclick = () => {
          if (state.selectionMode) toggleDocSelection(doc.id, !state.selectedDocIds.has(doc.id));
          else openDocumentViewer(doc.id);
        };
        card.querySelector('.cs-doc-title').onclick = () => {
          if (state.selectionMode) toggleDocSelection(doc.id, !state.selectedDocIds.has(doc.id));
          else openDocumentViewer(doc.id);
        };
        card.querySelector('.act-open').onclick = (e) => { e.preventDefault(); openDocumentViewer(doc.id); };
        card.querySelector('.act-rename').onclick = (e) => { e.preventDefault(); renameDocumentById(doc.id, doc.title); };
        card.querySelector('.act-move').onclick = (e) => { e.preventDefault(); openMoveDocumentModal(doc.id, doc.folder_id); };
        card.querySelector('.act-delete').onclick = (e) => { e.preventDefault(); deleteDocumentById(doc.id, doc.title); };
        container.appendChild(card);
      });
    }
    applyIconFallbacks();
  }

  function enterSelectionMode() {
    state.selectionMode = true;
    state.selectedDocIds.clear();
    updateBatchBar();
    renderDocuments();
  }

  function exitSelectionMode() {
    state.selectionMode = false;
    state.selectedDocIds.clear();
    updateBatchBar();
    renderDocuments();
  }

  function toggleDocSelection(docId, checked) {
    if (checked) state.selectedDocIds.add(docId);
    else state.selectedDocIds.delete(docId);
    updateBatchBar();
    renderDocuments();
  }

  function updateBatchBar() {
    const bar = document.getElementById('batchActionBar');
    const cnt = document.getElementById('batchSelectedCount');
    if (!bar) return;
    if (state.selectionMode) {
      bar.classList.remove('d-none');
      if (cnt) cnt.textContent = String(state.selectedDocIds.size);
    } else {
      bar.classList.add('d-none');
    }
  }

  async function batchDeleteSelected() {
    const ids = Array.from(state.selectedDocIds);
    if (ids.length === 0) return showToast('Select at least one document.', 'error');
    if (!confirm('Delete ' + ids.length + ' selected document(s)?')) return;
    const res = await fetch('api/documents.php', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batch: true, action: 'delete', ids }),
    });
    const data = await res.json();
    if (data.success) {
      showToast('Deleted ' + ids.length + ' document(s).', 'success');
      exitSelectionMode();
      await loadFoldersAndDocuments();
    }
  }

  function openBatchMoveModal() {
    const ids = Array.from(state.selectedDocIds);
    if (ids.length === 0) return showToast('Select at least one document to move.', 'error');
    openMoveDocumentModal(null, null, ids);
  }

  async function openMoveDocumentModal(docId, currentFolderId, batchIds = null) {
    await loadFolders();
    const chosenFolder = await openFolderPickerModal({
      title: Array.isArray(batchIds) ? `Move ${batchIds.length} Document(s)` : 'Move Document',
      currentFolderId,
    });
    if (chosenFolder === undefined) return;

    if (Array.isArray(batchIds)) {
      const res = await fetch('api/documents.php', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batch: true, action: 'move', ids: batchIds, folder_id: chosenFolder }),
      });
      const j = await res.json();
      if (j.success) {
        showToast('Moved selected documents.', 'success');
        exitSelectionMode();
        await loadFoldersAndDocuments();
      } else showToast(j.error || 'Move failed.', 'error');
    } else {
      const res = await fetch('api/documents.php', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: docId, folder_id: chosenFolder }),
      });
      const j = await res.json();
      if (j.success) {
        showToast('Document moved.', 'success');
        await loadFoldersAndDocuments();
        if (state.activeDoc && state.activeDoc.id === docId) await openDocumentViewer(docId);
      } else showToast(j.error || 'Move failed.', 'error');
    }
  }

  async function renameDocumentById(docId, currentTitle) {
    const nextTitle = await openTextModal({
      title: 'Rename Document',
      label: 'Document Title',
      defaultValue: currentTitle,
    });
    if (!nextTitle || nextTitle.trim() === '') return;
    const res = await fetch('api/documents.php', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: docId, title: nextTitle.trim() }),
    });
    const j = await res.json();
    if (j.success) {
      showToast('Document renamed.', 'success');
      await loadDocuments();
      if (state.activeDoc && state.activeDoc.id === docId) {
        state.activeDoc.title = nextTitle.trim();
        const titleEl = document.getElementById('viewerTitle');
        if (titleEl) titleEl.textContent = nextTitle.trim();
      }
    }
  }

  async function renameActiveDocument() {
    if (state.activeDoc) await renameDocumentById(state.activeDoc.id, state.activeDoc.title);
  }

  async function deleteDocumentById(docId, title) {
    if (!confirm('Delete "' + title + '"?')) return;
    const res = await fetch('api/documents.php', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: docId }),
    });
    const j = await res.json();
    if (j.success) {
      showToast('Document deleted.', 'success');
      await loadFoldersAndDocuments();
    }
  }

  async function openNewFolderModal(parentId = null) {
    const name = await openTextModal({
      title: 'Create New Folder',
      label: 'Folder Name',
      placeholder: 'e.g. Receipts, Invoices, Contracts',
    });
    if (!name || name.trim() === '') return;
    const res = await fetch('api/folders.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.trim(), parent_id: parentId }),
    });
    const j = await res.json();
    if (j.success) {
      showToast('Folder created.', 'success');
      await loadFolders();
    } else showToast(j.error || 'Could not create folder.', 'error');
  }

  async function openFolderManagerModal() {
    await loadFolders();
    const listEl = document.getElementById('folderManagerList');
    const modalEl = document.getElementById('folderManagerModal');
    if (!listEl) return;

    listEl.innerHTML = '';
    const rootBtn = document.createElement('button');
    rootBtn.type = 'button';
    rootBtn.className = 'list-group-item list-group-item-action d-flex justify-content-between align-items-center';
    rootBtn.innerHTML = '<span><i class="fas fa-home me-2 text-primary"></i>Root (All Top-Level)</span><span class="badge bg-primary rounded-pill">Open</span>';
    rootBtn.onclick = () => {
      state.folderId = null;
      loadFoldersAndDocuments();
      window.bootstrap.Modal.getInstance(modalEl)?.hide();
    };
    listEl.appendChild(rootBtn);

    state.allFolders.forEach((f) => {
      const item = document.createElement('div');
      item.className = 'list-group-item d-flex flex-wrap justify-content-between align-items-center gap-2';
      item.innerHTML = `
        <div>
          <strong><i class="fas fa-folder text-primary me-2"></i>${escapeHtml(f.name)}</strong>
          <small class="text-muted ms-2">(${f.document_count} doc(s), ${f.subfolder_count} subfolder(s))</small>
        </div>
        <div class="btn-group btn-group-sm">
          <button type="button" class="btn btn-outline-primary btn-open-f">Open</button>
          <button type="button" class="btn btn-outline-secondary btn-sub-f">+ Subfolder</button>
          <button type="button" class="btn btn-outline-secondary btn-ren-f">Rename</button>
          <button type="button" class="btn btn-outline-secondary btn-mov-f">Move</button>
          <button type="button" class="btn btn-outline-danger btn-del-f">Delete</button>
        </div>
      `;
      item.querySelector('.btn-open-f').onclick = () => {
        state.folderId = f.id;
        loadFoldersAndDocuments();
        window.bootstrap.Modal.getInstance(modalEl)?.hide();
      };
      item.querySelector('.btn-sub-f').onclick = async () => {
        const subName = await openTextModal({
          title: 'New Subfolder',
          label: `Create subfolder inside "${f.name}"`,
        });
        if (!subName || !subName.trim()) return;
        const r = await fetch('api/folders.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: subName.trim(), parent_id: f.id }),
        });
        const d = await r.json();
        if (d.success) {
          showToast('Subfolder created.', 'success');
          openFolderManagerModal();
        } else showToast(d.error || 'Error creating subfolder.', 'error');
      };
      item.querySelector('.btn-ren-f').onclick = async () => {
        const nn = await openTextModal({
          title: 'Rename Folder',
          label: 'Folder Name',
          defaultValue: f.name,
        });
        if (!nn || !nn.trim()) return;
        const r = await fetch('api/folders.php', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: f.id, name: nn.trim() }),
        });
        const d = await r.json();
        if (d.success) {
          showToast('Folder renamed.', 'success');
          openFolderManagerModal();
          loadFoldersAndDocuments();
        } else showToast(d.error || 'Error renaming folder.', 'error');
      };
      item.querySelector('.btn-mov-f').onclick = async () => {
        const targetParent = await openFolderPickerModal({
          title: `Move Folder "${f.name}"`,
          currentFolderId: f.parent_id,
          excludeFolderId: f.id,
        });
        if (targetParent === undefined) return;
        const r = await fetch('api/folders.php', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: f.id, parent_id: targetParent }),
        });
        const d = await r.json();
        if (d.success) {
          showToast('Folder moved.', 'success');
          openFolderManagerModal();
          loadFoldersAndDocuments();
        } else showToast(d.error || 'Cannot move folder.', 'error');
      };
      item.querySelector('.btn-del-f').onclick = async () => {
        if (!confirm('Delete folder "' + f.name + '" and its subfolders?')) return;
        const r = await fetch('api/folders.php', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: f.id }),
        });
        const d = await r.json();
        if (d.success) {
          showToast('Folder deleted.', 'success');
          if (state.folderId === f.id) state.folderId = null;
          openFolderManagerModal();
          loadFoldersAndDocuments();
        }
      };
      listEl.appendChild(item);
    });

    applyIconFallbacks();
    if (modalEl && window.bootstrap) window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }

  function openCameraScanner() {
    window.ClearScannerCamera.open({
      onComplete: (captured) => {
        window.ClearScannerEditor.open({
          folderId: state.folderId,
          items: captured.map((c) => ({ canvas: c.canvas, corners: c.corners })),
          onSaved: async (docId) => {
            showToast('Scanned document saved.', 'success');
            await loadFoldersAndDocuments();
            if (docId) await openDocumentViewer(docId);
          },
        });
      },
    });
  }

  let importContext = null;
  function triggerFileImport(ctx) {
    importContext = ctx;
    const inp = document.getElementById('importFileInput');
    if (inp) { inp.value = ''; inp.click(); }
  }

  async function handleFileImportSelected(e) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const canvases = [];
    for (const file of files) {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const pdfCanvases = await renderPdfFileToCanvases(file);
        canvases.push(...pdfCanvases);
      } else if (file.type.startsWith('image/')) {
        const url = URL.createObjectURL(file);
        const c = await window.ClearScannerVision.loadImageToCanvas(url);
        URL.revokeObjectURL(url);
        canvases.push(c);
      }
    }
    if (canvases.length === 0) return;

    if (importContext === 'camera') {
      window.ClearScannerCamera.addImportedCanvases(canvases);
    } else if (importContext === 'editor') {
      window.ClearScannerEditor.appendPages(canvases);
    } else if (importContext === 'viewer' && state.activeDoc) {
      window.ClearScannerEditor.open({
        documentId: state.activeDoc.id,
        items: canvases.map((c) => ({ canvas: c })),
        onSaved: async () => {
          showToast('Imported pages added.', 'success');
          await openDocumentViewer(state.activeDoc.id);
          await loadDocuments();
        },
      });
    } else {
      window.ClearScannerEditor.open({
        folderId: state.folderId,
        defaultTitle: files[0].name.replace(/\.[^.]+$/, ''),
        items: canvases.map((c) => ({ canvas: c })),
        onSaved: async (docId) => {
          showToast('Imported document saved.', 'success');
          await loadFoldersAndDocuments();
          if (docId) await openDocumentViewer(docId);
        },
      });
    }
  }

  async function renderPdfFileToCanvases(file) {
    const result = [];
    if (typeof window.pdfjsLib !== 'undefined' && typeof window.pdfjsLib.getDocument === 'function') {
      if (window.pdfjsLib.GlobalWorkerOptions) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'libraries/pdfjs/pdf.worker.min.js';
      }
      const arrBuf = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: arrBuf }).promise;
      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.6 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        result.push(canvas);
      }
    } else {
      showToast('Place Mozilla pdf.min.js & pdf.worker.min.js in libraries/pdfjs/ to import PDFs.', 'error');
    }
    return result;
  }

  async function openDocumentViewer(docId) {
    const res = await fetch('api/documents.php?id=' + encodeURIComponent(docId));
    const data = await res.json();
    if (!data.success || !data.document) return;
    state.activeDoc = data.document;
    state.viewerSelectedPageIds.clear();
    const titleEl = document.getElementById('viewerTitle');
    if (titleEl) titleEl.textContent = state.activeDoc.title;
    const overlay = document.getElementById('documentViewerOverlay');
    if (overlay) overlay.classList.remove('d-none');
    renderViewerPages();
  }

  function closeDocumentViewer() {
    state.activeDoc = null;
    state.viewerSelectedPageIds.clear();
    const overlay = document.getElementById('documentViewerOverlay');
    if (overlay) overlay.classList.add('d-none');
  }

  function getSelectedOrAllViewerPages() {
    if (!state.activeDoc) return [];
    const pages = state.activeDoc.pages || [];
    if (state.viewerSelectedPageIds.size === 0) return pages;
    return pages.filter((p) => state.viewerSelectedPageIds.has(p.id));
  }

  function renderViewerPages() {
    const grid = document.getElementById('viewerPagesGrid');
    const extractBar = document.getElementById('viewerExtractBar');
    const extractCnt = document.getElementById('viewerSelectedPageCount');
    if (!grid || !state.activeDoc) return;

    const selCount = state.viewerSelectedPageIds.size;
    if (extractBar) {
      if (selCount > 0) {
        extractBar.classList.remove('d-none');
        if (extractCnt) extractCnt.textContent = String(selCount);
      } else {
        extractBar.classList.add('d-none');
      }
    }

    grid.innerHTML = '';
    const pages = state.activeDoc.pages || [];

    pages.forEach((p, idx) => {
      const isSel = state.viewerSelectedPageIds.has(p.id);
      const card = document.createElement('div');
      card.className = 'cs-page-card' + (isSel ? ' selected' : '');
      card.draggable = true;
      card.dataset.pageId = String(p.id);
      const imgUrl = 'api/file.php?token=' + encodeURIComponent(p.file_token) + '&type=thumb';

      card.innerHTML = `
        <div class="d-flex justify-content-between align-items-center mb-1">
          <input type="checkbox" class="form-check-input page-sel-chk" ${isSel ? 'checked' : ''}>
          <span class="badge bg-secondary">Page ${idx + 1}</span>
        </div>
        <img src="${imgUrl}" class="w-100 rounded mb-2" style="height:155px;object-fit:cover;cursor:pointer;" alt="Page ${idx + 1}">
        <div class="d-flex justify-content-between gap-1">
          <button type="button" class="btn btn-sm btn-outline-primary flex-fill btn-edit-page" title="Edit Page"><i class="fas fa-crop-alt"></i></button>
          <button type="button" class="btn btn-sm btn-outline-danger btn-del-page" title="Delete Page"><i class="fas fa-trash"></i></button>
        </div>
      `;

      card.querySelector('.page-sel-chk').onchange = (e) => {
        if (e.target.checked) state.viewerSelectedPageIds.add(p.id);
        else state.viewerSelectedPageIds.delete(p.id);
        renderViewerPages();
      };

      card.querySelector('img').onclick = () => {
        const prevImg = document.getElementById('pagePreviewImg');
        const prevModal = document.getElementById('pagePreviewModal');
        if (prevImg) prevImg.src = 'api/file.php?token=' + encodeURIComponent(p.file_token) + '&type=page';
        if (prevModal && window.bootstrap) window.bootstrap.Modal.getOrCreateInstance(prevModal).show();
      };

      card.querySelector('.btn-edit-page').onclick = async () => {
        const c = await window.ClearScannerVision.loadImageToCanvas(
          'api/file.php?token=' + encodeURIComponent(p.file_token) + '&type=page'
        );
        window.ClearScannerEditor.open({
          documentId: state.activeDoc.id,
          items: [{
            pageId: p.id,
            canvas: c,
            filter: p.filter_type || 'Original',
            rotation: p.rotation || 0,
            corners: Array.isArray(p.crop_corners) ? p.crop_corners : null,
          }],
          onSaved: async () => {
            showToast('Page updated.', 'success');
            await openDocumentViewer(state.activeDoc.id);
            await loadDocuments();
          },
        });
      };

      card.querySelector('.btn-del-page').onclick = async () => {
        if (!confirm('Delete Page ' + (idx + 1) + '?')) return;
        const r = await fetch('api/pages.php', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: p.id }),
        });
        const j = await r.json();
        if (j.success) {
          showToast('Page deleted.', 'success');
          state.viewerSelectedPageIds.delete(p.id);
          await openDocumentViewer(state.activeDoc.id);
          await loadDocuments();
        }
      };

      card.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', String(p.id)));
      card.addEventListener('dragover', (e) => { e.preventDefault(); card.classList.add('drag-over'); });
      card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
      card.addEventListener('drop', async (e) => {
        e.preventDefault();
        card.classList.remove('drag-over');
        const draggedId = Number(e.dataTransfer.getData('text/plain'));
        const targetId = p.id;
        if (!draggedId || draggedId === targetId) return;

        const currentIds = state.activeDoc.pages.map((item) => item.id);
        const fromIdx = currentIds.indexOf(draggedId);
        const toIdx = currentIds.indexOf(targetId);
        if (fromIdx < 0 || toIdx < 0) return;

        currentIds.splice(fromIdx, 1);
        currentIds.splice(toIdx, 0, draggedId);

        const r = await fetch('api/pages.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reorder', document_id: state.activeDoc.id, page_ids: currentIds }),
        });
        const j = await r.json();
        if (j.success) {
          showToast('Page order saved.', 'success');
          await openDocumentViewer(state.activeDoc.id);
        }
      });

      grid.appendChild(card);
    });
    applyIconFallbacks();
  }

  async function extractSelectedToNewDocument() {
    if (!state.activeDoc || state.viewerSelectedPageIds.size === 0) return;
    const title = await openTextModal({
      title: 'Extract Selected Pages',
      label: 'New Document Title',
      defaultValue: state.activeDoc.title + ' (Extracted)',
    });
    if (!title || !title.trim()) return;
    const r = await fetch('api/pages.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'extract',
        source_document_id: state.activeDoc.id,
        page_ids: Array.from(state.viewerSelectedPageIds),
        title: title.trim(),
      }),
    });
    const j = await r.json();
    if (j.success) {
      state.viewerSelectedPageIds.clear();
      renderViewerPages();
      await loadFoldersAndDocuments();
      showToast('Created new document: ' + j.title, 'success');
    } else showToast(j.error || 'Failed to extract pages.', 'error');
  }

  async function extractSelectedToPdf() {
    if (!state.activeDoc || state.viewerSelectedPageIds.size === 0) return;
    const selectedPages = state.activeDoc.pages.filter((p) => state.viewerSelectedPageIds.has(p.id));
    await window.ClearScannerPdf.openPdfPreview(selectedPages, state.activeDoc.title + '_Split', 'A4');
  }

  function openPdfSizeModalForActiveDoc() {
    if (!state.activeDoc || !state.activeDoc.pages.length) {
      return showToast('This document has no pages to export.', 'error');
    }
    const modalEl = document.getElementById('pdfSizeModal');
    if (modalEl && window.bootstrap) {
      window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
  }

  async function openMergeModal(preselectedIds = []) {
    await loadDocuments();
    state.mergeOrderedDocIds = preselectedIds.slice();
    const listEl = document.getElementById('mergeDocList');
    const modalEl = document.getElementById('mergeModal');
    if (!listEl) return;

    listEl.innerHTML = '';
    state.documents.forEach((doc) => {
      const checked = state.mergeOrderedDocIds.includes(doc.id);
      const row = document.createElement('label');
      row.className = 'list-group-item d-flex justify-content-between align-items-center';
      row.innerHTML = `
        <span>
          <input type="checkbox" class="form-check-input me-2 merge-chk" value="${doc.id}" ${checked ? 'checked' : ''}>
          <strong>${escapeHtml(doc.title)}</strong>
        </span>
        <span class="badge bg-secondary">${doc.page_count} page(s)</span>
      `;
      row.querySelector('.merge-chk').onchange = (e) => {
        const id = Number(e.target.value);
        if (e.target.checked) {
          if (!state.mergeOrderedDocIds.includes(id)) state.mergeOrderedDocIds.push(id);
        } else {
          state.mergeOrderedDocIds = state.mergeOrderedDocIds.filter((x) => x !== id);
        }
      };
      listEl.appendChild(row);
    });

    const btnRun = document.getElementById('btnExecuteMerge');
    if (btnRun) {
      btnRun.onclick = async () => {
        if (state.mergeOrderedDocIds.length === 0) return showToast('Select at least one document to merge.', 'error');
        const mergedPages = [];
        for (const did of state.mergeOrderedDocIds) {
          const r = await fetch('api/documents.php?id=' + encodeURIComponent(did));
          const d = await r.json();
          if (d.success && d.document && Array.isArray(d.document.pages)) mergedPages.push(...d.document.pages);
        }
        if (mergedPages.length === 0) return showToast('Selected documents have no pages.', 'error');
        window.bootstrap.Modal.getInstance(modalEl)?.hide();
        await window.ClearScannerPdf.openPdfPreview(mergedPages, 'Merged_Documents', 'A4');
      };
    }

    if (modalEl && window.bootstrap) window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }

  function openBackupModal() {
    const modalEl = document.getElementById('backupModal');
    const statusEl = document.getElementById('restoreStatusMsg');
    if (statusEl) statusEl.textContent = '';
    if (modalEl && window.bootstrap) window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }

  async function handleRestoreBackup() {
    const fileInput = document.getElementById('restoreZipInput');
    const modeSelect = document.getElementById('restoreModeSelect');
    const statusEl = document.getElementById('restoreStatusMsg');
    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
      return showToast('Please choose a backup ZIP file first.', 'error');
    }

    const fd = new FormData();
    fd.append('backup_zip', fileInput.files[0]);
    fd.append('mode', modeSelect ? modeSelect.value : 'merge');

    if (statusEl) statusEl.textContent = 'Restoring backup...';
    const res = await fetch('api/backup.php', { method: 'POST', body: fd });
    const data = await res.json();
    if (data.success) {
      if (statusEl) statusEl.textContent = 'Restore completed (' + data.mode + ').';
      showToast('Backup restored (' + data.mode + ').', 'success');
      fileInput.value = '';
      await loadFoldersAndDocuments();
    } else {
      if (statusEl) statusEl.textContent = 'Error: ' + (data.error || 'Restore failed.');
      showToast(data.error || 'Restore failed.', 'error');
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
})();

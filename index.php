<?php
declare(strict_types=1);

require_once __DIR__ . '/config/database.php';
require_once __DIR__ . '/config/helpers.php';

// Initialize SQLite database automatically on first visit
getDatabaseConnection();
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Clear Scanner</title>
  <link rel="stylesheet" href="libraries/bootstrap/bootstrap.min.css">
  <link rel="stylesheet" href="libraries/fontawesome/all.min.css">
  <link rel="stylesheet" href="assets/css/app.css">
</head>
<body>

  <!-- Main Header -->
  <header class="cs-header d-flex align-items-center justify-content-between">
    <div class="d-flex align-items-center gap-2">
      <button type="button" class="btn-icon" data-bs-toggle="offcanvas" data-bs-target="#navDrawer" aria-label="Navigation Menu">
        <i class="fas fa-bars fa-lg"></i>
      </button>
      <h1 class="cs-brand-title">Clear Scanner</h1>
    </div>

    <div class="d-flex align-items-center gap-1">
      <button type="button" class="btn-icon" id="btnToggleSearch" title="Search">
        <i class="fas fa-search"></i>
      </button>
      <button type="button" class="btn-icon" id="btnToggleView" title="Toggle Grid / List View">
        <i class="fas fa-list" id="viewModeIcon"></i>
      </button>
      <div class="dropdown">
        <button type="button" class="btn-icon" data-bs-toggle="dropdown" aria-expanded="false" title="More Options">
          <i class="fas fa-ellipsis-v"></i>
        </button>
        <ul class="dropdown-menu dropdown-menu-end shadow">
          <li><a class="dropdown-item" href="#" data-more-action="select_multiple"><i class="fas fa-check-square me-2 text-primary"></i>Select Multiple</a></li>
          <li><a class="dropdown-item" href="#" data-more-action="new_folder"><i class="fas fa-folder-plus me-2 text-primary"></i>New Folder</a></li>
          <li><a class="dropdown-item" href="#" data-more-action="import"><i class="fas fa-file-import me-2 text-primary"></i>Import Image / PDF</a></li>
          <li><a class="dropdown-item" href="#" data-more-action="merge"><i class="fas fa-object-group me-2 text-primary"></i>Merge Documents / PDF</a></li>
          <li><hr class="dropdown-divider"></li>
          <li><a class="dropdown-item" href="#" data-more-action="backup"><i class="fas fa-database me-2 text-primary"></i>Backup &amp; Restore</a></li>
        </ul>
      </div>
    </div>
  </header>

  <!-- Navigation Drawer -->
  <div class="offcanvas offcanvas-start" tabindex="-1" id="navDrawer" aria-labelledby="navDrawerLabel">
    <div class="offcanvas-header" style="background: linear-gradient(135deg, #1565c0, #0d47a1); color: #fff;">
      <h5 class="offcanvas-title" id="navDrawerLabel"><i class="fas fa-scanner me-2"></i>Clear Scanner</h5>
      <button type="button" class="btn-close btn-close-white" data-bs-dismiss="offcanvas" aria-label="Close"></button>
    </div>
    <div class="offcanvas-body p-0">
      <div class="list-group list-group-flush">
        <a href="#" class="list-group-item list-group-item-action py-3" data-nav-action="documents"><i class="fas fa-file-alt me-3 text-primary"></i>Documents</a>
        <a href="#" class="list-group-item list-group-item-action py-3" data-nav-action="folders"><i class="fas fa-folder me-3 text-primary"></i>Folders</a>
        <a href="#" class="list-group-item list-group-item-action py-3" data-nav-action="camera"><i class="fas fa-camera me-3 text-primary"></i>Camera Scanner</a>
        <a href="#" class="list-group-item list-group-item-action py-3" data-nav-action="import"><i class="fas fa-file-import me-3 text-primary"></i>Image &amp; PDF Import</a>
        <a href="#" class="list-group-item list-group-item-action py-3" data-nav-action="search"><i class="fas fa-search me-3 text-primary"></i>Document Search</a>
        <a href="#" class="list-group-item list-group-item-action py-3" data-nav-action="merge"><i class="fas fa-object-group me-3 text-primary"></i>PDF Merge</a>
        <a href="#" class="list-group-item list-group-item-action py-3" data-nav-action="backup"><i class="fas fa-database me-3 text-primary"></i>Backup and Restore</a>
      </div>
    </div>
  </div>

  <!-- Main Content -->
  <main class="cs-main-container">
    <!-- Collapsible Search Bar -->
    <div id="searchBarCollapse" class="cs-panel mb-3 d-none">
      <div class="input-group">
        <span class="input-group-text bg-white border-end-0"><i class="fas fa-search text-muted"></i></span>
        <input type="text" id="searchInput" class="form-control border-start-0" placeholder="Search by document name or OCR text...">
        <button type="button" id="btnClearSearch" class="btn btn-outline-secondary">Clear</button>
      </div>
    </div>

    <!-- Main Document Panel -->
    <div class="cs-panel">
      <div class="cs-toolbar">
        <nav id="folderBreadcrumb" class="cs-breadcrumb" aria-label="Breadcrumb"></nav>

        <div class="d-flex flex-wrap align-items-center gap-2">
          <select id="sortSelect" class="form-select form-select-sm" style="width: auto;" aria-label="Sort Documents">
            <option value="recent">Recent</option>
            <option value="created">Date Created</option>
            <option value="name">Name (A-Z)</option>
            <option value="pages">Most Pages</option>
          </select>
          <button type="button" id="btnQuickNewFolder" class="btn btn-sm btn-outline-primary" title="New Folder">
            <i class="fas fa-folder-plus me-1"></i>New Folder
          </button>
          <button type="button" id="btnManageFolders" class="btn btn-sm btn-outline-secondary" title="Folder Management">
            <i class="fas fa-folder-open me-1"></i>Folders
          </button>
        </div>
      </div>

      <!-- Subfolder Shortcuts -->
      <div id="subfolderChips" class="cs-folder-chips"></div>

      <!-- Documents Grid / List -->
      <div id="documentsContainer"></div>

      <!-- Empty Document State -->
      <div id="emptyDocumentsState" class="text-center py-5 d-none">
        <i class="fas fa-file-alt fa-3x text-secondary mb-3 opacity-50"></i>
        <h5 class="fw-semibold">No documents yet</h5>
        <p class="text-muted small mb-3">Scan a document using your camera or import images and PDFs to get started.</p>
      </div>
    </div>
  </main>

  <!-- Floating Action Buttons -->
  <div class="cs-fab-group">
    <button type="button" id="fabImport" class="cs-fab cs-fab-import" title="Import Image or PDF" aria-label="Import Image or PDF">
      <i class="fas fa-file-import"></i>
    </button>
    <button type="button" id="fabCamera" class="cs-fab cs-fab-camera" title="Scan Document with Camera" aria-label="Scan Document with Camera">
      <i class="fas fa-camera"></i>
    </button>
  </div>

  <!-- Batch Action Bar -->
  <div id="batchActionBar" class="cs-batch-bar d-none">
    <div>
      <strong id="batchSelectedCount">0</strong> selected
    </div>
    <div class="d-flex flex-wrap gap-2">
      <button type="button" id="btnBatchCancel" class="btn btn-sm btn-light">Cancel</button>
      <button type="button" id="btnBatchMove" class="btn btn-sm btn-outline-light"><i class="fas fa-arrows-alt me-1"></i>Move</button>
      <button type="button" id="btnBatchMerge" class="btn btn-sm btn-outline-light"><i class="fas fa-object-group me-1"></i>Merge</button>
      <button type="button" id="btnBatchDelete" class="btn btn-sm btn-danger"><i class="fas fa-trash me-1"></i>Delete</button>
    </div>
  </div>

  <!-- Hidden Multi-File Import Input -->
  <input type="file" id="importFileInput" class="d-none" multiple accept="image/*,application/pdf,.pdf">

  <!-- Camera Scanner Overlay -->
  <div id="cameraOverlay" class="cs-overlay d-none">
    <div class="d-flex align-items-center justify-content-between p-3 border-bottom border-secondary">
      <button type="button" id="btnCameraCancel" class="btn btn-sm btn-outline-light">Cancel</button>
      <div class="fw-semibold">Camera Scanner (<span id="cameraPageCount">0</span> page(s))</div>
      <button type="button" id="btnCameraNext" class="btn btn-sm btn-primary" disabled>Next <i class="fas fa-arrow-right ms-1"></i></button>
    </div>

    <div class="flex-grow-1 d-flex flex-column align-items-center justify-content-center p-2 position-relative">
      <div id="cameraErrorBox" class="alert alert-warning d-none mx-3" role="alert"></div>
      <div class="position-relative w-100" style="max-width: 720px;">
        <video id="cameraVideo" playsinline autoplay muted class="w-100 rounded-3 bg-black" style="max-height: 58vh; object-fit: cover;"></video>
        <canvas id="cameraOverlayCanvas" class="position-absolute top-0 start-0 w-100 h-100" style="pointer-events: none;"></canvas>
      </div>
    </div>

    <div class="p-3 bg-dark border-top border-secondary">
      <div id="cameraThumbStrip" class="cs-thumb-strip mb-2"></div>
      <div class="d-flex align-items-center justify-content-around">
        <button type="button" id="btnCameraSwitch" class="btn btn-outline-light btn-sm"><i class="fas fa-sync-alt me-1"></i>Switch Camera</button>
        <button type="button" id="btnCameraCapture" class="btn btn-primary btn-lg rounded-circle" style="width:64px;height:64px;" title="Capture"><i class="fas fa-camera"></i></button>
        <button type="button" id="btnCameraGallery" class="btn btn-outline-light btn-sm"><i class="fas fa-images me-1"></i>Gallery</button>
      </div>
    </div>
  </div>

  <!-- Crop & Image Editor Overlay -->
  <div id="editorOverlay" class="cs-overlay d-none">
    <div class="d-flex align-items-center justify-content-between p-3 border-bottom border-secondary">
      <button type="button" id="btnEditorClose" class="btn btn-sm btn-outline-light"><i class="fas fa-times me-1"></i>Close</button>
      <div class="btn-group btn-group-sm">
        <button type="button" id="btnModeCrop" class="btn btn-outline-light active">Crop</button>
        <button type="button" id="btnModeFilter" class="btn btn-outline-light">Filters</button>
      </div>
      <button type="button" id="btnEditorDone" class="btn btn-sm btn-success"><i class="fas fa-check me-1"></i>Save</button>
    </div>

    <div class="flex-grow-1 d-flex flex-column align-items-center justify-content-center p-3">
      <div class="cs-crop-stage">
        <canvas id="editorCanvas"></canvas>
        <div id="editorHandlesWrap"></div>
      </div>
    </div>

    <!-- Crop Mode Controls -->
    <div id="editorCropControls" class="p-3 bg-dark border-top border-secondary">
      <div class="d-flex flex-wrap justify-content-center gap-2">
        <button type="button" id="btnAutoDetect" class="btn btn-sm btn-outline-light"><i class="fas fa-magic me-1"></i>Auto Detect</button>
        <button type="button" id="btnResetCrop" class="btn btn-sm btn-outline-light"><i class="fas fa-undo me-1"></i>Reset</button>
        <button type="button" id="btnRotateLeft" class="btn btn-sm btn-outline-light"><i class="fas fa-rotate-left me-1"></i>Rotate Left</button>
        <button type="button" id="btnRotateRight" class="btn btn-sm btn-outline-light"><i class="fas fa-rotate-right me-1"></i>Rotate Right</button>
        <button type="button" id="btnApplyCrop" class="btn btn-sm btn-primary"><i class="fas fa-crop me-1"></i>Apply Crop</button>
      </div>
    </div>

    <!-- Filter / Enhancement Mode Controls -->
    <div id="editorFilterControls" class="p-3 bg-dark border-top border-secondary d-none">
      <div id="editorFilterList" class="d-flex flex-wrap justify-content-center gap-2 mb-2"></div>
      <div class="d-flex flex-wrap justify-content-center gap-2">
        <button type="button" id="btnFilterCrop" class="btn btn-sm btn-outline-light"><i class="fas fa-crop me-1"></i>Crop</button>
        <button type="button" id="btnFilterRotLeft" class="btn btn-sm btn-outline-light"><i class="fas fa-rotate-left me-1"></i>Rotate Left</button>
        <button type="button" id="btnFilterRotRight" class="btn btn-sm btn-outline-light"><i class="fas fa-rotate-right me-1"></i>Rotate Right</button>
        <button type="button" id="btnApplyAllFilter" class="btn btn-sm btn-info text-dark"><i class="fas fa-layer-group me-1"></i>Apply All</button>
      </div>
    </div>

    <!-- Batch Page Thumbnails & Add Page Actions -->
    <div class="px-3 pb-3 bg-dark">
      <div class="d-flex align-items-center justify-content-between gap-2">
        <div id="editorThumbStrip" class="cs-thumb-strip flex-grow-1"></div>
        <div class="d-flex gap-1 flex-shrink-0">
          <button type="button" id="btnEditorAddCamera" class="btn btn-sm btn-outline-light" title="Add Page via Camera"><i class="fas fa-camera"></i></button>
          <button type="button" id="btnEditorAddImport" class="btn btn-sm btn-outline-light" title="Add Page via Import"><i class="fas fa-file-import"></i></button>
        </div>
      </div>
    </div>
  </div>

  <!-- Document Viewer Overlay -->
  <div id="documentViewerOverlay" class="cs-overlay cs-overlay-light d-none">
    <header class="cs-header d-flex align-items-center justify-content-between">
      <div class="d-flex align-items-center gap-2 min-w-0">
        <button type="button" id="btnViewerBack" class="btn-icon" title="Back"><i class="fas fa-arrow-left"></i></button>
        <h2 id="viewerTitle" class="cs-brand-title text-truncate">Document</h2>
        <button type="button" id="btnViewerRename" class="btn-icon" title="Rename"><i class="fas fa-pen fa-sm"></i></button>
      </div>

      <div class="d-flex align-items-center gap-1">
        <button type="button" id="btnViewerOcr" class="btn btn-sm btn-light text-primary fw-semibold"><i class="fas fa-font me-1"></i>OCR Text</button>
        <button type="button" id="btnViewerPdf" class="btn btn-sm btn-light text-primary fw-semibold"><i class="fas fa-file-pdf me-1"></i>PDF Export</button>
        <div class="dropdown">
          <button type="button" class="btn-icon" data-bs-toggle="dropdown" aria-expanded="false" title="More Actions"><i class="fas fa-ellipsis-v"></i></button>
          <ul class="dropdown-menu dropdown-menu-end shadow">
            <li><a class="dropdown-item" href="#" id="btnViewerAddCamera"><i class="fas fa-camera me-2"></i>Add Page (Camera)</a></li>
            <li><a class="dropdown-item" href="#" id="btnViewerAddImport"><i class="fas fa-file-import me-2"></i>Add Page (Import)</a></li>
            <li><a class="dropdown-item" href="#" id="btnViewerExportJpg"><i class="fas fa-file-image me-2"></i>Export JPG</a></li>
            <li><a class="dropdown-item" href="#" id="btnViewerMoveFolder"><i class="fas fa-folder me-2"></i>Move to Folder</a></li>
            <li><a class="dropdown-item" href="#" id="btnViewerEmailDoc"><i class="fas fa-envelope me-2"></i>Email Document</a></li>
            <li><a class="dropdown-item" href="#" id="btnViewerPrintPdf"><i class="fas fa-print me-2"></i>Print PDF</a></li>
            <li><hr class="dropdown-divider"></li>
            <li><a class="dropdown-item text-danger" href="#" id="btnViewerDeleteDoc"><i class="fas fa-trash me-2"></i>Delete Document</a></li>
          </ul>
        </div>
      </div>
    </header>

    <div class="cs-main-container w-100">
      <!-- Page Selection / Extraction Bar -->
      <div id="viewerExtractBar" class="alert alert-primary d-flex flex-wrap align-items-center justify-content-between gap-2 d-none">
        <div><strong id="viewerSelectedPageCount">0</strong> page(s) selected</div>
        <div class="d-flex flex-wrap gap-2">
          <button type="button" id="btnExtractCancel" class="btn btn-sm btn-secondary">Cancel</button>
          <button type="button" id="btnExtractNewDoc" class="btn btn-sm btn-primary"><i class="fas fa-file-medical me-1"></i>Save as New Document</button>
          <button type="button" id="btnExtractPdf" class="btn btn-sm btn-success"><i class="fas fa-file-pdf me-1"></i>Split to PDF</button>
        </div>
      </div>

      <div class="d-flex justify-content-between align-items-center mb-2"><span class="cs-drag-hint"><i class="fas fa-arrows-alt me-1"></i>Tip: Drag and drop pages to reorder, or check pages to extract/split.</span></div>
      <div id="viewerPagesGrid" class="cs-page-grid"></div>
    </div>
  </div>

  <!-- Folder Manager Modal -->
  <div class="modal fade" id="folderManagerModal" tabindex="-1">
    <div class="modal-dialog modal-lg">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title"><i class="fas fa-folder-open me-2 text-primary"></i>Folder Management</h5>
          <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          <div id="folderManagerList" class="list-group"></div>
        </div>
      </div>
    </div>
  </div>

  <!-- Page Preview Modal -->
  <div class="modal fade" id="pagePreviewModal" tabindex="-1">
    <div class="modal-dialog modal-lg modal-dialog-centered">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title">Page Preview</h5>
          <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body text-center">
          <img id="pagePreviewImg" src="" class="img-fluid rounded" alt="Page Preview">
        </div>
      </div>
    </div>
  </div>

  <!-- OCR Modal -->
  <div class="modal fade" id="ocrModal" tabindex="-1">
    <div class="modal-dialog modal-lg">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title"><i class="fas fa-font me-2 text-primary"></i>OCR Text Recognition (English)</h5>
          <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          <div class="d-flex flex-wrap gap-2 align-items-center justify-content-between mb-2">
            <select id="ocrPageSelect" class="form-select form-select-sm" style="width:auto;"></select>
            <div class="d-flex gap-2">
              <button type="button" id="btnRunPageOcr" class="btn btn-sm btn-primary"><i class="fas fa-text-height me-1"></i>Recognize Page</button>
              <button type="button" id="btnRunAllOcr" class="btn btn-sm btn-outline-primary"><i class="fas fa-layer-group me-1"></i>Full Document OCR</button>
            </div>
          </div>
          <div id="ocrStatusText" class="small text-muted mb-2"></div>
          <textarea id="ocrTextArea" class="form-control" rows="10" placeholder="Recognized text will appear here..."></textarea>
        </div>
        <div class="modal-footer">
          <button type="button" id="btnCopyOcr" class="btn btn-outline-secondary"><i class="fas fa-copy me-1"></i>Copy Text</button>
          <button type="button" id="btnSaveOcr" class="btn btn-primary"><i class="fas fa-save me-1"></i>Save OCR</button>
        </div>
      </div>
    </div>
  </div>

  <!-- PDF Preview Modal -->
  <div class="modal fade" id="pdfPreviewModal" tabindex="-1">
    <div class="modal-dialog modal-xl">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title"><i class="fas fa-file-pdf me-2 text-danger"></i>PDF Preview</h5>
          <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body p-0" style="height: 70vh;">
          <iframe id="pdfPreviewFrame" class="w-100 h-100 border-0" title="PDF Preview"></iframe>
        </div>
        <div class="modal-footer d-flex flex-wrap justify-content-between">
          <div class="d-flex flex-wrap gap-2">
            <button type="button" id="btnPdfDownload" class="btn btn-primary"><i class="fas fa-download me-1"></i>Download PDF</button>
            <button type="button" id="btnPdfPrint" class="btn btn-outline-secondary"><i class="fas fa-print me-1"></i>Print</button>
            <button type="button" id="btnPdfShare" class="btn btn-outline-primary"><i class="fas fa-share-alt me-1"></i>Share</button>
            <button type="button" id="btnPdfEmail" class="btn btn-outline-secondary"><i class="fas fa-envelope me-1"></i>Email</button>
          </div>
          <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Close</button>
        </div>
      </div>
    </div>
  </div>

  <!-- JPG Export Preview Modal -->
  <div class="modal fade" id="jpgPreviewModal" tabindex="-1">
    <div class="modal-dialog modal-lg">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title"><i class="fas fa-file-image me-2 text-primary"></i>JPG Export</h5>
          <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
        </div>
        <div id="jpgPreviewList" class="modal-body"></div>
      </div>
    </div>
  </div>

  <!-- Merge Documents Modal -->
  <div class="modal fade" id="mergeModal" tabindex="-1">
    <div class="modal-dialog modal-lg">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title"><i class="fas fa-object-group me-2 text-primary"></i>Merge Documents into PDF</h5>
          <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          <p class="small text-muted">Select documents to merge in order of selection:</p>
          <div id="mergeDocList" class="list-group"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
          <button type="button" id="btnExecuteMerge" class="btn btn-primary"><i class="fas fa-file-pdf me-1"></i>Generate Merged PDF</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Backup & Restore Modal -->
  <div class="modal fade" id="backupModal" tabindex="-1">
    <div class="modal-dialog">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title"><i class="fas fa-database me-2 text-primary"></i>Backup &amp; Restore</h5>
          <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          <h6>Export ZIP Backup</h6>
          <p class="small text-muted">Download a complete ZIP archive containing database records, OCR text, and all image files.</p>
          <button type="button" id="btnDownloadBackup" class="btn btn-primary mb-4"><i class="fas fa-download me-1"></i>Download Backup ZIP</button>

          <hr>

          <h6>Restore from ZIP Backup (Max 200 MB)</h6>
          <div class="mb-2">
            <label class="form-label small">Restore Mode</label>
            <select id="restoreModeSelect" class="form-select form-select-sm">
              <option value="merge">Merge (Add records &amp; files to existing data)</option>
              <option value="replace">Replace (Overwrite existing data)</option>
            </select>
          </div>
          <div class="mb-3">
            <input type="file" id="restoreZipInput" class="form-control form-control-sm" accept=".zip,application/zip">
          </div>
          <button type="button" id="btnRestoreBackup" class="btn btn-warning"><i class="fas fa-upload me-1"></i>Restore Backup</button>
          <div id="restoreStatusMsg" class="small mt-2 fw-semibold"></div>
        </div>
      </div>
    </div>
  </div>


  <!-- PDF Page Size Selection Modal -->
  <div class="modal fade" id="pdfSizeModal" tabindex="-1">
    <div class="modal-dialog modal-dialog-centered">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title"><i class="fas fa-file-pdf me-2 text-danger"></i>Export PDF Settings</h5>
          <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          <label for="pdfPageSizeSelect" class="form-label fw-semibold">Page Size</label>
          <select id="pdfPageSizeSelect" class="form-select">
            <option value="A4" selected>A4 (210 × 297 mm)</option>
            <option value="Letter">Letter (8.5 × 11 in)</option>
            <option value="Legal">Legal (8.5 × 14 in)</option>
          </select>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
          <button type="button" id="btnConfirmPdfExport" class="btn btn-primary"><i class="fas fa-file-pdf me-1"></i>Generate PDF</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Move Destination Modal -->
  <div class="modal fade" id="moveTargetModal" tabindex="-1">
    <div class="modal-dialog modal-dialog-centered">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title" id="moveTargetModalTitle"><i class="fas fa-folder me-2 text-primary"></i>Move To Folder</h5>
          <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          <label for="moveTargetSelect" class="form-label small text-muted">Choose destination folder</label>
          <select id="moveTargetSelect" class="form-select"></select>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
          <button type="button" id="btnConfirmMoveTarget" class="btn btn-primary">Move Here</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Reusable Name / Title Input Modal -->
  <div class="modal fade" id="inputPromptModal" tabindex="-1">
    <div class="modal-dialog modal-dialog-centered">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title" id="inputPromptTitle">Enter Name</h5>
          <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          <label for="inputPromptField" id="inputPromptLabel" class="form-label small text-muted"></label>
          <input type="text" id="inputPromptField" class="form-control" maxlength="180">
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
          <button type="button" id="btnConfirmInputPrompt" class="btn btn-primary">Confirm</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Toast Container -->
  <div id="csToastContainer" class="cs-toast-container"></div>

  <!-- Local Libraries -->
  <script src="libraries/bootstrap/bootstrap.bundle.min.js"></script>
  <script src="libraries/opencv/opencv.js"></script>
  <script src="libraries/pdf-lib/pdf-lib.min.js"></script>
  <script src="libraries/pdfjs/pdf.min.js"></script>
  <script src="libraries/tesseract/tesseract.min.js"></script>

  <!-- Application Scripts -->
  <script src="assets/js/vision.js"></script>
  <script src="assets/js/camera.js"></script>
  <script src="assets/js/editor.js"></script>
  <script src="assets/js/ocr.js"></script>
  <script src="assets/js/pdf-export.js"></script>
  <script src="assets/js/app.js"></script>
</body>
</html>

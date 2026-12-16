# Clear Scanner — Document Scanning & PDF Management System
<img width="1911" height="993" alt="image" src="https://github.com/user-attachments/assets/bc4cc37c-1248-402b-8067-81360ac96536" />

**Clear Scanner** is a self-hosted, single-user web-based document scanning, image enhancement, OCR, and PDF management application built with **PHP 8+**, **SQLite (PDO)**, **Vanilla JavaScript**, **HTML5 Canvas**, and **Bootstrap 5**.

---

## Features
<img width="1917" height="976" alt="image" src="https://github.com/user-attachments/assets/baf74c33-bf4b-4d7b-986d-3c031c4c7f43" />

- **Live Camera Document Scanner (`navigator.mediaDevices.getUserMedia`)**
  - Real-time document boundary detection overlay.
  - Multi-page scanning session with live thumbnail strip and page counter.
  - Front/rear camera switching and gallery image import fallback.
- **Automatic Edge Detection & Manual Perspective Crop**
  - Automatic 4-corner detection using OpenCV.js (when loaded) or the built-in JavaScript Sobel gradient & homography engine.
  - Interactive draggable 4-corner handles, **Auto Detect**, **Reset**, **Rotate Left/Right**, and **Apply Crop**.
<img width="1917" height="972" alt="image" src="https://github.com/user-attachments/assets/c508e246-d01f-4dbf-a233-e75e2d689195" />

-  **Image Enhancement Filters & Batch Editing**
  - Six image enhancement modes: **Original**, **Photo**, **Document**, **Clear**, **Color**, and **Black & White**.
  - **Apply All** filter batching across all pages in a scanning/import session.
- **Document & Nested Folder Organization**
  - Nested folders with breadcrumb navigation, subfolder chips, and circular-move protection.
  - Grid and List view modes, sorting (**Recent**, **Date Created**, **Name (A-Z)**, **Most Pages**), and multi-select batch **Move**, **Merge**, and **Delete**.
- **Multi-Page Document Viewer**
  - Drag-and-drop page reordering, full-resolution page preview, individual page re-editing, page deletion, page extraction into a new document, and page splitting into a separate PDF.
    -<img width="1917" height="1053" alt="image" src="https://github.com/user-attachments/assets/b98aed43-6401-4fad-9989-d11128818133" />
- **Image & PDF Import / Export / Merge**
  - Import JPG, PNG, WebP, and multi-page PDF files into the normal crop/filter workflow.
  - Export multi-page PDFs (**A4**, **Letter**, **Legal**) with live PDF preview, download, print, Web Share API, and `mailto:` email workflow.
  - Export individual or selected pages as JPGs and merge multiple documents into a single PDF.
- **Local OCR Text Recognition**
  - Local browser OCR (`eng`) via Tesseract.js with SQLite persistence (`document_ocr`) and full-text search across document titles and recognized OCR text.
    <img width="1917" height="1066" alt="image" src="https://github.com/user-attachments/assets/489ab76f-cdb3-4899-9381-f7cbbcb21973" />

- **Full ZIP Backup & Restore**
  - Exports a complete ZIP backup (`manifest.json`, `database.json`, and `files/{originals,pages,thumbs}`) and supports **Merge** or **Replace** restoration (up to 200 MB) with Zip-Slip path validation.

---

## Folder Structure

```text
ClearScanner/
├── index.php                  # Main single-page application UI & modals
├── README.md                  # Documentation & XAMPP setup guide
├── api/
│   ├── documents.php          # Document CRUD, search, sort & batch actions
│   ├── folders.php            # Nested folder CRUD & cycle prevention
│   ├── pages.php              # Page upload, thumbnails, reorder & extraction
│   ├── ocr.php                # Per-page & document OCR storage
│   ├── backup.php             # ZIP backup export & Merge/Replace restore
│   └── file.php               # Token-based secure image delivery
├── config/
│   ├── database.php           # SQLite PDO connection & automatic schema init
│   ├── helpers.php            # Security, MIME checks, path guards & thumbnails
│   └── .htaccess              # Blocks direct HTTP access
├── database/
│   ├── clear_scanner.sqlite   # Auto-created SQLite database
│   └── .htaccess              # Blocks direct HTTP access
├── uploads/
│   ├── originals/             # Original unedited page images
│   ├── pages/                 # Processed/cropped/filtered page images
│   ├── thumbs/                # Generated 360px JPEG thumbnails
│   └── .htaccess              # Disables directory listing & script execution
├── assets/
│   ├── css/app.css            # Custom responsive theme & overlay styles
│   └── js/
│       ├── app.js             # Main UI controller, folders, viewer & modals
│       ├── camera.js          # WebRTC camera preview, overlay & capture
│       ├── editor.js          # 4-corner crop, rotation & 6-filter batch editor
│       ├── ocr.js             # Tesseract.js local OCR & database sync
│       ├── pdf-export.js      # PDF (A4/Letter/Legal), JPG export & merge
│       └── vision.js          # OpenCV.js + JS Sobel/Homography image engine
└── libraries/
    ├── bootstrap/
    ├── fontawesome/
    ├── opencv/
    ├── pdf-lib/
    ├── pdfjs/
    └── tesseract/
```

---

## Installation on XAMPP (Windows)

1. Extract `ClearScanner` into your XAMPP `htdocs` directory:
   ```text
   C:\xampp\htdocs\ClearScanner\
   ```
2. Open **XAMPP Control Panel** and start **Apache**.
3. Verify PHP extensions in `C:\xampp\php\php.ini`:
   - `extension=pdo_sqlite`
   - `extension=sqlite3`
   - `extension=zip`
   - `extension=gd` (for fast JPEG thumbnail generation)
4. Open your browser and navigate to:
   - `http://localhost/ClearScanner/` (or `http://localhost:8080/ClearScanner/` if Apache runs on port `8080`).
5. *(Optional)* To enable full client-side PDF-to-Canvas import and offline neural OCR, place the official distribution files into `libraries/`:
   - `libraries/pdfjs/pdf.min.js` & `libraries/pdfjs/pdf.worker.min.js`
   - `libraries/tesseract/tesseract.min.js`, `worker.min.js`, & `eng.traineddata.gz`
   - `libraries/opencv/opencv.js` & `libraries/pdf-lib/pdf-lib.min.js`

---

## API Reference

| Endpoint | Methods | Purpose |
| :--- | :--- | :--- |
| `api/documents.php` | `GET`, `POST`, `PUT`, `DELETE` | List, search, sort, create, rename, move, delete, and batch-manage documents |
| `api/folders.php` | `GET`, `POST`, `PUT`, `DELETE` | Manage nested folders, breadcrumbs, and prevent circular parent links |
| `api/pages.php` | `POST`, `PUT`, `DELETE` | Upload/update page images, generate thumbnails, reorder pages, extract to new doc |
| `api/ocr.php` | `GET`, `POST`, `PUT` | Retrieve and save English (`eng`) OCR text per page/document |
| `api/backup.php` | `GET`, `POST` | Download full ZIP backup or restore via `merge` / `replace` mode |
| `api/file.php` | `GET` | Serve `original`, `page`, or `thumb` images securely by `file_token` |

---

## Security Architecture

- **Prepared Statements:** All SQLite queries use PDO prepared statements with foreign-key enforcement (`PRAGMA foreign_keys = ON`).
- **Protected Storage:** Direct HTTP access to `config/`, `database/`, and raw PHP execution in `uploads/` is blocked via `.htaccess`; images are streamed exclusively through `api/file.php` using random 32-character hex tokens and `realpath()` traversal checks.
- **Same-Origin Write Guard:** State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) verify matching `Origin` and `Host` headers.

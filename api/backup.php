<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/config/helpers.php';

enforceSameOrigin();
$pdo = getDatabaseConnection();
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

function rrmdir(string $dir): void
{
    if (!is_dir($dir)) {
        return;
    }
    $items = scandir($dir);
    if ($items === false) {
        return;
    }
    foreach ($items as $item) {
        if ($item === '.' || $item === '..') {
            continue;
        }
        $path = $dir . DIRECTORY_SEPARATOR . $item;
        if (is_dir($path)) {
            rrmdir($path);
        } else {
            @unlink($path);
        }
    }
    @rmdir($dir);
}

if ($method === 'GET') {
    if (!class_exists('ZipArchive')) {
        sendError('PHP ZipArchive extension is not enabled.', 500);
    }

    $folders = $pdo->query('SELECT * FROM folders ORDER BY id ASC')->fetchAll();
    $documents = $pdo->query('SELECT * FROM documents ORDER BY id ASC')->fetchAll();
    $pages = $pdo->query('SELECT * FROM document_pages ORDER BY id ASC')->fetchAll();
    $ocr = $pdo->query('SELECT * FROM document_ocr ORDER BY id ASC')->fetchAll();

    $manifest = [
        'app' => 'Clear Scanner',
        'version' => '1.0.0',
        'exported_at' => nowIso(),
        'counts' => [
            'folders' => count($folders),
            'documents' => count($documents),
            'pages' => count($pages),
            'ocr' => count($ocr),
        ],
    ];

    $tmpZip = tempnam(sys_get_temp_dir(), 'clear_scanner_bak_') . '.zip';
    $zip = new ZipArchive();
    if ($zip->open($tmpZip, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
        sendError('Could not create temporary ZIP backup.', 500);
    }

    $zip->addFromString('manifest.json', json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
    $zip->addFromString('database.json', json_encode([
        'folders' => $folders,
        'documents' => $documents,
        'pages' => $pages,
        'ocr' => $ocr,
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

    foreach ($pages as $p) {
        foreach ([['originals', 'original_path'], ['pages', 'image_path'], ['thumbs', 'thumb_path']] as [$cat, $col]) {
            $fname = basename((string)($p[$col] ?? ''));
            if ($fname !== '') {
                $sp = resolveSafeUploadPath($cat, $fname);
                if ($sp && is_file($sp)) {
                    $zip->addFile($sp, "files/{$cat}/{$fname}");
                }
            }
        }
    }

    $zip->close();

    $downloadName = 'ClearScanner_Backup_' . gmdate('Ymd_His') . '.zip';
    header('Content-Type: application/zip');
    header('Content-Disposition: attachment; filename="' . $downloadName . '"');
    header('Content-Length: ' . (string)filesize($tmpZip));
    header('X-Content-Type-Options: nosniff');
    readfile($tmpZip);
    @unlink($tmpZip);
    exit;
}

if ($method === 'POST') {
    if (!class_exists('ZipArchive')) {
        sendError('PHP ZipArchive extension is not enabled.', 500);
    }

    $maxBackupBytes = 200 * 1024 * 1024; // 200 MB
    if (!isset($_FILES['backup_zip']) || ($_FILES['backup_zip']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        sendError('Please select a valid ZIP backup file to upload.', 400);
    }
    if ((int)($_FILES['backup_zip']['size'] ?? 0) <= 0 || (int)($_FILES['backup_zip']['size'] ?? 0) > $maxBackupBytes) {
        sendError('Backup file must be greater than 0 and at most 200 MB.', 400);
    }

    $mode = strtolower(trim((string)($_POST['mode'] ?? 'merge')));
    if (!in_array($mode, ['merge', 'replace'], true)) {
        sendError('Restore mode must be merge or replace.', 400);
    }

    $zip = new ZipArchive();
    if ($zip->open($_FILES['backup_zip']['tmp_name']) !== true) {
        sendError('Invalid or corrupted ZIP archive.', 400);
    }

    $manifestRaw = $zip->getFromName('manifest.json');
    $dbRaw = $zip->getFromName('database.json');
    if ($manifestRaw === false || $dbRaw === false) {
        $zip->close();
        sendError('Backup ZIP is missing manifest.json or database.json.', 400);
    }

    $manifest = json_decode($manifestRaw, true);
    $payload = json_decode($dbRaw, true);
    if (!is_array($manifest) || ($manifest['app'] ?? '') !== 'Clear Scanner' || !is_array($payload)) {
        $zip->close();
        sendError('Invalid Clear Scanner backup manifest or data format.', 400);
    }

    // Prevent Zip Slip
    for ($i = 0; $i < $zip->numFiles; $i++) {
        $entryName = $zip->getNameIndex($i);
        if (str_contains($entryName, '..') || str_starts_with($entryName, '/') || str_starts_with($entryName, '\\')) {
            $zip->close();
            sendError('Unsafe file path detected inside backup archive.', 400);
        }
    }

    $extractDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'clear_scanner_restore_' . bin2hex(random_bytes(8));
    mkdir($extractDir, 0755, true);
    $zip->extractTo($extractDir);
    $zip->close();

    $foldersData = is_array($payload['folders'] ?? null) ? $payload['folders'] : [];
    $docsData = is_array($payload['documents'] ?? null) ? $payload['documents'] : [];
    $pagesData = is_array($payload['pages'] ?? null) ? $payload['pages'] : [];
    $ocrData = is_array($payload['ocr'] ?? null) ? $payload['ocr'] : [];

    $pdo->beginTransaction();
    try {
        if ($mode === 'replace') {
            $pdo->exec('DELETE FROM document_ocr;');
            $pdo->exec('DELETE FROM document_pages;');
            $pdo->exec('DELETE FROM documents;');
            $pdo->exec('DELETE FROM folders;');
        }

        // Map old folder IDs to new folder IDs
        $folderIdMap = [];
        // Two-pass folder insert for nested parent_id resolution
        $pendingFolders = $foldersData;
        $passes = 0;
        while (!empty($pendingFolders) && $passes < 50) {
            $nextPending = [];
            $progressed = false;
            foreach ($pendingFolders as $f) {
                $oldId = (int)($f['id'] ?? 0);
                $oldParent = isset($f['parent_id']) && $f['parent_id'] !== null ? (int)$f['parent_id'] : null;
                $mappedParent = null;
                if ($oldParent !== null) {
                    if (isset($folderIdMap[$oldParent])) {
                        $mappedParent = $folderIdMap[$oldParent];
                    } elseif ($mode === 'merge') {
                        $chkP = $pdo->prepare('SELECT id FROM folders WHERE id = :id');
                        $chkP->execute([':id' => $oldParent]);
                        if ($chkP->fetch()) {
                            $mappedParent = $oldParent;
                        } else {
                            $nextPending[] = $f;
                            continue;
                        }
                    } else {
                        $nextPending[] = $f;
                        continue;
                    }
                }

                $insF = $pdo->prepare('INSERT INTO folders (parent_id, name, created_at, updated_at) VALUES (:pid, :name, :c, :u)');
                $insF->execute([
                    ':pid' => $mappedParent,
                    ':name' => (string)($f['name'] ?? 'Folder'),
                    ':c' => (string)($f['created_at'] ?? nowIso()),
                    ':u' => (string)($f['updated_at'] ?? nowIso()),
                ]);
                $newFId = (int)$pdo->lastInsertId();
                if ($oldId > 0) {
                    $folderIdMap[$oldId] = $newFId;
                }
                $progressed = true;
            }
            if (!$progressed) {
                // Force-insert remaining orphaned parent references at root
                foreach ($nextPending as $f) {
                    $oldId = (int)($f['id'] ?? 0);
                    $insF = $pdo->prepare('INSERT INTO folders (parent_id, name, created_at, updated_at) VALUES (NULL, :name, :c, :u)');
                    $insF->execute([
                        ':name' => (string)($f['name'] ?? 'Folder'),
                        ':c' => (string)($f['created_at'] ?? nowIso()),
                        ':u' => (string)($f['updated_at'] ?? nowIso()),
                    ]);
                    if ($oldId > 0) {
                        $folderIdMap[$oldId] = (int)$pdo->lastInsertId();
                    }
                }
                break;
            }
            $pendingFolders = $nextPending;
            $passes++;
        }

        if ($mode === 'replace') {
            foreach (['originals', 'pages', 'thumbs'] as $cat) {
                $dir = getCategoryDir($cat);
                foreach (glob($dir . DIRECTORY_SEPARATOR . '*') ?: [] as $existingFile) {
                    if (is_file($existingFile)) {
                        @unlink($existingFile);
                    }
                }
            }
        }

        $docIdMap = [];
        foreach ($docsData as $d) {
            $oldDocId = (int)($d['id'] ?? 0);
            $oldFolderId = isset($d['folder_id']) && $d['folder_id'] !== null ? (int)$d['folder_id'] : null;
            $mappedFolderId = null;
            if ($oldFolderId !== null) {
                if (isset($folderIdMap[$oldFolderId])) {
                    $mappedFolderId = $folderIdMap[$oldFolderId];
                } elseif ($mode === 'merge') {
                    $chkD = $pdo->prepare('SELECT id FROM folders WHERE id = :id');
                    $chkD->execute([':id' => $oldFolderId]);
                    if ($chkD->fetch()) {
                        $mappedFolderId = $oldFolderId;
                    }
                }
            }

            $insD = $pdo->prepare('INSERT INTO documents (folder_id, title, created_at, updated_at) VALUES (:fid, :title, :c, :u)');
            $insD->execute([
                ':fid' => $mappedFolderId,
                ':title' => (string)($d['title'] ?? 'Restored Document'),
                ':c' => (string)($d['created_at'] ?? nowIso()),
                ':u' => (string)($d['updated_at'] ?? nowIso()),
            ]);
            $newDocId = (int)$pdo->lastInsertId();
            if ($oldDocId > 0) {
                $docIdMap[$oldDocId] = $newDocId;
            }
        }

        $pageIdMap = [];
        foreach ($pagesData as $p) {
            $oldDocId = (int)($p['document_id'] ?? 0);
            if (!isset($docIdMap[$oldDocId])) {
                continue;
            }
            $newDocId = $docIdMap[$oldDocId];
            $oldPageId = (int)($p['id'] ?? 0);

            $newToken = generateToken();
            $copyStored = function (string $cat, string $oldFileName, string $suffix) use ($extractDir, $newToken): string {
                $cleanOld = basename($oldFileName);
                $ext = pathinfo($cleanOld, PATHINFO_EXTENSION) ?: 'jpg';
                $ext = preg_replace('/[^a-zA-Z0-9]/', '', $ext) ?: 'jpg';
                $newName = $newToken . $suffix . '.' . $ext;
                $src = $extractDir . DIRECTORY_SEPARATOR . 'files' . DIRECTORY_SEPARATOR . $cat . DIRECTORY_SEPARATOR . $cleanOld;
                $dst = getCategoryDir($cat) . DIRECTORY_SEPARATOR . $newName;
                if ($cleanOld !== '' && is_file($src)) {
                    copy($src, $dst);
                }
                return $newName;
            };

            $origStored = $copyStored('originals', (string)($p['original_path'] ?? ''), '_orig');
            $pageStored = $copyStored('pages', (string)($p['image_path'] ?? ''), '');
            $thumbStored = $copyStored('thumbs', (string)($p['thumb_path'] ?? ''), '_thumb');

            $cropVal = $p['crop_corners'] ?? null;
            if (is_array($cropVal)) {
                $cropVal = json_encode($cropVal);
            }

            $insP = $pdo->prepare('
                INSERT INTO document_pages (
                    document_id, page_order, file_token, image_path, original_path, thumb_path,
                    filter_type, rotation, crop_corners, width, height, file_size, created_at, updated_at
                ) VALUES (
                    :did, :ord, :tok, :img, :orig, :thumb,
                    :flt, :rot, :crop, :w, :h, :sz, :c, :u
                )
            ');
            $insP->execute([
                ':did' => $newDocId,
                ':ord' => (int)($p['page_order'] ?? 1),
                ':tok' => $newToken,
                ':img' => $pageStored,
                ':orig' => $origStored,
                ':thumb' => $thumbStored,
                ':flt' => (string)($p['filter_type'] ?? 'Original'),
                ':rot' => (int)($p['rotation'] ?? 0),
                ':crop' => $cropVal,
                ':w' => (int)($p['width'] ?? 0),
                ':h' => (int)($p['height'] ?? 0),
                ':sz' => (int)($p['file_size'] ?? 0),
                ':c' => (string)($p['created_at'] ?? nowIso()),
                ':u' => (string)($p['updated_at'] ?? nowIso()),
            ]);
            $newPageId = (int)$pdo->lastInsertId();
            if ($oldPageId > 0) {
                $pageIdMap[$oldPageId] = ['page_id' => $newPageId, 'doc_id' => $newDocId];
            }
        }

        foreach ($ocrData as $o) {
            $oldPageId = (int)($o['page_id'] ?? 0);
            if (!isset($pageIdMap[$oldPageId])) {
                continue;
            }
            $mapped = $pageIdMap[$oldPageId];
            $lang = (string)($o['language'] ?? 'eng') ?: 'eng';
            $insO = $pdo->prepare('
                INSERT OR REPLACE INTO document_ocr (document_id, page_id, language, extracted_text, created_at, updated_at)
                VALUES (:did, :pid, :lang, :txt, :c, :u)
            ');
            $insO->execute([
                ':did' => $mapped['doc_id'],
                ':pid' => $mapped['page_id'],
                ':lang' => $lang,
                ':txt' => (string)($o['extracted_text'] ?? ''),
                ':c' => (string)($o['created_at'] ?? nowIso()),
                ':u' => (string)($o['updated_at'] ?? nowIso()),
            ]);
        }

        $pdo->commit();
        rrmdir($extractDir);

        sendJson([
            'success' => true,
            'mode' => $mode,
            'restored' => [
                'folders' => count($folderIdMap),
                'documents' => count($docIdMap),
                'pages' => count($pageIdMap),
            ],
        ]);
    } catch (Throwable $e) {
        $pdo->rollBack();
        rrmdir($extractDir);
        sendError('Restore failed: ' . $e->getMessage(), 500);
    }
}

sendError('Method not allowed.', 405);

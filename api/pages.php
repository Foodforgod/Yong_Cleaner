<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/config/helpers.php';

enforceSameOrigin();
$pdo = getDatabaseConnection();
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

function resequencePages(PDO $pdo, int $documentId): void
{
    $stmt = $pdo->prepare('SELECT id FROM document_pages WHERE document_id = :doc_id ORDER BY page_order ASC, id ASC');
    $stmt->execute([':doc_id' => $documentId]);
    $rows = $stmt->fetchAll();
    $order = 1;
    $upd = $pdo->prepare('UPDATE document_pages SET page_order = :ord WHERE id = :id');
    foreach ($rows as $r) {
        $upd->execute([':ord' => $order++, ':id' => (int)$r['id']]);
    }
}

if ($method === 'POST') {
    // Reorder action via JSON
    $contentType = $_SERVER['CONTENT_TYPE'] ?? '';
    if (stripos($contentType, 'application/json') !== false) {
        $data = getRequestJson();
        $action = (string)($data['action'] ?? '');

        if ($action === 'reorder') {
            $docId = (int)($data['document_id'] ?? 0);
            $orderedIds = $data['page_ids'] ?? [];
            if ($docId <= 0 || !is_array($orderedIds) || empty($orderedIds)) {
                sendError('Invalid document_id or page_ids for reorder.', 400);
            }

            $pdo->beginTransaction();
            try {
                $ord = 1;
                $stmt = $pdo->prepare('UPDATE document_pages SET page_order = :ord, updated_at = :upd WHERE id = :pid AND document_id = :doc_id');
                $now = nowIso();
                foreach ($orderedIds as $pid) {
                    $stmt->execute([
                        ':ord' => $ord++,
                        ':upd' => $now,
                        ':pid' => (int)$pid,
                        ':doc_id' => $docId,
                    ]);
                }
                resequencePages($pdo, $docId);
                touchDocument($pdo, $docId);
                $pdo->commit();
            } catch (Throwable $e) {
                $pdo->rollBack();
                sendError('Failed to reorder pages.', 500);
            }
            sendJson(['success' => true]);
        }

        if ($action === 'extract') {
            // Save selected pages as a new document
            $sourceDocId = (int)($data['source_document_id'] ?? 0);
            $pageIds = array_values(array_filter(array_map('intval', $data['page_ids'] ?? []), fn($v) => $v > 0));
            $newTitle = trim((string)($data['title'] ?? ''));
            if ($sourceDocId <= 0 || empty($pageIds)) {
                sendError('Source document and selected page IDs are required.', 400);
            }
            if ($newTitle === '') {
                $newTitle = 'Extracted Pages ' . gmdate('Y-m-d H:i');
            }

            $srcStmt = $pdo->prepare('SELECT folder_id FROM documents WHERE id = :id');
            $srcStmt->execute([':id' => $sourceDocId]);
            $srcDoc = $srcStmt->fetch();
            if (!$srcDoc) {
                sendError('Source document not found.', 404);
            }

            $placeholders = implode(',', array_fill(0, count($pageIds), '?'));
            $pStmt = $pdo->prepare("SELECT * FROM document_pages WHERE document_id = ? AND id IN ($placeholders)");
            $pStmt->execute(array_merge([$sourceDocId], $pageIds));
            $fetchedPages = [];
            foreach ($pStmt->fetchAll() as $fp) {
                $fetchedPages[(int)$fp['id']] = $fp;
            }

            $orderedPages = [];
            foreach ($pageIds as $pid) {
                if (isset($fetchedPages[$pid])) {
                    $orderedPages[] = $fetchedPages[$pid];
                }
            }
            if (empty($orderedPages)) {
                sendError('No matching pages found to extract.', 404);
            }

            $now = nowIso();
            $pdo->beginTransaction();
            try {
                $insDoc = $pdo->prepare('INSERT INTO documents (folder_id, title, created_at, updated_at) VALUES (:fid, :title, :c, :u)');
                $insDoc->execute([
                    ':fid' => $srcDoc['folder_id'],
                    ':title' => $newTitle,
                    ':c' => $now,
                    ':u' => $now,
                ]);
                $newDocId = (int)$pdo->lastInsertId();

                $ord = 1;
                foreach ($orderedPages as $op) {
                    $newToken = generateToken();
                    $origSrc = resolveSafeUploadPath('originals', basename((string)$op['original_path']));
                    $pageSrc = resolveSafeUploadPath('pages', basename((string)$op['image_path']));
                    $thumbSrc = resolveSafeUploadPath('thumbs', basename((string)$op['thumb_path']));

                    $extOrig = $origSrc ? (pathinfo($origSrc, PATHINFO_EXTENSION) ?: 'jpg') : 'jpg';
                    $extPage = $pageSrc ? (pathinfo($pageSrc, PATHINFO_EXTENSION) ?: 'jpg') : 'jpg';
                    $extThumb = $thumbSrc ? (pathinfo($thumbSrc, PATHINFO_EXTENSION) ?: 'jpg') : 'jpg';

                    $newOrigName = $newToken . '_orig.' . $extOrig;
                    $newPageName = $newToken . '.' . $extPage;
                    $newThumbName = $newToken . '_thumb.' . $extThumb;

                    if ($origSrc) {
                        copy($origSrc, getCategoryDir('originals') . DIRECTORY_SEPARATOR . $newOrigName);
                    }
                    if ($pageSrc) {
                        copy($pageSrc, getCategoryDir('pages') . DIRECTORY_SEPARATOR . $newPageName);
                    }
                    if ($thumbSrc) {
                        copy($thumbSrc, getCategoryDir('thumbs') . DIRECTORY_SEPARATOR . $newThumbName);
                    }

                    $insPage = $pdo->prepare('
                        INSERT INTO document_pages (
                            document_id, page_order, file_token, image_path, original_path, thumb_path,
                            filter_type, rotation, crop_corners, width, height, file_size, created_at, updated_at
                        ) VALUES (
                            :doc_id, :ord, :token, :img, :orig, :thumb,
                            :flt, :rot, :crop, :w, :h, :sz, :c, :u
                        )
                    ');
                    $insPage->execute([
                        ':doc_id' => $newDocId,
                        ':ord' => $ord++,
                        ':token' => $newToken,
                        ':img' => $newPageName,
                        ':orig' => $newOrigName,
                        ':thumb' => $newThumbName,
                        ':flt' => $op['filter_type'] ?: 'Original',
                        ':rot' => (int)$op['rotation'],
                        ':crop' => $op['crop_corners'],
                        ':w' => (int)$op['width'],
                        ':h' => (int)$op['height'],
                        ':sz' => (int)$op['file_size'],
                        ':c' => $now,
                        ':u' => $now,
                    ]);
                    $newPageId = (int)$pdo->lastInsertId();

                    $ocrStmt = $pdo->prepare('SELECT language, extracted_text FROM document_ocr WHERE page_id = :pid');
                    $ocrStmt->execute([':pid' => (int)$op['id']]);
                    foreach ($ocrStmt->fetchAll() as $ocrRow) {
                        $insOcr = $pdo->prepare('
                            INSERT INTO document_ocr (document_id, page_id, language, extracted_text, created_at, updated_at)
                            VALUES (:did, :pid, :lang, :txt, :c, :u)
                        ');
                        $insOcr->execute([
                            ':did' => $newDocId,
                            ':pid' => $newPageId,
                            ':lang' => $ocrRow['language'],
                            ':txt' => $ocrRow['extracted_text'],
                            ':c' => $now,
                            ':u' => $now,
                        ]);
                    }
                }

                $pdo->commit();
                sendJson(['success' => true, 'document_id' => $newDocId, 'title' => $newTitle], 201);
            } catch (Throwable $e) {
                $pdo->rollBack();
                sendError('Failed to extract pages into a new document: ' . $e->getMessage(), 500);
            }
        }

        sendError('Invalid JSON action.', 400);
    }

    // Multipart upload for creating a new page (with optional original image)
    $docId = (int)($_POST['document_id'] ?? 0);
    if ($docId <= 0) {
        sendError('Valid document_id is required.', 400);
    }

    $dStmt = $pdo->prepare('SELECT id FROM documents WHERE id = :id');
    $dStmt->execute([':id' => $docId]);
    if (!$dStmt->fetch()) {
        sendError('Target document not found.', 404);
    }

    if (!isset($_FILES['image'])) {
        sendError('Processed page image file is required.', 400);
    }

    $token = generateToken();
    $filterType = trim((string)($_POST['filter_type'] ?? 'Original'));
    $allowedFilters = ['Original', 'Photo', 'Document', 'Clear', 'Color', 'Black & White'];
    if (!in_array($filterType, $allowedFilters, true)) {
        $filterType = 'Original';
    }
    $rotation = (int)($_POST['rotation'] ?? 0);
    $cropCorners = isset($_POST['crop_corners']) && $_POST['crop_corners'] !== '' ? (string)$_POST['crop_corners'] : null;

    try {
        $procInfo = saveBase64OrUploadedImage($_FILES['image'], 'pages', $token);
        if (isset($_FILES['original_image']) && ($_FILES['original_image']['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_OK) {
            $origInfo = saveBase64OrUploadedImage($_FILES['original_image'], 'originals', $token . '_orig');
            $origName = $origInfo['filename'];
        } else {
            $origName = $token . '_orig.jpg';
            copy($procInfo['path'], getCategoryDir('originals') . DIRECTORY_SEPARATOR . $origName);
        }

        $thumbName = $token . '_thumb.jpg';
        $thumbPath = getCategoryDir('thumbs') . DIRECTORY_SEPARATOR . $thumbName;
        createThumbnailFromImage($procInfo['path'], $thumbPath, 360);

        $ordStmt = $pdo->prepare('SELECT COALESCE(MAX(page_order), 0) + 1 AS next_ord FROM document_pages WHERE document_id = :doc_id');
        $ordStmt->execute([':doc_id' => $docId]);
        $nextOrd = (int)$ordStmt->fetchColumn();

        $now = nowIso();
        $ins = $pdo->prepare('
            INSERT INTO document_pages (
                document_id, page_order, file_token, image_path, original_path, thumb_path,
                filter_type, rotation, crop_corners, width, height, file_size, created_at, updated_at
            ) VALUES (
                :doc_id, :ord, :token, :img, :orig, :thumb,
                :flt, :rot, :crop, :w, :h, :sz, :c, :u
            )
        ');
        $ins->execute([
            ':doc_id' => $docId,
            ':ord' => $nextOrd,
            ':token' => $token,
            ':img' => $procInfo['filename'],
            ':orig' => $origName,
            ':thumb' => $thumbName,
            ':flt' => $filterType,
            ':rot' => $rotation,
            ':crop' => $cropCorners,
            ':w' => $procInfo['width'],
            ':h' => $procInfo['height'],
            ':sz' => $procInfo['size'],
            ':c' => $now,
            ':u' => $now,
        ]);

        $pageId = (int)$pdo->lastInsertId();
        touchDocument($pdo, $docId);

        sendJson([
            'success' => true,
            'page' => [
                'id' => $pageId,
                'document_id' => $docId,
                'page_order' => $nextOrd,
                'file_token' => $token,
                'filter_type' => $filterType,
                'rotation' => $rotation,
                'width' => $procInfo['width'],
                'height' => $procInfo['height'],
                'file_size' => $procInfo['size'],
                'created_at' => $now,
                'updated_at' => $now,
            ],
        ], 201);
    } catch (Throwable $e) {
        sendError('Error saving page: ' . $e->getMessage(), 400);
    }
}

if ($method === 'PUT' || $method === 'PATCH') {
    // Update an existing page (multipart or JSON)
    $isMultipart = isset($_FILES['image']) || !empty($_POST['page_id']);
    if ($isMultipart) {
        $pageId = (int)($_POST['page_id'] ?? 0);
        if ($pageId <= 0) {
            sendError('Valid page_id is required.', 400);
        }

        $stmt = $pdo->prepare('SELECT * FROM document_pages WHERE id = :id');
        $stmt->execute([':id' => $pageId]);
        $page = $stmt->fetch();
        if (!$page) {
            sendError('Page not found.', 404);
        }

        $token = (string)$page['file_token'];
        $docId = (int)$page['document_id'];
        $filterType = trim((string)($_POST['filter_type'] ?? $page['filter_type']));
        $allowedFilters = ['Original', 'Photo', 'Document', 'Clear', 'Color', 'Black & White'];
        if (!in_array($filterType, $allowedFilters, true)) {
            $filterType = 'Original';
        }
        $rotation = isset($_POST['rotation']) ? (int)$_POST['rotation'] : (int)$page['rotation'];
        $cropCorners = array_key_exists('crop_corners', $_POST) ? (string)$_POST['crop_corners'] : $page['crop_corners'];

        $imgName = (string)$page['image_path'];
        $thumbName = (string)$page['thumb_path'];
        $width = (int)$page['width'];
        $height = (int)$page['height'];
        $size = (int)$page['file_size'];

        try {
            if (isset($_FILES['image']) && ($_FILES['image']['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_OK) {
                $procInfo = saveBase64OrUploadedImage($_FILES['image'], 'pages', $token . '_p' . time());
                // Replace old processed file
                $oldProc = resolveSafeUploadPath('pages', basename($imgName));
                if ($oldProc && is_file($oldProc)) {
                    @unlink($oldProc);
                }
                $imgName = $procInfo['filename'];
                $width = $procInfo['width'];
                $height = $procInfo['height'];
                $size = $procInfo['size'];

                $newThumb = $token . '_t' . time() . '.jpg';
                createThumbnailFromImage($procInfo['path'], getCategoryDir('thumbs') . DIRECTORY_SEPARATOR . $newThumb, 360);
                $oldThumb = resolveSafeUploadPath('thumbs', basename($thumbName));
                if ($oldThumb && is_file($oldThumb)) {
                    @unlink($oldThumb);
                }
                $thumbName = $newThumb;
            }

            $now = nowIso();
            $upd = $pdo->prepare('
                UPDATE document_pages
                SET image_path = :img, thumb_path = :thumb, filter_type = :flt, rotation = :rot,
                    crop_corners = :crop, width = :w, height = :h, file_size = :sz, updated_at = :u
                WHERE id = :id
            ');
            $upd->execute([
                ':img' => $imgName,
                ':thumb' => $thumbName,
                ':flt' => $filterType,
                ':rot' => $rotation,
                ':crop' => $cropCorners,
                ':w' => $width,
                ':h' => $height,
                ':sz' => $size,
                ':u' => $now,
                ':id' => $pageId,
            ]);
            touchDocument($pdo, $docId);

            sendJson([
                'success' => true,
                'page' => [
                    'id' => $pageId,
                    'file_token' => $token,
                    'filter_type' => $filterType,
                    'rotation' => $rotation,
                    'updated_at' => $now,
                ],
            ]);
        } catch (Throwable $e) {
            sendError('Failed to update page: ' . $e->getMessage(), 400);
        }
    }

    $data = getRequestJson();
    $pageId = (int)($data['id'] ?? 0);
    if ($pageId <= 0) {
        sendError('Valid page ID is required.', 400);
    }
    $stmt = $pdo->prepare('SELECT * FROM document_pages WHERE id = :id');
    $stmt->execute([':id' => $pageId]);
    $page = $stmt->fetch();
    if (!$page) {
        sendError('Page not found.', 404);
    }

    $filterType = isset($data['filter_type']) ? (string)$data['filter_type'] : (string)$page['filter_type'];
    $rotation = isset($data['rotation']) ? (int)$data['rotation'] : (int)$page['rotation'];
    $cropCorners = array_key_exists('crop_corners', $data)
        ? (is_string($data['crop_corners']) ? $data['crop_corners'] : json_encode($data['crop_corners']))
        : $page['crop_corners'];

    $now = nowIso();
    $upd = $pdo->prepare('
        UPDATE document_pages
        SET filter_type = :flt, rotation = :rot, crop_corners = :crop, updated_at = :u
        WHERE id = :id
    ');
    $upd->execute([
        ':flt' => $filterType,
        ':rot' => $rotation,
        ':crop' => $cropCorners,
        ':u' => $now,
        ':id' => $pageId,
    ]);
    touchDocument($pdo, (int)$page['document_id']);

    sendJson(['success' => true, 'id' => $pageId, 'updated_at' => $now]);
}

if ($method === 'DELETE') {
    $data = getRequestJson();
    $pageId = (int)($data['id'] ?? ($_GET['id'] ?? 0));
    if ($pageId <= 0) {
        sendError('Valid page ID is required.', 400);
    }

    $stmt = $pdo->prepare('SELECT * FROM document_pages WHERE id = :id');
    $stmt->execute([':id' => $pageId]);
    $page = $stmt->fetch();
    if (!$page) {
        sendError('Page not found.', 404);
    }

    $docId = (int)$page['document_id'];
    $del = $pdo->prepare('DELETE FROM document_pages WHERE id = :id');
    $del->execute([':id' => $pageId]);

    foreach ([['pages', 'image_path'], ['originals', 'original_path'], ['thumbs', 'thumb_path']] as [$cat, $col]) {
        $sp = resolveSafeUploadPath($cat, basename((string)$page[$col]));
        if ($sp && is_file($sp)) {
            @unlink($sp);
        }
    }

    resequencePages($pdo, $docId);
    touchDocument($pdo, $docId);

    sendJson(['success' => true, 'deleted_id' => $pageId]);
}

sendError('Method not allowed.', 405);

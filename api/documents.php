<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/config/helpers.php';

enforceSameOrigin();
$pdo = getDatabaseConnection();
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method === 'GET') {
    $id = isset($_GET['id']) && $_GET['id'] !== '' ? (int)$_GET['id'] : 0;

    if ($id > 0) {
        $stmt = $pdo->prepare('SELECT d.*, f.name AS folder_name FROM documents d LEFT JOIN folders f ON d.folder_id = f.id WHERE d.id = :id');
        $stmt->execute([':id' => $id]);
        $doc = $stmt->fetch();
        if (!$doc) {
            sendError('Document not found.', 404);
        }

        $pStmt = $pdo->prepare('
            SELECT p.*,
                   (SELECT COUNT(*) FROM document_ocr o WHERE o.page_id = p.id AND TRIM(o.extracted_text) != "") AS has_ocr
            FROM document_pages p
            WHERE p.document_id = :doc_id
            ORDER BY p.page_order ASC, p.id ASC
        ');
        $pStmt->execute([':doc_id' => $id]);
        $pages = $pStmt->fetchAll();
        foreach ($pages as &$p) {
            $p['id'] = (int)$p['id'];
            $p['document_id'] = (int)$p['document_id'];
            $p['page_order'] = (int)$p['page_order'];
            $p['rotation'] = (int)$p['rotation'];
            $p['width'] = (int)$p['width'];
            $p['height'] = (int)$p['height'];
            $p['file_size'] = (int)$p['file_size'];
            $p['has_ocr'] = ((int)$p['has_ocr']) > 0;
            $p['crop_corners'] = $p['crop_corners'] ? json_decode((string)$p['crop_corners'], true) : null;
        }
        unset($p);

        $doc['id'] = (int)$doc['id'];
        $doc['folder_id'] = $doc['folder_id'] !== null ? (int)$doc['folder_id'] : null;
        $doc['page_count'] = count($pages);
        $doc['pages'] = $pages;

        sendJson(['success' => true, 'document' => $doc]);
    }

    $q = trim((string)($_GET['q'] ?? ''));
    $sort = trim((string)($_GET['sort'] ?? 'recent'));
    $folderParam = $_GET['folder_id'] ?? null;

    $orderBy = match ($sort) {
        'created' => 'd.created_at DESC, d.id DESC',
        'name' => 'd.title COLLATE NOCASE ASC, d.id ASC',
        'pages' => 'page_count DESC, d.updated_at DESC',
        default => 'd.updated_at DESC, d.id DESC',
    };

    $where = [];
    $params = [];

    if ($q !== '') {
        $where[] = '(d.title LIKE :q OR EXISTS (SELECT 1 FROM document_ocr o WHERE o.document_id = d.id AND o.extracted_text LIKE :q))';
        $params[':q'] = '%' . $q . '%';
    } elseif ($folderParam !== null && $folderParam !== '' && $folderParam !== 'all') {
        if ($folderParam === 'root' || $folderParam === 'null') {
            $where[] = 'd.folder_id IS NULL';
        } else {
            $where[] = 'd.folder_id = :folder_id';
            $params[':folder_id'] = (int)$folderParam;
        }
    }

    $whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';

    $sql = "
        SELECT
            d.id,
            d.folder_id,
            d.title,
            d.created_at,
            d.updated_at,
            f.name AS folder_name,
            (SELECT COUNT(*) FROM document_pages p WHERE p.document_id = d.id) AS page_count,
            (SELECT COUNT(*) FROM document_ocr o WHERE o.document_id = d.id AND TRIM(o.extracted_text) != '') AS ocr_count,
            (SELECT p.file_token FROM document_pages p WHERE p.document_id = d.id ORDER BY p.page_order ASC, p.id ASC LIMIT 1) AS first_token
        FROM documents d
        LEFT JOIN folders f ON d.folder_id = f.id
        $whereSql
        ORDER BY $orderBy
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    foreach ($rows as &$r) {
        $r['id'] = (int)$r['id'];
        $r['folder_id'] = $r['folder_id'] !== null ? (int)$r['folder_id'] : null;
        $r['page_count'] = (int)$r['page_count'];
        $r['ocr_count'] = (int)$r['ocr_count'];
        $r['has_ocr'] = ((int)$r['ocr_count']) > 0;
    }
    unset($r);

    sendJson(['success' => true, 'documents' => $rows]);
}

if ($method === 'POST') {
    $data = getRequestJson();
    $title = trim((string)($data['title'] ?? ''));
    if ($title === '') {
        $title = 'Scanned Document ' . gmdate('Y-m-d H:i');
    }
    if (mb_strlen($title) > 180) {
        sendError('Document title is too long.', 400);
    }

    $folderId = null;
    if (isset($data['folder_id']) && $data['folder_id'] !== '' && $data['folder_id'] !== null && $data['folder_id'] !== 'root') {
        $folderId = (int)$data['folder_id'];
        $chk = $pdo->prepare('SELECT id FROM folders WHERE id = :id');
        $chk->execute([':id' => $folderId]);
        if (!$chk->fetch()) {
            sendError('Selected folder does not exist.', 404);
        }
    }

    $now = nowIso();
    $stmt = $pdo->prepare('INSERT INTO documents (folder_id, title, created_at, updated_at) VALUES (:folder_id, :title, :created_at, :updated_at)');
    $stmt->execute([
        ':folder_id' => $folderId,
        ':title' => $title,
        ':created_at' => $now,
        ':updated_at' => $now,
    ]);

    $id = (int)$pdo->lastInsertId();
    sendJson([
        'success' => true,
        'document' => [
            'id' => $id,
            'folder_id' => $folderId,
            'title' => $title,
            'page_count' => 0,
            'has_ocr' => false,
            'created_at' => $now,
            'updated_at' => $now,
        ],
    ], 201);
}

if ($method === 'PUT' || $method === 'PATCH') {
    $data = getRequestJson();

    // Batch actions support
    if (!empty($data['batch']) && is_array($data['ids'] ?? null)) {
        $ids = array_values(array_unique(array_filter(array_map('intval', $data['ids']), fn($v) => $v > 0)));
        if (empty($ids)) {
            sendError('No valid document IDs provided.', 400);
        }
        $action = (string)($data['action'] ?? '');
        $placeholders = implode(',', array_fill(0, count($ids), '?'));

        if ($action === 'move') {
            $targetFolder = null;
            if (array_key_exists('folder_id', $data) && $data['folder_id'] !== null && $data['folder_id'] !== '' && $data['folder_id'] !== 'root') {
                $targetFolder = (int)$data['folder_id'];
                $chk = $pdo->prepare('SELECT id FROM folders WHERE id = :id');
                $chk->execute([':id' => $targetFolder]);
                if (!$chk->fetch()) {
                    sendError('Target folder not found.', 404);
                }
            }
            $params = array_merge([$targetFolder, nowIso()], $ids);
            $stmt = $pdo->prepare("UPDATE documents SET folder_id = ?, updated_at = ? WHERE id IN ($placeholders)");
            $stmt->execute($params);
            sendJson(['success' => true, 'updated_count' => count($ids)]);
        }

        if ($action === 'delete') {
            $pStmt = $pdo->prepare("SELECT image_path, original_path, thumb_path FROM document_pages WHERE document_id IN ($placeholders)");
            $pStmt->execute($ids);
            $pageFiles = $pStmt->fetchAll();

            $pdo->beginTransaction();
            try {
                $delStmt = $pdo->prepare("DELETE FROM documents WHERE id IN ($placeholders)");
                $delStmt->execute($ids);
                $pdo->commit();
            } catch (Throwable $e) {
                $pdo->rollBack();
                sendError('Failed to delete selected documents.', 500);
            }

            foreach ($pageFiles as $pf) {
                foreach ([['pages', 'image_path'], ['originals', 'original_path'], ['thumbs', 'thumb_path']] as [$cat, $col]) {
                    $sp = resolveSafeUploadPath($cat, basename((string)$pf[$col]));
                    if ($sp && is_file($sp)) {
                        @unlink($sp);
                    }
                }
            }
            sendJson(['success' => true, 'deleted_count' => count($ids)]);
        }

        sendError('Unsupported batch action.', 400);
    }

    $id = (int)($data['id'] ?? 0);
    if ($id <= 0) {
        sendError('Valid document ID is required.', 400);
    }

    $stmt = $pdo->prepare('SELECT id, folder_id, title FROM documents WHERE id = :id');
    $stmt->execute([':id' => $id]);
    $doc = $stmt->fetch();
    if (!$doc) {
        sendError('Document not found.', 404);
    }

    $title = array_key_exists('title', $data) ? trim((string)$data['title']) : (string)$doc['title'];
    if ($title === '' || mb_strlen($title) > 180) {
        sendError('Document title must be between 1 and 180 characters.', 400);
    }

    $folderId = $doc['folder_id'] !== null ? (int)$doc['folder_id'] : null;
    if (array_key_exists('folder_id', $data)) {
        if ($data['folder_id'] === null || $data['folder_id'] === '' || $data['folder_id'] === 'root') {
            $folderId = null;
        } else {
            $fid = (int)$data['folder_id'];
            $chk = $pdo->prepare('SELECT id FROM folders WHERE id = :id');
            $chk->execute([':id' => $fid]);
            if (!$chk->fetch()) {
                sendError('Target folder not found.', 404);
            }
            $folderId = $fid;
        }
    }

    $now = nowIso();
    $upd = $pdo->prepare('UPDATE documents SET title = :title, folder_id = :folder_id, updated_at = :updated_at WHERE id = :id');
    $upd->execute([
        ':title' => $title,
        ':folder_id' => $folderId,
        ':updated_at' => $now,
        ':id' => $id,
    ]);

    sendJson([
        'success' => true,
        'document' => [
            'id' => $id,
            'title' => $title,
            'folder_id' => $folderId,
            'updated_at' => $now,
        ],
    ]);
}

if ($method === 'DELETE') {
    $data = getRequestJson();
    $id = (int)($data['id'] ?? ($_GET['id'] ?? 0));
    if ($id <= 0) {
        sendError('Valid document ID is required.', 400);
    }

    $pStmt = $pdo->prepare('SELECT image_path, original_path, thumb_path FROM document_pages WHERE document_id = :id');
    $pStmt->execute([':id' => $id]);
    $pageFiles = $pStmt->fetchAll();

    $del = $pdo->prepare('DELETE FROM documents WHERE id = :id');
    $del->execute([':id' => $id]);
    if ($del->rowCount() === 0) {
        sendError('Document not found.', 404);
    }

    foreach ($pageFiles as $pf) {
        foreach ([['pages', 'image_path'], ['originals', 'original_path'], ['thumbs', 'thumb_path']] as [$cat, $col]) {
            $sp = resolveSafeUploadPath($cat, basename((string)$pf[$col]));
            if ($sp && is_file($sp)) {
                @unlink($sp);
            }
        }
    }

    sendJson(['success' => true, 'deleted_id' => $id]);
}

sendError('Method not allowed.', 405);

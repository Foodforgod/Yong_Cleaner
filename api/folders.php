<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/config/helpers.php';

enforceSameOrigin();
$pdo = getDatabaseConnection();
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

function isDescendantFolder(PDO $pdo, int $candidateParentId, int $folderId): bool
{
    if ($candidateParentId === $folderId) {
        return true;
    }
    $currentId = $candidateParentId;
    $visited = [];
    while ($currentId !== null) {
        if (isset($visited[$currentId])) {
            return true;
        }
        $visited[$currentId] = true;
        if ($currentId === $folderId) {
            return true;
        }
        $stmt = $pdo->prepare('SELECT parent_id FROM folders WHERE id = :id');
        $stmt->execute([':id' => $currentId]);
        $row = $stmt->fetch();
        if (!$row) {
            break;
        }
        $currentId = $row['parent_id'] !== null ? (int)$row['parent_id'] : null;
    }
    return false;
}

if ($method === 'GET') {
    $parentIdParam = $_GET['parent_id'] ?? null;
    $allStmt = $pdo->query('SELECT id, parent_id, name, created_at, updated_at FROM folders ORDER BY name COLLATE NOCASE ASC');
    $allFolders = $allStmt->fetchAll();

    $countStmt = $pdo->query('SELECT folder_id, COUNT(*) AS cnt FROM documents GROUP BY folder_id');
    $docCounts = [];
    foreach ($countStmt->fetchAll() as $r) {
        $k = $r['folder_id'] === null ? 'root' : (string)(int)$r['folder_id'];
        $docCounts[$k] = (int)$r['cnt'];
    }

    $subCountStmt = $pdo->query('SELECT parent_id, COUNT(*) AS cnt FROM folders WHERE parent_id IS NOT NULL GROUP BY parent_id');
    $subCounts = [];
    foreach ($subCountStmt->fetchAll() as $r) {
        $subCounts[(string)(int)$r['parent_id']] = (int)$r['cnt'];
    }

    $byId = [];
    foreach ($allFolders as $f) {
        $fid = (int)$f['id'];
        $f['id'] = $fid;
        $f['parent_id'] = $f['parent_id'] !== null ? (int)$f['parent_id'] : null;
        $f['document_count'] = $docCounts[(string)$fid] ?? 0;
        $f['subfolder_count'] = $subCounts[(string)$fid] ?? 0;
        $byId[$fid] = $f;
    }

    $currentFolder = null;
    $breadcrumbs = [];
    $filtered = [];

    if ($parentIdParam === null || $parentIdParam === '' || $parentIdParam === 'root' || $parentIdParam === 'null') {
        foreach ($byId as $f) {
            if ($f['parent_id'] === null) {
                $filtered[] = $f;
            }
        }
    } else {
        $pid = (int)$parentIdParam;
        if (!isset($byId[$pid])) {
            sendError('Folder not found.', 404);
        }
        $currentFolder = $byId[$pid];
        $chain = [];
        $cur = $byId[$pid];
        $guard = 0;
        while ($cur !== null && $guard < 64) {
            $chain[] = ['id' => $cur['id'], 'name' => $cur['name']];
            $cur = ($cur['parent_id'] !== null && isset($byId[$cur['parent_id']])) ? $byId[$cur['parent_id']] : null;
            $guard++;
        }
        $breadcrumbs = array_reverse($chain);
        foreach ($byId as $f) {
            if ($f['parent_id'] === $pid) {
                $filtered[] = $f;
            }
        }
    }

    sendJson([
        'success' => true,
        'folders' => $filtered,
        'all_folders' => array_values($byId),
        'current_folder' => $currentFolder,
        'breadcrumbs' => $breadcrumbs,
        'root_document_count' => $docCounts['root'] ?? 0,
    ]);
}

if ($method === 'POST') {
    $data = getRequestJson();
    $name = trim((string)($data['name'] ?? ''));
    if ($name === '' || mb_strlen($name) > 120) {
        sendError('Folder name must be between 1 and 120 characters.', 400);
    }

    $parentId = null;
    if (isset($data['parent_id']) && $data['parent_id'] !== '' && $data['parent_id'] !== null) {
        $parentId = (int)$data['parent_id'];
        $chk = $pdo->prepare('SELECT id FROM folders WHERE id = :id');
        $chk->execute([':id' => $parentId]);
        if (!$chk->fetch()) {
            sendError('Parent folder does not exist.', 404);
        }
    }

    $now = nowIso();
    $stmt = $pdo->prepare('INSERT INTO folders (parent_id, name, created_at, updated_at) VALUES (:parent_id, :name, :created_at, :updated_at)');
    $stmt->execute([
        ':parent_id' => $parentId,
        ':name' => $name,
        ':created_at' => $now,
        ':updated_at' => $now,
    ]);

    $id = (int)$pdo->lastInsertId();
    sendJson([
        'success' => true,
        'folder' => [
            'id' => $id,
            'parent_id' => $parentId,
            'name' => $name,
            'created_at' => $now,
            'updated_at' => $now,
        ],
    ], 201);
}

if ($method === 'PUT' || $method === 'PATCH') {
    $data = getRequestJson();
    $id = (int)($data['id'] ?? 0);
    if ($id <= 0) {
        sendError('Valid folder ID is required.', 400);
    }

    $stmt = $pdo->prepare('SELECT id, parent_id, name FROM folders WHERE id = :id');
    $stmt->execute([':id' => $id]);
    $existing = $stmt->fetch();
    if (!$existing) {
        sendError('Folder not found.', 404);
    }

    $newName = array_key_exists('name', $data) ? trim((string)$data['name']) : (string)$existing['name'];
    if ($newName === '' || mb_strlen($newName) > 120) {
        sendError('Folder name must be between 1 and 120 characters.', 400);
    }

    $newParentId = $existing['parent_id'] !== null ? (int)$existing['parent_id'] : null;
    if (array_key_exists('parent_id', $data)) {
        if ($data['parent_id'] === null || $data['parent_id'] === '' || $data['parent_id'] === 'root') {
            $newParentId = null;
        } else {
            $candidateParent = (int)$data['parent_id'];
            $chk = $pdo->prepare('SELECT id FROM folders WHERE id = :id');
            $chk->execute([':id' => $candidateParent]);
            if (!$chk->fetch()) {
                sendError('Target parent folder does not exist.', 404);
            }
            if (isDescendantFolder($pdo, $candidateParent, $id)) {
                sendError('Cannot move a folder into itself or one of its subfolders.', 400);
            }
            $newParentId = $candidateParent;
        }
    }

    $now = nowIso();
    $upd = $pdo->prepare('UPDATE folders SET name = :name, parent_id = :parent_id, updated_at = :updated_at WHERE id = :id');
    $upd->execute([
        ':name' => $newName,
        ':parent_id' => $newParentId,
        ':updated_at' => $now,
        ':id' => $id,
    ]);

    sendJson([
        'success' => true,
        'folder' => [
            'id' => $id,
            'parent_id' => $newParentId,
            'name' => $newName,
            'updated_at' => $now,
        ],
    ]);
}

if ($method === 'DELETE') {
    $data = getRequestJson();
    $id = (int)($data['id'] ?? ($_GET['id'] ?? 0));
    if ($id <= 0) {
        sendError('Valid folder ID is required.', 400);
    }

    $stmt = $pdo->prepare('SELECT id FROM folders WHERE id = :id');
    $stmt->execute([':id' => $id]);
    if (!$stmt->fetch()) {
        sendError('Folder not found.', 404);
    }

    $del = $pdo->prepare('DELETE FROM folders WHERE id = :id');
    $del->execute([':id' => $id]);

    sendJson(['success' => true, 'deleted_id' => $id]);
}

sendError('Method not allowed.', 405);

<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/config/helpers.php';

enforceSameOrigin();
$pdo = getDatabaseConnection();
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method === 'GET') {
    $pageId = isset($_GET['page_id']) ? (int)$_GET['page_id'] : 0;
    $docId = isset($_GET['document_id']) ? (int)$_GET['document_id'] : 0;
    $lang = trim((string)($_GET['language'] ?? 'eng')) ?: 'eng';

    if ($pageId > 0) {
        $stmt = $pdo->prepare('SELECT * FROM document_ocr WHERE page_id = :pid AND language = :lang ORDER BY id DESC LIMIT 1');
        $stmt->execute([':pid' => $pageId, ':lang' => $lang]);
        $row = $stmt->fetch();
        sendJson([
            'success' => true,
            'ocr' => $row ?: [
                'page_id' => $pageId,
                'language' => $lang,
                'extracted_text' => '',
                'updated_at' => null,
            ],
        ]);
    }

    if ($docId > 0) {
        $stmt = $pdo->prepare('
            SELECT o.*, p.page_order
            FROM document_ocr o
            JOIN document_pages p ON o.page_id = p.id
            WHERE o.document_id = :did AND o.language = :lang
            ORDER BY p.page_order ASC, p.id ASC
        ');
        $stmt->execute([':did' => $docId, ':lang' => $lang]);
        $rows = $stmt->fetchAll();
        sendJson([
            'success' => true,
            'document_id' => $docId,
            'language' => $lang,
            'records' => $rows,
        ]);
    }

    sendError('Provide page_id or document_id.', 400);
}

if ($method === 'POST' || $method === 'PUT') {
    $data = getRequestJson();
    $pageId = (int)($data['page_id'] ?? 0);
    $docId = (int)($data['document_id'] ?? 0);
    $lang = trim((string)($data['language'] ?? 'eng')) ?: 'eng';
    $text = (string)($data['extracted_text'] ?? '');

    if ($pageId <= 0) {
        sendError('Valid page_id is required.', 400);
    }

    $pStmt = $pdo->prepare('SELECT id, document_id FROM document_pages WHERE id = :id');
    $pStmt->execute([':id' => $pageId]);
    $page = $pStmt->fetch();
    if (!$page) {
        sendError('Page not found.', 404);
    }
    $resolvedDocId = $docId > 0 ? $docId : (int)$page['document_id'];
    $now = nowIso();

    $chk = $pdo->prepare('SELECT id FROM document_ocr WHERE page_id = :pid AND language = :lang');
    $chk->execute([':pid' => $pageId, ':lang' => $lang]);
    $existing = $chk->fetch();

    if ($existing) {
        $upd = $pdo->prepare('
            UPDATE document_ocr
            SET document_id = :did, extracted_text = :txt, updated_at = :u
            WHERE id = :id
        ');
        $upd->execute([
            ':did' => $resolvedDocId,
            ':txt' => $text,
            ':u' => $now,
            ':id' => (int)$existing['id'],
        ]);
        $ocrId = (int)$existing['id'];
    } else {
        $ins = $pdo->prepare('
            INSERT INTO document_ocr (document_id, page_id, language, extracted_text, created_at, updated_at)
            VALUES (:did, :pid, :lang, :txt, :c, :u)
        ');
        $ins->execute([
            ':did' => $resolvedDocId,
            ':pid' => $pageId,
            ':lang' => $lang,
            ':txt' => $text,
            ':c' => $now,
            ':u' => $now,
        ]);
        $ocrId = (int)$pdo->lastInsertId();
    }

    touchDocument($pdo, $resolvedDocId);

    sendJson([
        'success' => true,
        'ocr' => [
            'id' => $ocrId,
            'document_id' => $resolvedDocId,
            'page_id' => $pageId,
            'language' => $lang,
            'extracted_text' => $text,
            'updated_at' => $now,
        ],
    ]);
}

sendError('Method not allowed.', 405);

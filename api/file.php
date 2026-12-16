<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/config/helpers.php';

$pdo = getDatabaseConnection();

$token = trim((string)($_GET['token'] ?? ''));
$type = trim((string)($_GET['type'] ?? 'page')); // original | page | thumb

if ($token === '' || !preg_match('/^[a-zA-Z0-9_\-]{8,64}$/', $token)) {
    sendError('Invalid or missing file token.', 400);
}

$stmt = $pdo->prepare('SELECT image_path, original_path, thumb_path FROM document_pages WHERE file_token = :token LIMIT 1');
$stmt->execute([':token' => $token]);
$row = $stmt->fetch();

if (!$row) {
    sendError('File record not found.', 404);
}

$categoryMap = [
    'original' => ['cat' => 'originals', 'col' => 'original_path'],
    'page' => ['cat' => 'pages', 'col' => 'image_path'],
    'thumb' => ['cat' => 'thumbs', 'col' => 'thumb_path'],
];

if (!isset($categoryMap[$type])) {
    sendError('Invalid file type requested.', 400);
}

$cat = $categoryMap[$type]['cat'];
$col = $categoryMap[$type]['col'];
$storedName = basename((string)($row[$col] ?? ''));
$safePath = resolveSafeUploadPath($cat, $storedName);

if ($safePath === null || !is_file($safePath)) {
    sendError('Stored file not found on disk.', 404);
}

$finfo = new finfo(FILEINFO_MIME_TYPE);
$mime = $finfo->file($safePath) ?: 'application/octet-stream';
$allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
if (!in_array($mime, $allowed, true)) {
    $mime = 'image/jpeg';
}

header('Content-Type: ' . $mime);
header('Content-Length: ' . (string)filesize($safePath));
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, max-age=3600');
readfile($safePath);
exit;

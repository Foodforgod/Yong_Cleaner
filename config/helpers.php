<?php
declare(strict_types=1);

function nowIso(): string
{
    return gmdate('Y-m-d H:i:s');
}

function sendJson(array $data, int $statusCode = 200): void
{
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function sendError(string $message, int $statusCode = 400, array $extra = []): void
{
    sendJson(array_merge(['success' => false, 'error' => $message], $extra), $statusCode);
}

function enforceSameOrigin(): void
{
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    if (in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        $host = $_SERVER['HTTP_HOST'] ?? '';
        if ($origin !== '' && $host !== '') {
            $parsedOriginHost = parse_url($origin, PHP_URL_HOST);
            $parsedOriginPort = parse_url($origin, PHP_URL_PORT);
            $expectedOrigin = $parsedOriginHost . ($parsedOriginPort ? ':' . $parsedOriginPort : '');
            if ($expectedOrigin !== '' && strcasecmp($expectedOrigin, $host) !== 0) {
                sendError('Cross-origin write request rejected.', 403);
            }
        }
    }
}

function getStorageRoot(): string
{
    return dirname(__DIR__) . DIRECTORY_SEPARATOR . 'uploads';
}

function getCategoryDir(string $category): string
{
    $map = [
        'originals' => 'originals',
        'pages' => 'pages',
        'thumbs' => 'thumbs',
    ];
    if (!isset($map[$category])) {
        throw new InvalidArgumentException('Invalid storage category.');
    }
    $dir = getStorageRoot() . DIRECTORY_SEPARATOR . $map[$category];
    if (!is_dir($dir)) {
        mkdir($dir, 0755, true);
    }
    return $dir;
}

function resolveSafeUploadPath(string $category, string $filename): ?string
{
    $cleanName = basename($filename);
    if ($cleanName === '' || $cleanName !== $filename || preg_match('/[^a-zA-Z0-9_\-\.]/', $cleanName)) {
        return null;
    }
    $baseDir = realpath(getCategoryDir($category));
    if ($baseDir === false) {
        return null;
    }
    $fullPath = realpath($baseDir . DIRECTORY_SEPARATOR . $cleanName);
    if ($fullPath === false) {
        return null;
    }
    $prefix = rtrim($baseDir, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;
    if (strpos($fullPath, $prefix) !== 0) {
        return null;
    }
    return $fullPath;
}

function generateToken(): string
{
    return bin2hex(random_bytes(16));
}

function createThumbnailFromImage(string $sourcePath, string $destPath, int $maxDim = 360): bool
{
    if (!function_exists('imagecreatefromstring')) {
        return copy($sourcePath, $destPath);
    }
    $raw = @file_get_contents($sourcePath);
    if ($raw === false) {
        return false;
    }
    $srcImg = @imagecreatefromstring($raw);
    if (!$srcImg) {
        return copy($sourcePath, $destPath);
    }
    $w = imagesx($srcImg);
    $h = imagesy($srcImg);
    if ($w <= 0 || $h <= 0) {
        imagedestroy($srcImg);
        return false;
    }
    $scale = min($maxDim / $w, $maxDim / $h, 1.0);
    $nw = max(1, (int)round($w * $scale));
    $nh = max(1, (int)round($h * $scale));

    $thumb = imagecreatetruecolor($nw, $nh);
    imagecopyresampled($thumb, $srcImg, 0, 0, 0, 0, $nw, $nh, $w, $h);
    $ok = imagejpeg($thumb, $destPath, 82);
    imagedestroy($srcImg);
    imagedestroy($thumb);
    return (bool)$ok;
}

function saveBase64OrUploadedImage(array $fileInfo, string $category, string $token): array
{
    if (($fileInfo['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        throw new RuntimeException('File upload failed with error code: ' . ($fileInfo['error'] ?? -1));
    }
    $maxBytes = 25 * 1024 * 1024;
    if (($fileInfo['size'] ?? 0) <= 0 || ($fileInfo['size'] ?? 0) > $maxBytes) {
        throw new RuntimeException('Uploaded image size is invalid or exceeds 25 MB.');
    }

    $tmpPath = $fileInfo['tmp_name'];
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($tmpPath);
    $allowedMimes = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
        'image/gif' => 'gif',
    ];
    if (!isset($allowedMimes[$mime])) {
        throw new RuntimeException('Unsupported image MIME type: ' . (string)$mime);
    }

    $ext = $allowedMimes[$mime];
    $filename = $token . '.' . $ext;
    $targetDir = getCategoryDir($category);
    $targetPath = $targetDir . DIRECTORY_SEPARATOR . $filename;

    if (!move_uploaded_file($tmpPath, $targetPath)) {
        if (!rename($tmpPath, $targetPath)) {
            throw new RuntimeException('Failed to store uploaded file.');
        }
    }

    $imgInfo = @getimagesize($targetPath);
    $width = $imgInfo ? (int)$imgInfo[0] : 0;
    $height = $imgInfo ? (int)$imgInfo[1] : 0;
    $size = (int)filesize($targetPath);

    return [
        'filename' => $filename,
        'path' => $targetPath,
        'width' => $width,
        'height' => $height,
        'size' => $size,
        'mime' => $mime,
    ];
}

function touchDocument(PDO $pdo, int $documentId): void
{
    $stmt = $pdo->prepare('UPDATE documents SET updated_at = :updated_at WHERE id = :id');
    $stmt->execute([':updated_at' => nowIso(), ':id' => $documentId]);
}

function getRequestJson(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        sendError('Invalid JSON request payload.', 400);
    }
    return $decoded;
}

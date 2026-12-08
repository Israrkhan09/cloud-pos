<?php

$uri = urldecode(
    parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? ''
);

// Ultra-fast lightweight desktop health check (no Laravel bootstrap needed)
if ($uri === '/__pos_ping') {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo '{"ok":true}';
    exit;
}

$filePath = __DIR__ . '/public' . $uri;

if ($uri !== '/' && file_exists($filePath) && !is_dir($filePath)) {
    $mime = match (pathinfo($filePath, PATHINFO_EXTENSION)) {
        'css' => 'text/css; charset=utf-8',
        'js' => 'application/javascript; charset=utf-8',
        'json' => 'application/json; charset=utf-8',
        'svg' => 'image/svg+xml',
        'png' => 'image/png',
        'jpg', 'jpeg' => 'image/jpeg',
        'gif' => 'image/gif',
        'ico' => 'image/x-icon',
        'woff' => 'font/woff',
        'woff2' => 'font/woff2',
        'ttf' => 'font/ttf',
        'eot' => 'application/vnd.ms-fontobject',
        default => mime_content_type($filePath) ?: 'application/octet-stream',
    };
    header("Content-Type: $mime");
    header("Content-Length: " . filesize($filePath));
    header("Cache-Control: public, max-age=31536000");
    readfile($filePath);
    exit;
}

require_once __DIR__.'/public/index.php';

<?php
// AI & Drug Discovery — public feedback endpoint for the static briefing site.
// POST JSON: {edition, name, email, message, website(honeypot)}
// Stores each submission in /home/hxu/feedback/feedback.jsonl (outside the web root)
// and emails a copy to hxu@umassd.edu. Rate limit: 8 submissions per IP per hour.

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

define('FEEDBACK_TOKEN', 'f3d3a0750b18006ad5a5cefee45671f4');   // private read token: feedback.php?token=... -> JSON list

function respond($code, $payload) {
    http_response_code($code);
    echo json_encode($payload);
    exit;
}

// public per-edition list: GET feedback.php?edition=<page data-edition value>
// returns {ok, count, items:[{time,name,message}]} — never email or ip_hash.
if (isset($_GET['edition']) && is_string($_GET['edition'])) {
    $want = substr(preg_replace('/[^0-9A-Za-z .\-]/', '', $_GET['edition']), 0, 60);
    $base3 = dirname(dirname(__DIR__));
    $dir3  = $base3 . '/feedback';
    if (!is_dir($dir3) || !is_file($dir3 . '/feedback.jsonl')) {
        $dir3 = rtrim(sys_get_temp_dir(), '/\\') . '/aidd-feedback';
    }
    $items = array();
    $f3 = $dir3 . '/feedback.jsonl';
    if ($want !== '' && is_file($f3)) {
        $lines = file($f3, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if (is_array($lines)) {
            foreach ($lines as $line) {
                $j = json_decode($line, true);
                if (is_array($j) && isset($j['edition']) && $j['edition'] === $want) {
                    $items[] = array(
                        'time'    => isset($j['time']) ? $j['time'] : '',
                        'name'    => isset($j['name']) ? $j['name'] : '',
                        'message' => isset($j['message']) ? $j['message'] : '',
                    );
                }
            }
        }
    }
    echo json_encode(array('ok' => true, 'count' => count($items), 'items' => array_slice($items, -50)));
    exit;
}

// private read endpoint: GET feedback.php?token=<token>  -> last 100 stored entries (JSON)
if (isset($_GET['token']) && is_string($_GET['token']) && hash_equals(FEEDBACK_TOKEN, $_GET['token'])) {
    $base2 = dirname(dirname(__DIR__));
    $dir2  = $base2 . '/feedback';
    if (!is_dir($dir2) || !is_file($dir2 . '/feedback.jsonl')) {
        $dir2 = rtrim(sys_get_temp_dir(), '/\\') . '/aidd-feedback';
    }
    $file = $dir2 . '/feedback.jsonl';
    $items = array();
    if (is_file($file)) {
        $lines = file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if (is_array($lines)) {
            foreach (array_slice($lines, -100) as $line) {
                $j = json_decode($line, true);
                if (is_array($j)) { $items[] = $j; }
            }
        }
    }
    echo json_encode(array('ok' => true, 'count' => count($items), 'dir' => $dir2, 'items' => $items));
    exit;
}

if (!isset($_SERVER['REQUEST_METHOD']) || $_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(405, array('ok' => false, 'error' => 'method not allowed'));
}

$raw = file_get_contents('php://input');
if ($raw === false || strlen(trim($raw)) < 2) {
    respond(400, array('ok' => false, 'error' => 'empty request'));
}
if (strlen($raw) > 16384) {
    respond(413, array('ok' => false, 'error' => 'request too large'));
}
$r = json_decode($raw);
if (!is_object($r)) {
    respond(400, array('ok' => false, 'error' => 'bad json'));
}

// honeypot field: bots fill it, humans never see it — pretend success, store nothing
$hp = isset($r->website) ? trim((string)$r->website) : '';
if ($hp !== '') {
    respond(200, array('ok' => true));
}

$edition = isset($r->edition) ? preg_replace('/[^0-9A-Za-z .\-]/', '', (string)$r->edition) : '';
$edition = substr($edition, 0, 60);
$name    = isset($r->name) ? trim((string)$r->name) : '';
$email   = isset($r->email) ? trim((string)$r->email) : '';
$message = isset($r->message) ? trim((string)$r->message) : '';

if ($message === '') {
    respond(400, array('ok' => false, 'error' => 'message required'));
}
if (strlen($message) > 3000) {
    respond(400, array('ok' => false, 'error' => 'message too long'));
}
if (strlen($name) > 120) {
    $name = substr($name, 0, 120);
}
if ($email !== '' && (strlen($email) > 160 || !filter_var($email, FILTER_VALIDATE_EMAIL))) {
    respond(400, array('ok' => false, 'error' => 'invalid email'));
}

// storage outside the web root: /home/hxu/feedback/feedback.jsonl
$base = dirname(dirname(__DIR__));   // /home/hxu/web/drugdisco -> /home/hxu
$dir  = $base . '/feedback';
if (!is_dir($dir)) {
    @mkdir($dir, 0700, true);
}
if (!is_dir($dir) || !is_writable($dir)) {
    $dir = rtrim(sys_get_temp_dir(), '/\\') . '/aidd-feedback';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
}

$stored = false;
$ip     = isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : 'unknown';
$ipKey  = substr(sha1($ip), 0, 16);

if (is_dir($dir) && is_writable($dir)) {
    $lock = @fopen($dir . '/.lock', 'c');
    if ($lock && flock($lock, LOCK_EX)) {
        $rlFile = $dir . '/ratelimit.json';
        $now    = time();
        $rl     = array();
        if (is_file($rlFile)) {
            $rl = json_decode(file_get_contents($rlFile), true);
            if (!is_array($rl)) {
                $rl = array();
            }
        }
        foreach ($rl as $k => $arr) {
            if (!is_array($arr)) { unset($rl[$k]); continue; }
            $arr = array_values(array_filter($arr, function ($t) use ($now) { return $t > $now - 3600; }));
            if (empty($arr)) { unset($rl[$k]); } else { $rl[$k] = $arr; }
        }
        if (isset($rl[$ipKey]) && count($rl[$ipKey]) >= 8) {
            flock($lock, LOCK_UN);
            fclose($lock);
            respond(429, array('ok' => false, 'error' => 'too many submissions, please try again later'));
        }
        $rl[$ipKey][] = $now;
        @file_put_contents($rlFile, json_encode($rl));
        $entry = array(
            'time' => gmdate('c'), 'edition' => $edition, 'name' => $name,
            'email' => $email, 'message' => $message, 'ip_hash' => $ipKey,
        );
        $flags = defined('JSON_UNESCAPED_UNICODE') ? (JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : 0;
        if (@file_put_contents($dir . '/feedback.jsonl', json_encode($entry, $flags) . "\n", FILE_APPEND | LOCK_EX) !== false) {
            $stored = true;
        }
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

// No email notification: feedback is stored on the server only and read through the
// token-protected endpoint (feedback.php?token=...).
if ($stored) {
    respond(200, array('ok' => true));
}
respond(500, array('ok' => false, 'error' => 'could not save feedback'));

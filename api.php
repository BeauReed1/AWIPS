<?php
require __DIR__ . '/config.php';
header('Content-Type: application/json');
header('Cache-Control: no-store');

function out($data, $code = 200) { http_response_code($code); echo json_encode($data); exit; }
function db() {
  static $pdo;
  if (!$pdo) $pdo = new PDO(DB_DSN, DB_USER, DB_PASS, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
  return $pdo;
}
function input() {
  $j = json_decode(file_get_contents('php://input'), true);
  return is_array($j) ? $j : $_REQUEST;
}
function clean($s, $max = 60) { return mb_substr(trim(strip_tags((string)$s)), 0, $max); }
function make_code() {
  $alpha = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  do {
    $c = '';
    for ($i = 0; $i < 6; $i++) $c .= $alpha[random_int(0, strlen($alpha) - 1)];
    $st = db()->prepare("SELECT 1 FROM classes WHERE code=? AND status='active'");
    $st->execute([$c]);
  } while ($st->fetch());
  return $c;
}
function active_class($code) {
  $st = db()->prepare("SELECT * FROM classes WHERE code=? AND status='active'");
  $st->execute([strtoupper(clean($code, 8))]);
  return $st->fetch();
}
// Returns the class only if the instructor token matches.
function instructor_class($input) {
  $c = active_class($input['code'] ?? '');
  if (!$c) out(['error' => 'Class not found or already ended.'], 404);
  if (!hash_equals($c['instructor_token_hash'], hash('sha256', (string)($input['token'] ?? '')))) {
    out(['error' => 'Instructor token does not match this class.'], 403);
  }
  return $c;
}

$action = $_GET['action'] ?? '';
$in = input();

// Auth0 sign-in for saved progress. Auth0 checks the token; we ask it who the user is.
define('AUTH0_DOMAIN', 'dev-vpjmf2oqjflbf5gp.us.auth0.com');
function auth_sub() {
  $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
  if (!preg_match('/^Bearer\s+(\S+)$/i', $h, $m)) out(['error' => 'Sign in required.'], 401);
  $ctx = stream_context_create(['http' => ['header' => "Authorization: Bearer {$m[1]}\r\n", 'timeout' => 8, 'ignore_errors' => true]]);
  $body = @file_get_contents('https://' . AUTH0_DOMAIN . '/userinfo', false, $ctx);
  $info = $body ? json_decode($body, true) : null;
  if (empty($info['sub'])) out(['error' => 'Sign in expired. Refresh the page.'], 401);
  return $info['sub'];
}

switch ($action) {

  case 'create': {
    $name = clean($in['instructor_name'] ?? '');
    $period = clean($in['class_period'] ?? '', 30);
    if ($name === '' || $period === '') out(['error' => 'Name and class period are required.'], 400);
    $token = bin2hex(random_bytes(16));
    $code = make_code();
    db()->prepare("INSERT INTO classes (code, instructor_name, class_period, school, subject, instructor_token_hash)
                   VALUES (?,?,?,?,?,?)")
        ->execute([$code, $name, $period, clean($in['school'] ?? ''), clean($in['subject'] ?? ''),
                   hash('sha256', $token)]);
    out(['code' => $code, 'token' => $token]);
  }

  case 'join': {
    $c = active_class($in['code'] ?? '');
    if (!$c) out(['error' => 'No active class with that code.'], 404);
    $name = clean($in['name'] ?? '');
    if ($name === '') out(['error' => 'Please enter your name.'], 400);
    db()->prepare("INSERT INTO students (class_id, name) VALUES (?,?)")->execute([$c['id'], $name]);
    out(['student_id' => (int)db()->lastInsertId(), 'code' => $c['code'], 'class_name' => $c['class_period']]);
  }

  case 'roster': {
    $c = instructor_class($in);
    $st = db()->prepare("SELECT id, name, locked, last_seen,
                           (NOW() - INTERVAL 20 SECOND < last_seen) AS online
                         FROM students WHERE class_id=? ORDER BY name");
    $st->execute([$c['id']]);
    out(['class' => ['code' => $c['code'], 'period' => $c['class_period'], 'instructor' => $c['instructor_name'],
                     'school' => $c['school'], 'subject' => $c['subject']],
         'students' => $st->fetchAll()]);
  }

  case 'command': {
    $c = instructor_class($in);
    $target = $in['target'] ?? 'all';
    $sid = ($target === 'all') ? null : (int)$target;
    $type = clean($in['type'] ?? '', 30);
    $allowed = ['message', 'lock', 'unlock', 'load_scenario', 'open_file', 'timer'];
    if (!in_array($type, $allowed, true)) out(['error' => 'Unknown command.'], 400);
    $payload = is_string($in['payload'] ?? null) ? mb_substr($in['payload'], 0, 2000) : json_encode($in['payload'] ?? null);
    db()->prepare("INSERT INTO commands (class_id, student_id, type, payload) VALUES (?,?,?,?)")
        ->execute([$c['id'], $sid, $type, $payload]);
    if ($sid !== null && in_array($type, ['lock', 'unlock'], true)) {
      db()->prepare("UPDATE students SET locked=? WHERE id=? AND class_id=?")
          ->execute([$type === 'lock' ? 1 : 0, $sid, $c['id']]);
    }
    out(['ok' => true]);
  }

  case 'poll': {
    // Student desktops call this every few seconds.
    $c = active_class($in['code'] ?? '');
    if (!$c) out(['ended' => true, 'commands' => []]);
    $sid = (int)($in['student_id'] ?? 0);
    $after = (int)($in['after'] ?? 0);
    db()->prepare("UPDATE students SET last_seen=NOW() WHERE id=? AND class_id=?")->execute([$sid, $c['id']]);
    $st = db()->prepare("SELECT id, student_id, type, payload FROM commands
                         WHERE class_id=? AND id>? AND (student_id IS NULL OR student_id=?) ORDER BY id LIMIT 50");
    $st->execute([$c['id'], $after, $sid]);
    $locked = db()->prepare("SELECT locked FROM students WHERE id=?");
    $locked->execute([$sid]);
    out(['ended' => false, 'commands' => $st->fetchAll(), 'locked' => (bool)($locked->fetchColumn())]);
  }

  case 'history': {
    // Recent commands this instructor sent, newest first.
    $c = instructor_class($in);
    $st = db()->prepare("SELECT cm.id, cm.type, cm.payload, cm.student_id, s.name AS student_name
                         FROM commands cm LEFT JOIN students s ON s.id = cm.student_id
                         WHERE cm.class_id = ? ORDER BY cm.id DESC LIMIT 50");
    $st->execute([$c['id']]);
    out(['commands' => $st->fetchAll()]);
  }

  case 'remove': {
    // Removes a student from the roster. Their desktop stops receiving commands.
    $c = instructor_class($in);
    $sid = (int)($in['student_id'] ?? 0);
    db()->prepare("DELETE FROM students WHERE id = ? AND class_id = ?")->execute([$sid, $c['id']]);
    out(['ok' => true]);
  }

  case 'end': {
    $c = instructor_class($in);
    if (($in['confirm'] ?? '') !== 'yes') out(['error' => 'Confirmation required.'], 400);
    db()->prepare("UPDATE classes SET status='ended', ended_at=NOW() WHERE id=?")->execute([$c['id']]);
    out(['ended' => true]);
  }

  case 'progress_get': {
    $sub = auth_sub();
    $st = db()->prepare("SELECT data FROM user_progress WHERE user_sub = ?");
    $st->execute([$sub]);
    $row = $st->fetch();
    out(['data' => $row ? json_decode($row['data'], true) : null]);
  }

  case 'progress_put': {
    $sub = auth_sub();
    $data = input()['data'] ?? null;
    if (!is_array($data)) out(['error' => 'No data.'], 400);
    $clean = [];
    foreach ($data as $k => $v) if (is_string($k) && strpos($k, 'nws') === 0 && is_string($v)) $clean[$k] = $v;
    $json = json_encode($clean);
    if (strlen($json) > 1000000) out(['error' => 'Too much saved data.'], 413);
    db()->prepare("INSERT INTO user_progress (user_sub, data) VALUES (?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)")
      ->execute([$sub, $json]);
    out(['ok' => true]);
  }

  default:
    out(['error' => 'Unknown action.'], 400);
}

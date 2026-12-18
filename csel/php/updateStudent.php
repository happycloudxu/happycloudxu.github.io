<?php
  header('Access-Control-Allow-Origin: *');
  header("Access-Control-Allow-Headers: Origin, X-Requested-With, Content-Type, Accept");
  header('Access-Control-Allow-Methods: GET, POST, PUT');

  $found = false;

  // get input data
  $postdata = file_get_contents("php://input");
  $request = json_decode($postdata);

  // extract data
  $inputUser = isset($request->data) ? $request->data : NULL;
  if ($inputUser == NULL || !isset($inputUser->id)) {
    http_response_code(400);
    echo json_encode(array('updated' => false, 'error' => 'missing data'));
    exit;
  }

  $peopleFile = '../data/people.json';
  $users = json_decode(file_get_contents($peopleFile));
  if ($users == NULL) {
    http_response_code(500);
    echo json_encode(array('updated' => false, 'error' => 'cannot read people.json'));
    exit;
  }

  $types = array('graduate', 'alumni', 'scholar');
  $type = isset($inputUser->type) ? $inputUser->type : '';
  switch ($type) {
    case 'graduate-ms':
    case 'graduate-phd':
      $type = 'graduate';
      break;

    case 'alumni':
    case 'scholar':
      break;

    default:
      http_response_code(400);
      echo json_encode(array('updated' => false, 'error' => 'unknown type: ' . $type));
      exit;
  }

  if (!isset($users->$type) || !is_array($users->$type)) {
    $users->$type = array();
  }

  // locate the existing record (NOTE: variable property + offset needs braces)
  $oldType = NULL;
  $oldIndex = NULL;
  foreach ($types as $t) {
    if (!isset($users->$t) || !is_array($users->$t)) {
      continue;
    }
    foreach ($users->{$t} as $j => $user) {
      if (isset($user->id) && $user->id == $inputUser->id) {
        $oldType = $t;
        $oldIndex = $j;
        break 2;
      }
    }
  }

  if ($oldType !== NULL) {
    $found = true;
    if (isset($inputUser->searchInput)) {
      unset($inputUser->searchInput);
    }
    if ($oldType === $type) {
      // same category: replace in place so the display order is preserved
      $users->{$type}[$oldIndex] = $inputUser;
    } else {
      // category changed (e.g. graduate -> alumni): move the record
      array_splice($users->{$oldType}, $oldIndex, 1);
      array_push($users->{$type}, $inputUser);
    }
  }

  if ($found) {
    $json = json_encode($users, JSON_PRETTY_PRINT);
    if ($json === false) {
      http_response_code(500);
      echo json_encode(array('updated' => false, 'error' => 'json_encode failed (invalid UTF-8?)'));
      exit;
    }
    // write to a temp file first, then rename over the original: never leaves a
    // half-written or deleted people.json behind if the write fails
    $tmpFile = $peopleFile . '.tmp';
    if (file_put_contents($tmpFile, $json) === false || !rename($tmpFile, $peopleFile)) {
      @unlink($tmpFile);
      http_response_code(500);
      echo json_encode(array('updated' => false, 'error' => 'cannot write people.json'));
      exit;
    }
  }

  echo json_encode(array('updated' => $found));
?>

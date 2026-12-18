<?php
  header('Access-Control-Allow-Origin: *');
  header("Access-Control-Allow-Headers: Origin, X-Requested-With, Content-Type, Accept");
  header('Access-Control-Allow-Methods: GET, POST, PUT');

  require('php-lib/LIB.php');
  require('php-lib/STORE.php');

  $dup = false;
  $users = array();
  $types = array('graduate', 'alumni', 'scholar');

  // get input data
  $postdata = file_get_contents("php://input");
  $request = json_decode($postdata);

  // unique id
  $id = randomString(10);

  // to save data
  $newUser = $request->data;
  $users = json_decode(file_get_contents('../data/people.json'));
  // check email duplicate
  foreach ($types as $i => $type) {
    foreach ($users->$type as $j => $user) {
      if ($newUser->email == $user->email
        || (isset($user->email2) && !empty($user->email2) && $user->email2 == $newUser->email)) {
        $dup = true;
        break;
      }
      if (isset($newUser->email2) && !empty($newUser->email2)) {
        if ($newUser->email2 == $user->email || (isset($user->email2) && !empty($user->email2) && $newUser->email2 == $user->email2)) {
          $dup = true;
          break;
        }
      }
    }
  }

  if ($dup) {
    echo json_encode(array());
  } else {
    if ($newUser != NULL) {
      if (isset($newUser->searchInput)) {
        unset($newUser->searchInput);
      }
      $type = $newUser->type;
      if ($newUser->type == 'graduate-ms' || $newUser->type == 'graduate-phd') {
        $type = 'graduate';
      }
      $newUser->id = $id;
      if (!in_array($type, $types, true)) {
        // unknown category used to reach array_push(NULL, ...) -> fatal on PHP 8
        http_response_code(400);
        echo json_encode(array('error' => 'unknown type: ' . $type));
        exit;
      }
      if (!isset($users->$type) || !is_array($users->$type)) {
        $users->$type = array();
      }
      array_push($users->{$type}, $newUser);
      if (!csel_store_json('../data/people.json', $users)) {
        http_response_code(500);
        echo json_encode(array('error' => 'cannot write people.json'));
        exit;
      }
      echo json_encode($newUser);
    } else {
      echo json_encode(array());
    }
  }
?>
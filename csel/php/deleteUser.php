<?php
  header('Access-Control-Allow-Origin: *');
  header("Access-Control-Allow-Headers: Origin, X-Requested-With, Content-Type, Accept");
  header('Access-Control-Allow-Methods: GET, POST, PUT');

  require('php-lib/STORE.php');

  // error_reporting(E_ALL);
  // ini_set('display_errors', 1);

  $found = false;
  $users = json_decode(file_get_contents('../data/people.json'));
  $model = array();

  // get input data
  $postdata = file_get_contents("php://input");
  $request = json_decode($postdata);
  $userId = $request->userId;
  $type = $request->type;
  $buckets = array('graduate', 'alumni', 'scholar');
  if (!in_array($type, $buckets, true)) {
    $type = 'graduate';
  }
  foreach ($buckets as $t) {
    if (!isset($users->$t) || !is_array($users->$t)) {
      continue;
    }
    foreach ($users->{$t} as $key => $user) {
      if (isset($user->id) && $user->id == $userId) {
        $found = true;
        if (isset($user->avatar) && $user->avatar != 'images/noimage.png' && file_exists('../' . $user->avatar)) {
          @unlink('../' . $user->avatar);
        }
        array_splice($users->{$t}, $key, 1);
        break 2;
      }
    }
  }
  if ($found) {
    csel_store_json('../data/people.json', $users);
  }
  echo json_encode(array('found' => $found));
?>
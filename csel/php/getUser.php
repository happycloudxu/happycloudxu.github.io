<?php
  header('Access-Control-Allow-Origin: *');
  header("Access-Control-Allow-Headers: Origin, X-Requested-With, Content-Type, Accept");
  header('Access-Control-Allow-Methods: GET, POST, PUT');

  $found = false;
  $users = json_decode(file_get_contents('../data/people.json'));
  $returnUser = array();
  // get input data
  $postdata = file_get_contents("php://input");
  $request = json_decode($postdata);
  $userId = is_object($request) && property_exists($request, 'userId') ? $request->userId : '';
  // people.json is {graduate:[], alumni:[], scholar:[]}: iterating the object
  // itself yields the three arrays, so the old loop compared $array->id and
  // never matched anything
  $buckets = array('graduate', 'alumni', 'scholar');
  foreach ($buckets as $t) {
    if (!isset($users->$t) || !is_array($users->$t)) {
      continue;
    }
    foreach ($users->{$t} as $user) {
      if (isset($user->id) && $user->id == $userId) {
        $found = true;
        if (!isset($user->firstlast) || $user->firstlast == NULL) {
          $user->firstlast = $user->firstname . ' ' . $user->lastname;
        }
        $returnUser = $user;
        break 2;
      }
    }
  }
  echo json_encode(array('found' => $found, 'user' => $returnUser));
?>
<?php
  header('Access-Control-Allow-Origin: *');
  header("Access-Control-Allow-Headers: Origin, X-Requested-With, Content-Type, Accept");
  header('Access-Control-Allow-Methods: GET, POST, PUT');

  require('php-lib/STORE.php');

  $dir = "../data/users/";
  $users = array();

  // This endpoint rebuilt people.json from the legacy data/users/*.json tree.
  // That tree is gone, so glob() yields nothing and the old code unlink()ed
  // people.json and wrote "[]" -- one stray POST erased the whole site's data.
  if (!is_dir($dir) || count(glob($dir . '*.*')) === 0) {
    http_response_code(410);
    echo json_encode(array('updated' => false,
      'error' => 'legacy data/users tree is empty or missing; people.json is the data store'));
    exit;
  }

  foreach ( glob( $dir . '*.*' ) as $file ) {
    $user = json_decode(file_get_contents($file));
    $users[] = $user;
  }
  if (!csel_store_json('../data/people.json', $users)) {
    http_response_code(500);
    echo json_encode(array('updated' => false, 'error' => 'cannot write people.json'));
    exit;
  }
  echo json_encode(array('updated' => true));
?>
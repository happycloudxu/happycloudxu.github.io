<?php
  header('Access-Control-Allow-Origin: *');
  header("Access-Control-Allow-Headers: Origin, X-Requested-With, Content-Type, Accept");
  header('Access-Control-Allow-Methods: GET, POST, PUT');

  require('php-lib/STORE.php');

  $dir = '../data/backup/';
  $backup = false;

  // get input data
  $postdata = file_get_contents("php://input");
  $request = json_decode($postdata);

  $fileName = is_object($request) && property_exists($request, 'file') ? $request->file : '';

  if (!csel_safe_name($fileName)) {
    http_response_code(400);
    echo json_encode(array('backup' => false, 'error' => 'bad file name'));
    exit;
  }
  // copy to a temp name first: the previous version unlink()ed the old backup
  // before it knew the copy worked
  if (csel_store_copy('../data/' . $fileName . '.json', $dir . $fileName . '.bak.json')) {
    $backup = true;
  }

  echo json_encode(array('backup' => $backup));
?>
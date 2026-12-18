<?php
  header('Access-Control-Allow-Origin: *');
  header("Access-Control-Allow-Headers: Origin, X-Requested-With, Content-Type, Accept");
  header('Access-Control-Allow-Methods: GET, POST, PUT');

  require('php-lib/STORE.php');

  $dir = '../data/backup/';
  $revert = false;

  // get input data
  $postdata = file_get_contents("php://input");
  $request = json_decode($postdata);

  $fileName = is_object($request) && property_exists($request, 'file') ? $request->file : '';

  if (!csel_safe_name($fileName)) {
    http_response_code(400);
    echo json_encode(array('revert' => false, 'error' => 'bad file name'));
    exit;
  }
  // the previous version unlink()ed the live dataset and only then copied the
  // backup: a failed copy destroyed the file outright
  if (!file_exists($dir . $fileName . '.bak.json')) {
    http_response_code(404);
    echo json_encode(array('revert' => false, 'error' => 'no backup for ' . $fileName));
    exit;
  }
  if (csel_store_copy($dir . $fileName . '.bak.json', '../data/' . $fileName . '.json')) {
    $revert = true;
  }

  echo json_encode(array('revert' => $revert));
?>
<?php
  header('Access-Control-Allow-Origin: *');
  header("Access-Control-Allow-Headers: Origin, X-Requested-With, Content-Type, Accept");
  header('Access-Control-Allow-Methods: GET, POST, PUT');

  require('php-lib/STORE.php');

  $updated = false;

  // get input data
  $postdata = file_get_contents("php://input");
  $request = json_decode($postdata);

  if (!is_object($request)) {
    http_response_code(400);
    echo json_encode(array('updated' => false, 'error' => 'bad request body'));
    exit;
  }

  $data = property_exists($request, 'data') ? $request->data : NULL;
  $fileName = property_exists($request, 'file') ? $request->file : '';

  // update new data
  if (!csel_safe_name($fileName)) {
    http_response_code(400);
    echo json_encode(array('updated' => false, 'error' => 'bad file name'));
    exit;
  }
  if ($data === NULL) {
    // an empty body used to unlink() the dataset and write nothing back
    http_response_code(400);
    echo json_encode(array('updated' => false, 'error' => 'missing data'));
    exit;
  }
  if (!csel_store_json('../data/' . $fileName . '.json', $data)) {
    http_response_code(500);
    echo json_encode(array('updated' => false, 'error' => 'cannot write ' . $fileName));
    exit;
  }
  $updated = true;

  echo json_encode(array('updated' => $updated));
?>
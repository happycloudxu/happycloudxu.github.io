<?php
  header('Access-Control-Allow-Origin: *');
  header("Access-Control-Allow-Headers: Origin, X-Requested-With, Content-Type, Accept");
  header('Access-Control-Allow-Methods: GET, POST, PUT');

  $download = false;
  $filename = '../data/data-' . date('Y-m-d') . '.zip';

  // Get real path for our folder
  $rootPath = realpath('../data');

  // Initialize archive object
  if (!class_exists('ZipArchive')) {
    http_response_code(501);
    echo json_encode(array('download' => false, 'error' => 'php-zip extension not installed'));
    exit;
  }
  $zip = new ZipArchive();
  if ($zip->open($filename, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
    http_response_code(500);
    echo json_encode(array('download' => false, 'error' => 'cannot create ' . basename($filename)));
    exit;
  }

  // Create recursive directory iterator
  /** @var SplFileInfo[] $files */
  $files = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($rootPath), RecursiveIteratorIterator::LEAVES_ONLY);
  $exclude_types = array('zip');

  if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // get input data
    $postdata = file_get_contents("php://input");
    $request = json_decode($postdata);
    $account = is_object($request) && property_exists($request, 'account') ? $request->account : NULL;
    $accounts = json_decode(file_get_contents('../data/accounts.json'));
    foreach ($accounts as $key => $acc) {
      if (is_object($account) && $account->id == $acc->id && $account->role == 'admin') {
        foreach ($files as $name => $file) {
          $filetype = pathinfo($file, PATHINFO_EXTENSION);
          if (!in_array(strtolower($filetype), $exclude_types)) {
            // Skip directories
            if (!$file->isDir()) {
              // Get real and relative path for current file
              $filePath = $file->getRealPath();
              $relativePath = substr($filePath, strlen($rootPath) + 1);
              // Add current file to archive
              $zip->addFile($filePath, $relativePath);
            }
          }
        }
        // Zip archive will be created only after closing object
        $zip->close();
        $download = true;
      }
    }
    if ($download) {
      echo json_encode(array('download' => $download, 'file' => 'data/data-' . date('Y-m-d') . '.zip'));
    } else {
      echo json_encode(array('download' => $download, 'error' => 'permission denied'));
    }
  } else {
    echo 'Permission denied';
  }

?>
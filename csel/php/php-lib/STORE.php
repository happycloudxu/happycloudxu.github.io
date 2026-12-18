<?php
  // Atomic, failure-safe writes for the JSON datasets.
  //
  // The legacy pattern used everywhere in this site was:
  //     unlink($file);  file_put_contents($file, json_encode($data));
  // which deletes the only copy before it knows the write works. A full disk,
  // a quota, a permissions change or an invalid-UTF-8 json_encode() turns that
  // into permanent data loss. Write a temp file and rename() over the original
  // instead: the live file is only replaced by a complete one.

  function csel_store_text($path, $contents) {
    $tmp = $path . '.tmp';
    if (@file_put_contents($tmp, $contents) === false) {
      @unlink($tmp);
      return false;
    }
    if (!@rename($tmp, $path)) {
      @unlink($tmp);
      return false;
    }
    return true;
  }

  function csel_store_json($path, $data) {
    $json = json_encode($data, JSON_PRETTY_PRINT);
    if ($json === false) {
      // e.g. invalid UTF-8 in a submitted field: keep the old file intact
      return false;
    }
    return csel_store_text($path, $json);
  }

  function csel_store_copy($src, $dst) {
    $contents = @file_get_contents($src);
    if ($contents === false) {
      return false;
    }
    return csel_store_text($dst, $contents);
  }

  function csel_safe_name($name) {
    return preg_match('/^[A-Za-z0-9_-]+$/', (string)$name) === 1;
  }
?>

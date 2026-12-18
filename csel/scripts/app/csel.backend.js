'use strict';

/*
 * Client-side replacement for the legacy csel/php endpoints.
 *
 * GitHub Pages only serves static files, so each operation that used to hit a
 * PHP script now runs in the browser: data is read from the public repo and
 * changes are committed back to the repo through the GitHub Contents API using
 * a personal access token the admin supplies at login (kept in sessionStorage).
 */
var cselBackend = function ($http, $q, $mdDialog) {
  var REPO_OWNER = 'happycloudxu';
  var REPO_NAME = 'happycloudxu.github.io';
  var BRANCH = 'main';
  var DATA_DIR = 'csel/data';
  var TOKEN_KEY = 'csel-token';

  // ---- token handling -----------------------------------------------------

  function getToken() {
    try {
      return sessionStorage.getItem(TOKEN_KEY) || '';
    } catch (e) {
      return '';
    }
  }

  function setToken(token) {
    try {
      if (token) sessionStorage.setItem(TOKEN_KEY, token);
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch (e) { /* ignore */ }
  }

  function clearToken() {
    setToken('');
  }

  function requireToken() {
    if (!getToken()) {
      throw new Error('GitHub token missing. Log out, then log in again with a fine-grained personal access token that has Contents read/write access to happycloudxu/happycloudxu.github.io.');
    }
  }

  function notifyError(err) {
    var msg = (err && err.message) ? err.message : 'Unexpected error';
    if (msg.indexOf('GitHub: Bad credentials') === 0 || (err && err.status === 401)) {
      msg = 'GitHub rejected the token. Log out and log in again with a valid personal access token that has Contents read/write access to happycloudxu/happycloudxu.github.io.';
    }
    try {
      $mdDialog.show($mdDialog.alert()
        .title('Action Failed')
        .textContent(msg)
        .ok('OK'));
    } catch (e) {
      console.error(msg);
    }
  }

  function guard(fallback, fn) {
    return $q.when().then(fn).then(null, function (err) {
      notifyError(err);
      var result = angular.isFunction(fallback) ? fallback() : angular.copy(fallback);
      if (result && typeof result === 'object' && !result.error) {
        result.error = (err && err.message) ? err.message : 'Unexpected error';
      }
      return result;
    });
  }

  // ---- md5-crypt (compatible with PHP crypt() "$1$..." hashes) -------------

  var CRYPT_B64 = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.prototype.slice.call(new TextEncoder().encode(str));
    }
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 128) out.push(c);
      else if (c < 2048) { out.push(192 | (c >> 6), 128 | (c & 63)); }
      else { out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63)); }
    }
    return out;
  }

  var MD5_S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ];
  var MD5_K = (function () {
    var k = [];
    for (var i = 0; i < 64; i++) {
      k.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
    }
    return k;
  })();

  function md5(bytes) {
    var len = bytes.length;
    var bitLenLo = (len * 8) >>> 0;
    var bitLenHi = Math.floor((len * 8) / 4294967296) >>> 0;
    var paddedLen = (((len + 8) >> 6) + 1) * 64;
    var msg = new Array(paddedLen);
    var i;
    for (i = 0; i < len; i++) msg[i] = bytes[i] & 0xff;
    msg[len] = 0x80;
    for (i = len + 1; i < paddedLen; i++) msg[i] = 0;
    msg[paddedLen - 8] = bitLenLo & 0xff;
    msg[paddedLen - 7] = (bitLenLo >>> 8) & 0xff;
    msg[paddedLen - 6] = (bitLenLo >>> 16) & 0xff;
    msg[paddedLen - 5] = (bitLenLo >>> 24) & 0xff;
    msg[paddedLen - 4] = bitLenHi & 0xff;
    msg[paddedLen - 3] = (bitLenHi >>> 8) & 0xff;
    msg[paddedLen - 2] = (bitLenHi >>> 16) & 0xff;
    msg[paddedLen - 1] = (bitLenHi >>> 24) & 0xff;

    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (var off = 0; off < paddedLen; off += 64) {
      var M = new Array(16);
      for (i = 0; i < 16; i++) {
        M[i] = (msg[off + i * 4]) | (msg[off + i * 4 + 1] << 8) |
          (msg[off + i * 4 + 2] << 16) | (msg[off + i * 4 + 3] << 24);
      }
      var A = a0, B = b0, C = c0, D = d0;
      for (i = 0; i < 64; i++) {
        var F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        var sum = (((A + F) >>> 0) + MD5_K[i] + (M[g] >>> 0)) >>> 0;
        var rot = (sum << MD5_S[i]) | (sum >>> (32 - MD5_S[i]));
        var newB = (B + rot) >>> 0;
        A = D; D = C; C = B; B = newB;
      }
      a0 = (a0 + A) >>> 0;
      b0 = (b0 + B) >>> 0;
      c0 = (c0 + C) >>> 0;
      d0 = (d0 + D) >>> 0;
    }
    var out = [];
    [a0, b0, c0, d0].forEach(function (w) {
      out.push(w & 0xff, (w >>> 8) & 0xff, (w >>> 16) & 0xff, (w >>> 24) & 0xff);
    });
    return out;
  }

  function md5crypt(password, salt) {
    var pw = utf8Bytes(String(password));
    var saltBytes = utf8Bytes(String(salt)).slice(0, 8);
    var saltStr = '';
    for (var si = 0; si < saltBytes.length; si++) {
      saltStr += String.fromCharCode(saltBytes[si]);
    }
    var ctx = pw.concat(utf8Bytes('$1$'), saltBytes);
    var alt = md5(pw.concat(saltBytes, pw));
    var k;
    for (var pl = pw.length; pl > 0; pl -= 16) {
      var n = Math.min(16, pl);
      for (k = 0; k < n; k++) ctx.push(alt[k]);
    }
    for (var i = pw.length; i > 0; i >>= 1) {
      if (i & 1) ctx.push(0);
      else ctx.push(pw[0]);
    }
    var final = md5(ctx);
    for (i = 0; i < 1000; i++) {
      var c = [];
      if (i & 1) c = c.concat(pw); else c = c.concat(final);
      if (i % 3) c = c.concat(saltBytes);
      if (i % 7) c = c.concat(pw);
      if (i & 1) c = c.concat(final); else c = c.concat(pw);
      final = md5(c);
    }
    var encoded = '';
    function b64(a, b, cByte, count) {
      var v = ((a & 0xff) << 16) | ((b & 0xff) << 8) | (cByte & 0xff);
      for (var j = 0; j < count; j++) {
        encoded += CRYPT_B64.charAt(v & 0x3f);
        v >>>= 6;
      }
    }
    b64(final[0], final[6], final[12], 4);
    b64(final[1], final[7], final[13], 4);
    b64(final[2], final[8], final[14], 4);
    b64(final[3], final[9], final[15], 4);
    b64(final[4], final[10], final[5], 4);
    b64(0, 0, final[11], 2);
    return '$1$' + saltStr + '$' + encoded;
  }

  function timingSafeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= (a.charCodeAt(i) ^ b.charCodeAt(i));
    return diff === 0;
  }

  function verifyPassword(plain, hash) {
    if (!hash || hash.indexOf('$1$') !== 0) return false;
    var parts = hash.split('$');
    if (parts.length < 4) return false;
    return timingSafeEqual(md5crypt(plain, parts[2]), hash);
  }

  function randomString(length, alphabet) {
    var chars = alphabet || '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var out = '';
    var arr = new Uint32Array(length);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(arr);
      for (var i = 0; i < length; i++) out += chars.charAt(arr[i] % chars.length);
    } else {
      for (i = 0; i < length; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }

  // ---- base64 / JSON helpers ----------------------------------------------

  function utf8ToBase64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    var bin = atob(String(b64).replace(/\s/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function normalizePeople(people) {
    people = people || {};
    ['graduate', 'alumni', 'scholar'].forEach(function (b) {
      if (!Array.isArray(people[b])) people[b] = [];
    });
    return people;
  }

  function emptyUsers() {
    return { graduate: [], alumni: [], scholar: [] };
  }

  function bucketForType(type) {
    if (type === 'graduate-ms' || type === 'graduate-phd' || type === 'graduate') return 'graduate';
    if (type === 'alumni') return 'alumni';
    if (type === 'scholar') return 'scholar';
    return null;
  }

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  // ---- GitHub Contents API ------------------------------------------------

  function apiUrl(path) {
    var segments = String(path).split('/').map(encodeURIComponent).join('/');
    return 'https://api.github.com/repos/' + REPO_OWNER + '/' + REPO_NAME + '/contents/' + segments;
  }

  function ghRequest(method, path, body, params) {
    var headers = { 'Accept': 'application/vnd.github+json' };
    var token = getToken();
    if (token) headers['Authorization'] = 'token ' + token;
    if (method === 'GET') {
      // GitHub's API responses are cacheable for ~60s; a stale sha makes the next PUT fail.
      params = angular.extend({}, params, { t: Date.now() });
    }
    return $http({
      method: method,
      url: apiUrl(path),
      headers: headers,
      data: body,
      params: params
    }).then(function (resp) {
      return resp.data;
    }, function (resp) {
      var data = resp.data || {};
      var err = new Error(data.message ? ('GitHub: ' + data.message) : ('GitHub API error (' + resp.status + ')'));
      err.status = resp.status;
      throw err;
    });
  }

  function getFile(path, metaOnly) {
    return ghRequest('GET', path, null, { ref: BRANCH }).then(function (data) {
      if (Array.isArray(data)) {
        return { exists: true, directory: true, entries: data };
      }
      var text = null;
      if (data.content && data.encoding === 'base64') {
        text = base64ToUtf8(data.content);
      }
      if (text === null && !metaOnly && data.download_url) {
        return $http.get(data.download_url, { params: { t: Date.now() } }).then(function (resp) {
          return { exists: true, sha: data.sha, text: resp.data };
        });
      }
      if (text === null && metaOnly) {
        return { exists: true, sha: data.sha, text: null };
      }
      return { exists: true, sha: data.sha, text: text };
    }, function (err) {
      if (err.status === 404) return { exists: false, sha: null, text: null };
      throw err;
    });
  }

  function readJson(path) {
    return getFile(path, true).then(function (cur) {
      if (!cur.exists || cur.text === null) {
        throw new Error('Could not read ' + path);
      }
      try {
        return JSON.parse(cur.text);
      } catch (e) {
        throw new Error('Invalid JSON in ' + path + ': ' + e.message);
      }
    });
  }

  function writeText(path, textOrBase64, message, isBase64) {
    requireToken();
    var base64 = isBase64 ? textOrBase64 : utf8ToBase64(textOrBase64);
    var attempt = 0;
    function putWithFreshSha() {
      attempt++;
      return getFile(path, true).then(function (cur) {
        var body = { message: message, content: base64, branch: BRANCH };
        if (cur.exists && cur.sha) body.sha = cur.sha;
        return ghRequest('PUT', path, body);
      }).then(null, function (err) {
        if (err.status === 409 || err.status === 422) {
          if (attempt < 5) {
            return $q(function (resolve) { setTimeout(resolve, 800 * attempt); }).then(putWithFreshSha);
          }
          var conflict = new Error('GitHub: ' + path + ' changed on GitHub while saving. Please try again.');
          conflict.status = err.status;
          throw conflict;
        }
        throw err;
      });
    }
    return putWithFreshSha();
  }

  function writeJson(path, obj, message) {
    return writeText(path, JSON.stringify(obj, null, 4), message, false);
  }

  function deleteRemote(path, message) {
    if (!getToken()) return $q.when();
    return getFile(path, true).then(function (cur) {
      if (!cur.exists) return;
      return ghRequest('DELETE', path, { message: message, sha: cur.sha, branch: BRANCH });
    });
  }

  // ---- operations (ports of csel/php/*.php) -------------------------------

  function login(username, password) {
    return readJson(DATA_DIR + '/accounts.json').then(function (accounts) {
      var matched = null;
      for (var i = 0; i < accounts.length; i++) {
        if (verifyPassword(String(username) + String(password), accounts[i].hashed)) {
          matched = accounts[i];
          break;
        }
      }
      if (!matched) {
        return { found: false, account: null, common: {}, users: emptyUsers() };
      }
      var account = {
        id: matched.id,
        username: matched.username,
        email: matched.email,
        role: matched.role
      };
      if (matched.role === 'admin') {
        return readJson(DATA_DIR + '/people.json').then(function (people) {
          var common = {};
          for (var j = 0; j < accounts.length; j++) {
            if (accounts[j].role === 'common') {
              common = { id: accounts[j].id, username: accounts[j].username };
              break;
            }
          }
          return { found: true, account: account, common: common, users: normalizePeople(people) };
        });
      }
      return { found: true, account: account, common: {}, users: emptyUsers() };
    }).then(null, function (err) {
      notifyError(err);
      return {
        found: false,
        account: null,
        common: {},
        users: emptyUsers(),
        error: (err && err.message) ? err.message : 'Could not load accounts'
      };
    });
  }

  function updatePass(creds) {
    return guard({ updated: false, account: {}, error: 'Update failed' }, function () {
      requireToken();
      return readJson(DATA_DIR + '/accounts.json').then(function (accounts) {
        var id = creds && creds.id;
        var username = creds && creds.username;
        var found = false;
        var updatedAccount = null;
        for (var i = 0; i < accounts.length; i++) {
          var acc = accounts[i];
          if (acc.id == id && verifyPassword(String(acc.username) + String(creds.currentPassword), acc.hashed)) {
            found = true;
            acc.username = username;
            acc.hashed = md5crypt(String(username) + String(creds.newPassword), randomString(8));
            updatedAccount = {
              id: acc.id,
              username: acc.username,
              email: acc.email,
              role: acc.role
            };
            break;
          }
        }
        if (!found) {
          return { updated: false, account: {}, error: 'Incorrect Password!' };
        }
        return writeJson(DATA_DIR + '/accounts.json', accounts, 'Update account password').then(function () {
          return { updated: true, account: updatedAccount, error: '' };
        });
      });
    });
  }

  function register(formData) {
    return guard({}, function () {
      requireToken();
      var newUser = angular.copy(formData);
      delete newUser.searchInput;
      delete newUser.file;
      delete newUser.firstlast;
      return readJson(DATA_DIR + '/people.json').then(function (people) {
        people = normalizePeople(people);
        var email1 = String(newUser.email || '').toLowerCase();
        var email2 = String(newUser.email2 || '').toLowerCase();
        var dup = false;
        ['graduate', 'alumni', 'scholar'].forEach(function (b) {
          people[b].forEach(function (u) {
            if (!u) return;
            var ue1 = String(u.email || '').toLowerCase();
            var ue2 = String(u.email2 || '').toLowerCase();
            if (email1 && (email1 === ue1 || (ue2 && email1 === ue2))) dup = true;
            if (email2 && (email2 === ue1 || (ue2 && email2 === ue2))) dup = true;
          });
        });
        if (dup) return {};
        var bucket = bucketForType(newUser.type);
        if (!bucket) return { error: 'unknown type: ' + newUser.type };
        newUser.id = randomString(10);
        people[bucket].push(newUser);
        return writeJson(DATA_DIR + '/people.json', people,
          'Register ' + ((newUser.firstname || '') + ' ' + (newUser.lastname || '')).trim())
          .then(function () { return newUser; });
      });
    });
  }

  function updateStudent(studentData) {
    return guard({ updated: false }, function () {
      requireToken();
      if (!studentData || !studentData.id) return { updated: false, error: 'missing data' };
      var user = angular.copy(studentData);
      delete user.searchInput;
      delete user.file;
      var newBucket = bucketForType(user.type);
      if (!newBucket) return { updated: false, error: 'unknown type: ' + user.type };
      return readJson(DATA_DIR + '/people.json').then(function (people) {
        people = normalizePeople(people);
        var oldBucket = null, oldIndex = -1;
        ['graduate', 'alumni', 'scholar'].forEach(function (b) {
          if (oldBucket) return;
          for (var i = 0; i < people[b].length; i++) {
            if (people[b][i] && people[b][i].id == user.id) {
              oldBucket = b;
              oldIndex = i;
              break;
            }
          }
        });
        if (!oldBucket) return { updated: false };
        if (oldBucket === newBucket) {
          people[newBucket][oldIndex] = user;
        } else {
          people[oldBucket].splice(oldIndex, 1);
          people[newBucket].push(user);
        }
        return writeJson(DATA_DIR + '/people.json', people,
          'Update profile ' + ((user.firstname || '') + ' ' + (user.lastname || '')).trim())
          .then(function () { return { updated: true }; });
      });
    });
  }

  function updateSocial(studentData) {
    return guard({ updated: false }, function () {
      requireToken();
      var userId = studentData && studentData.id;
      return readJson(DATA_DIR + '/people.json').then(function (people) {
        people = normalizePeople(people);
        var found = false;
        ['graduate', 'alumni', 'scholar'].forEach(function (b) {
          people[b].forEach(function (u) {
            if (u && u.id == userId) {
              found = true;
              u.homepage = studentData.homepage;
              u.facebook = studentData.facebook;
              u.linkedin = studentData.linkedin;
            }
          });
        });
        if (!found) return { updated: false };
        return writeJson(DATA_DIR + '/people.json', people, 'Update social links')
          .then(function () { return { updated: true }; });
      });
    });
  }

  function searchUser(search) {
    return guard([], function () {
      search = String(search || '').toLowerCase();
      return readJson(DATA_DIR + '/people.json').then(function (people) {
        people = normalizePeople(people);
        var out = [];
        var seen = {};
        ['graduate', 'alumni', 'scholar'].forEach(function (b) {
          people[b].forEach(function (user) {
            if (!user) return;
            if (user.id && seen[user.id]) return;
            var matched = false;
            String(user.firstname || '').toLowerCase().split(' ').forEach(function (t) {
              if (t && t === search) matched = true;
            });
            String(user.lastname || '').toLowerCase().split(' ').forEach(function (t) {
              if (t && t === search) matched = true;
            });
            var fullName = (String(user.firstname || '') + ' ' + String(user.lastname || '')).toLowerCase();
            [fullName, user.email, user.email2].forEach(function (c) {
              if (c && String(c).toLowerCase() === search) matched = true;
            });
            if (matched) {
              out.push(user);
              if (user.id) seen[user.id] = true;
            }
          });
        });
        return out;
      });
    });
  }

  function deleteUser(userId, type) {
    return guard({ found: false }, function () {
      requireToken();
      return readJson(DATA_DIR + '/people.json').then(function (people) {
        people = normalizePeople(people);
        var found = false;
        var avatarToDelete = null;
        ['graduate', 'alumni', 'scholar'].forEach(function (b) {
          if (found) return;
          for (var i = 0; i < people[b].length; i++) {
            var u = people[b][i];
            if (u && u.id == userId) {
              found = true;
              if (u.avatar && u.avatar !== 'images/noimage.png' && u.avatar !== 'data/images/noimage.png') {
                avatarToDelete = 'csel/' + String(u.avatar).replace(/^\.?\//, '');
              }
              people[b].splice(i, 1);
              break;
            }
          }
        });
        if (!found) return { found: false };
        return writeJson(DATA_DIR + '/people.json', people, 'Delete user').then(function () {
          if (!avatarToDelete) return;
          return deleteRemote(avatarToDelete, 'Delete avatar').then(function () {}, function () {});
        }).then(function () { return { found: true }; });
      });
    });
  }

  function updateData(file, data) {
    return guard({ updated: false }, function () {
      requireToken();
      if (!/^[A-Za-z0-9_-]+$/.test(file)) throw new Error('Invalid file name');
      return writeJson(DATA_DIR + '/' + file + '.json', data, 'Update ' + file)
        .then(function () { return { updated: true }; });
    });
  }

  function backupData(file) {
    return guard({ backup: false }, function () {
      requireToken();
      if (!/^[A-Za-z0-9_-]+$/.test(file)) throw new Error('Invalid file name');
      return getFile(DATA_DIR + '/' + file + '.json').then(function (cur) {
        if (!cur.exists) throw new Error('Data file not found: ' + file);
        return writeText(DATA_DIR + '/backup/' + file + '.bak.json', cur.text, 'Backup ' + file)
          .then(function () { return { backup: true }; });
      });
    });
  }

  function revertData(file) {
    return guard({ revert: false }, function () {
      requireToken();
      if (!/^[A-Za-z0-9_-]+$/.test(file)) throw new Error('Invalid file name');
      return getFile(DATA_DIR + '/backup/' + file + '.bak.json').then(function (cur) {
        if (!cur.exists) throw new Error('No backup found for ' + file);
        return writeText(DATA_DIR + '/' + file + '.json', cur.text, 'Revert ' + file)
          .then(function () { return { revert: true }; });
      });
    });
  }

  function readFileAsDataUrl(file) {
    return $q(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('Could not read the selected file')); };
      reader.readAsDataURL(file);
    });
  }

  function changeAvatar(file, userId, type, onProgress) {
    return guard({ uploaded: false, user: {} }, function () {
      requireToken();
      if (!file) throw new Error('No file selected');
      var progress = function (p) { if (onProgress) onProgress(p); };
      return readFileAsDataUrl(file).then(function (dataUrl) {
        progress(10);
        var comma = dataUrl.indexOf(',');
        var base64 = dataUrl.substring(comma + 1);
        var mime = dataUrl.substring(5, comma).split(';')[0];
        var ext = (file.name && file.name.lastIndexOf('.') >= 0)
          ? file.name.substring(file.name.lastIndexOf('.') + 1)
          : (mime.split('/')[1] || 'png');
        return readJson(DATA_DIR + '/people.json').then(function (people) {
          people = normalizePeople(people);
          var buckets = ['graduate', 'alumni', 'scholar'];
          var foundUser = null;
          for (var bi = 0; bi < buckets.length && !foundUser; bi++) {
            var arr = people[buckets[bi]];
            for (var i = 0; i < arr.length; i++) {
              if (arr[i] && arr[i].id == userId) { foundUser = arr[i]; break; }
            }
          }
          if (!foundUser) throw new Error('User not found');
          progress(25);
          var now = new Date();
          var stamp = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate()) +
            '-' + pad2(now.getHours()) + '-' + pad2(now.getMinutes()) + '-' + pad2(now.getSeconds());
          var baseName = String(foundUser.firstname || '').replace(/\s+/g, '') +
            String(foundUser.lastname || '').replace(/\s+/g, '');
          var newName = baseName + '-' + stamp + '.' + ext;
          var oldAvatar = foundUser.avatar;
          return writeText(DATA_DIR + '/images/' + newName, base64,
            'Upload avatar for ' + baseName, true).then(function () {
            progress(75);
            foundUser.avatar = 'data/images/' + newName;
            return writeJson(DATA_DIR + '/people.json', people,
              'Update avatar for ' + baseName).then(function () {
              if (oldAvatar && oldAvatar !== 'images/noimage.png' &&
                oldAvatar !== 'data/images/noimage.png' && oldAvatar !== foundUser.avatar) {
                var oldPath = 'csel/' + String(oldAvatar).replace(/^\.?\//, '');
                return deleteRemote(oldPath, 'Delete old avatar').then(function () {}, function () {});
              }
            }).then(function () {
              progress(100);
              return { uploaded: true, user: foundUser };
            });
          });
        });
      });
    });
  }

  function sendEmail(account, emailInfo, selected) {
    return guard({ sent: false }, function () {
      var subject = emailInfo.subject || '';
      var body = emailInfo.body || '';
      var recipients = [];
      var namedRecipients = [];
      if (emailInfo.test) {
        recipients = [emailInfo.test];
      } else if (selected && selected.length) {
        selected.forEach(function (u) {
          if (u.email) { recipients.push(u.email); namedRecipients.push(u); }
          if (u.email2) { recipients.push(u.email2); namedRecipients.push(u); }
        });
      }
      recipients = recipients.filter(function (v, i, a) { return v && a.indexOf(v) === i; });
      if (!recipients.length) {
        return { sent: false, error: 'No recipients' };
      }
      if (namedRecipients.length === 1) {
        var u = namedRecipients[0];
        body = body.replace(/\[\*FIRST-NAME\*\]/g, u.firstname || '')
          .replace(/\[\*LAST-NAME\*\]/g, u.lastname || '');
      }
      var primary = recipients[0];
      var bcc = recipients.slice(1).join(',');
      var link = 'mailto:' + encodeURIComponent(primary) +
        '?subject=' + encodeURIComponent(subject) +
        '&body=' + encodeURIComponent(body) +
        (bcc ? '&bcc=' + encodeURIComponent(bcc) : '');
      var a = document.createElement('a');
      a.href = link;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      var receivingEmail = emailInfo.receivingEmail;
      var finish = function () { return { sent: true, email: receivingEmail }; };
      if (account && account.role === 'admin' && receivingEmail && getToken()) {
        return readJson(DATA_DIR + '/accounts.json').then(function (accounts) {
          var changed = false;
          accounts.forEach(function (acc) {
            if (acc.id == account.id && acc.role === 'admin' && acc.email !== receivingEmail) {
              acc.email = receivingEmail;
              changed = true;
            }
          });
          if (!changed) return;
          return writeJson(DATA_DIR + '/accounts.json', accounts, 'Update admin email')
            .then(function () {}, function () {});
        }).then(finish, finish);
      }
      return finish();
    });
  }

  function loadScriptOnce(url) {
    if (window.JSZip) return $q.when();
    return $q(function (resolve, reject) {
      var existing = document.querySelector('script[data-csel-lib="jszip"]');
      if (existing) {
        existing.addEventListener('load', function () { resolve(); });
        existing.addEventListener('error', function () { reject(new Error('Could not load ZIP library')); });
        return;
      }
      var script = document.createElement('script');
      script.src = url;
      script.setAttribute('data-csel-lib', 'jszip');
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error('Could not load ZIP library')); };
      document.head.appendChild(script);
    });
  }

  function downloadData(account) {
    return guard({ download: false }, function () {
      if (!account || account.role !== 'admin') {
        return { download: false, error: 'permission denied' };
      }
      return loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js')
        .then(function () {
          if (!window.JSZip) throw new Error('Could not load ZIP library');
          return ghRequest('GET', DATA_DIR, null, { ref: BRANCH }).then(function (entries) {
            if (!Array.isArray(entries)) entries = [];
            var jsonFiles = entries.filter(function (e) {
              return e.type === 'file' && /\.json$/i.test(e.name);
            });
            var backupDir = entries.filter(function (e) {
              return e.type === 'dir' && e.name === 'backup';
            })[0];
            var backupPromise = backupDir
              ? ghRequest('GET', backupDir.path, null, { ref: BRANCH }).then(function (list) {
                return Array.isArray(list) ? list.filter(function (e) {
                  return e.type === 'file' && /\.json$/i.test(e.name);
                }) : [];
              }, function () { return []; })
              : $q.when([]);
            return $q.all([
              $q.all(jsonFiles.map(function (e) {
                return getFile(e.path, true).then(function (f) {
                  return { name: e.name, content: f.text || '' };
                });
              })),
              backupPromise.then(function (list) {
                return $q.all(list.map(function (e) {
                  return getFile(e.path, true).then(function (f) {
                    return { name: 'backup/' + e.name, content: f.text || '' };
                  });
                }));
              })
            ]).then(function (results) {
              var zip = new window.JSZip();
              results[0].concat(results[1]).forEach(function (item) {
                zip.file(item.name, item.content);
              });
              return zip.generateAsync({ type: 'blob' });
            });
          }).then(function (blob) {
            var now = new Date();
            var dateStr = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
            var fname = 'data/data-' + dateStr + '.zip';
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = 'data-' + dateStr + '.zip';
            a.style.display = 'none';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
            return { download: true, file: fname };
          });
        });
    });
  }

  function readData(file) {
    return $q.when().then(function () {
      requireToken();
      if (!/^[A-Za-z0-9_-]+$/.test(file)) throw new Error('Invalid file name');
      return readJson(DATA_DIR + '/' + file + '.json');
    });
  }

  return {
    getToken: getToken,
    setToken: setToken,
    clearToken: clearToken,
    readData: readData,
    login: login,
    register: register,
    updatePass: updatePass,
    updateStudent: updateStudent,
    updateSocial: updateSocial,
    searchUser: searchUser,
    deleteUser: deleteUser,
    updateData: updateData,
    backupData: backupData,
    revertData: revertData,
    changeAvatar: changeAvatar,
    sendEmail: sendEmail,
    downloadData: downloadData,
    // exposed for local verification
    md5crypt: md5crypt,
    verifyPassword: verifyPassword
  };
};

angular.module('csel')
  .factory('CselBackend', ['$http', '$q', '$mdDialog', cselBackend]);

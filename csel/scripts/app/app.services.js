'use strict';

var appServices = function ($rootScope, $http, $q, CselBackend) {
  function getStaticJson(file) {
    return $http.get($rootScope.baseURL + 'data/' + file + '?t=' + Date.now())
      .then(function (response) {
        return response.data;
      }, function (response) {
        return response.data;
      });
  }

  function getJson(file) {
    // Logged-in editors read straight from the GitHub API so a just-saved change is
    // visible immediately instead of waiting for the Pages CDN to pick it up.
    if (CselBackend.getToken()) {
      return CselBackend.readData(file.replace(/\.json$/, ''))
        .then(null, function () { return getStaticJson(file); });
    }
    return getStaticJson(file);
  }

  return {
    getHomeData: function () {
      return getJson('homeData.json');
    },
    getPeopleData: function () {
      return getJson('people.json');
    },
    getResearchData: function () {
      return getJson('researchData.json');
    },
    getGrantAcData: function () {
      return getJson('grantActivities.json');
    },
    getPubData: function () {
      return getJson('publicationData.json');
    },
    getToken: function () {
      return CselBackend.getToken();
    },
    setToken: function (token) {
      return CselBackend.setToken(token);
    },
    clearToken: function () {
      return CselBackend.clearToken();
    },
    deleteUser: function (userId, type) {
      return CselBackend.deleteUser(userId, type);
    },
    getSearchUser: function (searchInput) {
      return CselBackend.searchUser(searchInput);
    },
    login: function (username, password) {
      return CselBackend.login(username, password);
    },
    register: function (formData) {
      return CselBackend.register(formData);
    },
    updatePass: function (credentials) {
      return CselBackend.updatePass(credentials);
    },
    resetPass: function (email) {
      return $q.when({ updated: false, error: 'Password reset by email is not available on the static site.' });
    },
    updateStudent: function (studentData) {
      return CselBackend.updateStudent(studentData);
    },
    updateSocial: function (studentData) {
      return CselBackend.updateSocial(studentData);
    },
    updateData: function (file, data) {
      return CselBackend.updateData(file, data);
    },
    backupData: function (file) {
      return CselBackend.backupData(file);
    },
    revertData: function (file) {
      return CselBackend.revertData(file);
    },
    changeAvatar: function (file, userId, type, onProgress) {
      return CselBackend.changeAvatar(file, userId, type, onProgress);
    },
    sendEmail: function (account, email, selected) {
      return CselBackend.sendEmail(account, email, selected);
    },
    downloadData: function (account) {
      return CselBackend.downloadData(account);
    }
  }
};

angular.module('csel')
  .factory('AppServices', [
    '$rootScope',
    '$http',
    '$q',
    'CselBackend',
    appServices]);
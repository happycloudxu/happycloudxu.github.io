/* Application boot: build renderers, draw the saved exam, start ticking. */
(function(){
  "use strict";
  var RC = window.RoomClockApp;
  RC.buildDigits();
  RC.buildGallery();
  RC.renderExam();
  RC.tick();
  setInterval(function(){ RC.tick(true); }, 250);
  RC.showBar();
})();

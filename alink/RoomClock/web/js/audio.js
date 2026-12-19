/* Optional alert tones. No audio is created until the user enables sound. */
(function(){
  "use strict";
  var RC = window.RoomClockApp;
  var $ = RC.$;

  var audioContext = null;
  function enableAudio(){
    if(!RC.state.sound && !$("sound").checked) return;
    try {
      if(!audioContext) audioContext = new AudioContext();
      if(audioContext.state === "suspended") audioContext.resume().catch(function(){ RC.toast("Sound is unavailable."); });
    } catch(e){ RC.toast("Sound is unavailable."); }
  }
  document.addEventListener("pointerdown", enableAudio);
  document.addEventListener("keydown", enableAudio);
  function playCue(){
    if(!audioContext || audioContext.state !== "running") return;
    var tone = audioContext.createOscillator(), volume = audioContext.createGain();
    var start = audioContext.currentTime;
    tone.frequency.value = 660;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(.13, start + .02);
    volume.gain.exponentialRampToValueAtTime(.001, start + .8);
    tone.connect(volume).connect(audioContext.destination);
    tone.start(start);
    tone.stop(start + .85);
  }
  RC.enableAudio = enableAudio;
  RC.playCue = playCue;
})();

/* Fullscreen bridge, control lock, and exam extension menu. */
(function(){
  "use strict";
  var RC = window.RoomClockApp;
  var $ = RC.$, els = RC.els;

  function postShell(message){
    try {
      if(window.chrome && window.chrome.webview && window.chrome.webview.postMessage){
        window.chrome.webview.postMessage(message);
        return true;
      }
    } catch(e){}
    return false;
  }
  RC.postShell = postShell;

  function fsElement(){ return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function hasShell(){ return !!(window.chrome && window.chrome.webview && window.chrome.webview.postMessage); }
  /* When the window is fullscreen without a fullscreen element, the shell owns the exit. */
  var shellFullscreen = false;
  function fsFallback(on){
    if(hasShell()){
      if(postShell(on ? "fullscreen:enter" : "fullscreen:exit")) return true;
    }
    return false;
  }
  /* The single full-screen toggle used by the button, F and F11. Returns true
     when the request was handled, by the browser or by the shell. */
  function toggleFS(){
    if(RC.isLocked()) return true;
    var el = document.documentElement;
    if(!fsElement()){
      if(shellFullscreen) return fsFallback(false);
      var req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
      if(req){
        try{
          var p = req.call(el);
          if(p && p.catch) p.catch(function(){ if(!fsFallback(true)) RC.toast("Full screen was blocked by the browser."); });
          return true;
        }catch(e){ if(fsFallback(true)) return true; }
        RC.toast("Full screen isn't available here.");
        return false;
      }
      if(fsFallback(true)) return true;
      RC.toast("Full screen isn't available in this browser.");
      return false;
    }
    var exit = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
    if(exit){ try{ var q = exit.call(document); if(q && q.catch) q.catch(function(){}); }catch(e){} }
    return true;
  }
  function syncFS(){
    els.fsLabel.textContent = (fsElement() || shellFullscreen) ? "Exit full screen" : "Full screen";
  }
  /* the shell drives the same toggle from F11, and keeps the label honest when
     it has to fall back to its own borderless window */
  window.roomclockToggleFullscreen = toggleFS;
  window.roomclockSetFullscreenLabel = function(on){
    shellFullscreen = on;
    syncFS();
  };
  els.fsBtn.addEventListener("click", toggleFS);
  document.addEventListener("fullscreenchange", syncFS);
  document.addEventListener("webkitfullscreenchange", syncFS);

  var locked = false;
  function setLockedState(on, silent){
    locked = on === true;
    document.body.classList.toggle("locked", locked);
    $("lockBtn").textContent = locked ? "Unlock" : "Lock";
    $("lockBtn").setAttribute("aria-pressed", String(locked));
    [els.setupBtn, els.fsBtn, $("extendBtn")].concat(RC.fmtBtns).forEach(function(button){
      button.disabled = locked;
    });
    if(locked) closeExtensions();
    if(RC.showBar) RC.showBar();
    if(!silent) RC.toast(locked ? "Controls locked. Press Shift+L to unlock." : "Controls unlocked");
  }
  RC.isLocked = function(){ return locked; };
  RC.setLockedState = function(on, silent){
    setLockedState(on, silent);
    postShell(locked ? "state:lock:1" : "state:lock:0");
  };
  /* Called by the shell after a WebView2 recovery/reload to reapply the page
     lock that was active before the failure. */
  window.roomclockSetLocked = function(on){ RC.setLockedState(on === true, true); };
  $("lockBtn").addEventListener("click", function(){ RC.setLockedState(!locked, false); });

  function closeExtensions(){
    if(!$("extendMenu").hidden && RC.showBar) RC.showBar();
    $("extendMenu").hidden = true;
    $("extendBtn").setAttribute("aria-expanded", "false");
  }
  RC.closeExtensions = closeExtensions;
  $("extendBtn").addEventListener("click", function(){
    if(locked || !$("extendMenu").hidden){ closeExtensions(); return; }
    $("extendMenu").hidden = false;
    $("extendBtn").setAttribute("aria-expanded", "true");
    $("extendMenu").querySelector("button").focus();
  });
  document.addEventListener("click", function(event){
    if(!$("extensions").contains(event.target)) closeExtensions();
  });
  $("extensions").addEventListener("focusout", function(event){
    if(!$("extensions").contains(event.relatedTarget)) closeExtensions();
  });

  function extendExam(minutes){
    closeExtensions();
    if(locked) return;
    var win = RC.examWindow(), now = Date.now();
    if(!win || win.start === null || now < win.start || now >= win.end){
      RC.toast("Only an exam in progress can be extended.");
      return;
    }
    var target = win.end + minutes * 60000;
    var next = RC.endTarget(RC.state.date, RC.state.time, target);
    if(!next){ RC.toast("This end time falls in a repeated hour. Choose another extension."); return; }
    try {
      if(JSON.stringify(RC.readSettings()) !== JSON.stringify(RC.state)){
        RC.refreshSettings();
        RC.toast("Exam updated elsewhere. Check the new end time and try again.");
        return;
      }
      /* An extension that moves the end onto a different calendar date than
         automatic midnight rollover would pick must survive later edits. */
      var implied = RC.implicitEndDate(RC.state.date, RC.state.time, next.end);
      var manual = RC.state.endDateManual === true || next.endDate !== implied;
      var updated = Object.assign({}, RC.state,
        {end: next.end, endDate: next.endDate, endDateManual: manual});
      localStorage.setItem(RC.KEY, JSON.stringify(updated));
      RC.state = updated;
    } catch(e){ RC.toast("Could not save the extension. Check local storage."); return; }
    RC.renderExam();
    RC.tick();
    RC.toast("Added " + minutes + " minutes. Ends at " + RC.fmtTime(new Date(RC.examWindow().end)));
  }
  $("extendMenu").querySelectorAll("button").forEach(function(button){
    button.addEventListener("click", function(){ extendExam(Number(button.dataset.minutes)); });
  });
})();

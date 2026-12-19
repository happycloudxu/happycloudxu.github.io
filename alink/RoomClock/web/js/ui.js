/* Panels, exam setup form, keyboard shortcuts, and auto-hiding toolbar. */
(function(){
  "use strict";
  var RC = window.RoomClockApp;
  var $ = RC.$, els = RC.els, fields = RC.fields, T = RC.T;
  var hmToMin = RC.hmToMin, minToHM = RC.minToHM;

  /* the free-text box is only meaningful while "Custom" is selected */
  function updateKindCount(){
    $("kindCount").textContent = fields.kindOther.value.length + " / 60";
  }
  function syncKindOther(){
    var custom = fields.kind.value === "custom";
    fields.kindOther.hidden = !custom;
    $("kindCount").hidden = !custom;
    updateKindCount();
    return custom;
  }
  fields.kindOther.addEventListener("input", updateKindCount);
  fields.kind.addEventListener("change", function(){
    if (syncKindOther()) fields.kindOther.focus();
  });

  /* ---------- panels: exam details, help, about ---------- */
  var PANELS = { exam: els.sheet, help: $("helpSheet"), about: $("aboutSheet") };
  RC.openPanelName = null;
  var openPanelTrigger = null;
  function anyPanelOpen(){ return RC.openPanelName !== null; }
  RC.anyPanelOpen = anyPanelOpen;
  function focusables(root){
    return [].slice.call(root.querySelectorAll("input,select,button")).filter(function(el){
      /* a control hidden by [hidden] must not take a Tab stop */
      return !el.disabled && el.type !== "hidden" && el.getClientRects().length > 0;
    });
  }
  function showPanel(name, trigger){
    RC.closeExtensions();
    var el = PANELS[name];
    if(!el) return;
    RC.openPanelName = name;
    openPanelTrigger = trigger || null;
    el.classList.add("open");
    els.scrim.classList.add("open");
    var first = focusables(el)[0];
    if(first) setTimeout(function(){ if(RC.openPanelName === name) first.focus(); }, 30);
  }
  function closePanel(restoreFocus){
    var closed = RC.openPanelName;
    if(!closed) return;
    for(var key in PANELS) if(PANELS[key]) PANELS[key].classList.remove("open");
    els.scrim.classList.remove("open");
    RC.openPanelName = null;
    /* an unsaved colour/dial preview is discarded when the exam panel closes */
    if(closed === "exam"){
      if(RC.getDraftBase() !== null) RC.refreshSettings();
      RC.setDraftBase(null);
    }
    var back = openPanelTrigger;
    openPanelTrigger = null;
    if(restoreFocus !== false && back) back.focus();
  }
  var presetMinutes = null;
  var endDateManual = false;
  function markPreset(minutes){
    presetMinutes = minutes;
    $("presets").querySelectorAll("button").forEach(function(button){
      button.setAttribute("aria-pressed", String(Number(button.dataset.minutes) === minutes));
    });
  }
  function syncEndDate(){
    if(endDateManual) return;
    fields.endDate.value = RC.implicitEndDate(fields.date.value, fields.time.value, fields.end.value);
  }
  function updateEnd(){
    if(!presetMinutes){ syncEndDate(); return; }
    var start = hmToMin(fields.time.value);
    if(start === null){ fields.end.value = ""; syncEndDate(); return; }
    var instant = T.resolve(fields.date.value, fields.time.value);
    if(instant === null){
      fields.end.value = minToHM(start + presetMinutes);
      syncEndDate();
      showErr("");
      return;
    }
    var target = RC.endTarget(fields.date.value, fields.time.value, instant + presetMinutes * 60000);
    if(!target){
      fields.end.value = "";
      showErr("The preset ends in a repeated hour. Pick a different end time.");
      return;
    }
    fields.end.value = target.end;
    fields.endDate.value = target.endDate;
    endDateManual = false;
    showErr("");
  }
  $("presets").querySelectorAll("button").forEach(function(button){
    button.addEventListener("click", function(){
      markPreset(Number(button.dataset.minutes));
      endDateManual = false;
      updateEnd();
      if(!fields.time.value) fields.time.focus();
    });
  });
  ["input", "change"].forEach(function(event){
    fields.date.addEventListener(event, updateEnd);
    fields.time.addEventListener(event, updateEnd);
    fields.end.addEventListener(event, function(){ markPreset(null); syncEndDate(); });
    fields.endDate.addEventListener(event, function(){ markPreset(null); endDateManual = true; });
  });

  function openSheet(){
    var s = RC.state;
    RC.setDraftBase(JSON.stringify(s));
    fields.name.value = s.name||"";
    fields.kind.value = RC.KINDS[s.kind] ? s.kind : "final";
    fields.kindOther.value = s.kindText || "";
    syncKindOther();
    fields.date.value = s.date||"";
    fields.time.value = s.time||"";
    $("warn").value = s.warn;
    $("critical").value = s.critical;
    $("sound").checked = s.sound;
    $("keepAwake").checked = s.keepAwake === true;
    fields.end.value = s.end;
    var implied = RC.implicitEndDate(fields.date.value, fields.time.value, fields.end.value);
    fields.endDate.value = s.endDate || implied;
    endDateManual = typeof s.endDateManual === "boolean"
      ? s.endDateManual
      : !!(s.endDate && implied && s.endDate !== implied);
    if(s.end){
      markPreset(null);
    } else {
      markPreset(180);
      endDateManual = false;
      updateEnd();
    }
    fields.room.value = s.room||"";
    RC.pendingTheme = s.theme;
    RC.applyTheme(RC.pendingTheme);
    RC.pendingMotion = s.motion;
    RC.applyMotion(RC.pendingMotion);
    RC.pendingDial = s.dial;
    RC.applyDial(RC.pendingDial);
    RC.pendingFace = s.face;
    RC.applyFace(RC.pendingFace);
    RC.errBox.textContent = ""; RC.errBox.classList.remove("on");
    showPanel("exam", els.setupBtn);
  }
  function closeSheet(restoreFocus){ closePanel(restoreFocus); }
  RC.closeSheet = closeSheet;
  function showErr(msg){
    if(!msg){ RC.errBox.textContent = ""; RC.errBox.classList.remove("on"); return; }
    RC.errBox.textContent = msg; RC.errBox.classList.add("on");
  }
  function save(){
    showErr("");
    var dateV    = fields.date.value;
    var endDateV = fields.endDate.value;
    var startV   = fields.time.value;
    var endV     = fields.end.value;
    var s = hmToMin(startV), e = hmToMin(endV);
    if(!RC.isDateStr(dateV) || !RC.isDateStr(endDateV) || s === null || e === null){
      showErr("Please enter the start date, the end date, the start time and the end time."); return;
    }
    if(endDateV < dateV){
      showErr("The end date cannot be before the start date."); return;
    }
    if(endDateV === dateV && e <= s){
      showErr("The end date and time must be after the start date and time."); return;
    }
    /* daylight saving can skip a local time entirely; such a window is refused
       instead of silently sliding to a neighbouring hour */
    var win = T.examWindow(dateV, startV, endV, endDateV);
    if(win.startIssue === "nonexistent"){
      showErr("The clocks skip " + startV + " on " + dateV + " in this time zone (daylight saving). Please pick another start time.");
      return;
    }
    if(win.endIssue === "nonexistent"){
      showErr("The clocks skip " + endV + " on " + win.endDate + " in this time zone (daylight saving). Please pick another end time.");
      return;
    }
    if(win.startIssue || win.endIssue){
      showErr("The end date and time must be after the start date and time."); return;
    }
    var warn = $("warn").valueAsNumber, critical = $("critical").valueAsNumber;
    if(!$("warn").validity.valid || !$("critical").validity.valid || warn <= critical){
      showErr("Use whole minutes from 1 to 1,439. Amber must be higher than red.");
      return;
    }
    var nextState = Object.assign({}, RC.state, {
      warn: warn, critical: critical, sound: $("sound").checked,
      keepAwake: $("keepAwake").checked === true,
      name: fields.name.value.trim().slice(0, 200),
      kind: RC.KINDS[fields.kind.value] ? fields.kind.value : "final",
      kindText: fields.kind.value === "custom" ? fields.kindOther.value.trim().slice(0, 60) : "",
      date: dateV,
      endDate: endDateV,
      endDateManual: endDateManual === true,
      time: startV,
      end: endV,
      room: fields.room.value.trim().slice(0, 200),
      theme: RC.pendingTheme,
      motion: RC.MOTIONS[RC.pendingMotion] ? RC.pendingMotion : RC.DEFAULT_EXAM.motion,
      dial: RC.DIALS[RC.pendingDial] ? RC.pendingDial : RC.DEFAULT_EXAM.dial,
      face: RC.faceOrder.indexOf(RC.pendingFace) >= 0 ? RC.pendingFace : RC.DEFAULT_EXAM.face
    });
    delete nextState.dur;
    try {
      if(JSON.stringify(RC.readSettings()) !== RC.getDraftBase()){
        showErr("Settings changed in another window. Cancel and reopen Exam details to load the latest settings.");
        return;
      }
      localStorage.setItem(RC.KEY, JSON.stringify(nextState));
    } catch(e) {
      showErr("RoomClock couldn't save the exam details. Check that local storage is available and try again.");
      return;
    }
    RC.setDraftBase(null);
    RC.state = nextState;
    if(RC.state.sound) RC.enableAudio();
    closeSheet(); RC.renderExam(); RC.tick();
  }
  RC.openSheet = openSheet;
  RC.save = save;
  els.setupBtn.addEventListener("click", openSheet);
  els.helpBtn.addEventListener("click", function(){ showPanel("help", els.helpBtn); });
  els.aboutBtn.addEventListener("click", function(){ showPanel("about", els.aboutBtn); });
  $("cancelBtn").addEventListener("click", function(){ closeSheet(); });
  $("saveBtn").addEventListener("click", save);
  $("helpClose").addEventListener("click", function(){ closePanel(); });
  $("aboutClose").addEventListener("click", function(){ closePanel(); });
  els.scrim.addEventListener("click", function(){ closeSheet(); });
  /* Enter in the date field advances to the time field instead of saving */
  fields.date.addEventListener("keydown", function(e){
    if(e.key === "Enter"){
      e.preventDefault();
      e.stopPropagation();
      fields.time.focus();
    }
  });
  function trapFocusIn(el, isExam){
    el.addEventListener("keydown", function(e){
      if(e.key === "Enter" && isExam){
        /* Save/Enter inside a text field submits; on a button, let the button act */
        var tag = (e.target && e.target.tagName) || "";
        if(tag !== "INPUT") return;
        e.preventDefault();
        save();
        return;
      }
      if(e.key !== "Tab") return;
      var f = focusables(el);
      if(!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if(e.shiftKey){
        if(e.target === first || !el.contains(e.target)){ e.preventDefault(); last.focus(); }
      } else if(e.target === last){
        e.preventDefault(); first.focus();
      }
    });
  }
  trapFocusIn(els.sheet, true);
  trapFocusIn(PANELS.help, false);
  trapFocusIn(PANELS.about, false);

  /* ---------- keys + auto-hiding chrome ---------- */
  var hideTimer = null;
  /* A keyboard user inside the toolbar keeps it visible: auto-hide would remove
     the focused controls from view and can drop keyboard navigation context. */
  function barHasKeyboardFocus(){
    var active = document.activeElement;
    return !!(active && active !== document.body && els.bar.contains(active));
  }
  function showBar(){
    els.bar.classList.remove("hidden");
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function(){
      var modalOpen = anyPanelOpen() || !$("extendMenu").hidden;
      if(!modalOpen && !barHasKeyboardFocus()) els.bar.classList.add("hidden");
    }, 3500);
  }
  RC.showBar = showBar;
  els.bar.addEventListener("focusin", showBar);
  els.bar.addEventListener("focusout", function(event){
    if(!els.bar.contains(event.relatedTarget)) showBar();
  });
  document.addEventListener("mousemove", showBar);
  document.addEventListener("touchstart", showBar, {passive:true});
  document.addEventListener("keydown", function(e){
    var ae = document.activeElement;
    var tag = (ae && ae.tagName) || "";
    var inField = /^(INPUT|TEXTAREA|SELECT)$/.test(tag);
    var sheetOpen = anyPanelOpen();
    if(e.key === "Escape" && !$("extendMenu").hidden){
      e.preventDefault();
      RC.closeExtensions();
      $("extendBtn").focus();
      return;
    }
    if(e.key === "Escape"){
      if(sheetOpen){ e.preventDefault(); closeSheet(); }
      return;
    }
    if(inField) return;
    if(e.ctrlKey || e.metaKey || e.altKey) return;
    var k = (e.key || "").toLowerCase();
    if(!k) return;
    if(e.repeat){
      if(k === "f11") e.preventDefault();
      return;
    }
    if(k === "l" && e.shiftKey && !sheetOpen){
      e.preventDefault();
      RC.setLockedState(!RC.isLocked(), false);
      return;
    }
    if(RC.isLocked()){
      if(["f","f11","s","t","a","c"].includes(k)) e.preventDefault();
      return;
    }
    if(k === "f" || e.key === "F11"){ e.preventDefault(); window.roomclockToggleFullscreen(); }
    else if(k === "s"){ if(sheetOpen) return; e.preventDefault(); openSheet(); }
    /* while the panel is open, T/A/C must not silently change saved settings */
    else if(sheetOpen){ return; }
    else if(k === "t"){ e.preventDefault(); RC.savePreference({h24: !RC.state.h24}); }
    else if(k === "a"){ e.preventDefault(); RC.savePreference({dial: RC.state.dial === "analog" ? "digital" : "analog"}); }
    else if(k === "c"){
      e.preventDefault();
      var idx = RC.faceOrder.indexOf(RC.state.face);
      RC.savePreference({face: RC.faceOrder[(idx + 1) % RC.faceOrder.length], dial: "analog"});
    }
    else return;
    showBar();
  });
})();

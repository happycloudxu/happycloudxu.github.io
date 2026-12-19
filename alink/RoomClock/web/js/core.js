/* Settings, saved-state compatibility, and shared UI references. */
(function(){
  "use strict";
  var RC = window.RoomClockApp = window.RoomClockApp || {};

  var KEY = "exam-clock.v2";
  var KINDS = {
    quiz:    "Quiz",
    midterm: "Midterm exam",
    final:   "Final exam",
    custom:  "Custom"
  };
  var DEFAULT_EXAM = {
    name: "",
    kind: "final",
    kindText: "",         // free-text label when kind is "custom"
    date: "",             // YYYY-MM-DD start date
    time: "",             // HH:MM start
    end:  "",             // HH:MM end
    endDate: "",          // YYYY-MM-DD end date; empty derives today or the next day
    endDateManual: false, // true when endDate was explicitly chosen or extended past an implicit rollover
    room: "",
    warn: 15, critical: 5, sound: false,
    keepAwake: true,      // prevent automatic sleep and display timeout during an active exam
    theme: "aurora",
    h24: false,           // false = 12-hour clock, true = 24-hour clock
    motion: "slide",      // "slide" = digits roll, "static" = plain text swap
    dial: "analog",      // "digital" = digit cards, "analog" = sweeping clock face
    face: "classic"       // initial analog face
  };
  var MOTIONS = { static: 1, slide: 1 };
  var DIALS = { digital: 1, analog: 1 };
  var THEMES = ["aurora","ocean","emerald","violet","sunset","crimson","slate"];

  RC.KEY = KEY;
  RC.KINDS = KINDS;
  RC.DEFAULT_EXAM = DEFAULT_EXAM;
  RC.MOTIONS = MOTIONS;
  RC.DIALS = DIALS;
  RC.THEMES = THEMES;

  /* wall-clock helpers live in the time-core block so the tests can reuse them */
  var T = window.RoomClockTime;
  var pad = T.pad, isDateStr = T.isDateStr, isTimeStr = T.isTimeStr;
  var hmToMin = T.hmToMin, minToHM = T.minToHM;
  RC.T = T;
  RC.pad = pad;
  /* End date the setup form derives when the user has not picked one:
     an end time earlier than the start time belongs to the next day. */
  RC.implicitEndDate = function(date, time, end){
    if(!isDateStr(date) || !isTimeStr(time) || !isTimeStr(end)) return "";
    return hmToMin(end) < hmToMin(time) ? T.nextDay(date) : date;
  };
  /* Resolve an absolute end instant to the date and HH:MM fields that represent
     it, or null when it falls in the second occurrence of a repeated hour. */
  RC.endTarget = function(date, time, target){
    var end = new Date(target);
    var endDate = end.getFullYear() + "-" + pad(end.getMonth() + 1) + "-" + pad(end.getDate());
    var value = pad(end.getHours()) + ":" + pad(end.getMinutes());
    return T.examWindow(date, time, value, endDate).end === target
      ? { endDate: endDate, end: value } : null;
  };
  RC.endAt = function(date, time, target){
    var resolved = RC.endTarget(date, time, target);
    return resolved ? resolved.end : null;
  };
  RC.isDateStr = isDateStr;
  RC.isTimeStr = isTimeStr;
  RC.hmToMin = hmToMin;
  RC.minToHM = minToHM;

  function readSettings(){
    var state = Object.assign({}, DEFAULT_EXAM);
    var hasExplicitEndDateManual = false;
    var raw = localStorage.getItem(KEY);
    if (raw) {
      var saved;
      try { saved = JSON.parse(raw) || {}; } catch(e){ return state; }
      if (typeof saved === "object" && !Array.isArray(saved)) {
        state = Object.assign(state, saved);
        hasExplicitEndDateManual = typeof saved.endDateManual === "boolean";
      }
      if (!KINDS[state.kind]) state.kind = DEFAULT_EXAM.kind;
      if (typeof state.kindText !== "string") state.kindText = DEFAULT_EXAM.kindText;
      if (THEMES.indexOf(state.theme) < 0) state.theme = DEFAULT_EXAM.theme;
      if(!Number.isInteger(state.warn) || !Number.isInteger(state.critical) ||
         state.warn > 1439 || state.critical > 1438 || state.critical < 1 || state.warn <= state.critical){
        state.warn = DEFAULT_EXAM.warn;
        state.critical = DEFAULT_EXAM.critical;
      }
      state.sound = state.sound === true;
      /* Added in 1.4.0: older saves have no keepAwake property and default on
         like a new exam; an explicitly saved false is preserved. */
      if (typeof state.keepAwake !== "boolean") state.keepAwake = DEFAULT_EXAM.keepAwake;
      if (typeof state.h24 !== "boolean") state.h24 = DEFAULT_EXAM.h24;
      if (faceOrder.indexOf(state.face) < 0) state.face = DEFAULT_EXAM.face;
      if (!MOTIONS[state.motion]) state.motion = DEFAULT_EXAM.motion;
      if (!DIALS[state.dial]) state.dial = DEFAULT_EXAM.dial;
      /* older saves stored a duration in minutes instead of an end time */
      if (!saved.end && saved.dur){
        var sMin = isTimeStr(state.time) ? hmToMin(state.time) : null, dMin = parseFloat(saved.dur);
        if (sMin !== null && isFinite(dMin) && dMin > 0) state.end = minToHM(sMin + Math.round(dMin));
      }
      delete state.dur;
    }
    /* never trust persisted strings: wrong types or malformed dates/times are dropped */
    if (typeof state.name !== "string") state.name = "";
    if (typeof state.room !== "string") state.room = "";
    state.name = state.name.slice(0, 200);
    state.room = state.room.slice(0, 200);
    if (!isDateStr(state.date)) state.date = "";
    if (!isTimeStr(state.time)) state.time = "";
    if (!isTimeStr(state.end)) state.end = "";
    if (!isDateStr(state.endDate) || !isDateStr(state.date) || state.endDate < state.date) {
      state.endDate = "";
    }
    if (!state.endDate) {
      state.endDateManual = false;
    } else if (!hasExplicitEndDateManual) {
      /* Legacy saves predate the explicit flag. Infer a manual date only when it
         differs from automatic midnight rollover; new saves keep the chosen flag
         even when a manual date happens to equal the implied date. */
      var implied = RC.implicitEndDate(state.date, state.time, state.end);
      state.endDateManual = !!(implied && state.endDate !== implied);
    } else {
      state.endDateManual = state.endDateManual === true;
    }
    if (state.keepAwake !== true) state.keepAwake = false;
    return state;
  }
  RC.readSettings = readSettings;

  var faceBtns = [].slice.call(document.querySelectorAll("#fFace .segBtn"));
  var faceOrder = faceBtns.map(function(button){ return button.getAttribute("data-face"); });
  RC.faceBtns = faceBtns;
  RC.faceOrder = faceOrder;

  var state;
  try { state = readSettings(); }
  catch(e){ state = Object.assign({}, DEFAULT_EXAM); }
  RC.state = state;

  var draftBase = null;
  RC.getDraftBase = function(){ return draftBase; };
  RC.setDraftBase = function(value){ draftBase = value; };

  function refreshSettings(){
    try { RC.state = readSettings(); } catch(e){ RC.toast("Using current settings. Storage is unavailable."); }
    RC.renderExam();
    RC.tick();
  }
  RC.refreshSettings = refreshSettings;

  window.addEventListener("storage", function(event){
    if(event.key !== KEY && event.key !== null) return;
    if(RC.openPanelName !== "exam") refreshSettings();
  });

  function savePreference(changes){
    try {
      var latest = readSettings();
      Object.assign(latest, changes);
      localStorage.setItem(KEY, JSON.stringify(latest));
      RC.state = latest;
    } catch(e){
      RC.toast("Could not save the display setting. Check local storage.");
      return;
    }
    RC.renderExam();
    RC.tick();
  }
  RC.savePreference = savePreference;

  var $ = function(id){ return document.getElementById(id); };
  RC.$ = $;
  var els = {
    tag:$("tag"), tagText:$("tagText"), name:$("examName"), when:$("whenLine"), kindChip:$("kindChip"),
    h:$("h"), m:$("m"), s:$("s"), count:$("count"), meridiem:$("meridiem"), capLabel:$("capLabel"),
    empty:$("emptyMsg"),
    sheet:$("sheet"), scrim:$("scrim"), fsBtn:$("fsBtn"), fsLabel:$("fsLabel"),
    helpBtn:$("helpBtn"), aboutBtn:$("aboutBtn"),
    bar:$("bar"), setupBtn:$("setupBtn"), fmtSeg:$("fmtSeg"), analog:$("analog"), handH:$("handH"), handM:$("handM"), handS:$("handS"), secTail:document.querySelector(".analog .secTail"),
    remain:$("remain"), remainText:$("remainText"), track:$("track"), fill:$("fill"),
    remainLab:$("remainLab"), remainVal:$("remainVal"), unitS:$("unitS"),
    srClock:$("srClock"), srStatus:$("srStatus")
  };
  RC.els = els;
  var fields = { name:$("fName"), kind:$("fKind"), kindOther:$("fKindOther"), date:$("fDate"),
                 endDate:$("fEndDate"), time:$("fTime"), end:$("fEnd"), room:$("fRoom") };
  RC.fields = fields;
  RC.errBox = $("fErr");

  /* The shell injects window.ROOMCLOCK_VERSION from the exe's assembly version;
     the literal below is the fallback for index.html opened on its own. The
     version is shown only here in About and in the window caption. */
  var APP_VERSION = (typeof window.ROOMCLOCK_VERSION === "string" && window.ROOMCLOCK_VERSION)
    ? window.ROOMCLOCK_VERSION : "1.4.1";
  RC.APP_VERSION = APP_VERSION;
  (function showVersion(){
    var marks = document.querySelectorAll("[data-version]");
    for (var i = 0; i < marks.length; i++) marks[i].textContent = "v" + APP_VERSION;
  })();

  var toastTimer = null;
  function toast(msg){
    var t = $("toast");
    if(!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ t.classList.remove("show"); }, 2800);
  }
  RC.toast = toast;

  var tzCache = { key:null, text:"" };
  /* "EST (UTC-05:00)" for whatever zone this machine is in, DST-aware. */
  function tzLabel(d){
    var key = Math.floor(d.getTime()/60000);
    if (tzCache.key === key) return tzCache.text;
    var text = "";
    try {
      var pick = function(style){
        var parts = new Intl.DateTimeFormat(undefined,{timeZoneName:style}).formatToParts(d);
        for (var i=0;i<parts.length;i++) if (parts[i].type === "timeZoneName") return parts[i].value;
        return "";
      };
      var mins = -d.getTimezoneOffset();
      var sign = mins < 0 ? "\u2212" : "+";
      var a = Math.abs(mins);
      var off = "UTC" + sign + pad(Math.floor(a/60)) + ":" + pad(a%60);
      var name = pick("short") || pick("long");
      text = name ? (name + " (" + off + ")") : off;
    } catch(e){
      var m2 = -d.getTimezoneOffset();
      text = "UTC" + (m2<0?"\u2212":"+") + pad(Math.floor(Math.abs(m2)/60)) + ":" + pad(Math.abs(m2)%60);
    }
    tzCache.key = key; tzCache.text = text;
    return text;
  }
  RC.tzLabel = tzLabel;

  function kindLabel(){
    if (RC.state.kind === "custom"){
      var own = (RC.state.kindText || "").trim();
      return own ? own.slice(0, 60) : KINDS.custom;
    }
    return KINDS[RC.state.kind] || KINDS.final;
  }
  RC.kindLabel = kindLabel;
})();

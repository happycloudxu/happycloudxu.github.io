/* Exam window, countdown, alert cues, and the keep-awake request to the shell. */
(function(){
  "use strict";
  var RC = window.RoomClockApp;
  var $ = RC.$, els = RC.els, T = RC.T, pad = RC.pad;

  function examWindow(){
    var s = RC.state;
    if(!RC.isDateStr(s.date) || !RC.isTimeStr(s.time)) return null;
    if(!RC.isTimeStr(s.end)) return null;
    return T.examWindow(s.date, s.time, s.end, s.endDate || "");
  }
  RC.examWindow = examWindow;

  /* ---------- keep-awake bridge ----------
     The page only states intent; Windows only holds the power request while an
     exam is live and the user opted in. Delivery and native confirmation are
     tracked separately so a failed postMessage or failed Windows call is never
     mistaken for an applied power state. Transient delivery failures retry a
     bounded number of times with backoff, and an acknowledgement from the
     shell confirms the native transition. */
  var KEEP_AWAKE_BACKOFF = [250, 500, 1000, 2000];
  var KEEP_AWAKE_ACK_TIMEOUT = 8000;
  var KEEP_AWAKE_RECOVERY_BACKOFF = [5000, 10000, 20000, 30000];
  var kaDesired = false;
  var kaStarted = false;
  var kaDelivered = null;
  var kaApplied = null;
  var kaSeq = 0;
  var kaPendingSeq = 0;
  var kaRetries = 0;
  var kaRetryTimer = null;
  var kaAckTimer = null;
  var kaRecoveryTimer = null;
  var kaRecoveryAttempts = 0;
  var kaFailed = false;
  var kaListenerTarget = null;

  function keepAwakeWebview(){
    return (window.chrome && window.chrome.webview) ? window.chrome.webview : null;
  }
  function clearKeepAwakeRetryTimer(){
    if(kaRetryTimer === null) return;
    window.clearTimeout(kaRetryTimer);
    kaRetryTimer = null;
  }
  function clearKeepAwakeAckTimer(){
    if(kaAckTimer === null) return;
    window.clearTimeout(kaAckTimer);
    kaAckTimer = null;
  }
  function clearKeepAwakeRecoveryTimer(){
    if(kaRecoveryTimer === null) return;
    window.clearTimeout(kaRecoveryTimer);
    kaRecoveryTimer = null;
  }
  function scheduleKeepAwakeRecovery(){
    if(kaRecoveryTimer !== null) return;
    if(!kaStarted || kaDesired === kaApplied) return;
    var index = Math.min(kaRecoveryAttempts, KEEP_AWAKE_RECOVERY_BACKOFF.length - 1);
    kaRecoveryAttempts++;
    kaRecoveryTimer = window.setTimeout(function(){
      kaRecoveryTimer = null;
      if(!kaStarted || kaDesired === kaApplied) return;
      if(kaPendingSeq !== 0) return;
      requestKeepAwake(kaDesired, true, true, true);
    }, KEEP_AWAKE_RECOVERY_BACKOFF[index]);
  }
  function keepAwakeAckListener(event){
    var data = event && event.data;
    if(typeof data !== "string") return;
    var m = /^power:keep-awake:ack:(\d+):(true|false):(ok|failed)$/.exec(data);
    if(!m) return;
    var seq = parseInt(m[1], 10);
    if(seq !== kaSeq || seq !== kaPendingSeq) return;
    var wanted = m[2] === "true";
    if(wanted !== kaDesired) return;
    clearKeepAwakeAckTimer();
    kaPendingSeq = 0;
    kaDelivered = wanted;
    if(m[3] === "ok"){
      clearKeepAwakeRecoveryTimer();
      kaRecoveryAttempts = 0;
      kaApplied = wanted;
      kaFailed = false;
    } else {
      kaFailed = true;
      scheduleKeepAwakeRecovery();
    }
  }
  function ensureKeepAwakeListener(){
    var wv = keepAwakeWebview();
    if(!wv || kaListenerTarget === wv) return;
    if(typeof wv.addEventListener !== "function") return;
    try {
      wv.addEventListener("message", keepAwakeAckListener);
      kaListenerTarget = wv;
    } catch(e){}
  }
  function sendKeepAwake(seq, allowRetry, allowRecovery){
    if(seq !== kaSeq || kaPendingSeq !== seq) return;
    var wv = keepAwakeWebview();
    if(!wv || typeof wv.postMessage !== "function"){
      /* The bridge can appear after an early script tick; retry slowly instead
         of reporting the transition as delivered or dropping it silently. */
      kaPendingSeq = 0;
      clearKeepAwakeRetryTimer();
      clearKeepAwakeAckTimer();
      kaRetries = 0;
      kaFailed = true;
      if(allowRecovery !== false) scheduleKeepAwakeRecovery();
      return;
    }
    try {
      wv.postMessage("power:keep-awake:" + (kaDesired ? "true" : "false") + ":" + seq);
      kaDelivered = kaDesired;
      kaRetries = 0;
      clearKeepAwakeAckTimer();
      kaAckTimer = window.setTimeout(function(){
        kaAckTimer = null;
        if(seq !== kaSeq || kaPendingSeq !== seq) return;
        kaPendingSeq = 0;
        kaFailed = true;
        scheduleKeepAwakeRecovery();
      }, KEEP_AWAKE_ACK_TIMEOUT);
      return;
    } catch(e){}
    if(!allowRetry || kaRetries >= KEEP_AWAKE_BACKOFF.length){
      kaPendingSeq = 0;
      kaRetries = 0;
      kaFailed = true;
      if(allowRecovery !== false) scheduleKeepAwakeRecovery();
      return;
    }
    var delay = KEEP_AWAKE_BACKOFF[kaRetries++];
    kaRetryTimer = window.setTimeout(function(){
      kaRetryTimer = null;
      sendKeepAwake(seq, true, allowRecovery);
    }, delay);
  }
  function requestKeepAwake(wanted, force, allowRetry, allowRecovery){
    wanted = wanted === true;
    if(kaStarted && kaDesired === wanted && !force) return;
    var stateChanged = !kaStarted || kaDesired !== wanted;
    clearKeepAwakeRetryTimer();
    clearKeepAwakeAckTimer();
    if(stateChanged){
      clearKeepAwakeRecoveryTimer();
      kaRecoveryAttempts = 0;
    }
    kaDesired = wanted;
    kaStarted = true;
    kaSeq++;
    kaPendingSeq = kaSeq;
    kaRetries = 0;
    kaFailed = false;
    ensureKeepAwakeListener();
    sendKeepAwake(kaSeq, allowRetry !== false, allowRecovery);
  }
  function syncKeepAwake(active){
    requestKeepAwake(active === true && RC.state.keepAwake === true, false, true, true);
  }
  RC.syncKeepAwake = syncKeepAwake;
  RC.keepAwakeState = function(){
    var wv = keepAwakeWebview();
    return { desired:kaDesired, delivered:kaDelivered, applied:kaApplied,
      pending:kaPendingSeq, retries:kaRetries, failed:kaFailed,
      retryPending:kaRetryTimer !== null, ackPending:kaAckTimer !== null,
      recoveryPending:kaRecoveryTimer !== null,
      recoveryAttempts:kaRecoveryAttempts,
      listenerAttached:kaListenerTarget !== null && kaListenerTarget === wv };
  };
  window.addEventListener("pagehide", function(){ requestKeepAwake(false, true, false, false); });
  window.addEventListener("beforeunload", function(){ requestKeepAwake(false, true, false, false); });

  /* ---------- warning tracker ----------
     Each threshold is tracked independently for the current exam window, so a
     threshold crossed while the machine was suspended is still announced on
     resume and never repeats on later ticks. A single tick that crosses several
     thresholds plays one chime rather than overlapping tones. A
     new/cleared/extended window starts a fresh tracker; thresholds already in
     the past at that moment are marked as handled silently so opening or
     extending an exam does not replay them. */
  var cue = null;
  function resetCue(){ cue = null; }
  RC.resetCue = resetCue;

  function checkCue(win, nowMs){
    var identity = win.start + "/" + win.end;
    if (!cue || cue.identity !== identity) cue = { identity:identity };

    // A changed threshold gets a new deadline. Leave the other deadlines
    // alone, and silently skip any already past when first configured.
    var play = false;
    function checkDeadline(key, minutes){
      var at = win.end - minutes * 60000;
      var entry = cue[key];
      if (!entry || entry.at !== at){
        cue[key] = { at:at, handled:at < win.start || at <= nowMs };
      } else if (!entry.handled && nowMs >= at){
        entry.handled = true;
        play = true;
      }
    }
    checkDeadline("warn", RC.state.warn);
    checkDeadline("critical", RC.state.critical);
    checkDeadline("done", 0);
    if (play && RC.state.sound) RC.playCue();
  }
  RC.checkCue = checkCue;

  /* drop every state class so an unset or invalid exam cannot leave a stale
     colour, pulse, or hidden progress track behind */
  function clearExamState(){
    $("extensions").hidden = true;
    RC.closeExtensions();
    resetCue();
    lastAnnounce = null;
    if (els.srStatus.textContent) els.srStatus.textContent = "";
    syncKeepAwake(false);
    [els.count, els.analog, els.remain].forEach(function(el){
      el.classList.remove("live","done","urgent");
    });
    els.remain.classList.remove("critical");
    els.track.classList.remove("hide");
  }
  RC.clearExamState = clearExamState;

  function renderExam(){
    var win = examWindow();
    RC.applyTheme(RC.state.theme);
    RC.applyMotion(RC.state.motion);
    RC.applyDial(RC.state.dial);
    RC.applyFace(RC.state.face);
    RC.applyFmt();
    var name = (RC.state.name||"").trim();
    var fallback = RC.kindLabel();
    els.kindChip.textContent = fallback;
    /* no course name yet: let the type chip carry the title instead of repeating it */
    els.name.textContent = name;
    els.name.style.display = name ? "" : "none";
    document.title = (name || fallback) + " \u00b7 RoomClock";

    if(!win || win.start === null || win.end === null || win.endIssue){
      var invalidMsg = "";
      if(win){
        var issue = win.startIssue || win.endIssue;
        if(issue === "nonexistent"){
          invalidMsg = "This start or end time does not exist in the local time zone (daylight saving skips it). Open Setup and pick another time.";
        } else if(issue === "before"){
          invalidMsg = "The end date is before the start date. Open Setup and pick another end date.";
        } else if(issue === "order"){
          invalidMsg = "The end date and time must be after the start date and time. Open Setup and pick another end time.";
        } else if(issue === "date"){
          invalidMsg = "The saved start or end date is not valid. Open Setup and choose valid dates.";
        } else if(issue === "time"){
          invalidMsg = "The saved start or end time is not valid. Open Setup and pick another time.";
        } else {
          invalidMsg = "The exam details are not valid. Open Setup and check the date and time.";
        }
      }
      var invalid = !!invalidMsg;
      els.tag.className="tag";
      els.tagText.textContent = invalid ? "Time not valid" : "Not set";
      document.title = name ? name + " \u00b7 RoomClock" : "RoomClock";
      els.when.textContent = invalid ? invalidMsg : "\u00a0";
      els.empty.style.display = invalid ? "none" : "block";
      RC.showCountdown(false);
      clearExamState();
      return;
    }
    els.empty.style.display="none";
    RC.showCountdown(true);
    var dur = win.dur, start=new Date(win.start), end=new Date(win.end);
    /* built with DOM nodes so a room name can never inject markup */
    els.when.textContent = "";
    function addGroup(label, value){
      var g = document.createElement("span");
      g.className = "wgrp";
      var icon = document.createElementNS("http://www.w3.org/2000/svg","svg");
      icon.setAttribute("viewBox","0 0 24 24");
      icon.setAttribute("aria-hidden","true");
      var path = document.createElementNS(icon.namespaceURI,"path");
      path.setAttribute("d",label);
      icon.appendChild(path);
      g.appendChild(icon);
      var b = document.createElement("b");
      b.textContent = value;
      g.appendChild(b);
      els.when.appendChild(g);
    }
    function addSep(){
      var s = document.createElement("span");
      s.className = "wsep";
      s.textContent = "\u00a0\u00b7\u00a0";
      els.when.appendChild(s);
    }
    var daySpan = T.daysBetween(RC.state.date, win.endDate);
    var daySuffix = daySpan > 0 ? " (+" + daySpan + (daySpan === 1 ? " day" : " days") + ")" : "";
    var groups = [
      ["M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4",RC.fmtDate(start)],
      ["M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 6v6l4 2",RC.fmtTime(start)+(dur>0?" \u2013 "+RC.fmtTime(end)+daySuffix:"")]
    ];
    if(RC.state.room.trim()) groups.push(["M12 22S4 14 4 10a8 8 0 1 1 16 0c0 4-8 12-8 12 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",RC.state.room.trim()]);
    groups.forEach(function(g, i){
      if(i) addSep();
      addGroup(g[0], g[1]);
    });
    /* a new exam must re-announce even if it lands on the same minute key */
    lastAnnounce = null;
  }
  RC.renderExam = renderExam;

  function humanize(ms){
    var sec = Math.max(0, Math.floor(ms/1000));
    var d = Math.floor(sec/86400); sec -= d*86400;
    var h = Math.floor(sec/3600);  sec -= h*3600;
    var m = Math.floor(sec/60);    sec -= m*60;
    var out = [];
    if(d) out.push(d + (d===1?" day":" days"));
    if(h || d) out.push(h + "h");
    if(m || h || d) out.push(pad(m) + "m");
    out.push(pad(sec) + "s");
    return out.join(" ");
  }
  /* total length in words - zero parts are dropped, so 180 min reads "3 hours" */
  function durationLabel(ms){
    var min = Math.round(ms/60000);
    var d = Math.floor(min/1440); min -= d*1440;
    var h = Math.floor(min/60), m = min%60;
    function unit(n, one, many){ return n + " " + (n === 1 ? one : many); }
    var out = [];
    if(d) out.push(unit(d, "day",   "days"));
    if(h) out.push(unit(h, "hour",  "hours"));
    if(m) out.push(unit(m, "minute","minutes"));
    return out.length ? out.join(" ") : "0 minutes";
  }

  RC.durationLabel = durationLabel;
  var lastTick, lastSecond = null, lastAnnounce = null;
  function write(id, value){
    var el = document.getElementById(id);
    if(el.textContent !== value) el.textContent = value;
  }
  function drawRemaining(ms){
    var seconds = Math.max(0, Math.floor(ms/1000));
    var days = Math.floor(seconds/86400);
    seconds -= days*86400;
    var hours = Math.floor(seconds/3600);
    var showDays = days > 0;
    var dayUnit = document.getElementById("dayUnit");
    var daySep = document.getElementById("daySep");
    if(dayUnit) dayUnit.hidden = !showDays;
    if(daySep) daySep.hidden = !showDays;
    var digits = Math.max(showDays ? String(days).length : 0, String(hours).length);
    var extra = Math.max(0, digits - 2) + (showDays ? 1 : 0);
    els.remainVal.style.setProperty("--extra", extra);
    write("rd", showDays ? String(days) : "");
    write("rh",pad(hours));
    write("rm",pad(Math.floor(seconds/60)%60));
    write("rs",pad(seconds%60));
  }
  function tick(scheduled){
    var now = new Date();

    var second = Math.floor(now.getTime()/1000);
    if(scheduled && second === lastTick) return;
    lastTick = second;

    /* ---- the big display is the clock itself: local time, 12-hour ---- */
    var h24 = now.getHours(), h12 = h24 % 12; if(h12 === 0) h12 = 12;
    var secStr = pad(now.getSeconds());
    RC.setClockDigits((RC.state.h24 ? pad(h24) : pad(h12)) + pad(now.getMinutes()) + secStr);

    els.meridiem.textContent = (h24 < 12 ? "AM" : "PM");
    els.meridiem.style.display = RC.state.h24 ? "none" : "";
    var tz = RC.tzLabel(now);
    write("wall",(RC.state.h24 ? pad(h24) : h12)+":"+pad(now.getMinutes())+":"+secStr+
      (RC.state.h24 ? "" : h24<12 ? " AM" : " PM"));
    document.getElementById("wall").dataset.zone = tz.split(" (")[0];
    els.capLabel.textContent = tz ? ("Local time \u00b7 " + tz) : "Local time";
    /* one soft pulse on the seconds card each time the value changes */
    if(lastSecond !== null && lastSecond !== secStr){
      els.unitS.classList.remove("tick");
      void els.unitS.offsetWidth;
      els.unitS.classList.add("tick");
    }
    lastSecond = secStr;

    /* screen readers: the visual digits are aria-hidden, so mirror them as text.
       24-hour mode drops AM/PM, 12-hour mode keeps it. */
    els.srClock.textContent = T.srText(now, RC.state.h24) + " local time";

    /* Measure from the START of the second the clock is showing.
       Using now.getTime() (with milliseconds) made the countdown floor one
       second early, so clock seconds + remaining seconds summed to 59. */
    var nowMs = Math.floor(now.getTime()/1000)*1000;

    var win = examWindow();
    if(!win || win.start === null || win.end === null || win.endIssue){
      RC.showCountdown(false);
      clearExamState();
      return;
    }
    var st = win.start, dur = win.dur;
    var diff = st - nowMs;
    var live=false, done=false;

    if(diff > 0){
      els.tag.className="tag before"; els.tagText.textContent="Upcoming";
    } else if(dur>0 && nowMs < st+dur){
      live=true; diff = (st+dur) - nowMs;
      els.tag.className="tag live"; els.tagText.textContent="In progress";
    } else {
      done=true; diff = nowMs - (st + (dur>0?dur:0));
      els.tag.className="tag done"; els.tagText.textContent="Finished";
    }
    $("extensions").hidden = !live;
    if(!live) RC.closeExtensions();
    checkCue(win, nowMs);
    syncKeepAwake(live);
    /* the remaining-time line mirrors the clock's state so its colours follow */
    [els.count, els.analog, els.remain].forEach(function(el){
      el.classList.toggle("live", live);
      el.classList.toggle("done", done);
      /* Warnings apply only during an active exam. */
      el.classList.toggle("urgent", live && diff <= RC.state.warn * 60000);
    });

    /* progress through the exam window */
    var elapsed = nowMs - st;
    var pct = dur>0 ? Math.min(100, Math.max(0, (elapsed/dur)*100)) : (elapsed>=0?100:0);
    els.fill.style.width = pct.toFixed(2) + "%";
    els.track.classList.toggle("hide", !(dur>0));

    els.remain.classList.toggle("critical",live && diff <= RC.state.critical * 60000);

    if(!done) drawRemaining(diff);
    write("remainLab",live?"Time remaining":done?"Exam finished":"Starts in");
    write("elapsed",live?Math.floor(pct)+"% elapsed":done?"Ended "+humanize(diff)+" ago":"");
    write("total",dur>0?durationLabel(dur)+" total":"");

    /* announce only on state changes or whole-minute steps, never every second */
    var phase = live ? "live" : (done ? "done" : "before");
    var minuteKey = done ? phase : phase + ":" + Math.floor(diff/60000);
    if(minuteKey !== lastAnnounce){
      lastAnnounce = minuteKey;
      els.srStatus.textContent = done
        ? els.tagText.textContent + ". Ended " + humanize(diff) + " ago."
        : els.tagText.textContent + ". " + humanize(diff) + (live ? " remaining." : " until start.");
    }
  }
  RC.tick = tick;
})();

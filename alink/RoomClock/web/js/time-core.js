/* ===== time-core begin =====================================================
   Wall-clock resolution shared by the schedule line, the countdown and the
   progress bar, plus the screen-reader time string. It touches no DOM and no
   app state so tests\time.test.js can evaluate this block on its own.
   Local times that daylight saving makes irregular follow one policy:
     - a time the clock skips (spring forward, e.g. 02:30 on 2026-03-08 in
       America/New_York) never happens, so it resolves to null and the setup
       form rejects it with an error;
     - a time the clock repeats (fall back, e.g. 01:30 on 2026-11-01 in
       America/New_York) happens twice, so it resolves to the earlier of the
       two instants (the one still on daylight time). That keeps the answer
       deterministic instead of depending on the engine's rollover rules.
   ===== */
var RoomClockTime = (function () {
  "use strict";
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  var TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  var HOUR = 3600000;
  /* offsets sampled around the wall clock, so both sides of a transition are seen */
  var PROBES = [0, -6, 6, -12, 12, -18, 18, -24, 24];

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function isDateStr(v) {
    if (typeof v !== "string" || !DATE_RE.test(v)) return false;
    var y = +v.slice(0, 4), mo = +v.slice(5, 7), d = +v.slice(8, 10);
    var probe = new Date(Date.UTC(y, mo - 1, d));   /* rejects rollovers such as 02-31 */
    return probe.getUTCFullYear() === y && probe.getUTCMonth() === mo - 1 && probe.getUTCDate() === d;
  }
  function isTimeStr(v) { return typeof v === "string" && TIME_RE.test(v); }
  function hmToMin(t) {
    if (!isTimeStr(t)) return null;
    return parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10);
  }
  function minToHM(min) {
    min = ((Math.round(min) % 1440) + 1440) % 1440;
    return pad(Math.floor(min / 60)) + ":" + pad(min % 60);
  }
  /* local offset from UTC, in ms, at one instant */
  function offsetAt(ms) {
    var t = new Date(ms);
    return Date.UTC(t.getFullYear(), t.getMonth(), t.getDate(),
                    t.getHours(), t.getMinutes(), t.getSeconds()) - (ms - t.getMilliseconds());
  }
  /* every instant whose local wall clock reads y-mo-d h:mi; usually exactly one */
  function instantsFor(y, mo, d, h, mi) {
    var wall = Date.UTC(y, mo - 1, d, h, mi, 0, 0);
    var seen = {}, hits = [], i, ms;
    for (i = 0; i < PROBES.length; i++) {
      ms = wall - offsetAt(wall + PROBES[i] * HOUR);
      if (seen[ms]) continue;
      seen[ms] = 1;
      if (offsetAt(ms) === wall - ms) hits.push(ms);
    }
    hits.sort(function (a, b) { return a - b; });
    return hits;
  }
  /* null when the clock skips that wall time; the earlier instant when it repeats */
  function localToMs(y, mo, d, h, mi) {
    var hits = instantsFor(y, mo, d, h, mi);
    return hits.length ? hits[0] : null;
  }
  function resolve(dateStr, timeStr) {
    if (!isDateStr(dateStr) || !isTimeStr(timeStr)) return null;
    return localToMs(+dateStr.slice(0, 4), +dateStr.slice(5, 7), +dateStr.slice(8, 10),
                     +timeStr.slice(0, 2), +timeStr.slice(3, 5));
  }
  function nextDay(dateStr) {
    var d = new Date(Date.UTC(+dateStr.slice(0, 4), +dateStr.slice(5, 7) - 1, +dateStr.slice(8, 10) + 1));
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }
  /* whole calendar days from one YYYY-MM-DD date to another */
  function daysBetween(fromStr, toStr) {
    if (!isDateStr(fromStr) || !isDateStr(toStr)) return 0;
    var from = Date.UTC(+fromStr.slice(0, 4), +fromStr.slice(5, 7) - 1, +fromStr.slice(8, 10));
    var to = Date.UTC(+toStr.slice(0, 4), +toStr.slice(5, 7) - 1, +toStr.slice(8, 10));
    return Math.round((to - from) / 86400000);
  }
  /* Resolve an exam to real instants: start/end are epoch ms and dur is the
     true elapsed time, so 01:30-03:30 on a spring-forward day is 60 minutes.
     An explicit endDate supports exams that run across several calendar days.
     Without one, an end time earlier than the start time moves to the next
     calendar day (the legacy behaviour for saved settings). */
  function examWindow(dateStr, startStr, endStr, endDateStr) {
    var out = { start: null, end: null, dur: 0, endDate: dateStr,
                overnight: false, startIssue: null, endIssue: null };
    if (!isDateStr(dateStr)) { out.startIssue = "date"; return out; }
    if (!isTimeStr(startStr)) { out.startIssue = "time"; return out; }
    if (!isTimeStr(endStr)) { out.endIssue = "time"; return out; }
    var explicitEnd = typeof endDateStr === "string" && endDateStr !== "";
    if (explicitEnd && !isDateStr(endDateStr)) { out.endIssue = "date"; return out; }
    if (explicitEnd && endDateStr < dateStr) {
      out.endIssue = "before"; out.endDate = endDateStr; return out;
    }
    var start = resolve(dateStr, startStr);
    if (start === null) { out.startIssue = "nonexistent"; return out; }
    var endDate = explicitEnd ? endDateStr :
      (hmToMin(endStr) < hmToMin(startStr) ? nextDay(dateStr) : dateStr);
    if (explicitEnd && endDate === dateStr && hmToMin(endStr) <= hmToMin(startStr)) {
      out.endIssue = "order"; out.endDate = endDate; return out;
    }
    var overnight = endDate !== dateStr;
    var end = resolve(endDate, endStr);
    if (end === null) {
      out.endIssue = "nonexistent"; out.endDate = endDate; out.overnight = overnight;
      return out;
    }
    out.start = start; out.end = end; out.endDate = endDate; out.overnight = overnight;
    out.dur = Math.max(0, end - start);
    return out;
  }
  /* 24-hour mode drops AM/PM, 12-hour mode keeps it */
  function srText(date, h24) {
    var h = date.getHours(), m = pad(date.getMinutes()), s = pad(date.getSeconds());
    if (h24) return pad(h) + ":" + m + ":" + s;
    var hh = h % 12; if (hh === 0) hh = 12;
    return pad(hh) + ":" + m + ":" + s + " " + (h < 12 ? "AM" : "PM");
  }
  return { pad: pad, isDateStr: isDateStr, isTimeStr: isTimeStr, hmToMin: hmToMin,
           minToHM: minToHM, offsetAt: offsetAt, instantsFor: instantsFor,
           localToMs: localToMs, resolve: resolve, nextDay: nextDay,
           daysBetween: daysBetween, examWindow: examWindow, srText: srText };
})();
if (typeof window !== "undefined") window.RoomClockTime = RoomClockTime;
/* ===== time-core end ===== */

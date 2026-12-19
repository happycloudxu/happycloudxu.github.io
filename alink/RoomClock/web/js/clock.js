/* Clock rendering: themes, sliding digits, analog faces, dial and format choices. */
(function(){
  "use strict";
  var RC = window.RoomClockApp;
  var $ = RC.$, els = RC.els;
  var pad = RC.pad;

  /* ---------- colour scheme ---------- */
  RC.pendingTheme = RC.state.theme;
  var swatchBtns = [].slice.call(document.querySelectorAll("#fTheme .sw"));
  function applyTheme(name){
    if (RC.THEMES.indexOf(name) < 0) name = RC.DEFAULT_EXAM.theme;
    document.body.setAttribute("data-theme", name);
    swatchBtns.forEach(function(b){
      b.setAttribute("aria-pressed", b.getAttribute("data-theme") === name ? "true" : "false");
    });
  }
  RC.applyTheme = applyTheme;
  swatchBtns.forEach(function(b){
    b.addEventListener("click", function(){
      RC.pendingTheme = b.getAttribute("data-theme");
      applyTheme(RC.pendingTheme);          // live preview behind the panel
    });
  });

  /* ---------- sliding digits ---------- */
  var digitStrips = [], lastDigit = [null,null,null,null,null,null], wrapTimers = [];
  function buildDigits(){
    var strip = "";
    for (var d = 0; d <= 10; d++) strip += "<i>" + (d % 10) + "</i>";   // 0-9 plus a repeat 0
    var cell = '<span class="dcol"><span class="dstrip">' + strip + '</span></span>';
    [els.h, els.m, els.s].forEach(function(el){
      el.innerHTML = '<span class="dgroup">' + cell + cell + '</span>';
    });
    digitStrips = [].slice.call(document.querySelectorAll(".unit .n .dstrip"));
  }
  function snapStrip(i, y){
    var s = digitStrips[i];
    s.style.transition = "none";
    s.style.transform = "translateY(calc(-1em * " + y + "))";
    void s.offsetHeight;
    s.style.transition = "";
  }
  function setDigit(i, ch){
    if (!digitStrips[i] || lastDigit[i] === ch) return;
    var prev = lastDigit[i], to = +ch, s = digitStrips[i];
    lastDigit[i] = ch;
    if (wrapTimers[i]){ clearTimeout(wrapTimers[i]); wrapTimers[i] = null; }
    if (prev === null){ snapStrip(i, to); return; }
    var from = +prev;
    if (from === 9 && to === 0){
      /* roll forward over the duplicated 0, then silently rewind to the real one */
      s.style.transform = "translateY(calc(-1em * 10))";
      wrapTimers[i] = setTimeout(function(){ snapStrip(i, 0); }, 470);
    } else if (Math.abs(to - from) > 1){
      snapStrip(i, to);                       // big jump (tab wake, format change)
    } else {
      s.style.transform = "translateY(calc(-1em * " + to + "))";
    }
  }
  function setClockDigits(str){ for (var i = 0; i < 6; i++) setDigit(i, str.charAt(i)); }
  RC.buildDigits = buildDigits;
  RC.setClockDigits = setClockDigits;

  var motionBtns = [].slice.call(document.querySelectorAll("#fMotion .segBtn"));
  RC.pendingMotion = RC.state.motion;
  function applyMotion(name){
    if (!RC.MOTIONS[name]) name = RC.DEFAULT_EXAM.motion;
    document.body.setAttribute("data-motion", name);
    motionBtns.forEach(function(b){
      b.setAttribute("aria-pressed", b.getAttribute("data-motion") === name ? "true" : "false");
    });
  }
  RC.applyMotion = applyMotion;
  motionBtns.forEach(function(b){
    b.addEventListener("click", function(){
      RC.pendingMotion = b.getAttribute("data-motion");
      applyMotion(RC.pendingMotion);        // live preview
    });
  });

  /* ---------- analog face ---------- */
  var ROMAN = ["XII","I","II","III","IV","V","VI","VII","VIII","IX","X","XI"];
  function polar(r, deg){
    var a = deg * Math.PI / 180;
    return [(100 + r * Math.sin(a)).toFixed(2), (100 - r * Math.cos(a)).toFixed(2)];
  }
  function repeatAround(count, markup){
    var result = "";
    for (var i = 0; i < count; i++){
      result += '<g transform="rotate(' + (360 * i / count) + ' 100 100)">' + markup + '</g>';
    }
    return result;
  }
  function hourLabels(radius, step, labels){
    var result = "";
    for (var hour = 0; hour < 12; hour += step){
      if(labels && !labels[hour]) continue;
      var point = polar(radius, hour * 30);
      result += '<text class="hour" x="' + point[0] + '" y="' + point[1] + '">' + (labels ? labels[hour] : hour || 12) + '</text>';
    }
    return result;
  }

  function dialPlate(gradient){
    return '<circle cx="100" cy="100" r="87" fill="url(#' + gradient + ')"/>';
  }

  function decoDial(){
    return dialPlate("malachite") +
      repeatAround(48, '<path d="M100 100L97 46H100Z" fill="#ddffdb" opacity=".045"/>') +
      repeatAround(12, '<path d="M100 100L86 48L100 55L114 48Z M86 48L100 61L114 48" fill="none" stroke="#dfbd6a" stroke-width=".45" opacity=".58"/>') +
      '<circle cx="100" cy="100" r="79" fill="none" stroke="#e5bd6a" stroke-width=".7"/>' +
      repeatAround(60, '<path d="M100 15V19" stroke="#dfb86b" stroke-width=".8"/>') +
      repeatAround(12, '<path d="M100 14L103 21L100 28L97 21Z" fill="url(#champagne)"/>');
  }

  function lunarDial(){
    var sky = dialPlate("nightSky");
    // Fixed positions keep the sky stable across previews and restarts.
    for (var i = 1; i <= 96; i++){
      var star = polar(54 * Math.sqrt(i / 96), i * 137.508);
      sky += '<circle cx="' + star[0] + '" cy="' + star[1] + '" r="' + (.22 + i % 4 * .14) + '" fill="#cfddff"/>';
    }
    return sky +
      '<ellipse cx="100" cy="100" rx="52" ry="27" transform="rotate(-32 100 100)" fill="none" stroke="#cbbcff" opacity=".48" stroke-width=".5"/>' +
      '<path d="M105 55 A15 15 0 1 0 115 78 A14 14 0 0 1 105 55" fill="url(#champagne)"/>' +
      '<path d="M114 57l1.4 5.6L121 64l-5.6 1.4L114 71l-1.4-5.6L107 64l5.6-1.4Z" fill="#fff4d6"/>' +
      '<circle cx="100" cy="100" r="76" fill="none" stroke="#ada5ed" stroke-width=".55"/>' +
      repeatAround(60, '<circle cx="100" cy="18" r=".7" fill="#c7d0ff"/>') +
      repeatAround(12, '<path d="M100 14L101.4 18.6L105 20L101.4 21.4L100 26L98.6 21.4L95 20L98.6 18.6Z" fill="#ffdf9e"/>');
  }

  function diverDial(){
    var plate = dialPlate("lagoon") +
      '<circle cx="100" cy="100" r="82" stroke="#02131f" stroke-width="10" fill="none"/>' +
      '<path d="M100 18A82 82 0 0 1 182 100" fill="none" stroke="#e55626" stroke-width="10"/>' +
      repeatAround(60, '<path d="M100 15V20" stroke="#bdebe6" stroke-width="1.2"/>') +
      repeatAround(12, '<path d="M100 14V23" stroke="#fff" stroke-width="2.8"/>') +
      '<path d="M90 27H110L100 44Z" fill="#dffff1"/>';
    for (var i = 1; i < 12; i++){
      if (i % 3 === 0) continue;
      plate += '<rect x="96" y="28" width="8" height="17" rx="2" transform="rotate(' + i * 30 + ' 100 100)" fill="#dffff1" stroke="#77d4c4"/>';
    }
    return plate;
  }

  function porcelainDial(){
    return dialPlate("enamel") +
      '<circle cx="100" cy="100" r="84" fill="none" stroke="#17375b" stroke-width=".7"/>' +
      '<circle cx="100" cy="100" r="76" fill="none" stroke="#17375b" stroke-width=".7"/>' +
      repeatAround(60, '<path d="M100 16V24" stroke="#17375b" stroke-width=".8"/>') +
      repeatAround(12, '<circle cx="100" cy="20" r="2.4" fill="#17375b"/>') +
      '<circle cx="100" cy="100" r="49" fill="none" stroke="#ae7542" stroke-width=".65"/>' +
      repeatAround(12, '<path d="M100 54Q79 77 100 100Q121 77 100 54Z" fill="none" stroke="#527596" stroke-width=".55" opacity=".46"/>');
  }

  function chapterRing(ink){
    return '<g stroke="' + ink + '" fill="none" stroke-width=".55">' +
      '<circle cx="100" cy="100" r="84"/><circle cx="100" cy="100" r="77"/>' +
      repeatAround(60, '<path d="M100 16V20"/>') +
      repeatAround(12, '<path d="M100 16V23" stroke-width="1.6"/>') + '</g>';
  }

  function regentDial(){
    return dialPlate("onyx") + chapterRing("#e7bf76") +
      '<circle cx="100" cy="100" r="51" fill="none" stroke="#c79851" stroke-width=".8"/>' +
      '<circle cx="100" cy="100" r="48" fill="none" stroke="#f9d695" stroke-dasharray=".7 2.44"/>' +
      repeatAround(36, '<ellipse cx="100" cy="78" rx="11" ry="23" fill="none" stroke="#e3bd7a" stroke-width=".4" opacity=".38"/>') +
      repeatAround(12, '<path d="M100 20l2 4-2 4-2-4Z" fill="#ffe0a3"/>');
  }

  function blossom(x,y,size){
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + size + ')">' +
      [0,72,144,216,288].map(function(angle){
        return '<path transform="rotate(' + angle + ')" d="M0 0Q-7-6-2-10L0-8L2-10Q7-6 0 0" fill="#f3a8b9" stroke="#cf5b7f" stroke-width=".45"/>';
      }).join("") + '<circle r="2" fill="#ad4e48"/>' +
      '</g>';
  }

  function sakuraDial(){
    return dialPlate("blush") +
      '<g fill="none" stroke="#975263" stroke-linecap="round">' +
      '<path d="M56 147Q49 120 80 113Q54 127 56 147" fill="#975263"/>' +
      '<path d="M55 134Q64 117 57 90M60 111L71 95M74 115Q92 113 93 126M113 68Q145 74 144 54M134 66Q147 70 151 85"/>' +
      '</g>' +
      blossom(57,93,.95) + blossom(71,96,.54) + blossom(61,111,.7) +
      blossom(84,114,.9) + blossom(93,126,.52) + blossom(118,69,.65) +
      blossom(139,64,1.05) + blossom(150,82,.65) +
      '<path d="M82 71Q91 72 89 78Q83 79 82 71M120 129Q120 120 128 121Q128 127 120 129" fill="#d97991"/>' +
      repeatAround(60, '<circle cx="100" cy="18" r=".65" fill="#955566"/>') +
      repeatAround(12, '<path d="M100 14L102 20L100 26L98 20Z" fill="#863f53"/>');
  }

  function alpineDial(){
    return dialPlate("dusk") + '<g clip-path="url(#dialClip)">' +
      '<circle cx="126" cy="87" r="14" fill="#ffdb9d"/>' +
      '<path d="M10 107L50 72L74 102L103 84L128 108L158 77L190 112V190H10Z" fill="#45617b"/>' +
      '<path d="M10 115L46 103L79 61L122 117L146 94L190 123V190H10Z" fill="#16405a"/>' +
      '<path d="M79 61L53 94L69 83L70 89L80 76L93 87Z M158 77L144 92L156 86L163 91Z" fill="#c9e5ee"/>' +
      '<path d="M10 100L55 117L78 106L111 124L175 100L190 97V190H10Z" fill="#082434"/>' +
      '<path d="M40 128H160L130 136L146 140L85 152L108 141L76 137L92 134Z" fill="#368093"/>' +
      '<path d="M103 130h36m-29 3h17m-29 5h20" stroke="#ffd198" stroke-width=".7"/></g>' +
      repeatAround(60, '<circle cx="100" cy="17" r=".65" fill="#c7edf7"/>') +
      repeatAround(12, '<path d="M100 15V24" stroke="#efffff" stroke-width="2"/>');
  }

  function garnetDial(){
    return dialPlate("ruby") +
      repeatAround(12, '<path d="M100 100L83 38L100 51L117 38Z" fill="#ff9a92" opacity=".13"/>' +
        '<path d="M100 100L100 51L117 38Z M83 38L100 24L117 38L100 51Z" fill="#300218" opacity=".28"/>' +
        '<path d="M83 38L100 51L117 38M100 51V100" fill="none" stroke="#ffcab9" stroke-width=".32" opacity=".43"/>') +
      repeatAround(60, '<circle cx="100" cy="17" r=".65" fill="#ffddbc"/>') +
      repeatAround(12, '<path d="M100 15L104 23L100 31L96 23Z" fill="#ffefd3"/><path d="M100 15L104 23L100 31Z" fill="#d09179"/>');
  }

  function compassDial(){
    return dialPlate("enamel") + chapterRing("#344865") +
      '<circle cx="100" cy="100" r="48" fill="none" stroke="#aa783d" stroke-width=".7"/>' +
      repeatAround(32, '<path d="M100 53V57" stroke="#a17649" stroke-width=".7"/>') +
      repeatAround(8, '<path d="M100 100L95 87L100 64L105 87Z" fill="#c0c9c6" transform="rotate(22.5 100 100)"/>') +
      repeatAround(8, '<path d="M100 100L92 81L100 51L108 81Z" fill="#d9b575"/><path d="M100 100L92 81L100 51Z" fill="#56718c"/>') +
      '<circle cx="100" cy="100" r="15" fill="#ffedc6" stroke="#b07b40"/>';
  }

  var originalHour = els.handH.getAttribute("d"), originalMinute = els.handM.getAttribute("d");
  var specialDials = {
    regent: { draw: regentDial, radius: 63, step: 1, labels: ROMAN,
      hour: "M100 48L105 69L102 84V109H98V84L95 69Z", minute: "M100 17L103 65L101 113H99L97 65Z" },
    sakura: { draw: sakuraDial, radius: 65, step: 1,
      hour: "M100 49Q110 68 102 82V110H98V82Q90 68 100 49Z", minute: "M100 18Q105 52 101.5 73V113H98.5V73Q95 52 100 18Z" },
    alpine: { draw: alpineDial, radius: 65, step: 1,
      hour: "M96 51H104V108H96Z", minute: "M98 20H102V111H98Z" },
    garnet: { draw: garnetDial, radius: 56, step: 3,
      hour: "M100 53L106 72L100 114L94 72Z", minute: "M100 18L103 53L100 116L97 53Z" },
    compass: { draw: compassDial, radius: 63, step: 1,
      hour: "M100 44L108 67L103 64V111H97V64L92 67Z", minute: "M100 17L104 41L102 39V114H98V39L96 41Z" },
    deco: { draw: decoDial, radius: 62, step: 1,
      hour: "M100 48L105 82L102 108H98L95 82Z", minute: "M100 18L103 85L101 110H99L97 85Z" },
    lunar: { draw: lunarDial, radius: 65, step: 1,
      hour: "M100 49L104 74L100 109L96 74Z", minute: "M100 20L102 84L100 115L98 84Z" },
    diver: { draw: diverDial, labels: {3:3, 6:6, 9:9}, radius: 62, step: 3,
      hour: "M100 46L110 66H105V106H95V66H90Z", minute: "M100 21L104 34V108H96V34Z" },
    porcelain: { draw: porcelainDial, radius: 63, step: 1,
      hour: "M100 48Q110 66 102 78L102 109H98L98 78Q90 66 100 48Z",
      minute: "M100 18L103 51L101.5 105L100 114L98.5 105L97 51Z" }
  };

  function buildGallery(){
    RC.faceBtns.forEach(function(button){
      var preview = els.analog.cloneNode(true);
      preview.hidden = false;
      preview.setAttribute("aria-hidden", "true");
      // Share the page's gradients and filters. Never duplicate its IDs.
      buildFace(button.dataset.face, preview);
      preview.querySelector("#handH").setAttribute("transform","rotate(305 100 100)");
      preview.querySelector("#handM").setAttribute("transform","rotate(52 100 100)");
      preview.querySelectorAll(".handsSec,.secTail").forEach(function(hand){
        hand.setAttribute("transform","rotate(203 100 100)");
      });
      preview.removeAttribute("id");
      preview.querySelectorAll("[id]").forEach(function(el){ el.removeAttribute("id"); });
      button.prepend(preview);
    });
  }
  RC.buildGallery = buildGallery;

  function buildFace(style, root){
    root.dataset.face = style;
    var tg = root.querySelector("#ticks"), ng = root.querySelector("#numerals");
    var t = "", n = "", i, p1, p2, card;
    var design = specialDials[style];
    root.querySelector("#handH").setAttribute("d", design ? design.hour : originalHour);
    root.querySelector("#handM").setAttribute("d", design ? design.minute : originalMinute);
    if (design){
      t = design.draw();
      n = hourLabels(design.radius, design.step, design.labels);
    } else if (style === "bold"){
      /* 12 chunky batons - the easiest face to read from the back row */
      for (i = 0; i < 12; i++){
        card = (i % 3 === 0);
        p1 = polar(card ? 63 : 70, i * 30); p2 = polar(87, i * 30);
        t += '<line class="tk bold' + (card ? " card" : "") + '" x1="' + p1[0] + '" y1="' + p1[1] +
             '" x2="' + p2[0] + '" y2="' + p2[1] + '"/>';
      }
    } else if (style === "ring"){
      /* no plate filling, no minute ticks - just twelve hour dots */
      for (i = 0; i < 12; i++){
        card = (i % 3 === 0);
        p1 = polar(80, i * 30);
        n += '<circle class="dot' + (card ? " card" : "") + '" cx="' + p1[0] + '" cy="' + p1[1] +
             '" r="' + (card ? 3.8 : 2.4) + '"/>';
      }
    } else if (style === "large"){
      /* biggest numerals, no minute track - legible from the back of a lecture hall */
      for (i = 0; i < 12; i++){
        p1 = polar(72, i * 30); p2 = polar(86, i * 30);
        t += '<line class="tk maj" x1="' + p1[0] + '" y1="' + p1[1] + '" x2="' + p2[0] + '" y2="' + p2[1] + '"/>';
        p1 = polar(63, i * 30);
        n += '<text class="numeral big' + (i % 3 === 0 ? " strong" : "") + '" x="' + p1[0] + '" y="' + p1[1] + '">' +
             String(i === 0 ? 12 : i) + '</text>';
      }
    } else {
      var min = (style === "minimal");
      for (i = 0; i < 60; i++){
        var maj = (i % 5 === 0), r1 = maj ? (min ? 74 : 73) : (min ? 81 : 79), r2 = min ? 86 : 84;
        p1 = polar(r1, i * 6); p2 = polar(r2, i * 6);
        t += '<line class="tk' + (maj ? " maj" : "") + '" x1="' + p1[0] + '" y1="' + p1[1] +
             '" x2="' + p2[0] + '" y2="' + p2[1] + '"/>';
      }
      if (style === "classic" || style === "roman"){
        for (i = 0; i < 12; i++){
          p1 = polar(style === "roman" ? 58 : 57, i * 30);
          var lab = (style === "roman") ? ROMAN[i] : String(i === 0 ? 12 : i);
          n += '<text class="numeral' + (style === "roman" ? " roman" : "") +
               (i % 3 === 0 ? " strong" : "") + '" x="' + p1[0] + '" y="' + p1[1] + '">' + lab + '</text>';
        }
      }
    }
    tg.innerHTML = t; ng.innerHTML = n;
  }

  /* sweeping second hand - redrawn every frame while the face is on screen */
  var sweepRAF = null;
  function sweepFrame(){
    if (!els.analog || els.analog.hidden){ sweepRAF = null; return; }
    var n = new Date(), s = n.getSeconds() + n.getMilliseconds() / 1000;
    var secAng = (s * 6).toFixed(2);
    els.handS.setAttribute("transform", "rotate(" + secAng + " 100 100)");
    els.secTail.setAttribute("transform", "rotate(" + secAng + " 100 100)");
    els.handM.setAttribute("transform", "rotate(" + ((n.getMinutes() * 6) + s * 0.1).toFixed(2) + " 100 100)");
    els.handH.setAttribute("transform", "rotate(" + (((n.getHours() % 12) * 30) + n.getMinutes() * 0.5).toFixed(2) + " 100 100)");
    sweepRAF = requestAnimationFrame(sweepFrame);
  }
  function startSweep(){ if (sweepRAF === null) sweepRAF = requestAnimationFrame(sweepFrame); }
  function stopSweep(){ if (sweepRAF !== null){ cancelAnimationFrame(sweepRAF); sweepRAF = null; } }

  var dialBtns = [].slice.call(document.querySelectorAll("#fDial .segBtn"));
  RC.pendingDial = RC.state.dial;
  /* the digital/analog choice decides which sub-options are usable */
  function syncFaceSoft(){
    var analog = document.body.getAttribute("data-dial") === "analog";
    var fw = document.getElementById("faceWrap");
    if (fw){ fw.classList.toggle("soft", !analog); }
    /* sliding digits only exist for the digital clock, so keep them out of the tab order */
    motionBtns.forEach(function(b){ b.disabled = analog; });
  }
  function applyDial(name){
    if (!RC.DIALS[name]) name = RC.DEFAULT_EXAM.dial;
    var analog = name === "analog";
    document.body.setAttribute("data-dial", name);
    els.analog.hidden = !analog;
    els.count.hidden = analog;
    if (analog) startSweep(); else stopSweep();
    var wrap = document.getElementById("motionWrap");
    if (wrap){ wrap.classList.toggle("dimmed", analog); }
    dialBtns.forEach(function(b){
      b.setAttribute("aria-pressed", b.getAttribute("data-dial") === name ? "true" : "false");
    });
    syncFaceSoft();
  }
  RC.applyDial = applyDial;
  dialBtns.forEach(function(b){
    b.addEventListener("click", function(){
      RC.pendingDial = b.getAttribute("data-dial");
      applyDial(RC.pendingDial);            // live preview
    });
  });

  /* ---------- analog face style ---------- */
  RC.pendingFace = RC.state.face;
  function applyFace(name){
    if (RC.faceOrder.indexOf(name) < 0) name = RC.DEFAULT_EXAM.face;
    buildFace(name, els.analog);
    RC.faceBtns.forEach(function(b){
      b.setAttribute("aria-pressed", b.getAttribute("data-face") === name ? "true" : "false");
    });
    syncFaceSoft();
  }
  RC.applyFace = applyFace;
  RC.faceBtns.forEach(function(b){
    b.addEventListener("click", function(){
      if(RC.pendingDial !== "analog"){
        RC.pendingDial = "analog";
        applyDial(RC.pendingDial);
      }
      RC.pendingFace = b.getAttribute("data-face");
      applyFace(RC.pendingFace);            // live preview
    });
  });

  /* ---------- 12 / 24-hour clock ---------- */
  var fmtBtns = [].slice.call(document.querySelectorAll("#fmtSeg .segBtn"));
  function applyFmt(){
    fmtBtns.forEach(function(b){
      var is24 = b.getAttribute("data-fmt") === "24";
      b.setAttribute("aria-pressed", (is24 === !!RC.state.h24) ? "true" : "false");
    });
  }
  RC.applyFmt = applyFmt;
  RC.fmtBtns = fmtBtns;
  fmtBtns.forEach(function(b){
    b.addEventListener("click", function(){ RC.savePreference({h24: b.getAttribute("data-fmt") === "24"}); });
  });

  function fmtDate(d){
    var days=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
    var mon=["January","February","March","April","May","June","July","August","September","October","November","December"];
    return days[d.getDay()]+", "+mon[d.getMonth()]+" "+d.getDate()+", "+d.getFullYear();
  }
  function fmtTime(d){
    var h = d.getHours();
    if(RC.state.h24) return pad(h) + ":" + pad(d.getMinutes());
    var ap = h<12?"AM":"PM", hh = h%12; if(hh===0) hh=12;
    return hh+":"+pad(d.getMinutes())+" "+ap;
  }
  RC.fmtDate = fmtDate;
  RC.fmtTime = fmtTime;

  /* the local-time caption lives inside .remain, so hide the countdown parts
     instead of the whole column when no exam is set */
  function showCountdown(on){
    document.body.classList.toggle("unset", !on);
    els.remain.querySelectorAll(".remainBig,.remainText,.track").forEach(function(el){
      el.style.display = on ? "" : "none";
    });
  }
  RC.showCountdown = showCountdown;
})();

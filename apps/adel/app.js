/* تطبيق تلاوات الشيخ محمد عادل إبراهيم — ويب */
(function () {
  'use strict';

  /* ---------------- helpers ---------------- */
  var ARD = '٠١٢٣٤٥٦٧٨٩';
  function ar(n) { return String(n).replace(/[0-9]/g, function (d) { return ARD[+d]; }); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hms(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h ? h + ':' + pad2(m) + ':' + pad2(s) : m + ':' + pad2(s);
  }
  function dur(sec) { // مدة التلاوة: من غير صفر في الأول
    return ar(hms(sec));
  }
  function hoursMin(sec) {
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    return ar(h) + ' س ' + ar(m) + ' د';
  }
  function norm(s) {
    return (s || '')
      .replace(/[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/\s+/g, ' ')
      .trim().toLowerCase();
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function el(id) { return document.getElementById(id); }
  var toastT;
  function toast(msg) {
    var t = el('toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }

  /* ---------------- store ---------------- */
  var KEY = 'adel.v1';
  var S = { recent: [], fav: [], speed: 1, pos: {}, lastId: null, plays: {} };
  try { var raw = localStorage.getItem(KEY); if (raw) S = Object.assign(S, JSON.parse(raw)); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  /* ---------------- data ---------------- */
  var D = null; // {series:[], tracks:[]}
  var byId = {};
  function seriesInfo(id) {
    for (var i = 0; i < D.series.length; i++) if (D.series[i].id === id) return D.series[i];
    return null;
  }
  function tracksOf(id) {
    return D.tracks.filter(function (t) { return t.series === id; }); // ترتيب المنشئ كما هو
  }
  function seriesSeconds(id) {
    return tracksOf(id).reduce(function (a, t) { return a + (t.dur || 0); }, 0);
  }
  function displayTitle(t) {
    if (t.surah) return 'سورة ' + t.surah;
    if (t.night) return 'الليلة ' + ar(t.night);
    return t.title || '';
  }
  function displayTitleHTML(t) {
    if (t.night) return 'الليلة <b class="nn">' + ar(t.night) + '</b>';
    return esc(displayTitle(t));
  }
  var COVERS = { '1445': 'img/khatma-1445-qiyam.jpg', '1446': 'img/khatma-1446-tarawih.jpg', '1447': 'img/khatma-1447-qiyam.jpg' };
  function seriesCover(id) { return COVERS[id] || COVERS['1445']; }
  function yearOf(id) { return ar(id); }
  var PORTRAITS = { '1445': 'img/khatma-1445-portrait.jpg', '1446': 'img/khatma-1446-portrait.jpg', '1447': 'img/khatma-1447-portrait.jpg' };
  function covArt(id) {
    return '<span class="cov big"><img src="' + (PORTRAITS[id] || PORTRAITS['1445']) + '" alt=""><i class="ybadge">' + yearOf(id) + '</i></span>';
  }
  function cov(id, extra) {
    return '<span class="cov ' + (extra || '') + '"><img src="' + seriesCover(id) + '" alt=""><i class="ybadge">' + yearOf(id) + '</i></span>';
  }
  function loadData() {
    return new Promise(function (res) {
      var done = false;
      function ok(d) {
        if (done) return; done = true;
        D = d; d.tracks.forEach(function (t) { byId[t.id] = t; });
        res(d);
      }
      fetch('tracks.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(ok).catch(function () {
          if (window.__TRACKS__) ok(window.__TRACKS__);
          else ok({ series: [], tracks: [] });
        });
      setTimeout(function () { if (!done && window.__TRACKS__) ok(window.__TRACKS__); }, 4000);
    });
  }

  /* ---------------- audio engine ---------------- */
  var P = { queue: [], i: -1, playing: false, pos: 0, dur: 0, mode: 'sc', loading: false, repeat: 'all' };
  var scW = null, scIframe = null, scReady = false, scWant = false, pollT = null;
  var audioEl = null, apiLoading = false;

  function track() { return P.i >= 0 ? P.queue[P.i] : null; }

  function loadSC(t) {
    return new Promise(function (res, rej) {
      var box = el('scframe');
      box.innerHTML = '';
      var f = document.createElement('iframe');
      f.setAttribute('scrolling', 'no'); f.allow = 'autoplay';
      f.style.width = '300px'; f.style.height = '64px';
      f.src = 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(t.soundcloud) +
        '&auto_play=false&hide_related=true&show_comments=false&show_user=false&show_reposts=false&show_teaser=false&visual=false&color=%2312604f';
      box.appendChild(f);
      scIframe = f; scW = null; scReady = false;
      function build() {
        try {
          scW = window.SC.Widget(f);
          scW.bind(window.SC.Widget.Events.READY, function () {
            scReady = true;
            if (P.wantPlay) { try { scW.play(); } catch (e) {} }
            scW.getDuration(function (d) { P.dur = (d || 0) / 1000; syncPlayer(); });
            res();
          });
          scW.bind(window.SC.Widget.Events.PLAY, function () { P.playing = true; P.wantPlay = true; syncPlayer(); syncMini(); });
          scW.bind(window.SC.Widget.Events.PAUSE, function () { P.playing = false; P.wantPlay = false; syncPlayer(); syncMini(); });
          scW.bind(window.SC.Widget.Events.FINISH, function () { onFinish(); });
          scW.bind(window.SC.Widget.Events.ERROR, function () {
            P.loading = false; toast('مش قادر يشغّل التلاوة دي. جرّب تاني أو افتحها على ساوند كلاود.');
            syncPlayer();
          });
        } catch (e) { rej(e); }
      }
      if (window.SC && window.SC.Widget) build();
      else {
        if (apiLoading) { setTimeout(function () { build(); }, 600); return; }
        apiLoading = true;
        var s = document.createElement('script');
        s.src = 'https://w.soundcloud.com/player/api.js';
        s.onload = function () { apiLoading = false; build(); };
        s.onerror = function () { apiLoading = false; rej(); };
        document.head.appendChild(s);
      }
    });
  }

  function ensureAudio() {
    if (!audioEl) {
      audioEl = document.createElement('audio');
      audioEl.preload = 'auto';
      audioEl.addEventListener('timeupdate', function () { P.pos = audioEl.currentTime; P.dur = audioEl.duration || P.dur; syncPlayer(); });
      audioEl.addEventListener('play', function () { P.playing = true; syncPlayer(); syncMini(); });
      audioEl.addEventListener('pause', function () { P.playing = false; syncPlayer(); syncMini(); });
      audioEl.addEventListener('playing', function () { P.loading = false; syncPlayer(); syncMini(); });
      audioEl.addEventListener('ended', function () { onFinish(); });
      audioEl.addEventListener('error', function () { P.loading = false; P.playing = false; syncPlayer(); syncMini(); toast('الملف الصوتي مش متاح دلوقتي.'); });
    }
    return audioEl;
  }

  function directUrl(t) { return t.archive || t.audio || ''; }
  function anyDirect() { return D.tracks.some(function (x) { return directUrl(x); }); }

  function playAt(i, opts) {
    if (i < 0 || i >= P.queue.length) return;
    opts = opts || {};
    P.i = i; P.pos = 0; P.dur = P.queue[i].dur || 0; P.playing = false; P.loading = true; P.wantPlay = true;
    var t = P.queue[i];
    S.lastId = t.id; S.plays[t.series] = (S.plays[t.series] || 0) + 1; save();
    addRecent(t.id);
    syncPlayer(); syncMini();
    setMediaSession(t);
    var url = directUrl(t);
    if (url) {
      P.mode = 'file';
      if (scW && scReady) { try { scW.pause(); } catch (e) {} }
      var a = ensureAudio();
      a.src = url; a.playbackRate = S.speed || 1;
      var start = (S.pos[t.id] || 0);
      if (start > 3 && start < (t.dur || 1e9) - 5) a.currentTime = start;
      var pr = a.play(); if (pr && pr.catch) pr.catch(function () {});
    } else {
      P.mode = 'sc';
      if (audioEl) { try { audioEl.pause(); audioEl.removeAttribute('src'); } catch (e) {} }
      loadSC(t).then(function () {
        if (track() !== t) return;
        P.loading = false;
        if (scW && P.wantPlay) { try { scW.play(); } catch (e) {} }
        syncPlayer();
      }).catch(function () { P.loading = false; toast('الصوت مش راضي يحمّل. جرّب تاني.'); syncPlayer(); });
    }
  }

  function toggle() {
    var t = track();
    if (!t) {
      var q = D.tracks.slice();
      if (!q.length) return;
      P.queue = tracksOf(D.series[0].id); playAt(0); return;
    }
    if (directUrl(t) && !(P.mode === 'file' && audioEl && audioEl.src)) { playAt(P.i); return; }
    if (P.mode === 'file') {
      var a = ensureAudio();
      if (a.paused) { var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); } else a.pause();
    } else if (scW && scReady) {
      P.wantPlay = !P.playing;
      if (P.playing) scW.pause(); else scW.play();
    } else {
      P.wantPlay = true;
      if (scW) scW.play();
    }
  }

  function seekTo(sec) {
    sec = Math.max(0, Math.min(sec, (P.dur || 0) - 0.5));
    P.pos = sec;
    if (P.mode === 'file' && audioEl) audioEl.currentTime = sec;
    else if (scW && scReady) scW.seekTo(Math.round(sec * 1000));
    syncPlayer();
  }
  function nudge(delta) { seekTo((P.pos || 0) + delta); }

  function setSpeed(v) {
    S.speed = v; save();
    if (P.mode === 'file' && audioEl) audioEl.playbackRate = v;
    render();
  }

  function onFinish() {
    var t = track();
    if (t) { S.pos[t.id] = 0; save(); }
    if (P.repeat === 'one') { seekTo(0); if (scW && scReady) scW.play(); else if (audioEl) audioEl.play(); return; }
    if (P.i < P.queue.length - 1) playAt(P.i + 1);
    else if (P.repeat === 'all') playAt(0);
    else { P.playing = false; syncPlayer(); syncMini(); }
  }

  function addRecent(id) {
    S.recent = S.recent.filter(function (r) { return r.id !== id; });
    S.recent.unshift({ id: id, at: Date.now() });
    S.recent = S.recent.slice(0, 12);
    save();
  }

  /* ---------------- media session ---------------- */
  function setMediaSession(t) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: displayTitle(t),
        artist: 'الشيخ محمد عادل إبراهيم',
        album: (seriesInfo(t.series) || {}).name || '',
        artwork: [
          { src: new URL(seriesCover(t.series), location.href).href, sizes: '500x500', type: 'image/jpeg' }
        ]
      });
      navigator.mediaSession.setActionHandler('play', function () { toggle(); });
      navigator.mediaSession.setActionHandler('pause', function () { toggle(); });
      navigator.mediaSession.setActionHandler('previoustrack', function () { if (P.i > 0) playAt(P.i - 1); });
      navigator.mediaSession.setActionHandler('nexttrack', function () { if (P.i < P.queue.length - 1) playAt(P.i + 1); });
      navigator.mediaSession.setActionHandler('seekbackward', function () { nudge(-15); });
      navigator.mediaSession.setActionHandler('seekforward', function () { nudge(15); });
    } catch (e) {}
  }

  /* ---------------- views ---------------- */
  var BACK = '<a class="icb" href="#/home" aria-label="رجوع"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></a>';
  var route = { name: 'home', arg: null };

  function statLine() {
    var n = D.tracks.length, sec = D.tracks.reduce(function (a, t) { return a + (t.dur || 0); }, 0);
    return ar(n) + ' تلاوة · ' + ar(D.series.length) + ' قوائم · ' + hoursMin(sec);
  }

  function recentList() {
    var cur = track();
    var all = S.recent.map(function (r) { return byId[r.id]; }).filter(Boolean);
    if (cur) all = all.filter(function (t) { return t.id !== cur.id; });
    return all.slice(0, 4);
  }

  function seriesHeardSeconds(id) {
    var sum = 0;
    tracksOf(id).forEach(function (t) { if ((S.pos[t.id] || 0) > (t.dur || 0) * 0.95) sum += (t.dur || 0); });
    return sum;
  }

  function mostListened() {
    var order = {};
    D.series.forEach(function (s, i) { order[s.id] = i; });
    return D.series.slice().sort(function (a, b) {
      var d = seriesHeardSeconds(b.id) - seriesHeardSeconds(a.id);
      if (d !== 0) return d;
      return order[a.id] - order[b.id];
    });
  }

  function mostHTML() {
    if (!D.series.length) return '';
    var h = '<div class="sect"><div class="hd"><b>الأكثر استماعًا</b><span></span></div><div class="most">';
    mostListened().forEach(function (s) {
      var art = cov(s.id);
      h += '<button class="mcard" data-series="' + s.id + '">' + art +
        '<b>' + esc(s.name) + '</b><span class="mt"><i>' + ar(tracksOf(s.id).length) + ' تلاوة</i><em>' + hoursMin(seriesSeconds(s.id)) + '</em></span></button>';
    });
    return h + '</div></div>';
  }

  function recentHTML() {
    var rec = recentList();
    if (!rec.length) return '';
    var h = '<div class="sect quiet"><div class="hd"><b>اتسمعت قريبًا</b><span></span></div>';
    rec.forEach(function (t) {
      h += '<button class="trk" data-play="' + esc(t.id) + '"><span class="tx"><b>' + displayTitleHTML(t) + '</b>' +
        '<span>' + esc((seriesInfo(t.series) || {}).name || '') + '</span></span>' +
        '<span class="dur">' + dur(t.dur) + '</span>' +
        '<span class="pp"><svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg></span></button>';
    });
    return h + '</div>';
  }

  function syncRecent() {
    if (route.name !== 'home') return;
    var app = el('app'), cur = app.querySelector('.sect.recent'), html = recentHTML();
    if (cur) { if (html) cur.outerHTML = html; else cur.remove(); return; }
    if (html) {
      var stats = app.querySelector('.stats');
      if (stats) stats.insertAdjacentHTML('afterend', html);
    }
  }

  function viewHome() {
    var ranked = D.series.slice().sort(function (a, b) { return String(b.id).localeCompare(String(a.id)); });
    var heroS = ranked[0];
    var h = '';
    h += '<div class="top"><a class="icb" href="#/about" aria-label="عن التطبيق"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.6v.1"/></svg></a>' +
      '<div class="ttl">الرئيسية</div><div class="icb spacer"></div></div>';
    var totalSec = D.tracks.reduce(function (a, t) { return a + (t.dur || 0); }, 0);
    h += '<div class="greet"><div class="tx"><div class="hi">أهلًا بك</div><div class="nm">الشيخ محمد عادل إبراهيم</div>' +
      '<div class="gstats">' + ar(D.tracks.length) + ' تلاوة · ' + ar(D.series.length) + ' قوائم · ' + hoursMin(totalSec) + '</div></div>' +
      '<img src="img/khatma-1445-avatar.jpg" alt=""></div>';

    h += '<div class="sect lists"><div class="hd"><b>القوائم</b><span>' + ar(D.series.length) + '</span></div>';
    ranked.forEach(function (s, i) {
      var list = tracksOf(s.id), total = seriesSeconds(s.id);
      var heard = 0;
      list.forEach(function (t) { if ((S.pos[t.id] || 0) > (t.dur || 0) * 0.95) heard += (t.dur || 0); });
      var pct = total ? Math.min(1, heard / total) : 0;
      h += '<button class="trk" data-series="' + s.id + '">' + cov(s.id, 'sm') +
        '<span class="tx"><b>' + esc(s.name) + '</b><span>' + ar(list.length) + ' تلاوة' +
        (pct > 0.005 ? ' · اكتمل ' + ar(Math.round(pct * 100)) + '٪' : '') + '</span></span>' +
        '<span class="dur">' + hoursMin(total) + '</span>' +
        '<span class="pp"><svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg></span></button>';
    });
    h += '</div>';

    h += recentHTML();
    h += mostHTML();
    h += '<a class="sheikhrow" href="#/sheikh">' +
      '<img src="img/khatma-1445-avatar.jpg" alt="">' +
      '<span class="stx"><b>عن الشيخ محمد عادل إبراهيم</b><span>صورته وقوائمه ومصادر التلاوات</span></span>' +
      '<span class="sarrow">‹</span></a>';
    h += '<div class="set quickinfo" style="margin-top:14px">' +
      '<div class="it"><span class="lbl">عدد التلاوات</span><span class="val">' + ar(D.tracks.length) + '</span></div>' +
      '<div class="it"><span class="lbl">عدد القوائم</span><span class="val">' + ar(D.series.length) + '</span></div>' +
      '<div class="it"><span class="lbl">إجمالي المدد</span><span class="val">' + hoursMin(D.tracks.reduce(function (a, t) { return a + (t.dur || 0); }, 0)) + '</span></div>' +
      '</div>';
    h += '<div class="note">المصدر: أرشيف الإنترنت · وقوائم «تدارُك» على ساوند كلاود · التطبيق بلا إعلانات</div>';
    return h;
  }

  function viewNow() {
    var t = track();
    if (!t) {
      return '<div class="top"><div class="icb spacer"></div><div class="ttl">يُتلى الآن</div>' +
        '<a class="icb" href="#/home"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></a></div>' +
        '<div class="empty">مفيش تلاوة شغالة.<br>اختار قائمة وابدأ من أي تلاوة.</div>';
    }
    var s = seriesInfo(t.series) || { name: '' };
    var total = t.dur || P.dur || 0;
    var pct = total ? Math.min(1, (P.pos || 0) / total) : 0;
    var sList = tracksOf(t.series);
    var idx = sList.findIndex(function (x) { return x.id === t.id; });
    if (idx < 0) idx = 0;
    var n = sList.length;
    var D2 = 2 * Math.PI * 104;
    var h = '';
    h += '<div class="top">' + BACK + '<div class="ttl">يُتلى الآن</div><div class="icb spacer"></div></div>';
    h += '<div class="artwrap"><div class="artring">' +
      '<div class="art">' + covArt(t.series) + '</div>' +
      '</div></div>';

    h += '<div class="meta"><button class="act ' + (S.fav.indexOf(t.id) >= 0 ? 'on' : '') + '" data-act="fav" aria-label="حفظ في المفضلة">' +
      '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-9.4A4.1 4.1 0 0 1 12 7.6 4.1 4.1 0 0 1 19 10.6C19 15.6 12 20 12 20z"/></svg></button>' +
      '<button class="act" data-act="share" aria-label="مشاركة"><svg viewBox="0 0 24 24"><path d="M12 15V5m0 0L8.5 8.5M12 5l3.5 3.5"/><path d="M5 15v3a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 18v-3"/></svg></button></div>';

    h += '<div class="titles"><h1>' + displayTitleHTML(t) + '</h1><div class="sub2">' + esc(s.name) + ' · ' + ar(idx + 1) + ' من ' + ar(n) + '</div></div>';

    h += '<div class="wavewrap"><div class="times"><span class="tot">' + ar(hms(t.dur || total)) + '</span><span class="sep">/</span><span class="el">' + ar(hms(P.pos)) + '</span></div>' +
      '<div class="wave" data-act="seek">' + waveBars(pct) + '</div></div>';

    h += '<div class="ctl">' +
      '<button class="b ' + (P.repeat !== 'off' ? 'on' : '') + '" data-act="repeat" aria-label="تكرار">' +
      '<svg viewBox="0 0 24 24"><path d="M17 4v6h-6"/><path d="M17 10A7 7 0 1 0 19 15"/></svg></button>' +
      '<button class="b" data-act="back" aria-label="رجوع ١٥ ثانية"><svg viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.6v3.8h-3.8"/><text x="11.6" y="15" text-anchor="middle" font-size="6.6" font-weight="600" fill="currentColor" stroke="none">١٥</text></svg></button>' +
      '<button class="play" data-act="toggle" aria-label="تشغيل أو إيقاف"><svg viewBox="0 0 24 24">' +
      (P.loading ? '<path d="M6 12a6 6 0 0 1 6-6" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>' :
        (P.playing ? '<rect x="7" y="5" width="3.6" height="14" rx="1.2"/><rect x="13.4" y="5" width="3.6" height="14" rx="1.2"/>' : '<path d="M8 5l11 7-11 7z"/>'))
      + '</svg></button>' +
      '<button class="b" data-act="fwd" aria-label="تقدّم ١٥ ثانية"><svg viewBox="0 0 24 24"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.6v3.8h3.8"/><text x="12.4" y="15" text-anchor="middle" font-size="6.6" font-weight="600" fill="currentColor" stroke="none">١٥</text></svg></button>' +
      (directUrl(t) ? '<button class="sp ' + (S.speed !== 1 ? 'on' : '') + '" data-act="speed" aria-label="السرعة">' + speedLabel(S.speed) + '</button>' : '<span class="sp" style="visibility:hidden">—</span>') + '</div>';

    var nxt = sList.slice(idx + 1, idx + (window.innerHeight < 780 ? 3 : 4));
    if (nxt.length) {
      h += '<div class="next"><div class="hd"><b>التالي</b><span data-series="' + t.series + '">الكل</span></div>';
      nxt.forEach(function (x, k) {
        h += '<button class="row" data-jump="' + (idx + 1 + k) + '">' + cov(x.series) +
          '<div class="tx"><b>' + displayTitleHTML(x) + '</b><span>' + esc(s.name) + '</span></div>' +
          '<div class="dur">' + dur(x.dur) + '</div><div class="pp"><svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg></div></button>';
      });
      h += '</div>';
    }
    return h;
  }
  var waveSeed = 7;
  function waveBars(pct) {
    var n = 44, seed = 7, out = '', played = Math.round(n * pct);
    function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    for (var i = 0; i < n; i++) {
      var hgt = 6 + Math.round(rnd() * 26);
      out += '<i class="' + (i < played ? 'p' : '') + '" style="height:' + hgt + 'px"></i>';
    }
    return out;
  }
  function speedLabel(v) {
    var m = { 0.75: '٠٫٧٥', 1: '١×', 1.25: '١٫٢٥', 1.5: '١٫٥', 2: '٢×' };
    return m[v] || (ar(v) + '×');
  }

  function viewSeries(id) {
    var s = seriesInfo(id); if (!s) return '<div class="empty">القائمة مش موجودة.</div>';
    var list = tracksOf(id);
    var h = '';
    h += '<div class="top">' + BACK + '<div class="ttl"></div><div class="icb spacer"></div></div>';
    h += '<div class="lhead">' + cov(id, 'big') + '<div class="tx"><b>' + esc(s.name) + '</b>' +
      '<span>' + ar(list.length) + ' تلاوة · ' + hoursMin(seriesSeconds(id)) + '</span></div></div>';
    h += '<div style="padding:14px 18px 0"><button class="row" data-playall="' + id + '" style="margin:0"><div class="tx"><b>شغّل من الأول</b>' +
      '<span>' + ar(list.length) + ' تلاوة</span></div><div class="pp"><svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg></div></button></div>';
    h += '<div style="margin-top:10px">';
    var cur = track();
    list.forEach(function (t, i) {
      var isNow = cur && cur.id === t.id;
      h += '<button class="trk ' + (isNow ? 'now' : '') + '" data-idx="' + i + '"><span class="n">' + ar(i + 1) + '</span>' +
        '<span class="tx"><b>' + displayTitleHTML(t) + '</b>' + (t.surah ? '<span>' + esc(s.name) + '</span>' : '') + '</span>' +
        '<span class="dur">' + dur(t.dur) + '</span>' +
        '<span class="pp">' + (isNow && P.playing ? '<svg viewBox="0 0 24 24"><rect x="7" y="5" width="3.4" height="14" rx="1.1"/><rect x="13.6" y="5" width="3.4" height="14" rx="1.1"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>') + '</span></button>';
    });
    h += '</div>';
    return h;
  }

  function viewSearch() {
    var q = route.arg || '';
    var h = '';
    h += '<div class="top">' + BACK + '<div class="ttl">بحث</div><div class="icb spacer"></div></div>';
    h += '<div class="searchbar"><svg viewBox="0 0 24 24" style="width:16px;height:16px;stroke:var(--mut);fill:none;stroke-width:1.8"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg>' +
      '<input id="q" type="search" placeholder="اسم السورة أو القائمة" value="' + esc(q) + '" autocomplete="off">' +
      (q ? '<button class="clr" data-act="clearq" aria-label="مسح البحث"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' : '') + '</div>';
    if (q.trim()) {
      var nq = norm(q);
      var hits = D.tracks.filter(function (t) {
        return norm(t.title + ' ' + (t.surah || '') + ' ' + (seriesInfo(t.series) || {}).name).indexOf(nq) >= 0;
      }).slice(0, 60);
      if (!hits.length) h += '<div class="empty">مفيش نتايج لـ«' + esc(q) + '»</div>';
      else {
        h += '<div class="sub" style="padding-top:12px">' + ar(hits.length) + ' نتيجة</div><div style="margin-top:6px">';
        hits.forEach(function (t) {
          h += '<button class="trk" data-play="' + esc(t.id) + '"><span class="tx"><b>' + displayTitleHTML(t) + '</b>' +
            '<span>' + esc((seriesInfo(t.series) || {}).name || '') + '</span></span><span class="dur">' + dur(t.dur) + '</span>' +
            '<span class="pp"><svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg></span></button>';
        });
        h += '</div>';
      }
    } else {
      h += '<div class="empty">اكتب اسم سورة أو جزء منه.<br>البحث بيتجاهل التشكيل والهمزات.</div>';
    }
    return h;
  }

  function viewFav() {
    var list = S.fav.map(function (id) { return byId[id]; }).filter(Boolean);
    var h = '<div class="top">' + BACK + '<div class="ttl">المفضلة</div><div class="icb spacer"></div></div>';
    if (!list.length) return h + '<div class="empty">مفيش تلاوات محفوظة.<br>دوس القلب في المشغّل عشان تحفظ تلاوة.</div>';
    h += '<div class="sub">' + ar(list.length) + ' تلاوة</div><div style="margin-top:8px">';
    list.forEach(function (t) {
      h += '<button class="trk" data-play="' + esc(t.id) + '"><span class="tx"><b>' + displayTitleHTML(t) + '</b>' +
        '<span>' + esc((seriesInfo(t.series) || {}).name || '') + '</span></span><span class="dur">' + dur(t.dur) + '</span>' +
        '<span class="pp"><svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg></span></button>';
    });
    return h + '</div>';
  }

  function viewSheikh() {
    return '<div class="top">' + BACK +
      '<div class="ttl">عن الشيخ</div><div class="icb spacer"></div></div>' +
      '<div style="display:grid;place-items:center;padding:22px 18px 0"><img src="img/khatma-1445-portrait.jpg" alt="" style="width:132px;height:132px;border-radius:34px;object-fit:cover;box-shadow:var(--sh2)"></div>' +
      '<div class="h1" style="text-align:center;padding-top:14px">الشيخ محمد عادل إبراهيم</div>' +
      '<div class="empty" style="padding-top:14px">السيرة لسه مش موثقة عندنا، ومش بنكتب كلام من عندنا.</div>';
  }

  function viewAbout() {
    var v = '١٫٠٫١';
    return '<div class="top">' + BACK +
      '<div class="ttl">عن التطبيق</div><div class="icb spacer"></div></div>' +
      '<div class="h1">تلاوات الشيخ محمد عادل إبراهيم</div>' +
      '<div class="set" style="margin-top:14px">' +
      '<div class="it"><span class="lbl">المصدر</span><span class="val">أرشيف الإنترنت · قوائم «تدارُك» على ساوند كلاود</span></div>' +
      '<div class="it"><span class="lbl">عدد التلاوات</span><span class="val">' + ar(D.tracks.length) + '</span></div>' +
      '<div class="it"><span class="lbl">إجمالي المدد</span><span class="val">' + hoursMin(D.tracks.reduce(function (a, t) { return a + t.dur; }, 0)) + '</span></div>' +
      '<div class="it"><span class="lbl">إعلانات</span><span class="val">مفيش</span></div>' +
      '<div class="it"><span class="lbl">النسخة</span><span class="val">' + v + '</span></div></div>' +
      '<div class="note">التلاوات ملك أصحابها ومنشورة على قوائمهم. التطبيق بيعرضها من مصدرها.</div>';
  }

  var sleepT = null, sleepEnd = 0;
  function viewSettings() {
    var h = '<div class="top">' + BACK + '<div class="ttl">الإعدادات</div><div class="icb spacer"></div></div>';
    h += '<div class="set">';
    if (anyDirect()) {
      h += '<div class="it segrow"><span class="lbl">السرعة الافتراضية</span><span class="seg">';
      [0.75, 1, 1.25, 1.5, 2].forEach(function (v) {
        h += '<button data-speed="' + v + '" class="' + (S.speed === v ? 'on' : '') + '">' + speedLabel(v) + '</button>';
      });
      h += '</span></div>';
    }
    h += '<div class="it segrow"><span class="lbl">مؤقت النوم</span><span class="seg">';
    [0, 15, 30, 60].forEach(function (m) {
      var on = (sleepEnd && m === sleepMins) || (!sleepEnd && m === 0);
      h += '<button data-sleep="' + m + '" class="' + (on ? 'on' : '') + '">' + (m ? ar(m) + ' د' : 'مقفول') + '</button>';
    });
    h += '</span></div>';
    h += '<div class="it"><span class="lbl">اتسمعت قريبًا</span><button class="val" data-act="clear-recent">مسح</button></div>';
    h += '<div class="it"><span class="lbl">المفضلة</span><span class="val">' + (S.fav.length ? ar(S.fav.length) : 'مفيش') + '</span></div>';
    h += '</div>';
    h += '<div class="set"><div class="it"><span class="lbl">النسخة</span><span class="val">١٫٠٫١</span></div>' +
      '<div class="it"><span class="lbl">عدد التلاوات</span><span class="val">' + ar(D.tracks.length) + '</span></div>' +
      '<div class="it"><span class="lbl">إجمالي المدد</span><span class="val">' + hoursMin(D.tracks.reduce(function (a, t) { return a + (t.dur || 0); }, 0)) + '</span></div>' +
      '<div class="it"><span class="lbl">آخر تحديث للملف</span><span class="val">' + esc(arDate(D.updated)) + '</span></div></div>';

    h += '<div class="sect quiet" style="margin-top:16px"><div class="hd"><b>المصادر</b><span></span></div>';
    D.series.forEach(function (s2) {
      h += '<a class="trk" href="' + esc(s2.url) + '" target="_blank" rel="noopener"><span class="tx"><b>' + esc(s2.name) + '</b>' +
        '<span>أرشيف الإنترنت · ساوند كلاود</span></span><span class="dur">' + ar(s2.count) + ' تلاوة</span></a>';
    });
    h += '</div>';

    h += '<div class="set" style="margin-top:16px">' +
      '<a class="it" href="#/about"><span class="lbl">عن التطبيق</span><span class="val">›</span></a>' +
      '<a class="it" href="#/sheikh"><span class="lbl">عن الشيخ</span><span class="val">›</span></a>' +
      '<button class="it" data-act="share-app"><span class="lbl">شارك التطبيق</span><span class="val">›</span></button>' +
      '</div>';
    h += '<div class="note">مفيش حسابات ولا تتبّع. كل حاجة محفوظة على جهازك.</div>';
    return h;
  }
  var sleepMins = 0;

  /* ---------------- render ---------------- */
  function render() {
    var app = el('app'), html = '';
    if (route.name === 'now' && route.arg && byId[route.arg]) {
      var dt = byId[route.arg];
      if (!track() || track().id !== dt.id) {
        P.queue = tracksOf(dt.series);
        P.i = P.queue.findIndex(function (x) { return x.id === dt.id; });
        P.dur = dt.dur; P.pos = S.pos[dt.id] || 0; P.playing = false;
      }
    }
    if (route.name === 'series' && route.arg && seriesInfo(route.arg)) {
      var cur0 = track();
      if (!cur0 || cur0.series !== route.arg) { P.queue = tracksOf(route.arg); P.i = -1; P.pos = 0; }
    }
    if (route.name === 'home') html = viewHome();
    else if (route.name === 'now') html = viewNow();
    else if (route.name === 'series') html = viewSeries(route.arg);
    else if (route.name === 'search') html = viewSearch();
    else if (route.name === 'fav') html = viewFav();
    else if (route.name === 'sheikh') html = viewSheikh();
    else if (route.name === 'about') html = viewAbout();
    else if (route.name === 'settings') html = viewSettings();
    app.innerHTML = html;
    app.classList.toggle('now', route.name === 'now');
    document.body.classList.toggle('on-now', route.name === 'now');
    document.querySelectorAll('.nav .it').forEach(function (a) {
      a.classList.toggle('on', a.getAttribute('data-r') === route.name);
    });
    if (route.name === 'search') {
      var inp = el('q');
      if (inp) {
        inp.addEventListener('input', function () {
          var v = inp.value;
          clearTimeout(inp._t);
          inp._t = setTimeout(function () {
            route.arg = v; render();
            var q2 = el('q'); if (q2) { q2.focus(); q2.setSelectionRange(q2.value.length, q2.value.length); }
          }, 160);
        });
      }
    }
    syncMini();
  }

  function syncPlayer() {
    if (route.name === 'now') {
      var app = el('app'), top = app.scrollTop;
      render(); app.scrollTop = top;
    }
  }

  var MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  function arDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return iso || '—';
    return ar(parseInt(m[3], 10)) + ' ' + MONTHS[parseInt(m[2], 10) - 1] + ' ' + ar(parseInt(m[1], 10));
  }
  function syncMini() {
    var t = track(), mini = el('mini');
    if (!t) { mini.classList.remove('on'); el('app').classList.remove('with-mini'); document.body.classList.remove('has-mini'); return; }
    mini.classList.add('on'); el('app').classList.add('with-mini'); document.body.classList.add('has-mini');
    el('miniT').innerHTML = displayTitleHTML(t);
    el('miniS').textContent = (seriesInfo(t.series) || {}).name || '';
    el('miniArt').src = seriesCover(t.series);
    var my = el('miniYr'); if (my) my.textContent = yearOf(t.series);
    syncRecent();
    var ico = P.playing
      ? '<svg viewBox="0 0 24 24"><rect x="7" y="5" width="3.6" height="14" rx="1.2"/><rect x="13.4" y="5" width="3.6" height="14" rx="1.2"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>';
    el('miniBtn').innerHTML = ico;
    var fb = el('fab'); if (fb) fb.innerHTML = ico;
  }

  /* ---------------- navigation ---------------- */
  function go(hash, push) {
    var parts = hash.replace(/^#\/?/, '').split('/');
    route.name = parts[0] || 'home';
    route.arg = parts[1] ? decodeURIComponent(parts[1]) : null;
    if (push !== false) history.pushState({ r: hash }, '', hash);
    render();
    el('app').scrollTop = 0;
  }
  window.addEventListener('hashchange', function () { go(location.hash || '#/home', false); });
  window.addEventListener('popstate', function () { go(location.hash || '#/home', false); });

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-series],[data-play],[data-playall],[data-idx],[data-jump],[data-act],[data-speed],[data-sleep]');
    if (!t) return;
    if (t.hasAttribute('data-series')) { location.hash = '#/series/' + t.getAttribute('data-series'); return; }
    if (t.hasAttribute('data-playall')) {
      P.queue = tracksOf(t.getAttribute('data-playall')); playAt(0); location.hash = '#/now'; return;
    }
    if (t.hasAttribute('data-play')) {
      var id = t.getAttribute('data-play'), tr = byId[id];
      if (!tr) return;
      P.queue = tracksOf(tr.series);
      var i = P.queue.findIndex(function (x) { return x.id === id; });
      playAt(i < 0 ? 0 : i); location.hash = '#/now'; return;
    }
    if (t.hasAttribute('data-idx')) { playAt(+t.getAttribute('data-idx')); location.hash = '#/now'; return; }
    if (t.hasAttribute('data-jump')) { playAt(+t.getAttribute('data-jump')); return; }
    if (t.hasAttribute('data-speed')) { setSpeed(parseFloat(t.getAttribute('data-speed'))); return; }
    if (t.hasAttribute('data-sleep')) {
      var m = +t.getAttribute('data-sleep');
      sleepMins = m;
      clearTimeout(sleepT);
      if (m) {
        sleepEnd = Date.now() + m * 60000;
        sleepT = setTimeout(function () { if (P.playing) toggle(); sleepEnd = 0; toast('مؤقت النوم قفل الصوت.'); render(); }, m * 60000);
        toast('هيقف الصوت بعد ' + ar(m) + ' دقيقة');
      } else { sleepEnd = 0; toast('مؤقت النوم مقفول'); }
      render(); return;
    }
    var act = t.getAttribute('data-act');
    var cur = track();
    if (act === 'toggle') return toggle();
    if (act === 'back') return nudge(-15);
    if (act === 'fwd') return nudge(15);
    if (act === 'seek') {
      var w = t.getBoundingClientRect();
      var x = (e.clientX - w.left) / w.width; // direction ltr في الموجة
      return seekTo(x * (P.dur || (cur ? cur.dur : 0)));
    }
    if (act === 'repeat') {
      P.repeat = P.repeat === 'all' ? 'one' : (P.repeat === 'one' ? 'off' : 'all');
      toast(P.repeat === 'all' ? 'تكرار القائمة' : P.repeat === 'one' ? 'تكرار التلاوة' : 'التكرار مقفول');
      render(); return;
    }
    if (act === 'speed') {
      var opts = [0.75, 1, 1.25, 1.5, 2];
      var nx = opts[(opts.indexOf(S.speed) + 1) % opts.length];
      setSpeed(nx);
      if (P.mode === 'sc') toast('السرعة ' + speedLabel(nx) + ' — بتشتغل على الملف الصوتي؛ ساوند كلاود مش بيسمح بيها');
      else toast('السرعة ' + speedLabel(nx));
      return;
    }
    if (act === 'fav') {
      if (!cur) return;
      var k = S.fav.indexOf(cur.id);
      if (k >= 0) { S.fav.splice(k, 1); toast('اتشالت من المفضلة'); }
      else { S.fav.push(cur.id); toast('اتحفظت في المفضلة'); }
      save(); render(); return;
    }
    if (act === 'share') {
      if (!cur) return;
      var data = { title: displayTitle(cur), text: displayTitle(cur) + ' — الشيخ محمد عادل إبراهيم', url: cur.soundcloud || location.href };
      if (navigator.share) navigator.share(data).catch(function () {});
      else { navigator.clipboard && navigator.clipboard.writeText(data.url); toast('اتنسخ اللينك'); }
      return;
    }
    if (act === 'clear-recent') { S.recent = []; save(); toast('اتمسح'); render(); return; }
    if (act === 'clearq') { route.arg = ''; render(); var q0 = el('q'); if (q0) q0.focus(); return; }
    if (act === 'share-app') {
      var d = { title: 'تطبيق الشيخ محمد عادل إبراهيم', text: 'تلاوات الشيخ محمد عادل إبراهيم', url: location.href };
      if (navigator.share) navigator.share(d).catch(function () {});
      else { navigator.clipboard && navigator.clipboard.writeText(location.href); toast('اتنسخ اللينك'); }
      return;
    }
  });

  el('miniBtn').addEventListener('click', function (e) { e.stopPropagation(); toggle(); });
  el('mini').addEventListener('click', function (e) {
    if (e.target.closest('#miniBtn')) return;
    location.hash = '#/now';
  });

  // حفظ المكان كل ٥ ثواني
  setInterval(function () {
    var t = track();
    if (t && P.pos > 3) { S.pos[t.id] = P.pos; save(); }
  }, 5000);

  // تحديث موضع ساوند كلاود
  setInterval(function () {
    if (P.mode === 'sc' && scW && scReady && P.playing) {
      try { scW.getPosition(function (ms) { P.pos = (ms || 0) / 1000; if (route.name === 'now') updateTimes(); }); } catch (e) {}
    }
  }, 500);

  function updateTimes() {
    var wrap = document.querySelector('.wavewrap');
    if (!wrap) return;
    var t = track(); if (!t) return;
    var total = P.dur || t.dur || 0, pct = total ? Math.min(1, P.pos / total) : 0;
    var elx = wrap.querySelector('.times .el'), totx = wrap.querySelector('.times .tot');
    if (elx) elx.textContent = ar(hms(P.pos));
    if (totx) totx.textContent = ar(hms(t.dur || total));
    var bars = wrap.querySelectorAll('.wave i');
    var played = pct > 0 ? Math.max(1, Math.round(bars.length * pct)) : 0;
    bars.forEach(function (b, i) { b.classList.toggle('p', i < played); });
    var ring = document.querySelector('.artring svg.ring rect:last-of-type');
    if (ring) ring.setAttribute('stroke-dasharray', (pct * 660).toFixed(1) + ' 660');
  }

  /* ---------------- boot ---------------- */
  loadData().then(function () {
    if (D.tracks.length) {
      var last = S.lastId && byId[S.lastId];
      if (last) {
        P.queue = tracksOf(last.series);
        P.i = P.queue.findIndex(function (x) { return x.id === last.id; });
        P.pos = S.pos[last.id] || 0; P.dur = last.dur;
      }
    }
    if (!location.hash) history.replaceState({ r: '#/home' }, '', '#/home');
    go(location.hash || '#/home', false);
    setTimeout(function () { el('splash').classList.add('hide'); }, 350);
    syncMini();
  });
})();

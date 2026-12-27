/**
 * えいごで はなそう
 *  - おだいを みて、じぶんで かんがえた えいごを ろくおん → きいて → とっておく
 *  - 声は「こえ」シートに 保存（Code.gs の addVoice / getVoice / replyVoice / removeVoice）。あいことばを 入れた どの端末でも きける
 *  - おくる前の 声と、いちど きいた 声は この端末（IndexedDB hw-english）にも おく。電波が ないとき・API が 古いときは ここに ためて、あとで じどうで おくる
 *  - 録音形式は ブラウザごとに ちがう（iPhone=mp4 / PC=webm）ので、16kHz モノラルの IMA ADPCM（1びょう 8KB）に そろえてから しまう
 *  - はなした 日の かず＝もらえた シール（Program.gs の english.stickers の じゅん）。★・達成率には 入らない
 */
var EN = (function () {
  'use strict';
  var o = null, theme = 0, rec = null, stream = null, ctx = null, tick = 0, take = null, url = '', player = null, asking = 0, local = [], sending = false, more = false, lastPull = 0;
  var RATE = 16000;
  function conf() { return P().english || { themes: [] }; }
  function maxSec() { return conf().seconds || 30; }
  function $(s) { return o && o.querySelector(s); }

  /* ---- 保存（IndexedDB） ---- */
  function db() {
    return new Promise(function (ok, ng) {
      var r = indexedDB.open('hw-english', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('takes', { keyPath: 'id' }); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { ng(r.error); };
    });
  }
  function run(mode, f) {
    return db().then(function (d) {
      return new Promise(function (ok, ng) {
        var t = d.transaction('takes', mode), q = f(t.objectStore('takes'));
        t.oncomplete = function () { d.close(); ok(q.result); };
        t.onerror = t.onabort = function () { d.close(); ng(t.error); };
      });
    });
  }
  function list() { return run('readonly', function (s) { return s.getAll(); }).then(function (a) { return a; }); }

  /* ---- おと ---- */
  function say(text) {
    if (!window.speechSynthesis) return;
    speechSynthesis.cancel(); var u = new SpeechSynthesisUtterance(text.replace(/…/g, '')); u.lang = 'en-US'; u.rate = 0.8;
    var v = speechSynthesis.getVoices().filter(function (x) { return /^en[-_]US/.test(x.lang); })[0]; if (v) u.voice = v;
    speechSynthesis.speak(u);
  }
  function hush() { if (window.speechSynthesis) speechSynthesis.cancel(); playNo++; if (player) { player.onended = null; player.pause(); } if (url) { URL.revokeObjectURL(url); url = ''; } }
  var playNo = 0;
  /** t の 声を ならす。mode: 'kid'（ふつう）/ 'chip'（リス）/ 'bear'（くま） */
  function play(t, done, mode) {
    hush(); var my = playNo;
    // iPhone は タップの しゅんかんに ならし始めないと 音が 出ないので、さきに 無音を ならして ゆるしを もらっておく
    if (!player) player = new Audio();
    player.src = SILENT; player.play().catch(function () {});
    return body(t).then(function (d) {
      if (my !== playNo) return;
      url = URL.createObjectURL(wav(d)); player.src = url;
      player.preservesPitch = player.webkitPreservesPitch = false; player.playbackRate = { chip: 1.5, bear: .72 }[mode] || 1;
      player.onended = function () { if (done) done(); };
      return player.play();
    }).catch(function () { if (my !== playNo) return; toast('いまは きけないみたい。あとで もういちど おしてね', true); if (done) done(); });
  }
  /** 声の本体：手もと → なければ シートから */
  function body(t) {
    if (t.data) return Promise.resolve(t.data);
    var l = local.filter(function (x) { return x.id === t.id; })[0]; if (l && l.data) return Promise.resolve(l.data);
    return call('getVoice', t.id).then(function (r) { keep(Object.assign({}, t, { data: r.data, sent: true })); return r.data; });
  }

  /* ---- 声の 形式（IMA ADPCM） ---- */
  var STEP = [7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767];
  var IDX = [-1,-1,-1,-1,2,4,6,8];
  function apply(st, c) { var s = STEP[st.i], d = s >> 3; if (c & 4) d += s; if (c & 2) d += s >> 1; if (c & 1) d += s >> 2; st.p = Math.max(-32768, Math.min(32767, st.p + (c & 8 ? -d : d))); st.i = Math.max(0, Math.min(88, st.i + IDX[c & 7])); }
  function encode(f) {
    var st = { p: 0, i: 0 }, out = new Uint8Array(Math.ceil(f.length / 2));
    for (var n = 0; n < f.length; n++) {
      var d = Math.round(Math.max(-1, Math.min(1, f[n])) * 32767) - st.p, c = 0, s = STEP[st.i];
      if (d < 0) { c = 8; d = -d; } if (d >= s) { c |= 4; d -= s; } s >>= 1; if (d >= s) { c |= 2; d -= s; } s >>= 1; if (d >= s) c |= 1;
      apply(st, c); out[n >> 1] |= n & 1 ? c << 4 : c;
    }
    var b = ''; for (n = 0; n < out.length; n += 8192) b += String.fromCharCode.apply(null, out.subarray(n, n + 8192)); return btoa(b);
  }
  function wavOf(pcm) {
    var v = new DataView(new ArrayBuffer(44)); function s(o, x) { for (var i = 0; i < x.length; i++) v.setUint8(o + i, x.charCodeAt(i)); }
    s(0, 'RIFF'); v.setUint32(4, 36 + pcm.byteLength, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, pcm.byteLength, true);
    return new Blob([v, pcm], { type: 'audio/wav' });
  }
  function wav(b64) {
    var b = atob(b64), pcm = new Int16Array(b.length * 2), st = { p: 0, i: 0 };
    for (var n = 0; n < pcm.length; n++) { var c = b.charCodeAt(n >> 1); apply(st, n & 1 ? c >> 4 : c & 15); pcm[n] = st.p; }
    return wavOf(pcm);
  }
  var SILENT = URL.createObjectURL(wavOf(new Int16Array(800)));
  /** 録音した ファイル → 16kHz モノラル。まえ・うしろの 無音を けずり、ちいさい声は 大きくする */
  function convert(buf) {
    var c = new (window.AudioContext || window.webkitAudioContext)();
    return new Promise(function (ok, ng) { var p = c.decodeAudioData(buf, ok, ng); if (p && p.catch) p.catch(ng); }).then(function (a) {
      c.close(); var ch = a.getChannelData(0), k = a.sampleRate / RATE, n = Math.min(Math.floor(ch.length / k), RATE * (maxSec() + 1)), f = new Float32Array(n), peak = 0, i, j;
      for (i = 0; i < n; i++) { var s = Math.floor(i * k), e = Math.max(s + 1, Math.floor((i + 1) * k)), x = 0; for (j = s; j < e; j++) x += ch[j]; f[i] = x / (e - s); peak = Math.max(peak, Math.abs(f[i])); }
      var th = Math.max(.012, peak * .06), a0 = 0, b0 = n - 1;
      if (peak > .03) { while (a0 < n && Math.abs(f[a0]) < th) a0++; while (b0 > a0 && Math.abs(f[b0]) < th) b0--; a0 = Math.max(0, a0 - RATE * .25); b0 = Math.min(n, b0 + RATE * .35); f = f.slice(a0, b0); }
      var g = peak > .01 ? Math.min(5, .85 / peak) : 1; for (i = 0; i < f.length; i++) f[i] *= g;
      return { data: encode(f), sec: Math.max(1, Math.round(f.length / RATE)) };
    }, function (e) { c.close(); throw e; });
  }

  /* ---- 声の いちらん・おくる ---- */
  function shared() { return Array.isArray(DATA && DATA.voices); }           // API が 声に たいおう しているか
  function unsent() { return local.filter(function (x) { return !x.sent; }); }
  /** シートの声 ＋ まだ おくれていない声（あたらしい じゅん） */
  function all() {
    var a = (shared() ? DATA.voices : local).slice(), ids = {}; a.forEach(function (x) { ids[x.id] = 1; });
    unsent().forEach(function (x) { if (!ids[x.id]) a.push(x); });
    return a.sort(function (x, y) { return x.date !== y.date ? (x.date < y.date ? 1 : -1) : x.id < y.id ? 1 : -1; });
  }
  function days() { var d = {}; all().forEach(function (x) { d[x.date] = 1; }); return Object.keys(d).length; }
  function did(d) { return all().some(function (x) { return x.date === d; }); }
  /** この端末に おぼえる（IndexedDB が つかえなくても うごく） */
  function keep(t) { local = local.filter(function (x) { return x.id !== t.id; }).concat(t); return run('readwrite', function (s) { return s.put(t); }).catch(function () {}); }
  function drop(id) { local = local.filter(function (x) { return x.id !== id; }); return run('readwrite', function (s) { return s.delete(id); }).catch(function () {}); }
  function meta(t) { return { id: t.id, date: t.date, icon: t.icon, ja: t.ja, en: t.en, sec: t.sec, data: t.data }; }
  function took(fresh) { if (fresh && Array.isArray(fresh.voices)) DATA.voices = fresh.voices; }
  /** ためてある 声を 1つずつ おくる。しっぱいしたら のこして、つぎに ひらいたとき また おくる */
  function flush() {
    if (sending || !DATA || !shared() || !unsent().length) return; sending = true;
    var t = unsent().sort(function (a, b) { return a.id < b.id ? -1 : 1; })[0];
    call('addVoice', meta(t)).then(function (f) { took(f); t.sent = true; return keep(t); }).then(function () { sending = false; refresh(); flush(); })
      .catch(function (e) { sending = false; if (window.console) console.warn('english: まだ おくれていません', e && e.message); });
  }
  /** ほかの端末の あたらしい声・おへんじを よみなおす */
  function pull() {
    if (!shared() || Date.now() - lastPull < 15000) return; lastPull = Date.now();
    call('getData').then(function (f) {
      var a = JSON.stringify([DATA.voices, DATA.comments.length]); took(f); if (f.comments.length > DATA.comments.length) DATA.comments = f.comments;
      if (a !== JSON.stringify([DATA.voices, DATA.comments.length])) refresh();
    }).catch(function () {});
  }
  /** きいている・かいている さいちゅうは 画面を かきかえない */
  function refresh() {
    var f = document.activeElement; if (o || document.querySelector('.overlay') || document.querySelector('.en-row.on') || (f && /TEXTAREA|INPUT|SELECT/.test(f.tagName))) return;
    if (VIEW !== 'math') render();
  }
  function init() {
    list().catch(function () { return []; }).then(function (a) {
      var have = {}; local.forEach(function (x) { have[x.id] = 1; }); local = local.concat(a.filter(function (x) { return !have[x.id]; }));
      if (unsent().length || !shared()) refresh(); flush();
    });
  }

  /** マイクを かならず はなす（つけっぱなしに しない） */
  function release() {
    clearInterval(tick); asking++;
    if (rec) { rec.onstop = null; if (rec.state !== 'inactive') rec.stop(); rec = null; }
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    if (ctx) { ctx.close(); ctx = null; }
  }
  function close() { release(); hush(); take = null; if (o) o.remove(); o = null; flush(); }

  /* ---- がめん ---- */
  function shell(html) {
    if (!o) {
      o = overlay('', 'en');
      // そとがわを さわっても とじない（ろくおんが きえないように）
      o.addEventListener('click', function (e) { if (e.target === o) e.stopImmediatePropagation(); }, true);
    }
    $('.dialog').innerHTML = '<button class="en-x" aria-label="とじる">✕</button>' + html;
    $('.en-x').onclick = close;
    if (window.DOG3D) DOG3D.scan();
  }
  function head(t) {
    return '<div class="en-dog">' + dogFaceHtml() + '</div><div class="en-ja">' + t.icon + ' ' + esc(t.ja) + '</div>' +
      '<button class="en-q" data-say="' + esc(t.en) + '">🔊 ' + esc(t.en) + '</button>' +
      (t.tips ? '<ol class="en-tips">' + t.tips.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>' : '');
  }
  function bindSay() { [].forEach.call(o.querySelectorAll('[data-say]'), function (b) { b.onclick = function () { hush(); say(b.getAttribute('data-say')); }; }); }

  function open() {
    if (!conf().themes.length) return;
    theme = Math.floor(parseD(DATA.today).getTime() / 86400000) % conf().themes.length; topic();
  }
  function topic() {
    release(); hush(); take = null; var t = conf().themes[theme];
    shell(head(t) +
      '<button class="en-hint">💡 いいかたの ヒント</button>' +
      '<div class="en-help" hidden><button class="en-start" data-say="' + esc(t.start) + '">' + esc(t.start) + '</button><div class="en-words">' +
      t.words.map(function (w) { return '<button data-say="' + esc(w) + '">' + esc(w) + '</button>'; }).join('') + '</div><div class="muted">おすと きけるよ。… の ところは じぶんで かんがえてね！</div></div>' +
      '<button class="en-rec"><i></i></button><div class="en-lb">2つ 3つ つなげて はなして みよう！</div>' +
      '<div class="acts"><button class="no" id="enNext">🔀 べつの おだい</button><button class="no" id="enOld">🎧 まえの こえ</button></div>');
    bindSay();
    $('.en-hint').onclick = function () { $('.en-help').hidden = false; this.remove(); };
    $('.en-rec').onclick = record;
    $('#enNext').onclick = function () { theme = (theme + 1) % conf().themes.length; topic(); };
    $('#enOld').onclick = history;
  }
  function micError(e) {
    release(); if (!o) return;
    var no = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
    shell('<div style="font-size:60px">🎤</div><div class="q">' + (no ? 'マイクを つかう おゆるしが いるよ' : 'マイクが つかえないみたい') + '</div>' +
      '<div class="muted">おうちの ひとに みて もらってね</div><div class="muted" style="margin:8px 0 14px">（おとなの方へ：' + (no ? 'ブラウザの設定で、このページのマイクを「許可」にしてください' : 'マイクの接続と、ブラウザが録音に対応しているかをご確認ください') + '）</div>' +
      '<div class="acts"><button class="yes" id="enBack">もどる</button></div>');
    $('#enBack').onclick = topic;
  }
  function record() {
    hush(); release(); var my = asking;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) return micError();
    $('.en-rec').disabled = true; $('.en-lb').textContent = 'マイクを じゅんび しているよ…';
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (s) {
      if (my !== asking || !o) { s.getTracks().forEach(function (t) { t.stop(); }); return; }   // まっている あいだに とじた
      stream = s; start();
    }).catch(function (e) { if (my === asking) micError(e); });
  }
  function start() {
    var t = conf().themes[theme], chunks = [], peak = 0, an = null, buf = null, t0;
    var type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].filter(function (x) { return MediaRecorder.isTypeSupported(x); })[0];
    rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 64000 } : {});
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); if (ctx.resume) ctx.resume(); an = ctx.createAnalyser(); an.fftSize = 512; buf = new Uint8Array(512); ctx.createMediaStreamSource(stream).connect(an); } catch (e) { an = null; }
    shell(head(t) + '<div class="en-bars">' + '<i></i>'.repeat(13) + '</div><button class="en-rec on"><i></i></button><div class="en-lb">きいているよ… おわったら おしてね</div><div class="en-time"><i></i></div>');
    $('.en-q').disabled = true;                                   // お手本の こえが ろくおんに 入らないように
    var bars = o.querySelectorAll('.en-bars i'), r = rec;
    r.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    r.onerror = function (e) { micError(e.error); };
    r.onstop = function () {
      var b = new Blob(chunks, { type: r.mimeType || type || 'audio/webm' }); rec = null; release();
      if (!b.size) return micError();
      if (o) { $('.en-lb').textContent = 'ちょっと まってね…'; $('.en-rec').disabled = true; }
      var my = asking;
      new Response(b).arrayBuffer().then(convert).then(function (c) {
        if (!o || my !== asking) return;
        take = { id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), date: DATA.today, icon: t.icon, ja: t.ja, en: t.en, sec: c.sec, data: c.data, reply: '', replyTs: '', sent: false }; review(an && peak < 4);
      }).catch(function (e) { if (my === asking) micError(e); });
    };
    function stop() { if (r.state !== 'inactive') r.stop(); }
    r.start(); t0 = Date.now(); $('.en-rec').onclick = function () { if (Date.now() - t0 > 500) stop(); };
    tick = setInterval(function () {
      if (!o || !document.contains(o)) return close();
      var e = (Date.now() - t0) / 1000, v = 0;
      if (an) { an.getByteTimeDomainData(buf); for (var i = 0; i < buf.length; i++) v = Math.max(v, Math.abs(buf[i] - 128)); peak = Math.max(peak, v); }
      for (i = 0; i < bars.length; i++) bars[i].style.height = Math.max(8, Math.min(46, 8 + v * (1 - Math.abs(i - 6) / 9) * (.6 + Math.random() * .7))) + 'px';
      $('.en-time i').style.width = Math.min(100, e / maxSec() * 100) + '%';
      if (e >= maxSec()) stop();
    }, 90);
  }
  function review(quiet) {
    shell('<div class="en-dog">' + dogFaceHtml() + '</div><div class="q">' + (quiet ? 'こえが ちいさかったかも。<br>きいて みよう！' : pick(['えいごで はなせたね！', 'じぶんで かんがえて いえたね！', 'しばまるも きいていたよ！'])) + '</div>' +
      '<button class="en-play" id="enPlay">▶ じぶんの こえを きく</button>' +
      '<div class="en-voice"><button data-m="chip"><b>🐿️</b>リスの こえ</button><button data-m="bear"><b>🐻</b>くまの こえ</button></div>' +
      '<div class="acts"><button class="no" id="enAgain">🎤 もういちど</button><button class="yes" id="enSave">⭕ とっておく</button></div>');
    if (window.DOG3D && !quiet) DOG3D.play('happy', 2200, o);
    $('#enPlay').onclick = function () { var b = this; b.textContent = '🔊 きいているよ…'; play(take, function () { b.textContent = '▶ もういちど きく'; }); };
    [].forEach.call(o.querySelectorAll('[data-m]'), function (b) { b.onclick = function () { $('#enPlay').textContent = '▶ じぶんの こえを きく'; play(take, null, b.getAttribute('data-m')); }; });
    $('#enAgain').onclick = topic;
    $('#enSave').onclick = function () {
      this.disabled = true; var first = !did(take.date), n = days(); hush(); keep(take); take = null;
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      flush(); if (first && seals().length) gift(n); else { close(); render(); sound('level'); confetti(14); toast('🎤 とっておいたよ！'); }
    };
  }

  /* ---- シール：はなした 日の かずだけ もらえる（れんぞくで なくて いい。へらない） ---- */
  function seals() { return (conf().stickers || []).map(function (s) { var i = s.indexOf(' '); return { icon: s.slice(0, i), en: s.slice(i + 1) }; }); }
  function seal(n) { var a = seals(); return a[n % a.length]; }
  function kira(n) { return n % 7 === 6; }
  function gift(n) {
    var s = seal(n);
    shell('<div class="q">きょうの シールが とどいたよ！</div><button class="en-gift" aria-label="あける">🎁</button><div class="en-lb">おして あけよう</div>');
    $('.en-x').onclick = finish; function finish() { close(); render(); }
    $('.en-gift').onclick = function () {
      shell('<div class="q">' + (kira(n) ? '✨ キラキラ シール ✨' : 'シールを ゲット！') + '</div><div class="en-got' + (kira(n) ? ' kira' : '') + '">' + s.icon + '</div><button class="en-word" data-say="' + esc(s.en) + '">🔊 ' + esc(s.en) + '</button>' +
        '<div class="muted" style="margin-bottom:14px">これまで ' + (n + 1) + 'まい あつめたよ。つぎの シールは なにかな？</div><div class="acts"><button class="yes" id="enEnd">やったー！</button></div>');
      bindSay(); say(s.en); sound('level'); confetti(kira(n) ? 40 : 20); $('.en-x').onclick = $('#enEnd').onclick = finish;
    };
  }
  function sealBook() {
    if (!seals().length) return ''; var n = days(), h = '', page = Math.floor(Math.max(0, n - 1) / 28), i;
    for (i = page * 28; i < page * 28 + 28; i++) h += i < n ? '<button class="' + (kira(i) ? 'kira' : '') + '" data-say="' + esc(seal(i).en) + '" aria-label="' + esc(seal(i).en) + '">' + seal(i).icon + '</button>' : '<div class="no' + (i === n ? ' next' : '') + (kira(i) ? ' kira' : '') + '">' + (kira(i) ? '✨' : '?') + '</div>';
    return '<div class="card" id="enSeals"><h3>🌟 えいご シールちょう' + (page ? '（' + (page + 1) + 'さつめ）' : '') + '</h3><div class="muted" style="margin-bottom:10px">' + (n ? 'これまで ' + n + 'まい！ おすと えいごが きけるよ' : 'えいごで はなすと、1にち 1まい もらえるよ') + '</div><div class="seals">' + h + '</div></div>';
  }
  function history() {
    release(); hush(); var a = all().slice(0, 40);
    shell('<div class="q">🎧 まえの こえ</div>' + (a.length ? '<div class="en-list">' + a.map(row).join('') + '</div>' : '<div class="muted" style="margin-bottom:14px">まだ ないよ。はなして みよう！</div>') +
      '<div class="acts"><button class="yes" id="enBack">もどる</button></div>');
    $('#enBack').onclick = topic; bindList(o, a);
  }
  function replies(t) { return String(t.reply || '').split(' ').filter(Boolean).map(function (x) { var p = x.split(':'); return { who: p[0], s: p[1] || '' }; }); }
  function row(t) {
    var r = replies(t), nw = r.length && t.replyTs > LS.get('hw-read', '');
    return '<button class="en-row' + (nw ? ' new' : '') + '" data-take="' + esc(t.id) + '"><b>▶</b><span>' + esc(t.icon) + ' ' + esc(t.ja) + '<small>' + md(t.date) + '・' + t.sec + 'びょう</small></span>' +
      (r.length ? '<span class="rp">' + (nw ? '🆕 ' : '') + r.map(function (x) { return esc(x.who) + ' <b>' + esc(x.s) + '</b>'; }).join('<br>') + '</span>' : '') + '</button>';
  }
  /** 「おもいで」タブに 出す：シールちょう と こえ */
  function memory() {
    if (!conf().themes.length) return ''; var a = all(), n = more ? a.length : 7;
    return '<div class="card" id="enMine"><h3>🎧 じぶんの えいご</h3>' + (a.length ? a.slice(0, n).map(row).join('') + (a.length > n ? '<button class="en-more" id="enMore">もっと みる（あと ' + (a.length - n) + '）</button>' : '') : '<div class="muted">まだ ないよ。「きょう」の 🎤 から はなして みよう！</div>') + '</div>' + sealBook();
  }
  function bindList(root, a) {
    [].forEach.call(root.querySelectorAll('[data-take]'), function (b) {
      b.onclick = function () {
        var t = a.filter(function (x) { return String(x.id) === b.getAttribute('data-take'); })[0], was = b.classList.contains('on');
        [].forEach.call(root.querySelectorAll('.en-row.on'), function (x) { x.classList.remove('on'); x.querySelector('b').textContent = '▶'; });
        hush(); if (was) return; b.classList.add('on'); b.querySelector('b').textContent = '■';
        play(t, function () { b.classList.remove('on'); b.querySelector('b').textContent = '▶'; });
      };
    });
  }

  /* ---- render() の あとに よばれる ---- */
  var STAMPS = ['👏', '💖', '🌟', '💯', '😆'];
  function after() {
    var m = document.getElementById('enMine'), s = document.getElementById('enSeals');
    if (s) [].forEach.call(s.querySelectorAll('[data-say]'), function (b) { b.onclick = function () { hush(); say(b.getAttribute('data-say')); }; });
    if (m) { bindList(m, all()); var x = document.getElementById('enMore'); if (x) x.onclick = function () { more = true; render(); }; pull(); }
    adult();
  }
  /* ---- おとなよう：きく・スタンプ・ほぞん・けす ---- */
  function adult() {
    var el = document.getElementById('enAdult'); if (!el) return; var a = all().slice(0, more ? 999 : 10), who = LS.get('hw-en-who', 'ママ'), total = all().length;
    el.innerHTML = (shared() ? '' : '<div class="notice">⚠ Apps Script（Code.gs）が古いため、いまは録音した端末でしか聞けません。更新すると、たまっている録音は自動で共有されます。</div>') +
      (a.length ? '<label>スタンプを送る人</label><select id="enWho"><option>ママ</option><option' + (who === 'パパ' ? ' selected' : '') + '>パパ</option></select>' : '<div class="muted">まだ録音はありません。</div>') +
      a.map(function (t) {
        var on = replies(t).filter(function (r) { return r.who === who; }).map(function (r) { return r.s; })[0], wait = unsent().some(function (x) { return x.id === t.id; });
        return '<div class="en-arow">' + row(t) + (wait ? '<div class="muted" style="flex:1">この端末にだけあります（未送信）</div>' : '<div class="en-stamps">' + STAMPS.map(function (s) { return '<button class="' + (s === on ? 'on' : '') + '" data-st="' + esc(t.id) + '" data-s="' + s + '">' + s + '</button>'; }).join('') + '</div>') +
          '<button class="btn sub" data-dl="' + esc(t.id) + '">保存</button><button class="btn sub" data-del="' + esc(t.id) + '">削除</button></div>';
      }).join('') + (total > a.length ? '<button class="btn sub" id="enAll">すべて表示（' + total + '件）</button>' : '');
    if (!a.length) { pull(); return; }
    bindList(el, a); document.getElementById('enWho').onchange = function () { LS.set('hw-en-who', this.value); adult(); };
    var all2 = document.getElementById('enAll'); if (all2) all2.onclick = function () { more = true; adult(); };
    function each(k, f) { [].forEach.call(el.querySelectorAll('[' + k + ']'), function (b) { b.onclick = function () { f(a.filter(function (x) { return x.id === b.getAttribute(k); })[0], b); }; }); }
    each('data-st', function (t, b) {
      var s = b.classList.contains('on') ? '' : b.getAttribute('data-s');
      call('replyVoice', t.id, who, s).then(function (f) { took(f); if (!document.querySelector('#enAdult .en-row.on')) adult(); toast(s ? 'スタンプを送りました ' + s : 'スタンプを取り消しました'); }).catch(function () { toast('送れませんでした。もう一度お試しください', true); });
    });
    each('data-dl', function (t) {
      body(t).then(function (d) {
        var u = URL.createObjectURL(wav(d)), l = document.createElement('a'); l.href = u; l.download = 'english-' + t.date + '-' + t.id + '.wav';
        document.body.appendChild(l); l.click(); l.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
      }).catch(function () { toast('保存できませんでした', true); });
    });
    each('data-del', function (t) {
      confirmBox(md(t.date) + ' の録音を削除しますか？<br><small>すべての端末から消え、元に戻せません</small>', '削除', 'やめる', function () {
        hush(); var wait = unsent().some(function (x) { return x.id === t.id; });
        (wait || !shared() ? Promise.resolve() : call('removeVoice', t.id).then(took)).then(function () { return drop(t.id); }).then(function () { adult(); toast('削除しました'); }).catch(function () { toast('削除できませんでした', true); });
      });
    });
    pull();
  }
  function card() {
    if (!conf().themes.length) return ''; var ok = did(DATA.today), n = days();
    return '<button class="en-card" onclick="EN.open()"><span class="ic">🎤</span><span><b>えいごで はなそう</b><small>' + (ok ? 'きょうも はなせたね！ シール ' + n + 'まい' : seals().length ? 'はなすと、きょうの シールが もらえるよ' + (kira(n) ? '（キラキラの ひ！）' : '') : 'じぶんで かんがえた えいごを ろくおん しよう') + '</small></span>' + '<span class="ok">' + (ok ? (seals().length ? seal(n - 1).icon : '💮') : '🎁') + '</span>' + '</button>';
  }
  function adultCard() {
    return conf().themes.length ? '<div class="card"><h3>🎤 えいごの録音</h3><div class="muted" style="margin-bottom:8px">スタンプを押すと、子どもの「おもいで」に届きます。録音は記録シートの「こえ」タブに保存され、あいことばを入れた端末ならどこでも聞けます。</div><div id="enAdult"></div></div>' : '';
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden && rec && rec.state === 'recording') rec.stop(); });
  /** タブを かえるとき：音を とめる */
  function leave() { hush(); }
  function want() { return conf().themes.length && !did(DATA.today); }
  return { open: open, card: card, after: after, memory: memory, adultCard: adultCard, init: init, leave: leave, want: want };
})();

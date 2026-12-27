/**
 * しばまる 3D（外部ライブラリなしの WebGL）
 *  - からだは 数式（SDF）から メッシュを つくり、骨（ボーン）で うごかす。毛は うすい層を かさねて 表現（シェルファー）
 *  - index.html の <span class="d3" data-mode="yard|big|face|walk" data-size data-acc data-emoji data-badge> を 見つけて 3D に さしかえる
 *  - WebGL が 使えない端末では なにもしない（span の 中の 絵文字が そのまま 出る）
 *  - げい・しぐさの 追加は POSES に 1つ たす だけ（Program.gs の tricks[].anim と 同じ名前）
 *  - きせかえの 追加は ITEMS に（ない id は 絵文字を あたまに のせる）
 */
(function () {
  'use strict';
  var root = document.documentElement;
  function off() { root.classList.remove('d3-on'); root.classList.add('d3-off'); }

  /* ================= ちいさな 行列・ベクトル ================= */
  function I() { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
  function mul(a, b) {
    var o = new Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++)
      o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
    return o;
  }
  function T(x, y, z) { return [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]; }
  function S(x, y, z) { return [x,0,0,0, 0,y,0,0, 0,0,z,0, 0,0,0,1]; }
  function RX(a) { var c = Math.cos(a), s = Math.sin(a); return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]; }
  function RY(a) { var c = Math.cos(a), s = Math.sin(a); return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]; }
  function RZ(a) { var c = Math.cos(a), s = Math.sin(a); return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]; }
  function chain() { var m = arguments[0]; for (var i = 1; i < arguments.length; i++) m = mul(m, arguments[i]); return m; }
  function pt(m, p) { return [m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12], m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13], m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]]; }
  function dir(m, p) { return [m[0]*p[0]+m[4]*p[1]+m[8]*p[2], m[1]*p[0]+m[5]*p[1]+m[9]*p[2], m[2]*p[0]+m[6]*p[1]+m[10]*p[2]]; }
  function norm(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0]/l, v[1]/l, v[2]/l]; }
  function cross(a, b) { return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function ss(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function mix(a, b, t) { return a + (b - a) * t; }
  function mix3(a, b, t) { return [mix(a[0],b[0],t), mix(a[1],b[1],t), mix(a[2],b[2],t)]; }
  function hex(h) { return [1, 3, 5].map(function (i) { return Math.pow(parseInt(h.substr(i, 2), 16) / 255, 2.2); }); }

  /* ================= 骨（まえ＝+Z、うえ＝+Y、じめん＝y0） ================= */
  var B = { hips: 0, chest: 1, neck: 2, head: 3, jaw: 4, earL: 5, earR: 6, fLu: 7, fLl: 8, fRu: 9, fRl: 10, bLu: 11, bLl: 12, bRu: 13, bRl: 14, tail1: 15, tail2: 16 };
  var PIV = [[0,.62,-.36],[0,.66,.05],[0,.82,.26],[0,1.0,.42],[0,1.03,.64],[.24,1.42,.46],[-.24,1.42,.46],
    [.165,.54,.24],[.165,.29,.24],[-.165,.54,.24],[-.165,.29,.24],[.17,.52,-.38],[.185,.27,-.47],[-.17,.52,-.38],[-.185,.27,-.47],[0,.78,-.58],[0,1.06,-.74]];
  var PAR = [-1,0,1,2,3,3,3,1,7,1,9,0,11,0,13,0,15];

  /* ================= かたち（SDF） ================= */
  // cap: a→b の カプセル（はんけい ra→rb）、sc: つぶし
  function cap(bone, a, b, ra, rb, sc) {
    var ba = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], bb = ba[0]*ba[0] + ba[1]*ba[1] + ba[2]*ba[2] || 1e-9;
    var c = [(a[0]+b[0])/2, (a[1]+b[1])/2, (a[2]+b[2])/2], ms = sc ? Math.min(sc[0], sc[1], sc[2]) : 1;
    return { bone: bone, d: function (x, y, z) {
      if (sc) { x = c[0] + (x-c[0])/sc[0]; y = c[1] + (y-c[1])/sc[1]; z = c[2] + (z-c[2])/sc[2]; }
      var px = x-a[0], py = y-a[1], pz = z-a[2], t = clamp((px*ba[0]+py*ba[1]+pz*ba[2])/bb, 0, 1);
      return (Math.hypot(px-ba[0]*t, py-ba[1]*t, pz-ba[2]*t) - (ra + (rb-ra)*t)) * ms;
    } };
  }
  function ball(bone, c, r, sc) { return cap(bone, c, c, r, r, sc); }
  function both(f) { return [f(1), f(-1)]; }
  function smin(a, b, k) { var h = Math.max(k - Math.abs(a-b), 0) / k; return Math.min(a, b) - h*h*k*.25; }
  function blend(prims, k, cut) {
    return function (x, y, z) {
      var d = prims[0].d(x, y, z);
      for (var i = 1; i < prims.length; i++) d = smin(d, prims[i].d(x, y, z), k);
      if (cut) for (i = 0; i < cut.length; i++) d = -smin(-d, cut[i].d(x, y, z), .03);
      return d;
    };
  }
  var bodyP = [
    cap(B.hips, [0,.62,-.42], [0,.64,-.18], .245, .25),
    cap(B.chest, [0,.65,-.05], [0,.66,.22], .26, .285),
    ball(B.chest, [0,.68,.32], .25),
    cap(B.neck, [0,.78,.28], [0,1.02,.42], .25, .23)
  ];
  both(function (s) {
    var f = s > 0;
    bodyP.push(cap(f ? B.fLu : B.fRu, [.155*s,.56,.24], [.165*s,.31,.24], .125, .098));
    bodyP.push(cap(f ? B.fLl : B.fRl, [.165*s,.29,.24], [.165*s,.10,.25], .094, .088));
    bodyP.push(ball(f ? B.fLl : B.fRl, [.165*s,.075,.29], .1, [1.0,.74,1.18]));
    bodyP.push(cap(f ? B.bLu : B.bRu, [.15*s,.54,-.38], [.185*s,.33,-.38], .205, .14, [.85,1,1]));
    bodyP.push(cap(f ? B.bLl : B.bRl, [.185*s,.27,-.45], [.185*s,.11,-.44], .1, .082));
    bodyP.push(ball(f ? B.bLl : B.bRl, [.185*s,.075,-.38], .1, [1.0,.74,1.2]));
  });
  var headP = [
    ball(B.head, [0,1.2,.5], .37, [1.1,.96,.96]),
    ball(B.head, [.205,1.075,.57], .205), ball(B.head, [-.205,1.075,.57], .205),
    cap(B.head, [0,1.10,.72], [0,1.085,.90], .15, .112, [1.12,.95,1])
  ], earCut = [];
  both(function (s) {
    headP.push(cap(s > 0 ? B.earL : B.earR, [.235*s,1.42,.47], [.315*s,1.70,.50], .15, .028, [1,1,.62]));
    earCut.push(cap(0, [.245*s,1.47,.60], [.305*s,1.63,.565], .085, .02));
  });
  var jawP = [cap(B.jaw, [0,1.0,.66], [0,1.0,.84], .1, .072, [1.15,.7,1])];
  var tailP = [
    cap(B.tail1, [0,.76,-.56], [0,.93,-.73], .10, .125), cap(B.tail1, [0,.93,-.73], [0,1.10,-.74], .125, .135),
    cap(B.tail2, [0,1.10,-.74], [.03,1.22,-.61], .135, .125), cap(B.tail2, [.03,1.22,-.61], [.07,1.17,-.47], .125, .10),
    cap(B.tail2, [.07,1.17,-.47], [.09,1.07,-.45], .10, .05)
  ];
  var headF = blend(headP, .11, earCut);
  function surfZ(x, y) { var z = 1.3; for (var i = 0; i < 80; i++) { var d = headF(x, y, z); if (d < .0005) break; z -= d * .8; } return z; }

  /* ---- 毛の いろと ながさ ---- */
  var COL_AX = Math.atan2(.14, .24);                      // くびわの かたむき
  var RED = hex('#E0903F'), DEEP = hex('#C26F28'), CREAM = hex('#FFF4E2'), PINKEAR = hex('#F2B9A2');
  var EYE = { x: .152, y: 1.205 }; EYE.z = surfZ(EYE.x, EYE.y);
  function bodyLook(p, n) {
    var y = p[1], z = p[2], ax = Math.abs(p[0]);
    var c = mix3(RED, DEEP, ss(.72, .92, y) * (1 - ss(.0, .3, z)) * .55);
    var w = ss(.15, -.5, n[1]) * ss(.72, .5, y);                                          // おなか
    w = Math.max(w, ss(.30, .46, z) * ss(1.0, .84, y) * ss(.27, .14, ax));                 // むね
    w = Math.max(w, ss(.27, .13, y));                                                      // くつした
    w = Math.max(w, ss(.5, .38, y) * ss(.05, -.6, n[0] * (p[0] > 0 ? 1 : -1)) * .9);       // うちまた
    w = Math.max(w, ss(-.5, -.62, z) * ss(.72, .58, y) * ss(.16, .06, ax));                // おしり
    var len = mix(.028, .062, ss(.28, .52, y)); len = mix(len, .014, ss(.17, .08, y));
    len += .03 * ss(.2, .42, z) * ss(.5, .68, y);
    var cy = (y - .86) * Math.cos(COL_AX) + (z - .325) * Math.sin(COL_AX);                  // くびわの したは 毛を ねかせる
    len *= mix(.25, 1, ss(.035, .085, Math.abs(cy)));
    return [mix3(c, CREAM, w), len];
  }
  function headLook(p, n) {
    var x = p[0], y = p[1], z = p[2], ax = Math.abs(x);
    var ear = ss(1.46, 1.54, y) * ss(.12, .19, ax);
    var c = mix3(RED, DEEP, ss(1.36, 1.56, y) * .45 + ear * .3);
    var w = ss(.235, .165, Math.hypot(x, (y - 1.07) * 1.15)) * ss(.62, .72, z);            // マズル
    w = Math.max(w, ss(1.15, 1.04, y - (ax - .2) * .25) * ss(.36, .52, z));                // ほっぺ・あご
    w = Math.max(w, ss(.062, .03, Math.hypot(ax - .125, (y - 1.355) * 1.25)) * ss(.6, .66, z)); // まろまゆ
    c = mix3(c, CREAM, w);
    var inner = 0;
    for (var i = 0; i < 2; i++) inner = Math.max(inner, ss(.022, .0, Math.abs(earCut[i].d(x, y, z))) * ss(.0, .25, n[2]));
    c = mix3(c, mix3(PINKEAR, CREAM, .25), inner);
    c = mix3(c, hex('#FF9C8E'), .42 * ss(.085, .02, Math.hypot(ax - .285, (y - 1.09) * 1.3)) * ss(.55, .65, z));  // ほっぺの あかみ
    var len = mix(.032, .068, ss(.17, .3, ax) * ss(1.24, 1.08, y));
    len = mix(len, .012, ss(.2, .13, Math.hypot(x, y - 1.09)) * ss(.72, .82, z));
    len = mix(len, .022, ear);
    len *= ss(.066, .13, Math.hypot(ax - EYE.x, y - EYE.y) + (z < .6 ? 1 : 0));            // 目の まわりは みじかく
    return [c, len + .003];
  }
  function tailLook(p) {
    var a = Math.atan2(p[1] - 1.03, p[2] + .56), r = Math.hypot(p[1] - 1.03, p[2] + .56);
    var w = Math.max(ss(.21, .1, r), ss(-.62, -.45, p[2]) * ss(.95, 1.05, p[1]) * .9);
    return [mix3(mix3(RED, DEEP, .25), CREAM, w), .105 - .0 * a];
  }
  function jawLook() { return [CREAM, .012]; }

  /* ---- SDF → メッシュ（surface nets）＋ 骨の おもみ ---- */
  function build(prims, f, lo, hi, cell, look, out) {
    var nx = Math.ceil((hi[0]-lo[0])/cell)+1, ny = Math.ceil((hi[1]-lo[1])/cell)+1, nz = Math.ceil((hi[2]-lo[2])/cell)+1;
    var v = new Float32Array(nx*ny*nz), id = new Int32Array(nx*ny*nz).fill(-1), i, j, k, q, sx = 1, sy = nx, sz = nx*ny;
    for (k = 0, q = 0; k < nz; k++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++, q++) v[q] = f(lo[0]+i*cell, lo[1]+j*cell, lo[2]+k*cell);
    var co = [0, sx, sy, sx+sy, sz, sx+sz, sy+sz, sx+sy+sz], E = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
    for (k = 0; k < nz-1; k++) for (j = 0; j < ny-1; j++) for (i = 0; i < nx-1; i++) {
      q = i + j*sy + k*sz; var m = 0, e;
      for (e = 0; e < 8; e++) if (v[q+co[e]] < 0) m |= 1 << e;
      if (m === 0 || m === 255) continue;
      var x = 0, y = 0, z = 0, n = 0;
      for (e = 0; e < 12; e++) {
        var a = E[e][0], b = E[e][1]; if (((m >> a) & 1) === ((m >> b) & 1)) continue;
        var t = v[q+co[a]] / (v[q+co[a]] - v[q+co[b]]);
        x += mix(a & 1, b & 1, t); y += mix((a >> 1) & 1, (b >> 1) & 1, t); z += mix(a >> 2, b >> 2, t); n++;
      }
      var p = [lo[0]+(i+x/n)*cell, lo[1]+(j+y/n)*cell, lo[2]+(k+z/n)*cell], h = .004;
      var g = norm([f(p[0]+h,p[1],p[2])-f(p[0]-h,p[1],p[2]), f(p[0],p[1]+h,p[2])-f(p[0],p[1]-h,p[2]), f(p[0],p[1],p[2]+h)-f(p[0],p[1],p[2]-h)]);
      // 骨ごとの きょり → おもみ（うえ 4つ）
      var ds = {}; prims.forEach(function (pr) { var d = pr.d(p[0], p[1], p[2]); if (!(pr.bone in ds) || d < ds[pr.bone]) ds[pr.bone] = d; });
      var ws = Object.keys(ds).map(function (bn) { return [+bn, ds[bn]]; }).sort(function (a, b) { return a[1] - b[1]; }).slice(0, 4);
      var d0 = ws[0][1], sum = 0; ws.forEach(function (w) { w[1] = Math.exp(-(w[1] - d0) * 26); sum += w[1]; });
      while (ws.length < 4) ws.push([0, 0]);
      var lk = look(p, g);
      id[q] = out.n++;
      out.v.push(p[0],p[1],p[2], g[0],g[1],g[2], lk[0][0],lk[0][1],lk[0][2], lk[1], ws[0][0],ws[1][0],ws[2][0],ws[3][0], ws[0][1]/sum,ws[1][1]/sum,ws[2][1]/sum,ws[3][1]/sum);
    }
    function quad(a, b, c, d, flip) { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) out.i.push(a,c,b, a,d,c); else out.i.push(a,b,c, a,c,d); }
    for (k = 1; k < nz-1; k++) for (j = 1; j < ny-1; j++) for (i = 1; i < nx-1; i++) {
      q = i + j*sy + k*sz; var s0 = v[q] < 0;
      if (s0 !== (v[q+sx] < 0)) quad(id[q-sy-sz], id[q-sz], id[q], id[q-sy], !s0);
      if (s0 !== (v[q+sy] < 0)) quad(id[q-sx-sz], id[q-sx], id[q], id[q-sz], !s0);
      if (s0 !== (v[q+sz] < 0)) quad(id[q-sx-sy], id[q-sy], id[q], id[q-sx], !s0);
    }
  }

  /* ================= つるつるの パーツ（目・はな・ふくなど） ================= */
  function solid() { return { v: [], i: [], n: 0 }; }
  function addV(o, m, p, n, c, g) { p = pt(m, p); n = norm(dir(m, n)); o.v.push(p[0],p[1],p[2], n[0],n[1],n[2], c[0],c[1],c[2], g); return o.n++; }
  /** 回転体：pts=[[半径,高さ]…]（Y じく） */
  function lathe(o, m, pts, c, gl, seg) {
    seg = seg || 24; var base = o.n;
    pts.forEach(function (p, a) {
      var q0 = pts[Math.max(0, a-1)], q1 = pts[Math.min(pts.length-1, a+1)], tr = q1[0]-q0[0], ty = q1[1]-q0[1];
      for (var s = 0; s <= seg; s++) { var t = s/seg*Math.PI*2, cx = Math.cos(t), sx = Math.sin(t); addV(o, m, [cx*p[0], p[1], sx*p[0]], [cx*ty, -tr, sx*ty], c, gl); }
    });
    for (var a = 0; a < pts.length-1; a++) for (var s = 0; s < seg; s++) { var q = base + a*(seg+1) + s; o.i.push(q, q+seg+1, q+1, q+1, q+seg+1, q+seg+2); }
  }
  function sph(o, m, c, gl, r) { var p = []; r = r || 1; for (var a = 0; a <= 14; a++) { var t = -Math.PI/2 + a/14*Math.PI; p.push([Math.cos(t)*r, Math.sin(t)*r]); } lathe(o, m, p, c, gl, 22); }
  function torus(o, m, R, r, c, gl) { var p = []; for (var a = 0; a <= 12; a++) { var t = a/12*Math.PI*2; p.push([R + Math.cos(t)*r, Math.sin(t)*r]); } lathe(o, m, p, c, gl, 36); }
  function tube(o, m, path, r, c, gl) {
    var base = o.n, S8 = 8;
    path.forEach(function (p, a) {
      var q0 = path[Math.max(0, a-1)], q1 = path[Math.min(path.length-1, a+1)], t = norm([q1[0]-q0[0], q1[1]-q0[1], q1[2]-q0[2]]);
      var u = norm(cross(t, Math.abs(t[2]) > .9 ? [0,1,0] : [0,0,1])), w = cross(t, u), rr = (a === 0 || a === path.length-1) ? r*.35 : r;
      for (var s = 0; s <= S8; s++) { var k = s/S8*Math.PI*2, n = [0,1,2].map(function (e) { return u[e]*Math.cos(k) + w[e]*Math.sin(k); }); addV(o, m, [p[0]+n[0]*rr, p[1]+n[1]*rr, p[2]+n[2]*rr], n, c, gl); }
    });
    for (var a = 0; a < path.length-1; a++) for (var s = 0; s < S8; s++) { var q = base + a*(S8+1) + s; o.i.push(q, q+S8+1, q+1, q+1, q+S8+1, q+S8+2); }
  }
  /** 平たい 多角形を あつみ つきで（XY めん） */
  function plate(o, m, poly, h, c, gl) {
    [1, -1].forEach(function (s) {
      var b = addV(o, m, [0,0,h*s*1.6], [0,0,s], c, gl), f = poly.map(function (p) { return addV(o, m, [p[0],p[1],h*s], norm([p[0]*.8,p[1]*.8,s*.6]), c, gl); });
      f.forEach(function (x, a) { o.i.push(b, x, f[(a+1) % f.length]); });
    });
    poly.forEach(function (p, a) {
      var q = poly[(a+1) % poly.length], n = norm([q[1]-p[1], p[0]-q[0], 0]);
      var a0 = addV(o, m, [p[0],p[1],h], n, c, gl), a1 = addV(o, m, [p[0],p[1],-h], n, c, gl), b0 = addV(o, m, [q[0],q[1],h], n, c, gl), b1 = addV(o, m, [q[0],q[1],-h], n, c, gl);
      o.i.push(a0, a1, b0, b0, a1, b1);
    });
  }
  function arc(cx, cy, z, w, h, n) { var p = []; for (var a = 0; a <= n; a++) { var t = a/n*2-1; p.push([cx + t*w, cy + h*(1-t*t), z - Math.abs(t)*w*.25*(cx > 0 === t > 0 ? 1.6 : .2)]); } return p; }

  var BLACK = hex('#17100D'), GOLD = hex('#F5B82E'), REDC = hex('#D8322E'), WHITE = hex('#FFFFFF');
  function collarM() { return chain(T(0,.86,.325), RX(COL_AX)); }
  function hatM(s) { return chain(T(0,1.55,.48), RX(-.1), RZ(-.1), S(s*1.18, s*1.18, s*1.18)); }

  var PARTS = {
    nose: [B.head, function (o) { sph(o, chain(T(0,1.128,1.0), RX(-.25), S(.064,.046,.042)), BLACK, 1); }],
    mouth: [B.head, function (o) {
      both(function (s) {
        var p = []; for (var a = 0; a <= 8; a++) { var t = a/8, x = s*.088*t, y = 1.045 - Math.sin(t*Math.PI*.85)*.026 + t*.012; p.push([x, y, surfZ(x, y) + .008]); }
        tube(o, I(), p, .0085, BLACK, .2);
      });
      tube(o, I(), [[0,1.10,surfZ(0,1.10)+.006],[0,1.07,surfZ(0,1.07)+.008],[0,1.045,surfZ(0,1.045)+.008]], .008, BLACK, .2);
    }],
    inner: [B.jaw, function (o) { sph(o, chain(T(0,1.035,.80), S(.092,.03,.12)), hex('#8E2F35'), .3); }],
    tongue: [B.jaw, function (o) { sph(o, chain(T(0,1.048,.885), RX(.32), S(.056,.016,.115)), hex('#F58A97'), .75); }],
    eyeL: [B.head, eyeMesh], eyeR: [B.head, eyeMesh],
    lidUp: [B.head, function (o) { both(function (s) { tube(o, I(), lidPath(s, .042), .0125, BLACK, .25); }); }],
    lidDn: [B.head, function (o) { both(function (s) { tube(o, I(), lidPath(s, -.03), .0115, BLACK, .25); }); }],
    collar: [B.neck, function (o) {
      torus(o, chain(collarM(), S(.97,1.8,.98)), .30, .022, REDC, .45);
      sph(o, T(0,.655,.625), GOLD, .9, .052); sph(o, T(0,.636,.668), BLACK, .3, .013);
    }]
  };
  function lidPath(s, h) {
    var p = []; for (var a = 0; a <= 10; a++) { var t = a/10*2-1, x = s*EYE.x + t*.074, y = EYE.y - h*.35 + h*(1-t*t); p.push([x, y, surfZ(x, y) + .012]); } return p;
  }
  function eyeMesh(o) { sph(o, I(), hex('#1D110B'), 2); }   // gloss 2 ＝ 目せんよう（ハイライト つき）

  var ITEMS = {
    cap: [B.head, function (o) {
      var m = hatM(1), d = []; for (var a = 0; a <= 10; a++) { var t = a/10*Math.PI/2; d.push([Math.cos(t)*.2, Math.sin(t)*.165]); }
      lathe(o, m, d, hex('#2F7BDB'), .15); sph(o, mul(m, T(0,.168,0)), WHITE, .2, .022);
      sph(o, chain(m, T(0,.03,.235), RX(-.02), S(.17,.016,.17)), hex('#1F5FB5'), .2);
    }],
    flower: [B.head, function (o) {
      var m = chain(T(.2,1.475,.72), RY(.35), RX(-.55), S(1.25,1.25,1.25));
      for (var a = 0; a < 5; a++) sph(o, chain(m, RZ(a*Math.PI*.4), T(0,.058,0), S(.043,.054,.017)), hex('#FF9EBF'), .2);
      sph(o, chain(m, T(0,0,.012)), GOLD, .3, .028);
    }],
    glasses: [B.head, function (o) {
      var z = EYE.z + .075, F = hex('#2B2B33');
      both(function (s) { torus(o, chain(T(s*(EYE.x+.008),EYE.y,z), RY(s*.16), RX(Math.PI/2)), .108, .0125, F, .8); tube(o, I(), [[s*.262,EYE.y+.015,z-.02],[s*.36,EYE.y+.03,z-.16],[s*.42,EYE.y+.05,.5]], .011, F, .6); });
      tube(o, I(), arc(0, EYE.y+.012, z+.012, .05, .018, 6), .011, F, .8);
    }],
    scarf: [B.neck, function (o) {
      var R1 = hex('#D43A3A'), W1 = hex('#FFF1DC');
      torus(o, chain(collarM(), T(0,.02,0), S(1,1.25,1)), .318, .066, R1, 0);
      for (var a = 0; a < 7; a++) plate(o, T(.14 + a*.004, .73 - a*.052, .635 + (a < 2 ? a*.012 : .02)), [[.085,.027],[-.085,.027],[-.085,-.027],[.085,-.027]], .018, a % 2 ? W1 : R1, 0);
    }],
    tophat: [B.head, function (o) {
      var m = hatM(1), K = hex('#26222E');
      lathe(o, m, [[0,.0],[.25,.0],[.262,.012],[.25,.024],[.155,.026],[.15,.05],[.155,.24],[.165,.262],[.155,.27],[0,.272]], K, .45);
      lathe(o, m, [[.153,.03],[.163,.034],[.163,.08],[.155,.085]], REDC, .4);
    }],
    grad: [B.head, function (o) {
      var m = hatM(1), K = hex('#2A2F45');
      lathe(o, m, [[.185,0],[.18,.09],[0,.1]], K, .15);
      plate(o, chain(m, T(0,.115,0), RX(-Math.PI/2)), [[.27,0],[0,.27],[-.27,0],[0,-.27]], .01, K, .15);
      tube(o, m, [[0,.135,0],[.12,.138,.08],[.2,.125,.13],[.205,.02,.135]], .009, GOLD, .4); sph(o, chain(m, T(.205,.0,.135), S(.022,.045,.022)), GOLD, .3);
    }],
    medal: [B.neck, function (o) {
      both(function (s) { tube(o, I(), [[s*.2,.80,.55],[s*.1,.68,.66],[0,.58,.68]], .022, hex('#2F6FD0'), .2); });
      sph(o, chain(T(0,.525,.685), S(.088,.088,.022)), GOLD, .95);
      plate(o, T(0,.525,.706), starPoly(.05), .006, hex('#FFE48A'), .8);
    }],
    star: [B.head, function (o) { plate(o, T(0,1.88,.47), starPoly(.17), .035, hex('#FFD23C'), .9); }],
    santa: [B.head, function (o) {
      var m = hatM(1), prev = null, base;
      // さきが くたっと たれる ぼうし
      var pth = [[0,0,0,.205],[0,.1,0,.18],[.015,.2,-.01,.14],[.06,.285,-.02,.1],[.13,.325,-.02,.07],[.2,.30,-.01,.045],[.235,.25,0,.03]];
      pth.forEach(function (p, a) {
        var q0 = pth[Math.max(0,a-1)], q1 = pth[Math.min(pth.length-1,a+1)], t = norm([q1[0]-q0[0],q1[1]-q0[1],q1[2]-q0[2]]), u = norm(cross(t,[0,0,1])), w = cross(u,t);
        base = o.n;
        for (var s = 0; s <= 24; s++) { var k = s/24*Math.PI*2, n = [0,1,2].map(function (e) { return u[e]*Math.cos(k)+w[e]*Math.sin(k); }); addV(o, m, [p[0]+n[0]*p[3],p[1]+n[1]*p[3],p[2]+n[2]*p[3]], n, REDC, .05); }
        if (prev !== null) for (s = 0; s < 24; s++) o.i.push(prev+s, base+s, prev+s+1, prev+s+1, base+s, base+s+1);
        prev = base;
      });
      torus(o, chain(m, T(0,.012,0), S(1,1.1,1)), .198, .046, WHITE, 0);
      sph(o, chain(m, T(.24,.215,.005)), WHITE, 0, .062);
    }]
  };
  function starPoly(r) { var p = []; for (var a = 0; a < 10; a++) { var t = Math.PI/2 + a*Math.PI/5, q = a % 2 ? r*.5 : r; p.push([Math.cos(t)*q, Math.sin(t)*q]); } return p; }

  /* ================= WebGL ================= */
  var LIGHT = 'uniform vec3 uTint;' +
    'vec3 lit(vec3 c, vec3 n, float ao){ float k=max(dot(n,normalize(vec3(-.45,.75,.62)))*.62+.38,0.); float r=pow(1.-max(n.z,0.),2.5)*max(n.y*.6+.5,0.);' +
    ' vec3 amb=mix(vec3(.33,.27,.25),vec3(.50,.54,.62),n.y*.5+.5); return c*(amb*ao+vec3(1.02,.93,.80)*k*ao)+vec3(1.,.86,.66)*r*.16*ao; }' +
    'vec3 tone(vec3 c){ c*=uTint; return pow(clamp(c,0.,1.),vec3(.4545)); }';
  var FUR_VS = 'attribute vec3 aP,aN,aC; attribute float aL; attribute vec4 aB,aW; uniform mat4 uBone[17]; uniform mat4 uVP; uniform float uH; uniform vec3 uSway;' +
    'varying vec3 vP,vN,vC; varying float vL;' +
    'void main(){ mat4 m=uBone[int(aB.x)]*aW.x+uBone[int(aB.y)]*aW.y+uBone[int(aB.z)]*aW.z+uBone[int(aB.w)]*aW.w;' +
    ' vec3 cb=vec3(0.,-.75,-.75); cb-=aN*dot(cb,aN); vec3 p=aP+aN*aL*uH+cb*aL*uH*uH*.75; vec4 w=m*vec4(p,1.); w.xyz+=uSway*aL*uH*uH;' +
    ' vN=normalize(mat3(m[0].xyz,m[1].xyz,m[2].xyz)*(aN+cb*uH*.25)); vP=aP; vC=aC; vL=aL; gl_Position=uVP*w; }';
  var FUR_FS = 'precision highp float; varying vec3 vP,vN,vC; varying float vL; uniform float uH;' + LIGHT +
    'float hs(vec3 p){ p=fract(p*.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }' +
    'float ns(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(hs(i),hs(i+vec3(1,0,0)),f.x),mix(hs(i+vec3(0,1,0)),hs(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs(i+vec3(0,0,1)),hs(i+vec3(1,0,1)),f.x),mix(hs(i+vec3(0,1,1)),hs(i+vec3(1,1,1)),f.x),f.y),f.z); }' +
    'void main(){ vec3 q=vP*78.+40.; vec3 c=floor(q); float r=hs(c); float a=1.; float clump=ns(vP*17.+9.);' +
    ' if(uH>0.){ float H=(.45+.55*r)*(.62+.5*clump); if(uH>H) discard; float rad=.70*(1.-.72*uH/H); float d=length(q-c-.5); a=1.-smoothstep(rad-.2,rad+.06,d); if(a<.12) discard; }' +
    ' float deep=clamp(vL*16.,0.,1.); float ao=mix(1.,mix(.60,1.10,uH),deep); vec3 col=vC*(.90+.16*r)*(.90+.18*clump);' +
    ' gl_FragColor=vec4(tone(lit(col,normalize(vN),ao))*a,a); }';
  var SOL_VS = 'attribute vec3 aP,aN,aC; attribute float aG; uniform mat4 uM,uVP; varying vec3 vN,vC,vO; varying float vG;' +
    'void main(){ vN=mat3(uM[0].xyz,uM[1].xyz,uM[2].xyz)*aN; vC=aC; vG=aG; vO=aP; gl_Position=uVP*uM*vec4(aP,1.); }';
  var SOL_FS = 'precision highp float; varying vec3 vN,vC,vO; varying float vG;' + LIGHT +
    'void main(){ vec3 n=normalize(vN); vec3 c=lit(vC,n,1.); vec3 h=normalize(vec3(-.45,.75,1.62));' +
    ' if(vG>1.5){ vec3 e=normalize(vO); float ir=smoothstep(.1,-.75,e.y)*smoothstep(.2,.8,e.z); c=vC*.5+vec3(.34,.15,.05)*ir;' +
    '  c=mix(c,vec3(1.),1.-smoothstep(.27,.33,length(e.xy-vec2(-.26,.36)))); c=mix(c,vec3(.95),(1.-smoothstep(.10,.16,length(e.xy-vec2(.30,-.28))))*.85); }' +
    ' else c+=vec3(1.,.97,.92)*pow(max(dot(n,h),0.),mix(8.,70.,vG))*vG*.85;' +
    ' gl_FragColor=vec4(tone(c),1.); }';
  var SPR_VS = 'attribute vec2 aP; uniform mat4 uVP; uniform vec4 uC; varying vec2 vT; void main(){ vT=vec2(aP.x*.5+.5,.5-aP.y*.5); gl_Position=uVP*vec4(uC.xyz,1.); gl_Position.xy+=aP*uC.w*vec2(uVP[0][0],uVP[1][1]); }';
  var SPR_FS = 'precision mediump float; varying vec2 vT; uniform sampler2D uT; void main(){ vec4 c=texture2D(uT,vT); if(c.a<.05) discard; gl_FragColor=c; }';

  var cv = document.createElement('canvas'), gl;
  try { gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true }); } catch (e) { gl = null; }
  if (!gl || gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS) < 90) { off(); return; }
  function prog(vs, fs, attrs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) {
      var h = gl.createShader(s[0]); gl.shaderSource(h, s[1]); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
    });
    attrs.forEach(function (a, i) { gl.bindAttribLocation(p, i, a[0]); });
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var nm = gl.getActiveUniform(p, i).name; u[nm.replace('[0]', '')] = gl.getUniformLocation(p, nm); }
    var st = attrs.reduce(function (s, a) { return s + a[1]; }, 0) * 4;
    return { p: p, u: u, bind: function (g) {
      gl.bindBuffer(gl.ARRAY_BUFFER, g.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ib); var o = 0;
      for (var i = 0; i < 6; i++) if (i < attrs.length) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, attrs[i][1], gl.FLOAT, false, st, o); o += attrs[i][1]*4; } else gl.disableVertexAttribArray(i);
    } };
  }
  function upload(o) {
    var g = { vb: gl.createBuffer(), ib: gl.createBuffer(), n: o.i.length };
    gl.bindBuffer(gl.ARRAY_BUFFER, g.vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(o.v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(o.i), gl.STATIC_DRAW);
    return g;
  }
  var FUR, SOL, SPR, furG, partG = {}, itemG = {}, quadG, tex = {};
  try {
    FUR = prog(FUR_VS, FUR_FS, [['aP',3],['aN',3],['aC',3],['aL',1],['aB',4],['aW',4]]);
    SOL = prog(SOL_VS, SOL_FS, [['aP',3],['aN',3],['aC',3],['aG',1]]);
    SPR = prog(SPR_VS, SPR_FS, [['aP',2]]);
    var f = { v: [], i: [], n: 0 };
    build(bodyP, blend(bodyP, .09), [-.42,-.1,-.74], [.42,1.32,.72], .03, bodyLook, f);
    build(headP, headF, [-.5,.74,.06], [.5,1.80,1.09], .0225, headLook, f);
    build(jawP, blend(jawP, .05), [-.16,.88,.5], [.16,1.12,.96], .022, jawLook, f);
    build(tailP, blend(tailP, .08), [-.2,.6,-.94], [.26,1.42,-.28], .03, tailLook, f);
    if (f.n > 65000) throw new Error('mesh too big');
    furG = upload(f);
    quadG = upload({ v: [-1,-1, 1,-1, 1,1, -1,1], i: [0,1,2,0,2,3] });
    Object.keys(PARTS).forEach(function (k) { var o = solid(); PARTS[k][1](o); partG[k] = upload(o); });
  } catch (e) { if (window.console) console.warn('dog3d:', e); off(); return; }
  function itemGeo(id) { if (!itemG[id]) { var o = solid(); ITEMS[id][1](o); itemG[id] = upload(o); } return itemG[id]; }
  function emojiTex(e) {
    if (tex[e]) return tex[e];
    var c = document.createElement('canvas'); c.width = c.height = 128; var x = c.getContext('2d');
    x.font = '96px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(e, 64, 70);
    var t = tex[e] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return t;
  }

  /* ================= しぐさ =================
   * まいフレーム「めざす 姿勢」を きめて、なめらかに ちかづける。角度は ラジアン。
   *  x+ … まえに おじぎ・足は うしろへ ／ x- … のけぞる・足は まえへ
   *  hop/spin/flip は そのまま（なめらかに しない）。じめんとの せっちは じどう
   */
  var REST = { hips: 0, chest: 0, chestY: 0, neck: 0, headX: 0, headY: 0, headZ: 0, jaw: 0, ear: 0,
    fL: 0, fLl: 0, fR: 0, fRl: 0, bL: 0, bLl: 0, bR: 0, bRl: 0, tail: 0, wag: .22, wagV: 5, shut: 0, joy: 0, lean: 0, yaw: 0, out: 0, tongue: 0 };
  var SIT = { hips: -.62, fL: .6, fR: .6, neck: .36, headX: .2, bL: -.72, bR: -.72, bLl: 1.32, bRl: 1.32, out: .22, tail: .35 };
  var LIE = { hips: 0, fL: -1.12, fR: -1.12, fLl: -.45, fRl: -.45, bL: -1.5, bR: -1.5, bLl: -.07, bRl: -.07, out: .3, tail: .1 };
  function put(p, o) { for (var k in o) p[k] = o[k]; }
  function sin(x) { return Math.sin(x); }
  function bump(t, a, b, c, d) { return ss(a, b, t) * (1 - ss(c, d, t)); }
  var GLAD = { joy: 1, jaw: .42, tongue: 1, wag: .75, wagV: 21, ear: -.25 };

  // (p: 姿勢, t: 0→1, s: けいか秒, d: いぬ)
  var POSES = {
    jump: function (p, t, s) {
      put(p, GLAD); p.joy = t > .15 ? 1 : 0;
      var c = bump(t, 0, .12, .16, .26) + bump(t, .62, .7, .74, .9), a = clamp((t - .2) / .46, 0, 1), up = a * (1 - a) * 4;
      p.hop = up * .62; p.hips = -.32 * up * (1 - a * 1.6); p.fL = p.fR = -.75 * c - .75 * up; p.fLl = p.fRl = 1.35 * c + 1.0 * up;
      p.bL = p.bR = -.7 * c + .55 * up; p.bLl = p.bRl = 1.2 * c + .3 * up; p.ear = -.5 * up; p.headX = -.2 * up;
    },
    happy: function (p, t, s) { put(p, GLAD); p.headZ = sin(s * 7) * .22; p.lean = sin(s * 14) * .035; p.chestY = sin(s * 14) * .12; p.hop = Math.abs(sin(s * 10)) * .05; },
    sit: function (p, t, s) { put(p, SIT); p.wag = .5; p.wagV = 10; p.headZ = .16 * bump(t, .3, .45, .8, .95); p.jaw = .2; p.tongue = 1; },
    sniff: function (p, t, s) { p.neck = .95; p.headX = .12 + sin(s * 16) * .06; p.headY = sin(s * 4) * .4; p.fL = p.fR = -.28; p.fLl = p.fRl = .5; p.hips = .1; p.bL = p.bR = -.1; p.wag = .4; p.wagV = 9; },
    eat: function (p, t, s) { p.neck = .5; p.headX = .15 + sin(s * 13) * .07; p.jaw = .22 + sin(s * 26) * .2; p.wag = .7; p.wagV = 18; p.joy = 1; p.ear = -.15; },
    paw: function (p, t, s) { put(p, SIT); var u = bump(t, .12, .28, .82, .96); p.fR = .6 - 1.75 * u + sin(s * 9) * .1 * u; p.fRl = -.2 * u; p.headZ = -.2 * u; p.lean = -.05 * u; p.jaw = .3 * u; p.tongue = 1; p.wag = .6; p.wagV = 13; },
    spin: function (p, t, s) { put(p, GLAD); var e = ss(.05, .92, t); p.spin = e * Math.PI * 4; gait(p, s * 19, .5, 0); p.lean = .1 * bump(t, .05, .2, .8, .95); p.hop = Math.abs(sin(s * 9)) * .07; p.headY = .4 * bump(t, .05, .2, .8, .95); },
    roll: function (p, t, s) {
      var u = bump(t, 0, .16, .84, 1); for (var k in LIE) p[k] = LIE[k] * u;
      var b = bump(t, .25, .4, .6, .75); p.flip = ss(.16, .84, t) * Math.PI * 2;
      p.fL = mix(p.fL, -.5 + sin(s * 10) * .25, b); p.fR = mix(p.fR, -.5 - sin(s * 10) * .25, b); p.fLl = mix(p.fLl, 1.3, b); p.fRl = mix(p.fRl, 1.3, b); p.bLl = mix(p.bLl, .5, b); p.bRl = mix(p.bRl, .5, b); p.bL = mix(p.bL, -.5, b); p.bR = mix(p.bR, -.5, b);
      p.neck = .15 + .75 * b; p.headX = -.35 * b; p.joy = 1; p.jaw = .35; p.tongue = 1; p.side = 1.25;
    },
    dance: function (p, t, s) {
      var u = bump(t, .02, .16, .86, 1); put(p, GLAD);
      p.hips = -1.2 * u; p.bL = (1.1 + sin(s * 10) * .16) * u; p.bR = (1.1 - sin(s * 10) * .16) * u; p.neck = .7 * u; p.headX = .4 * u;
      p.fL = (-.15 + sin(s * 10) * .5) * u; p.fR = (-.15 - sin(s * 10) * .5) * u; p.fLl = p.fRl = -.35 * u;
      p.lean = sin(s * 10) * .13 * u; p.headZ = -sin(s * 10) * .25 * u; p.yawAdd = sin(s * 5) * .45 * u; p.hop = Math.abs(sin(s * 10)) * .07 * u;
    },
    bang: function (p, t, s) {
      var u = bump(t, .14, .3, .82, .95); if (t < .14) { p.hop = sin(t / .14 * Math.PI) * .16; p.ear = -.6; p.jaw = .4; return; }
      p.flip = 1.5 * u * (1 + .06 * sin(s * 20) * bump(t, .28, .3, .34, .42)); p.fL = -.35 * u; p.fR = -.65 * u; p.bL = .45 * u; p.bR = .2 * u; p.neck = -.15 * u; p.headZ = .12 * u;
      p.shut = u > .4 ? 1 : 0; p.jaw = .3 * u; p.tongue = 1; p.wag = t > .55 ? .35 : 0; p.wagV = 9; p.side = .35;
    }
  };
  /** 足はこび。g=1 で かけあし（ギャロップ） */
  function gait(p, ph, a, g) {
    function leg(o) { return [a * sin(ph + o), 1.5 * a * Math.max(0, -Math.cos(ph + o))]; }
    var l = leg(0), r = leg(mix(Math.PI, .5, g)), bl = leg(mix(Math.PI, 2.6, g)), br = leg(mix(0, 3.1, g));
    p.fL = l[0]; p.fLl = l[1]; p.fR = r[0]; p.fRl = r[1]; p.bL = bl[0]; p.bLl = bl[1] * .8; p.bR = br[0]; p.bRl = br[1] * .8;
  }

  var FAST = { fL: 26, fLl: 26, fR: 26, fRl: 26, bL: 26, bLl: 26, bR: 26, bRl: 26, jaw: 24, shut: 30, joy: 24, headX: 14, headY: 9, yaw: 9, ear: 16 };
  function Dog(mode) {
    this.mode = mode; this.p = Object.assign({}, REST); this.t = Math.random() * 9; this.tw = 0; this.ph = 0; this.v = 0; this.act = null;
    this.blink = 2; this.twitch = 0; this.nextTw = 3; this.gz = [0, 0]; this.nextGz = 0; this.earV = 0; this.earX = 0; this.sway = [0, 0, 0]; this.lastX = null; this.pant = 0; this.bones = null;
    this.p.yaw = mode === 'yard' ? -.5 : .3;
  }
  Dog.prototype.play = function (name, ms) { if (POSES[name]) this.act = { n: name, s: 0, d: (ms || 1200) / 1000 }; };
  Dog.prototype.step = function (dt, st) {
    var g = Object.assign({}, REST), p = this.p, k, me = this; g.hop = g.spin = g.flip = g.side = g.yawAdd = 0;
    this.t += dt; var t = this.t, dirY = st.dir || 1;
    // はやさは 画面の うごきから（足が すべらない ように）
    this.v = mix(this.v, clamp(st.v || 0, -9, 9), 1 - Math.exp(-dt * 12)); var sp = Math.abs(this.v), moving = st.walking && sp > .15;
    g.yaw = dirY * (this.mode === 'yard' ? .5 : .32);
    // ふだん：いき・よそみ・しっぽ
    if (t > this.nextGz) { this.nextGz = t + 1.2 + Math.random() * 3; this.gz = Math.random() < .45 ? [0, 0] : [(Math.random() - .5) * .9, (Math.random() - .5) * .3]; this.pant = Math.random() < .55 ? 1 : 0; this.tilt = Math.random() < .3 ? (Math.random() < .5 ? .28 : -.28) : 0; }
    g.headY = this.gz[0]; g.headX = this.gz[1]; g.headZ = this.tilt || 0; g.jaw = this.pant * (.27 + sin(t * 17) * .05); g.tongue = this.pant;
    if (st.look) { g.headY = clamp(st.look[0] - p.yaw, -.75, .75); g.headX = clamp(st.look[1], -.45, .5); g.wag = .55; g.wagV = 13; }
    if (st.sleeping) {
      put(g, LIE); g.neck = .86; g.headX = -.42; g.headZ = .16; g.headY = .1; g.shut = 1; g.jaw = 0; g.wag = .02; g.ear = .18; g.yaw = dirY * .85; this.act = null;
    } else if (this.act) {
      var a = this.act; a.s += dt; var u = a.s / a.d;
      if (u >= 1) this.act = null; else { if (a.n !== 'happy') { g.headY *= .3; g.headZ = 0; g.tongue = 0; g.jaw = 0; } POSES[a.n](g, u, a.s, this); if (g.side) g.yaw = dirY * g.side; }
    }
    if (moving && !st.sleeping) {
      var run = ss(2.6, 4.2, sp); this.ph -= dt * clamp(sp * 6.2, 5, mix(17, 24, run)); // すすむ＝あしは うしろへ
      gait(g, -this.ph, mix(.42, .8, run) * ss(.1, .8, sp), run);
      g.yaw = dirY * 1.22; g.hop = Math.abs(sin(this.ph)) * mix(.03, .13, run); g.hips = sin(this.ph) * mix(.02, .12, run); g.neck = .08 + sin(this.ph * 2) * .04; g.headY = -dirY * .25; g.headX = 0; g.headZ = 0;
      g.jaw = .34; g.tongue = 1; g.ear = -.35 * run; g.wag = .4; g.wagV = 12;
    }
    // なめらかに
    for (k in REST) p[k] += (g[k] - p[k]) * (1 - Math.exp(-dt * (FAST[k] || 11)));
    this.hop = g.hop; this.spin = g.spin; this.flip = g.flip; this.yawAdd = g.yawAdd;
    this.tw += dt * p.wagV;
    // まばたき・みみ ぴくっ
    this.blink -= dt; if (this.blink < -.13) this.blink = Math.random() < .2 ? .12 : 1.6 + Math.random() * 3.4;
    this.nextTw -= dt; if (this.nextTw < 0) { this.nextTw = 2 + Math.random() * 5; this.twitch = 1; this.twS = Math.random() < .5 ? 1 : -1; }
    this.twitch = Math.max(0, this.twitch - dt * 3.2);
    // みみと 毛は おくれて ゆれる
    var hv = (this.hop - (this.oh || 0)) / Math.max(dt, .004); this.oh = this.hop;
    this.earV += (-(this.earX) * 260 - this.earV * 15 + clamp(hv, -5, 5) * 9) * dt; this.earX = clamp(this.earX + this.earV * dt, -.7, .7);
    var q = 1 - Math.exp(-dt * 8); this.sway[0] += (-this.v * .18 - this.sway[0]) * q; this.sway[1] += (-hv * .25 - .12 - this.sway[1]) * q; this.sway[2] += (sin(t * 1.3) * .08 - this.sway[2]) * q;
    this.pose(st);
  };
  var BALLS = [[0,.62,-.42,.27],[0,.66,.24,.3],[0,1.2,.5,.38],[0,1.45,.5,.12]], FEET = [[B.fLl,.165,.29],[B.fRl,-.165,.29],[B.bLl,.185,-.38],[B.bRl,-.185,-.38]];
  Dog.prototype.pose = function (st) {
    var p = this.p, t = this.t, R = [], br = sin(t * (st.sleeping ? 1.7 : 3.1)) * (st.sleeping ? .022 : .011), wag = sin(this.tw) * p.wag;
    var hd = mix(1.16, 1.0, clamp(((st.size || 1) - .75) / .45, 0, 1)), tw = this.twitch > 0 ? sin(this.twitch * 18) * this.twitch * .3 : 0;
    R[B.hips] = chain(RX(p.hips), RY(wag * -.12), RZ(wag * .05));
    R[B.chest] = chain(RX(p.chest), RY(p.chestY), S(1 + br, 1 + br * 1.2, 1 + br * .4));
    R[B.neck] = chain(RX(p.neck + br * .8), RY(p.headY * .35), RZ(p.headZ * .3));
    R[B.head] = chain(RY(p.headY * .75), RX(p.headX), RZ(p.headZ), S(hd, hd, hd));
    R[B.jaw] = RX(p.jaw * .8);
    var ea = p.ear + this.earX;
    R[B.earL] = chain(RX(ea), RZ(-Math.abs(p.ear) * .5 + (this.twS > 0 ? tw : 0))); R[B.earR] = chain(RX(ea), RZ(Math.abs(p.ear) * .5 - (this.twS < 0 ? tw : 0)));
    R[B.fLu] = chain(RX(p.fL), RZ(p.out * .15)); R[B.fLl] = RX(p.fLl); R[B.fRu] = chain(RX(p.fR), RZ(-p.out * .15)); R[B.fRl] = RX(p.fRl);
    R[B.bLu] = chain(RY(p.out), RX(p.bL)); R[B.bLl] = RX(p.bLl); R[B.bRu] = chain(RY(-p.out), RX(p.bR)); R[B.bRl] = RX(p.bRl);
    R[B.tail1] = chain(RX(-p.tail), RZ(wag * .75), RY(wag * .3)); R[B.tail2] = chain(RZ(sin(this.tw - .7) * p.wag * .5), RX(sin(this.tw * .5) * .04));
    var M = [], base = chain(RY(p.yaw + this.yawAdd + this.spin), T(0,.6,-.02), RZ(p.lean + this.flip), T(0,-.6,.02));
    for (var i = 0; i < 17; i++) { var v = PIV[i]; M[i] = chain(PAR[i] < 0 ? base : M[PAR[i]], T(v[0], v[1], v[2]), R[i], T(-v[0], -v[1], -v[2])); }
    // じめんに ぴったり つける
    var lo = 9; BALLS.forEach(function (b, i) { lo = Math.min(lo, pt(M[i === 0 ? B.hips : i === 1 ? B.chest : B.head], b)[1] - b[3]); });
    FEET.forEach(function (q) { [[0,.0],[0,.09]].forEach(function (z) { lo = Math.min(lo, pt(M[q[0]], [q[1], .005, q[2] + z[1]])[1]); }); });
    var up = T(0, this.hop - lo, 0); this.M = M.map(function (m) { return mul(up, m); });
  };

  /* ================= えがく ================= */
  var FRAME = { yard: { h: 3.0, y: 1.15 }, walk: { h: 3.0, y: 1.15 }, big: { h: 2.35, y: .95 }, face: { h: 1.8, y: 1.32 } };
  var quality = 2, SHELLS = [7, 11, 16];
  function camera(mode) {
    var f = FRAME[mode], D = 9, s = 2 * D / f.h, n = 4, fr = 14, e = .16;                 // すこし うえから
    var P = [s,0,0,0, 0,s,0,0, 0,0,(fr+n)/(n-fr),-1, 0,0,2*fr*n/(n-fr),0];
    return chain(P, T(0,0,-D), RX(e), T(0,-f.y,0));
  }
  function draw(d, px, st) {
    ensure(px, px);
    gl.viewport(0, 0, px, px); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, px, px);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    var VP = camera(d.mode), M = d.M, p = d.p, tint = st.night ? [.62,.68,.92] : st.warm ? [1.04,.95,.85] : [1,1,1];
    // 目・はな・ふく
    gl.useProgram(SOL.p); gl.uniformMatrix4fv(SOL.u.uVP, false, VP); gl.uniform3fv(SOL.u.uTint, tint);
    function part(g, m) { SOL.bind(g); gl.uniformMatrix4fv(SOL.u.uM, false, m); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_SHORT, 0); }
    var H = M[B.head], joy = p.joy > .5, shut = p.shut > .6, bl = d.blink < 0 && !joy && !shut ? 1 - Math.sin(Math.min(1, -d.blink / .13) * Math.PI) * .92 : 1;
    if (joy) part(partG.lidUp, H); else if (shut) part(partG.lidDn, H);
    else both(function (s) { part(partG.eyeL, chain(H, T(s * EYE.x, EYE.y, EYE.z - .022), RY(s * .2), S(.074, .080 * bl, .052))); });
    part(partG.nose, H); part(partG.mouth, H);
    if (p.jaw > .06) { part(partG.inner, M[B.jaw]); if (p.tongue > .3) part(partG.tongue, chain(M[B.jaw], T(0, 0, -.05 + .05 * p.tongue))); }
    if (st.acc !== 'scarf') part(partG.collar, M[B.neck]);
    if (st.acc && ITEMS[st.acc]) {
      var im = M[ITEMS[st.acc][0]];
      if (st.acc === 'star') im = chain(im, T(0, sin(d.t * 2.4) * .03, .47), RY(d.t * 1.8), T(0, 0, -.47));
      part(itemGeo(st.acc), im);
    }
    // 毛
    gl.useProgram(FUR.p); gl.uniformMatrix4fv(FUR.u.uVP, false, VP); gl.uniform3fv(FUR.u.uTint, tint); gl.uniform3fv(FUR.u.uSway, d.sway);
    var fl = new Float32Array(17 * 16); M.forEach(function (m, i) { fl.set(m, i * 16); }); gl.uniformMatrix4fv(FUR.u.uBone, false, fl);
    FUR.bind(furG); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    var n = px < 160 ? Math.min(9, SHELLS[quality]) : SHELLS[quality];
    for (var i = 0; i <= n; i++) { gl.uniform1f(FUR.u.uH, i / n); gl.drawElements(gl.TRIANGLES, furG.n, gl.UNSIGNED_SHORT, 0); }
    gl.disable(gl.CULL_FACE);
    // 絵文字の チャーム（だんかいの バッジ）と、3D が まだ ない きせかえ
    function sprite(e, m, q, r) {
      var c = pt(m, q); gl.useProgram(SPR.p); SPR.bind(quadG); gl.uniformMatrix4fv(SPR.u.uVP, false, VP); gl.uniform4f(SPR.u.uC, c[0], c[1], c[2], r);
      gl.bindTexture(gl.TEXTURE_2D, emojiTex(e)); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }
    if (st.badge && st.acc !== 'medal') sprite(st.badge, M[B.neck], [st.acc === 'scarf' ? -.1 : 0, .555, .73], .135);
    if (st.acc && !ITEMS[st.acc] && st.emoji) sprite(st.emoji, H, [0, 1.70, .5], .24);
  }

  /* ================= はいけい（にわ・さんぽ） =================
   * 草・おか・木・さく・かざりを 3D で 1まいだけ かいて とっておく（じかん・きせつ・大きさが かわった ときだけ かきなおす）。
   * くも・雪・はなびら・ツリーの あかりは うえに かるく かさねる。
   *  - きせつは 月から じどう（12〜2 ふゆ／3〜5 はる／6〜8 なつ／9〜11 あき）
   *  - かざりは Program.gs の pet.yard。PROPS に ある 絵文字は 立体、ない ものは 絵文字の まま たつ
   */
  var SKY = {
    day:     { sky: ['#62B4F0', '#A9DBFA', '#EAF7FF'], fog: '#D3ECF7', tint: [1.02,1.02,1.0], cloud: '#FFFFFF' },
    morning: { sky: ['#7DBDEB', '#FFDDC0', '#FFF0DC'], fog: '#FBE6D2', tint: [1.08,.98,.88], cloud: '#FFF3E8' },
    evening: { sky: ['#7C7FC4', '#FF9F78', '#FFDDA6'], fog: '#F9BE95', tint: [1.06,.87,.80], cloud: '#FFC9B0' },
    night:   { sky: ['#0D1840', '#253670', '#4A5C9C'], fog: '#35477F', tint: [.36,.44,.76], cloud: '#6E7FB8' }
  };
  var SEASON = {
    winter: { a: '#6FA25A', b: '#A3C680', tree: ['#3F7A55', '#4B8A60', '#36694B'], snow: .66, fx: 'snow' },
    spring: { a: '#6DB44A', b: '#B5DD6E', tree: ['#F7B4CB', '#FBC9D9', '#F29DBB'], snow: 0, fx: 'petal' },
    summer: { a: '#3F9A3C', b: '#8CCB4E', tree: ['#3F8F3E', '#58A748', '#2F7B3A'], snow: 0, fx: '' },
    autumn: { a: '#8FA04A', b: '#CDBB63', tree: ['#E2762F', '#EFA13A', '#C9482E'], snow: 0, fx: 'leaf' }
  };
  function seasonOf(m) { return m === 12 || m < 3 ? 'winter' : m < 6 ? 'spring' : m < 9 ? 'summer' : 'autumn'; }

  var GRASS_VS = 'attribute vec3 aP,aN; attribute float aL; uniform mat4 uVP; uniform float uH; varying vec3 vP,vN;' +
    'void main(){ vec3 p=aP+aN*aL*uH; p.x+=aL*uH*uH*.45*sin(aP.x*1.7+aP.z*.9); vP=aP; vN=aN; gl_Position=uVP*vec4(p,1.); }';
  var GRASS_FS = 'precision highp float; varying vec3 vP,vN; uniform float uH,uSnow,uPath,uDist; uniform vec3 uA,uB,uFog; uniform vec4 uBlob[8];' + LIGHT +
    'float hs(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }' +
    'float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y); }' +
    'void main(){ float d=max(uDist-vP.z,.5),s=sqrt(d); vec2 q=vec2(vP.x/s,2.*s)*75.+500.; q.y+=(hs(vec2(floor(q.x),3.))-.5)*4.; q.x+=(ns(q*.13)-.5)*5.; vec2 c=floor(q); float r=hs(c);' +
    ' float n=ns(vP.xz*.55+7.)*.6+ns(vP.xz*1.9)*.4; float path=uPath*(1.-smoothstep(.42,.72,abs(vP.z+.05+(n-.5)*.35)));' +
    ' float snow=uSnow*smoothstep(.40,.60,n+smoothstep(9.,24.,d)*.34-.06); float a=1.;' +
    ' if(uH>0.){ float H=(.35+.65*r)*(.6+.6*n)*(1.-path*.96)*(1.-snow*.45); if(uH>H) discard; float l=length(q-c-.5-vec2(r-.5,fract(r*57.)-.5)*.5); float rad=.68*(1.-.78*uH/H); a=1.-smoothstep(rad-.22,rad+.08,l); if(a<.1) discard; }' +
    ' vec3 col=mix(uA,uB,clamp(uH*.75+(r-.5)*.35+(n-.5)*.9,0.,1.)); col=mix(col,vec3(.60,.42,.25)*(.85+.3*r),path); col=mix(col,vec3(.93,.96,1.),snow*(.72+.28*uH));' +
    ' float sh=1.; for(int i=0;i<8;i++){ vec4 b=uBlob[i]; if(b.w>0.){ vec2 e=(vP.xz-b.xy)/vec2(b.z,b.z*.62); sh*=1.-b.w*(1.-smoothstep(.25,1.,length(e))); } }' +
    ' float ao=mix(.62,1.12,uH)*sh; ao=mix(ao,1.05*sh,max(path*.8,snow*.6)); vec3 k=tone(lit(col,normalize(vN),ao)); k=mix(k,uFog,smoothstep(15.,62.,d)*.8); gl_FragColor=vec4(k*a,a); }';
  var GRASS = null;

  /** かどの ある 板（とつ多角形を あつみ つきで） */
  function prism(o, m, poly, h, c, gl) {
    [1, -1].forEach(function (s) { var f = poly.map(function (p) { return addV(o, m, [p[0],p[1],h*s], [0,0,s], c, gl); }); for (var i = 1; i < f.length-1; i++) o.i.push(f[0], f[i], f[i+1]); });
    poly.forEach(function (p, a) {
      var q = poly[(a+1) % poly.length], n = norm([q[1]-p[1], p[0]-q[0], 0]), v = [[p,h],[p,-h],[q,h],[q,-h]].map(function (e) { return addV(o, m, [e[0][0],e[0][1],e[1]], n, c, gl); });
      o.i.push(v[0], v[1], v[2], v[2], v[1], v[3]);
    });
  }
  function rect(w, h) { return [[-w,0],[w,0],[w,h],[-w,h]]; }
  /** つるつるの かたちに 毛（は・雪）を はやす */
  function furry(o, look) {
    var f = { v: [], i: o.i, n: o.n };
    for (var i = 0; i < o.n; i++) { var a = o.v.slice(i*10, i*10+10), l = look([a[0],a[1],a[2]], [a[3],a[4],a[5]], [a[6],a[7],a[8]]); f.v.push(a[0],a[1],a[2],a[3],a[4],a[5],l[0][0],l[0][1],l[0][2],l[1],0,0,0,0,1,0,0,0); }
    return f;
  }
  var SNOWC = [1.22, 1.27, 1.36], WOOD = hex('#8A5A34');
  function leafy(snow, th) { th = th || .40; return function (p, n, c) { return [mix3(mix3(c, [c[0]*.62,c[1]*.66,c[2]*.66], ss(.35, -.5, n[1])), SNOWC, Math.min(1, snow * 1.4) * ss(th, th + .16, n[1] + sin(p[0]*31 + p[2]*17) * .12)), .055]; }; }
  function cone(o, m, r, y0, y1, c) { lathe(o, m, [[0,y0+.02],[r*.8,y0],[r,y0+.035],[r*.86,y0+.1],[r*.45,mix(y0,y1,.62)],[.0,y1]], c, 0, 26); }

  // かざり：おおきさは「しばまる ＝ たかさ 1.7」。{ solid, fur, lights, r: かげの おおきさ }
  var PROPS = {
    '🎄': function (sn) {
      var o = solid(), f = solid(), g = hex('#2F7F4B'), L = [], cs = ['#FF4D4D','#FFD23C','#5AB8FF','#FF8AD0','#FFF3C4'];
      lathe(o, I(), [[.13,0],[.12,.4]], WOOD, 0); var S3 = S(1/3,1/3,1/3);
      [[.86,.30,1.25],[.70,.80,1.72],[.50,1.28,2.18]].forEach(function (q) { cone(f, S3, q[0], q[1], q[2], g); });
      for (var a = 0; a < 26; a++) { var t = a/26, y = .42 + t*1.42, q = y < .8 ? [.86,.30,1.25] : y < 1.28 ? [.70,.80,1.72] : [.50,1.28,2.18], r = q[0] * (1 - (y-q[1])/(q[2]-q[1]) * .92) + .05, an = a*2.4; var c = [Math.cos(an)*r, y, Math.sin(an)*r], k = a % 5;
        sph(o, T(c[0], c[1], c[2]), hex(cs[k]), .9, .052); if (c[2] > -.05) L.push([c, cs[k]]); }
      plate(o, T(0,2.27,0), starPoly(.17), .035, hex('#FFD23C'), .9); L.push([[0,2.27,0], '#FFE58A', 2.2]);
      return { solid: o, fur: furry(f, leafy(sn, .56)), scale: 3, lights: L, r: 1.15 };
    },
    '⛄': function () {
      var o = solid(), K = hex('#2B2630'), W = hex('#FAFCFF');
      sph(o, chain(T(0,.42,0), S(1,.92,1)), W, .05, .48); sph(o, T(0,1.06,0), W, .05, .345);
      [-1,1].forEach(function (s) { sph(o, T(s*.115,1.13,.318), K, .9, .036); sph(o, chain(T(s*.19,1.03,.285), S(1,.6,.35)), hex('#FFB0A8'), 0, .055); tube(o, I(), [[s*.4,.6,.05],[s*.66,.84,.1],[s*.78,.98,.12]], .025, WOOD, 0); tube(o, I(), [[s*.66,.84,.1],[s*.80,.84,.12]], .018, WOOD, 0); });
      lathe(o, chain(T(0,1.05,.32), RX(Math.PI/2)), [[.048,0],[.03,.12],[0,.24]], hex('#F5862E'), .1);
      tube(o, I(), [[-.09,.965,.315],[-.045,.935,.325],[0,.925,.33],[.045,.935,.325],[.09,.965,.315]], .012, K, .3);
      torus(o, chain(T(0,.80,0), S(1,1.2,1)), .285, .07, hex('#3E7FD0'), 0); prism(o, chain(T(.17,.44,.44), RX(-.12), RZ(-.12)), rect(.07,.34), .03, hex('#3E7FD0'), 0);
      [.32,.5].forEach(function (y) { sph(o, T(0,y,.47), K, .8, .034); });
      lathe(o, chain(T(0,1.34,0), RZ(-.12)), [[0,0],[.3,0],[.31,.02],[.3,.035],[.2,.04],[.195,.3],[0,.31]], K, .4); lathe(o, chain(T(0,1.34,0), RZ(-.12)), [[.2,.05],[.212,.055],[.21,.11],[.198,.115]], REDC, .3);
      return { solid: o, r: .8 };
    },
    '🎁': function () {
      var o = solid(), R2 = hex('#E2483F'), G = hex('#FFD766');
      prism(o, I(), rect(.32,.42), .32, R2, .25); prism(o, T(0,.38,0), rect(.35,.12), .35, hex('#EE5B50'), .3);
      prism(o, I(), rect(.065,.505), .36, G, .4); prism(o, RY(Math.PI/2), rect(.065,.505), .36, G, .4);
      [-1,1].forEach(function (s) { torus(o, chain(T(s*.12,.58,0), RZ(s*-.5), RX(Math.PI/2), S(1.25,1.5,.75)), .09, .032, G, .5); }); sph(o, T(0,.54,0), G, .5, .055);
      return { solid: o, r: .62 };
    },
    '🏠': function (sn) {
      var o = solid(), W1 = hex('#E9B878'), W2 = hex('#D49A58'), RF = hex('#D2463C'), D = hex('#4A2A1C'), sl = Math.atan2(.62, .86);
      prism(o, I(), [[-.72,0],[.72,0],[.72,.95],[0,1.47],[-.72,.95]], .68, W1, .05);
      [.24,.48,.72].forEach(function (y) { prism(o, T(0,y,0), rect(.727,.018), .687, W2, 0); });
      var arch = [[-.36,.02],[.36,.02],[.36,.5]]; for (var a = 1; a < 10; a++) arch.push([Math.cos(a/10*Math.PI)*.36, .5 + Math.sin(a/10*Math.PI)*.34]); arch.push([-.36,.5]);
      prism(o, chain(T(0,0,.0), S(1.17,1.07,1)), arch, .70, hex('#FFF1DC'), .1); prism(o, I(), arch, .712, D, 0);
      [-1,1].forEach(function (s) { var m = chain(T(0,1.56,0), RZ(-s*sl)); prism(o, m, s > 0 ? [[-.03,-.07],[1.06,-.07],[1.06,.03],[-.03,.03]] : [[-1.06,-.07],[.03,-.07],[.03,.03],[-1.06,.03]], .86, RF, .2);
        if (sn) for (var a = 0; a < 7; a++) sph(o, chain(m, T(s*(.05 + a*.155), .035, 0), S(.15, .075, .84 + .05*sin(a*2.3))), SNOWC, 0); });
      [-1,1].forEach(function (s) { [-1,1].forEach(function (t) { sph(o, T(s*.13,1.10+t*.035,.70), hex('#FFFFFF'), .3, .048); }); }); prism(o, T(0,1.07,.0), rect(.13,.06), .725, hex('#FFFFFF'), .3);
      return { solid: o, r: 1.3 };
    }
  };
  function roundTree(cols, i) {
    var o = solid(), f = solid(), m = S(1/4,1/4,1/4); tube(o, I(), [[0,-.1,0],[.03,.6,0],[0,1.3,0]], .13, WOOD, 0);
    [[0,1.75,0,.72],[-.55,1.45,.1,.52],[.55,1.5,.05,.55],[.1,1.45,.4,.55],[-.2,2.2,0,.48],[.32,2.1,.1,.45]].forEach(function (q, k) { sph(f, chain(m, T(q[0],q[1],q[2])), hex(cols[(i+k) % 3]), 0, q[3]); });
    return { solid: o, fur: furry(f, leafy(0)), scale: 4, r: 1.0 };
  }
  function pine(cols, i, sn) {
    var o = solid(), f = solid(), m = S(1/4,1/4,1/4), g = hex(cols[i % 3]); lathe(o, I(), [[.13,-.1],[.11,.5]], WOOD, 0);
    [[.85,.35,1.45],[.68,.95,2.0],[.48,1.5,2.6]].forEach(function (q) { cone(f, m, q[0], q[1], q[2], g); });
    return { solid: o, fur: furry(f, leafy(sn)), scale: 4, r: 1.0 };
  }
  function bush(cols, i, sn) {
    var f = solid(), m = S(1/3,1/3,1/3), g = hex(cols[i % 3]);
    [[0,.25,0,.42],[-.42,.2,.05,.32],[.42,.2,.02,.33]].forEach(function (q) { sph(f, chain(m, T(q[0],q[1],q[2])), g, 0, q[3]); });
    return { fur: furry(f, leafy(sn)), scale: 3, r: .8 };
  }
  function fence(hw, sn) {
    var o = solid(), W = hex('#FFFDF6'), n = Math.ceil(hw / .44);
    [.28,.62].forEach(function (y) { prism(o, T(0,y,-.05), rect(hw+1,.09), .025, hex('#EFE9DC'), 0); });
    for (var i = -n; i <= n; i++) { prism(o, T(i*.44,0,0), [[-.115,0],[.115,0],[.115,.78],[0,.93],[-.115,.78]], .03, W, .05); if (sn) sph(o, chain(T(i*.44,.885,0), S(.10,.05,.06)), SNOWC, 0); }
    return { solid: o };
  }

  function ensure(w, h) { if (cv.width < w) cv.width = w; if (cv.height < h) cv.height = h; }
  /** o: {w,h（CSS px）, hy: ちへいせん, foot: しばまるの あしもと, ppu: 1たんいの px, sky, season, deco[], walk} → {c: canvas, lights} */
  function drawScene(o) {
    if (!GRASS) GRASS = prog(GRASS_VS, GRASS_FS, [['aP',3],['aN',3],['aL',1]]);
    var D = 9, F = D * o.ppu, hc = (o.foot - o.hy) / o.ppu, K = SKY[o.sky] || SKY.day, Z = SEASON[o.season], w = o.w, h = o.h, cy = 1 - 2 * o.hy / h, near = .7, far = 90, A = (far+near)/(near-far), BB = 2*far*near/(near-far);
    var q = Math.min(2, 2600 / w, 2600 / h), W = Math.round(w * q), H = Math.round(h * q), VP = [2*F/w,0,0,0, 0,2*F/h,0,0, 0,-cy,A,-1, 0,-2*F*hc/h+cy*D,-A*D+BB,D];
    function scr(p) { var d = D - p[2]; return [w/2 + F*p[0]/d, o.hy - F*(p[1]-hc)/d, F/d]; }
    function halfW(d) { return w / 2 / F * d; }
    function ground(x, d) { return ss(17, 46, d) * (2.6 + 1.5*sin(x*.13+1.2) + 1.0*sin(x*.27+d*.12)); }
    // なにを どこに おくか
    var put3 = [], lights = [], emo = [], blobs = [], sn = Z.snow, side = halfW(D);
    function add(g, x, d, s, ry) { put3.push({ g: g, m: chain(T(x, ground(x, d), D - d), RY(ry || 0), S(s, s, s)) }); if (d < 15 && g.r && blobs.length < 8) blobs.push([x + .15, D - d + .05, g.r * s * 1.15, .5]); }
    if (!o.walk) {
      add(fence(halfW(13.2) + .5, sn), 0, 13.2, 1);
      // かざりの ばしょ（よこは がめんの はば に あわせる）
      [[-.80,11.2,1.0,.25],[.52,10.6,.92,-.3],[-.46,9.9,.85,.5],[.86,11.6,1.08,-.42]].forEach(function (s, i) {
        var e = o.deco[i]; if (!e) return; var x = s[0] * halfW(s[1]);
        if (PROPS[e]) { var g = PROPS[e](sn); add(g, x, s[1], s[2], s[3]); var m = put3[put3.length-1].m; (g.lights || []).forEach(function (l) { lights.push([scr(pt(m, l[0])), l[1], l[2] || 1]); }); }
        else { emo.push([e, scr([x, 0, D - s[1]]), .95 * s[2]]); if (blobs.length < 8) blobs.push([x, D - s[1], .7, .45]); }
      });
    }
    for (var i = 0; i < 9; i++) { var u = [-1.0,-.72,-.42,.40,.70,.98,-.18,.16,1.2][i], d = [17,22,27,25,20,17.5,33,36,28][i]; add(sn ? pine(Z.tree, i, sn) : roundTree(Z.tree, i), u * halfW(d), d, 1.15 + (i % 3) * .18, i); }
    (o.walk ? [[-.95,11.5],[.9,12],[.35,13.5]] : [[-.98,12.4],[.18,12.6],[-.2,12.7]]).forEach(function (b, i) { add(bush(Z.fx === 'petal' ? ['#6DB44A','#5DA340','#7CC158'] : Z.tree, i, sn), b[0] * halfW(b[1]), b[1], .95, i); });
    if (Z.fx === 'petal' || Z.fx === '') { // はる・なつの こばな
      var fl = solid(), cs = Z.fx ? ['#FFFFFF','#FFD9E6','#FFF0A0'] : ['#FFFFFF','#FFE45C','#FF9EC0'];
      for (i = 0; i < 46; i++) { var fd = 7.6 + ((i*37) % 46) / 46 * 5.2, fx = (((i*61) % 97) / 97 * 2 - 1) * halfW(fd), fm = chain(T(fx, .15, D-fd), S(.05,.05,.05)); if (o.walk && Math.abs(D-fd) < .8) continue; for (var a = 0; a < 5; a++) sph(fl, chain(fm, RY(a*1.257), T(.9,0,0), S(.75,.35,.6)), hex(cs[i % 3]), .1); sph(fl, chain(fm, T(0,.2,0)), GOLD, .2, .55); }
      add({ solid: fl }, 0, D, 1);
    }
    // じめんの メッシュ
    var gm = { v: [], i: [], n: 0 }, NX = 80, NZ = 90, d0 = Math.max(.9, F*hc/(h-o.hy) * .82);
    for (var j = 0; j <= NZ; j++) { var dd = d0 * Math.pow(62/d0, j/NZ); for (i = 0; i <= NX; i++) { var x = (i/NX*2-1) * (halfW(dd)*1.12 + .4), y = ground(x, dd), e = .15, nn = norm([-(ground(x+e,dd)-y)/e, 1, (ground(x,dd+e)-y)/e]); gm.v.push(x, y, D-dd, nn[0], nn[1], nn[2], .046*Math.sqrt(dd)); gm.n++;
      if (i < NX && j < NZ) { var k = j*(NX+1)+i; gm.i.push(k, k+1, k+NX+1, k+1, k+NX+2, k+NX+1); } } }

    ensure(W, H); gl.viewport(0, 0, W, H); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, W, H); gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE);
    var junk = []; function up(g) { var b = upload(g); junk.push(b); return b; }
    gl.useProgram(SOL.p); gl.uniformMatrix4fv(SOL.u.uVP, false, VP); gl.uniform3fv(SOL.u.uTint, K.tint);
    put3.forEach(function (p) { if (!p.g.solid) return; var b = up(p.g.solid); SOL.bind(b); gl.uniformMatrix4fv(SOL.u.uM, false, p.m); gl.drawElements(gl.TRIANGLES, b.n, gl.UNSIGNED_SHORT, 0); });
    gl.useProgram(FUR.p); gl.uniformMatrix4fv(FUR.u.uVP, false, VP); gl.uniform3fv(FUR.u.uTint, K.tint); gl.uniform3fv(FUR.u.uSway, [0,-.1,0]);
    put3.forEach(function (p) { if (!p.g.fur) return; var b = up(p.g.fur), s = p.g.scale; FUR.bind(b); gl.uniformMatrix4fv(FUR.u.uBone, false, chain(p.m, S(s,s,s))); for (var i = 0; i <= 11; i++) { gl.uniform1f(FUR.u.uH, i/11); gl.drawElements(gl.TRIANGLES, b.n, gl.UNSIGNED_SHORT, 0); } });
    var U = GRASS.u, gb = up(gm), bl = new Float32Array(32); blobs.forEach(function (b, i) { bl.set(b, i*4); });
    gl.useProgram(GRASS.p); GRASS.bind(gb); gl.uniformMatrix4fv(U.uVP, false, VP); gl.uniform3fv(U.uTint, K.tint); gl.uniform1f(U.uSnow, sn); gl.uniform1f(U.uPath, o.walk ? 1 : 0); gl.uniform1f(U.uDist, D);
    gl.uniform3fv(U.uA, hex(Z.a)); gl.uniform3fv(U.uB, hex(Z.b)); gl.uniform3fv(U.uFog, hex(K.fog).map(function (c) { return Math.pow(c, 1/2.2); })); gl.uniform4fv(U.uBlob, bl);
    for (i = 0; i <= 14; i++) { gl.uniform1f(U.uH, i/14); gl.drawElements(gl.TRIANGLES, gb.n, gl.UNSIGNED_SHORT, 0); }

    // そら → けしき の じゅんに 1まいへ（くもは そらと けしきの あいだに ながすので わける）
    var dpr = Math.min(window.devicePixelRatio || 1, 2), sc = document.createElement('canvas'), sk = document.createElement('canvas'); sc.width = sk.width = Math.round(w*dpr); sc.height = sk.height = Math.round(h*dpr);
    var x2 = sc.getContext('2d'); x2.imageSmoothingQuality = 'high'; x2.drawImage(cv, 0, cv.height-H, W, H, 0, 0, sc.width, sc.height); x2.scale(dpr, dpr);
    junk.forEach(function (b) { gl.deleteBuffer(b.vb); gl.deleteBuffer(b.ib); });
    emo.forEach(function (e) { x2.font = Math.round(e[1][2]*e[2]) + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x2.textAlign = 'center'; x2.textBaseline = 'alphabetic'; x2.fillText(e[0], e[1][0], e[1][1] - e[1][2]*e[2]*.06); });
    var y2 = sk.getContext('2d'); y2.scale(dpr, dpr); var gr = y2.createLinearGradient(0, 0, 0, o.hy*1.05); K.sky.forEach(function (c, i) { gr.addColorStop([0,.6,1][i], c); }); y2.fillStyle = gr; y2.fillRect(0, 0, w, h);
    var sx = w*.80, sy = o.sky === 'evening' ? o.hy*.62 : o.hy*.26, rr = Math.max(15, Math.min(26, w*.045));
    if (o.sky === 'night') {
      for (i = 0; i < 70; i++) { y2.fillStyle = 'rgba(255,250,225,' + (.35 + (i*7 % 10)/16) + ')'; y2.beginPath(); y2.arc((i*137.5) % w, (i*53.7) % (o.hy*.9), .6 + (i % 4)*.3, 0, 7); y2.fill(); }
    }
    glow(y2, sx, sy, rr*(o.sky === 'night' ? 3.4 : 5), o.sky === 'night' ? '255,240,190' : o.sky === 'evening' ? '255,214,140' : '255,250,214', .85);
    y2.fillStyle = o.sky === 'night' ? '#FFF3C9' : o.sky === 'evening' ? '#FFE9B8' : '#FFFBE6'; y2.beginPath(); y2.arc(sx, sy, rr*.8, 0, 7); y2.fill();
    return { sky: sk, scene: sc, lights: lights, cloud: K.cloud };
  }
  function glow(x, cx, cy, r, rgb, a) { var g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); g.addColorStop(.25, 'rgba(' + rgb + ',' + a*.45 + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)'); x.fillStyle = g; x.fillRect(cx-r, cy-r, r*2, r*2); }
  /** ふわふわの くも */
  function cloudCanvas(col, k) {
    var c = document.createElement('canvas'); c.width = 260; c.height = 130; var x = c.getContext('2d'), P2 = [[60,82,34],[98,62,44],[142,56,48],[184,74,38],[122,88,40],[214,90,22],[34,94,20]];
    var rgb = [1,3,5].map(function (i) { return parseInt(col.substr(i,2),16); });
    P2.forEach(function (p, i) { var r = p[2]*(1 + .12*sin(i*3+k*2)), g = x.createRadialGradient(p[0]-r*.2, p[1]-r*.35, r*.1, p[0], p[1], r); g.addColorStop(0, 'rgba(' + rgb + ',1)'); g.addColorStop(.62, 'rgba(' + rgb + ',.85)'); g.addColorStop(1, 'rgba(' + rgb + ',0)'); x.fillStyle = g; x.beginPath(); x.arc(p[0], p[1], r, 0, 7); x.fill(); });
    c.className = 'cl cl' + k; return c;
  }

  var scenes = [], noScene = false;
  function mountScene(el, walk) {
    var s = { el: el, walk: walk, key: '', at: 0, parts: [] }, box = s.box = document.createElement('div'); box.className = 'scn'; box.setAttribute('aria-hidden', 'true');
    s.fx = document.createElement('canvas'); s.fx.className = 'fx'; el.insertBefore(box, el.firstChild); el._scn = s; scenes.push(s);
  }
  function stepScene(s, now, dt) {
    var el = s.el, w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
    var sky = el.getAttribute('data-sky') || 'day', se = seasonOf(+el.getAttribute('data-month') || new Date().getMonth() + 1), deco = (el.getAttribute('data-deco') || '').split(' ').filter(Boolean), key = [w, h, sky, se, deco].join('|');
    if (key !== s.key && now - s.at > 250) {
      s.key = key; s.at = now;
      var foot = s.walk ? h * .695 : h - 29, r = drawScene({ w: w, h: h, foot: foot, hy: s.walk ? foot - Math.max(80, h*.13) : foot - 92, ppu: s.walk ? 77 : 72, sky: sky, season: se, deco: deco, walk: s.walk });
      s.box.textContent = ''; [r.sky, cloudCanvas(r.cloud, 1), cloudCanvas(r.cloud, 2), r.scene, s.fx].forEach(function (c) { s.box.appendChild(c); });
      s.fx.width = w; s.fx.height = h; s.x = s.fx.getContext('2d'); s.lights = r.lights; s.sky = sky; s.kind = SEASON[se].fx || (sky === 'night' ? 'fire' : ''); s.parts = [];
      for (var i = 0, n = s.kind ? Math.round(clamp(w*h/ (s.kind === 'snow' ? 5200 : 13000), 8, 90)) : 0; i < n; i++) s.parts.push({ x: Math.random()*w, y: Math.random()*h, z: .4 + Math.random()*.6, p: Math.random()*7 });
    }
    if (!s.x) return; var x = s.x, t = now/1000; x.clearRect(0, 0, w, h);
    s.parts.forEach(function (p) {
      var k = s.kind, v = k === 'snow' ? 22 : k === 'fire' ? 0 : 26; p.y += v*p.z*dt; p.x += (sin(t*.9+p.p)*9 + (k === 'snow' ? 3 : k === 'fire' ? 0 : -14))*p.z*dt; if (k === 'fire') p.y += sin(t*.7+p.p*2)*6*dt;
      if (p.y > h+6) { p.y = -6; p.x = Math.random()*w; } if (p.x < -8) p.x = w+6; if (p.x > w+8) p.x = -6;
      if (k === 'snow') { x.fillStyle = 'rgba(255,255,255,' + (.45+p.z*.5) + ')'; x.beginPath(); x.arc(p.x, p.y, 1+p.z*1.7, 0, 7); x.fill(); }
      else if (k === 'fire') glow(x, p.x, h*.45 + p.y*.5, 7, '215,255,120', .5+.5*sin(t*2+p.p*3));
      else { x.save(); x.translate(p.x, p.y); x.rotate(t*1.3+p.p); x.scale(1, .45+.4*sin(t*2+p.p)); x.fillStyle = k === 'petal' ? '#FFC4D8' : ['#E2762F','#EFA13A','#C9482E'][Math.floor(p.p) % 3]; x.beginPath(); x.ellipse(0, 0, 3.2+p.z*2, 2+p.z*1.4, 0, 0, 7); x.fill(); x.restore(); }
    });
    // ツリーの あかり
    x.globalCompositeOperation = 'lighter'; var on = s.sky === 'night' ? .95 : s.sky === 'evening' ? .7 : .32;
    s.lights.forEach(function (l, i) { var c = l[1]; glow(x, l[0][0], l[0][1], l[0][2]*(s.sky === 'night' ? .26 : .17)*l[2], [1,3,5].map(function (q) { return parseInt(c.substr(q,2),16); }).join(','), on*(.55+.45*sin(t*2.2+i*1.9))); });
    x.globalCompositeOperation = 'source-over';
  }

  /* ================= 画面との つなぎ ================= */
  var yardDog = null, views = [], look = null, last = 0, slow = 0, dead = false;
  function mount(el) {
    var mode = el.getAttribute('data-mode') || 'big'; if (!FRAME[mode]) mode = 'big';
    var v = mode === 'yard' && yardDog;
    if (!v) {
      var c = document.createElement('canvas'); c.className = 'd3c'; c.setAttribute('aria-label', 'しばまる'); c.setAttribute('role', 'img');
      v = { c: c, x: c.getContext('2d'), d: new Dog(mode), fresh: true };
      if (mode === 'yard') yardDog = v;
    }
    el.textContent = ''; el.appendChild(v.c); v.el = el; el._d3 = v; v.d.lastX = null;
    if (views.indexOf(v) < 0) views.push(v);
  }
  function scan() {
    if (dead) return;
    var els = document.querySelectorAll('.d3'); for (var i = 0; i < els.length; i++) if (!els[i]._d3) mount(els[i]);
    views = views.filter(function (v) { return document.contains(v.c); });
    var ys = document.querySelectorAll('.yard, .walk'); for (i = 0; i < ys.length; i++) if (!ys[i]._scn) mountScene(ys[i], ys[i].classList.contains('walk'));
  }
  function state(v, r, dt) {
    var e = v.el, m = v.d.mode, st = { size: +e.getAttribute('data-size') || 1, acc: e.getAttribute('data-acc') || '', emoji: e.getAttribute('data-emoji') || '', badge: e.getAttribute('data-badge') || '' };
    var u = r.width / FRAME[m].h, cx = r.left + r.width / 2, d = v.d;
    st.v = d.lastX === null || !dt ? 0 : (cx - d.lastX) / u / dt; d.lastX = cx;
    if (m === 'yard') {
      var dg = document.getElementById('dog'), y = dg && dg.closest('.yard'), D = window.DOG || {};
      st.dir = D.dir; st.sleeping = !!D.sleeping; st.walking = !!dg && dg.classList.contains('walking'); st.night = !!y && y.classList.contains('night'); st.warm = !!y && /morning|evening/.test(y.className);
    } else if (m === 'walk') { st.dir = -1; st.walking = true; var sk = e.closest('.walk'); sk = sk && sk.getAttribute('data-sky'); st.night = sk === 'night'; st.warm = sk === 'morning' || sk === 'evening'; }
    if (look && m !== 'walk' && performance.now() - look.t < 2500) st.look = [clamp((look.x - cx) / 170, -1.1, 1.1), clamp((look.y - (r.top + r.height * .45)) / 260, -.5, .5)];
    return st;
  }
  function frame(now) {
    if (dead) return; requestAnimationFrame(frame);
    var raw = (now - last) / 1000; last = now; if (document.hidden) return;
    var dt = clamp(raw, .001, .3); scan();
    // おもい 端末では 毛の 層を へらす
    if (views.length && raw < .25) { slow = slow * .97 + (raw > .04 ? 1 : 0) * .03; if (slow > .7 && quality > 0) { quality--; slow = 0; } }
    var dpr = Math.min(window.devicePixelRatio || 1, 2) * (quality === 0 ? .75 : 1);
    scenes = scenes.filter(function (s) { return document.contains(s.el) || s.el.classList.contains('yard'); });
    try { if (!noScene) scenes.forEach(function (s) { if (document.contains(s.el)) stepScene(s, now, dt); }); }
    catch (e) { noScene = true; root.classList.add('d3-noscn'); if (window.console) console.warn('dog3d scene:', e); }   // はいけいだけ だめなら もとの はいけいに
    views.forEach(function (v) {
      var r = v.c.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) return;
      var px = Math.min(900, Math.round(v.c.offsetWidth * dpr * (dpr < 1.5 ? 1.5 : 1))), st = state(v, r, dt);
      if (v.c.width !== px) v.c.width = v.c.height = px;
      if (v.fresh) { v.fresh = false; if (v.d.mode === 'big') v.d.play('happy', 2600); }
      for (var left = dt; left > 0; left -= .04) v.d.step(Math.min(left, .04), st); // コマが とんでも はやさは おなじ
      draw(v.d, px, st);
      v.x.clearRect(0, 0, px, px); v.x.drawImage(cv, 0, cv.height - px, px, px, 0, 0, px, px);
    });
  }
  cv.addEventListener('webglcontextlost', function () { dead = true; off(); if (window.render && document.getElementById('yardSlot')) try { window.render(); } catch (e) {} });
  ['pointermove', 'pointerdown'].forEach(function (n) { document.addEventListener(n, function (e) { look = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { passive: true }); });

  window.DOG3D = {
    scan: scan,
    /** el の なかの（はぶくと にわの）しばまるに しぐさを させる */
    play: function (name, ms, el) {
      if (dead) return; var v = yardDog; if (el) { var s = el.querySelector('.d3'); v = s && s._d3; }
      if (v) v.d.play(name, ms);
    }
  };
  root.classList.remove('d3-off'); root.classList.add('d3-on');
  scan(); requestAnimationFrame(frame);
})();

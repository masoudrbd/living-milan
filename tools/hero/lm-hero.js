/*
 * Living Milan - project page hero (WebGL, no libraries). Same pattern as the Maritime hero (mem-hero.js).
 * Three stacked layers of one city, from the app's own baked data (15 x 13 km around the Duomo):
 *   L1 streets, water and parks (rasterised from the OpenStreetMap ground tiles),
 *   L2 buildings at their measured heights (max height per 125 m cell),
 *   L3 the metro and tram network, with vehicles moving along the real line geometry (illustrative, not live).
 * Drag (mouse) or a mostly-horizontal swipe (touch) orbits the stack; gentle auto-rotate pauses while you interact.
 * Vertical page scroll on a phone is left alone (touch-action: pan-y). No wheel or pinch zoom.
 * Falls back to the static <img data-scene-fallback> when WebGL, reduced motion, Save-Data or device rules say no.
 * ?hero=static | ?hero=3d forces either; ?herot=<seconds> freezes the animation (screenshots).
 */
(function () {
  "use strict";
  var root = document.querySelector("[data-lm-hero]");
  if (!root) return;
  var qs = new URLSearchParams(location.search);
  var force = qs.get("hero");
  var fixedT = qs.get("herot") != null ? parseFloat(qs.get("herot")) : null;
  var nav = navigator;
  var coarse = matchMedia("(pointer: coarse)").matches;
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var ok = !reduce && !(nav.connection && nav.connection.saveData) &&
    (!coarse || ((nav.deviceMemory || 4) >= 4 && (nav.hardwareConcurrency || 4) >= 6));
  if (force === "3d") ok = true;
  if (force === "static" || !ok) { root.setAttribute("data-lm-hero-mode", "static"); return; }

  var fallback = root.parentElement.querySelector("[data-scene-fallback]");
  var me = document.currentScript && document.currentScript.src;
  var base = root.getAttribute("data-base") || (me ? me.replace(/[^\/]*$/, "") : "./");
  var ver = root.getAttribute("data-v") || "1";
  var gl, cv, prog = {}, st = {}, W = 0, H = 0, CW = 0, CH = 0, dpr = 1, vis = true, ready = false, raf = 0, last = 0;
  var P = { mx: 0, my: 0 };
  var cam = { userYaw: 0, userPitch: 0, vy: 0, vp: 0, autoT: 0, autoPaused: false, resumeAt: 0, held: false, lastYaw: 0, lastPitch: 0, lastDist: 0 };
  var rtl = (document.documentElement.getAttribute("dir") || "").toLowerCase() === "rtl";
  var LY = [0, 3.2, 6.4], LX = 7.5, LZ = 6.5, HX = 5.0;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function hex(c) {
    c = (c || "").trim().replace("#", "");
    if (c.length === 3) c = c.split("").map(function (x) { return x + x; }).join("");
    var n = parseInt(c, 16) || 0;
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }
  function theme() {
    var cs = getComputedStyle(document.documentElement), light = document.documentElement.dataset.theme === "light";
    return { light: light, accent: hex(cs.getPropertyValue("--accent")), accent2: hex(cs.getPropertyValue("--accent-2")), fg: hex(cs.getPropertyValue("--fg")),
      plane: light ? [0.05, 0.08, 0.14] : [0.55, 0.72, 0.85], bld0: light ? [0.55, 0.6, 0.68] : [0.2, 0.27, 0.36] };
  }
  /* ---- matrices (column-major) ---- */
  function mul(a, b) { var o = new Float32Array(16); for (var r = 0; r < 4; r++) for (var c = 0; c < 4; c++) { var s = 0; for (var k = 0; k < 4; k++) s += a[r + k * 4] * b[k + c * 4]; o[r + c * 4] = s; } return o; }
  function persp(fov, asp, n, f) { var t = 1 / Math.tan(fov / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; }
  function norm3(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function look(e, t) {
    var z = norm3([e[0] - t[0], e[1] - t[1], e[2] - t[2]]), x = norm3(cross([0, 1, 0], z)), y = cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
  }
  function shader(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  function program(vs, fs, uniforms, attribs) {
    var p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, vs)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
    attribs.forEach(function (a, i) { gl.bindAttribLocation(p, i, a); }); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("link");
    var u = {}; uniforms.forEach(function (n) { u[n] = gl.getUniformLocation(p, n); }); return { p: p, u: u };
  }
  function buf(arr, stride, dyn) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); return { b: b, n: arr.length / stride }; }

  var VS_MESH = "attribute vec3 aP;attribute vec4 aC;uniform mat4 uM;varying vec4 vC;void main(){vC=aC;gl_Position=uM*vec4(aP,1.);}";
  var FS_MESH = "precision mediump float;uniform vec3 uLo,uHi,uTop;varying vec4 vC;void main(){float h=vC.r;vec3 c=mix(uLo,uHi,smoothstep(.0,.45,h));c=mix(c,uTop,smoothstep(.45,1.,h));c*=vC.g;gl_FragColor=vec4(c,1.);}";
  var VS_TEX = "attribute vec3 aP;attribute vec2 aT;uniform mat4 uM;varying vec2 vT;void main(){vT=aT;gl_Position=uM*vec4(aP,1.);}";
  var FS_TEX = "precision mediump float;uniform sampler2D uTex;uniform vec3 uRoad,uWater,uGreen;uniform float uA;varying vec2 vT;void main(){vec3 t=texture2D(uTex,vT).rgb;" +
    "vec3 c=uRoad*t.r*.75+uWater*t.g*.8+uGreen*t.b*.22;float a=clamp(t.r*.75+t.g*.8+t.b*.22,0.,1.);vec2 e=min(vT,1.-vT);float f=smoothstep(0.,.035,min(e.x,e.y))*uA;gl_FragColor=vec4(c*f,a*f);}";
  var VS_RIB = "attribute vec3 aP;attribute vec2 aV;uniform mat4 uM;varying vec2 vV;void main(){vV=aV;gl_Position=uM*vec4(aP,1.);}";
  var FS_RIB = "precision mediump float;uniform vec3 uC;uniform float uA,uSoft;varying vec2 vV;void main(){float d=abs(vV.x);float a=uSoft>.5?pow(1.-d,2.2):smoothstep(1.,.6,d);a*=uA;gl_FragColor=vec4(uC*a,a);}";
  var VS_LN = "attribute vec4 aP;uniform mat4 uM;varying float vW;void main(){vW=aP.w;gl_Position=uM*vec4(aP.xyz,1.);}";
  var FS_LN = "precision mediump float;uniform vec4 uC;uniform float uMode,uT;varying float vW;void main(){float a=uC.a;" +
    "if(uMode>1.5){float t=fract(vW),ph=floor(vW)*.371;float p=fract(uT*.18+ph);a*=(.18+.82*exp(-pow((t-p)*9.,2.)))*sin(t*3.1416);}" +
    "else if(uMode>.5){if(fract(vW*3.)>.5)discard;}gl_FragColor=vec4(uC.rgb*a,a);}";
  var VS_PT = "attribute vec4 aP;uniform mat4 uM;uniform float uSize,uScale;varying float vK;void main(){vec4 q=uM*vec4(aP.xyz,1.);gl_Position=q;vK=aP.w;gl_PointSize=max(2.,uSize*uScale/q.w);}";
  var FS_PT = "precision mediump float;uniform vec4 uC;uniform float uRing;varying float vK;void main(){float d=length(gl_PointCoord-.5);" +
    "float a=uRing>.5?smoothstep(.5,.42,d)*smoothstep(.2,.32,d):smoothstep(.5,.1,d);a*=uC.a;if(a<.01)discard;vec3 c=vK>.5?vec3(.95,.55,.16):uC.rgb;gl_FragColor=vec4(c*a,a);}";

  function W3(x, n, y) { return [x / 100, y, -n / 100]; } // decametres -> km, y up, z = -north
  function build(D) {
    // ---- L2 buildings: one box per 125 m cell, height = tallest building (x5 vertical exaggeration)
    var g = D.grid, G = g.g / 100, gw = g.w, gh = g.h, hb = atob(g.hgt), cb = atob(g.cov), x0 = D.win[0] / 100, n1 = D.win[3] / 100;
    var v = [], k = 0;
    function face(a, b, c, d, hh, sh) { [a, b, c, a, c, d].forEach(function (p) { v.push(p[0], p[1], p[2], hh, sh, 0, 0); }); }
    for (var j = 0; j < gh; j++) for (var i = 0; i < gw; i++) {
      var h = hb.charCodeAt(j * gw + i), cv_ = cb.charCodeAt(j * gw + i) / 255;
      if (h < 6 || cv_ < 0.1) continue;
      var cx = x0 + (i + 0.5) * G, cz = -(n1 - (j + 0.5) * G), s = G * (0.28 + 0.34 * Math.sqrt(cv_)), y0 = LY[1], y1 = y0 + Math.min(1.3, h * 0.0042);
      var hh = Math.min(1, h / 160), A = [cx - s, y0, cz - s], B = [cx + s, y0, cz - s], C = [cx + s, y0, cz + s], Dd = [cx - s, y0, cz + s];
      var A1 = [A[0], y1, A[2]], B1 = [B[0], y1, B[2]], C1 = [C[0], y1, C[2]], D1 = [Dd[0], y1, Dd[2]];
      face(A1, D1, C1, B1, hh, 1.0); face(Dd, C, C1, D1, hh, 0.78); face(B, A, A1, B1, hh, 0.5); face(C, B, B1, C1, hh, 0.66); face(A, Dd, D1, A1, hh, 0.58); k++;
    }
    st.bld = buf(new Float32Array(v), 7); st.cells = k;
    // ---- planes (L1 textured, L2/L3 frames)
    var q = [];
    [[-LX, -LZ, 0, 0], [LX, -LZ, 1, 0], [LX, LZ, 1, 1], [-LX, -LZ, 0, 0], [LX, LZ, 1, 1], [-LX, LZ, 0, 1]].forEach(function (p) { q.push(p[0], LY[0], p[1], p[2], p[3]); });
    st.ground = buf(new Float32Array(q), 5);
    var fr = [], fill = [];
    LY.forEach(function (y, li) {
      var c = [[-LX, y, -LZ], [LX, y, -LZ], [LX, y, LZ], [-LX, y, LZ]];
      for (var e = 0; e < 4; e++) { var a = c[e], b = c[(e + 1) % 4]; fr.push(a[0], a[1], a[2], 0, b[0], b[1], b[2], 0); }
      if (li) [c[0], c[1], c[2], c[0], c[2], c[3]].forEach(function (p) { fill.push(p[0], p[1], p[2], 0, 0); });
      // corner ticks
      c.forEach(function (p) { fr.push(p[0], p[1], p[2], 0, p[0], p[1] - 0.25, p[2], 0); });
    });
    st.frame = buf(new Float32Array(fr), 4); st.fill = buf(new Float32Array(fill), 5);
    // ---- L3 ribbons: metro (and faint copies on L1), trams
    st.paths = [];
    function ribbon(out, pts, y, w) {
      for (var i = 0; i < pts.length - 1; i++) {
        var a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, nx = -dz / L * w, nz = dx / L * w;
        var p0 = [a[0] + nx, y, a[1] + nz, 1, 0], p1 = [a[0] - nx, y, a[1] - nz, -1, 0], p2 = [b[0] + nx, y, b[1] + nz, 1, 0], p3 = [b[0] - nx, y, b[1] - nz, -1, 0];
        [p0, p1, p2, p1, p3, p2].forEach(function (p) { out.push(p[0], p[1], p[2], p[3], p[4]); });
      }
    }
    var met = {}, tr = [], trG = [];
    D.lines.forEach(function (l) {
      var pts = []; for (var i = 0; i < l.p.length; i += 2) { var w = W3(l.p[i], l.p[i + 1], 0); pts.push([w[0], w[2]]); }
      if (pts.length < 2) return;
      var len = [0]; for (i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      st.paths.push({ m: l.t === "m", pts: pts, len: len, c: hex(l.c), k: l.k });
      if (l.t === "m") { var o = met[l.k] || (met[l.k] = { c: hex(l.c), core: [], glow: [], low: [] }); ribbon(o.core, pts, LY[2], 0.045); ribbon(o.glow, pts, LY[2] - 0.002, 0.22); ribbon(o.low, pts, LY[0] + 0.004, 0.03); }
      else { ribbon(tr, pts, LY[2] - 0.004, 0.016); ribbon(trG, pts, LY[1] + 0.003, 0.012); }
    });
    st.metro = Object.keys(met).sort().map(function (k) { var o = met[k]; return { c: o.c, core: buf(new Float32Array(o.core), 5), glow: buf(new Float32Array(o.glow), 5), low: buf(new Float32Array(o.low), 5) }; });
    st.tram = buf(new Float32Array(tr), 5); st.tramL2 = buf(new Float32Array(trG), 5);
    // ---- interchanges: ring on L3, dashed pillar to L1
    var sp = [], pil = [];
    for (var s = 0; s < D.stations.length; s += 2) { var w = W3(D.stations[s], D.stations[s + 1], 0); sp.push(w[0], LY[2] + 0.01, w[2], 0); pil.push(w[0], LY[0], w[2], 0, w[0], LY[2], w[2], LY[2]); }
    st.stations = buf(new Float32Array(sp), 4); st.pillars = buf(new Float32Array(pil), 4);
    // ---- data arcs from L1 up to L3 (feeds), deterministic
    var rnd = 7; function R() { rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; }
    var arc = [];
    for (var a = 0; a < 14; a++) {
      var ang = R() * 6.283, r0 = 1.5 + R() * 4.5, ax = Math.cos(ang) * r0, az = Math.sin(ang) * r0 * 0.85, bx = ax * 0.35 + (R() - 0.5), bz = az * 0.35 + (R() - 0.5), prev = null;
      for (var t = 0; t <= 24; t++) {
        var u = t / 24, p = [ax + (bx - ax) * u, LY[0] + (LY[2] - LY[0]) * Math.sin(u * 1.5708) + Math.sin(u * 3.1416) * 0.6, az + (bz - az) * u, a + u * 0.999];
        if (prev) arc.push(prev[0], prev[1], prev[2], prev[3], p[0], p[1], p[2], p[3]); prev = p;
      }
    }
    st.arcs = buf(new Float32Array(arc), 4);
    // ---- vehicles: 3 per metro run, 1 per tram run
    st.veh = []; st.paths.forEach(function (p, i) { var n = p.m ? Math.max(1, Math.round(p.len[p.len.length - 1] / 3)) : 1; for (var j = 0; j < n; j++) st.veh.push({ p: p, o: (j + 0.37 * i) / n, sp: (p.m ? 0.55 : 0.22) * (i % 2 ? 1 : -1) }); });
    st.vb = gl.createBuffer(); st.va = new Float32Array(st.veh.length * 4);
  }
  function at(p, d) {
    var L = p.len, tot = L[L.length - 1]; d = ((d % tot) + tot) % tot; var i = 1; while (i < L.length - 1 && L[i] < d) i++;
    var u = (d - L[i - 1]) / ((L[i] - L[i - 1]) || 1), a = p.pts[i - 1], b = p.pts[i]; return [a[0] + (b[0] - a[0]) * u, b[1] * u + a[1] * (1 - u)];
  }
  function resize() {
    var r = root.getBoundingClientRect(); CW = r.width; CH = r.height;
    dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1 : 1.5);
    W = Math.max(2, Math.round(r.width * dpr)); H = Math.max(2, Math.round(r.height * dpr)); cv.width = W; cv.height = H;
  }
  function project(M, p) { var x = M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], y = M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15]; return [(x / w * 0.5 + 0.5) * CW, (0.5 - y / w * 0.5) * CH, w]; }

  function draw(t) {
    var T = st.theme, asp = W / H, wide = asp > 1.25;
    var dist = wide ? 35 : Math.max(40, 30 / asp);
    var autoYaw = 0.55 + cam.autoT * 0.045, autoPitch = 0.62 + 0.05 * Math.sin(cam.autoT * 0.07);
    var parX = (!cam.held && !coarse) ? P.mx * 0.12 : 0, parY = (!cam.held && !coarse) ? -P.my * 0.04 : 0;
    var yaw = autoYaw + cam.userYaw + parX, pitch = clamp(autoPitch + cam.userPitch + parY, 0.3, 1.2);
    cam.lastYaw = yaw; cam.lastPitch = pitch; cam.lastDist = dist;
    var tgt = [0, LY[1], 0];
    var eye = [tgt[0] + dist * Math.cos(pitch) * Math.sin(yaw), tgt[1] + dist * Math.sin(pitch), tgt[2] + dist * Math.cos(pitch) * Math.cos(yaw)];
    var proj = persp(0.62, asp, 1, 120);
    var shiftX = wide ? (rtl ? -0.36 : 0.36) : 0, shiftY = wide ? 0.04 : 0.42;
    var S = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, shiftX, shiftY, 0, 1]);
    var M = mul(S, mul(proj, look(eye, tgt)));
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false);
    // L1 ground texture
    var x = prog.tex; gl.useProgram(x.p); gl.uniformMatrix4fv(x.u.uM, false, M);
    gl.uniform3fv(x.u.uRoad, T.light ? [0.1, 0.14, 0.22] : [0.72, 0.8, 0.9]); gl.uniform3fv(x.u.uWater, T.accent); gl.uniform3fv(x.u.uGreen, [0.35, 0.62, 0.4]); gl.uniform1f(x.u.uA, 0.95);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex); gl.uniform1i(x.u.uTex, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.ground.b); gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12); gl.drawArrays(gl.TRIANGLES, 0, st.ground.n);
    // ribbons helper
    var rb = prog.rib; gl.useProgram(rb.p); gl.uniformMatrix4fv(rb.u.uM, false, M);
    function rib(o, c, a, soft) { if (!o.n) return; gl.uniform3fv(rb.u.uC, c); gl.uniform1f(rb.u.uA, a); gl.uniform1f(rb.u.uSoft, soft); gl.bindBuffer(gl.ARRAY_BUFFER, o.b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12); gl.drawArrays(gl.TRIANGLES, 0, o.n); }
    st.metro.forEach(function (m) { rib(m.low, m.c, 0.55, 0); });
    rib(st.fill, T.plane, T.light ? 0.035 : 0.03, 0);
    gl.disableVertexAttribArray(1);
    // lines: frames, pillars, arcs
    var l = prog.ln; gl.useProgram(l.p); gl.uniformMatrix4fv(l.u.uM, false, M); gl.uniform1f(l.u.uT, t);
    function lines(o, c, a, mode) { gl.uniform4f(l.u.uC, c[0], c[1], c[2], a); gl.uniform1f(l.u.uMode, mode); gl.bindBuffer(gl.ARRAY_BUFFER, o.b); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.LINES, 0, o.n); }
    lines(st.frame, T.accent, 0.38, 0);
    lines(st.pillars, T.light ? T.fg : [0.85, 0.9, 0.95], 0.28, 1);
    lines(st.arcs, T.accent2, 0.75, 2);
    // L2 buildings (opaque, depth write)
    gl.depthMask(true);
    var m = prog.mesh; gl.useProgram(m.p); gl.uniformMatrix4fv(m.u.uM, false, M);
    gl.uniform3fv(m.u.uLo, T.bld0); gl.uniform3fv(m.u.uHi, T.light ? [0.2, 0.55, 0.55] : [0.35, 0.68, 0.66]); gl.uniform3fv(m.u.uTop, T.accent2);
    gl.enableVertexAttribArray(1); gl.bindBuffer(gl.ARRAY_BUFFER, st.bld.b);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12); gl.drawArrays(gl.TRIANGLES, 0, st.bld.n);
    gl.depthMask(false);
    // L2 tram traces, L3 network
    gl.useProgram(rb.p);
    rib(st.tramL2, [0.95, 0.55, 0.16], 0.25, 0);
    rib(st.tram, [0.95, 0.55, 0.16], 0.5, 0);
    st.metro.forEach(function (m) { rib(m.glow, m.c, T.light ? 0.25 : 0.35, 1); });
    st.metro.forEach(function (m) { rib(m.core, m.c, 1, 0); });
    gl.disableVertexAttribArray(1);
    // points: vehicles + stations
    var va = st.va; st.veh.forEach(function (v, i) { var p = at(v.p, v.o * v.p.len[v.p.len.length - 1] + t * v.sp); va[i * 4] = p[0]; va[i * 4 + 1] = LY[2] + 0.03; va[i * 4 + 2] = p[1]; va[i * 4 + 3] = v.p.m ? 0 : 1; });
    var pp = prog.pt; gl.useProgram(pp.p); gl.uniformMatrix4fv(pp.u.uM, false, M); gl.uniform1f(pp.u.uScale, H / 900);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.vb); gl.bufferData(gl.ARRAY_BUFFER, va, gl.DYNAMIC_DRAW); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.uniform1f(pp.u.uSize, 260); gl.uniform1f(pp.u.uRing, 0); gl.uniform4f(pp.u.uC, 1, 1, 1, 0.95); gl.drawArrays(gl.POINTS, 0, st.veh.length);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.stations.b); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.uniform1f(pp.u.uSize, 520); gl.uniform1f(pp.u.uRing, 1); gl.uniform4f(pp.u.uC, T.light ? 0.1 : 0.93, T.light ? 0.12 : 0.95, T.light ? 0.18 : 0.98, 0.95); gl.drawArrays(gl.POINTS, 0, st.stations.n);
    gl.depthMask(true);
    // labels at each layer's right-most corner
    if (st.labs) LY.forEach(function (y, i) {
      var best = null; [[-LX, y, -LZ], [LX, y, -LZ], [LX, y, LZ], [-LX, y, LZ]].forEach(function (c) { var s = project(M, c); if (s[2] > 0 && (!best || (rtl ? s[0] < best[0] : s[0] > best[0]))) best = s; });
      var el = st.labs[i]; if (!el || !best) return;
      var bx = rtl ? Math.max(28, Math.min(best[0] - 14 - el.offsetWidth, CW - el.offsetWidth - 8)) : Math.max(8, Math.min(best[0] + 14, CW - el.offsetWidth - 28)); el.style.transform = "translate(" + bx.toFixed(1) + "px," + (best[1] - el.offsetHeight / 2).toFixed(1) + "px)";
    });
  }
  function tickCamera(now) {
    var dt = last ? clamp((now - last) / 1000, 0, 0.1) : 0.016;
    if (!cam.held) {
      if (cam.resumeAt && now >= cam.resumeAt) { cam.autoPaused = false; cam.resumeAt = 0; }
      if (!cam.autoPaused) cam.autoT += dt;
      if (cam.vy || cam.vp) {
        cam.userYaw += cam.vy * dt; cam.userPitch = clamp(cam.userPitch + cam.vp * dt, -0.3, 0.5);
        var damp = Math.exp(-dt * 7); cam.vy *= damp; cam.vp *= damp;
        if (Math.abs(cam.vy) < 1e-4) cam.vy = 0; if (Math.abs(cam.vp) < 1e-4) cam.vp = 0;
      }
    }
  }
  function frame(now) {
    raf = 0; if (!ready) return;
    if (fixedT == null) { if (!vis || document.hidden) return; if (now - last < 33) { raf = requestAnimationFrame(frame); return; } tickCamera(now); last = now; }
    draw(fixedT != null ? fixedT : now / 1000);
    if (fixedT == null) raf = requestAnimationFrame(frame);
  }
  function kick() { if (ready && !raf && fixedT == null) raf = requestAnimationFrame(frame); }
  function redrawNow() { if (!ready) return; if (fixedT != null) draw(fixedT); else kick(); }
  function bindOrbit() {
    var host = root.closest(".lm-hero-stage") || root.closest("section") || root;
    host.classList.add("lm-hero-stage");
    var drag = null, pts = {}, swallowClick = false;
    function uiTarget(el) { return el && el.closest && el.closest("a,button,input,textarea,select,option,label,video,audio,iframe,summary,details,[contenteditable],[role=button],[role=link],[data-no-drag]"); }
    host.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (uiTarget(e.target) && host.contains(e.target)) return;
      pts[e.pointerId] = 1;
      if (Object.keys(pts).length > 1) { drag = null; cam.held = false; host.classList.remove("is-grabbing"); return; }
      if (!e.isPrimary) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, lt: e.timeStamp, on: false, touch: e.pointerType !== "mouse" };
      if (!drag.touch) e.preventDefault();
    });
    host.addEventListener("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.on) {
        if (Math.hypot(dx, dy) < (drag.touch ? 8 : 5)) return;
        if (drag.touch && Math.abs(dy) >= Math.abs(dx)) { drag = null; return; }
        drag.on = true; try { host.setPointerCapture(e.pointerId); } catch (err) {}
        host.classList.add("is-grabbing"); try { getSelection().removeAllRanges(); } catch (err) {}
        cam.held = true; cam.vy = cam.vp = 0; cam.autoPaused = true; cam.resumeAt = 0;
      }
      var ox = e.clientX - drag.lx, oy = e.clientY - drag.ly, dt = Math.max(1, e.timeStamp - drag.lt) / 1000;
      drag.lx = e.clientX; drag.ly = e.clientY; drag.lt = e.timeStamp;
      var yawStep = -ox * 0.005, pitchStep = drag.touch ? 0 : oy * 0.0035;
      cam.userYaw += yawStep; cam.userPitch = clamp(cam.userPitch + pitchStep, -0.3, 0.5);
      cam.vy = cam.vy * 0.6 + (yawStep / dt) * 0.4; cam.vp = cam.vp * 0.6 + (pitchStep / dt) * 0.4;
      redrawNow();
    });
    function endPointer(e) {
      delete pts[e.pointerId];
      if (!drag || e.pointerId !== drag.id) return;
      var wasOn = drag.on; drag = null;
      if (wasOn) {
        swallowClick = e.type === "pointerup"; setTimeout(function () { swallowClick = false; }, 0);
        host.classList.remove("is-grabbing"); try { host.releasePointerCapture(e.pointerId); } catch (err) {}
        cam.held = false; cam.vy = clamp(cam.vy, -6, 6); cam.vp = clamp(cam.vp, -3, 3); cam.resumeAt = performance.now() + 2500; redrawNow();
      }
    }
    host.addEventListener("pointerup", endPointer); host.addEventListener("pointercancel", endPointer);
    host.addEventListener("click", function (e) { if (swallowClick) { swallowClick = false; e.preventDefault(); e.stopPropagation(); } }, true);
    host.addEventListener("dragstart", function (e) { if (drag) e.preventDefault(); });
    try { window.__lmHero = { getCamera: function () { return { yaw: cam.lastYaw, pitch: cam.lastPitch, dist: cam.lastDist, userYaw: cam.userYaw, userPitch: cam.userPitch, held: cam.held, autoPaused: cam.autoPaused, cells: st.cells }; } }; } catch (err) {}
  }
  function start(D, img) {
    cv = document.createElement("canvas"); cv.className = "lm-hero-cv"; cv.setAttribute("aria-hidden", "true");
    gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, stencil: false, powerPreference: "low-power" });
    if (!gl) return;
    prog.mesh = program(VS_MESH, FS_MESH, ["uM", "uLo", "uHi", "uTop"], ["aP", "aC"]);
    prog.tex = program(VS_TEX, FS_TEX, ["uM", "uTex", "uRoad", "uWater", "uGreen", "uA"], ["aP", "aT"]);
    prog.rib = program(VS_RIB, FS_RIB, ["uM", "uC", "uA", "uSoft"], ["aP", "aV"]);
    prog.ln = program(VS_LN, FS_LN, ["uM", "uC", "uMode", "uT"], ["aP"]);
    prog.pt = program(VS_PT, FS_PT, ["uM", "uC", "uSize", "uScale", "uRing"], ["aP"]);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    st.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, st.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    build(D); st.theme = theme();
    cv.style.touchAction = "pan-y";
    root.appendChild(cv);
    var labs = (root.getAttribute("data-labels") || "").split("||");
    st.labs = labs.map(function (s) { if (!s) return null; var p = s.split("|"), el = document.createElement("span"); el.className = "lm-hero-lab"; el.setAttribute("aria-hidden", "true"); el.innerHTML = "<b></b><i></i>"; el.firstChild.textContent = p[0]; el.lastChild.textContent = p[1] || ""; root.parentElement.appendChild(el); return el; });
    resize(); ready = true; bindOrbit();
    if (fixedT != null) { cam.autoT = fixedT; draw(fixedT); }
    kick();
    requestAnimationFrame(function () { cv.classList.add("on"); root.parentElement.classList.add("lm-on"); });
    if (fallback) fallback.style.opacity = "0";
    root.setAttribute("data-lm-hero-ready", "1");
    new MutationObserver(function () { st.theme = theme(); redrawNow(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    if (window.ResizeObserver) new ResizeObserver(function () { resize(); redrawNow(); }).observe(root); else addEventListener("resize", function () { resize(); redrawNow(); });
    new IntersectionObserver(function (e) { vis = e[0].isIntersecting; if (vis) kick(); }, { rootMargin: "80px" }).observe(root);
    document.addEventListener("visibilitychange", kick);
    if (!coarse) addEventListener("pointermove", function (e) { if (cam.held) return; P.mx = e.clientX / innerWidth * 2 - 1; P.my = e.clientY / innerHeight * 2 - 1; }, { passive: true });
    cv.addEventListener("webglcontextlost", function (e) { e.preventDefault(); ready = false; cv.remove(); if (st.labs) st.labs.forEach(function (l) { if (l) l.remove(); }); if (fallback) fallback.style.opacity = ""; }, false);
  }
  function go() {
    var im = new Image();
    var dP = fetch(base + "lm-hero.json?v=" + ver).then(function (r) { if (!r.ok) throw 0; return r.json(); });
    var iP = new Promise(function (res, rej) { im.onload = res; im.onerror = rej; im.src = base + "lm-hero-streets.webp?v=" + ver; });
    Promise.all([dP, iP]).then(function (v) { try { start(v[0], im); } catch (e) { root.setAttribute("data-lm-hero-error", String(e && e.message || e)); if (cv && cv.parentNode) cv.remove(); } }).catch(function () { root.setAttribute("data-lm-hero-error", "load"); });
  }
  if (document.readyState === "complete") setTimeout(go, 200); else addEventListener("load", function () { setTimeout(go, 200); }, { once: true });
})();

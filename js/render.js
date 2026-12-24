/* render.js — three.js scene, cubies, spring-physics turns */
(function (global) {
  'use strict';
  var AXIS_VEC = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };

  var PALETTES = {
    classic: { U: '#f4f6f8', R: '#d7263d', F: '#12a150', D: '#ffd400', L: '#ff7a00', B: '#1a5fd0', body: '#111318' },
    neon: { U: '#d8fff7', R: '#ff2e88', F: '#00ffa3', D: '#ffe83d', L: '#ff8a00', B: '#2e6bff', body: '#080a10' },
    gold: { U: '#fff3c4', R: '#c9a227', F: '#8f6b18', D: '#e8c86a', L: '#a9801f', B: '#6b4f11', body: '#151006' },
    mirror: { U: '#e9eef5', R: '#b9c2cf', F: '#9aa4b3', D: '#d3dae4', L: '#aab3c1', B: '#8b95a4', body: '#0d1016' },
    pixel: { U: '#ffffff', R: '#ff004d', F: '#00e436', D: '#ffec27', L: '#ffa300', B: '#29adff', body: '#1d2b53' }
  };

  function stickerTexture(hex, pixel) {
    var s = 128, cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var g = cv.getContext('2d');
    g.clearRect(0, 0, s, s);
    var r = pixel ? 4 : 26;
    function rr(x, y, w, h, rad) {
      g.beginPath();
      g.moveTo(x + rad, y); g.arcTo(x + w, y, x + w, y + h, rad);
      g.arcTo(x + w, y + h, x, y + h, rad); g.arcTo(x, y + h, x, y, rad);
      g.arcTo(x, y, x + w, y, rad); g.closePath();
    }
    var grad = g.createLinearGradient(0, 0, s, s);
    grad.addColorStop(0, shade(hex, 1.16)); grad.addColorStop(0.55, hex); grad.addColorStop(1, shade(hex, 0.82));
    g.fillStyle = grad; rr(4, 4, s - 8, s - 8, r); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 3; g.stroke();
    var tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    return tex;
  }

  function shade(hex, f) {
    var n = parseInt(hex.slice(1), 16);
    var r = Math.min(255, Math.round(((n >> 16) & 255) * f));
    var gg = Math.min(255, Math.round(((n >> 8) & 255) * f));
    var b = Math.min(255, Math.round((n & 255) * f));
    return 'rgb(' + r + ',' + gg + ',' + b + ')';
  }

  function Renderer(canvas) {
    var self = this;
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.scene.background = null;
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    this.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.view = new THREE.Group(); // camera-ish orbit applied to root
    this.scene.add(this.view);

    var hemi = new THREE.HemisphereLight(0xeaf1ff, 0x2a3140, 1.5);
    this.scene.add(hemi);
    var key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(6, 9, 7); this.scene.add(key);
    var fill = new THREE.DirectionalLight(0x9dc0ff, 1.05); fill.position.set(-8, -4, -6); this.scene.add(fill);
    var rim = new THREE.DirectionalLight(0x66ffcc, 0.35); rim.position.set(-3, 6, -8); this.scene.add(rim);

    this.view.add(this.root);
    this.orbit = { x: 0.52, y: 0.72, dist: 9, velX: 0, velY: 0, targetDist: 9 };
    this.cubies = [];
    this.anims = [];
    this.spin = null;
    this.snap = { k: 320, damp: 26 };
    this.n = 3; this.spacing = 1;
    this.palette = PALETTES.classic;
    this.texCache = {};
    this._t = performance.now();

    window.addEventListener('resize', function () { self.resize(); });
    this.resize();
    this._loop();
  }

  Renderer.prototype.resize = function () {
    var w = this.canvas.clientWidth || window.innerWidth;
    var h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  };

  Renderer.prototype.tex = function (hex, pixel) {
    var k = hex + (pixel ? 'p' : '');
    if (!this.texCache[k]) this.texCache[k] = stickerTexture(hex, pixel);
    return this.texCache[k];
  };

  /* build visuals from a CubeModel */
  Renderer.prototype.build = function (model, skin) {
    var self = this;
    this.n = model.n;
    this.spacing = 1;
    this.palette = PALETTES[skin] || PALETTES.classic;
    while (this.root.children.length) this.root.remove(this.root.children[0]);
    this.cubies = [];
    var n = model.n, off = (n - 1) / 2, size = 0.955, half = size / 2;
    var bodyMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(this.palette.body), roughness: 0.55, metalness: 0.25 });
    var geo = new THREE.BoxGeometry(size, size, size);
    var stickerGeo = new THREE.PlaneGeometry(size * 0.86, size * 0.86);

    model.cubies().forEach(function (cd) {
      var g = new THREE.Group();
      g.position.set((cd.p[0] - off), (cd.p[1] - off), (cd.p[2] - off));
      g.add(new THREE.Mesh(geo, bodyMat));
      cd.stickers.forEach(function (st) {
        var hex = self.palette[CUBE_FACES[st.c]] || '#888';
        var mat = new THREE.MeshStandardMaterial({
          map: self.tex(hex, skin === 'pixel'), roughness: skin === 'gold' ? 0.28 : 0.42,
          metalness: skin === 'gold' ? 0.85 : (skin === 'mirror' ? 0.95 : 0.05), transparent: true, alphaTest: 0.05
        });
        var m = new THREE.Mesh(stickerGeo, mat);
        var nv = new THREE.Vector3(st.n[0], st.n[1], st.n[2]);
        m.position.copy(nv).multiplyScalar(half + 0.012);
        m.lookAt(m.position.clone().add(nv));
        g.add(m);
      });
      g.userData.grid = cd.p.slice();
      self.root.add(g);
      self.cubies.push({ group: g, grid: cd.p.slice() });
    });
    this.fitCamera();
    return this;
  };

  Renderer.prototype.fitCamera = function () {
    var d = this.n * 2.05 + 2.4;
    this.orbit.dist = d; this.orbit.targetDist = d;
  };

  Renderer.prototype.setSkin = function (model, skin) { this.build(model, skin); };

  Renderer.prototype.gridIndex = function (worldCoord) { return Math.round(worldCoord + (this.n - 1) / 2); };

  Renderer.prototype.cubiesInLayer = function (axis, idx) {
    var ai = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
    var list = Array.isArray(idx) ? idx : [idx];
    return this.cubies.filter(function (c) { return list.indexOf(c.grid[ai]) >= 0; });
  };

  /* start a live drag turn; caller sets angle then commits */
  Renderer.prototype.beginTurn = function (axis, idx, dirSign) {
    var self = this;
    var pivot = new THREE.Group();
    this.root.add(pivot);
    var movers = this.cubiesInLayer(axis, idx);
    idx = Array.isArray(idx) ? idx[0] : idx;
    movers.forEach(function (c) { pivot.attach(c.group); });
    var st = { axis: axis, idx: idx, pivot: pivot, movers: movers, angle: 0, vel: 0, target: 0, dir: dirSign, live: true, done: null };
    this.spin = st;
    return st;
  };

  Renderer.prototype.setTurnAngle = function (st, angle) {
    st.angle = angle;
    st.pivot.rotation[st.axis] = angle;
  };

  /* commit (turns>0) or cancel (0) with spring physics */
  Renderer.prototype.endTurn = function (st, turns, cb) {
    var self = this;
    var target = st.dir * turns * Math.PI / 2;
    st.live = false; st.target = target; st.done = cb || null;
    st.vel = st.dir * turns * 9.5; // flick impulse
    st.spring = true;
    if (turns === 0) { st.target = 0; st.vel = -st.angle * 6; }
  };

  Renderer.prototype.quickTurn = function (axis, idx, dir, turns, cb) {
    var st = this.beginTurn(axis, idx, dir);
    st.idx = Array.isArray(idx) ? idx[0] : idx;
    st.angle = 0; st.pivot.rotation[axis] = 0;
    this.endTurn(st, turns, cb);
    return st;
  };

  Renderer.prototype.finish = function (st) {
    var axis = st.axis, pivot = st.pivot;
    pivot.rotation[axis] = st.target;
    pivot.updateMatrixWorld(true);
    var self = this;
    st.movers.forEach(function (c) {
      self.root.attach(c.group);
      var p = c.group.position;
      c.group.position.set(Math.round(p.x), Math.round(p.y), Math.round(p.z));
      snapQuat(c.group);
      c.grid = [self.gridIndex(c.group.position.x), self.gridIndex(c.group.position.y), self.gridIndex(c.group.position.z)];
    });
    this.root.remove(pivot);
    this.spin = null;
    var cb = st.done; st.done = null;
    if (cb) cb();
  };

  function snapQuat(obj) {
    var m = new THREE.Matrix4().makeRotationFromQuaternion(obj.quaternion);
    var e = m.elements;
    for (var i = 0; i < 16; i++) e[i] = Math.round(e[i]);
    var q = new THREE.Quaternion().setFromRotationMatrix(m);
    obj.quaternion.copy(q);
  }

  Renderer.prototype.orbitBy = function (dx, dy, inertia) {
    this.orbit.velY += dx * 0.0032;
    this.orbit.velX += dy * 0.0032;
    if (!inertia) { this.orbit.y += this.orbit.velY; this.orbit.x += this.orbit.velX; this.orbit.velY = this.orbit.velX = 0; }
  };

  Renderer.prototype.zoom = function (f) {
    this.orbit.targetDist = Math.max(this.n * 1.55, Math.min(this.n * 4.6, this.orbit.targetDist * f));
  };

  Renderer.prototype.pick = function (clientX, clientY) {
    var r = this.canvas.getBoundingClientRect();
    var ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    var ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    var hits = ray.intersectObjects(this.root.children, true);
    if (!hits.length) return null;
    var h = hits[0];
    var obj = h.object, guard = 0;
    while (obj && !obj.userData.grid && guard++ < 12) obj = obj.parent;
    if (!obj || !obj.userData.grid) return null;
    var local = this.root.worldToLocal(h.point.clone());
    var nrm = h.face ? h.face.normal.clone() : new THREE.Vector3(0, 1, 0);
    var mesh = h.object;
    nrm.applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()));
    var inv = this.root.getWorldQuaternion(new THREE.Quaternion()).invert();
    nrm.applyQuaternion(inv);
    return { point: local, normal: nrm, cubie: obj, grid: obj.userData.grid };
  };

  Renderer.prototype._loop = function () {
    var self = this;
    var last = performance.now();
    function frame(now) {
      var dt = Math.min(0.05, (now - last) / 1000); last = now;
      // orbit inertia
      var o = self.orbit;
      if (!self.draggingView) {
        o.y += o.velY; o.x += o.velX;
        o.velY *= 0.92; o.velX *= 0.92;
        if (Math.abs(o.velY) < 1e-5) o.velY = 0;
        if (Math.abs(o.velX) < 1e-5) o.velX = 0;
      }
      o.x = Math.max(-1.35, Math.min(1.35, o.x));
      o.dist += (o.targetDist - o.dist) * Math.min(1, dt * 9);
      var cx = Math.sin(o.y) * Math.cos(o.x) * o.dist;
      var cy = Math.sin(o.x) * o.dist;
      var cz = Math.cos(o.y) * Math.cos(o.x) * o.dist;
      self.camera.position.set(cx, cy, cz);
      self.camera.lookAt(0, 0, 0);

      // spring turn
      var st = self.spin;
      if (st && !st.live) {
        var k = self.snap.k, damp = self.snap.damp;
        // fixed-step substepping keeps the stiff spring stable at any frame rate
        var span = Math.min(dt, 0.12), hstep = 1 / 480;
        var steps = Math.max(1, Math.min(120, Math.ceil(span / hstep)));
        var sub = span / steps;
        for (var si = 0; si < steps; si++) {
          var acc = (st.target - st.angle) * k - st.vel * damp;
          st.vel += acc * sub;
          st.angle += st.vel * sub;
        }
        if (Math.abs(st.target - st.angle) < 0.0015 && Math.abs(st.vel) < 0.12) {
          st.angle = st.target; st.pivot.rotation[st.axis] = st.target;
          self.finish(st);
        } else {
          st.pivot.rotation[st.axis] = st.angle;
        }
      }
      self.renderer.render(self.scene, self.camera);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  };

  /* settle time in ms -> critically-damped-ish spring */
  Renderer.prototype.setSnap = function (ms) {
    var d = Math.max(18, Math.min(90, 8000 / Math.max(60, ms)));
    this.snap = { damp: d, k: (d / 2) * (d / 2) * 1.15 };
  };

  Renderer.prototype.busy = function () { return !!(this.spin && !this.spin.live); };

  global.Renderer = Renderer;
  global.PALETTES = PALETTES;
})(window);

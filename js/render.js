/* render.js — three.js scene, cubies, spring-physics turns */
(function (global) {
  'use strict';
  var AXIS_VEC = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };

  var PALETTES = {
    classic: { U: '#f4f6f8', R: '#d7263d', F: '#12a150', D: '#ffd400', L: '#ff7a00', B: '#1a5fd0', body: '#111318' },
    neon: { U: '#d8fff7', R: '#ff2e88', F: '#00ffa3', D: '#ffe83d', L: '#ff8a00', B: '#2e6bff', body: '#080a10' },
    gold: { U: '#fff3c4', R: '#c9a227', F: '#8f6b18', D: '#e8c86a', L: '#a9801f', B: '#6b4f11', body: '#151006' },
    mirror: { U: '#e9eef5', R: '#b9c2cf', F: '#9aa4b3', D: '#d3dae4', L: '#aab3c1', B: '#8b95a4', body: '#0d1016' },
    pixel: { U: '#ffffff', R: '#ff004d', F: '#00e436', D: '#ffec27', L: '#ffa300', B: '#29adff', body: '#1d2b53' },
    glass: { U: '#eaf7ff', R: '#7fd8ff', F: '#8affd4', D: '#fff3b0', L: '#ffd0a8', B: '#a8c2ff', body: '#0a1220' },
    candy: { U: '#fff1f6', R: '#ff5d8f', F: '#7ce38b', D: '#ffe066', L: '#ffa94d', B: '#7aa2ff', body: '#150d14' },
    carbon: { U: '#dfe3e8', R: '#8a1c28', F: '#1f6b45', D: '#b99413', L: '#8a4b12', B: '#1b3d78', body: '#0a0b0d' },
    sunset: { U: '#ffe9d6', R: '#ff6b6b', F: '#ffd166', D: '#ffb4a2', L: '#f78c6b', B: '#8e7dff', body: '#140f1a' }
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

  function roundedBoxGeometry(size, radius) {
    var g = new THREE.BoxGeometry(size, size, size, 5, 5, 5);
    var pos = g.attributes.position, v = new THREE.Vector3(), cl = new THREE.Vector3(), d = new THREE.Vector3();
    var half = size / 2, inner = half - radius;
    for (var i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      cl.set(Math.max(-inner, Math.min(inner, v.x)), Math.max(-inner, Math.min(inner, v.y)), Math.max(-inner, Math.min(inner, v.z)));
      d.copy(v).sub(cl);
      if (d.lengthSq() > 1e-8) { d.normalize().multiplyScalar(radius); v.copy(cl).add(d); }
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  }

  /* soft studio environment so metal and clearcoat have something to reflect */
  function envTexture(renderer) {
    var c = document.createElement('canvas'); c.width = 512; c.height = 256;
    var g = c.getContext('2d');
    var lg = g.createLinearGradient(0, 0, 0, 256);
    lg.addColorStop(0, '#9fb6ff'); lg.addColorStop(0.45, '#2a3550'); lg.addColorStop(1, '#0a0d14');
    g.fillStyle = lg; g.fillRect(0, 0, 512, 256);
    var blobs = [[110, 60, 150, 'rgba(255,255,255,.85)'], [380, 40, 110, 'rgba(120,255,220,.5)'], [280, 190, 190, 'rgba(90,120,255,.35)']];
    blobs.forEach(function (b) {
      var rg = g.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]);
      rg.addColorStop(0, b[3]); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(0, 0, 512, 256);
    });
    var tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    var pmrem = new THREE.PMREMGenerator(renderer);
    var env = pmrem.fromEquirectangular(tex).texture;
    pmrem.dispose(); tex.dispose();
    return env;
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
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.scene.environment = envTexture(this.renderer);

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.view = new THREE.Group(); // camera-ish orbit applied to root
    this.scene.add(this.view);

    var hemi = new THREE.HemisphereLight(0xeaf1ff, 0x2a3140, 1.5);
    this.scene.add(hemi);
    var key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(7, 11, 8); this.scene.add(key);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1; key.shadow.camera.far = 42;
    key.shadow.camera.left = -9; key.shadow.camera.right = 9;
    key.shadow.camera.top = 9; key.shadow.camera.bottom = -9;
    key.shadow.radius = 5; key.shadow.bias = -0.0012;
    var fill = new THREE.DirectionalLight(0x9dc0ff, 1.05); fill.position.set(-8, -4, -6); this.scene.add(fill);
    var rim = new THREE.DirectionalLight(0x66ffcc, 0.35); rim.position.set(-3, 6, -8); this.scene.add(rim);

    this.view.add(this.root);
    var floorMat = new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.38 });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = -2.2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
    this.orbit = { x: 0.52, y: 0.72, dist: 9, velX: 0, velY: 0, targetDist: 9, damp: 4.2, limit: 1.32 };
    this.idle = 0; this.lastInput = performance.now();
    this.geoCache = {}; this.matCache = {};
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
    if (this.cubies && this.cubies.length) this.fitCamera();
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
    var gk = size + ':' + 0.11;
    var geo = this.geoCache[gk] || (this.geoCache[gk] = roundedBoxGeometry(size, 0.11));
    var mk = 'body|' + this.palette.body;
    var bodyMat = this.matCache[mk] || (this.matCache[mk] = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(this.palette.body), roughness: 0.42, metalness: 0.55,
      clearcoat: 0.5, clearcoatRoughness: 0.35, envMapIntensity: 0.9
    }));
    var sgk = 'sticker:' + size;
    var stickerGeo = this.geoCache[sgk] || (this.geoCache[sgk] = new THREE.PlaneGeometry(size * 0.86, size * 0.86));

    model.cubies().forEach(function (cd) {
      var g = new THREE.Group();
      g.position.set((cd.p[0] - off), (cd.p[1] - off), (cd.p[2] - off));
      var bodyMesh = new THREE.Mesh(geo, bodyMat);
      bodyMesh.castShadow = true; bodyMesh.receiveShadow = true;
      g.add(bodyMesh);
      cd.stickers.forEach(function (st) {
        var hex = self.palette[CUBE_FACES[st.c]] || '#888';
        var shiny = skin === 'gold' || skin === 'mirror' || skin === 'glass';
        var sk = hex + '|' + skin;
        var mat = self.matCache[sk] || (self.matCache[sk] = new THREE.MeshPhysicalMaterial({
          map: self.tex(hex, skin === 'pixel'),
          roughness: skin === 'gold' ? 0.24 : shiny ? 0.12 : 0.34,
          metalness: skin === 'gold' ? 0.9 : skin === 'mirror' ? 0.98 : shiny ? 0.15 : 0.02,
          clearcoat: shiny ? 1 : 0.55, clearcoatRoughness: shiny ? 0.08 : 0.3,
          envMapIntensity: shiny ? 1.5 : 0.75,
          transparent: true, alphaTest: 0.05
        }));
        var m = new THREE.Mesh(stickerGeo, mat);
        m.castShadow = false; m.receiveShadow = false;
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
    // fit the cube on the short side of the viewport, so a phone in portrait still shows all of it
    var fov = this.camera.fov * Math.PI / 180;
    // fit the cube's bounding sphere: exact for any aspect, so portrait and landscape both frame it
    var R = this.n * 0.87;
    var dv = R / Math.sin(fov / 2);
    var tanH = Math.tan(fov / 2) * Math.max(0.3, this.camera.aspect);
    var dh = R / Math.sin(Math.atan(tanH));
    var d = Math.max(dv, dh) * 1.06;
    this.orbit.dist = d; this.orbit.targetDist = d;
    if (this.floor) this.floor.position.y = -(this.n / 2) - 0.9;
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

  /* the finger sets a target; a mass-spring carries the layer there, so a fast swipe lags and settles like real mass */
  Renderer.prototype.setTurnAngle = function (st, angle) {
    st.target = angle;
    st.k = 560; st.d = 48;
    this.lastInput = performance.now();
  };

  /* commit (turns>0) or cancel (0) with spring physics */
  /* release: keep the finger's angular velocity as momentum, then settle with the snap spring (no jerk: angle and velocity are continuous) */
  Renderer.prototype.endTurn = function (st, turns, cb, flickVel) {
    var target = turns > 0 ? st.dir * turns * Math.PI / 2 : 0;
    st.live = false; st.done = cb || null;
    st.target = target;
    var v = (typeof flickVel === 'number' && isFinite(flickVel)) ? flickVel : st.vel;
    if (turns > 0) v = Math.abs(v) > 0.4 ? v : st.dir * turns * 7.5;
    else v = v * 0.55;
    var max = 26; st.vel = Math.max(-max, Math.min(max, v));
    var sp = this.snap;
    st.k = sp.k; st.d = sp.damp;
    this.lastInput = performance.now();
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
    this.lastInput = performance.now();
    this.orbit.velY += dx * 0.0026;
    this.orbit.velX += dy * 0.0026;
    var cap = 0.16;
    this.orbit.velY = Math.max(-cap, Math.min(cap, this.orbit.velY));
    this.orbit.velX = Math.max(-cap, Math.min(cap, this.orbit.velX));
    if (!inertia) {
      this.orbit.y += this.orbit.velY * 60 * 0.016;
      this.orbit.x += this.orbit.velX * 60 * 0.016;
      this.orbit.velY = this.orbit.velX = 0;
    }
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
      var o = self.orbit, now = performance.now();
      // idle drift fades in only when nothing has happened for a while
      var idleTarget = (!self.draggingView && !self.spin && now - self.lastInput > 5500) ? 1 : 0;
      self.idle += (idleTarget - self.idle) * Math.min(1, dt * 1.6);
      if (self.idle > 0.002) o.velY += 0.00028 * self.idle * dt * 60;

      if (!self.draggingView) {
        o.y += o.velY * dt * 60;
        o.x += o.velX * dt * 60;
        var decay = Math.exp(-o.damp * dt);       // frame-rate independent momentum
        o.velY *= decay; o.velX *= decay;
        if (Math.abs(o.velY) < 2e-5) o.velY = 0;
        if (Math.abs(o.velX) < 2e-5) o.velX = 0;
        // rubber band at the poles instead of a hard clamp
        if (Math.abs(o.x) > o.limit) {
          var over = Math.abs(o.x) - o.limit;
          o.velX -= Math.sign(o.x) * over * 9 * dt * 60;
          o.velX *= Math.exp(-3.4 * dt);
          if (over > 0.42) { o.x = Math.sign(o.x) * (o.limit + 0.42); o.velX *= 0.4; }
        }
      }
      o.dist += (o.targetDist - o.dist) * (1 - Math.exp(-9 * dt));
      var cx = Math.sin(o.y) * Math.cos(o.x) * o.dist;
      var cy = Math.sin(o.x) * o.dist;
      var cz = Math.cos(o.y) * Math.cos(o.x) * o.dist;
      self.camera.position.set(cx, cy, cz);
      self.camera.lookAt(0, 0, 0);

      // spring turn
      var st = self.spin;
      if (st) {
        var k = st.k || self.snap.k, damp = st.d || self.snap.damp;
        // fixed-step substepping keeps the stiff spring stable at any frame rate
        var span = Math.min(dt, 0.1), hstep = 1 / 600;
        var steps = Math.max(1, Math.min(140, Math.ceil(span / hstep)));
        var sub = span / steps;
        for (var si = 0; si < steps; si++) {
          var acc = (st.target - st.angle) * k - st.vel * damp;
          st.vel += acc * sub;
          st.angle += st.vel * sub;
        }
        st.pivot.rotation[st.axis] = st.angle;
        if (!st.live && Math.abs(st.target - st.angle) < 0.0022 && Math.abs(st.vel) < 0.16) {
          st.angle = st.target; st.pivot.rotation[st.axis] = st.target;
          self.finish(st);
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

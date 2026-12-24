/* input.js — pointer physics: drag a face to turn a layer, drag outside to orbit */
(function (global) {
  'use strict';
  function Input(renderer, opts) {
    this.r = renderer; this.o = opts || {};
    this.pointers = new Map();
    this.mode = null; this.start = null; this.turn = null; this.axisInfo = null;
    this.pinch = 0;
    this._bind();
  }

  Input.prototype._bind = function () {
    var self = this, el = this.r.canvas;
    el.style.touchAction = 'none';

    el.addEventListener('pointerdown', function (e) {
      el.setPointerCapture(e.pointerId);
      self.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (self.pointers.size === 2) {
        var p = Array.from(self.pointers.values());
        self.pinch = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        self.mode = 'pinch';
        return;
      }
      var hit = self.r.pick(e.clientX, e.clientY);
      self._speed = 0; self._lastAng = undefined; self._lastT = undefined;
      if (hit && !self.r.busy() && !self.o.locked()) {
        self.mode = 'turn';
        self.start = { x: e.clientX, y: e.clientY };
        self.hit = hit;
        self.turn = null; self.axisInfo = null;
      } else {
        self.mode = 'orbit';
        self.r.draggingView = true;
        self.start = { x: e.clientX, y: e.clientY };
      }
    });

    el.addEventListener('pointermove', function (e) {
      if (!self.pointers.has(e.pointerId)) return;
      var prev = self.pointers.get(e.pointerId);
      var dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      self.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (self.mode === 'pinch' && self.pointers.size >= 2) {
        var p = Array.from(self.pointers.values());
        var d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        if (self.pinch) self.r.zoom(self.pinch / Math.max(1, d));
        self.pinch = d;
        return;
      }
      if (self.mode === 'orbit') {
        self.r.orbitBy(dx, dy, true);
        return;
      }
      if (self.mode === 'turn') self._dragTurn(e);
    });

    function up(e) {
      self.pointers.delete(e.pointerId);
      if (self.mode === 'pinch' && self.pointers.size < 2) { self.mode = null; self.pinch = 0; return; }
      if (self.mode === 'orbit') { self.mode = null; self.r.draggingView = false; return; }
      if (self.mode === 'turn') {
        self.mode = null;
        if (!self.turn) return;
        var st = self.turn;
        var fling = Math.abs(self._speed || 0) > 2.2;
        var commit = Math.abs(st.angle) > 0.30 || (fling && Math.abs(st.angle) > 0.07);
        var turns = commit ? 1 : 0;
        var dir = st.angle > 0 ? 1 : -1;
        self.r.endTurn(st, turns, function () {
          if (commit && self.o.onTurn) self.o.onTurn(st.axis, st.idx, dir * st.dir, 1);
        }, (self._speed || 0) * st.dir);
        self.turn = null;
      }
    }
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', function (e) { self.mode = null; self.turn = null; self.pointers.delete(e.pointerId); });

    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.r.zoom(e.deltaY > 0 ? 1.08 : 0.93);
    }, { passive: false });
  };

  /* choose the turn axis from the drag direction, using screen projection of the tangent */
  Input.prototype._dragTurn = function (e) {
    var self = this, r = this.r, hit = this.hit;
    var dx = e.clientX - this.start.x, dy = e.clientY - this.start.y;
    if (!this.axisInfo) {
      if (Math.hypot(dx, dy) < 7) return;
      var nrm = hit.normal.clone();
      var nAxes = ['x', 'y', 'z'].filter(function (a) { return Math.abs(nrm[a]) < 0.5; });
      var best = null;
      nAxes.forEach(function (a) {
        var axisV = new THREE.Vector3(a === 'x' ? 1 : 0, a === 'y' ? 1 : 0, a === 'z' ? 1 : 0);
        var tangent = new THREE.Vector3().crossVectors(axisV, nrm).normalize();
        if (tangent.lengthSq() < 0.01) return;
        var s = self._screenDir(hit.point.clone(), tangent);
        var d = s.x * dx + s.y * dy;
        if (!best || Math.abs(d) > Math.abs(best.d)) best = { axis: a, d: d, screen: s };
      });
      if (!best) return;
      var idx = hit.grid[best.axis === 'x' ? 0 : best.axis === 'y' ? 1 : 2];
      var sign = best.d >= 0 ? 1 : -1;
      var st = r.beginTurn(best.axis, idx, sign);
      this.axisInfo = { axis: best.axis, screen: best.screen, sign: sign, px: 0 };
      this.turn = st;
      st.dir = sign; st.idx = idx;
    }
    var ai = this.axisInfo;
    var proj = ai.screen.x * dx + ai.screen.y * dy;
    var angle = (proj / 95) * (Math.PI / 2);
    angle = Math.max(-Math.PI * 0.55, Math.min(Math.PI * 0.55, angle));
    var now = performance.now(), dtm = (now - (this._lastT || now)) / 1000;
    if (dtm > 0.001 && this._lastAng !== undefined) this._speed = (angle - this._lastAng) / dtm;
    this._lastAng = angle; this._lastT = now;
    r.setTurnAngle(this.turn, angle);
  };

  /* unit screen-space direction of a world tangent vector at a point */
  Input.prototype._screenDir = function (point, tangent) {
    var r = this.r, cam = r.camera, rect = r.canvas.getBoundingClientRect();
    var wq = r.root.getWorldQuaternion(new THREE.Quaternion());
    var p0 = r.root.localToWorld(point.clone());
    var p1 = r.root.localToWorld(point.clone().add(tangent.clone().multiplyScalar(0.35)));
    function toScreen(p) {
      var v = p.clone().project(cam);
      return { x: (v.x * 0.5 + 0.5) * rect.width, y: (-v.y * 0.5 + 0.5) * rect.height };
    }
    var a = toScreen(p0), b = toScreen(p1);
    var vx = b.x - a.x, vy = b.y - a.y;
    var len = Math.hypot(vx, vy) || 1;
    return { x: vx / len, y: vy / len };
  };

  global.Input = Input;
})(window);

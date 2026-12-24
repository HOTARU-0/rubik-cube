/* model.js — cube state, generic NxN, sticker-level truth */
(function (global) {
  'use strict';
  var FACES = ['U', 'R', 'F', 'D', 'L', 'B'];
  var AXIS = { U: 'y', D: 'y', R: 'x', L: 'x', F: 'z', B: 'z' };
  var SIGN = { U: 1, R: 1, F: 1, D: -1, L: -1, B: -1 }; // clockwise = +axis rotation for URF
  var NORM = {
    U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1]
  };

  function key(p, n) { return p[0] + ',' + p[1] + ',' + p[2] + '|' + n[0] + ',' + n[1] + ',' + n[2]; }

  /* rotate centered coords 90deg clockwise around +axis */
  function rot90(v, axis) {
    var x = v[0], y = v[1], z = v[2];
    if (axis === 'y') return [-z, y, x];
    if (axis === 'x') return [x, z, -y];
    return [y, -x, z];
  }

  /* grid position + normal for a face cell (row r from top of that face, col c from its left) */
  function cell(face, r, c, n) {
    var m = n - 1;
    switch (face) {
      case 'U': return { p: [c, m, r], n: [0, 1, 0] };
      case 'R': return { p: [m, m - r, m - c], n: [1, 0, 0] };
      case 'F': return { p: [c, m - r, m], n: [0, 0, 1] };
      case 'D': return { p: [c, 0, m - r], n: [0, -1, 0] };
      case 'L': return { p: [0, m - r, c], n: [-1, 0, 0] };
      default: return { p: [m - c, m - r, 0], n: [0, 0, -1] };
    }
  }

  function CubeModel(n) { this.n = n; this.reset(); }

  CubeModel.prototype.reset = function () {
    var n = this.n, st = [];
    for (var f = 0; f < 6; f++) {
      for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) {
        var k = cell(FACES[f], r, c, n);
        st.push({ p: k.p, n: k.n, c: f });
      }
    }
    this.stickers = st;
    this.history = [];
  };

  CubeModel.prototype.map = function () {
    var m = {};
    for (var i = 0; i < this.stickers.length; i++) {
      var s = this.stickers[i];
      m[key(s.p, s.n)] = s.c;
    }
    return m;
  };

  /* parse "R", "R'", "R2", "Rw", "2R", "3Rw2" into an op */
  CubeModel.prototype.parse = function (str) {
    var n = this.n, s = String(str).trim();
    var mm = /^(\d*)([URFDLB])(w?)(2|'|2'|'2)?$/.exec(s);
    if (!mm) return null;
    var depth = mm[1] ? parseInt(mm[1], 10) : 1;
    var face = mm[2], wide = mm[3] === 'w', mod = mm[4] || '';
    var turns = mod.indexOf('2') >= 0 ? 2 : 1;
    var neg = mod.indexOf("'") >= 0;
    var layers = [];
    if (wide) { var cnt = mm[1] ? depth : 2; for (var i = 0; i < cnt; i++) layers.push(i); }
    else { layers.push(depth - 1); }
    // layers counted from that face's side
    var fromTop = (face === 'U' || face === 'R' || face === 'F');
    var idx = layers.map(function (l) { return fromTop ? (n - 1 - l) : l; });
    return { face: face, axis: AXIS[face], layers: idx, turns: turns, dir: (neg ? -1 : 1) * SIGN[face] };
  };

  CubeModel.prototype.apply = function (op, record) {
    if (!op) return;
    var n = this.n, off = n - 1, ai = op.axis === 'x' ? 0 : op.axis === 'y' ? 1 : 2;
    var inLayer = function (p) { return op.layers.indexOf(p[ai]) >= 0; };
    var steps = op.turns % 4;
    this.stickers.forEach(function (s) {
      if (!inLayer(s.p)) return;
      // work in doubled centered coords so odd/even sizes stay integral
      var p = s.p.map(function (v) { return 2 * v - off; }), nn = s.n.slice();
      for (var t = 0; t < steps; t++) {
        for (var k = 0; k < (op.dir > 0 ? 1 : 3); k++) { p = rot90(p, op.axis); nn = rot90(nn, op.axis); }
      }
      s.p = p.map(function (v) { return (v + off) / 2; }); s.n = nn;
    });
    if (record !== false) this.history.push(op);
  };

  CubeModel.prototype.move = function (str, record) {
    var op = this.parse(str);
    if (!op) return null;
    this.apply(op, record);
    return op;
  };

  CubeModel.prototype.faceColors = function (face) {
    var n = this.n, m = this.map(), out = [];
    for (var r = 0; r < n; r++) {
      var row = [];
      for (var c = 0; c < n; c++) { var k = cell(face, r, c, n); row.push(m[key(k.p, k.n)]); }
      out.push(row);
    }
    return out;
  };

  CubeModel.prototype.isSolved = function () {
    for (var f = 0; f < 6; f++) {
      var g = this.faceColors(FACES[f]), base = g[0][0];
      for (var r = 0; r < g.length; r++) for (var c = 0; c < g.length; c++) if (g[r][c] !== base) return false;
    }
    return true;
  };

  CubeModel.prototype.cubies = function () {
    var by = {};
    this.stickers.forEach(function (s) {
      var k = s.p.join(',');
      (by[k] = by[k] || { p: s.p.slice(), stickers: [] }).stickers.push({ n: s.n.slice(), c: s.c });
    });
    return Object.keys(by).map(function (k) { return by[k]; });
  };

  /* facelet string URFDLB with letters URFDLB (Kociemba order) */
  CubeModel.prototype.toFacelets = function () {
    var n = this.n, m = this.map(), out = '';
    for (var f = 0; f < 6; f++) {
      for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) {
        var k = cell(FACES[f], r, c, n);
        out += FACES[m[key(k.p, k.n)]];
      }
    }
    return out;
  };

  /* 2x2 -> 3x3 facelet string (edges/centers correct) so the 3x3 solver applies */
  CubeModel.prototype.toFacelets3 = function () {
    if (this.n === 3) return this.toFacelets();
    if (this.n !== 2) return null;
    var out = '';
    for (var f = 0; f < 6; f++) {
      var g = this.faceColors(FACES[f]);
      for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) {
        var corner = (r === 0 || r === 2) && (c === 0 || c === 2);
        out += FACES[corner ? g[r >> 1][c >> 1] : f];
      }
    }
    return out;
  };

  CubeModel.prototype.clone = function () {
    var c = new CubeModel(this.n);
    c.stickers = this.stickers.map(function (s) { return { p: s.p.slice(), n: s.n.slice(), c: s.c }; });
    return c;
  };

  global.CubeModel = CubeModel;
  global.CUBE_FACES = FACES;
  global.CUBE_CELL = cell;
})(window);

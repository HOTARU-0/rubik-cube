/* solver.js — Kociemba two-phase via cubejs, lazily initialised */
(function (global) {
  'use strict';
  var state = 'idle', queue = [];
  var Solver = {
    get ready() { return state === 'ready'; },
    init: function (cb) {
      if (state === 'ready') return cb(null);
      queue.push(cb);
      if (state === 'loading') return;
      state = 'loading';
      setTimeout(function () {
        var t0 = performance.now();
        try {
          global.Cube.initSolver();
          state = 'ready';
          console.log('[solver] tables ready in ' + Math.round(performance.now() - t0) + 'ms');
          queue.splice(0).forEach(function (f) { f(null); });
        } catch (e) {
          state = 'error';
          console.error('[solver] init failed', e);
          queue.splice(0).forEach(function (f) { f(e); });
        }
      }, 40);
    },
    /* facelets: 54-char URFDLB string -> array of moves like "R", "U'", "F2" */
    solve: function (facelets) {
      if (state !== 'ready') throw new Error('solver not ready');
      var cube = global.Cube.fromString(facelets);
      var sol = cube.solve();
      return sol.split(/\s+/).filter(Boolean);
    }
  };
  global.Solver = Solver;
})(window);

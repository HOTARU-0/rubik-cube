/* app.js — wiring: state, timer, scramble, solve playback, patterns, memes */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var S = {
    n: 3, skin: 'classic', sound: true, inertia: true, memes: true, speed: 150,
    moves: 0, armed: false, running: false, t0: 0, elapsed: 0, history: [],
    playing: false, best: {}
  };
  var model, R, input, rafTimer = null, idleTimer = null, lastAction = Date.now();

  var MEMES = {
    scramble: ['باظ خلاص 💀', 'خلاص كده، اتوكل على الله 💀', 'المكعب دخل في حالة صعبة 🫠', 'كده كده هتحلها، صح؟ 👀'],
    solveStart: ['استنى بفكر 🤔', 'سيبها عليّا 🧠', 'بشوف الحل… ثانية 🫡'],
    solved: ['شغل عالي 🔥 +100 aura', 'جامد يا وحش 🎉', 'ده الـ sigma move 🗿', 'الـ aura بتاعتك طلعت لفوق 📈', 'مبروك، ده مش حظ 😎'],
    undo: ['رجعت بفلوسك 😂', 'تراجع؟ ماشي يا معلم 😅', 'التراجع شطارة برضه 🫡'],
    big: ['الحل التلقائي لسه 2×2 و3×3 😅', 'ده حجم كبير عليّا، بس تقدر تلعب بيه 👀'],
    already: ['هو محلول أصلاً يا زميلي 👀', 'فاضي محلول، اخلط الأول 😴', 'مفيش حاجة أحلها، ده سليم 😌'],
    idle: ['بتعمل إيه؟ أنا مستني 👀', 'يلا بينا، المكعب مش هيحل نفسه 😐', 'سايبه كده وخلاص؟ 🥲'],
    pattern: ['شكل ترند ده ✨', 'ده هيبقى viral 📈', 'اعمله سكرين شوت وابعته 🫡'],
    fast: ['سرعة صاروخية 🚀', 'ده مش طبيعي 🔥', 'انت بتلعب بإيد واحدة ولا إيه؟ ⚡'],
    hint: ['خد الحركة دي 🫴', 'الخطوة الجاية أهي 👇', 'ماشي، واحدة واحدة 🧩'],
    share: ['اتنسخ، ابعته لأصحابك 📤', 'خد النتيجة واعمل بيها hype 🔥']
  };

  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  function toast(msg) {
    var el = $('toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }
  function meme(msg) {
    if (!S.memes) return;
    var el = $('meme'); el.textContent = msg; el.classList.add('pop');
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('pop'); }, 1500);
  }

  /* ---------- sound ---------- */
  var actx = null;
  function audio() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }
    if (actx && actx.state === 'suspended') actx.resume();
    return actx;
  }
  function click(strength) {
    if (!S.sound) return;
    var ac = audio(); if (!ac) return;
    var t = ac.currentTime, dur = 0.055;
    var buf = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    var src = ac.createBufferSource(); src.buffer = buf;
    var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500 + Math.random() * 700; bp.Q.value = 1.1;
    var g = ac.createGain(); g.gain.value = 0.16 * (strength || 1);
    src.connect(bp); bp.connect(g); g.connect(ac.destination); src.start(t);
  }
  function buzz(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { }
  }

  function fanfare() {
    if (!S.sound) return;
    var ac = audio(); if (!ac) return;
    [0, 4, 7, 12].forEach(function (semi, i) {
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle'; o.frequency.value = 440 * Math.pow(2, semi / 12);
      var t = ac.currentTime + i * 0.075;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.14, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.36);
    });
  }

  /* ---------- timer ---------- */
  function fmt(ms) {
    var s = ms / 1000, m = Math.floor(s / 60), sec = s - m * 60;
    return m > 0 ? m + ':' + (sec < 10 ? '0' : '') + sec.toFixed(2) : sec.toFixed(2);
  }
  function startTimer() {
    if (S.running) return;
    S.running = true; S.t0 = performance.now() - S.elapsed;
    var tick = function () {
      if (!S.running) return;
      S.elapsed = performance.now() - S.t0;
      $('stat-time').textContent = fmt(S.elapsed);
      rafTimer = requestAnimationFrame(tick);
    };
    rafTimer = requestAnimationFrame(tick);
  }
  function stopTimer() { S.running = false; cancelAnimationFrame(rafTimer); $('stat-time').textContent = fmt(S.elapsed); }
  function resetTimer() { stopTimer(); S.elapsed = 0; S.armed = false; $('stat-time').textContent = '0.00'; }

  function setBadge(txt, cls) {
    var b = $('stat-state'); b.textContent = txt;
    b.className = 'hud-badge' + (cls ? ' ' + cls : '');
  }

  /* ---------- notation ---------- */
  function notation(op) {
    var n = model.n, face, suffix = '';
    var layer = op.layers[0];
    var fromTop = layer === n - 1;
    var map = { x: ['R', 'L'], y: ['U', 'D'], z: ['F', 'B'] }[op.axis];
    face = fromTop ? map[0] : map[1];
    var dirOk = fromTop ? op.dir > 0 : op.dir < 0;
    if (op.layers.length > 1) suffix = op.layers.length === 2 ? 'w' : op.layers.length + 'w';
    else if (!fromTop && layer !== 0) suffix = (n - layer) + '';
    var base = suffix + face;
    if (op.turns === 2) return base + '2';
    return base + (dirOk ? '' : "'");
  }

  /* ---------- move plumbing ---------- */
  function applyMove(op, cb, instant) {
    model.apply(op);
    pushHistory(notation(op));
    S.moves++;
    $('stat-moves').textContent = S.moves;
    lastAction = Date.now();
    if (S.armed && !S.running) startTimer();
    if (instant) { R.build(model, S.skin); if (cb) cb(); afterMove(); return; }
    R.quickTurn(op.axis, op.layers, op.dir, op.turns, function () {
      click(1); buzz(8);
      // the model is the source of truth: re-render from it so the picture can never drift
      R.build(model, S.skin);
      if (cb) cb();
      afterMove();
    });
  }

  function pushHistory(text) {
    S.history.push(text);
    if (S.history.length > 300) S.history.shift();
    renderHistory();
  }
  function renderHistory() {
    var box = $('history');
    if (!box) return;
    if (!S.history.length) { box.innerHTML = '<span class="empty">لسه مفيش حركات</span>'; return; }
    box.innerHTML = '';
    S.history.slice(-40).forEach(function (m, i) {
      var d = document.createElement('span'); d.className = 'h-mv'; d.textContent = m; box.appendChild(d);
    });
    box.scrollLeft = box.scrollWidth;
  }

  function afterMove() {
    if (model.isSolved() && S.armed) {
      S.armed = false; stopTimer();
      var key = 'cube_best_' + model.n;
      var prev = S.best[key];
      var isBest = !prev || S.elapsed < prev;
      if (isBest) { S.best[key] = S.elapsed; try { localStorage.setItem(key, String(S.elapsed)); } catch (e) { } }
      $('stat-best').textContent = fmt(S.best[key] || 0);
      if (window.CUBE_APP) window.CUBE_APP.lastResult = { n: model.n, ms: S.elapsed, moves: S.moves };
      setBadge('محلول ✓', 'live');
      fanfare(); buzz([14, 50, 18, 50, 40]);
      meme(S.elapsed < 45000 ? pick(MEMES.fast) : pick(MEMES.solved));
      toast('حلتها في ' + fmt(S.elapsed) + ' و' + S.moves + ' حركة' + (isBest ? ' — رقم قياسي!' : ''));
      hideSolverBar();
    }
  }

  function runSequence(ops, done, gap) {
    S.playing = true;
    var i = 0;
    (function next() {
      if (i >= ops.length) { S.playing = false; if (done) done(); return; }
      var op = ops[i++];
      markSolverMove(i - 1);
      applyMove(op, next);
    })();
  }

  /* ---------- scramble ---------- */
  function makeScramble(n) {
    var faces = ['U', 'R', 'F', 'D', 'L', 'B'], mods = ['', '2', "'"];
    var len = n === 2 ? 12 : n === 3 ? 22 : n === 4 ? 32 : 42;
    var out = [], last = '';
    while (out.length < len) {
      var f = faces[Math.floor(Math.random() * 6)];
      if (f === last) continue;
      last = f;
      var mv = f + mods[Math.floor(Math.random() * 3)];
      if (n >= 4) {
        var roll = Math.random();
        if (roll < 0.32) mv = f + 'w' + mods[Math.floor(Math.random() * 3)];
        else if (roll < 0.55) mv = (n === 5 && Math.random() < 0.4 ? '3' : '2') + f + mods[Math.floor(Math.random() * 3)];
      }
      out.push(mv);
    }
    return out;
  }

  function scramble() {
    if (S.playing) return;
    hideSolverBar();
    var list = makeScramble(model.n);
    var ops = list.map(function (m) { return model.parse(m); }).filter(Boolean);
    S.moves = 0; S.elapsed = 0; $('stat-moves').textContent = '0'; $('stat-time').textContent = '0.00';
    model.history = []; S.history = []; renderHistory();
    setBadge('خلط…', 'warn');
    var old = S.speed; R.setSnap(90);
    runSequence(ops, function () {
      R.setSnap(S.speed);
      S.armed = true; S.moves = 0; $('stat-moves').textContent = '0';
      resetTimer(); S.armed = true;
      setBadge('يلا بينا', 'live');
      meme(pick(MEMES.scramble));
    });
  }

  /* ---------- solve ---------- */
  function showSolverBar(moves) {
    $('solverbar').classList.remove('hidden');
    $('solve-len').textContent = moves.length;
    var box = $('solve-moves'); box.innerHTML = '';
    moves.forEach(function (m) {
      var d = document.createElement('div'); d.className = 'mv'; d.textContent = m; box.appendChild(d);
    });
  }
  function markSolverMove(i) {
    var kids = $('solve-moves').children;
    for (var k = 0; k < kids.length; k++) kids[k].className = 'mv' + (k < i ? ' done' : k === i ? ' now' : '');
  }
  function hideSolverBar() { $('solvebar'); $('solverbar').classList.add('hidden'); }

  function solve() {
    if (S.playing) return;
    if (model.isSolved()) { meme(pick(MEMES.already)); toast('المكعب محلول بالفعل'); return; }
    if (model.n !== 2 && model.n !== 3) {
      meme(pick(MEMES.big));
      toast('الحل التلقائي متاح على 2×2 و3×3. المقاسات الكبيرة للعب والخلط.');
      return;
    }
    meme(pick(MEMES.solveStart));
    setBadge('بحسب…', 'warn');
    Solver.init(function (err) {
      if (err) { toast('مشكلة في تحميل جداول الحل'); setBadge('خطأ'); return; }
      var moves;
      try { moves = Solver.solve(model.toFacelets3()); }
      catch (e) { console.error(e); toast('وضع المكعب غير صالح للحل'); setBadge('خطأ'); return; }
      showSolverBar(moves);
      var ops = moves.map(function (m) { return model.parse(m); }).filter(Boolean);
      setBadge('بحل…', 'live');
      S.playing = true;
      var i = 0;
      (function step() {
        if (i >= ops.length) {
          S.playing = false;
          if (!model.isSolved()) { toast('الحل ما رجعش المكعب محلول — بلّغني'); console.error('solution failed'); }
          return;
        }
        markSolverMove(i);
        applyMove(ops[i++], step);
      })();
    });
  }

  /* ---------- hint ---------- */
  function hint() {
    if (S.playing) return;
    if (model.isSolved()) { meme(pick(MEMES.already)); return; }
    if (model.n !== 2 && model.n !== 3) { meme(pick(MEMES.big)); return; }
    Solver.init(function (err) {
      if (err) { toast('مشكلة في تحميل جداول الحل'); return; }
      var moves;
      try { moves = Solver.solve(model.toFacelets3()); }
      catch (e) { toast('وضع المكعب غير صالح للحل'); return; }
      showSolverBar(moves);
      markSolverMove(0);
      meme(pick(MEMES.hint));
      toast('الحركة الجاية: ' + moves[0] + ' — الحل كله ' + moves.length + ' حركة');
    });
  }

  /* ---------- share ---------- */
  function share() {
    var n = model.n, t = S.elapsed ? fmt(S.elapsed) : '—';
    var txt = 'حليت مكعب ' + n + '×' + n + ' في ' + t + ' بـ' + S.moves + ' حركة 🔥\n' +
      'https://hotaru-0.github.io/rubik-cube/';
    if (navigator.share) {
      navigator.share({ title: 'مكعب الألوان', text: txt, url: 'https://hotaru-0.github.io/rubik-cube/' })
        .then(function () { meme(pick(MEMES.share)); })
        .catch(function () { copyShare(txt); });
    } else copyShare(txt);
  }
  function copyShare(txt) {
    var done = function () { meme(pick(MEMES.share)); toast('النتيجة اتنسخت، ابعتها لأصحابك'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback);
    else fallback();
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta);
      ta.select(); try { document.execCommand('copy'); done(); } catch (e) { toast(txt); }
      document.body.removeChild(ta);
    }
  }

  /* ---------- undo / reset ---------- */
  function undo() {
    if (S.playing || !model.history.length) { toast('مفيش حركات تتراجع'); return; }
    var op = model.history.pop();
    var inv = { axis: op.axis, layers: op.layers, turns: op.turns, dir: -op.dir };
    S.moves = Math.max(0, S.moves - 1);
    $('stat-moves').textContent = S.moves;
    R.quickTurn(inv.axis, inv.layers, inv.dir, inv.turns, function () { click(0.7); R.build(model, S.skin); });
    model.apply(inv, false);
    meme(pick(MEMES.undo));
    setBadge(S.armed ? 'يلا بينا' : 'جاهز', S.armed ? 'live' : '');
  }

  function reset() {
    if (S.playing) return;
    model.reset();
    R.build(model, S.skin);
    S.moves = 0; $('stat-moves').textContent = '0';
    S.history = []; renderHistory();
    resetTimer(); setBadge('جاهز');
    hideSolverBar();
    toast('رجعنا لمكعب محلول');
  }

  /* ---------- patterns (real cube states) ---------- */
  var PATTERNS = {
    checker: ['R2', 'L2', 'U2', 'D2', 'F2', 'B2'],
    cubeincube: ["F", "L", "F", "U'", "R", "U", "F2", "L2", "U'", "L'", "B", "D'", "B'", "L2", "U"],
    stripes: ["F", "U", "F", "R", "L2", "B", "D'", "R", "D2", "L", "D'", "B", "R2", "L", "F", "U", "F"],
    snake: ["L", "U", "B'", "U'", "R", "L'", "B", "R'", "F", "B'", "D", "R", "D'", "F'"],
    dots: ["U", "D'", "R", "L'", "F", "B'", "U", "D'"],
    superflip: ["U", "R2", "F", "B", "R", "B2", "R", "U2", "L", "B2", "R", "U'", "D'", "R2", "F", "R'", "L", "B2", "U2", "F2"]
  };
  function applyPattern(name) {
    if (S.playing) return;
    if (model.n !== 3) { toast('الأشكال دي معمولة لـ3×3'); return; }
    var list = PATTERNS[name]; if (!list) return;
    var ops = list.map(function (m) { return model.parse(m); }).filter(Boolean);
    model.reset(); R.build(model, S.skin);
    S.moves = 0; $('stat-moves').textContent = '0'; resetTimer();
    runSequence(ops, function () { meme(pick(MEMES.pattern)); setBadge('شكل جاهز'); });
  }

  /* ---------- UI ---------- */
  function setSize(n) {
    S.n = n;
    model = new CubeModel(n);
    R.build(model, S.skin);
    S.moves = 0; $('stat-moves').textContent = '0';
    resetTimer(); setBadge('جاهز'); hideSolverBar();
    var note = $('size-note');
    note.textContent = (n === 2 || n === 3)
      ? n + '×' + n + ' فيه حل تلقائي حقيقي.'
      : n + '×' + n + ' للعب والخلط (الحل التلقائي متاح على 2×2 و3×3).';
    Array.prototype.forEach.call(document.querySelectorAll('#grp-size .chip'), function (c) {
      c.classList.toggle('on', +c.dataset.size === n);
    });
    $('btn-solve').disabled = !(n === 2 || n === 3);
    var bk = S.best['cube_best_' + n];
    $('stat-best').textContent = bk ? fmt(bk) : '—';
    S.history = []; renderHistory();
    Array.prototype.forEach.call(document.querySelectorAll('#grp-skin .chip'), function (c) {
      c.classList.toggle('on', c.dataset.skin === S.skin);
    });
  }

  function bindUI() {
    $('btn-scramble').onclick = scramble;
    $('btn-solve').onclick = solve;
    $('btn-undo').onclick = undo;
    $('btn-reset').onclick = reset;
    $('btn-panel').onclick = function () { $('sheet').classList.add('open'); };
    if ($('btn-hint')) $('btn-hint').onclick = hint;
    if ($('btn-share')) $('btn-share').onclick = share;
    $('sheet-close').onclick = function () { $('sheet').classList.remove('open'); };

    $('grp-size').onclick = function (e) {
      var b = e.target.closest('.chip'); if (b) setSize(+b.dataset.size);
    };
    $('grp-skin').onclick = function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      S.skin = b.dataset.skin;
      R.build(model, S.skin);
      Array.prototype.forEach.call(document.querySelectorAll('#grp-skin .chip'), function (c) {
        c.classList.toggle('on', c.dataset.skin === S.skin);
      });
    };
    $('grp-pattern').onclick = function (e) {
      var b = e.target.closest('.chip'); if (b) applyPattern(b.dataset.pat);
    };
    $('opt-sound').onchange = function (e) { S.sound = e.target.checked; };
    $('opt-inertia').onchange = function (e) { S.inertia = e.target.checked; R.draggingView = false; };
    $('opt-memes').onchange = function (e) { S.memes = e.target.checked; };
    $('opt-speed').oninput = function (e) { S.speed = 320 - +e.target.value; R.setSnap(S.speed); };

    document.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var k = e.key.toUpperCase();
      if ('URFDLB'.indexOf(k) >= 0) {
        var mv = k + (e.shiftKey ? "'" : '');
        var op = model.parse(mv); if (op) applyMove(op);
        e.preventDefault();
      } else if (e.key === 'z' || e.key === 'Z') { undo(); }
      else if (e.key === 'Enter') { solve(); }
      else if (e.key === ' ') { scramble(); e.preventDefault(); }
    });

    setInterval(function () {
      if (Date.now() - lastAction > 65000 && !S.playing) {
        lastAction = Date.now();
        if (!model.isSolved()) meme(pick(MEMES.idle));
      }
    }, 5000);
  }

  function init() {
    model = new CubeModel(3);
    R = new Renderer($('scene'));
    R.setSnap(S.speed);
    R.build(model, S.skin);
    input = new Input(R, {
      locked: function () { return S.playing; },
      onTurn: function (axis, idx, dir, turns) {
        var op = { axis: axis, layers: [idx], turns: turns, dir: dir };
        model.apply(op);
        pushHistory(notation(op));
        S.moves++; $('stat-moves').textContent = S.moves;
        if (S.armed && !S.running) startTimer();
        lastAction = Date.now();
        click(1); buzz(8);
        R.build(model, S.skin);
        if (S.armed) setBadge('يلا بينا', 'live');
        afterMove();
      }
    });
    bindUI();
    ['cube_best_2', 'cube_best_3', 'cube_best_4', 'cube_best_5'].forEach(function (k) {
      var v = localStorage.getItem(k); if (v) S.best[k] = +v;
    });
    $('stat-best').textContent = S.best['cube_best_3'] ? fmt(S.best['cube_best_3']) : '—';
    Solver.init(function (err) {
      $('boot').classList.add('gone');
      setBadge(err ? 'خطأ' : 'جاهز');
      if (err) toast('جداول الحل ما اتحملتش');
    });
    // tiny dev hooks: #scramble / #solve drive the real UI for automated checks
    var h = (location.hash || '').replace('#', '');
    if (h === 'scramble') setTimeout(scramble, 500);
    if (h === 'solve') setTimeout(function () {
      scramble();
      var wait = setInterval(function () {
        if (!S.playing) { clearInterval(wait); solve(); }
      }, 200);
    }, 500);
    window.CUBE_APP = { S: S, get model() { return model; }, renderer: R, solve: solve, scramble: scramble, applyMove: applyMove, setSize: setSize };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

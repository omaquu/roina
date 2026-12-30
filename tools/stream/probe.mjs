// Playwright init script. Never imported by the game. Install before the first
// animation frame, after CoreEngine.switch has initialized the production game.
export function installReplay(spawnKeys) {
  const query = new URLSearchParams(location.search);
  if (!query.has("qa") || query.get("game") !== "block") return;
  Object.defineProperty(window, "roina", {
    configurable: true,
    set(engine) {
      Object.defineProperty(window, "roina", {
        configurable: true,
        writable: true,
        value: engine,
      });
      observe(engine);
    },
  });
  function observe(engine) {
    const game = engine.game;
    const initial = structuredClone(game.s);
    const originalFrame = engine.frame.bind(engine);
    const originalStep = game.fixedUpdate.bind(game);
    let lastSubmission = engine.renderer.info.render.frame;
    const clock = engine.clock;
    const cold = { frames: 0, firstDrawMs: null, completeMs: null };
    const gl = engine.renderer.getContext();
    const probe = (window.__roinaStream = { cold, prepare, run, error: null });
    let runState,
      finish,
      fail,
      inputs,
      crossing,
      waiting,
      lastDraw,
      started,
      tick;
    function full(keys) {
      return (
        !game.pool.pending.size &&
        game.tiles.size === keys.length &&
        keys.every((k) => game.tiles.has(k))
      );
    }
    function start() {
      // Do not charge worker initialization, mesh verification or host round trips to the route.
      clock.reset();
      engine.timer.reset();
      tick = 0;
      crossing = null;
      runState.before = game.jobStats;
      runState.workersBefore = window.__streamWorkers?.();
      started = lastDraw = performance.now();
    }
    function prepare() {
      if (
        probe.error ||
        !cold.completeMs ||
        runState ||
        game.pool.pending.size ||
        engine.game !== game
      )
        throw Error(probe.error || "Stream probe not ready");
      // Re-arm the same warmed pool, WASM instances and renderer. Clear the
      // previous route's terrain including its edit. This is outside the clock.
      for (const { obj } of game.tiles.values()) {
        obj.removeFromParent();
        obj.geometry.dispose();
      }
      game.tiles.clear();
      game.s = structuredClone(initial);
      game.rev = 0;
      game.stepColor = -1;
      game.t = 0;
      engine.input.reset();
      probe.ready = false;
    }
    function run({ tape, centers }) {
      if (probe.error || !probe.ready || !full(spawnKeys) || runState)
        throw Error(probe.error || "Unverified spawn");
      inputs = tape.map(({ down, tap, dx, dy }) => ({
        locked: true,
        wheel: 0,
        dx,
        dy,
        down: (k) => down.includes(k),
        tap: (k) => tap.includes(k),
      }));
      started = null;
      waiting = 0;
      runState = {
        intervals: [],
        crossings: [],
        edit: null,
        centerX: 0,
        centerZ: 0,
        evicted: false,
        reloaded: false,
        centers,
        peakMissing: 0,
        incompleteFrames: 0,
      };
      return new Promise((resolve, reject) => {
        finish = resolve;
        fail = reject;
      });
    }
    game.fixedUpdate = function (dt) {
      // Keep post-route hashes stable even if the actor ended mid-jump.
      if (!runState) return cold.completeMs ? undefined : originalStep(dt);
      if (started === null || tick === inputs.length) return;
      game.step(dt, inputs[tick++]);
      const s = game.s,
        cx = Math.floor(s.x / 12),
        cz = Math.floor(s.z / 12);
      if (cx !== runState.centerX || cz !== runState.centerZ) {
        if (crossing) crossing.superseded = true;
        runState.centerX = cx;
        runState.centerZ = cz;
        crossing = {
          cx,
          cz,
          tick,
          frame: runState.intervals.length,
          enteredMs: performance.now() - started,
        };
        runState.crossings.push(crossing);
      }
      if (s.revision && !runState.edit)
        runState.edit = { tick, frame: runState.intervals.length };
    };
    function afterFrame(now) {
      const stats = engine.renderer.info.render;
      if (
        document.hidden ||
        engine.paused ||
        engine.free ||
        game.s.result ||
        game.pool.failed ||
        stats.frame - lastSubmission !== 2 ||
        engine.renderer.getRenderTarget() !== null ||
        stats.calls < 2 ||
        stats.triangles < 10
      )
        throw Error("Run interrupted, worker fallback or empty render");
      lastSubmission = stats.frame;
      if (!cold.completeMs) {
        cold.frames++;
        cold.firstDrawMs ??= now;
        if (full(spawnKeys)) {
          cold.completeMs = now;
          cold.jobs = game.jobStats;
          cold.workers = window.__streamWorkers?.();
        }
        return;
      }
      if (!runState) {
        if (probe.ready === false && full(spawnKeys)) probe.ready = true;
        return;
      }
      const r = runState;
      if (started === null) {
        if (full(spawnKeys) && ++waiting === 12) start();
        return;
      }
      r.intervals.push(now - lastDraw);
      lastDraw = now;
      if (game.tiles.size < 61) {
        r.incompleteFrames++;
        r.peakMissing = Math.max(r.peakMissing, 61 - game.tiles.size);
      }
      if (crossing && full(r.centers[`${crossing.cx},${crossing.cz}`])) {
        crossing.settleMs = now - started - crossing.enteredMs;
        crossing.doneFrame = r.intervals.length - 1;
        if (r.edit && !game.tiles.has("0,0")) r.evicted = true;
        if (r.evicted && game.tiles.has("0,0")) r.reloaded = true;
        crossing = null;
      }
      if (tick !== inputs.length || crossing || !full(spawnKeys)) return;
      const { x, y, z, t } = game.s;
      delete r.centers;
      runState = null;
      inputs = null;
      finish({
        ...r,
        totalMs: now - started,
        ticks: tick,
        finish: { x, y, z },
        simSeconds: t,
        after: game.jobStats,
        workersAfter: window.__streamWorkers?.(),
        draw: {
          calls: stats.calls,
          triangles: stats.triangles,
          width: gl.drawingBufferWidth,
          height: gl.drawingBufferHeight,
        },
        glError: gl.getError(),
        lost: gl.isContextLost(),
      });
    }
    engine.frame = function () {
      if (engine.game !== game || probe.error) return originalFrame();
      try {
        originalFrame();
        afterFrame(performance.now());
      } catch (error) {
        probe.error = error.message;
        fail?.(error);
        throw error;
      }
    };
  }
}

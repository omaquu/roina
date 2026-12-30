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
    // Sky, grass, props and the full-screen quad can draw even when every
    // terrain mesh is hidden. Count only real, nonempty terrain submissions.
    const renderer = engine.renderer;
    const renderBuffer = renderer.renderBufferDirect;
    let terrainDraws = 0;
    renderer.renderBufferDirect = function (
      camera,
      scene,
      geometry,
      material,
      object,
      group,
    ) {
      const tracked =
        scene === game.scene && material === game.mat && camera === game.camera;
      const stats = this.info.render;
      const before = stats.triangles;
      const result = renderBuffer.call(
        this,
        camera,
        scene,
        geometry,
        material,
        object,
        group,
      );
      if (tracked && stats.triangles > before) terrainDraws++;
      return result;
    };
    game.cleanup(() => {
      renderer.renderBufferDirect = renderBuffer;
    });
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
    // Measure only waits where *no* lane has a job, a crossing remains
    // incomplete and the previous reply handler has actually returned.
    // Also count real successful sends inside a reply, independently of
    // the scheduler's own ledger. These hooks never run in a shipped game.
    let handling = false,
      emptySince = null,
      initialCredits;
    const pool = game.pool,
      submit = pool.submit;
    for (const { worker } of pool.lanes) {
      const receive = worker.onmessage;
      worker.onmessage = function (event) {
        handling = true;
        try {
          receive.call(this, event);
        } finally {
          handling = false;
        }
        if (crossing && !pool.pending.size && game.tiles.size < 61)
          emptySince = performance.now();
      };
    }
    pool.submit = function (key, payload) {
      const start = emptySince === null ? null : performance.now();
      const sent = submit.call(this, key, payload);
      if (sent && crossing) {
        if (handling) runState.schedule.fromReply++;
        if (emptySince !== null) {
          crossing.emptyMs += start - emptySince;
          emptySince = null;
        }
      }
      return sent;
    };
    function full(keys) {
      return (
        game.s.revision === game.rev &&
        !game.pool.pending.size &&
        game.pool.lanes.every((lane) => !lane.job) &&
        game.tiles.size === keys.length &&
        keys.every((k) => {
          const obj = game.tiles.get(k)?.obj;
          return (
            obj?.visible &&
            obj.parent === game.scene &&
            obj.material === game.mat &&
            obj.layers.test(game.camera.layers)
          );
        })
      );
    }
    function start() {
      // Do not charge worker initialization, mesh verification or host round trips to the route.
      clock.reset();
      engine.timer.reset();
      tick = 0;
      crossing = null;
      emptySince = null;
      initialCredits = { ...game.jobs.refill?.stats };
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
        missingTileFrames: 0,
        minTerrainDraws: Infinity,
        schedule: { issued: 0, refilled: 0, fromReply: 0, highWater: 0 },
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
          emptyMs: 0,
        };
        runState.crossings.push(crossing);
      }
      if (s.revision && !runState.edit)
        runState.edit = { tick, frame: runState.intervals.length };
    };
    function afterFrame(now) {
      const stats = engine.renderer.info.render;
      if (terrainDraws === 0) throw Error("No terrain draw submitted");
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
      r.minTerrainDraws = Math.min(r.minTerrainDraws, terrainDraws);
      if (game.tiles.size < 61) {
        r.incompleteFrames++;
        r.missingTileFrames += 61 - game.tiles.size;
        r.peakMissing = Math.max(r.peakMissing, 61 - game.tiles.size);
      }
      if (crossing && full(r.centers[`${crossing.cx},${crossing.cz}`])) {
        if (emptySince !== null)
          throw Error("Missing dispatch after an empty pool");
        crossing.settleMs = now - started - crossing.enteredMs;
        crossing.doneFrame = r.intervals.length - 1;
        if (r.edit && !game.tiles.has("0,0")) r.evicted = true;
        if (r.evicted && game.tiles.has("0,0")) r.reloaded = true;
        crossing = null;
      }
      if (tick !== inputs.length || crossing || !full(spawnKeys)) return;
      const { x, y, z, t } = game.s;
      if (game.jobs.refill) {
        const stats = game.jobs.refill.stats;
        r.schedule.issued = stats.issued - initialCredits.issued;
        r.schedule.refilled = stats.refilled - initialCredits.refilled;
        r.schedule.highWater = stats.highWater;
      }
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
        terrainDraws = 0;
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

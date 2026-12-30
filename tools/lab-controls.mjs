// Real browser interaction, separate from the uninstrumented full-suite export.
import assert from "node:assert/strict";
import { trials } from "../src/lab/specs.js";

export async function testControls(open, download, smoke) {
  const p = await open("?qa", 800, 520);
  const click = (selector) => p.click(selector);
  const wait = (selector) => p.waitForSelector(selector);
  const read = (id) => p.textContent("#" + id);
  const pass = () => wait('#bench[data-state="passed"]');
  const go = async (id) => {
    await click("#library");
    await click(`#tiles [data-game="${id}"]`);
    await wait("#bench:visible");
  };
  const exit = async () => {
    await click("#homeBtn");
    await wait("#home:visible");
  };
  const results = async () => {
    await click("#results");
    const r = await download(p);
    await click("#closeScores");
    return r;
  };
  const initial = await p.evaluate(() => document.documentElement.lang);
  assert.equal(initial, "fi");
  for (const lang of ["fi", "en"]) {
    assert.ok((await read("genre")).includes(trials.dune.feature[lang]));
    assert.equal(await read("how"), trials.dune.how[lang]);
    await click("#library");
    const features = await p
      .locator("#tiles [data-game]")
      .evaluateAll((nodes) =>
        nodes.map((n) => [
          n.dataset.game,
          n.querySelector("small")?.textContent,
        ]),
      );
    assert.equal(features.length, 20);
    for (const [id, feature] of features)
      assert.equal(feature, trials[id].feature[lang]);
    await click("#close");
    await click("#language");
  }
  await click("#play");
  await p.waitForFunction(() => window.roina?.lab.trial?.ticks >= 12);
  assert.equal(await p.getAttribute("#bench", "data-state"), "waiting");
  assert.equal(await read("trialFeature"), trials.dune.feature.fi);
  assert.equal(await read("trialHow"), trials.dune.how.fi);
  await p.keyboard.down("w");
  try {
    await p.locator("#trialValue").filter({ hasText: "SHIFT" }).waitFor();
    await p.keyboard.down("Shift");
    await pass();
  } finally {
    await p.keyboard.up("Shift");
    await p.keyboard.up("w");
  }
  assert.ok(
    await p.evaluate(
      () =>
        roina.game.s.z > 70 &&
        roina.game.s.vy === 0 &&
        roina.lab.trial.progress === 1,
    ),
  );
  await click("#pause");
  await wait("#menu[open]");
  assert.ok((await read("pausedTrial")).includes(trials.dune.feature.fi));
  await click("#retry");
  await wait('#bench[data-state="waiting"]');
  for (const compact of [false, true, false]) {
    if (
      (await p.evaluate(() =>
        document.body.classList.contains("compactLab"),
      )) !== compact
    )
      await p.keyboard.press("F2");
    const rect = await p.locator("#screen").boundingBox();
    assert.equal(rect.y === 46, compact);
    assert.ok(rect.height === 520 - rect.y);
    await p.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
    const aligned = await p.evaluate(() => {
      const e = roina,
        r = e.canvas.getBoundingClientRect();
      return (
        Math.abs(e.input.x) < 0.01 &&
        Math.abs(e.input.y) < 0.01 &&
        Math.abs(e.game.camera.aspect - r.width / r.height) < 0.00001
      );
    });
    assert.ok(aligned, "Viewport and pointer must agree after folding");
  }
  await exit();
  const manual = await results();
  assert.equal(manual.passed, 1);
  assert.equal(manual.status, "manual");
  assert.equal(manual.rows[0].example, false);
  assert.equal(manual.rows[0].pacing.backend, "Blood");
  const { sand } = manual.rows[0];
  assert.equal(sand.backend, "Blood");
  assert.ok(
    sand.footfalls >= 12 &&
      sand.retainedMM >= 10 &&
      sand.rimMM > 0 &&
      sand.releasedFlowL > 0 &&
      sand.downhillL > 0,
  );
  assert.equal(sand.balance, 0);
  assert.equal(sand.bloodSteps, sand.steps);
  const { slide } = sand;
  assert.ok(sand.bloodStamps >= sand.marks && sand.marks > sand.footfalls);
  assert.ok(
    slide.drop >= 16 &&
      slide.distance >= 70 &&
      slide.gain > 3 &&
      slide.rutMM >= 5 &&
      slide.carved >= 120,
  );
  assert.equal(slide.backend, "Blood");
  assert.equal(slide.bloodSteps, slide.solverSteps);
  assert.equal(
    manual.rows[0].value,
    `${sand.retainedMM} mm · ${Math.floor(slide.distance)} m · ${Math.round(slide.peak * 3.6)} km/h`,
  );
  await click("#tune");
  assert.equal(await p.locator("#workers option").count(), 10);
  await p.selectOption("#kernelChoice", "js");
  await p.check("#refill");
  await p.selectOption("#workers", "0");
  assert.equal(await p.isChecked("#refill"), false);
  assert.ok(await p.isDisabled("#refill"));
  await click("#applySettings");
  assert.equal(await p.evaluate(() => location.search), "?qa");
  assert.equal(await p.evaluate(() => roina.options.get("kernel")), "js");
  await click("#tune");
  await click("#defaults");
  await p.keyboard.press("Escape");
  await wait("#home:visible");
  assert.equal(await p.evaluate(() => roina.options.get("kernel")), "js");
  if (smoke) {
    console.log(
      "Lab smoke OK: FI/EN, 20 cards, Blood bootprints and downhill carve, restart, viewport, download, session settings",
    );
    return { manual };
  }
  await go("block");
  await p.waitForFunction(() => roina.game.tiles.size === 61);
  assert.equal(await p.evaluate(() => roina.game.jobStats.kernel), "JS sync");
  assert.equal(p.workers().length, 0);
  await exit();
  await go("iron");
  await p.keyboard.press("F8");
  await pass();
  assert.equal(await p.evaluate(() => roina.game.sight.backend), "JS");
  await exit();
  const mixed = await results();
  assert.equal(mixed.passed, 2);
  assert.equal(mixed.rows[0].pacing.backend, "Blood");
  assert.equal(mixed.rows[1].pacing.backend, "JS");
  assert.equal(mixed.rows[1].sight.bloodSteps, 0);
  await click("#tune");
  await click("#defaults");
  await p.uncheck("#profile");
  await click("#applySettings");
  await go("skybound");
  await click("#rerun");
  await pass();
  await exit();
  const unmetered = (await results()).rows.find((r) => r.id === "skybound");
  assert.equal(unmetered.pacing, null);
  assert.equal(unmetered.options.profile, false);
  await click("#tune");
  await click("#defaults");
  await click("#applySettings");
  await click("#runAll");
  await wait('#bench[data-state="running"]');
  await click("#homeBtn");
  await wait("#scoreboard[open]");
  assert.ok(await p.isDisabled("#exportResults"));
  assert.equal(await p.locator("#scoreList button").count(), 0);
  assert.equal(await p.evaluate(() => roina.lab.log.status), "stopped");
  await click("#again");
  await pass();
  await p.keyboard.press("p");
  await wait("#menu[open]");
  await click("#retry");
  assert.ok(
    await p.evaluate(
      () =>
        roina.lab.suite &&
        roina.lab.log.size === 0 &&
        roina.lab.log.next === "dune",
    ),
  );
  await p.keyboard.press("Tab");
  assert.ok(
    await p.evaluate(() => roina.lab.suite),
    "Focus navigation must not cancel a test",
  );
  await p.focus("#screen");
  await p.keyboard.press("a");
  await wait('#bench[data-state="cancelled"]');
  assert.ok(
    await p.evaluate(
      () =>
        !roina.lab.suite &&
        roina.lab.log.size === 0 &&
        roina.game.input === roina.input,
    ),
  );
  await exit();
  assert.equal(await p.evaluate(() => roina.lab.log.status), "stopped");
  const blocked = await open("?qa&game=iron&demo=1&lang=en", 930, 630, true);
  await blocked.waitForSelector('#bench[data-state="passed"]');
  await blocked.click("#homeBtn");
  await blocked.click("#results");
  const fallback = await download(blocked);
  assert.equal(fallback.rows[0].pacing.backend, "JS fallback");
  assert.equal(fallback.rows[0].sight.backend, "JS fallback");
  assert.equal(fallback.rows[0].sight.bloodSteps, 0);
  const legacy = await open("?qa&game=dune&lab=0", 1280, 720);
  assert.equal(await legacy.evaluate(() => !!roina.lab), false);
  assert.ok(await legacy.isHidden("#bench"));
  assert.equal((await legacy.locator("#screen").boundingBox()).height, 720);
  assert.deepEqual(
    await legacy.evaluate(() => [
      roina.renderer.getContext().getError(),
      !!document.pointerLockElement,
      lostContext,
    ]),
    [0, false, false],
  );
  console.log(
    "Controls OK: manual play, JS, sync, retry, no meter, stopped tours, intervention, WASM blocked, legacy",
  );
  return { manual, mixed, unmetered, fallback };
}

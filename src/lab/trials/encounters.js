import { power, clearPath } from "../../games/crypt/sim.js";

const innerRange = (d) => d > 2.8 && d < 5.35;
const outerRange = (d) => d > 5.35 && d < 7.4;

export const encounters = {
  temple: {
    feature: { fi: "Kiipeily ja paluupiste", en: "Climb and checkpoint" },
    how: {
      fi: "Liiku WASD:llä. Sytytä molemmat tulet (E). Kiipeä reunalle (välilyönti).",
      en: "Move with WASD. Light both braziers (E). Climb the gold ledge (Space).",
    },
    proves: {
      fi: "Kun molemmat tulet palavat, voit kiivetä reunalle. Siitä tulee uusi paluupiste.",
      en: "Both flames unlock the climb. Reaching the upper ledge sets a new checkpoint there.",
    },
    metric: { fi: "Tulet · nousu", en: "Flames · rise" },
    demo: [
      { ticks: 70, keys: ["ShiftLeft", "KeyW", "KeyA"] },
      { ticks: 12, keys: ["KeyE"] },
      { ticks: 66, keys: ["ShiftLeft", "KeyD"] },
      { ticks: 55, keys: ["ShiftLeft", "KeyD", "KeyW"] },
      { ticks: 12, keys: ["KeyE"] },
      { ticks: 43, keys: ["ShiftLeft", "KeyW"] },
      { ticks: 4, keys: ["Space"] },
      { ticks: 50 },
    ],
    track(initial) {
      let checkpoint = initial.checkpoint.z;
      let base = null;
      return (s) => {
        const lit = s.torches.filter((a) => a.lit).length;
        if (s.climb && lit === 2) base = s.climb.y;
        const rise = base === null ? 0 : s.y - base;
        const passed =
          !s.climb &&
          lit === 2 &&
          rise > 0 &&
          s.checkpoint.z > checkpoint &&
          s.checkpoint.z === s.z;
        checkpoint = s.checkpoint.z;
        if (!s.climb) base = null;
        return {
          value: `${lit} / 2 · ${rise.toFixed(2)} m`,
          progress: passed ? 1 : (lit + (s.climb?.t ?? 0)) / 3,
          passed,
        };
      };
    },
  },
  crown: {
    feature: { fi: "Väistö ja kestävyys", en: "Roll and stamina" },
    how: {
      fi: "Väistä vasemmalle (A + välilyönti). Odota, että vihreä palkki täyttyy.",
      en: "Roll left (A + Space). Wait for the green bar to fill up again.",
    },
    proves: {
      fi: "Suoja loppuu ennen kuperkeikan päättymistä. Väistö vie 24 kestävyyspistettä, jotka palautuvat tauon jälkeen.",
      en: "Protection ends before the roll does. The roll costs 24 stamina, which returns after a short delay.",
    },
    metric: { fi: "Suoja · kestävyys", en: "Protection · stamina" },
    demo: [
      { ticks: 36 },
      { ticks: 5, keys: ["KeyA", "Space"] },
      { ticks: 100 },
    ],
    track(initial) {
      let stamina = initial.st,
        rolling = initial.roll > 0;
      let low = null,
        exposed = false;
      return (s) => {
        // The game can regenerate a fraction of a point before charging the roll.
        if (
          !rolling &&
          s.roll > 0 &&
          s.inv > 0 &&
          Math.ceil(stamina - s.st) === 24
        ) {
          low = s.st;
          exposed = false;
        }
        rolling = s.roll > 0;
        if (rolling && s.inv <= 0) exposed = true;
        // Resting at the fire and respawning both zero the timers and refill instantly.
        if (s.action || (s.inv === 0 && s.delay === 0)) low = null;
        const recovering =
          low !== null && exposed && !rolling && s.delay <= 0 && s.st > stamina;
        stamina = s.st;
        return {
          value: `${Math.max(0, s.inv).toFixed(2)} s · ${Math.floor(s.st)} / ${s.maxSt}`,
          progress:
            low === null
              ? 0
              : !exposed
                ? 0.25
                : 0.5 + (0.5 * (s.st - low)) / (s.maxSt - low),
          passed: recovering && s.st === s.maxSt,
        };
      };
    },
  },
  crypt: {
    feature: { fi: "Alueloitsujen kantama", en: "Area spell reach" },
    how: {
      fi: "Pidä W 1,5 s ja pysähdy. Kun mittari näyttää [X], paina X ja sitten Q.",
      en: "Hold W for 1.5 s. Stop. When the meter shows [X], press X, then Q.",
    },
    proves: {
      fi: "Frost osuu yli 5,35 m päähän ja hidastaa. Sunburst osuu vain lähelle.",
      en: "Frost hits and slows a foe beyond 5.35 m. Sunburst hits only closer foes.",
    },
    metric: { fi: "Osumamatkat: X → Q", en: "Hit distances: X → Q" },
    demo: [
      { ticks: 30 },
      { ticks: 90, keys: ["KeyW"] },
      { ticks: 80 },
      { ticks: 4, keys: ["KeyX"] },
      { ticks: 56 },
      { ticks: 4, keys: ["KeyQ"] },
      { ticks: 50 },
    ],
    track(initial) {
      let focus = initial.focus,
        ice = initial.cd.w,
        sun = initial.cd.q,
        kills = initial.kills;
      let near,
        far,
        frozen = false,
        hit = false;
      return (s) => {
        // Spell hits precede enemy motion. Compare the previous tick's targets
        // from a stationary caster, outside the 2.8 m automatic attack range.
        const distance = (a) => Math.hypot(a.x - s.h.x, a.z - s.h.z);
        if (!hit && near && far) {
          const inner = s.foes.find((a) => a.id === near.id);
          const outer = s.foes.find((a) => a.id === far.id);
          const still = !s.h.moving && outer?.slow > 0;
          if (frozen) {
            const spared = still && outer.hp === far.hp;
            const damaged = inner ? inner.hp < near.hp : s.kills > kills;
            hit = spared && damaged && s.focus < focus && s.cd.q > sun;
            frozen = spared && inner?.slow > 0;
          } else if (
            still &&
            s.focus < focus &&
            s.cd.w > ice &&
            s.cd.q <= sun &&
            outer.hp < far.hp &&
            inner?.slow > 0 &&
            inner.hp < near.hp
          ) {
            frozen = true;
            far.hp = outer.hp;
            near.hp = inner.hp;
          }
          // Crowd separation can push even frozen foes. Keep the original X
          // distance but remeasure the pair before each possible Q cast.
          if (frozen && !hit) {
            near.d = distance(inner);
            frozen = innerRange(near.d) && outerRange(distance(outer));
          }
        }
        if (!hit && !frozen) {
          near = far = null;
          if (!s.h.moving && !s.cd.w && s.focus >= 60) {
            const frostDamage = power(s) * 1.63;
            for (const a of s.foes) {
              const d = distance(a);
              if (d >= 7.4 || a.hp <= frostDamage || !clearPath(s, s.h, a))
                continue;
              if (innerRange(d) && (!near || d > near.d))
                near = { id: a.id, hp: a.hp, d };
              if (outerRange(d) && (!far || d > far.d))
                far = { id: a.id, hp: a.hp, d };
            }
          }
        }
        focus = s.focus;
        ice = s.cd.w;
        sun = s.cd.q;
        kills = s.kills;
        return {
          value:
            hit || frozen
              ? `${far.d.toFixed(2)} m → ${hit ? near.d.toFixed(2) + " m" : "[Q]"}`
              : near && far
                ? "[X]"
                : "—",
          progress: hit ? 0.75 : frozen ? 0.5 : 0,
          // Let the player see the last cast expand after combat is verified.
          passed: hit && !s.fx.some((a) => a.r === 5.35),
        };
      };
    },
  },
};

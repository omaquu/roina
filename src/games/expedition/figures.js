import { group } from "./view.js";
// Local forward is -Z. Legs pivot at the pelvis and arms pivot at the shoulder.
export function figure(parent, kit, role) {
  const { add, shadow, glow } = kit,
    explorer = role === "explorer",
    player = role === "knight",
    foe = role === "lord",
    stone = role === "warden";
  const g = group(parent),
    p = group(g, 0, 0.91, 0),
    chest = group(p, 0, -0.91, 0),
    metal = explorer ? 0x773f22 : stone ? 0x608679 : foe ? 0x49405d : 0x354158,
    gold = stone ? 0xd4a351 : 0xe9b264,
    cloth = explorer ? 0x028587 : player ? 0xb31735 : foe ? 0x542145 : 0x294f4b,
    skin = explorer ? 0xb76c41 : 0x1d192b;
  const shade = shadow(g),
    arms = [],
    legs = [];
  add(chest, "robe", metal, 0, 1.15, 0, 0.348, 0.61, 0.225).rotation.z =
    Math.PI;
  add(chest, "robe", cloth, 0, 0.84, 0, 0.364, 0.35, 0.26);
  add(chest, "post", gold, 0, 0.946, 0, 0.337, 0.064, 0.23);
  add(chest, "rock", skin, 0, 1.62, 0, 0.223, 0.255, 0.218);
  for (let a of [-1, 1]) {
    const leg = group(chest, a * 0.158, 0.85, 0),
      arm = group(chest, a * 0.332, 1.354, 0);
    legs.push(leg);
    arms.push(arm);
    add(
      leg,
      "post",
      explorer ? 0x9b713a : 0x2d2338,
      0,
      -0.31,
      0,
      0.125,
      0.54,
      0.127,
    );
    add(leg, "robe", metal, 0, -0.61, 0, 0.14, 0.41, 0.154).rotation.z = 3.14;
    add(leg, "rock", 0x34202a, 0, -0.754, -0.065, 0.148, 0.108, 0.216);
    add(arm, "post", explorer ? skin : metal, 0, -0.325, 0, 0.109, 0.58, 0.103);
    add(arm, "post", gold, 0, -0.461, 0, 0.119, 0.046, 0.115);
    add(arm, "rock", metal, 0, -0.584, 0, 0.13, 0.159, 0.119);
    add(arm, "rock", explorer ? 0xe0aa59 : metal, 0, 0, 0, 0.22, 0.186, 0.235);
    if (!explorer) {
      add(arm, "robe", gold, 0, -0.082, 0, 0.218, 0.048, 0.215);
      add(
        arm,
        "spire",
        metal,
        0.084 * a,
        0.13,
        0,
        0.117,
        0.37,
        0.117,
      ).rotation.z = -a * 0.48;
    }
  }
  add(chest, "post", cloth, 0, 1.445, 0, 0.31, 0.11, 0.286);
  let cape, blade, bow, twins;
  if (explorer) {
    add(chest, "rock", 0x201c2b, 0, 1.754, 0.044, 0.252, 0.214, 0.249);
    add(chest, "rock", 0x211c28, -0.04, 1.857, 0.222, 0.121, 0.133, 0.154);
    for (let j = 0; j < 6; j++)
      add(
        chest,
        "rock",
        j === 1 ? gold : 0x231e2a,
        -0.06 - j * 0.04,
        1.802 - j * 0.099,
        0.286 + j * 0.02,
        0.086,
        0.092,
        0.093,
      );
    add(chest, "box", cloth, 0, 1.22, 0.216, 0.38, 0.77, 0.09).rotation.z =
      -0.42;
    add(chest, "box", gold, 0.12, 1.243, 0.274, 0.04, 0.62, 0.03).rotation.z =
      -0.42;
    add(
      chest,
      "post",
      0xd39b59,
      0,
      0.87,
      0.27,
      0.112,
      0.735,
      0.112,
    ).rotation.z = 1.57;
    for (let a of [-1, 1])
      add(
        chest,
        "post",
        metal,
        0.23 * a,
        0.87,
        0.27,
        0.116,
        0.07,
        0.117,
      ).rotation.z = 1.57;
    bow = group(arms[0], 0, -0.54, -0.06);
    add(bow, "ring", gold, 0, 0, 0, 0.28, 0.66, 0.29).rotation.y = 1.57;
    twins = arms.map((a) =>
      add(a, "box", 0x36435a, 0, -0.69, 0, 0.136, 0.37, 0.118),
    );
  } else {
    add(chest, "robe", metal, 0, 1.74, 0, 0.265, 0.351, 0.269);
    add(
      chest,
      "box",
      foe ? 0xff813d : stone ? 0x5fffe3 : 0xffdd85,
      0,
      1.668,
      -0.217,
      0.334,
      0.036,
      0.055,
      true,
    );
    if (foe || stone) {
      for (let j = -2; j < 3; j++)
        add(
          chest,
          "spire",
          gold,
          j * 0.117,
          1.98,
          -0.034,
          0.073,
          0.45 + Math.abs(j) * 0.103,
          0.091,
        ).rotation.z = -j * 0.19;
      glow(chest, stone ? 0x37edca : 0xff4b2f, 0, 1.65, -0.269, 0.96);
    }
    if (!stone) {
      cape = group(chest, 0, 1.42, 0.235);
      for (let j = -2; j < 3; j++)
        add(
          cape,
          "box",
          cloth,
          0.132 * j,
          -0.58,
          0,
          0.184,
          1.39 - 0.075 * Math.abs(j),
          0.073,
        ).rotation.z = j * 0.092;
      add(cape, "box", gold, 0, -0.46, 0.049, 0.18, 0.18, 0.021).rotation.z =
        0.785;
      add(cape, "box", gold, 0, -0.49, 0.051, 0.035, 0.59, 0.021);
      blade = group(arms[1], 0, -0.595, 0);
      add(blade, "box", gold, 0, 0, 0, 0.48, 0.082, 0.099);
      add(
        blade,
        "gem",
        foe ? 0xc368ff : 0xffde85,
        0,
        -0.676,
        0,
        0.106,
        0.875,
        0.079,
        true,
      );
      glow(blade, foe ? 0xe856ff : 0xffaf32, 0, -1.23, 0, 0.62);
    }
  }
  function pose(x, y, z, yaw, t, motion, attack = 0) {
    g.position.set(x, y, -z);
    g.rotation.y = -yaw;
    chest.position.y = -0.91 + Math.abs(Math.sin(t * 9)) * 0.052 * motion;
    let gait = Math.sin(t * 9) * motion * 0.62;
    legs[0].rotation.x = gait;
    legs[1].rotation.x = -gait;
    arms[0].rotation.x = -gait * 0.8;
    arms[1].rotation.x = gait * 0.8;
    if (cape) {
      cape.rotation.x = -0.26 - motion * 0.29 - 0.08 * Math.cos(t * 4);
      cape.rotation.z = 0.12 * Math.sin(t * 2.7);
      arms[1].rotation.x = 0.74 + attack * 1.72;
      arms[1].rotation.z = 0.29 + attack * 0.53;
      blade.rotation.z = 0.4;
      blade.rotation.x = 0.21;
    }
  }
  return { g, p, chest, arms, legs, shade, cape, blade, bow, twins, pose };
}

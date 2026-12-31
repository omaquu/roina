// Match the editor's walk and run at Dune's slow and full forward speeds (m/s).
function gait(speed) {
  return speed <= 1.85
    ? 0.47 * (speed / 1.85)
    : 0.47 + 0.53 * Math.min(1, (speed - 1.85) / (7 - 1.85));
}

// The parent already follows the ground and heading. Rotate the +Z courier
// into the traveller's -Z frame, without changing its scale or the simulation.
export function poseCourier(actor, frame) {
  const { root } = actor;
  const { time, speed, phase, grounded, surfing, grade, steer, feet } = frame;
  // The ridge between carved tracks can be well above both runners.
  root.position.y = grounded && surfing ? (feet[0].y + feet[1].y) / 2 : 0;
  if (!grounded) {
    actor.pose(time, 0.55, 2.3);
    root.rotation.set(-0.43, Math.PI, -0.18 * steer, "ZXY");
    return;
  }
  const roll = Math.max(
    -0.25,
    Math.min(0.25, (feet[0].roll + feet[1].roll) / 2),
  );
  if (surfing) {
    // At peak extension both soles are down. Turn the stance across the
    // runners to put the boots near x = ±0.18, z = ±0.20 metres.
    actor.pose(time, 1, Math.PI / 2);
  } else {
    // Dune plants the left foot at zero. Reverse the swing when backing up.
    const beat = (phase + Math.PI / 2) * (speed < 0 ? -1 : 1);
    // Rotating the courier by pi also reverses its local cross slope.
    actor.pose(time, gait(Math.abs(speed)), beat, -roll);
  }
  const pitch = Math.atan(grade);
  root.rotation.set(
    Math.max(-0.45, Math.min(0.25, pitch)),
    Math.PI + (surfing ? 0.42 : 0),
    surfing ? roll - 0.09 * steer : 0,
    "ZXY",
  );
}

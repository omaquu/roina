// Only application adapters know the games. No engine feature imports this catalog.
import { action } from "./trials/action.js";
import { encounters } from "./trials/encounters.js";
import { engine } from "./trials/engine.js";
import { field } from "./trials/field.js";
import { motion } from "./trials/motion.js";
import { tactics } from "./trials/tactics.js";
import { timing } from "./trials/timing.js";
export const trials = Object.freeze({
  ...action,
  ...encounters,
  ...engine,
  ...field,
  ...motion,
  ...tactics,
  ...timing,
});

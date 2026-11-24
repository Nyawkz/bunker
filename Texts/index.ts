import professions from "./professions.json";
import sex from "./sex.json";
import temperament from "./temperament.json";
import body from "./body.json";
import habits from "./habits.json";
import health from "./health.json";
import hobbies from "./hobbies.json";
import phobias from "./phobias.json";
import inventory from "./inventory.json";
import facts from "./facts.json";
import motives from "./motives.json";
import maritalStatus from "./marital-status.json";

export const CHARACTER_TEXTS = {
  professions,
  sex,
  temperament,
  body,
  habits,
  health,
  hobbies,
  phobias,
  inventory,
  facts,
  motives,
  maritalStatus,
} as const;

export type CharacterTextCategory = keyof typeof CHARACTER_TEXTS;

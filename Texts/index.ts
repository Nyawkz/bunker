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
import educationTypes from "./education-types.json";
import educationLevels from "./education-levels.json";
import specialCards from "./special-cards.json";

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
  educationTypes,
  educationLevels,
  specialCards,
} as const;

export type CharacterTextCategory = keyof typeof CHARACTER_TEXTS;

import { CHARACTER_PACKS, PRIKALDESS_TEXTS, ADULT_TEXTS, type CharacterPackId } from "./packs";

export { CHARACTER_PACKS };
export type { CharacterPackId };

export function getCharacterTexts(packIds: readonly CharacterPackId[]) {
  const selected = packIds.length ? packIds : ["basic" as const];
  const sources = selected.flatMap((id) => id === "prikaldess" ? [PRIKALDESS_TEXTS] : id === "adult" ? [ADULT_TEXTS] : []);
  const base = selected.includes("basic");
  const list = <K extends Exclude<keyof typeof PRIKALDESS_TEXTS, "habits" | "specialCards">>(key: K) =>
    [...(base ? CHARACTER_TEXTS[key as keyof typeof CHARACTER_TEXTS] as readonly string[] : []), ...sources.flatMap((source) => source[key])];
  const habits = {
    positive: [...(base ? CHARACTER_TEXTS.habits.positive : []), ...sources.flatMap((source) => source.habits.positive)],
    negative: [...(base ? CHARACTER_TEXTS.habits.negative : []), ...sources.flatMap((source) => source.habits.negative)],
  };
  const specialCards = [
    ...(base ? CHARACTER_TEXTS.specialCards : []),
    ...sources.flatMap((source) => source.specialCards),
  ];
  return {
    professions: list("professions"),
    sex: CHARACTER_TEXTS.sex,
    temperament: list("temperament"),
    body: list("body"),
    habits,
    health: list("health"),
    hobbies: list("hobbies"),
    phobias: list("phobias"),
    inventory: list("inventory"),
    facts: list("facts"),
    motives: list("motives"),
    maritalStatus: list("maritalStatus"),
    educationTypes: CHARACTER_TEXTS.educationTypes,
    educationLevels: CHARACTER_TEXTS.educationLevels,
    specialCards,
  };
}

export * from "./Shelter";

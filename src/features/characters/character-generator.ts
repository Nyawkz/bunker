import { CHARACTER_TEXTS } from "../../../Texts";
import type { CharacterCard, CharacterSex, SpecialCard } from "./character-schema";
import { getMaxExperienceMonths, normalizeWorkHistory } from "./character-schema";

const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];
const pickMany = <T,>(items: readonly T[], count: number): T[] => {
  const pool = [...items]; const result: T[] = [];
  while (pool.length && result.length < count) result.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return result;
};
const integer = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;

export function generateCharacter(): CharacterCard {
  const ageRoll = Math.random();
  const age = ageRoll < 0.70 ? integer(18, 40) : ageRoll < 0.82 ? integer(12, 17) : integer(41, 82);
  const sexLabel = pick(CHARACTER_TEXTS.sex);
  const sex: CharacterSex = sexLabel === "Мужчина" ? "male" : sexLabel === "Женщина" ? "female" : "other";
  const hasEducation = age >= 18 && (age <= 21 || Math.random() >= 0.25);
  const level = !hasEducation
    ? "Без образования"
    : age <= 21
      ? `${integer(1, age - 17)} курс`
      : pick(CHARACTER_TEXTS.educationLevels.filter((item) => item !== "Без образования"));
  const educationType = hasEducation ? pick(CHARACTER_TEXTS.educationTypes) : "Нет";
  const profession = age <= 14 ? "Безработный" : pick(CHARACTER_TEXTS.professions);
  const maxExperience = getMaxExperienceMonths(age);
  const experienceMonths = maxExperience === 0 ? 0 : integer(0, maxExperience);
  const habits = [pick([...CHARACTER_TEXTS.habits.positive, ...CHARACTER_TEXTS.habits.negative])];
  const specialCards = pickMany(CHARACTER_TEXTS.specialCards as SpecialCard[], 1);
  const character: CharacterCard = {
    profession,
    educationType,
    educationLevel: level,
    experienceMonths,
    age,
    sex,
    temperament: pick(CHARACTER_TEXTS.temperament),
    bodyAndHeight: `${pick(CHARACTER_TEXTS.body)} · Рост ${integer(145, 205)} см`,
    habits,
    health: pick(CHARACTER_TEXTS.health),
    hobbies: pickMany(CHARACTER_TEXTS.hobbies, 1),
    phobias: pickMany(CHARACTER_TEXTS.phobias, 1),
    inventory: pickMany(CHARACTER_TEXTS.inventory, 1),
    facts: pickMany(CHARACTER_TEXTS.facts, 1),
    motives: pickMany(CHARACTER_TEXTS.motives, 1),
    maritalStatus: pick(CHARACTER_TEXTS.maritalStatus),
    specialCards,
  };
  return normalizeWorkHistory(character);
}

export function generateCharacters(count: number): CharacterCard[] {
  return Array.from({ length: Math.max(0, Math.min(20, Math.floor(count))) }, generateCharacter);
}

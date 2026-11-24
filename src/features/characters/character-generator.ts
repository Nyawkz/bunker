import { getCharacterTexts, type CharacterPackId } from "../../../Texts";
import type { CharacterCard, CharacterSex, SpecialCard } from "./character-schema";
import { getMaxExperienceMonths, normalizeWorkHistory } from "./character-schema";

const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];
const pickMany = <T,>(items: readonly T[], count: number): T[] => {
  const pool = [...items]; const result: T[] = [];
  while (pool.length && result.length < count) result.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return result;
};
const integer = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;

export function generateCharacter(packIds: readonly CharacterPackId[] = ["basic"]): CharacterCard {
  const texts = getCharacterTexts(packIds);
  const adultOnly = packIds.includes("adult");
  const ageRoll = Math.random();
  const age = adultOnly ? integer(18, 82) : ageRoll < 0.70 ? integer(18, 40) : ageRoll < 0.82 ? integer(12, 17) : integer(41, 82);
  const sexLabel = pick(texts.sex);
  const sex: CharacterSex = sexLabel === "Мужчина" ? "male" : sexLabel === "Женщина" ? "female" : "other";
  const hasEducation = age >= 18 && (age <= 21 || Math.random() >= 0.25);
  const level = !hasEducation
    ? "Без образования"
    : age <= 21
      ? `${integer(1, age - 17)} курс`
      : pick(texts.educationLevels.filter((item) => item !== "Без образования"));
  const educationType = hasEducation ? pick(texts.educationTypes) : "Нет";
  const profession = age <= 14 ? "Безработный" : pick(texts.professions);
  const maxExperience = getMaxExperienceMonths(age);
  const experienceMonths = maxExperience === 0 ? 0 : integer(0, maxExperience);
  const habits = [pick([...texts.habits.positive, ...texts.habits.negative])];
  const specialCards = pickMany(texts.specialCards as SpecialCard[], 1);
  const character: CharacterCard = {
    profession,
    educationType,
    educationLevel: level,
    experienceMonths,
    age,
    sex,
    temperament: pick(texts.temperament),
    bodyAndHeight: `${pick(texts.body)} · Рост ${integer(145, 205)} см`,
    habits,
    health: pick(texts.health),
    hobbies: pickMany(texts.hobbies, 1),
    phobias: pickMany(texts.phobias, 1),
    inventory: pickMany(texts.inventory, 1),
    facts: pickMany(texts.facts, 1),
    motives: pickMany(texts.motives, 1),
    maritalStatus: pick(texts.maritalStatus),
    specialCards,
  };
  return normalizeWorkHistory(character);
}

export function generateCharacters(count: number, packIds: readonly CharacterPackId[] = ["basic"]): CharacterCard[] {\n  return Array.from({ length: Math.max(0, Math.min(20, Math.floor(count))) }, () => generateCharacter(packIds));\n}

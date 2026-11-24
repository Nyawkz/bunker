/**
 * Character card model and age/work-experience rules for BUNKER ONLINE.
 *
 * Work experience is stored as whole months (0..600).
 * A character cannot have work experience before age 14.
 */

export type CharacterSex = "male" | "female" | "other";

export interface SpecialCard {
  name: string;
  description: string;
  /** Optional engine command. Missing action means a social / honor-system effect. */
  action?: string;
}

export interface CharacterCard {
  profession: string;
  educationType: string;
  educationLevel: string;
  /** Completed months of professional experience. */
  experienceMonths: number;
  age: number;
  sex: CharacterSex;
  temperament: string;
  bodyAndHeight: string;
  habits: string[];
  health: string;
  hobbies: string[];
  phobias: string[];
  inventory: string[];
  facts: string[];
  motives: string[];
  maritalStatus: string;
  specialCards: SpecialCard[];
}

export const MAX_EXPERIENCE_MONTHS = 600;
export const MIN_WORKING_AGE = 14;
export const UNEMPLOYED_PROFESSION = "Безработный";

export function getMaxExperienceMonths(age: number): number {
  if (!Number.isInteger(age) || age < 0) {
    throw new RangeError("Возраст должен быть целым неотрицательным числом.");
  }

  if (age <= MIN_WORKING_AGE) return 0;
  return Math.min(MAX_EXPERIENCE_MONTHS, (age - MIN_WORKING_AGE) * 12);
}

/**
 * Applies the game rules to generated or submitted character data.
 * Under-14 characters are always unemployed; at age 14 experience is zero.
 * For older characters, experience is clamped to the age-based maximum.
 */
export function normalizeWorkHistory<T extends {
  age: number;
  profession: string;
  experienceMonths: number;
}>(character: T): T {
  const maxExperience = getMaxExperienceMonths(character.age);

  if (character.age <= MIN_WORKING_AGE) {
    return {
      ...character,
      profession: UNEMPLOYED_PROFESSION,
      experienceMonths: 0,
    };
  }

  if (!Number.isInteger(character.experienceMonths) || character.experienceMonths < 0) {
    throw new RangeError("Опыт работы должен быть целым числом месяцев от 0 до 600.");
  }

  return {
    ...character,
    experienceMonths: Math.min(character.experienceMonths, maxExperience, MAX_EXPERIENCE_MONTHS),
  };
}

function pluralizeRu(value: number, one: string, few: string, many: string): string {
  const lastTwo = value % 100;
  const last = value % 10;

  if (lastTwo >= 11 && lastTwo <= 14) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

/** Examples: 14 -> "1 год 2 месяца"; 600 -> "50 лет". */
export function formatExperience(months: number): string {
  if (!Number.isInteger(months) || months < 0 || months > MAX_EXPERIENCE_MONTHS) {
    throw new RangeError("Опыт должен быть целым числом от 0 до 600 месяцев.");
  }

  if (months === 0) return "без опыта";

  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;
  const parts: string[] = [];

  if (years > 0) {
    parts.push(
      `${years} ${pluralizeRu(years, "год", "года", "лет")}`,
    );
  }

  if (remainingMonths > 0) {
    parts.push(
      `${remainingMonths} ${pluralizeRu(remainingMonths, "месяц", "месяца", "месяцев")}`,
    );
  }

  return parts.join(" ");
}

export function formatExperienceWithMonths(months: number): string {
  return `${months} ${pluralizeRu(months, "месяц", "месяца", "месяцев")} — ${formatExperience(months)}`;
}

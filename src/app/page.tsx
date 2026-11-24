"use client";

import { useMemo, useState } from "react";
import { generateCharacter } from "@/features/characters/character-generator";
import type { CharacterCard, SpecialCard } from "@/features/characters/character-schema";
import { CHARACTER_TEXTS } from "../../Texts";
import { normalizeWorkHistory } from "@/features/characters/character-schema";

const sections: { title: string; key: keyof CharacterCard }[] = [
  { title: "Возраст и пол", key: "age" },
  { title: "Темперамент", key: "temperament" },
  { title: "Внешность", key: "bodyAndHeight" },
  { title: "Привычки", key: "habits" },
  { title: "Здоровье", key: "health" },
  { title: "Хобби", key: "hobbies" },
  { title: "Фобии", key: "phobias" },
  { title: "Инвентарь", key: "inventory" },
  { title: "Факты", key: "facts" },
  { title: "Мотивы", key: "motives" },
  { title: "Семейное положение", key: "maritalStatus" },
];

function experienceLabel(months: number) {
  if (!months) return "Без опыта";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const plural = (n: number, one: string, few: string, many: string) => {
    const n100 = n % 100; const n10 = n % 10;
    return n100 >= 11 && n100 <= 14 ? many : n10 === 1 ? one : n10 >= 2 && n10 <= 4 ? few : many;
  };
  const parts = [];
  if (years) parts.push(`${years} ${plural(years, "год", "года", "лет")}`);
  if (rest) parts.push(`${rest} ${plural(rest, "месяц", "месяца", "месяцев")}`);
  return parts.join(" ");
}

function valueText(value: unknown): string {
  if (Array.isArray(value)) return value.join(" · ");
  if (typeof value === "number") return String(value);
  return String(value ?? "—");
}

export default function Home() {
  const [character, setCharacter] = useState<CharacterCard>(() => generateCharacter());
  const [copied, setCopied] = useState(false);
  const [showSpecial, setShowSpecial] = useState(true);
  const [specialUsed, setSpecialUsed] = useState(false);
  const [actionNotice, setActionNotice] = useState("");
  const [revealedFields, setRevealedFields] = useState<Set<string>>(() => new Set());

  function educationForAge(age: number) {
    const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];
    if (age < 18) return { educationType: "Нет", educationLevel: "Без образования" };
    if (age <= 21) return { educationType: pick(CHARACTER_TEXTS.educationTypes), educationLevel: `${Math.floor(Math.random() * (age - 17)) + 1} курс` };
    if (Math.random() < 0.25) return { educationType: "Нет", educationLevel: "Без образования" };
    return { educationType: pick(CHARACTER_TEXTS.educationTypes), educationLevel: pick(CHARACTER_TEXTS.educationLevels.filter((item) => item !== "Без образования")) };
  }

  function toggleRevealed(field: string) {
    setRevealedFields((current) => {
      const next = new Set(current);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });
  }
  const cardText = useMemo(() => {
    const lines = [
      "ПЕРСОНАЖ — SHELTER SONARA",
      `Профессия: ${character.profession} · Опыт работы: ${experienceLabel(character.experienceMonths)}`,
      `Образование: ${character.educationType}, ${character.educationLevel}`,
      `Возраст: ${character.age} · Пол: ${character.sex === "male" ? "Мужской" : character.sex === "female" ? "Женский" : "Другой"}`,
      `Темперамент: ${character.temperament}`,
      `Внешность: ${character.bodyAndHeight}`,
      `Привычки: ${character.habits.join("; ")}`,
      `Здоровье: ${character.health}`,
      `Хобби: ${character.hobbies.join("; ")}`,
      `Фобии: ${character.phobias.join("; ")}`,
      `Инвентарь: ${character.inventory.join("; ")}`,
      `Факты: ${character.facts.join("; ")}`,
      `Мотивы: ${character.motives.join("; ")}`,
      `Семейное положение: ${character.maritalStatus}`,
      `Спецкарты: ${character.specialCards.map((c) => `${c.name} — ${c.description}`).join("; ")}`,
    ];
    return lines.join("\n");
  }, [character]);

  function applySpecialCard(card: SpecialCard) {
    if (specialUsed) return;
    const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];
    const updated = { ...character };
    let message = "";

    switch (card.action) {
      case "temperament_random":
        updated.temperament = pick(CHARACTER_TEXTS.temperament);
        message = "Темперамент изменён.";
        break;
      case "profession_random":
        updated.profession = updated.age <= 14 ? "Безработный" : pick(CHARACTER_TEXTS.professions);
        message = "Профессия изменена.";
        break;
      case "education_type_random": {
        const education = educationForAge(updated.age);
        updated.educationType = education.educationType;
        updated.educationLevel = education.educationLevel;
        message = "Образование изменено.";
        break;
      }
      case "education_level_random": {
        const education = educationForAge(updated.age);
        updated.educationType = education.educationType;
        updated.educationLevel = education.educationLevel;
        message = updated.age <= 21 && updated.age >= 18 ? "Курс обучения изменён." : "Уровень образования изменён.";
        break;
      }
      case "age_random":
        updated.age = Math.floor(Math.random() * 65) + 18;
        updated.experienceMonths = 0;
        Object.assign(updated, educationForAge(updated.age));
        message = "Возраст изменён, образование и стаж пересчитаны."
        break;
      case "body_random":
        updated.bodyAndHeight = `${pick(CHARACTER_TEXTS.body)} · Рост ${Math.floor(Math.random() * 61) + 145} см`;
        message = "Внешность изменена.";
        break;
      case "habit_positive_random":
        updated.habits = [pick(CHARACTER_TEXTS.habits.positive)];
        message = "Привычка заменена на полезную.";
        break;
      case "habit_negative_random":
        updated.habits = [pick(CHARACTER_TEXTS.habits.negative)];
        message = "Привычка заменена на вредную.";
        break;
      case "health_random":
        updated.health = pick(CHARACTER_TEXTS.health);
        message = "Состояние здоровья изменено.";
        break;
      case "phobia_add_random":
        updated.phobias = [pick(CHARACTER_TEXTS.phobias)];
        message = "Фобия изменена.";
        break;
      case "phobia_remove":
        updated.phobias = [];
        message = "Фобия удалена.";
        break;
      case "hobby_reroll":
        updated.hobbies = [pick(CHARACTER_TEXTS.hobbies)];
        message = "Хобби изменено.";
        break;
      case "inventory_add_random":
        updated.inventory = [...updated.inventory, pick(CHARACTER_TEXTS.inventory)];
        message = "Предмет добавлен в инвентарь.";
        break;
      case "inventory_remove_random":
        updated.inventory = [];
        message = "Инвентарь очищен.";
        break;
      case "fact_add_random":
        updated.facts = [...updated.facts, pick(CHARACTER_TEXTS.facts)];
        message = "Факт добавлен.";
        break;
      case "motive_random":
        updated.motives = [pick(CHARACTER_TEXTS.motives)];
        message = "Мотив изменён.";
        break;
      case "marital_status_random":
        updated.maritalStatus = pick(CHARACTER_TEXTS.maritalStatus);
        message = "Семейное положение изменено.";
        break;
      case "experience_reset":
        updated.experienceMonths = 0;
        message = "Опыт работы обнулён.";
        break;
      case "experience_increase_random":
      case "experience_reroll":
        updated.experienceMonths = Math.floor(Math.random() * (Math.min(600, Math.max(0, updated.age - 14) * 12) + 1));
        message = "Опыт работы изменён.";
        break;
      case "sex_toggle":
        updated.sex = updated.sex === "male" ? "female" : "male";
        message = "Пол изменён.";
        break;
      case undefined:
        message = "Эффект этой карты выполняется по правилам партии.";
        break;
      default:
        message = "Для этой карты требуется игровая партия и взаимодействие с другими игроками. В одиночном генераторе такой эффект пока недоступен.";
        break;
    }

    setCharacter(normalizeWorkHistory(updated));
    setSpecialUsed(true);
    setActionNotice(message);
  }

  async function copyCard() {
    await navigator.clipboard.writeText(cardText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <main className="shell">
      <header className="topbar"><a className="brand" href="#"><span className="brand-mark">S</span><span>SHELTER <b>SONARA</b></span></a><span className="version">CHARACTER GENERATOR <i>01</i></span></header>
      <section className="hero">
        <div className="eyebrow"><span className="pulse" /> ДОСТУП К ЛИЧНОМУ ДЕЛУ ОТКРЫТ</div>
        <h1>Кто окажется<br/><em>внутри бункера?</em></h1>
        <p>Судьба каждого решается случайно. Создай персонажа и узнай, какой багаж он принесёт с собой в убежище.</p>
        <div className="hero-actions"><button className="primary" onClick={() => { setCharacter(generateCharacter()); setSpecialUsed(false); setActionNotice(""); setRevealedFields(new Set()); }}><span>↻</span> Сгенерировать персонажа</button><button className="secondary" onClick={copyCard}>▣ {copied ? "Скопировано" : "Копировать анкету"}</button></div>
      </section>
      <section className="dossier">
        <div className="dossier-head"><div><div className="eyebrow muted">ЛИЧНОЕ ДЕЛО / № {String(character.age * 137 + character.experienceMonths).padStart(5, "0")}</div><h2>Карточка персонажа</h2></div><span className="stamp">CONFIDENTIAL</span></div>
        <div className="identity"><div className="avatar">{character.sex === "male" ? "М" : "Ж"}</div><div className="identity-main"><span className="small-label">ДАННЫЕ ПЕРСОНАЖА</span><h3>{character.sex === "male" ? "Мужчина" : character.sex === "female" ? "Женщина" : "Другой"}</h3><p>{character.age} лет</p></div><div className="identity-index"><span>ДОСЬЕ</span><strong>#{String(character.age * 137 + character.experienceMonths).padStart(5, "0")}</strong></div></div>
        <div className="stats-grid"><button type="button" className={`stat stat-profession disclosure-item ${revealedFields.has("profession") ? "is-revealed" : "is-hidden"}`} onClick={() => toggleRevealed("profession")} aria-pressed={revealedFields.has("profession")}><span className="small-label">Профессия</span><p>{character.profession}</p><small>{revealedFields.has("profession") ? "Раскрыто" : "Скрыто · нажмите, чтобы раскрыть"}</small></button><button type="button" className={`stat stat-experience disclosure-item ${revealedFields.has("experience") ? "is-revealed" : "is-hidden"}`} onClick={() => toggleRevealed("experience")} aria-pressed={revealedFields.has("experience")}><span className="small-label">Опыт работы</span><p>{experienceLabel(character.experienceMonths)}</p><small>{revealedFields.has("experience") ? "Раскрыто" : "Скрыто · нажмите, чтобы раскрыть"}</small></button><button type="button" className={`stat stat-education disclosure-item ${revealedFields.has("education") ? "is-revealed" : "is-hidden"}`} onClick={() => toggleRevealed("education")} aria-pressed={revealedFields.has("education")}><span className="small-label">Образование</span><p>{character.educationType}, {character.educationLevel}</p><small>{revealedFields.has("education") ? "Раскрыто" : "Скрыто · нажмите, чтобы раскрыть"}</small></button>{sections.map((section, index) => <button type="button" className={`stat stat-${index} disclosure-item ${revealedFields.has(String(section.key)) ? "is-revealed" : "is-hidden"}`} key={section.key} onClick={() => toggleRevealed(String(section.key))} aria-pressed={revealedFields.has(String(section.key))}><span className="small-label">{section.title}</span><p>{section.key === "age" ? `${character.age} лет · ${character.sex === "male" ? "Мужской" : character.sex === "female" ? "Женский" : "Другой"}` : valueText(character[section.key])}</p><small>{revealedFields.has(String(section.key)) ? "Раскрыто" : "Скрыто · нажмите, чтобы раскрыть"}</small></button>)}</div>
        <div className="special-head"><div><span className="small-label">ОСОБЫЕ ВОЗМОЖНОСТИ</span><h3>Спецкарты</h3></div><button className="text-button" onClick={() => setShowSpecial(!showSpecial)}>{showSpecial ? "Скрыть" : "Показать"}</button></div>
        {showSpecial && <div className="special-list">{character.specialCards.map((card, index) => <button type="button" className={`special-card special-card-button${specialUsed ? " is-used" : ""}`} key={`${card.name}-${index}`} onClick={() => applySpecialCard(card)} disabled={specialUsed}><span className="card-glyph">✳</span><span className="special-card-content"><strong>{card.name}</strong><span>{card.description}</span><small>{specialUsed ? "Карта использована" : "Нажмите, чтобы применить"}</small></span></button>)}</div>}{actionNotice && <p className="action-notice" role="status">{actionNotice}</p>}
        <footer className="dossier-foot"><span>ИГРА «БУНКЕР» · ГЕНЕРАЦИЯ СЛУЧАЙНАЯ</span><span>SONARA SYSTEMS <b>●</b></span></footer>
      </section>
      <footer className="page-foot"><span>НИКТО НЕ ЗНАЕТ, КТО ДОСТОИН СПАСТИСЬ.</span><span>© SHELTER SONARA</span></footer>
    </main>
  );
}

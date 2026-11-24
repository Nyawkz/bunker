"use client";

import { useMemo, useState } from "react";
import { generateCharacter } from "@/features/characters/character-generator";
import type { CharacterCard, SpecialCard } from "@/features/characters/character-schema";
import { CHARACTER_TEXTS } from "../../../Texts";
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

  function applySpecialCard(card: SpecialCard) {\n    if (specialUsed) return;\n    const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];\n    const updated = { ...character };\n    let message = "";\n    switch (card.action) {\n      case "temperament_random": updated.temperament = pick(CHARACTER_TEXTS.temperament); message = "Темперамент изменён."; break;\n      case "profession_random": updated.profession = updated.age <= 14 ? "Безработный" : pick(CHARACTER_TEXTS.professions); message = "Профессия изменена."; break;\n      case "education_type_random": updated.educationType = pick(CHARACTER_TEXTS.educationTypes); message = "Направление образования изменено."; break;\n      case "education_level_random": updated.educationLevel = pick(CHARACTER_TEXTS.educationLevels); message = "Уровень образования изменён."; break;\n      case "age_random": updated.age = Math.floor(Math.random() * 65) + 18; updated.experienceMonths = 0; message = "Возраст изменён, стаж пересчитан."; break;\n      case "body_random": updated.bodyAndHeight = `${pick(CHARACTER_TEXTS.body)} · Рост ${Math.floor(Math.random() * 61) + 145} см`; message = "Внешность изменена."; break;\n      case "habit_positive_random": updated.habits = [pick(CHARACTER_TEXTS.habits.positive)]; message = "Привычка заменена на полезную."; break;\n      case "habit_negative_random": updated.habits = [pick(CHARACTER_TEXTS.habits.negative)]; message = "Привычка заменена на вредную."; break;\n      case "health_random": updated.health = pick(CHARACTER_TEXTS.health); message = "Состояние здоровья изменено."; break;\n      case "phobia_add_random": updated.phobias = [pick(CHARACTER_TEXTS.phobias)]; message = "Фобия изменена."; break;\n      case "phobia_remove": updated.phobias = []; message = "Фобия удалена."; break;\n      case "hobby_reroll": updated.hobbies = [pick(CHARACTER_TEXTS.hobbies)]; message = "Хобби изменено."; break;\n      case "inventory_add_random": updated.inventory = [...updated.inventory, pick(CHARACTER_TEXTS.inventory)]; message = "Предмет добавлен в инвентарь."; break;\n      case "inventory_remove_random": updated.inventory = []; message = "Инвентарь очищен."; break;\n      case "fact_add_random": updated.facts = [...updated.facts, pick(CHARACTER_TEXTS.facts)]; message = "Факт добавлен."; break;\n      case "motive_random": updated.motives = [pick(CHARACTER_TEXTS.motives)]; message = "Мотив изменён."; break;\n      case "marital_status_random": updated.maritalStatus = pick(CHARACTER_TEXTS.maritalStatus); message = "Семейное положение изменено."; break;\n      case "experience_reset": updated.experienceMonths = 0; message = "Опыт работы обнулён."; break;\n      case "experience_increase_random": case "experience_reroll": updated.experienceMonths = Math.floor(Math.random() * (Math.min(600, Math.max(0, updated.age - 14) * 12) + 1)); message = "Опыт работы изменён."; break;\n      case "sex_toggle": updated.sex = updated.sex === "male" ? "female" : "male"; message = "Пол изменён."; break;\n      case undefined: message = "Эффект этой карты выполняется по правилам партии."; break;\n      default: message = "Для этой карты требуется игровая партия и взаимодействие с другими игроками. В одиночном генераторе такой эффект пока недоступен."; break;\n    }\n    setCharacter(normalizeWorkHistory(updated));\n    setSpecialUsed(true);\n    setActionNotice(message);\n  }\n\n  async function copyCard() {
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
        <div className="hero-actions"><button className="primary" onClick={() => { setCharacter(generateCharacter()); setSpecialUsed(false); setActionNotice(""); }}><span>↻</span> Сгенерировать персонажа</button><button className="secondary" onClick={copyCard}>▣ {copied ? "Скопировано" : "Копировать анкету"}</button></div>
      </section>
      <section className="dossier">
        <div className="dossier-head"><div><div className="eyebrow muted">ЛИЧНОЕ ДЕЛО / № {String(character.age * 137 + character.experienceMonths).padStart(5, "0")}</div><h2>Карточка персонажа</h2></div><span className="stamp">CONFIDENTIAL</span></div>
        <div className="identity"><div className="avatar">{character.sex === "male" ? "М" : "Ж"}</div><div className="identity-main"><span className="small-label">ПРОФЕССИЯ · ОПЫТ РАБОТЫ</span><h3>{character.profession}<span className="experience-inline"> · {experienceLabel(character.experienceMonths)}</span></h3><p>{character.sex === "male" ? "Мужчина" : character.sex === "female" ? "Женщина" : "Другой"} <span>·</span> {character.age} лет</p></div><div className="identity-index"><span>ДОСЬЕ</span><strong>#{String(character.age * 137 + character.experienceMonths).padStart(5, "0")}</strong></div></div>
        <div className="stats-grid"><article className="stat stat-education"><span className="small-label">Образование</span><p>{character.educationType}, {character.educationLevel}</p></article>{sections.map((section, index) => <article className={`stat stat-${index}`} key={section.key}><span className="small-label">{section.title}</span><p>{section.key === "age" ? `${character.age} лет · ${character.sex === "male" ? "Мужской" : character.sex === "female" ? "Женский" : "Другой"}` : valueText(character[section.key])}</p></article>)}</div>
        <div className="special-head"><div><span className="small-label">ОСОБЫЕ ВОЗМОЖНОСТИ</span><h3>Спецкарты</h3></div><button className="text-button" onClick={() => setShowSpecial(!showSpecial)}>{showSpecial ? "Скрыть" : "Показать"}</button></div>
        {showSpecial && <div className="special-list">{character.specialCards.map((card, index) => <button type="button" className={`special-card special-card-button${specialUsed ? " is-used" : ""}`} key={`${card.name}-${index}`} onClick={() => applySpecialCard(card)} disabled={specialUsed}><span className="card-glyph">✳</span><span className="special-card-content"><strong>{card.name}</strong><span>{card.description}</span><small>{specialUsed ? "Карта использована" : "Нажмите, чтобы применить"}</small></span></button>)}</div>}{actionNotice && <p className="action-notice" role="status">{actionNotice}</p>}
        <footer className="dossier-foot"><span>ИГРА «БУНКЕР» · ГЕНЕРАЦИЯ СЛУЧАЙНАЯ</span><span>SONARA SYSTEMS <b>●</b></span></footer>
      </section>
      <footer className="page-foot"><span>НИКТО НЕ ЗНАЕТ, КТО ДОСТОИН СПАСТИСЬ.</span><span>© SHELTER SONARA</span></footer>
    </main>
  );
}

"use client";

import { useMemo, useState } from "react";
import { generateCharacter } from "@/features/characters/character-generator";
import type { CharacterCard } from "@/features/characters/character-schema";

const sections: { title: string; key: keyof CharacterCard }[] = [
  { title: "Профессия", key: "profession" },
  { title: "Образование", key: "educationType" },
  { title: "Уровень образования", key: "educationLevel" },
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
  return `${months} ${plural(months, "месяц", "месяца", "месяцев")} · ${parts.join(" ")}`;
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
  const cardText = useMemo(() => {
    const lines = [
      "ПЕРСОНАЖ — SHELTER SONARA",
      `Профессия: ${character.profession}`,
      `Стаж: ${experienceLabel(character.experienceMonths)}`,
      `Образование: ${character.educationType}, ${character.educationLevel}`,
      `Возраст: ${character.age} · Пол: ${character.sex}`,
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
      `Спецкарты: ${character.specialCards.map((c) => `${c.name} — ${c.description}${c.action ? ` [${c.action}]` : ""}`).join("; ")}`,
    ];
    return lines.join("\n");
  }, [character]);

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
        <div className="hero-actions"><button className="primary" onClick={() => setCharacter(generateCharacter())}><span>↻</span> Сгенерировать персонажа</button><button className="secondary" onClick={copyCard}>▣ {copied ? "Скопировано" : "Копировать анкету"}</button></div>
      </section>
      <section className="dossier">
        <div className="dossier-head"><div><div className="eyebrow muted">ЛИЧНОЕ ДЕЛО / № {String(character.age * 137 + character.experienceMonths).padStart(5, "0")}</div><h2>Карточка персонажа</h2></div><span className="stamp">CONFIDENTIAL</span></div>
        <div className="identity"><div className="avatar">{character.sex === "male" ? "М" : "Ж"}</div><div className="identity-main"><span className="small-label">ПРОФЕССИЯ</span><h3>{character.profession}</h3><p>{character.sex === "male" ? "Мужчина" : character.sex === "female" ? "Женщина" : "Другой"} <span>·</span> {character.age} лет <span>·</span> {experienceLabel(character.experienceMonths)}</p></div><div className="identity-index"><span>ДОСЬЕ</span><strong>#{String(character.age * 137 + character.experienceMonths).padStart(5, "0")}</strong></div></div>
        <div className="stats-grid">{sections.map((section, index) => <article className={`stat stat-${index}`} key={section.key}><span className="small-label">{section.title}</span><p>{section.key === "age" ? `${character.age} лет · ${character.sex}` : section.key === "educationType" ? character.educationType : section.key === "educationLevel" ? character.educationLevel : valueText(character[section.key])}</p></article>)}</div>
        <div className="special-head"><div><span className="small-label">ОСОБЫЕ ВОЗМОЖНОСТИ</span><h3>Спецкарты</h3></div><button className="text-button" onClick={() => setShowSpecial(!showSpecial)}>{showSpecial ? "Скрыть" : "Показать"}</button></div>
        {showSpecial && <div className="special-list">{character.specialCards.map((card, index) => <article className="special-card" key={`${card.name}-${index}`}><span className="card-glyph">✳</span><div><h4>{card.name}</h4><p>{card.description}</p>{card.action && <code>{card.action}</code>}</div></article>)}</div>}
        <footer className="dossier-foot"><span>ИГРА «БУНКЕР» · ГЕНЕРАЦИЯ СЛУЧАЙНАЯ</span><span>SONARA SYSTEMS <b>●</b></span></footer>
      </section>
      <footer className="page-foot"><span>НИКТО НЕ ЗНАЕТ, КТО ДОСТОИН СПАСТИСЬ.</span><span>© SHELTER SONARA</span></footer>
    </main>
  );
}

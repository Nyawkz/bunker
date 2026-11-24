"use client";

import { useMemo, useState } from "react";
import { CATASTROPHES } from "@/features/catastrophes/catastrophes";

export default function CatastrophesPage() {
  const [selectedId, setSelectedId] = useState(1);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Все");
  const [speaking, setSpeaking] = useState(false);
  const selected = CATASTROPHES.find((item) => item.id === selectedId) ?? CATASTROPHES[0];
  const categories = ["Все", ...Array.from(new Set(CATASTROPHES.map((item) => item.category)))];
  const filtered = useMemo(() => CATASTROPHES.filter((item) =>
    (category === "Все" || item.category === category) &&
    (item.title.toLowerCase().includes(query.toLowerCase()) || item.description.toLowerCase().includes(query.toLowerCase()))
  ), [category, query]);

  function generate() {
    const pool = filtered.filter((item) => item.id !== selectedId);
    const next = pool.length ? pool[Math.floor(Math.random() * pool.length)] : filtered[0];
    if (next) setSelectedId(next.id);
  }

  function readAloud() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(`${selected.title}. ${selected.description}. Как устранить катастрофу. ${selected.solution}`);
    utterance.lang = "ru-RU";
    utterance.rate = 0.94;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  }

  return (
    <main className="shell catastrophe-shell">
      <header className="topbar">
        <a className="brand" href="/"><span className="brand-mark">S</span><span>SHELTER <b>SONARA</b></span></a>
        <nav className="site-nav"><a href="/">Персонажи</a><a className="active" href="/catastrophes">Катастрофы</a></nav>
      </header>
      <section className="hero catastrophe-hero">
        <div className="eyebrow"><span className="pulse" /> АРХИВ ГЛОБАЛЬНЫХ УГРОЗ</div>
        <h1>Мир на грани<br/><em>катастрофы.</em></h1>
        <p>Случайное событие, которое изменит правила выживания. Изучи сценарий, последствия и возможный путь к восстановлению.</p>
        <div className="hero-actions">
          <button className="primary" onClick={generate}><span>↻</span> Сгенерировать катастрофу</button>
          <button className="secondary" onClick={readAloud}>{speaking ? "■ Остановить озвучку" : "▶ Озвучить сценарий"}</button>
        </div>
        <p className="voice-note">Озвучка использует голос, доступный в браузере или на устройстве.</p>
      </section>
      <section className="catastrophe-layout">
        <aside className="catastrophe-sidebar">
          <div className="catastrophe-list-head"><div><span className="small-label">БИБЛИОТЕКА СОБЫТИЙ</span><h2>Катастрофы</h2></div><span className="cat-count">{CATASTROPHES.length}</span></div>
          <input className="cat-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти катастрофу..." aria-label="Поиск катастроф"/>
          <div className="cat-filters">{categories.map((item) => <button key={item} className={category === item ? "selected" : ""} onClick={() => setCategory(item)}>{item}</button>)}</div>
          <div className="cat-list">
            {filtered.map((item) => <button key={item.id} className={selectedId === item.id ? "cat-list-item active" : "cat-list-item"} onClick={() => {setSelectedId(item.id); setSpeaking(false); window.speechSynthesis?.cancel();}}>
              <span>{String(item.id).padStart(2,"0")}</span><strong>{item.title}</strong><small>{item.category}</small>
            </button>)}
            {!filtered.length && <p className="cat-empty">Ничего не найдено. Попробуй изменить запрос.</p>}
          </div>
        </aside>
        <article className="catastrophe-detail">
          <div className="cat-detail-top"><span className="small-label">СЦЕНАРИЙ № {String(selected.id).padStart(2,"0")} / 30</span><span className="cat-category">{selected.category}</span></div>
          <h2>{selected.title}</h2>
          <div className="cat-detail-section"><span className="small-label">ЧТО ПРОИЗОШЛО</span><p>{selected.description}</p></div>
          <div className="cat-detail-section solution"><span className="small-label">КАК УСТРАНИТЬ ПОСЛЕДСТВИЯ</span><p>{selected.solution}</p></div>
          <div className="cat-detail-footer"><span>SONARA EMERGENCY ARCHIVE</span><span>СЦЕНАРИЙ {selected.id} ИЗ {CATASTROPHES.length}</span></div>
          <div className="cat-detail-actions"><button className="secondary" onClick={() => {const index = CATASTROPHES.findIndex((item) => item.id === selected.id);setSelectedId(CATASTROPHES[(index + CATASTROPHES.length - 1) % CATASTROPHES.length].id);}}>← Предыдущая</button><button className="primary" onClick={generate}>Следующая случайная ↗</button></div>
        </article>
      </section>
      <footer className="page-foot"><span>КАЖДАЯ КАТАСТРОФА — НОВЫЕ ПРАВИЛА ВЫЖИВАНИЯ.</span><span>© SHELTER SONARA</span></footer>
    </main>
  );
}

"use client";

import { useMemo, useState } from "react";
import { CATASTROPHES } from "@/features/catastrophes/catastrophes";
import { generateShelter, EXTRA_ROOMS, generateRoomDiscoveryStory, getFoodShortageMonths, type ShelterGeneration, type ExtraRoom } from "../../../Texts";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export default function CatastrophesPage() {
  const [selectedId, setSelectedId] = useState(1);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Все");
  const [speaking, setSpeaking] = useState(false);
  const [shelter, setShelter] = useState<ShelterGeneration>(() => generateShelter());
  const [explorerName, setExplorerName] = useState("");
  const [discovery, setDiscovery] = useState<{ room: ExtraRoom; story: string } | null>(null);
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

  function regenerateShelter() {
    setShelter(generateShelter());
    setDiscovery(null);
  }

  function discoverRoom() {
    if (discovery) return;
    const occupied = new Set(shelter.extraRooms.map((room) => room.id));
    const available = EXTRA_ROOMS.filter((room) => !occupied.has(room.id));
    if (!available.length) return;
    const room = available[Math.floor(Math.random() * available.length)];
    setDiscovery({ room, story: generateRoomDiscoveryStory(explorerName) });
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
        <a className="brand" href={`${basePath}/`}><span className="brand-mark">S</span><span>SHELTER <b>SONARA</b></span></a>
        <nav className="site-nav"><a href={`${basePath}/`}>Персонажи</a><a className="active" href={`${basePath}/catastrophes/`}>Катастрофы</a></nav>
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
      <section className="shelter-generator">
        <div className="shelter-section-head">
          <div><span className="eyebrow"><span className="pulse" /> ПРОТОКОЛ АВТОНОМНОГО УБЕЖИЩА</span><h2>Генератор бункера</h2><p>У каждой катастрофы есть место, где придётся пережить её последствия. Узнай, каким окажется убежище и что скрывается за его дверями.</p></div>
          <button className="primary" onClick={regenerateShelter}><span>↻</span> Сгенерировать бункер</button>
        </div>

        <div className="shelter-metrics">
          <div className="shelter-metric"><span className="small-label">ВРЕМЯ В БУНКЕРЕ</span><strong>{shelter.stayMonths.toLocaleString("ru-RU")} <small>мес.</small></strong><p>{(shelter.stayMonths / 12).toFixed(1).replace(".", ",")} года изоляции по расчёту</p></div>
          <div className="shelter-metric"><span className="small-label">ЗАПАСЫ ЕДЫ</span><strong>{shelter.foodMonths.toLocaleString("ru-RU")} <small>мес.</small></strong><p>{getFoodShortageMonths(shelter) > 0 ? `Дефицит: ${getFoodShortageMonths(shelter)} мес. до конца срока` : "По расчёту запасов хватает на весь срок"}</p></div>
          <div className="shelter-metric"><span className="small-label">ПЛОЩАДЬ БУНКЕРА</span><strong>{shelter.areaSquareMeters} <small>м²</small></strong><p>{shelter.areaSquareMeters <= 80 ? "Тесное убежище: личного пространства почти нет" : "Общая полезная площадь помещений"}</p></div>
          <div className="shelter-metric"><span className="small-label">ДОПОЛНИТЕЛЬНЫЕ КОМНАТЫ</span><strong>{shelter.extraRooms.length} <small>шт.</small></strong><p>Неизвестные секции, доступные с начала игры</p></div>
        </div>

        <div className="shelter-subhead"><div><span className="small-label">ОСНОВНЫЕ СИСТЕМЫ</span><h3>Жизненно важные помещения</h3></div></div>
        <div className="shelter-facilities">
          {shelter.facilities.map((facility) => <article className={`shelter-facility condition-${facility.condition}`} key={facility.id}>
            <div className="shelter-card-top"><strong>{facility.title}</strong><span>{facility.condition === "working" ? "РАБОТАЕТ" : facility.condition === "damaged" ? "ПОВРЕЖДЕНО" : "ОТСУТСТВУЕТ"}</span></div>
            <p>{facility.description}</p>
          </article>)}
        </div>

        <div className="shelter-subhead"><div><span className="small-label">ЗАКРЫТЫЕ СЕКЦИИ</span><h3>Дополнительные комнаты</h3><p>Эти помещения обнаружены при первичном осмотре. Остальные двери пока остаются закрытыми.</p></div></div>
        <div className="shelter-rooms">
          {shelter.extraRooms.map((room) => <article className="shelter-room" key={room.id}><span className="small-label">ОБНАРУЖЕННЫЙ ОТСЕК</span><h4>{room.title}</h4><p>{room.description}</p></article>)}
        </div>

        <div className="shelter-discovery">
          <div><span className="small-label">СПЕЦКАРТА / ПЕРВООТКРЫВАТЕЛЬ</span><h3>За одной из стен что-то есть…</h3><p>Кто-то из выживших находит скрытый проход и открывает ещё одну комнату. Она добавляется сверх первоначального количества и не заменяет уже найденные помещения.</p></div>
          <div className="discovery-controls"><input value={explorerName} onChange={(event) => setExplorerName(event.target.value)} placeholder="Имя первооткрывателя" aria-label="Имя первооткрывателя"/><button className="primary" onClick={discoverRoom} disabled={Boolean(discovery)}>✳ {discovery ? "Комната уже открыта" : "Применить спецкарту"}</button></div>
          {discovery && <div className="discovery-result"><span className="small-label">НОВОЕ ПОМЕЩЕНИЕ / ДОБАВЛЕНО СВЕРХ ЛИМИТА</span><h4>{discovery.room.title}</h4><p>{discovery.story}</p><p>{discovery.room.description}</p></div>}
        </div>

        <div className="shelter-subhead"><div><span className="small-label">НЕИЗВЕСТНЫЕ ПЕРЕМЕННЫЕ</span><h3>Факторы бункера</h3><p>Мелочи, которые могут спасти группу или превратить убежище в ловушку.</p></div></div>
        <div className="shelter-factors">
          {shelter.factors.map((factor, index) => <article className={`shelter-factor impact-${factor.impact}`} key={factor.id}><span>{String(index + 1).padStart(2, "0")}</span><p>{factor.text}</p><small>{factor.impact === "positive" ? "ПРЕИМУЩЕСТВО" : factor.impact === "negative" ? "УГРОЗА" : "ОСОБЕННОСТЬ"}</small></article>)}
        </div>
      </section>
      <footer className="page-foot"><span>КАЖДАЯ КАТАСТРОФА — НОВЫЕ ПРАВИЛА ВЫЖИВАНИЯ.</span><span>© SHELTER SONARA</span></footer>
    </main>
  );
}

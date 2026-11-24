"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { generateCharacter } from "@/features/characters/character-generator";
import type { CharacterCard } from "@/features/characters/character-schema";
import { CHARACTER_PACKS, type CharacterPackId } from "../../../Texts";

type Player = { id: string; name: string; character?: CharacterCard; alive: boolean };
type GameSettings = { packs: CharacterPackId[]; turnOrder: string[]; maxPlayers: number; revealOrder: string[] };
type Room = {
  code: string; hostId: string; hostName: string; players: Player[]; settings: GameSettings;
  status: "lobby" | "playing" | "finished"; revealedCount: number; voteIndex: number;
  votes: Record<string, string>; runoff: string[] | null; log: string[];
};
const STORAGE = "shelter-sonara-room:";
const CATEGORIES: { key: keyof CharacterCard; label: string }[] = [
  { key: "age", label: "Возраст" }, { key: "sex", label: "Пол" }, { key: "profession", label: "Профессия" },
  { key: "experienceMonths", label: "Опыт работы" }, { key: "educationType", label: "Образование" },
  { key: "temperament", label: "Темперамент" }, { key: "bodyAndHeight", label: "Внешность" },
  { key: "health", label: "Здоровье" }, { key: "hobbies", label: "Хобби" }, { key: "phobias", label: "Фобии" },
  { key: "inventory", label: "Инвентарь" }, { key: "facts", label: "Факты" }, { key: "habits", label: "Интересные факты" },
  { key: "motives", label: "Мотивы" }, { key: "maritalStatus", label: "Семейное положение" },
  { key: "specialCards", label: "Спецкарты" },
];
const randomId = () => Math.random().toString(36).slice(2, 10);
const makeCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const shuffle = <T,>(items: T[]) => [...items].sort(() => Math.random() - 0.5);
const asText = (v: unknown, key: keyof CharacterCard) => {
  if (key === "experienceMonths" && typeof v === "number") return v === 0 ? "Без опыта" : `${Math.floor(v / 12)} г. ${v % 12 ? (v % 12) + " мес." : ""}`.trim();
  if (key === "sex") return v === "male" ? "Мужской" : v === "female" ? "Женский" : "Другой";
  if (key === "specialCards" && Array.isArray(v)) return v.map((card) => `${card.name}: ${card.description}`).join(" · ");
  if (Array.isArray(v)) return v.join(" · ");
  return String(v ?? "—");
};
const survivorsTarget = (n: number) => Math.max(2, Math.floor(n / 2));
const nextReveal = (count: number) => count === 3 ? 2 : 1;

export default function GameClient({ mode, code: routeCode = "" }: { mode: "create" | "join"; code?: string }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [playerName, setPlayerName] = useState("");
  const [hostName, setHostName] = useState("");
  const [roomCode, setRoomCode] = useState(routeCode.toUpperCase());
  const [notice, setNotice] = useState("");
  const [localPlayerId, setLocalPlayerId] = useState("");
  const [selectedVote, setSelectedVote] = useState("");
  const [activeVoterId, setActiveVoterId] = useState("");
  const [loading, setLoading] = useState(true);
  const isHost = !!room && room.hostId === localPlayerId;
  const shareUrl = room ? `https://shelter-sonara.vercel.app/code/${room.code}` : "";

  useEffect(() => {
    setLoading(false);
    if (mode === "join" && routeCode) setRoomCode(routeCode.toUpperCase());
  }, [mode, routeCode]);

  useEffect(() => {
    if (!room) return;
    localStorage.setItem(STORAGE + room.code, JSON.stringify(room));
  }, [room]);

  const alive = room?.players.filter(p => p.alive) ?? [];
  const orderedCategories = useMemo(() => { if (!room) return CATEGORIES; const byKey = new Map(CATEGORIES.map(c => [String(c.key), c])); return room.settings.revealOrder.map(key => byKey.get(key)).filter((c): c is typeof CATEGORIES[number] => !!c); }, [room]);

  function createRoom() {
    const name = hostName.trim();
    if (!name) { setNotice("Введи имя ведущего."); return; }
    const id = randomId(), code = makeCode();
    const packs = Object.keys(CHARACTER_PACKS) as CharacterPackId[];
    const next: Room = {
      code, hostId: id, hostName: name,
      players: [{ id, name, alive: true }],
      settings: { packs: ["basic"], turnOrder: [], maxPlayers: 12, revealOrder: shuffle(CATEGORIES.map(c => String(c.key))) },
      status: "lobby", revealedCount: 0, voteIndex: 0, votes: {}, runoff: null, log: ["Комната создана. Ожидание игроков."],
    };
    setLocalPlayerId(id); sessionStorage.setItem("shelter-sonara-player-id", id); sessionStorage.setItem("shelter-sonara-active-code", code); setRoom(next); setNotice(""); setRoomCode(code);
    void packs;
  }

  function joinRoom() {
    const code = roomCode.trim().toUpperCase(), name = playerName.trim();
    if (!code || !name) { setNotice("Введи код комнаты и своё имя."); return; }
    const raw = localStorage.getItem(STORAGE + code);
    if (!raw) { setNotice("Комната не найдена в этом браузере. Сейчас комнаты доступны только в локальном прототипе."); return; }
    try {
      const found = JSON.parse(raw) as Room;
      if (found.status !== "lobby") { setNotice("Эта партия уже началась."); return; }
      if (found.players.length >= found.settings.maxPlayers) { setNotice("Комната заполнена."); return; }
      if (found.players.some(p => p.name.toLowerCase() === name.toLowerCase())) { setNotice("Это имя уже занято."); return; }
      const id = randomId();
      found.players.push({ id, name, alive: true });
      found.log.push(`${name} присоединился к комнате.`);
      setLocalPlayerId(id); sessionStorage.setItem("shelter-sonara-player-id", id); sessionStorage.setItem("shelter-sonara-active-code", code); setRoom(found); setNotice("");
    } catch { setNotice("Не удалось прочитать данные комнаты."); }
  }

  function updateSettings(patch: Partial<GameSettings>) {
    if (!room || !isHost || room.status !== "lobby") return;
    setRoom({ ...room, settings: { ...room.settings, ...patch } });
  }
  function startGame() {
    if (!room || !isHost || room.players.length < 2) { setNotice("Для начала нужно минимум два игрока."); return; }
    const manualOrder = room.settings.turnOrder.filter(id => room.players.some(p => p.id === id));
    const order = manualOrder.length ? [...manualOrder, ...room.players.filter(p => !manualOrder.includes(p.id)).map(p => p.id)] : shuffle(room.players.map(p => p.id));
    const players = room.players.map(p => ({ ...p, character: generateCharacter(room.settings.packs), alive: true }));
    const orderedPlayers: Player[] = order.flatMap(id => { const found = players.find(p => p.id === id); return found ? [found] : []; });
    setRoom({ ...room, players: orderedPlayers, status: room.players.length <= survivorsTarget(room.players.length) ? "finished" : "playing", revealedCount: 3, votes: {}, runoff: null, voteIndex: 0, log: [...room.log, room.players.length <= survivorsTarget(room.players.length) ? "Игроков уже не больше целевого состава. Партия завершена без изгнаний." : "Партия началась. Открыты первые три характеристики."] });
  }
  function castVote() {
    if (!room || !selectedVote || !localPlayerId || room.status !== "playing") return;
    if (!alive.some(p => p.id === localPlayerId)) { setNotice("Выбывший игрок не может голосовать."); return; }
    if (room.runoff && !room.runoff.includes(selectedVote)) return;
    if (selectedVote === localPlayerId) { setNotice("Нельзя голосовать за себя."); return; }
    setRoom({ ...room, votes: { ...room.votes, [localPlayerId]: selectedVote } });
    setSelectedVote(""); setNotice("Голос записан на этом устройстве. В локальном прототипе голоса с других устройств не синхронизируются.");
  }
  function resolveVote() {
    if (!room || !isHost) return;
    if (Object.keys(room.votes).length < alive.length) {
      setNotice(`Ждём голоса: ${Object.keys(room.votes).length} из ${alive.length}. Временного лимита нет.`);
      return;
    }
    const tally: Record<string, number> = {};
    Object.values(room.votes).forEach(id => { tally[id] = (tally[id] ?? 0) + 1; });
    const entries = Object.entries(tally);
    if (!entries.length) { setNotice("Пока нет голосов."); return; }
    const max = Math.max(...entries.map(([, n]) => n));
    const leaders = entries.filter(([, n]) => n === max).map(([id]) => id);
    if (leaders.length > 1 && (!room.runoff || leaders.some(id => !room.runoff!.includes(id)))) {
      setRoom({ ...room, runoff: leaders, votes: {}, log: [...room.log, "Ничья. Назначено повторное голосование между лидерами."] });
      setNotice("Ничья: проведите повторное голосование между игроками с равным числом голосов.");
      return;
    }
    if (leaders.length > 1) { setNotice("Повторное голосование снова завершилось ничьей. Проведите ещё один тур между этими игроками."); setRoom({ ...room, votes: {} }); return; }
    const eliminatedId = leaders[0];
    const eliminated = room.players.find(p => p.id === eliminatedId);
    if (!eliminated) return;
    const players = room.players.map(p => p.id === eliminatedId ? { ...p, alive: false } : p);
    const remaining = players.filter(p => p.alive).length;
    const target = survivorsTarget(room.players.length);
    const log = [...room.log, `${eliminated.name} изгнан. Все его характеристики раскрыты.`];
    if (remaining <= target) {
      setRoom({ ...room, players, status: "finished", votes: {}, runoff: null, log: [...log, "Партия завершена. Состав убежища определён."] });
    } else {
      const add = nextReveal(room.revealedCount);
      setRoom({ ...room, players, votes: {}, runoff: null, voteIndex: room.voteIndex + 1, revealedCount: Math.min(CATEGORIES.length, room.revealedCount + add), log: [...log, `Открыто ещё ${add} ${add === 1 ? "характеристика" : "характеристики"}.`] });
    }
    setNotice("");
  }
  function resetVotes() { if (room && isHost) setRoom({ ...room, votes: {} }); }

  if (loading) return <main className="game-shell">Загрузка…</main>;
  if (!room) return (
    <main className="game-shell">
      <header className="game-header"><Link href="/" className="brand"><span className="brand-mark">S</span><span>SHELTER <b>SONARA</b></span></Link><Link href="/" className="game-back">На главную</Link></header>
      <section className="game-hero"><span className="small-label">МУЛЬТИПЛЕЕР / ЛОКАЛЬНЫЙ ПРОТОТИП</span><h1>{mode === "create" ? <>Создание<br/><em>комнаты</em></> : <>Вход в<br/><em>убежище</em></>}</h1><p>Соберите игроков, настройте правила и начните партию. Сетевую синхронизацию подключим отдельным этапом.</p></section>
      <section className="game-panel game-entry">
        {mode === "create" ? <><label>Имя ведущего<input value={hostName} onChange={e => setHostName(e.target.value)} placeholder="Например, Алексей" maxLength={24}/></label><button className="primary" onClick={createRoom}>Создать комнату</button></> :
        <><label>Код комнаты<input value={roomCode} onChange={e => setRoomCode(e.target.value.toUpperCase())} placeholder="A1B2C3" maxLength={6}/></label><label>Твоё имя<input value={playerName} onChange={e => setPlayerName(e.target.value)} placeholder="Как тебя называть?" maxLength={24}/></label><button className="primary" onClick={joinRoom}>Войти в комнату</button></>}
        {notice && <p className="game-notice">{notice}</p>}
        {mode === "join" && <p className="game-muted">Вход по QR-коду откроет эту же страницу с уже заполненным кодом.</p>}
        {mode === "create" ? <Link className="game-back" href="/join">У меня есть код комнаты →</Link> : <Link className="game-back" href="/play">Создать свою комнату →</Link>}
      </section>
    </main>
  );

  return (
    <main className="game-shell">
      <header className="game-header"><Link href="/" className="brand"><span className="brand-mark">S</span><span>SHELTER <b>SONARA</b></span></Link><span className="room-code-label">КОМНАТА <b>{room.code}</b></span></header>
      <section className="game-room-title"><div><span className="small-label">{room.status === "lobby" ? "ЛОББИ / ОЖИДАНИЕ" : room.status === "playing" ? "ПАРТИЯ / В ПРОЦЕССЕ" : "ПАРТИЯ / ЗАВЕРШЕНА"}</span><h1>{room.status === "lobby" ? "Сбор группы" : room.status === "playing" ? "Бункер" : "Итоги партии"}</h1><p>Ведущий: {room.hostName} · Игроков: {room.players.length}/12</p></div></section>
      {room.status === "lobby" && <>
        <section className="game-panel">
          <div className="game-panel-head"><div><span className="small-label">ПРИГЛАШЕНИЕ</span><h2>Подключение игроков</h2></div><span className="room-code-large">{room.code}</span></div>
          <div className="invite-row"><div><b>Ссылка для входа</b><span>{shareUrl || `/code/${room.code}`}</span></div><button className="secondary" onClick={() => navigator.clipboard?.writeText(shareUrl)}>Копировать</button></div>
          <div className="qr-placeholder"><img alt="QR-код комнаты" src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(shareUrl || `https://shelter-sonara.vercel.app/code/${room.code}`)}`}/><span>Отсканируй, чтобы открыть страницу входа</span></div>
          <div className="player-list">{room.players.map((p,i)=><div className="player-row" key={p.id}><span className="player-number">{String(i+1).padStart(2,"0")}</span><b>{p.name}</b><span>{p.id === room.hostId ? "ВЕДУЩИЙ" : "В КОМНАТЕ"}</span>{isHost && p.id !== room.hostId && <button onClick={()=>setRoom({...room,players:room.players.filter(x=>x.id!==p.id)})}>Убрать</button>}</div>)}</div>
        </section>
        {isHost && <section className="game-panel">
          <div className="game-panel-head"><div><span className="small-label">ПАРАМЕТРЫ ПАРТИИ</span><h2>Настройки ведущего</h2></div></div>
          <div className="settings-block"><h3>Паки характеристик</h3><p>Всё, что не выбрано вручную, будет определено случайно.</p><div className="game-pack-grid">{Object.values(CHARACTER_PACKS).map(pack=><label className="game-check" key={pack.id}><input type="checkbox" checked={room.settings.packs.includes(pack.id as CharacterPackId)} onChange={e=>{const next=e.target.checked?[...room.settings.packs,pack.id as CharacterPackId]:room.settings.packs.filter(x=>x!==pack.id);if(next.length)updateSettings({packs:next});}}/><span><b>{pack.name}</b><small>{pack.description}</small></span></label>)}</div></div>
          <div className="settings-block"><h3>Порядок ходов</h3><p>Можно перетасовать список кнопками вверх/вниз. Порядок голосования не ограничивается.</p><div className="player-list">{room.players.map((p,i)=><div className="player-row" key={p.id}><span className="player-number">{i+1}</span><b>{p.name}</b><button disabled={i===0} onClick={()=>{const a=[...room.players];[a[i-1],a[i]]=[a[i],a[i-1]];setRoom({...room,players:a,settings:{...room.settings,turnOrder:a.map(x=>x.id)}})}}>↑</button><button disabled={i===room.players.length-1} onClick={()=>{const a=[...room.players];[a[i+1],a[i]]=[a[i],a[i+1]];setRoom({...room,players:a,settings:{...room.settings,turnOrder:a.map(x=>x.id)}})}}>↓</button></div>)}</div></div>
          <div className="settings-block"><h3>Порядок раскрытия характеристик</h3><p>По умолчанию порядок перемешивается случайно. Ведущий может вручную переставить пункты до начала партии.</p><div className="player-list">{room.settings.revealOrder.map((key,i)=>{const category=CATEGORIES.find(c=>String(c.key)===key);return <div className="player-row" key={key}><span className="player-number">{String(i+1).padStart(2,"0")}</span><b>{category?.label ?? key}</b><button disabled={i===0} onClick={()=>{const a=[...room.settings.revealOrder];[a[i-1],a[i]]=[a[i],a[i-1]];updateSettings({revealOrder:a})}}>↑</button><button disabled={i===room.settings.revealOrder.length-1} onClick={()=>{const a=[...room.settings.revealOrder];[a[i+1],a[i]]=[a[i],a[i+1]];updateSettings({revealOrder:a})}}>↓</button></div>})}</div></div>
          <div className="settings-block"><h3>Автоматические параметры</h3><p>Случайный порядок раскрытия характеристик; случайные карточки персонажей из включённых паков. Дополнительные правила добавим в следующих итерациях.</p></div>
          <button className="primary" onClick={startGame} disabled={room.players.length<2}>Начать партию</button>
        </section>}
      </>}
      {room.status !== "lobby" && <>
        <section className="game-panel game-status-bar"><div><span className="small-label">ОСТАЛОСЬ ИГРОКОВ</span><strong>{alive.length}</strong></div><div><span className="small-label">ЦЕЛЬ ВЫЖИВШИХ</span><strong>{survivorsTarget(room.players.length)}</strong></div><div><span className="small-label">ОТКРЫТО ХАРАКТЕРИСТИК</span><strong>{room.revealedCount}</strong></div></section>
        {room.status === "playing" && <section className="game-panel">
          <div className="game-panel-head"><div><span className="small-label">ЭТАП {room.voteIndex+1}</span><h2>{room.runoff ? "Повторное голосование" : "Обсуждение и голосование"}</h2></div><span className="room-code-large">{Object.keys(room.votes).length}/{alive.length}</span></div>
          <p className="game-muted">{room.runoff ? "Голосовать можно только между игроками с равным числом голосов." : "Время и порядок голосования не ограничены. Каждый выживший выбирает одного кандидата."}</p>
          <div className="vote-grid">{alive.filter(p=>p.id!==(isHost && activeVoterId ? activeVoterId : localPlayerId) && (!room.runoff || room.runoff.includes(p.id))).map(p=><button className={selectedVote===p.id?"vote-choice selected":"vote-choice"} key={p.id} onClick={()=>setSelectedVote(p.id)}><b>{p.name}</b><span>{room.votes[p.id] ? "Голос получен" : "Кандидат"}</span></button>)}</div>
          <button className="primary" onClick={castVote} disabled={!selectedVote}>Подтвердить голос</button>
          {isHost && <div className="host-actions"><button className="secondary" onClick={resetVotes}>Сбросить голоса</button><button className="primary" onClick={resolveVote}>Подвести итоги голосования</button></div>}
          {notice && <p className="game-notice">{notice}</p>}
        </section>}
        <section className="game-panel">
          <div className="game-panel-head"><div><span className="small-label">ОБЩАЯ ТАБЛИЦА</span><h2>Карты игроков</h2></div><span className="game-muted">Нажми на ячейку, чтобы открыть её</span></div>
          <div className="game-table-wrap"><table className="game-table"><thead><tr><th>Характеристика</th>{room.players.map(p=><th key={p.id} className={!p.alive?"is-out":""}>{p.name}{!p.alive&&<small>ИЗГНАН</small>}</th>)}</tr></thead><tbody>{orderedCategories.map((cat,index)=><tr key={cat.key}><th>{cat.label}</th>{room.players.map(p=>{const revealed=room.settings.revealOrder.indexOf(String(cat.key))<room.revealedCount||!p.alive;const value=p.character?asText(p.character[cat.key],cat.key):"—";return <td key={p.id} className={!p.alive?"is-out":revealed?"is-open":"is-closed"}>{revealed?value:"Скрыто"}</td>})}</tr>)}</tbody></table></div>
          {room.status==="finished"&&<div className="winner-note"><span className="small-label">СОСТАВ УБЕЖИЩА</span><h3>{alive.map(p=>p.name).join(", ")}</h3><p>Партия завершена. Все карты изгнанных игроков открыты.</p></div>}
        </section>
        <section className="game-panel"><div className="game-panel-head"><div><span className="small-label">ЖУРНАЛ</span><h2>Ход партии</h2></div></div><div className="game-log">{room.log.slice().reverse().map((line,i)=><p key={i}>{line}</p>)}</div></section>
      </>}
      {notice && room.status==="lobby" && <p className="game-notice">{notice}</p>}
      <footer className="game-footer">SHELTER SONARA · ЛОКАЛЬНЫЙ ПРОТОТИП · ОНЛАЙН-СИНХРОНИЗАЦИЯ ЕЩЁ НЕ ПОДКЛЮЧЕНА</footer>
    </main>
  );
}

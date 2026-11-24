"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { generateCharacter } from "@/features/characters/character-generator";
import type { CharacterCard } from "@/features/characters/character-schema";
import { CHARACTER_PACKS, type CharacterPackId } from "../../../Texts";
import { ensureAnonymousSession } from "@/lib/supabase/client";
import { createOnlineRoom, joinOnlineRoom, loadOnlineRoom, saveOnlineLobby, subscribeOnlineRoom } from "@/features/game/supabase-room";

type Player = { id: string; name: string; character?: CharacterCard; alive: boolean };
type GameSettings = { packs: CharacterPackId[]; turnOrder: string[]; maxPlayers: number; roomPassword?: string };
type Room = {
  code: string; hostId: string; hostName: string; players: Player[]; settings: GameSettings;
  status: "lobby" | "playing" | "finished"; revealLimit: number; revealedCards: Record<string, string[]>; voteIndex: number;
  votes: Record<string, string>; runoff: string[] | null; log: string[];
};
const STORAGE = "shelter-sonara-room:";
const CATEGORIES: { key: keyof CharacterCard; label: string }[] = [
  { key: "age", label: "Возраст" }, { key: "sex", label: "Пол" }, { key: "profession", label: "Профессия" },
  { key: "experienceMonths", label: "Опыт работы" }, { key: "educationType", label: "Образование" },
  { key: "temperament", label: "Темперамент" }, { key: "bodyAndHeight", label: "Внешность" },
  { key: "health", label: "Здоровье" }, { key: "hobbies", label: "Хобби" }, { key: "phobias", label: "Фобии" },
  { key: "inventory", label: "Инвентарь" }, { key: "facts", label: "Интересные факты" },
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
const survivorsTarget = (n: number) => n === 2 ? 1 : Math.min(12, Math.max(2, Math.floor(n / 2)));
const nextReveal = (voteIndex: number) => voteIndex === 0 ? 2 : 1;

export default function GameClient({ mode, code: routeCode = "" }: { mode: "create" | "join"; code?: string }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [playerName, setPlayerName] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const [roomPasswordDraft, setRoomPasswordDraft] = useState("");
  const [hostName, setHostName] = useState("");
  const [roomCode, setRoomCode] = useState(routeCode.toUpperCase());
  const [notice, setNotice] = useState("");
  const [localPlayerId, setLocalPlayerId] = useState("");
  const [selectedVote, setSelectedVote] = useState("");
  const [activeVoterId, setActiveVoterId] = useState("");
  const [loading, setLoading] = useState(true);
  const [qrOpen, setQrOpen] = useState(false);
  const isHost = !!room && room.hostId === localPlayerId;
  const shareUrl = room ? `https://shelter-sonara.vercel.app/code/${room.code}` : "";

  useEffect(() => {
    let cancelled = false;
    if (mode === "join" && routeCode) setRoomCode(routeCode.toUpperCase());
    const restore = async () => {
      try {
        const { user } = await ensureAnonymousSession();
        const activeCode = sessionStorage.getItem("shelter-sonara-active-code");
        if (activeCode && (!routeCode || activeCode === routeCode.toUpperCase())) {
          const { room: row, players } = await loadOnlineRoom(activeCode);
          const state = row.state as unknown as Room;
          if (!cancelled) {
            setLocalPlayerId(user.id);
            setRoom({
              ...state,
              code: row.code,
              hostId: row.host_user_id,
              hostName: row.host_name,
              status: row.status,
              settings: { ...state.settings, ...(row.settings as GameSettings) },
              players: players.map(p => ({ id: p.user_id, name: p.display_name, alive: p.is_alive })),
            });
          }
        }
      } catch {
        // A missing or expired room should not block joining another room.
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void restore();
    return () => { cancelled = true; };
  }, [mode, routeCode]);

  useEffect(() => {
    if (!room) return;
    localStorage.setItem(STORAGE + room.code, JSON.stringify(room));
  }, [room]);

  useEffect(() => {
    if (!room || room.status !== "lobby" || room.hostId !== localPlayerId) return;
    const publicState = { ...room, players: room.players.map(({ character: _character, ...player }) => player) };
    void saveOnlineLobby(room.code, room.settings as unknown as Record<string, unknown>, publicState as unknown as Record<string, unknown>)
      .catch(error => setNotice(error instanceof Error ? error.message : "Не удалось синхронизировать комнату."));
  }, [room, localPlayerId]);

  useEffect(() => {
    if (!room) return;
    return subscribeOnlineRoom(room.code, () => {
      void loadOnlineRoom(room.code).then(({ room: row, players }) => {
        setRoom(current => {
          if (!current || current.code !== row.code) return current;
          const state = row.state as unknown as Room;
          const next: Room = {
            ...state, code: row.code, hostId: row.host_user_id, hostName: row.host_name, status: row.status,
            settings: { ...state.settings, ...(row.settings as GameSettings) },
            players: players.map(p => ({ id: p.user_id, name: p.display_name, alive: p.is_alive })),
          };
          return JSON.stringify(current) === JSON.stringify(next) ? current : next;
        });
      }).catch(error => setNotice(error instanceof Error ? error.message : "Потеряно соединение с комнатой."));
    });
  }, [room?.code]);

  const alive = room?.players.filter(p => p.alive) ?? [];
  

  async function createRoom() {
    const name = hostName.trim();
    if (!name) { setNotice("Введи имя ведущего."); return; }
    const code = makeCode();
    try {
      const { user } = await ensureAnonymousSession();
      const id = user.id;
      const next: Room = {
        code, hostId: id, hostName: name,
        players: [{ id, name, alive: true }],
        settings: { packs: ["basic"], turnOrder: [], maxPlayers: 20 },
        status: "lobby", revealLimit: 3, revealedCards: {}, voteIndex: 0, votes: {}, runoff: null,
        log: ["Комната создана. Ожидание игроков."],
      };
      await createOnlineRoom({
        code, name,
        settings: next.settings as unknown as Record<string, unknown>,
        state: next as unknown as Record<string, unknown>,
      });
      setLocalPlayerId(id);
      sessionStorage.setItem("shelter-sonara-player-id", id);
      sessionStorage.setItem("shelter-sonara-active-code", code);
      setRoom(next);
      setRoomPasswordDraft("");
      setNotice("");
      setRoomCode(code);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось создать комнату в Supabase.");
    }
  }

  async function joinRoom() {
    const code = roomCode.trim().toUpperCase(), name = playerName.trim();
    if (!code || !name) { setNotice("Введи код комнаты и своё имя."); return; }
    try {
      const { userId } = await joinOnlineRoom({ code, name, password: joinPassword });
      const { room: row, players } = await loadOnlineRoom(code);
      const state = row.state as unknown as Room;
      const restored: Room = {
        ...state, code: row.code, hostId: row.host_user_id, hostName: row.host_name, status: row.status,
        settings: { ...state.settings, ...(row.settings as GameSettings) },
        players: players.map(p => ({ id: p.user_id, name: p.display_name, alive: p.is_alive })),
      };
      setLocalPlayerId(userId);
      sessionStorage.setItem("shelter-sonara-player-id", userId);
      sessionStorage.setItem("shelter-sonara-active-code", code);
      setRoom(restored);
      setNotice("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось подключиться к комнате.");
    }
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
    setRoom({ ...room, players: orderedPlayers, status: room.players.length <= survivorsTarget(room.players.length) ? "finished" : "playing", revealLimit: 3, revealedCards: Object.fromEntries(players.map(p => [p.id, []])), votes: {}, runoff: null, voteIndex: 0, log: [...room.log, room.players.length <= survivorsTarget(room.players.length) ? "Игроков уже не больше целевого состава. Партия завершена без изгнаний." : "Партия началась. Каждый игрок может самостоятельно открыть до трёх характеристик своей карты."] });
  }
  function revealCard(playerId: string, categoryKey: string) {
    if (!room || room.status !== "playing") return;
    if (playerId !== localPlayerId) return;
    const player = room.players.find(p => p.id === playerId);
    if (!player || !player.alive) return;
    const current = room.revealedCards[playerId] ?? [];
    if (current.includes(categoryKey)) return;
    if (current.length >= room.revealLimit) {
      setNotice(`На этом этапе можно открыть не больше ${room.revealLimit} характеристик. Дождитесь следующего голосования.`);
      return;
    }
    setRoom({ ...room, revealedCards: { ...room.revealedCards, [playerId]: [...current, categoryKey] }, log: [...room.log, `${player.name} открыл характеристику «${CATEGORIES.find(c => String(c.key) === categoryKey)?.label ?? categoryKey}».`] });
    setNotice("");
  }

  function castVote() {
    if (!room || !selectedVote || !localPlayerId || room.status !== "playing") return;
    const voterId = isHost && activeVoterId ? activeVoterId : localPlayerId;
    if (!alive.some(p => p.id === voterId)) { setNotice("Выбывший игрок не может голосовать."); return; }
    if (room.votes[voterId]) { setNotice("Этот игрок уже проголосовал. Сбрось голоса, чтобы изменить выбор."); return; }
    if (room.runoff && !room.runoff.includes(selectedVote)) return;
    setRoom({ ...room, votes: { ...room.votes, [voterId]: selectedVote } });
    setSelectedVote(""); setNotice("Голос записан. Можно голосовать за себя. В локальном прототипе данные не синхронизируются между устройствами.");
  }
  function resolveVote() {
    if (!room || !isHost) return;
    const submittedVotes = alive.filter(p => Object.prototype.hasOwnProperty.call(room.votes, p.id)).length;
    if (submittedVotes < alive.length) {
      setNotice(`Ждём голоса: ${submittedVotes} из ${alive.length}. Временного лимита нет.`);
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
      const add = nextReveal(room.voteIndex);
      setRoom({ ...room, players, votes: {}, runoff: null, voteIndex: room.voteIndex + 1, revealLimit: Math.min(CATEGORIES.length, room.revealLimit + add), log: [...log, `Каждый игрок может открыть ещё ${add} ${add === 1 ? "характеристику" : "характеристики"} на следующем этапе.`] });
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
        <><label>Код комнаты<input value={roomCode} onChange={e => setRoomCode(e.target.value.toUpperCase())} placeholder="A1B2C3" maxLength={6}/></label><label>Твоё имя<input value={playerName} onChange={e => setPlayerName(e.target.value)} placeholder="Как тебя называть?" maxLength={24}/></label><label>Пароль комнаты (если установлен)<input value={joinPassword} onChange={e => setJoinPassword(e.target.value.replace(/\D/g, "").slice(0,4))} placeholder="4 цифры" inputMode="numeric" maxLength={4}/></label><button className="primary" onClick={joinRoom}>Войти в комнату</button></>}
        {notice && <p className="game-notice">{notice}</p>}
        {mode === "join" && <p className="game-muted">Вход по QR-коду откроет эту же страницу с уже заполненным кодом.</p>}
        {mode === "create" ? <Link className="game-back" href="/join">У меня есть код комнаты →</Link> : <Link className="game-back" href="/play">Создать свою комнату →</Link>}
      </section>
    </main>
  );

  return (
    <main className="game-shell">
      <header className="game-header"><Link href="/" className="brand"><span className="brand-mark">S</span><span>SHELTER <b>SONARA</b></span></Link><span className="room-code-label">КОМНАТА <b>{room.code}</b></span></header>
      <section className="game-room-title"><div><span className="small-label">{room.status === "lobby" ? "ЛОББИ / ОЖИДАНИЕ" : room.status === "playing" ? "ПАРТИЯ / В ПРОЦЕССЕ" : "ПАРТИЯ / ЗАВЕРШЕНА"}</span><h1>{room.status === "lobby" ? "Сбор группы" : room.status === "playing" ? "Бункер" : "Итоги партии"}</h1><p>Ведущий: {room.hostName} · Игроков: {room.players.length}/20</p></div></section>
      {room.status === "lobby" && <>
        <section className="game-panel">
          <div className="game-panel-head"><div><span className="small-label">ПРИГЛАШЕНИЕ</span><h2>Подключение игроков</h2></div><span className="room-code-large">{room.code}</span></div>
          <div className="invite-row"><div><b>Ссылка для входа</b><span>{shareUrl || `/code/${room.code}`}</span></div><button className="secondary" onClick={() => navigator.clipboard?.writeText(shareUrl)}>Копировать</button></div>
          <div className="qr-placeholder"><button className="qr-open-button" onClick={() => setQrOpen(true)} aria-label="Открыть QR-код на весь экран"><img alt="QR-код комнаты" src={`https://api.qrserver.com/v1/create-qr-code/?size=360x360&data=${encodeURIComponent(shareUrl || `https://shelter-sonara.vercel.app/code/${room.code}`)}`}/></button><span>Нажми на QR-код, чтобы увеличить его на весь экран</span></div>
          {qrOpen && <div className="qr-lightbox" role="dialog" aria-modal="true" aria-label="QR-код приглашения" onClick={() => setQrOpen(false)}><button className="qr-lightbox-close" onClick={() => setQrOpen(false)} aria-label="Закрыть">×</button><div className="qr-lightbox-content" onClick={e => e.stopPropagation()}><span className="small-label">ПРИСОЕДИНИТЬСЯ К КОМНАТЕ</span><img alt="QR-код комнаты" src={`https://api.qrserver.com/v1/create-qr-code/?size=900x900&data=${encodeURIComponent(shareUrl)}`}/><strong>{room.code}</strong><p>Отсканируй камерой телефона</p></div></div>}
          <div className="player-list">{room.players.map((p,i)=><div className="player-row" key={p.id}><span className="player-number">{String(i+1).padStart(2,"0")}</span><b>{p.name}</b><span>{p.id === room.hostId ? "ВЕДУЩИЙ" : "В КОМНАТЕ"}</span>{isHost && p.id !== room.hostId && <button onClick={()=>setRoom({...room,players:room.players.filter(x=>x.id!==p.id)})}>Убрать</button>}</div>)}</div>
        </section>
        {isHost && <section className="game-panel">
          <div className="game-panel-head"><div><span className="small-label">ПАРАМЕТРЫ ПАРТИИ</span><h2>Настройки ведущего</h2></div></div>
          <div className="settings-block"><h3>Паки характеристик</h3><p>Всё, что не выбрано вручную, будет определено случайно.</p><div className="game-pack-grid">{Object.values(CHARACTER_PACKS).map(pack=><label className="game-check" key={pack.id}><input type="checkbox" checked={room.settings.packs.includes(pack.id as CharacterPackId)} onChange={e=>{const next=e.target.checked?[...room.settings.packs,pack.id as CharacterPackId]:room.settings.packs.filter(x=>x!==pack.id);if(next.length)updateSettings({packs:next});}}/><span><b>{pack.name}</b><small>{pack.description}</small></span></label>)}</div></div>
          <div className="settings-block"><h3>Порядок ходов</h3><p>Можно перетасовать список кнопками вверх/вниз. Порядок голосования не ограничивается.</p><div className="player-list">{room.players.map((p,i)=><div className="player-row" key={p.id}><span className="player-number">{i+1}</span><b>{p.name}</b><button disabled={i===0} onClick={()=>{const a=[...room.players];[a[i-1],a[i]]=[a[i],a[i-1]];setRoom({...room,players:a,settings:{...room.settings,turnOrder:a.map(x=>x.id)}})}}>↑</button><button disabled={i===room.players.length-1} onClick={()=>{const a=[...room.players];[a[i+1],a[i]]=[a[i],a[i+1]];setRoom({...room,players:a,settings:{...room.settings,turnOrder:a.map(x=>x.id)}})}}>↓</button></div>)}</div></div>
          <div className="settings-block"><h3>Защита комнаты</h3><p>Установи четырёхзначный пароль и/или ограничь количество участников. Без пароля войти сможет любой, у кого есть код или ссылка.</p><label>Пароль комнаты (4 цифры)<input value={roomPasswordDraft} onChange={e=>setRoomPasswordDraft(e.target.value.replace(/\D/g,"").slice(0,4))} onBlur={()=>{if(roomPasswordDraft.length===0||roomPasswordDraft.length===4)updateSettings({roomPassword:roomPasswordDraft});else{setRoomPasswordDraft(room.settings.roomPassword??"");setNotice("Пароль должен содержать ровно 4 цифры или быть пустым.");}}} placeholder="Пусто — вход без пароля" inputMode="numeric" maxLength={4}/></label><label style={{marginTop:14}}>Максимум участников<select value={room.settings.maxPlayers} onChange={e=>{const value=Number(e.target.value);if(value>=room.players.length)updateSettings({maxPlayers:value});else setNotice("Лимит не может быть меньше числа игроков, уже находящихся в комнате.");}}>{Array.from({length:19},(_,i)=>i+2).map(n=><option key={n} value={n}>{n} игроков</option>)}</select></label><p>Сейчас в комнате: {room.players.length}. Лимит нельзя установить ниже текущего количества игроков.</p></div>
          <div className="settings-block"><h3>Автоматические параметры</h3><p>Случайные карточки персонажей из включённых паков. Каждый игрок сам выбирает, какие характеристики своего персонажа раскрыть на текущем этапе.</p></div>
          <button className="primary" onClick={startGame} disabled={room.players.length<2}>Начать партию</button>
        </section>}
      </>}
      {room.status !== "lobby" && <>
        <section className="game-panel game-status-bar"><div><span className="small-label">ОСТАЛОСЬ ИГРОКОВ</span><strong>{alive.length}</strong></div><div><span className="small-label">ЦЕЛЬ ВЫЖИВШИХ</span><strong>{survivorsTarget(room.players.length)}</strong></div><div><span className="small-label">ЛИМИТ ОТКРЫТИЙ</span><strong>{room.revealLimit}</strong></div></section>
        {room.status === "playing" && <section className="game-panel">
          <div className="game-panel-head"><div><span className="small-label">ЭТАП {room.voteIndex+1}</span><h2>{room.runoff ? "Повторное голосование" : "Обсуждение и голосование"}</h2></div><span className="room-code-large">{alive.filter(p => room.votes[p.id]).length}/{alive.length}</span></div>
          <p className="game-muted">{room.runoff ? "Голосовать можно только между игроками с равным числом голосов." : "Время и порядок голосования не ограничены. Каждый выживший выбирает одного кандидата, включая самого себя."}</p>
          <div className="vote-grid">{alive.filter(p=>(!room.runoff || room.runoff.includes(p.id))).map(p=><button className={selectedVote===p.id?"vote-choice selected":"vote-choice"} key={p.id} onClick={()=>setSelectedVote(p.id)}><b>{p.name}</b><span>{room.votes[p.id] ? "Голос получен" : "Кандидат"}</span></button>)}</div>
          {isHost && <label className="test-voter-select">Голос от имени игрока<select value={activeVoterId || localPlayerId} onChange={e=>{setActiveVoterId(e.target.value);setSelectedVote("");}}>{alive.map(p=><option key={p.id} value={p.id}>{p.name}{p.id===localPlayerId?" (ты)":""}</option>)}</select></label>}
          <button className="primary" onClick={castVote} disabled={!selectedVote}>Подтвердить голос</button>
          {isHost && <div className="host-actions"><button className="secondary" onClick={resetVotes}>Сбросить голоса</button><button className="primary" onClick={resolveVote}>Подвести итоги голосования</button></div>}
          {notice && <p className="game-notice">{notice}</p>}
        </section>}
        <section className="game-panel">
          <div className="game-panel-head"><div><span className="small-label">ОБЩАЯ ТАБЛИЦА</span><h2>Карты игроков</h2></div><span className="game-muted">Каждый игрок открывает только собственные характеристики · лимит увеличивается после голосования</span></div>
          <div className="game-table-wrap"><table className="game-table"><thead><tr><th>Характеристика</th>{room.players.map(p=><th key={p.id} className={!p.alive?"is-out":""}>{p.name}{!p.alive&&<small>ИЗГНАН</small>}</th>)}</tr></thead><tbody>{CATEGORIES.map(cat=><tr key={cat.key}><th>{cat.label}</th>{room.players.map(p=>{const revealed=!p.alive||(room.revealedCards[p.id]??[]).includes(String(cat.key));const value=p.character?asText(p.character[cat.key],cat.key):"—";const canReveal=room.status==="playing"&&p.alive&&!revealed&&p.id===localPlayerId;return <td key={p.id} className={!p.alive?"is-out":revealed?"is-open":"is-closed"}>{revealed?value:canReveal?<button className="reveal-cell-button" onClick={()=>revealCard(p.id,String(cat.key))}>+ Раскрыть</button>:"Скрыто"}</td>})}</tr>)}</tbody></table></div>
          {room.status==="finished"&&<div className="winner-note"><span className="small-label">СОСТАВ УБЕЖИЩА</span><h3>{alive.map(p=>p.name).join(", ")}</h3><p>Партия завершена. Все карты изгнанных игроков открыты.</p></div>}
        </section>
        <section className="game-panel"><div className="game-panel-head"><div><span className="small-label">ЖУРНАЛ</span><h2>Ход партии</h2></div></div><div className="game-log">{room.log.slice().reverse().map((line,i)=><p key={i}>{line}</p>)}</div></section>
      </>}
      {notice && room.status==="lobby" && <p className="game-notice">{notice}</p>}
      <footer className="game-footer">SHELTER SONARA · ЛОКАЛЬНЫЙ ПРОТОТИП · ОНЛАЙН-СИНХРОНИЗАЦИЯ ЕЩЁ НЕ ПОДКЛЮЧЕНА</footer>
    </main>
  );
}

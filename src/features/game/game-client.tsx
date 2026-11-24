"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { generateCharacter } from "@/features/characters/character-generator";
import type { CharacterCard } from "@/features/characters/character-schema";
import { CHARACTER_PACKS, type CharacterPackId } from "../../../Texts";
import { CATASTROPHES, type Catastrophe } from "@/features/catastrophes/catastrophes";
import { generateShelter, generateRoomDiscoveryStory, type ShelterGeneration, type ExtraRoom, getFoodShortageMonths } from "../../../Texts/Shelter";
import { ensureAnonymousSession } from "@/lib/supabase/client";
import {
  createOnlineRoom, joinOnlineRoom, loadOnlineRoom, saveOnlineLobby, subscribeOnlineRoom,
  saveMyGameCharacter, loadMyGameCharacter, revealMyGameCard, castOnlineGameVote,
  getOnlineGameVoteTally, revealEliminatedOnlinePlayer, getOnlineGameVoteProgress,
} from "@/features/game/supabase-room";

type Player = { id: string; name: string; character?: CharacterCard; alive: boolean };
type GameSettings = { packs: CharacterPackId[]; turnOrder: string[]; maxPlayers: number; roomPassword?: string };
type Room = {
  code: string; hostId: string; hostName: string; players: Player[]; settings: GameSettings;
  status: "lobby" | "playing" | "finished"; revealLimit: number; revealedCards: Record<string, string[]>; voteIndex: number;
  votes: Record<string, string>; runoff: string[] | null; log: string[];
  phase?: "briefing" | "discussion" | "voting";
  catastrophe?: Catastrophe;
  shelter?: ShelterGeneration;
  revealedValues?: Record<string, Record<string, unknown>>;
  discoveredRooms?: ExtraRoom[];
  roomDiscoveryStories?: string[];
};
const STORAGE = "shelter-sonara-room:";
const CATEGORIES: { key: keyof CharacterCard; label: string }[] = [
  { key: "age", label: "Возраст" }, { key: "sex", label: "Пол" }, { key: "profession", label: "Профессия" },
  { key: "experienceMonths", label: "Опыт работы" }, { key: "educationType", label: "Тип образования" },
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

function mergeRoomPlayers(
  statePlayers: Player[] | undefined,
  databasePlayers: { user_id: string; display_name: string; is_alive: boolean; character?: CharacterCard | null }[],
  localPlayerId: string,
  ownCharacter?: CharacterCard | Record<string, unknown> | null,
): Player[] {
  const previous = new Map((statePlayers ?? []).map(player => [player.id, player]));
  const order = new Map((statePlayers ?? []).map((player, index) => [player.id, index]));
  return databasePlayers.map(player => {
    const old = previous.get(player.user_id);
    return {
      ...old,
      id: player.user_id,
      name: player.display_name,
      alive: player.is_alive,
      character: player.character ?? (player.user_id === localPlayerId ? ownCharacter as CharacterCard | null : old?.character) ?? undefined,
    };
  }).sort((a, b) => (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.id) ?? Number.MAX_SAFE_INTEGER));
}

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
  const [voteProgress, setVoteProgress] = useState({ alive: 0, voted: 0, myVoteCast: false });
  const characterInitRef = useRef("");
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
          const { room: row, players, revealedCards } = await loadOnlineRoom(activeCode);
          const state = row.state as unknown as Room;
          const ownCharacter = row.status === "lobby" ? null : await loadMyGameCharacter(activeCode).catch(() => null);
          const revealedValues = revealedCards.reduce((acc, card) => {
            acc[card.user_id] = { ...(acc[card.user_id] ?? {}), [card.category_key]: card.value };
            return acc;
          }, {} as Record<string, Record<string, unknown>>);
          if (!cancelled) {
            setLocalPlayerId(user.id);
            setRoom({
              ...state,
              code: row.code,
              hostId: row.host_user_id,
              hostName: row.host_name,
              status: row.status,
              settings: { ...state.settings, ...(row.settings as GameSettings) },
              players: mergeRoomPlayers(state.players, players, user.id, ownCharacter),
              revealedValues,
              revealedCards: Object.fromEntries(Object.entries(revealedValues).map(([id, values]) => [id, Object.keys(values)])),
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
    if (!room || room.hostId !== localPlayerId) return;
    const publicState = {
      ...room,
      votes: {},
      revealedValues: undefined,
      players: room.players.map(({ character: _character, ...player }) => player),
    };
    void saveOnlineLobby(room.code, room.settings as unknown as Record<string, unknown>, publicState as unknown as Record<string, unknown>)
      .catch(error => setNotice(error instanceof Error ? error.message : "Не удалось синхронизировать комнату."));
  }, [room, localPlayerId]);

  useEffect(() => {
    if (!room) return;
    return subscribeOnlineRoom(room.code, () => {
      void Promise.all([loadOnlineRoom(room.code), loadMyGameCharacter(room.code).catch(() => null)]).then(([loaded, ownCharacter]) => {
        const { room: row, players, revealedCards } = loaded;
        const revealedValues = revealedCards.reduce((acc, card) => {
          acc[card.user_id] = { ...(acc[card.user_id] ?? {}), [card.category_key]: card.value };
          return acc;
        }, {} as Record<string, Record<string, unknown>>);
        setRoom(current => {
          if (!current || current.code !== row.code) return current;
          const state = row.state as unknown as Room;
          const next: Room = {
            ...state, code: row.code, hostId: row.host_user_id, hostName: row.host_name, status: row.status,
            settings: { ...state.settings, ...(row.settings as GameSettings) },
            players: mergeRoomPlayers(state.players, players, localPlayerId, ownCharacter),
            revealedValues,
            revealedCards: Object.fromEntries(Object.entries(revealedValues).map(([id, values]) => [id, Object.keys(values)])),
          };
          return JSON.stringify(current) === JSON.stringify(next) ? current : next;
        });
        if (row.status === "playing") {
          const round = Number((row.state as Record<string, unknown>).voteIndex ?? 0);
          void getOnlineGameVoteProgress(room.code, round).then(setVoteProgress).catch(() => undefined);
        }
      }).catch(error => setNotice(error instanceof Error ? error.message : "Потеряно соединение с комнатой."));
    });
  }, [room?.code, localPlayerId]);

  const alive = room?.players.filter(p => p.alive) ?? [];

  useEffect(() => {
    if (!room || room.status !== "playing") return;
    let cancelled = false;
    void getOnlineGameVoteProgress(room.code, room.voteIndex)
      .then(progress => { if (!cancelled) setVoteProgress(progress); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [room?.code, room?.status, room?.voteIndex]);

  useEffect(() => {
    if (!room || room.status !== "playing" || !localPlayerId) return;
    const me = room.players.find(player => player.id === localPlayerId);
    if (!me || !me.alive || me.character || characterInitRef.current === room.code) return;
    characterInitRef.current = room.code;
    void (async () => {
      try {
        const existing = await loadMyGameCharacter(room.code);
        const character = existing ?? generateCharacter(room.settings.packs);
        if (!existing) await saveMyGameCharacter(room.code, character as unknown as Record<string, unknown>);
        setRoom(current => current ? {
          ...current,
          players: current.players.map(player => player.id === localPlayerId ? { ...player, character: character as CharacterCard } : player),
        } : current);
      } catch (error) {
        characterInitRef.current = "";
        setNotice(error instanceof Error ? error.message : "Не удалось загрузить личную карту персонажа.");
      }
    })();
  }, [room?.code, room?.status, room?.players.find(player => player.id === localPlayerId)?.character, localPlayerId]);
  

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
        players: mergeRoomPlayers(state.players, players, userId),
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
  async function startGame() {
    if (!room || !isHost || room.players.length < 2) { setNotice("Для начала нужно минимум два игрока."); return; }
    const manualOrder = room.settings.turnOrder.filter(id => room.players.some(p => p.id === id));
    const order = manualOrder.length ? [...manualOrder, ...room.players.filter(p => !manualOrder.includes(p.id)).map(p => p.id)] : shuffle(room.players.map(p => p.id));
    const orderedPlayers: Player[] = order.flatMap(id => {
      const found = room.players.find(p => p.id === id);
      return found ? [{ id: found.id, name: found.name, alive: true }] : [];
    });
    const next: Room = {
      ...room, players: orderedPlayers, status: "playing", phase: "briefing", revealLimit: 3,
      catastrophe: CATASTROPHES[Math.floor(Math.random() * CATASTROPHES.length)],
      shelter: generateShelter(),
      revealedCards: {}, revealedValues: {}, discoveredRooms: [], roomDiscoveryStories: [], votes: {}, runoff: null,
      log: [...room.log, "Партия началась. Игрокам предстоит изучить катастрофу, условия убежища и свои личные карты."],
    };
    const publicState = {
      ...next,
      votes: {},
      revealedValues: undefined,
      players: next.players.map(({ character: _character, ...player }) => player),
    };
    try {
      await saveOnlineLobby(room.code, room.settings as unknown as Record<string, unknown>, publicState as unknown as Record<string, unknown>);
      setRoom(next);
      setNotice("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось запустить онлайн-партию.");
    }
  }
  async function advanceGamePhase(nextPhase: "discussion" | "voting") {
    if (!room || !isHost) return;
    const labels = { discussion: "Началось обсуждение. Игроки могут раскрывать характеристики своих карт.", voting: "Началось голосование. Каждый выживший должен выбрать кандидата." };
    const next: Room = { ...room, phase: nextPhase, log: [...room.log, labels[nextPhase]] };
    const publicState = { ...next, votes: {}, revealedValues: undefined, players: next.players.map(({ character: _character, ...player }) => player) };
    try {
      await saveOnlineLobby(room.code, room.settings as unknown as Record<string, unknown>, publicState as unknown as Record<string, unknown>);
      setRoom(next);
      setNotice("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось переключить этап партии.");
    }
  }

  async function revealCard(playerId: string, categoryKey: string) {
    if (!room || room.status !== "playing" || playerId !== localPlayerId) return;
    const player = room.players.find(p => p.id === playerId);
    if (!player || !player.alive || !player.character) return;
    const alreadyRevealed = room.revealedCards[playerId] ?? [];
    if (alreadyRevealed.includes(categoryKey)) return;
    if (alreadyRevealed.length >= room.revealLimit) { setNotice(`На этом этапе можно раскрыть не более ${room.revealLimit} фактов.`); return; }
    try {
      const value = await revealMyGameCard(room.code, categoryKey);
      setRoom(current => current ? {
        ...current,
        revealedCards: { ...current.revealedCards, [playerId]: [...(current.revealedCards[playerId] ?? []), categoryKey] },
        revealedValues: { ...(current.revealedValues ?? {}), [playerId]: { ...(current.revealedValues?.[playerId] ?? {}), [categoryKey]: value } },
        log: [...current.log, `${player.name} открыл характеристику «${CATEGORIES.find(c => String(c.key) === categoryKey)?.label ?? categoryKey}».`],
      } : current);
      setNotice("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось раскрыть характеристику.");
    }
  }

  async function castVote() {
    if (!room || !selectedVote || !localPlayerId || room.status !== "playing") return;
    if (!alive.some(p => p.id === localPlayerId)) { setNotice("Выбывший игрок не может голосовать."); return; }
    try {
      await castOnlineGameVote(room.code, selectedVote, room.voteIndex);
      setSelectedVote("");
      const progress = await getOnlineGameVoteProgress(room.code, room.voteIndex);
      setVoteProgress(progress);
      setNotice("Голос принят. Выбор других игроков скрыт до подведения итогов.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось записать голос.");
    }
  }
  async function resolveVote() {
    if (!room || !isHost) return;
    let tally: Record<string, number>;
    try {
      const result = await getOnlineGameVoteTally(room.code, room.voteIndex);
      tally = result.votes;
      setVoteProgress({ alive: result.total, voted: result.total, myVoteCast: false });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось получить результаты голосования.");
      return;
    }
    const entries = Object.entries(tally);
    if (!entries.length) { setNotice("Пока нет голосов."); return; }
    const max = Math.max(...entries.map(([, n]) => n));
    const leaders = entries.filter(([, n]) => n === max).map(([id]) => id);
    if (leaders.length > 1 && (!room.runoff || leaders.some(id => !room.runoff!.includes(id)))) {
      setRoom({ ...room, runoff: leaders, votes: {}, log: [...room.log, "Ничья. Назначено повторное голосование между лидерами."] });
      setVoteProgress({ alive: alive.length, voted: 0, myVoteCast: false });
      setNotice("Ничья: проведите повторное голосование между игроками с равным числом голосов.");
      return;
    }
    if (leaders.length > 1) { setNotice("Повторное голосование снова завершилось ничьей. Проведите ещё один тур между этими игроками."); setRoom({ ...room, votes: {} }); setVoteProgress({ alive: alive.length, voted: 0, myVoteCast: false }); return; }
    const eliminatedId = leaders[0];
    const eliminated = room.players.find(p => p.id === eliminatedId);
    if (!eliminated) return;
    try {
      await revealEliminatedOnlinePlayer(room.code, eliminatedId);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось раскрыть карту выбывшего игрока.");
      return;
    }
    const players = room.players.map(p => p.id === eliminatedId ? { ...p, alive: false } : p);
    const remaining = players.filter(p => p.alive).length;
    const target = survivorsTarget(room.players.length);
    const log = [...room.log, `${eliminated.name} изгнан. Все его характеристики раскрыты.`];
    const nextRoom = room.shelter?.extraRooms.find(item => !(room.discoveredRooms ?? []).some(found => found.id === item.id));
    const discoveryStory = nextRoom ? generateRoomDiscoveryStory(eliminated.name) : null;
    const discoveredRooms = nextRoom ? [...(room.discoveredRooms ?? []), nextRoom] : (room.discoveredRooms ?? []);
    const roomDiscoveryStories = discoveryStory ? [...(room.roomDiscoveryStories ?? []), discoveryStory] : (room.roomDiscoveryStories ?? []);
    if (nextRoom && discoveryStory) log.push(`Открыто новое помещение: ${nextRoom.title}.`);
    if (remaining <= target) {
      setRoom({ ...room, players, discoveredRooms, roomDiscoveryStories, status: "finished", votes: {}, runoff: null, log: [...log, "Партия завершена. Состав убежища определён."] });
    } else {
      const add = nextReveal(room.voteIndex);
      setRoom({ ...room, players, discoveredRooms, roomDiscoveryStories, phase: "discussion", votes: {}, runoff: null, voteIndex: room.voteIndex + 1, revealLimit: Math.min(CATEGORIES.length, room.revealLimit + add), log: [...log, `Каждый игрок может открыть ещё ${add} ${add === 1 ? "характеристику" : "характеристики"} на следующем этапе.`] });
    }
    setVoteProgress({ alive: Math.max(0, remaining), voted: 0, myVoteCast: false });
    setNotice("");
  }

  if (loading) return <main className="game-shell">Загрузка…</main>;
  if (!room) return (
    <main className="game-shell">
      <header className="game-header"><Link href="/" className="brand"><span className="brand-mark">S</span><span>SHELTER <b>SONARA</b></span></Link><Link href="/" className="game-back">На главную</Link></header>
      <section className="game-hero"><span className="small-label">МУЛЬТИПЛЕЕР / ОНЛАЙН</span><h1>{mode === "create" ? <>Создание<br/><em>комнаты</em></> : <>Вход в<br/><em>убежище</em></>}</h1><p>Соберите игроков в одной комнате, настройте правила и начните общую онлайн-партию.</p></section>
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
        {room.status === "playing" && room.catastrophe && room.shelter && <section className="game-panel">
          <div className="game-panel-head"><div><span className="small-label">СЦЕНАРИЙ ВЫЖИВАНИЯ</span><h2>{room.catastrophe.title}</h2></div><span className="room-code-large">{room.catastrophe.category}</span></div>
          <p className="catastrophe-description">{room.catastrophe.description}</p>
          <div className="shelter-stats-grid">
            <article className="shelter-stat shelter-stat-primary"><span>ПЛОЩАДЬ БУНКЕРА</span><strong>{room.shelter.areaSquareMeters} м²</strong><small>общая полезная площадь</small></article>
            <article className="shelter-stat"><span>ЗАПАС ЕДЫ</span><strong>{room.shelter.foodMonths} мес.</strong><small>на весь запас</small></article>
            <article className="shelter-stat"><span>СРОК ПРЕБЫВАНИЯ</span><strong>{room.shelter.stayMonths} мес.</strong><small>расчётный срок</small></article>
            <article className={`shelter-stat ${getFoodShortageMonths(room.shelter)>0?"shelter-stat-warning":"shelter-stat-good"}`}><span>ДЕФИЦИТ ЕДЫ</span><strong>{getFoodShortageMonths(room.shelter)} мес.</strong><small>{getFoodShortageMonths(room.shelter)>0?"не хватит запасов":"запасов достаточно"}</small></article>
          </div>
          <div className="settings-block">
            <h3>Инфраструктура убежища</h3>
            {getFoodShortageMonths(room.shelter) > 0 && <p className="game-notice">Дефицит продовольствия: {getFoodShortageMonths(room.shelter)} мес.</p>}
            <div className="game-pack-grid">{room.shelter.facilities.map(item => <article className="game-check" key={item.id}><span><b>{item.title}</b><small>{item.description}</small><small>Состояние: {item.condition === "working" ? "работает" : item.condition === "damaged" ? "повреждено" : "отсутствует"}</small></span></article>)}</div>
          </div>
          <div className="settings-block"><div className="game-panel-head"><div><span className="small-label">СЕКРЕТНЫЕ СЕКЦИИ</span><h3>Дополнительные помещения</h3></div><span className="room-code-large">{(room.discoveredRooms ?? []).length}/{room.shelter.extraRooms.length}</span></div>{(room.discoveredRooms ?? []).length ? <div className="discovered-room-list">{(room.discoveredRooms ?? []).map((item,index)=><article className="discovered-room" key={item.id}><span className="room-discovery-index">СЕКЦИЯ {String(index+1).padStart(2,"0")}</span><b>{item.title}</b><p>{item.description}</p></article>)}</div> : <p className="game-muted">На плане есть скрытые секции. Они будут обнаруживаться по ходу партии.</p>}{(room.roomDiscoveryStories ?? []).length > 0 && <div className="room-discovery-feed">{(room.roomDiscoveryStories ?? []).slice().reverse().map((story,index)=><p key={`${index}-${story}`}>{story}</p>)}</div>}</div>
          <div className="settings-block shelter-factors-block"><div className="game-panel-head"><div><span className="small-label">КРИТИЧЕСКИЕ УСЛОВИЯ</span><h3>Факторы убежища</h3></div><span className="room-code-large">{room.shelter.factors.length}</span></div><div className="shelter-factors-grid">{room.shelter.factors.map(item => <article className={`shelter-factor shelter-factor-${item.impact}`} key={item.id}><span className="shelter-factor-type">{item.impact === "positive" ? "ПРЕИМУЩЕСТВО" : item.impact === "negative" ? "УГРОЗА" : "ОСОБЕННОСТЬ"}</span><strong>{item.text}</strong></article>)}</div></div>
        </section>}
        {room.status === "playing" && !room.catastrophe && <section className="game-panel"><h2>Сценарий не найден</h2><p>Эта комната была создана до обновления сценария. Создай новую комнату, чтобы получить катастрофу и параметры убежища.</p></section>}
        <section className="game-panel game-status-bar"><div><span className="small-label">ОСТАЛОСЬ ИГРОКОВ</span><strong>{alive.length}</strong></div><div><span className="small-label">ЦЕЛЬ ВЫЖИВШИХ</span><strong>{survivorsTarget(room.players.length)}</strong></div><div><span className="small-label">ЛИМИТ ОТКРЫТИЙ</span><strong>{room.revealLimit}</strong></div></section>
        {room.status === "playing" && room.phase === "voting" && <section className="game-panel">
          <div className="game-panel-head"><div><span className="small-label">ЭТАП {room.voteIndex+1}</span><h2>{room.runoff ? "Повторное голосование" : "Обсуждение и голосование"}</h2></div><span className="room-code-large">{voteProgress.voted}/{voteProgress.alive || alive.length}</span></div>
          <p className="game-muted">{room.runoff ? "Голосовать можно только между игроками с равным числом голосов." : "Время и порядок голосования не ограничены. Каждый выживший выбирает одного кандидата, включая самого себя."} Голоса анонимны до подведения итогов.</p>
          <div className="vote-grid">{alive.filter(p=>(!room.runoff || room.runoff.includes(p.id))).map(p=><button className={selectedVote===p.id?"vote-choice selected":"vote-choice"} key={p.id} disabled={voteProgress.myVoteCast} onClick={()=>setSelectedVote(p.id)}><b>{p.name}</b><span>Кандидат</span></button>)}</div>
          <button className="primary" onClick={castVote} disabled={!selectedVote || voteProgress.myVoteCast}>{voteProgress.myVoteCast ? "Голос принят" : "Подтвердить голос"}</button>
          {isHost && <div className="host-actions"><button className="primary" onClick={resolveVote}>Подвести итоги голосования</button></div>}
          {notice && <p className="game-notice">{notice}</p>}
        </section>}
        {room.status === "playing" && <section className="game-panel">
          <div className="game-panel-head"><div><span className="small-label">ЛИЧНАЯ ИНФОРМАЦИЯ</span><h2>Твоя карта персонажа</h2></div><span className="game-muted">Видна только тебе</span></div>
          {room.players.find(player => player.id === localPlayerId)?.character ? <div className="game-pack-grid">
            {CATEGORIES.filter(category => category.key !== "specialCards").map(category => { const me = room.players.find(player => player.id === localPlayerId)!; const opened = (room.revealedCards[localPlayerId] ?? []).includes(String(category.key)); const exhausted = (room.revealedCards[localPlayerId] ?? []).length >= room.revealLimit; return <button type="button" className={`game-check personal-fact-card${opened ? " is-revealed" : ""}`} key={String(category.key)} onClick={() => revealCard(localPlayerId, String(category.key))} disabled={opened || room.phase !== "discussion" || exhausted || !me.alive}><span><b>{category.label}</b><small>{asText(me.character![category.key], category.key)}</small><small>{opened ? "РАСКРЫТО ВСЕМ" : room.phase === "discussion" ? "Нажми, чтобы раскрыть" : "Доступно на обсуждении"}</small></span></button>; })}
          </div> : <p className="game-muted">Генерируем твою карту… Если она не появится, сообщи об этом ведущему.</p>}
          {room.players.find(player => player.id === localPlayerId)?.character?.specialCards?.length ? <div className="special-card-zone"><div className="special-card-heading"><span className="small-label">ОСОБЫЙ СТАТУС</span><h3>Специальная карта</h3></div><button type="button" className={`special-card${(room.revealedCards[localPlayerId] ?? []).includes("specialCards") ? " is-revealed" : ""}`} onClick={() => revealCard(localPlayerId, "specialCards")} disabled={(room.revealedCards[localPlayerId] ?? []).includes("specialCards") || room.phase !== "discussion" || (room.revealedCards[localPlayerId] ?? []).length >= room.revealLimit}><span className="special-card-ribbon">SPECIAL / {String(room.players.find(player => player.id === localPlayerId)!.character!.specialCards!.length).padStart(2,"0")}</span>{room.players.find(player => player.id === localPlayerId)!.character!.specialCards!.map((card,index)=><span className="special-card-content" key={`${card.name}-${index}`}><strong>{card.name}</strong><span>{card.description}</span></span>)}<small>{(room.revealedCards[localPlayerId] ?? []).includes("specialCards") ? "РАСКРЫТО ВСЕМ" : "НАЖМИ, ЧТОБЫ РАСКРЫТЬ"}</small></button></div> : null}
          {room.phase === "briefing" && <><p className="game-muted">Сначала изучите катастрофу и состояние убежища. После этого ведущий откроет этап обсуждения.</p>{isHost && <button className="primary" onClick={() => advanceGamePhase("discussion")}>Перейти к обсуждению</button>}</>}
          {room.phase === "discussion" && <><p className="game-muted">Обсудите ситуацию и при желании раскройте характеристики своей карты в общей таблице ниже.</p>{isHost && <button className="primary" onClick={() => advanceGamePhase("voting")}>Начать голосование</button>}</>}
          {room.phase === "voting" && <p className="game-muted">Идёт голосование. Твоя карта остаётся доступна только тебе.</p>}
        </section>}
        {room.status !== "lobby" && <section className="game-panel revealed-table-panel">
          <div className="game-panel-head"><div><span className="small-label">ОБЩИЙ ДОСТУП</span><h2>Раскрытые факты</h2></div><span className="game-muted">Только то, чем игроки уже поделились</span></div>
          <div className="game-table-wrap"><table className="game-table"><thead><tr><th>Факт</th>{room.players.map(p=><th key={p.id} className={!p.alive?"is-out":""}>{p.name}{!p.alive&&<small>ИЗГНАН</small>}</th>)}</tr></thead><tbody>{CATEGORIES.filter(cat=>room.players.some(p=>!p.alive||(room.revealedCards[p.id]??[]).includes(String(cat.key)))).map(cat=><tr key={cat.key}><th>{cat.label}</th>{room.players.map(p=>{const revealed=!p.alive||(room.revealedCards[p.id]??[]).includes(String(cat.key));const rawValue=p.alive?room.revealedValues?.[p.id]?.[String(cat.key)]:p.character?.[cat.key];const value=rawValue!==undefined?asText(rawValue,cat.key):"—";return <td key={p.id} className={!p.alive?"is-out":revealed?"is-open":"is-closed"}>{revealed?value:"—"}</td>})}</tr>)}</tbody></table></div>
          {!CATEGORIES.some(cat=>room.players.some(p=>!p.alive||(room.revealedCards[p.id]??[]).includes(String(cat.key)))) && <p className="game-muted">Пока никто не раскрыл факты. Они появятся здесь после нажатия на карточку.</p>}
          {room.status==="finished"&&<div className="winner-note"><span className="small-label">СОСТАВ УБЕЖИЩА</span><h3>{alive.map(p=>p.name).join(", ")}</h3><p>Партия завершена. Все карты изгнанных игроков открыты.</p></div>}
        </section>}
        <section className="game-panel"><div className="game-panel-head"><div><span className="small-label">ЖУРНАЛ</span><h2>Ход партии</h2></div></div><div className="game-log">{room.log.slice().reverse().map((line,i)=><p key={i}>{line}</p>)}</div></section>
      </>}
      {notice && room.status==="lobby" && <p className="game-notice">{notice}</p>}
      <footer className="game-footer">SHELTER SONARA · ОНЛАЙН-ПАРТИЯ · СИНХРОНИЗАЦИЯ ЧЕРЕЗ SUPABASE</footer>
    </main>
  );
}

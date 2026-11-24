import { ensureAnonymousSession } from "@/lib/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";

export type SupabaseRoomRow = {
  code: string;
  host_user_id: string;
  host_name: string;
  status: "lobby" | "playing" | "finished";
  settings: Record<string, unknown>;
  state: Record<string, unknown>;
};

export async function createOnlineRoom(input: {
  code: string;
  name: string;
  settings: Record<string, unknown>;
  state: Record<string, unknown>;
}) {
  const { supabase, user } = await ensureAnonymousSession();
  const { error: roomError } = await supabase.from("game_rooms").insert({
    code: input.code,
    host_user_id: user.id,
    host_name: input.name,
    settings: input.settings,
    state: input.state,
  });
  if (roomError) throw roomError;

  const { error: playerError } = await supabase.from("game_room_players").insert({
    room_code: input.code,
    user_id: user.id,
    display_name: input.name,
  });
  if (playerError) {
    await supabase.from("game_rooms").delete().eq("code", input.code);
    throw playerError;
  }
  return { userId: user.id };
}

export async function joinOnlineRoom(input: { code: string; name: string; password: string }) {
  const { supabase, user } = await ensureAnonymousSession();
  const { error } = await supabase.rpc("join_game_room", {
    p_room_code: input.code,
    p_display_name: input.name,
    p_password: input.password,
  });
  if (error) throw error;
  return { userId: user.id };
}

export async function loadOnlineRoom(code: string) {
  const { supabase } = await ensureAnonymousSession();
  const [{ data: room, error: roomError }, { data: players, error: playersError }, { data: revealedCards, error: revealedError }] = await Promise.all([
    supabase.from("game_rooms").select("code,host_user_id,host_name,status,settings,state").eq("code", code).single(),
    supabase.from("game_room_players").select("user_id,display_name,is_alive,character").eq("room_code", code).order("joined_at"),
    supabase.from("game_room_revealed_cards").select("user_id,category_key,value").eq("room_code", code),
  ]);
  if (roomError) throw roomError;
  if (playersError) throw playersError;
  if (revealedError) throw revealedError;
  return { room: room as SupabaseRoomRow, players: players ?? [], revealedCards: revealedCards ?? [] };
}

export async function saveOnlineLobby(code: string, settings: Record<string, unknown>, state: Record<string, unknown>) {
  const { supabase } = await ensureAnonymousSession();
  const { error } = await supabase.rpc("host_update_game_state", {
    p_room_code: code,
    p_status: String(state.status ?? "lobby"),
    p_settings: settings,
    p_state: state,
  });
  if (error) throw error;
}

export function subscribeOnlineRoom(code: string, onChange: () => void) {
  const supabase = (() => {
    try { return ensureAnonymousSession(); } catch { return null; }
  })();
  let channel: RealtimeChannel | null = null;
  let active = true;
  void supabase?.then(({ supabase: client }) => {
    if (!active) return;
    channel = client.channel(`room:${code}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_rooms", filter: `code=eq.${code}` }, onChange)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_room_players", filter: `room_code=eq.${code}` }, onChange)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_room_revealed_cards", filter: `room_code=eq.${code}` }, onChange)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "game_rooms", filter: `code=eq.${code}` }, onChange)
      .subscribe();
  }).catch(() => undefined);
  return () => {
    active = false;
    if (channel) void channel.unsubscribe();
  };
}


export async function saveMyGameCharacter(code: string, character: Record<string, unknown>) {
  const { supabase } = await ensureAnonymousSession();
  const { error } = await supabase.rpc("save_my_game_character", {
    p_room_code: code,
    p_character: character,
  });
  if (error) throw error;
}

export async function loadMyGameCharacter(code: string) {
  const { supabase, user } = await ensureAnonymousSession();
  const { data, error } = await supabase
    .from("game_room_private_cards")
    .select("character")
    .eq("room_code", code)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw error;
  return data?.character as Record<string, unknown> | null;
}

export async function revealMyGameCard(code: string, categoryKey: string) {
  const { supabase } = await ensureAnonymousSession();
  const { data, error } = await supabase.rpc("reveal_my_game_card", {
    p_room_code: code,
    p_category_key: categoryKey,
  });
  if (error) throw error;
  return data;
}

export async function loadRevealedGameCards(code: string) {
  const { supabase } = await ensureAnonymousSession();
  const { data, error } = await supabase
    .from("game_room_revealed_cards")
    .select("user_id,category_key,value")
    .eq("room_code", code);
  if (error) throw error;
  return data ?? [];
}

export async function castOnlineGameVote(code: string, targetId: string, roundIndex: number) {
  const { supabase } = await ensureAnonymousSession();
  const { error } = await supabase.rpc("cast_game_vote", {
    p_room_code: code,
    p_target_user_id: targetId,
    p_round_index: roundIndex,
  });
  if (error) throw error;
}

export async function getOnlineGameVoteTally(code: string, roundIndex: number) {
  const { supabase } = await ensureAnonymousSession();
  const { data, error } = await supabase.rpc("get_game_vote_tally", {
    p_room_code: code,
    p_round_index: roundIndex,
  });
  if (error) throw error;
  return data as { votes: Record<string, number>; total: number };
}

export async function revealEliminatedOnlinePlayer(code: string, playerId: string) {
  const { supabase } = await ensureAnonymousSession();
  const { error } = await supabase.rpc("reveal_eliminated_game_player", {
    p_room_code: code,
    p_player_id: playerId,
  });
  if (error) throw error;
}


export async function getOnlineGameVoteProgress(code: string, roundIndex: number) {
  const { supabase } = await ensureAnonymousSession();
  const { data, error } = await supabase.rpc("get_game_vote_progress", {
    p_room_code: code,
    p_round_index: roundIndex,
  });
  if (error) throw error;
  return data as { alive: number; voted: number };
}

import { ensureAnonymousSession } from "@/lib/supabase/client";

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
  const [{ data: room, error: roomError }, { data: players, error: playersError }] = await Promise.all([
    supabase.from("game_rooms").select("code,host_user_id,host_name,status,settings,state").eq("code", code).single(),
    supabase.from("game_room_players").select("user_id,display_name,is_alive").eq("room_code", code).order("joined_at"),
  ]);
  if (roomError) throw roomError;
  if (playersError) throw playersError;
  return { room: room as SupabaseRoomRow, players: players ?? [] };
}

export async function saveOnlineLobby(code: string, settings: Record<string, unknown>, state: Record<string, unknown>) {
  const { supabase } = await ensureAnonymousSession();
  const { error } = await supabase.from("game_rooms")
    .update({ settings, state, updated_at: new Date().toISOString() })
    .eq("code", code);
  if (error) throw error;
}

export function subscribeOnlineRoom(code: string, onChange: () => void) {
  const supabase = (() => {
    try { return ensureAnonymousSession(); } catch { return null; }
  })();
  let channel: ReturnType<Awaited<ReturnType<typeof ensureAnonymousSession>>["supabase"]["channel"]> | null = null;
  let active = true;
  void supabase?.then(({ supabase: client }) => {
    if (!active) return;
    channel = client.channel(`room:${code}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_rooms", filter: `code=eq.${code}` }, onChange)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_room_players", filter: `room_code=eq.${code}` }, onChange)
      .subscribe();
  }).catch(() => undefined);
  return () => {
    active = false;
    if (channel) void channel.unsubscribe();
  };
}

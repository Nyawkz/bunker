-- Host-controlled public game state and safer reveal/vote progression.
-- Run after 20261124000200_secure_gameplay.sql.

create or replace function public.host_update_game_state(
  p_room_code text,
  p_status text,
  p_settings jsonb,
  p_state jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_current_status text;
begin
  if not public.is_game_room_host(p_room_code) then
    raise exception 'Только ведущий может менять состояние партии';
  end if;
  if p_status not in ('lobby', 'playing', 'finished') then
    raise exception 'Некорректный статус партии';
  end if;
  if jsonb_typeof(p_settings) <> 'object' or jsonb_typeof(p_state) <> 'object' then
    raise exception 'Некорректные настройки или состояние партии';
  end if;
  select status into v_current_status from public.game_rooms where code = p_room_code for update;
  if not found then raise exception 'Комната не найдена'; end if;
  if v_current_status = 'finished' and p_status <> 'finished' then
    raise exception 'Завершённую партию нельзя возобновить';
  end if;
  update public.game_rooms
  set status = p_status, settings = p_settings, state = p_state, updated_at = now()
  where code = p_room_code;
end;
$function$;

create or replace function public.reveal_my_game_card(p_room_code text, p_category_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_character jsonb;
  v_value jsonb;
  v_limit integer;
  v_revealed_count integer;
begin
  if v_uid is null or not public.is_game_room_member(p_room_code) then
    raise exception 'Нет доступа к комнате';
  end if;
  if not exists (
    select 1 from public.game_room_players
    where room_code = p_room_code and user_id = v_uid and is_alive
  ) then raise exception 'Выбывший игрок не может раскрывать характеристики'; end if;

  select coalesce((state->>'revealLimit')::integer, 3)
  into v_limit from public.game_rooms where code = p_room_code and status = 'playing';
  if v_limit is null then raise exception 'Партия ещё не началась'; end if;

  select count(*) into v_revealed_count
  from public.game_room_revealed_cards
  where room_code = p_room_code and user_id = v_uid;
  if exists (
    select 1 from public.game_room_revealed_cards
    where room_code = p_room_code and user_id = v_uid and category_key = p_category_key
  ) then raise exception 'Эта характеристика уже раскрыта'; end if;
  if v_revealed_count >= v_limit then raise exception 'Лимит раскрытых характеристик исчерпан'; end if;

  select character into v_character
  from public.game_room_private_cards
  where room_code = p_room_code and user_id = v_uid;
  if v_character is null then raise exception 'Персонаж ещё не создан'; end if;
  v_value := v_character -> p_category_key;
  if v_value is null then raise exception 'Характеристика не найдена'; end if;
  insert into public.game_room_revealed_cards(room_code, user_id, category_key, value)
  values (p_room_code, v_uid, p_category_key, v_value);
  return v_value;
end;
$function$;

create or replace function public.get_game_vote_progress(p_room_code text, p_round_index integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_alive integer;
  v_voted integer;
  v_my_vote boolean;
begin
  if not public.is_game_room_member(p_room_code) then raise exception 'Нет доступа к комнате'; end if;
  select count(*) into v_alive from public.game_room_players where room_code=p_room_code and is_alive;
  select count(*) into v_voted from public.game_room_votes where room_code=p_room_code and round_index=p_round_index;
  select exists (
    select 1 from public.game_room_votes
    where room_code=p_room_code and round_index=p_round_index and voter_user_id=auth.uid()
  ) into v_my_vote;
  return jsonb_build_object('alive', v_alive, 'voted', v_voted, 'myVoteCast', v_my_vote);
end;
$function$;

create or replace function public.touch_room_after_vote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.game_rooms set updated_at = now() where code = new.room_code;
  return new;
end;
$function$;

drop trigger if exists game_room_votes_touch_room on public.game_room_votes;
create trigger game_room_votes_touch_room
after insert on public.game_room_votes
for each row execute function public.touch_room_after_vote();

grant execute on function public.host_update_game_state(text, text, jsonb, jsonb) to authenticated;
grant execute on function public.get_game_vote_progress(text, integer) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'game_room_votes') then
      alter publication supabase_realtime add table public.game_room_votes;
    end if;
  end if;
end $$;


-- Close the direct player-insert path: all joins must pass through password/capacity checks.
drop policy if exists "users can join as themselves" on public.game_room_players;
revoke insert on public.game_room_players from authenticated;
revoke update (character) on public.game_room_players from authenticated;

create or replace function public.create_game_room(
  p_room_code text,
  p_display_name text,
  p_settings jsonb,
  p_state jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_room_code is null or p_room_code !~ '^[A-Z0-9]{6}$' then
    raise exception 'Некорректный код комнаты';
  end if;
  if p_display_name is null or char_length(btrim(p_display_name)) not between 1 and 24 then
    raise exception 'Имя должно содержать от 1 до 24 символов';
  end if;
  if jsonb_typeof(p_settings) <> 'object' or jsonb_typeof(p_state) <> 'object' then
    raise exception 'Некорректные настройки или состояние комнаты';
  end if;
  insert into public.game_rooms(code, host_user_id, host_name, settings, state)
  values (p_room_code, v_uid, btrim(p_display_name), p_settings, p_state);
  insert into public.game_room_players(room_code, user_id, display_name)
  values (p_room_code, v_uid, btrim(p_display_name));
end;
$function$;

grant execute on function public.create_game_room(text, text, jsonb, jsonb) to authenticated;


-- Mutations are performed through validated SECURITY DEFINER RPCs only.
drop policy if exists "authenticated users can create own rooms" on public.game_rooms;
revoke insert, update on public.game_rooms from authenticated;
revoke insert, update on public.game_room_private_cards from authenticated;

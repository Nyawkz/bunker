-- Secure gameplay data for Shelter Sonara.
-- Run after 20261124000100_multiplayer_foundation.sql.

create table if not exists public.game_room_private_cards (
  room_code text not null references public.game_rooms(code) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  character jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (room_code, user_id)
);

create table if not exists public.game_room_revealed_cards (
  room_code text not null references public.game_rooms(code) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  category_key text not null check (char_length(category_key) between 1 and 64),
  value jsonb not null,
  revealed_at timestamptz not null default now(),
  primary key (room_code, user_id, category_key)
);

create table if not exists public.game_room_votes (
  room_code text not null references public.game_rooms(code) on delete cascade,
  voter_user_id uuid not null references auth.users(id) on delete cascade,
  target_user_id uuid not null references auth.users(id) on delete cascade,
  round_index integer not null check (round_index >= 0),
  created_at timestamptz not null default now(),
  primary key (room_code, voter_user_id, round_index)
);

alter table public.game_room_private_cards enable row level security;
alter table public.game_room_revealed_cards enable row level security;
alter table public.game_room_votes enable row level security;

drop policy if exists "players can read own private card" on public.game_room_private_cards;
create policy "players can read own private card"
  on public.game_room_private_cards for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "players can insert own private card" on public.game_room_private_cards;
create policy "players can insert own private card"
  on public.game_room_private_cards for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_game_room_member(room_code));

drop policy if exists "players can update own private card" on public.game_room_private_cards;
create policy "players can update own private card"
  on public.game_room_private_cards for update to authenticated
  using (user_id = (select auth.uid()) and public.is_game_room_member(room_code))
  with check (user_id = (select auth.uid()) and public.is_game_room_member(room_code));

drop policy if exists "members can read revealed cards" on public.game_room_revealed_cards;
create policy "members can read revealed cards"
  on public.game_room_revealed_cards for select to authenticated
  using (public.is_game_room_member(room_code));

drop policy if exists "voters can read own votes" on public.game_room_votes;
create policy "voters can read own votes"
  on public.game_room_votes for select to authenticated
  using (voter_user_id = (select auth.uid()));

grant select, insert, update on public.game_room_private_cards to authenticated;
grant select on public.game_room_revealed_cards to authenticated;
grant select on public.game_room_votes to authenticated;

create or replace function public.save_my_game_character(p_room_code text, p_character jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_status text;
begin
  if v_uid is null or not public.is_game_room_member(p_room_code) then
    raise exception 'Нет доступа к комнате';
  end if;
  select status into v_status from public.game_rooms where code = p_room_code;
  if v_status <> 'playing' then raise exception 'Партия ещё не началась'; end if;
  if jsonb_typeof(p_character) <> 'object' then raise exception 'Некорректная карта персонажа'; end if;
  insert into public.game_room_private_cards(room_code, user_id, character)
  values (p_room_code, v_uid, p_character)
  on conflict (room_code, user_id)
  do update set character = excluded.character, updated_at = now();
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
begin
  if v_uid is null or not public.is_game_room_member(p_room_code) then
    raise exception 'Нет доступа к комнате';
  end if;
  select character into v_character
  from public.game_room_private_cards
  where room_code = p_room_code and user_id = v_uid;
  if v_character is null then raise exception 'Персонаж ещё не создан'; end if;
  v_value := v_character -> p_category_key;
  if v_value is null then raise exception 'Характеристика не найдена'; end if;
  insert into public.game_room_revealed_cards(room_code, user_id, category_key, value)
  values (p_room_code, v_uid, p_category_key, v_value)
  on conflict (room_code, user_id, category_key) do nothing;
  return v_value;
end;
$function$;

create or replace function public.reveal_eliminated_game_player(p_room_code text, p_player_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_character jsonb;
begin
  if not public.is_game_room_host(p_room_code) then raise exception 'Только ведущий может завершить голосование'; end if;
  select character into v_character
  from public.game_room_private_cards
  where room_code = p_room_code and user_id = p_player_id;
  if v_character is null then raise exception 'Скрытая карта игрока не найдена'; end if;
  update public.game_room_players
  set character = v_character, is_alive = false
  where room_code = p_room_code and user_id = p_player_id;
  if not found then raise exception 'Игрок не найден'; end if;
  delete from public.game_room_private_cards where room_code = p_room_code and user_id = p_player_id;
end;
$function$;

create or replace function public.cast_game_vote(
  p_room_code text,
  p_target_user_id uuid,
  p_round_index integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_state jsonb;
  v_runoff jsonb;
begin
  if v_uid is null or not public.is_game_room_member(p_room_code) then raise exception 'Нет доступа к комнате'; end if;
  select state into v_state from public.game_rooms where code = p_room_code and status = 'playing';
  if v_state is null then raise exception 'Партия не найдена или уже завершена'; end if;
  if coalesce((v_state->>'voteIndex')::integer, 0) <> p_round_index then raise exception 'Раунд голосования уже изменился'; end if;
  if not exists (select 1 from public.game_room_players where room_code=p_room_code and user_id=v_uid and is_alive) then
    raise exception 'Выбывший игрок не может голосовать';
  end if;
  if not exists (select 1 from public.game_room_players where room_code=p_room_code and user_id=p_target_user_id and is_alive) then
    raise exception 'Кандидат уже выбыл или не найден';
  end if;
  v_runoff := v_state->'runoff';
  if jsonb_typeof(v_runoff) = 'array' and jsonb_array_length(v_runoff) > 0
     and not (v_runoff @> to_jsonb(array[p_target_user_id::text])) then
    raise exception 'В повторном голосовании доступны только кандидаты из ничьей';
  end if;
  insert into public.game_room_votes(room_code, voter_user_id, target_user_id, round_index)
  values (p_room_code, v_uid, p_target_user_id, p_round_index);
end;
$function$;

create or replace function public.get_game_vote_tally(p_room_code text, p_round_index integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_result jsonb;
  v_alive integer;
  v_voted integer;
begin
  if not public.is_game_room_host(p_room_code) then raise exception 'Только ведущий может подвести итоги'; end if;
  select count(*) into v_alive from public.game_room_players where room_code=p_room_code and is_alive;
  select count(*) into v_voted from public.game_room_votes where room_code=p_room_code and round_index=p_round_index;
  if v_voted < v_alive then raise exception 'Проголосовали не все: % из %', v_voted, v_alive; end if;
  select coalesce(jsonb_object_agg(target_user_id::text, vote_count), '{}'::jsonb)
  into v_result
  from (
    select target_user_id, count(*)::integer as vote_count
    from public.game_room_votes
    where room_code=p_room_code and round_index=p_round_index
    group by target_user_id
  ) tally;
  delete from public.game_room_votes where room_code=p_room_code and round_index=p_round_index;
  return jsonb_build_object('votes', v_result, 'total', v_voted);
end;
$function$;

grant execute on function public.save_my_game_character(text, jsonb) to authenticated;
grant execute on function public.reveal_my_game_card(text, text) to authenticated;
grant execute on function public.reveal_eliminated_game_player(text, uuid) to authenticated;
grant execute on function public.cast_game_vote(text, uuid, integer) to authenticated;
grant execute on function public.get_game_vote_tally(text, integer) to authenticated;


do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'game_room_revealed_cards') then
      alter publication supabase_realtime add table public.game_room_revealed_cards;
    end if;
  end if;
end $$;

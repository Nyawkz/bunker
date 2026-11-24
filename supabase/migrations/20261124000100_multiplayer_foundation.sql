-- Shelter Sonara multiplayer foundation
-- Requires Supabase Anonymous Sign-Ins to be enabled in Authentication > Providers.

create extension if not exists pgcrypto;

create table if not exists public.game_rooms (
  code text primary key check (code ~ '^[A-Z0-9]{6}$'),
  host_user_id uuid not null references auth.users(id) on delete cascade,
  host_name text not null check (char_length(host_name) between 1 and 24),
  status text not null default 'lobby' check (status in ('lobby', 'playing', 'finished')),
  settings jsonb not null default '{"packs":["basic"],"turnOrder":[],"maxPlayers":20}'::jsonb,
  state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.game_room_players (
  room_code text not null references public.game_rooms(code) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 24),
  character jsonb,
  is_alive boolean not null default true,
  joined_at timestamptz not null default now(),
  primary key (room_code, user_id),
  unique (room_code, display_name)
);

create table if not exists public.game_room_events (
  id bigint generated always as identity primary key,
  room_code text not null references public.game_rooms(code) on delete cascade,
  actor_user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (char_length(event_type) between 1 and 48),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists game_room_players_user_idx on public.game_room_players(user_id);
create index if not exists game_room_events_room_created_idx on public.game_room_events(room_code, created_at desc);

alter table public.game_rooms enable row level security;
alter table public.game_room_players enable row level security;
alter table public.game_room_events enable row level security;

create or replace function public.is_game_room_member(p_room_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.game_rooms r
    where r.code = p_room_code and r.host_user_id = (select auth.uid())
  ) or exists (
    select 1 from public.game_room_players p
    where p.room_code = p_room_code and p.user_id = (select auth.uid())
  );
$function$;

create or replace function public.is_game_room_host(p_room_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.game_rooms r
    where r.code = p_room_code and r.host_user_id = (select auth.uid())
  );
$function$;

grant execute on function public.is_game_room_member(text) to authenticated;
grant execute on function public.is_game_room_host(text) to authenticated;

drop policy if exists "room members can read rooms" on public.game_rooms;
create policy "room members can read rooms"
  on public.game_rooms for select to authenticated
  using (public.is_game_room_member(code));

drop policy if exists "authenticated users can create own rooms" on public.game_rooms;
create policy "authenticated users can create own rooms"
  on public.game_rooms for insert to authenticated
  with check (host_user_id = (select auth.uid()));

drop policy if exists "host can update room" on public.game_rooms;
create policy "host can update room"
  on public.game_rooms for update to authenticated
  using (host_user_id = (select auth.uid()))
  with check (host_user_id = (select auth.uid()));

drop policy if exists "room members can read players" on public.game_room_players;
create policy "room members can read players"
  on public.game_room_players for select to authenticated
  using (public.is_game_room_member(room_code));

drop policy if exists "users can join as themselves" on public.game_room_players;
create policy "users can join as themselves"
  on public.game_room_players for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "players can update own player row" on public.game_room_players;
create policy "players can update own player row"
  on public.game_room_players for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "room members can read events" on public.game_room_events;
create policy "room members can read events"
  on public.game_room_events for select to authenticated
  using (public.is_game_room_member(room_code));

drop policy if exists "members can append own events" on public.game_room_events;
create policy "members can append own events"
  on public.game_room_events for insert to authenticated
  with check (
    actor_user_id = (select auth.uid())
    and public.is_game_room_member(room_code)
  );

grant select, insert, update on public.game_rooms to authenticated;
grant select, insert on public.game_room_players to authenticated;
grant update (display_name, character) on public.game_room_players to authenticated;
grant select, insert on public.game_room_events to authenticated;
grant usage, select on sequence public.game_room_events_id_seq to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'game_rooms') then
      alter publication supabase_realtime add table public.game_rooms;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'game_room_players') then
      alter publication supabase_realtime add table public.game_room_players;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'game_room_events') then
      alter publication supabase_realtime add table public.game_room_events;
    end if;
  end if;
end $$;


-- Join by room code without exposing room contents to non-members.
create or replace function public.join_game_room(
  p_room_code text,
  p_display_name text,
  p_password text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $join$
declare
  v_room public.game_rooms%rowtype;
  v_user_id uuid := auth.uid();
  v_password text;
  v_max_players integer;
  v_player_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_display_name is null or char_length(btrim(p_display_name)) not between 1 and 24 then
    raise exception 'Имя должно содержать от 1 до 24 символов';
  end if;

  select * into v_room
  from public.game_rooms
  where code = upper(btrim(p_room_code))
  for update;

  if not found then
    raise exception 'Комната не найдена';
  end if;

  if v_room.status <> 'lobby' then
    raise exception 'Партия уже началась';
  end if;

  v_password := coalesce(v_room.settings->>'roomPassword', '');
  v_max_players := coalesce((v_room.settings->>'maxPlayers')::integer, 20);

  if v_password <> coalesce(p_password, '') then
    raise exception 'Неверный пароль комнаты';
  end if;

  select count(*) into v_player_count
  from public.game_room_players
  where room_code = v_room.code;

  if v_player_count >= v_max_players then
    raise exception 'Комната заполнена';
  end if;

  if exists (
    select 1 from public.game_room_players
    where room_code = v_room.code
      and lower(display_name) = lower(btrim(p_display_name))
      and user_id <> v_user_id
  ) then
    raise exception 'Это имя уже занято';
  end if;

  insert into public.game_room_players(room_code, user_id, display_name)
  values (v_room.code, v_user_id, btrim(p_display_name))
  on conflict (room_code, user_id)
  do update set display_name = excluded.display_name;
end;
$join$;

grant execute on function public.join_game_room(text, text, text) to authenticated;

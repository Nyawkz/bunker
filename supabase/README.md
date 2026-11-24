# Supabase multiplayer setup

This repository currently contains a local-only game prototype. The SQL migration below creates the database foundation for online rooms, player membership, event history, row-level security, and Realtime publication.

## Required one-time dashboard actions

1. In Supabase, open **Authentication → Providers** and enable **Anonymous Sign-Ins**. Players should not need email/password accounts.
2. Open **SQL Editor → New query**.
3. Copy and run the contents of `supabase/migrations/20261124000100_multiplayer_foundation.sql`.
4. In **Database → Replication**, confirm the three `game_*` tables are enabled for Realtime if the publication was not updated automatically.
5. Keep `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SECRET_KEY` server-only. Never prefix them with `NEXT_PUBLIC_`.

## Vercel environment

The Supabase integration has already populated Production variables according to the project owner's dashboard screenshots. The app code still needs to be migrated from localStorage to authenticated Supabase operations before the online game is live. Do not consider this migration alone a completed multiplayer implementation.

Expected browser-safe values:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

Do not expose database passwords, `SUPABASE_SERVICE_ROLE_KEY`, or `SUPABASE_SECRET_KEY`.

## Security note

RLS is enabled on all game tables. The next application layer must use Supabase Auth anonymous sessions and enforce host/player permissions for every game action. Do not add broad public write policies as a shortcut.

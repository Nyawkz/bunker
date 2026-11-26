# Cloudflare migration plan

Status: architecture preparation only. The current production application still depends on Supabase and must not be disconnected until the Cloudflare backend and client adapter are implemented, tested, and deployed.

## Current repository findings

- Next.js 15.5.9 / React 19 / TypeScript.
- `@supabase/supabase-js` is the only runtime dependency besides Next/React.
- `src/features/game/supabase-room.ts` owns room creation, joining, room loading, lobby state writes, realtime subscriptions, private character cards, card reveals, votes, tally, and vote progress.
- `src/features/game/game-client.tsx` directly uses Supabase anonymous auth and the room adapter.
- Three SQL migrations establish rooms, players, private cards, revealed cards, votes, and RPC validation.
- The existing game model supports 2–20 players, room password, lobby/playing/finished states, private character cards, revealed fields, and host-controlled public state.

## Target architecture

- Keep Next.js frontend on Vercel.
- Cloudflare Worker is the public API and WebSocket upgrade entrypoint.
- One SQLite-backed Durable Object instance per room code is the authoritative room actor.
- Durable Object owns membership, host, game state, private cards, revealed cards, votes, and event sequence.
- Use WebSocket Hibernation API for connected players.
- Start without D1: Durable Object SQLite is enough for room state. Add D1 only if cross-room reporting, user profiles, or durable global history becomes a requirement.
- Do not use peer-to-peer for game state. The room Durable Object validates every command and broadcasts only safe public projections.

## Security and protocol requirements

1. The client must obtain a signed room-scoped session from the Worker; never trust a client-supplied user ID or host flag.
2. Room password checks, capacity checks (maximum 20), unique display names, room status, and host-only actions happen in the Durable Object.
3. Private character data is returned only to its owner until a valid reveal or elimination reveal.
4. Public room snapshots must omit private characters, private votes, and unrevealed values.
5. Reveals enforce the room's reveal limit and living-player status.
6. Votes are accepted only from living room members, only for living targets, and only for the current round/runoff candidates.
7. Vote tally is host-only and only available after all living players have voted.
8. Every state-changing command is validated and serialized by the room actor. Include idempotency keys and monotonically increasing event sequence numbers.
9. Reconnect sends a fresh authorized snapshot; WebSocket presence is transient and must not be treated as room membership.
10. Rate-limit room creation and join attempts; use cryptographically secure room codes/session tokens.

## Supabase-to-Cloudflare mapping

| Current Supabase operation | Target Worker / Durable Object command |
| --- | --- |
| create_game_room | POST /rooms |
| join_game_room | POST /rooms/:code/join |
| loadOnlineRoom | GET /rooms/:code/snapshot (public projection) |
| host_update_game_state | WS host.updateState |
| subscribeOnlineRoom | WebSocket room stream |
| save_my_game_character | WS/HTTP player.saveCharacter |
| loadMyGameCharacter | GET /rooms/:code/me/character |
| reveal_my_game_card | WS player.revealCard |
| loadRevealedGameCards | included in public snapshot |
| cast_game_vote | WS player.castVote |
| get_game_vote_tally | WS host.getVoteTally |
| get_game_vote_progress | included in authorized snapshot |
| reveal_eliminated_game_player | WS host.revealEliminatedPlayer |

## Migration sequence

1. Implement and test the Durable Object room engine independently of the frontend.
2. Add a typed Worker API client and session storage adapter to Next.js.
3. Replace the Supabase adapter in the game client while preserving the existing UI and character generator.
4. Test two browsers, 20 simulated clients, room passwords, host authorization, card privacy, reveal limits, vote/runoff behavior, reconnects, and stale/out-of-order messages.
5. Deploy Worker to a Cloudflare staging route and connect a Vercel preview deployment.
6. Only after all acceptance tests pass, switch production environment configuration and remove Supabase integration/dependencies.
7. Keep the Supabase project and migrations intact as a rollback reference until the Cloudflare production release is verified.

## Acceptance criteria

- 2–20 players can create/join a room from separate browsers/networks.
- Room state converges after every command and reconnect.
- No client can read another player's private character before reveal.
- A player cannot vote/reveal after elimination.
- Non-host cannot change public game state or tally votes.
- Password, capacity, unique-name, game-phase, and runoff checks are enforced server-side.
- A disconnected player can rejoin and recover authorized state.
- Production remains on Supabase until all criteria pass.

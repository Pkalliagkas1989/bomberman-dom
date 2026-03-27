# Bomberman DOM

A DOM-based multiplayer Bomberman project built on top of the custom mini-framework included in this repository.

The project uses:

- the in-repo mini-framework for rendering, routing, store updates, input, and socket abstraction
- DOM layers instead of canvas or WebGL
- a Node.js WebSocket server for lobby and authoritative match state

## Current Status

### Stage 1: Framework Foundation

Status: complete

- Hash-based routing is in place for entry, lobby, match, and result screens.
- Store subscriptions are selector-based to limit unnecessary rerenders.
- App updates are batched through `requestAnimationFrame`.
- The framework test suite is included in the main repository test run.

### Stage 2: Lobby And Match Start Flow

Status: complete

- Players enter a nickname before joining the room.
- The lobby shows player count, room status, countdown, and shared chat.
- Matchmaking follows the current brief logic:
  - minimum 2 players
  - maximum 4 players
  - 20 second fill window after the minimum player count is reached
  - 10 second ready countdown after the wait window, or immediately when player 4 joins
  - ready button remains active during the ready countdown

### Stage 3: Core Multiplayer Gameplay

Status: complete

- Server-authoritative movement, bombs, explosions, damage, respawn protection, and match resolution are implemented.
- Players start with 3 lives in corner spawns.
- Destroyible blocks are generated randomly per match while spawn lanes remain safe.
- Mandatory power-ups are implemented:
  - bombs
  - flames
  - speed
- Whole-board DOM rendering is split into terrain, blocks, items, entities, HUD, chat, and diagnostics paths.

### Stage 4: Testing And Audit Prep

Status: in progress

- Automated coverage is in place for framework behavior, board logic, room timing, authoritative match logic, WebSocket integration, and multiplayer stress paths.
- Current automated result: `npm test` passes `28/28`.
- Audit tracking lives in [AUDIT_CHECKLIST.md](AUDIT_CHECKLIST.md).

Manual browser verification is still required for:

- final audit-device confirmation that the whole map is visible at once
- DevTools performance checks
- paint flashing checks
- compositor layer checks

### Stage 5: Bonus Features

Status: not implemented

The current codebase does not include:

- solo / co-op mode
- extra bonus power-ups beyond the mandatory three
- drop power-up on death
- team mode
- ghost / revive style post-death interaction

## Project Structure

```text
bomberman-dom/
  framework/          # Custom framework core and public API
  bomberman/          # Bomberman client, screens, layers, stores, assets
  server/             # WebSocket lobby and authoritative match server
  scripts/            # Local multiplayer stress tooling
  perf/               # Browser performance harness
  tests/              # Framework, gameplay, room, integration, and stress tests
  index.html          # Browser entry point
```

## Running Locally

Install dependencies once:

```bash
npm install
```

Start the WebSocket server:

```bash
npm run server
```

In a second terminal, start a static file server:

```bash
python3 -m http.server 8000
```

Open:

- `http://localhost:8000/` for the game
- `http://localhost:8000/perf/` for the performance harness

## Tests

Run the full test suite:

```bash
npm test
```

Run the WebSocket-heavy integration and stress tests only:

```bash
npm run test:stress
```

Run the scripted stress client:

```bash
npm run stress
```

## Implemented Gameplay Flow

1. Open the game and enter a nickname.
2. Join the lobby and wait for other players while using live chat.
3. With 2 to 3 players, the lobby waits 20 seconds before opening a 10 second ready countdown.
4. With 4 players, the 10 second ready countdown starts immediately.
5. During the countdown, all-ready starts the match early.
6. During the match, players move, place bombs, destroy blocks, collect power-ups, and eliminate each other until one survivor remains.

## Audit Notes

- The audit checklist with question-by-question status is in [AUDIT_CHECKLIST.md](AUDIT_CHECKLIST.md).
- The design and implementation brief used during development is stored in [bomberman_dom_codex_brief.md](bomberman_dom_codex_brief.md).
- The framework stays in-repo because the Bomberman client depends on it directly.

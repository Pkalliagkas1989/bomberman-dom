# Bomberman DOM

A DOM-based Bomberman multiplayer project built on top of a small custom JavaScript framework included in this repository.

The repository contains the framework core, the Bomberman client, the WebSocket game server, performance tooling, and the automated test suite.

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

## Included Features

- Hash-routed nickname, lobby, match, and result screens
- Server-authoritative multiplayer gameplay over WebSockets
- Lobby flow with a 20 second fill window and a 10 second ready countdown
- Lives, bombs, flames, speed power-ups, and winner resolution
- Layered DOM rendering with a static board and isolated hot paths
- Diagnostics overlay and performance/stress tooling
- Framework tests plus gameplay, room, integration, and stress coverage

## Notes

- The framework is intentionally kept in-repo because the Bomberman client depends on it directly.
- The design and implementation brief used during development is stored in `bomberman_dom_codex_brief.md`.

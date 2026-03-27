# Bomberman Audit Checklist

Use this file to track audit readiness item by item.

## Status Legend

- `[ ] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`

Mark exactly one status per question as you verify or fix it.

---

## Functional

### Technology

**1. Inspect the game source code. Was the mini-framework the only technology/framework used to develop the project? Any other framework or technology such as canvas or Web-GL are not allowed.**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: The frontend is built with the local mini-framework and DOM rendering. No canvas, WebGL, or external frontend framework is present.
- Main files: [framework/README.md](framework/README.md), [framework/framework.js](framework/framework.js), [bomberman/app.js](bomberman/app.js), [package.json](package.json)
- Notes: `ws` is used only for the WebSocket server/client test runtime.

### Lobby Flow

**2. Try to open the game. Were you asked for a nickname?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: The entry route renders the nickname form first and blocks lobby flow until nickname submit.
- Main files: [bomberman/screens.js](bomberman/screens.js), [bomberman/app.js](bomberman/app.js), [bomberman/state/uiStore.js](bomberman/state/uiStore.js)

**3. After entering your nickname, were you redirected to a waiting page presenting a player counter?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Nickname submit navigates to `/lobby`, and the lobby screen renders player count and room capacity from lobby state.
- Main files: [bomberman/app.js](bomberman/app.js), [bomberman/screens.js](bomberman/screens.js), [bomberman/state/lobbyStore.js](bomberman/state/lobbyStore.js), [server/rooms/gameRoom.js](server/rooms/gameRoom.js)

**4. After entering your nickname, did you have access to a chat?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Lobby runtime mounts the shared chat panel immediately on the lobby screen.
- Main files: [bomberman/app.js](bomberman/app.js), [bomberman/layers.js](bomberman/layers.js), [bomberman/state/chatStore.js](bomberman/state/chatStore.js)

**5. Try to enter with another user (in another browser or in private browser). Did the player counter increment by 1?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Server join handling adds the player to the room and broadcasts a fresh lobby snapshot with updated `playerCount`.
- Main files: [server/index.js](server/index.js), [server/rooms/gameRoom.js](server/rooms/gameRoom.js), [server/ws/protocol.js](server/ws/protocol.js)

**6. After entering with another user, can all users chat with each other in real time (using websockets)?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Chat messages go through the WebSocket server and are broadcast back to all room sockets.
- Main files: [bomberman/network/socketClient.js](bomberman/network/socketClient.js), [bomberman/app.js](bomberman/app.js), [server/index.js](server/index.js), [server/rooms/gameRoom.js](server/rooms/gameRoom.js)

**7. Wait 20 seconds with two users in the waiting page. After 20 seconds, did you get 10 second game start countdown?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Room logic waits `20_000ms` after minimum players are reached, then opens a `10_000ms` ready countdown.
- Main files: [server/rooms/gameRoom.js](server/rooms/gameRoom.js), [tests/lobby-room.test.mjs](tests/lobby-room.test.mjs), [tests/server-integration.test.mjs](tests/server-integration.test.mjs)

**8. After the 10 seconds did the game start?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: When the ready deadline expires, the room starts the match and the server broadcasts `match_started` plus the initial game state.
- Main files: [server/rooms/gameRoom.js](server/rooms/gameRoom.js), [server/index.js](server/index.js), [tests/lobby-room.test.mjs](tests/lobby-room.test.mjs)

**9. Try to enter with 4 different users in the waiting page. As soon as the fourth player entered, did you get 10 second game start countdown?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: The room opens the ready countdown immediately when `playerCount === 4`, without waiting out the 20 second window.
- Main files: [server/rooms/gameRoom.js](server/rooms/gameRoom.js), [tests/lobby-room.test.mjs](tests/lobby-room.test.mjs)

### Gameplay

**10. While playing the game, are you able to move and place bombs?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Keyboard input sends movement and bomb intents through the socket client, and the authoritative match consumes them.
- Main files: [bomberman/app.js](bomberman/app.js), [bomberman/network/socketClient.js](bomberman/network/socketClient.js), [server/index.js](server/index.js), [server/game/serverMatch.js](server/game/serverMatch.js)

**11. Can players see the whole map at once?**

- `[ ] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[x] MANUAL CHECK`
- Code hint: The board is rendered as one fixed 15x13 stage. On smaller screens the shell allows horizontal scrolling, so this needs audit-device confirmation.
- Main files: [bomberman/screens.js](bomberman/screens.js), [bomberman/style.css](bomberman/style.css), [bomberman/layers.js](bomberman/layers.js)

**12. Try placing a bomb and standing by it when it explodes. Did you lose 1 of your 3 lives?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Players start with 3 lives and explosion damage removes one life, then respawns the player with temporary protection if lives remain.
- Main files: [server/game/serverMatch.js](server/game/serverMatch.js), [tests/server-match.test.mjs](tests/server-match.test.mjs)

**13. Try to lose all your 3 lives. Did you lose the game and are not able to play anymore?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: A player hitting zero lives is marked `eliminated` and no longer accepts movement/bomb input in the authoritative match.
- Main files: [server/game/serverMatch.js](server/game/serverMatch.js), [tests/server-match.test.mjs](tests/server-match.test.mjs)

**14. Try placing a bomb next to another player. Did the other player lose a life when the bomb exploded?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Explosion tiles are shared across all players, and any non-shielded player standing on those tiles takes damage.
- Main files: [server/game/serverMatch.js](server/game/serverMatch.js), [tests/server-match.test.mjs](tests/server-match.test.mjs)

**15. Place a bomb next to a destroyable block. Did the block disappear when the bomb exploded?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Blast propagation destroys `brick` tiles and updates the authoritative board snapshot.
- Main files: [server/game/serverMatch.js](server/game/serverMatch.js), [bomberman/game.js](bomberman/game.js), [tests/server-match.test.mjs](tests/server-match.test.mjs)

**16. Try to destroy every block on the map. Did the power ups appear in place of some of the blocks?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Destroyed bricks roll a spawn chance and create power-up entities on the cleared cells.
- Main files: [server/game/serverMatch.js](server/game/serverMatch.js), [bomberman/powerUps.js](bomberman/powerUps.js), [tests/server-match.test.mjs](tests/server-match.test.mjs)

**17. Can you confirm that there are at least 3 types of power ups?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Three power-up types are implemented and rendered: bombs, flames, and speed.
- Main files: [bomberman/powerUps.js](bomberman/powerUps.js), [server/game/serverMatch.js](server/game/serverMatch.js), [bomberman/layers.js](bomberman/layers.js)
- Notes: `bombs`, `flames`, `speed`.

### Performance / Rendering

**18. Open the Dev Tool in the Performance tab. Does the game run without frame drops?**

- `[ ] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[x] MANUAL CHECK`
- Code hint: Updates are split into terrain, blocks, items, entities, HUD, chat, and diagnostics, and animation uses `requestAnimationFrame`.
- Main files: [framework/core/app.js](framework/core/app.js), [bomberman/layers.js](bomberman/layers.js), [bomberman/debug/diagnostics.js](bomberman/debug/diagnostics.js), [perf/harness.js](perf/harness.js)

**19. Open the Dev Tool in the Performance tab. Does the game run at or around 60fps?**

- `[ ] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[x] MANUAL CHECK`
- Code hint: The render loop is frame-based and diagnostics track FPS, but the real answer depends on browser hardware and runtime behavior.
- Main files: [framework/core/app.js](framework/core/app.js), [bomberman/layers.js](bomberman/layers.js), [bomberman/debug/diagnostics.js](bomberman/debug/diagnostics.js), [perf/harness.js](perf/harness.js)

**20. Open the Dev Tool in the performance tab and select the option rendering with the paint ON. Is paint used as little as possible?**

- `[ ] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[x] MANUAL CHECK`
- Code hint: Static terrain is rendered once, while hot updates are isolated to block, item, entity, and HUD layers to reduce unnecessary repaints.
- Main files: [bomberman/layers.js](bomberman/layers.js), [bomberman/style.css](bomberman/style.css), [framework/core/renderer.js](framework/core/renderer.js)

**21. Open the Dev Tool in the performance tab and select the option rendering with the layer ON. Are layers used as little as possible?**

- `[ ] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[x] MANUAL CHECK`
- Code hint: The board uses separate DOM roots for terrain, blocks, items, and entities. This is intentional, but only DevTools can confirm whether the browser is creating too many compositor layers.
- Main files: [bomberman/screens.js](bomberman/screens.js), [bomberman/layers.js](bomberman/layers.js), [bomberman/style.css](bomberman/style.css)

**22. Are layers being promoted properly?**

- `[ ] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[x] MANUAL CHECK`
- Code hint: Moving entities use transform-driven motion and `translate3d`, which is the right direction for compositor promotion, but this still needs browser inspection.
- Main files: [bomberman/layers.js](bomberman/layers.js), [bomberman/style.css](bomberman/style.css)

---

## Bonus

**23. Is there a Solo + Co-Op mode in the game as described in the subject?**

- `[ ] PASS`
- `[x] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: No solo/co-op game mode or AI gameplay path is implemented.
- Main files: [bomberman/screens.js](bomberman/screens.js), [bomberman/app.js](bomberman/app.js), [server/game/serverMatch.js](server/game/serverMatch.js)

**24. Are 2 or more extra power ups, as described in the subject's bonus section, implemented?**

- `[ ] PASS`
- `[x] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Only the three mandatory power-ups are implemented. No bonus power-up set exists.
- Main files: [bomberman/powerUps.js](bomberman/powerUps.js), [server/game/serverMatch.js](server/game/serverMatch.js), [bomberman/layers.js](bomberman/layers.js)

**25. When a player dies, is a random power up release as described in the subject's bonus section?**

- `[ ] PASS`
- `[x] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: On death, players lose lives or become eliminated, but there is no drop-on-death power-up logic.
- Main files: [server/game/serverMatch.js](server/game/serverMatch.js)

**26. Is there a team mode implemented?**

- `[ ] PASS`
- `[x] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: No team assignment, team win logic, or 2v2 lobby/match flow is present.
- Main files: [server/rooms/gameRoom.js](server/rooms/gameRoom.js), [server/game/serverMatch.js](server/game/serverMatch.js), [bomberman/screens.js](bomberman/screens.js)

**27. Can the player interact with the game after death as described in the subject's bonus section?**

- `[ ] PASS`
- `[x] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Eliminated players are blocked from movement and bomb placement, and no ghost/revive mechanic exists.
- Main files: [server/game/serverMatch.js](server/game/serverMatch.js), [bomberman/layers.js](bomberman/layers.js)

**28. Do you think in general this project is well done?**

- `[x] PASS`
- `[ ] NEEDS TO BE FIXED`
- `[ ] MANUAL CHECK`
- Code check: Core mandatory scope is implemented with passing tests, clear room/match separation, and layered DOM rendering.
- Main files: [tests/](tests), [server/rooms/gameRoom.js](server/rooms/gameRoom.js), [server/game/serverMatch.js](server/game/serverMatch.js), [bomberman/layers.js](bomberman/layers.js)
- Notes: Remaining uncertainty is the real-browser performance verification.

---

## Verification Notes

- Automated suite currently passes: `npm test`
- Last verified result: `28/28` passing tests
- File to update during audit prep: this checklist

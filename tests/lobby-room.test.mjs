import assert from "node:assert/strict";
import test from "node:test";

import { GameRoom, ROOM_CONSTANTS } from "../server/rooms/gameRoom.js";

function createNowController(startMs = 0) {
  let current = startMs;
  return {
    now() {
      return current;
    },
    advance(ms) {
      current += ms;
      return current;
    }
  };
}

test("room enters ready check as soon as the minimum player count is reached", () => {
  const clock = createNowController();
  const room = new GameRoom({ now: () => clock.now() });

  assert.equal(room.addPlayer({ id: "a", nickname: "Alpha" }).ok, true);
  assert.equal(room.addPlayer({ id: "b", nickname: "Bravo" }).ok, true);

  const snapshot = room.getLobbySnapshot();
  assert.equal(snapshot.status, "ready_check");
  assert.equal(snapshot.readyCount, 0);
  assert.equal(snapshot.countdownSeconds, ROOM_CONSTANTS.READY_CHECK_TIMEOUT_MS / 1000);
});

test("match starts immediately when every player marks ready", () => {
  const clock = createNowController();
  const room = new GameRoom({ now: () => clock.now() });

  room.addPlayer({ id: "a", nickname: "Alpha" });
  room.addPlayer({ id: "b", nickname: "Bravo" });

  const firstReady = room.setPlayerReady("a", true);
  let snapshot = room.getLobbySnapshot();

  assert.equal(firstReady.ok, true);
  assert.equal(firstReady.matchStarted, false);
  assert.equal(snapshot.readyCount, 1);
  assert.equal(snapshot.players.find(player => player.id === "a")?.ready, true);

  const secondReady = room.setPlayerReady("b", true);
  snapshot = room.getLobbySnapshot();

  assert.equal(secondReady.ok, true);
  assert.equal(secondReady.matchStarted, true);
  assert.equal(snapshot.status, "in_game");
  assert.equal(snapshot.countdownSeconds, 0);
});

test("ready check cancels if player count drops below minimum", () => {
  const clock = createNowController();
  const room = new GameRoom({ now: () => clock.now() });

  room.addPlayer({ id: "a", nickname: "Alpha" });
  room.addPlayer({ id: "b", nickname: "Bravo" });

  let snapshot = room.getLobbySnapshot();
  assert.equal(snapshot.status, "ready_check");

  room.removePlayer("b");
  snapshot = room.getLobbySnapshot();

  assert.equal(snapshot.status, "waiting_for_players");
  assert.equal(snapshot.countdownSeconds, null);
});

test("match starts when the 90 second fallback expires", () => {
  const clock = createNowController();
  const room = new GameRoom({ now: () => clock.now() });

  room.addPlayer({ id: "a", nickname: "Alpha" });
  room.addPlayer({ id: "b", nickname: "Bravo" });

  clock.advance(ROOM_CONSTANTS.READY_CHECK_TIMEOUT_MS);
  const update = room.updateState();
  const snapshot = room.getLobbySnapshot();

  assert.equal(update.matchStarted, true);
  assert.equal(snapshot.status, "in_game");
  assert.equal(snapshot.countdownSeconds, 0);
});

test("match_over returns to lobby after the hold window", () => {
  const clock = createNowController();
  const room = new GameRoom({ now: () => clock.now() });

  room.addPlayer({ id: "a", nickname: "Alpha" });
  room.addPlayer({ id: "b", nickname: "Bravo" });
  room.startMatch(clock.now());
  room.match.state.phase = "match_over";
  room.match.state.winnerNickname = "Alpha";
  room.matchEndedAtMs = clock.now();

  let snapshot = room.getLobbySnapshot();
  assert.equal(snapshot.status, "match_over");

  clock.advance(ROOM_CONSTANTS.MATCH_OVER_HOLD_MS);
  const update = room.updateState();
  snapshot = room.getLobbySnapshot();

  assert.equal(update.changed, true);
  assert.equal(room.hasMatch(), false);
  assert.equal(snapshot.status, "ready_check");
  assert.equal(snapshot.readyCount, 0);
  assert.equal(snapshot.players.every(player => player.ready === false), true);
});

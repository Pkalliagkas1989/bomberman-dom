import assert from "node:assert/strict";
import test from "node:test";

import { MESSAGE_TYPES } from "../bomberman/network/messageTypes.js";
import { createBombermanServer } from "../server/index.js";
import { createSocketClient } from "./helpers/socketHarness.mjs";

test("websocket server syncs ready check, chat, gameplay, debug stats, and disconnect win flow", async () => {
  const runtime = createBombermanServer({
    port: 0,
    lobbyTickMs: 25,
    debugTickMs: 120,
    roomOptions: {
      waitForReadyCheckMs: 80,
      readyCountdownMs: 120
    },
    silent: true
  });
  const url = `ws://127.0.0.1:${runtime.getPort()}`;
  const alpha = createSocketClient(url);
  const bravo = createSocketClient(url);

  try {
    await Promise.all([alpha.waitForOpen(), bravo.waitForOpen()]);

    alpha.send({
      type: MESSAGE_TYPES.JOIN_ROOM,
      payload: { nickname: "Alpha" }
    });
    bravo.send({
      type: MESSAGE_TYPES.JOIN_ROOM,
      payload: { nickname: "Bravo" }
    });

    const alphaLobby = await alpha.waitFor(
      message => message.type === MESSAGE_TYPES.LOBBY_STATE && message.payload.playerCount === 2
    );
    const bravoLobby = await bravo.waitFor(
      message => message.type === MESSAGE_TYPES.LOBBY_STATE && message.payload.playerCount === 2
    );

    assert.equal(alphaLobby.payload.status, "waiting_for_countdown");
    assert.equal(alphaLobby.payload.readyCount, 0);
    assert.equal(bravoLobby.payload.players.length, 2);
    assert.equal(bravoLobby.payload.countdownSeconds, 1);

    const readyCheckLobby = await alpha.waitFor(
      message => message.type === MESSAGE_TYPES.LOBBY_STATE && message.payload.status === "ready_check",
      1500
    );
    assert.equal(readyCheckLobby.payload.countdownSeconds, 1);

    alpha.send({
      type: MESSAGE_TYPES.SET_READY,
      payload: { ready: true }
    });

    const readyLobby = await alpha.waitFor(
      message => message.type === MESSAGE_TYPES.LOBBY_STATE && message.payload.readyCount === 1
    );
    assert.equal(readyLobby.payload.players.find(player => player.nickname === "Alpha")?.ready, true);

    alpha.send({
      type: MESSAGE_TYPES.CHAT_MESSAGE,
      payload: { text: "ready" }
    });

    const alphaChat = await alpha.waitFor(
      message => message.type === MESSAGE_TYPES.CHAT_MESSAGE && message.payload.text === "ready"
    );
    const bravoChat = await bravo.waitFor(
      message => message.type === MESSAGE_TYPES.CHAT_MESSAGE && message.payload.text === "ready"
    );

    assert.equal(alphaChat.payload.sender, "Alpha");
    assert.equal(bravoChat.payload.sender, "Alpha");

    bravo.send({
      type: MESSAGE_TYPES.SET_READY,
      payload: { ready: true }
    });

    await alpha.waitFor(message => message.type === MESSAGE_TYPES.MATCH_STARTED);
    const initialGameState = await alpha.waitFor(
      message => message.type === MESSAGE_TYPES.GAME_STATE && Array.isArray(message.payload.board)
    );

    assert.equal(initialGameState.payload.players.length, 2);
    assert.equal(initialGameState.payload.phase, "playing");

    alpha.send({
      type: MESSAGE_TYPES.INPUT,
      payload: { direction: "right" }
    });

    const movedState = await alpha.waitFor(
      message => message.type === MESSAGE_TYPES.GAME_STATE
        && message.payload.players.some(player => player.nickname === "Alpha" && player.x === 2 && player.y === 1)
    );
    assert.ok(movedState.payload.players.some(player => player.nickname === "Alpha" && player.x === 2));

    alpha.send({
      type: MESSAGE_TYPES.PLACE_BOMB,
      payload: {}
    });

    const bombState = await alpha.waitFor(
      message => message.type === MESSAGE_TYPES.GAME_STATE && message.payload.bombs.length === 1
    );
    assert.equal(bombState.payload.bombs[0].ownerId != null, true);

    const debugStats = await alpha.waitFor(
      message => message.type === MESSAGE_TYPES.DEBUG_STATS,
      1500
    );
    assert.equal(typeof debugStats.payload.avgGameTickMs, "number");
    assert.equal(debugStats.payload.activeClients, 2);

    await bravo.close();
    const matchEnded = await alpha.waitFor(
      message => message.type === MESSAGE_TYPES.MATCH_ENDED && message.payload.winnerNickname === "Alpha",
      2500
    );

    assert.equal(matchEnded.payload.phase, "match_over");
    assert.equal(runtime.getMetrics().roomStatus === "in_game" || runtime.getMetrics().roomStatus === "match_over", true);
  } finally {
    await Promise.allSettled([alpha.close(), bravo.close()]);
    await runtime.close();
  }
});

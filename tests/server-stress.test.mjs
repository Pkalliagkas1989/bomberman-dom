import assert from "node:assert/strict";
import test from "node:test";

import { MESSAGE_TYPES } from "../bomberman/network/messageTypes.js";
import { createBombermanServer } from "../server/index.js";
import { createSocketClient, sleep } from "./helpers/socketHarness.mjs";

const NICKNAMES = ["Alpha", "Bravo", "Charlie", "Delta"];
const OPENING_DIRECTIONS = ["right", "left", "up", "up"];

test("four clients can play concurrently without errors and produce diagnostics", async () => {
  const runtime = createBombermanServer({
    port: 0,
    debugTickMs: 150,
    silent: true
  });
  const url = `ws://127.0.0.1:${runtime.getPort()}`;
  const clients = NICKNAMES.map(() => createSocketClient(url));

  try {
    await Promise.all(clients.map(client => client.waitForOpen()));

    clients.forEach((client, index) => {
      client.send({
        type: MESSAGE_TYPES.JOIN_ROOM,
        payload: { nickname: NICKNAMES[index] }
      });
    });

    await Promise.all(
      clients.map(client => client.waitFor(
        message => message.type === MESSAGE_TYPES.LOBBY_STATE && message.payload.playerCount === 4
      ))
    );

    clients.forEach(client => {
      client.send({
        type: MESSAGE_TYPES.SET_READY,
        payload: { ready: true }
      });
    });

    await Promise.all(clients.map(client => client.waitFor(
      message => message.type === MESSAGE_TYPES.MATCH_STARTED
    )));
    await Promise.all(clients.map(client => client.waitFor(
      message => message.type === MESSAGE_TYPES.GAME_STATE && Array.isArray(message.payload.board)
    )));

    OPENING_DIRECTIONS.forEach((direction, index) => {
      clients[index].send({
        type: MESSAGE_TYPES.INPUT,
        payload: { direction }
      });
    });
    await sleep(220);

    clients.forEach(client => {
      client.send({
        type: MESSAGE_TYPES.PLACE_BOMB,
        payload: {}
      });
    });
    await sleep(220);

    OPENING_DIRECTIONS.forEach((direction, index) => {
      clients[index].send({
        type: MESSAGE_TYPES.INPUT,
        payload: { direction: null }
      });
    });

    const debugStats = await clients[0].waitFor(
      message => message.type === MESSAGE_TYPES.DEBUG_STATS && message.payload.activeClients === 4,
      2000
    );

    assert.ok(debugStats.payload.gameBroadcastsPerSecond > 0);
    assert.ok(debugStats.payload.outboundMessagesPerSecond > 0);
    assert.equal(debugStats.payload.errorMessagesPerSecond, 0);

    clients.forEach(client => {
      const gameStateCount = client.history.filter(message => message.type === MESSAGE_TYPES.GAME_STATE).length;
      const errorCount = client.history.filter(message => message.type === MESSAGE_TYPES.ERROR).length;

      assert.ok(gameStateCount >= 2);
      assert.equal(errorCount, 0);
    });
  } finally {
    await Promise.allSettled(clients.map(client => client.close()));
    await runtime.close();
  }
});

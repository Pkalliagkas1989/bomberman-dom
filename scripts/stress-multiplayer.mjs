import { MESSAGE_TYPES } from "../bomberman/network/messageTypes.js";
import { createBombermanServer } from "../server/index.js";
import { createSocketClient, sleep } from "../tests/helpers/socketHarness.mjs";

const NICKNAMES = ["Alpha", "Bravo", "Charlie", "Delta"];
const OPENING_DIRECTIONS = ["right", "left", "up", "up"];

async function main() {
  const runtime = createBombermanServer({
    port: 0,
    debugTickMs: 250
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

    runtime.forceStartMatch();
    await Promise.all(clients.map(client => client.waitFor(message => message.type === MESSAGE_TYPES.MATCH_STARTED)));
    await Promise.all(clients.map(client => client.waitFor(
      message => message.type === MESSAGE_TYPES.GAME_STATE && Array.isArray(message.payload.board)
    )));

    for (let cycle = 0; cycle < 6; cycle += 1) {
      OPENING_DIRECTIONS.forEach((direction, index) => {
        clients[index].send({
          type: MESSAGE_TYPES.INPUT,
          payload: { direction }
        });
      });

      if (cycle % 2 === 0) {
        clients.forEach(client => {
          client.send({
            type: MESSAGE_TYPES.PLACE_BOMB,
            payload: {}
          });
        });
      }

      await sleep(180);
    }

    OPENING_DIRECTIONS.forEach((direction, index) => {
      clients[index].send({
        type: MESSAGE_TYPES.INPUT,
        payload: { direction: null }
      });
    });

    await sleep(400);

    const metrics = runtime.getMetrics();
    const summary = clients.map((client, index) => ({
      nickname: NICKNAMES[index],
      gameStates: client.history.filter(message => message.type === MESSAGE_TYPES.GAME_STATE).length,
      errors: client.history.filter(message => message.type === MESSAGE_TYPES.ERROR).length
    }));

    console.log("Stress summary");
    console.table(summary);
    console.log("Server metrics");
    console.table(metrics);
  } finally {
    await Promise.allSettled(clients.map(client => client.close()));
    await runtime.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

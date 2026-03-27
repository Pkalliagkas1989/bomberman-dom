import assert from "node:assert/strict";
import test from "node:test";

import { TILE_BRICK, TILE_FLOOR } from "../bomberman/game.js";
import { POWER_UP_TYPES } from "../bomberman/powerUps.js";
import { ServerMatch, MATCH_CONSTANTS } from "../server/game/serverMatch.js";

function createMatch(options = {}) {
  return new ServerMatch({
    players: [
      { id: "a", nickname: "Alpha", slot: 1 },
      { id: "b", nickname: "Bravo", slot: 2 }
    ],
    ...options
  });
}

function getPlayer(snapshot, playerId) {
  return snapshot.players.find(player => player.id === playerId);
}

test("players spawn in their assigned corners with starting lives", () => {
  const match = createMatch();
  const snapshot = match.getSnapshot({ includeBoard: true });

  assert.equal(snapshot.width, 15);
  assert.equal(snapshot.height, 13);
  assert.ok(Array.isArray(snapshot.board));

  assert.deepEqual(
    snapshot.players.map(player => ({
      id: player.id,
      x: player.x,
      y: player.y,
      lives: player.lives
    })),
    [
      { id: "a", x: 1, y: 1, lives: MATCH_CONSTANTS.STARTING_LIVES },
      { id: "b", x: 13, y: 1, lives: MATCH_CONSTANTS.STARTING_LIVES }
    ]
  );
});

test("direction input moves a player on the authoritative tick", () => {
  const match = createMatch();

  match.setInputDirection("a", "right");
  match.tick(MATCH_CONSTANTS.MOVE_INTERVAL_MS);

  const snapshot = match.getSnapshot();
  assert.equal(getPlayer(snapshot, "a").x, 2);
  assert.equal(getPlayer(snapshot, "a").y, 1);
});

test("idle ticks without gameplay changes do not require a broadcast", () => {
  const match = createMatch();

  match.state.players.forEach(player => {
    player.respawnProtectionMs = 0;
  });

  const result = match.tick(80);

  assert.equal(result.changed, false);
  assert.equal(result.boardChanged, false);
  assert.equal(result.ended, false);
});

test("bomb explosions remove a life and respawn the player with protection", () => {
  const match = createMatch();

  match.state.players.forEach(player => {
    player.respawnProtectionMs = 0;
  });

  match.queueBombPlacement("a");
  match.tick(0);
  match.tick(MATCH_CONSTANTS.BOMB_TIMER_MS);

  const snapshot = match.getSnapshot();
  const alpha = getPlayer(snapshot, "a");

  assert.equal(alpha.lives, MATCH_CONSTANTS.STARTING_LIVES - 1);
  assert.equal(alpha.x, 1);
  assert.equal(alpha.y, 1);
  assert.equal(alpha.shielded, true);
  assert.equal(snapshot.bombs.length, 0);
  assert.ok(snapshot.explosions.length > 0);
});

test("destroyed bricks can spawn power-ups", () => {
  const match = createMatch({ random: () => 0.1 });
  const alpha = match.state.players.find(player => player.id === "a");
  const board = match.state.board.map(row => row.slice());

  alpha.respawnProtectionMs = 0;
  board[1][2] = TILE_FLOOR;
  board[1][3] = TILE_BRICK;
  board[2][1] = TILE_FLOOR;
  board[3][1] = TILE_FLOOR;
  match.state.board = board;

  match.queueBombPlacement("a");
  match.tick(0);
  alpha.x = 1;
  alpha.y = 3;
  match.tick(MATCH_CONSTANTS.BOMB_TIMER_MS);

  const snapshot = match.getSnapshot({ includeBoard: true });

  assert.equal(snapshot.board[1][3], TILE_FLOOR);
  assert.equal(snapshot.powerUps.length, 1);
  assert.equal(snapshot.powerUps[0].type, POWER_UP_TYPES.BOMBS);
  assert.equal(snapshot.powerUps[0].x, 3);
  assert.equal(snapshot.powerUps[0].y, 1);
});

test("players collect bombs, flames, and speed power-ups", () => {
  const match = createMatch();
  const alpha = match.state.players.find(player => player.id === "a");

  alpha.respawnProtectionMs = 0;

  match.state.powerUps = [
    { id: "bomb-up", type: POWER_UP_TYPES.BOMBS, x: alpha.x, y: alpha.y }
  ];
  match.tick(0);
  assert.equal(alpha.bombLimit, MATCH_CONSTANTS.STARTING_BOMB_LIMIT + 1);

  match.state.powerUps = [
    { id: "flame-up", type: POWER_UP_TYPES.FLAMES, x: alpha.x, y: alpha.y }
  ];
  match.tick(0);
  assert.equal(alpha.blastRadius, MATCH_CONSTANTS.STARTING_BLAST_RADIUS + 1);

  match.state.powerUps = [
    { id: "speed-up", type: POWER_UP_TYPES.SPEED, x: alpha.x, y: alpha.y }
  ];
  match.tick(0);
  assert.equal(alpha.speedLevel, 1);
  assert.equal(alpha.moveIntervalMs, MATCH_CONSTANTS.MOVE_INTERVAL_MS - MATCH_CONSTANTS.SPEED_POWER_UP_DELTA_MS);
  assert.equal(match.getSnapshot().powerUps.length, 0);
});

test("respawn protection prevents repeated damage while flames persist", () => {
  const match = createMatch();

  match.state.players.forEach(player => {
    player.respawnProtectionMs = 0;
  });

  match.queueBombPlacement("a");
  match.tick(0);
  match.tick(MATCH_CONSTANTS.BOMB_TIMER_MS);

  const livesAfterHit = getPlayer(match.getSnapshot(), "a").lives;
  match.tick(100);

  assert.equal(getPlayer(match.getSnapshot(), "a").lives, livesAfterHit);
});

test("the match ends when one surviving player remains", () => {
  const match = createMatch();
  const alpha = match.state.players.find(player => player.id === "a");
  const bravo = match.state.players.find(player => player.id === "b");

  alpha.respawnProtectionMs = 0;
  bravo.respawnProtectionMs = 0;
  bravo.lives = 1;
  bravo.x = alpha.x;
  bravo.y = alpha.y;
  bravo.spawnX = alpha.x;
  bravo.spawnY = alpha.y;

  match.queueBombPlacement("a");
  match.tick(0);

  alpha.x += 2;

  const result = match.tick(MATCH_CONSTANTS.BOMB_TIMER_MS);
  const snapshot = match.getSnapshot();

  assert.equal(result.ended, true);
  assert.equal(snapshot.phase, "match_over");
  assert.equal(snapshot.winnerId, "a");
  assert.equal(snapshot.winnerNickname, "Alpha");
  assert.equal(getPlayer(snapshot, "b").eliminated, true);
});

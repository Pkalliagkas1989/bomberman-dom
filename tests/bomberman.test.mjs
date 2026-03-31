import assert from "node:assert/strict";
import test from "node:test";

import {
  TILE_BRICK,
  TILE_FLOOR,
  TILE_WALL,
  advanceGameState,
  collectExplosionTiles,
  createBoard,
  createInitialGameState,
  placeBomb
} from "../bomberman/game.js";
import { applyGameSnapshot, gameStore, resetGameState } from "../bomberman/state/gameStore.js";

test("createBoard keeps player and enemy spawn lanes open", () => {
  const board = createBoard();

  assert.equal(board[1][1], TILE_FLOOR);
  assert.equal(board[1][2], TILE_FLOOR);
  assert.equal(board[2][1], TILE_FLOOR);
  assert.equal(board[1][board[0].length - 2], TILE_FLOOR);
  assert.equal(board[board.length - 2][1], TILE_FLOOR);
  assert.equal(board[board.length - 2][board[0].length - 2], TILE_FLOOR);
});

test("createBoard uses the provided random source for destructible blocks", () => {
  const denseBoard = createBoard(7, 7, () => 0.1);
  const sparseBoard = createBoard(7, 7, () => 0.9);

  assert.equal(denseBoard[1][3], TILE_BRICK);
  assert.equal(sparseBoard[1][3], TILE_FLOOR);
});

test("collectExplosionTiles stops at bricks and walls", () => {
  const board = [
    [TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL],
    [TILE_WALL, TILE_FLOOR, TILE_FLOOR, TILE_BRICK, TILE_WALL],
    [TILE_WALL, TILE_FLOOR, TILE_FLOOR, TILE_FLOOR, TILE_WALL],
    [TILE_WALL, TILE_FLOOR, TILE_WALL, TILE_FLOOR, TILE_WALL],
    [TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL]
  ];

  const tiles = collectExplosionTiles(board, 2, 2, 2);
  const keys = new Set(tiles.map(tile => `${tile.x}:${tile.y}`));

  assert.deepEqual(
    [...keys].sort(),
    ["1:2", "2:1", "2:2", "3:2"].sort()
  );
});

test("placeBomb respects the one-bomb player limit", () => {
  const initialState = createInitialGameState();
  const withBomb = placeBomb(initialState);
  const unchanged = placeBomb(withBomb);

  assert.equal(withBomb.bombs.length, 1);
  assert.equal(unchanged, withBomb);
});

test("advanceGameState detonates bombs, destroys bricks, and chains nearby bombs", () => {
  const state = {
    width: 5,
    height: 5,
    phase: "playing",
    tick: 0,
    elapsedMs: 0,
    board: [
      [TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL],
      [TILE_WALL, TILE_FLOOR, TILE_FLOOR, TILE_FLOOR, TILE_WALL],
      [TILE_WALL, TILE_FLOOR, TILE_FLOOR, TILE_BRICK, TILE_WALL],
      [TILE_WALL, TILE_FLOOR, TILE_FLOOR, TILE_FLOOR, TILE_WALL],
      [TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL, TILE_WALL]
    ],
    player: {
      x: 3,
      y: 3,
      alive: true,
      moveCooldownMs: 0,
      bombLimit: 1,
      blastRadius: 2
    },
    enemies: [{ id: 1, x: 1, y: 3, moveCooldownMs: 999, directionName: "up" }],
    bombs: [
      { id: 1, x: 2, y: 2, timerMs: 10, radius: 1, owner: "player" },
      { id: 2, x: 1, y: 2, timerMs: 999, radius: 1, owner: "player" }
    ],
    explosions: [],
    score: 0,
    stats: {
      bricksDestroyed: 0,
      enemiesDefeated: 0
    }
  };

  const nextState = advanceGameState(state, { direction: null }, 16);

  assert.equal(nextState.bombs.length, 0);
  assert.equal(nextState.board[2][3], TILE_FLOOR);
  assert.equal(nextState.enemies.length, 0);
  assert.equal(nextState.phase, "won");
  assert.equal(nextState.stats.bricksDestroyed, 1);
  assert.equal(nextState.stats.enemiesDefeated, 1);
});

test("applyGameSnapshot preserves references for unchanged gameplay slices", () => {
  resetGameState();

  try {
    const initialState = gameStore.getState();
    const snapshot = {
      width: initialState.width,
      height: initialState.height,
      phase: "playing",
      elapsedMs: 1250,
      board: initialState.board.map(row => row.slice()),
      players: [
        {
          id: "p1",
          nickname: "Alpha",
          slot: 1,
          x: 1,
          y: 1,
          lives: 3,
          alive: true,
          eliminated: false,
          bombLimit: 1,
          blastRadius: 2,
          moveIntervalMs: 140,
          speedLevel: 0,
          shielded: false
        }
      ],
      bombs: [{ id: "bomb-1", x: 2, y: 1, ownerId: "p1" }],
      explosions: [{ x: 3, y: 1 }],
      powerUps: [{ id: "powerup-1", type: "bombs", x: 4, y: 1 }],
      winnerId: null,
      winnerNickname: null
    };

    applyGameSnapshot(snapshot, "Alpha");
    const firstAppliedState = gameStore.getState();

    applyGameSnapshot(
      {
        ...snapshot,
        board: snapshot.board.map(row => row.slice()),
        players: snapshot.players.map(player => ({ ...player })),
        bombs: snapshot.bombs.map(bomb => ({ ...bomb })),
        explosions: snapshot.explosions.map(explosion => ({ ...explosion })),
        powerUps: snapshot.powerUps.map(powerUp => ({ ...powerUp }))
      },
      "Alpha"
    );
    const secondAppliedState = gameStore.getState();

    assert.equal(secondAppliedState.board, firstAppliedState.board);
    assert.equal(secondAppliedState.players, firstAppliedState.players);
    assert.equal(secondAppliedState.bombs, firstAppliedState.bombs);
    assert.equal(secondAppliedState.explosions, firstAppliedState.explosions);
    assert.equal(secondAppliedState.powerUps, firstAppliedState.powerUps);
  } finally {
    resetGameState();
  }
});

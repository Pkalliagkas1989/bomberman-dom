import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  TILE_BRICK,
  TILE_FLOOR,
  TILE_WALL,
  cellKey,
  collectExplosionTiles,
  createBoard
} from "../../bomberman/game.js";
import { POWER_UP_ORDER, POWER_UP_TYPES } from "../../bomberman/powerUps.js";

const MOVE_INTERVAL_MS = 140;
const MIN_MOVE_INTERVAL_MS = 80;
const SPEED_POWER_UP_DELTA_MS = 18;
const BOMB_TIMER_MS = 1800;
const EXPLOSION_DURATION_MS = 320;
const STARTING_LIVES = 3;
const STARTING_BOMB_LIMIT = 1;
const STARTING_BLAST_RADIUS = 2;
const RESPAWN_PROTECTION_MS = 1200;
const POWER_UP_SPAWN_CHANCE = 0.45;

const DIRECTIONS = {
  up: { dx: 0, dy: -1 },
  right: { dx: 1, dy: 0 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 }
};

const SPAWN_BY_SLOT = {
  1: { x: 1, y: 1 },
  2: { x: BOARD_WIDTH - 2, y: 1 },
  3: { x: 1, y: BOARD_HEIGHT - 2 },
  4: { x: BOARD_WIDTH - 2, y: BOARD_HEIGHT - 2 }
};

let bombSequence = 0;
let powerUpSequence = 0;

function nextBombId() {
  bombSequence += 1;
  return `bomb-${bombSequence}`;
}

function nextPowerUpId() {
  powerUpSequence += 1;
  return `powerup-${powerUpSequence}`;
}

function cloneBoard(board) {
  return board.map(row => row.slice());
}

function getTile(board, x, y) {
  if (y < 0 || y >= board.length || x < 0 || x >= board[0].length) {
    return TILE_WALL;
  }

  return board[y][x];
}

function isSolidTile(board, x, y) {
  const tile = getTile(board, x, y);
  return tile === TILE_WALL || tile === TILE_BRICK;
}

function hasBombAt(bombs, x, y) {
  return bombs.some(bomb => bomb.x === x && bomb.y === y);
}

function ageExplosions(explosions, deltaMs) {
  return explosions
    .map(explosion => ({ ...explosion, timerMs: explosion.timerMs - deltaMs }))
    .filter(explosion => explosion.timerMs > 0);
}

function createBoardEditor(board) {
  let nextBoard = board;
  let cloned = false;
  const destroyedBricks = [];

  return {
    getBoard() {
      return nextBoard;
    },
    getDestroyedBricks() {
      return destroyedBricks.slice();
    },
    destroyBrick(x, y) {
      if (getTile(nextBoard, x, y) !== TILE_BRICK) {
        return false;
      }

      if (!cloned) {
        nextBoard = cloneBoard(nextBoard);
        cloned = true;
      }

      nextBoard[y][x] = TILE_FLOOR;
      destroyedBricks.push({ x, y });
      return true;
    }
  };
}

function createInitialPlayers(players) {
  return players.map(player => {
    const spawn = SPAWN_BY_SLOT[player.slot] || SPAWN_BY_SLOT[1];

    return {
      id: player.id,
      nickname: player.nickname,
      slot: player.slot,
      x: spawn.x,
      y: spawn.y,
      spawnX: spawn.x,
      spawnY: spawn.y,
      lives: STARTING_LIVES,
      alive: true,
      eliminated: false,
      moveCooldownMs: 0,
      moveIntervalMs: MOVE_INTERVAL_MS,
      speedLevel: 0,
      bombLimit: STARTING_BOMB_LIMIT,
      blastRadius: STARTING_BLAST_RADIUS,
      respawnProtectionMs: RESPAWN_PROTECTION_MS,
      inputDirection: null,
      queuedBomb: false
    };
  });
}

function countActiveBombsForPlayer(bombs, playerId) {
  return bombs.filter(bomb => bomb.ownerId === playerId).length;
}

function mapPlayerSnapshot(player) {
  return {
    id: player.id,
    nickname: player.nickname,
    slot: player.slot,
    x: player.x,
    y: player.y,
    lives: player.lives,
    alive: player.alive,
    eliminated: player.eliminated,
    bombLimit: player.bombLimit,
    blastRadius: player.blastRadius,
    moveIntervalMs: player.moveIntervalMs,
    speedLevel: player.speedLevel,
    shielded: player.respawnProtectionMs > 0
  };
}

function mapPowerUpSnapshot(powerUp) {
  return {
    id: powerUp.id,
    type: powerUp.type,
    x: powerUp.x,
    y: powerUp.y
  };
}

function maybeCreatePowerUp(random, x, y) {
  const roll = random();
  if (roll >= POWER_UP_SPAWN_CHANCE) {
    return null;
  }

  const typeIndex = Math.min(
    POWER_UP_ORDER.length - 1,
    Math.floor((roll / POWER_UP_SPAWN_CHANCE) * POWER_UP_ORDER.length)
  );

  return {
    id: nextPowerUpId(),
    type: POWER_UP_ORDER[typeIndex],
    x,
    y
  };
}

export class ServerMatch {
  constructor({ players, random = Math.random } = {}) {
    bombSequence = 0;
    powerUpSequence = 0;

    this.random = typeof random === "function" ? random : Math.random;
    this.state = {
      width: BOARD_WIDTH,
      height: BOARD_HEIGHT,
      phase: "playing",
      elapsedMs: 0,
      board: createBoard(BOARD_WIDTH, BOARD_HEIGHT, this.random),
      players: createInitialPlayers(players || []),
      bombs: [],
      explosions: [],
      powerUps: [],
      winnerId: null,
      winnerNickname: null
    };
  }

  hasEnded() {
    return this.state.phase === "match_over";
  }

  setInputDirection(playerId, direction) {
    const player = this.state.players.find(entry => entry.id === playerId);
    if (!player || player.eliminated) {
      return false;
    }

    const nextDirection = direction && DIRECTIONS[direction] ? direction : null;
    if (player.inputDirection === nextDirection) {
      return false;
    }

    player.inputDirection = nextDirection;
    return true;
  }

  queueBombPlacement(playerId) {
    const player = this.state.players.find(entry => entry.id === playerId);
    if (!player || player.eliminated) {
      return false;
    }

    player.queuedBomb = true;
    return true;
  }

  removePlayer(playerId) {
    const playerIndex = this.state.players.findIndex(entry => entry.id === playerId);
    if (playerIndex === -1) {
      return false;
    }

    this.state.players.splice(playerIndex, 1);
    this.evaluateWinner();
    return true;
  }

  getSnapshot({ includeBoard = false } = {}) {
    return {
      width: this.state.width,
      height: this.state.height,
      phase: this.state.phase,
      elapsedMs: this.state.elapsedMs,
      board: includeBoard ? this.state.board : null,
      players: this.state.players.map(mapPlayerSnapshot),
      bombs: this.state.bombs.map(bomb => ({
        id: bomb.id,
        x: bomb.x,
        y: bomb.y,
        ownerId: bomb.ownerId
      })),
      explosions: this.state.explosions.map(explosion => ({
        x: explosion.x,
        y: explosion.y
      })),
      powerUps: this.state.powerUps.map(mapPowerUpSnapshot),
      winnerId: this.state.winnerId,
      winnerNickname: this.state.winnerNickname
    };
  }

  tick(deltaMs) {
    if (this.hasEnded()) {
      return {
        changed: false,
        boardChanged: false,
        ended: false
      };
    }

    const safeDelta = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0;
    this.state.elapsedMs += safeDelta;

    const timerChanged = this.reduceTimers(safeDelta);
    const bombsQueued = this.processQueuedBombs();
    const movementChanged = this.processMovement();
    const bombTickResult = this.tickBombs(safeDelta);
    const damageChanged = this.applyExplosionDamage();
    const powerUpChanged = this.collectPowerUps();
    const ended = this.evaluateWinner();

    return {
      changed: timerChanged || bombsQueued || movementChanged || bombTickResult.changed || damageChanged || powerUpChanged || ended,
      boardChanged: bombTickResult.boardChanged,
      ended
    };
  }

  reduceTimers(deltaMs) {
    let changed = false;

    this.state.players.forEach(player => {
      player.moveCooldownMs = Math.max(0, player.moveCooldownMs - deltaMs);
      const hadShield = player.respawnProtectionMs > 0;
      player.respawnProtectionMs = Math.max(0, player.respawnProtectionMs - deltaMs);
      if (hadShield !== (player.respawnProtectionMs > 0)) {
        changed = true;
      }
    });

    const nextExplosions = ageExplosions(this.state.explosions, deltaMs);
    if (nextExplosions.length !== this.state.explosions.length) {
      changed = true;
    }

    this.state.explosions = nextExplosions;
    return changed;
  }

  processQueuedBombs() {
    let changed = false;

    this.state.players.forEach(player => {
      if (!player.queuedBomb) {
        return;
      }

      player.queuedBomb = false;

      if (player.eliminated) {
        return;
      }

      if (countActiveBombsForPlayer(this.state.bombs, player.id) >= player.bombLimit) {
        return;
      }

      if (hasBombAt(this.state.bombs, player.x, player.y)) {
        return;
      }

      this.state.bombs.push({
        id: nextBombId(),
        x: player.x,
        y: player.y,
        ownerId: player.id,
        timerMs: BOMB_TIMER_MS,
        radius: player.blastRadius
      });
      changed = true;
    });

    return changed;
  }

  processMovement() {
    const alivePlayers = this.state.players.filter(player => !player.eliminated);
    const occupiedStart = new Set(alivePlayers.map(player => cellKey(player.x, player.y)));
    const proposals = new Map();
    const targetCounts = new Map();

    alivePlayers.forEach(player => {
      if (player.moveCooldownMs > 0 || !player.inputDirection) {
        return;
      }

      const direction = DIRECTIONS[player.inputDirection];
      if (!direction) {
        return;
      }

      const targetX = player.x + direction.dx;
      const targetY = player.y + direction.dy;
      const targetKey = cellKey(targetX, targetY);

      if (isSolidTile(this.state.board, targetX, targetY)) {
        return;
      }

      if (hasBombAt(this.state.bombs, targetX, targetY)) {
        return;
      }

      proposals.set(player.id, { x: targetX, y: targetY, key: targetKey });
      targetCounts.set(targetKey, (targetCounts.get(targetKey) || 0) + 1);
    });

    let changed = false;

    alivePlayers.forEach(player => {
      const proposal = proposals.get(player.id);
      if (!proposal) {
        return;
      }

      if (targetCounts.get(proposal.key) > 1) {
        return;
      }

      if (occupiedStart.has(proposal.key)) {
        return;
      }

      player.x = proposal.x;
      player.y = proposal.y;
      player.moveCooldownMs = player.moveIntervalMs;
      changed = true;
    });

    return changed;
  }

  tickBombs(deltaMs) {
    if (this.state.bombs.length === 0) {
      return {
        changed: false,
        boardChanged: false
      };
    }

    const tickingBombs = this.state.bombs.map(bomb => ({
      ...bomb,
      timerMs: bomb.timerMs - deltaMs
    }));
    const queue = tickingBombs.filter(bomb => bomb.timerMs <= 0);

    if (queue.length === 0) {
      if (tickingBombs.some((bomb, index) => bomb.timerMs !== this.state.bombs[index].timerMs)) {
        this.state.bombs = tickingBombs;
      }

      return {
        changed: false,
        boardChanged: false
      };
    }

    const boardEditor = createBoardEditor(this.state.board);
    const bombByCell = new Map(tickingBombs.map(bomb => [cellKey(bomb.x, bomb.y), bomb]));
    const detonatedBombIds = new Set();
    const freshExplosionMap = new Map();

    while (queue.length > 0) {
      const bomb = queue.shift();
      if (!bomb || detonatedBombIds.has(bomb.id)) {
        continue;
      }

      detonatedBombIds.add(bomb.id);

      const blastTiles = collectExplosionTiles(
        boardEditor.getBoard(),
        bomb.x,
        bomb.y,
        bomb.radius,
        boardEditor
      );

      blastTiles.forEach(tile => {
        const key = cellKey(tile.x, tile.y);
        freshExplosionMap.set(key, {
          x: tile.x,
          y: tile.y,
          timerMs: EXPLOSION_DURATION_MS
        });

        const chainedBomb = bombByCell.get(key);
        if (chainedBomb && !detonatedBombIds.has(chainedBomb.id)) {
          queue.push({
            ...chainedBomb,
            timerMs: 0
          });
        }
      });
    }

    this.state.board = boardEditor.getBoard();
    this.state.bombs = tickingBombs.filter(
      bomb => bomb.timerMs > 0 && !detonatedBombIds.has(bomb.id)
    );

    const mergedExplosions = new Map(
      this.state.explosions.map(explosion => [cellKey(explosion.x, explosion.y), explosion])
    );

    freshExplosionMap.forEach(explosion => {
      mergedExplosions.set(cellKey(explosion.x, explosion.y), explosion);
    });

    this.state.explosions = [...mergedExplosions.values()];

    const explosionKeys = new Set(freshExplosionMap.keys());
    const survivingPowerUps = this.state.powerUps.filter(
      powerUp => !explosionKeys.has(cellKey(powerUp.x, powerUp.y))
    );
    const nextPowerUps = new Map(
      survivingPowerUps.map(powerUp => [cellKey(powerUp.x, powerUp.y), powerUp])
    );

    boardEditor.getDestroyedBricks().forEach(brick => {
      const powerUp = maybeCreatePowerUp(this.random, brick.x, brick.y);
      if (!powerUp) {
        return;
      }

      nextPowerUps.set(cellKey(powerUp.x, powerUp.y), powerUp);
    });

    this.state.powerUps = [...nextPowerUps.values()];
    return {
      changed: true,
      boardChanged: true
    };
  }

  applyExplosionDamage() {
    if (this.state.explosions.length === 0) {
      return false;
    }

    const explosionKeys = new Set(
      this.state.explosions.map(explosion => cellKey(explosion.x, explosion.y))
    );
    let changed = false;

    this.state.players.forEach(player => {
      if (player.eliminated || player.respawnProtectionMs > 0) {
        return;
      }

      if (!explosionKeys.has(cellKey(player.x, player.y))) {
        return;
      }

      player.lives -= 1;
      player.inputDirection = null;
      changed = true;

      if (player.lives <= 0) {
        player.lives = 0;
        player.alive = false;
        player.eliminated = true;
        return;
      }

      player.x = player.spawnX;
      player.y = player.spawnY;
      player.moveCooldownMs = player.moveIntervalMs;
      player.respawnProtectionMs = RESPAWN_PROTECTION_MS;
      player.alive = true;
    });

    return changed;
  }

  collectPowerUps() {
    if (this.state.powerUps.length === 0) {
      return false;
    }

    const explosionKeys = new Set(
      this.state.explosions.map(explosion => cellKey(explosion.x, explosion.y))
    );
    const consumedIds = new Set();

    this.state.players.forEach(player => {
      if (player.eliminated) {
        return;
      }

      const playerKey = cellKey(player.x, player.y);
      if (explosionKeys.has(playerKey)) {
        return;
      }

      const powerUp = this.state.powerUps.find(
        entry => !consumedIds.has(entry.id) && entry.x === player.x && entry.y === player.y
      );

      if (!powerUp) {
        return;
      }

      consumedIds.add(powerUp.id);

      if (powerUp.type === POWER_UP_TYPES.BOMBS) {
        player.bombLimit += 1;
        return;
      }

      if (powerUp.type === POWER_UP_TYPES.FLAMES) {
        player.blastRadius += 1;
        return;
      }

      if (powerUp.type === POWER_UP_TYPES.SPEED) {
        player.speedLevel += 1;
        player.moveIntervalMs = Math.max(
          MIN_MOVE_INTERVAL_MS,
          player.moveIntervalMs - SPEED_POWER_UP_DELTA_MS
        );
      }
    });

    if (consumedIds.size === 0) {
      return false;
    }

    this.state.powerUps = this.state.powerUps.filter(powerUp => !consumedIds.has(powerUp.id));
    return true;
  }

  evaluateWinner() {
    const survivors = this.state.players.filter(player => !player.eliminated);

    if (this.state.phase !== "playing") {
      return false;
    }

    if (survivors.length > 1) {
      return false;
    }

    this.state.phase = "match_over";
    this.state.winnerId = survivors[0] ? survivors[0].id : null;
    this.state.winnerNickname = survivors[0] ? survivors[0].nickname : null;
    return true;
  }
}

export const MATCH_CONSTANTS = {
  MOVE_INTERVAL_MS,
  MIN_MOVE_INTERVAL_MS,
  SPEED_POWER_UP_DELTA_MS,
  BOMB_TIMER_MS,
  EXPLOSION_DURATION_MS,
  STARTING_LIVES,
  STARTING_BOMB_LIMIT,
  STARTING_BLAST_RADIUS,
  RESPAWN_PROTECTION_MS,
  POWER_UP_SPAWN_CHANCE
};

export const BOARD_WIDTH = 15;
export const BOARD_HEIGHT = 13;

export const TILE_FLOOR = "floor";
export const TILE_WALL = "wall";
export const TILE_BRICK = "brick";

const PLAYER_MOVE_INTERVAL_MS = 140;
const ENEMY_MOVE_INTERVAL_MS = 240;
const BOMB_TIMER_MS = 1800;
const EXPLOSION_DURATION_MS = 320;
const PLAYER_BOMB_LIMIT = 1;
const PLAYER_BLAST_RADIUS = 2;
const SCORE_PER_BRICK = 25;
const SCORE_PER_ENEMY = 200;

const DIRECTIONS = [
  { name: "up", dx: 0, dy: -1 },
  { name: "right", dx: 1, dy: 0 },
  { name: "down", dx: 0, dy: 1 },
  { name: "left", dx: -1, dy: 0 }
];

const DIRECTION_BY_NAME = new Map(DIRECTIONS.map(direction => [direction.name, direction]));

let bombSequence = 0;

export function cellKey(x, y) {
  return `${x}:${y}`;
}

function nextBombId() {
  bombSequence += 1;
  return bombSequence;
}

function buildSafeZoneKeys(width, height) {
  return new Set([
    cellKey(1, 1),
    cellKey(2, 1),
    cellKey(1, 2),
    cellKey(width - 2, 1),
    cellKey(width - 3, 1),
    cellKey(width - 2, 2),
    cellKey(1, height - 2),
    cellKey(2, height - 2),
    cellKey(1, height - 3),
    cellKey(width - 2, height - 2),
    cellKey(width - 3, height - 2),
    cellKey(width - 2, height - 3)
  ]);
}

function shouldPlaceBrick(random = Math.random) {
  return random() < 0.34;
}

export function createBoard(width = BOARD_WIDTH, height = BOARD_HEIGHT, random = Math.random) {
  const safeZones = buildSafeZoneKeys(width, height);
  const randomFn = typeof random === "function" ? random : Math.random;
  const board = [];

  for (let y = 0; y < height; y += 1) {
    const row = [];

    for (let x = 0; x < width; x += 1) {
      const border = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      const pillar = x % 2 === 0 && y % 2 === 0;

      if (border || pillar) {
        row.push(TILE_WALL);
        continue;
      }

      if (safeZones.has(cellKey(x, y))) {
        row.push(TILE_FLOOR);
        continue;
      }

      row.push(shouldPlaceBrick(randomFn) ? TILE_BRICK : TILE_FLOOR);
    }

    board.push(row);
  }

  return board;
}

function createEnemies() {
  return [
    { id: 1, x: BOARD_WIDTH - 2, y: 1, moveCooldownMs: ENEMY_MOVE_INTERVAL_MS, directionName: "left" },
    { id: 2, x: 1, y: BOARD_HEIGHT - 2, moveCooldownMs: ENEMY_MOVE_INTERVAL_MS, directionName: "up" },
    { id: 3, x: BOARD_WIDTH - 2, y: BOARD_HEIGHT - 2, moveCooldownMs: ENEMY_MOVE_INTERVAL_MS, directionName: "left" }
  ];
}

export function createInitialGameState() {
  bombSequence = 0;

  return {
    width: BOARD_WIDTH,
    height: BOARD_HEIGHT,
    phase: "playing",
    tick: 0,
    elapsedMs: 0,
    board: createBoard(),
    player: {
      x: 1,
      y: 1,
      alive: true,
      moveCooldownMs: 0,
      bombLimit: PLAYER_BOMB_LIMIT,
      blastRadius: PLAYER_BLAST_RADIUS
    },
    enemies: createEnemies(),
    bombs: [],
    explosions: [],
    score: 0,
    stats: {
      bricksDestroyed: 0,
      enemiesDefeated: 0
    }
  };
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

function countPlayerBombs(bombs) {
  return bombs.filter(bomb => bomb.owner === "player").length;
}

function ageExplosions(explosions, deltaMs) {
  return explosions
    .map(explosion => ({ ...explosion, timerMs: explosion.timerMs - deltaMs }))
    .filter(explosion => explosion.timerMs > 0);
}

function createBoardEditor(board) {
  let nextBoard = board;
  let cloned = false;
  let destroyed = 0;

  return {
    getBoard() {
      return nextBoard;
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
      destroyed += 1;
      return true;
    },
    destroyedCount() {
      return destroyed;
    }
  };
}

function uniqueDirections(directionNames) {
  return directionNames.filter((name, index) => directionNames.indexOf(name) === index);
}

function buildEnemyDirectionOrder(enemy, player, board, bombs) {
  const currentIndex = DIRECTIONS.findIndex(direction => direction.name === enemy.directionName);
  const baseIndex = currentIndex >= 0 ? currentIndex : 0;
  const baseOrder = [
    DIRECTIONS[baseIndex].name,
    DIRECTIONS[(baseIndex + 1) % DIRECTIONS.length].name,
    DIRECTIONS[(baseIndex + 3) % DIRECTIONS.length].name,
    DIRECTIONS[(baseIndex + 2) % DIRECTIONS.length].name
  ];

  let chaseDirection = null;
  if (player.alive) {
    if (enemy.x === player.x) {
      const step = player.y > enemy.y ? 1 : -1;
      let clearPath = true;

      for (let y = enemy.y + step; y !== player.y; y += step) {
        if (isSolidTile(board, enemy.x, y) || hasBombAt(bombs, enemy.x, y)) {
          clearPath = false;
          break;
        }
      }

      if (clearPath) {
        chaseDirection = step > 0 ? "down" : "up";
      }
    } else if (enemy.y === player.y) {
      const step = player.x > enemy.x ? 1 : -1;
      let clearPath = true;

      for (let x = enemy.x + step; x !== player.x; x += step) {
        if (isSolidTile(board, x, enemy.y) || hasBombAt(bombs, x, enemy.y)) {
          clearPath = false;
          break;
        }
      }

      if (clearPath) {
        chaseDirection = step > 0 ? "right" : "left";
      }
    }
  }

  return uniqueDirections(chaseDirection ? [chaseDirection, ...baseOrder] : baseOrder);
}

function applyContactDamage(state) {
  if (!state.player.alive) {
    return state;
  }

  const collided = state.enemies.some(enemy => enemy.x === state.player.x && enemy.y === state.player.y);
  if (!collided) {
    return state;
  }

  return {
    ...state,
    player: {
      ...state.player,
      alive: false
    }
  };
}

function applyExplosionDamage(state) {
  if (state.explosions.length === 0) {
    return state;
  }

  const explosionKeys = new Set(state.explosions.map(explosion => cellKey(explosion.x, explosion.y)));
  let player = state.player;

  if (player.alive && explosionKeys.has(cellKey(player.x, player.y))) {
    player = {
      ...player,
      alive: false
    };
  }

  let defeated = 0;
  const enemies = state.enemies.filter(enemy => {
    if (explosionKeys.has(cellKey(enemy.x, enemy.y))) {
      defeated += 1;
      return false;
    }

    return true;
  });

  if (player === state.player && defeated === 0) {
    return state;
  }

  const nextState = {
    ...state,
    player,
    enemies
  };

  if (defeated === 0) {
    return nextState;
  }

  return {
    ...nextState,
    score: nextState.score + defeated * SCORE_PER_ENEMY,
    stats: {
      ...nextState.stats,
      enemiesDefeated: nextState.stats.enemiesDefeated + defeated
    }
  };
}

function resolvePhase(state) {
  if (state.phase !== "playing") {
    return state;
  }

  if (!state.player.alive) {
    return {
      ...state,
      phase: "lost"
    };
  }

  if (state.enemies.length === 0) {
    return {
      ...state,
      phase: "won"
    };
  }

  return state;
}

function updatePlayer(state, input, deltaMs) {
  const nextCooldown = Math.max(0, state.player.moveCooldownMs - deltaMs);
  const player = nextCooldown === state.player.moveCooldownMs
    ? state.player
    : { ...state.player, moveCooldownMs: nextCooldown };
  const directionName = input && typeof input.direction === "string" ? input.direction : null;

  if (!directionName || !player.alive || player.moveCooldownMs > 0) {
    if (player === state.player) {
      return state;
    }

    return {
      ...state,
      player
    };
  }

  const direction = DIRECTION_BY_NAME.get(directionName);
  if (!direction) {
    return {
      ...state,
      player
    };
  }

  const nextX = player.x + direction.dx;
  const nextY = player.y + direction.dy;
  const blocked = isSolidTile(state.board, nextX, nextY) || hasBombAt(state.bombs, nextX, nextY);

  if (blocked) {
    return state.player === player ? state : { ...state, player };
  }

  const collidedWithEnemy = state.enemies.some(enemy => enemy.x === nextX && enemy.y === nextY);

  return {
    ...state,
    player: {
      ...player,
      x: nextX,
      y: nextY,
      alive: player.alive && !collidedWithEnemy,
      moveCooldownMs: PLAYER_MOVE_INTERVAL_MS
    }
  };
}

function updateEnemies(state, deltaMs) {
  if (state.enemies.length === 0) {
    return state;
  }

  const occupiedEnemyKeys = new Set(state.enemies.map(enemy => cellKey(enemy.x, enemy.y)));
  let player = state.player;

  const enemies = state.enemies.map(enemy => {
    const reducedCooldown = Math.max(0, enemy.moveCooldownMs - deltaMs);
    const nextEnemy = reducedCooldown === enemy.moveCooldownMs
      ? enemy
      : { ...enemy, moveCooldownMs: reducedCooldown };
    const currentKey = cellKey(enemy.x, enemy.y);
    occupiedEnemyKeys.delete(currentKey);

    if (nextEnemy.moveCooldownMs > 0) {
      occupiedEnemyKeys.add(currentKey);
      return nextEnemy;
    }

    const directionOrder = buildEnemyDirectionOrder(nextEnemy, player, state.board, state.bombs);
    let movedEnemy = nextEnemy;

    for (const directionName of directionOrder) {
      const direction = DIRECTION_BY_NAME.get(directionName);
      const targetX = nextEnemy.x + direction.dx;
      const targetY = nextEnemy.y + direction.dy;
      const targetKey = cellKey(targetX, targetY);
      const blocked = isSolidTile(state.board, targetX, targetY)
        || hasBombAt(state.bombs, targetX, targetY)
        || occupiedEnemyKeys.has(targetKey);

      if (blocked) {
        continue;
      }

      movedEnemy = {
        ...nextEnemy,
        x: targetX,
        y: targetY,
        directionName,
        moveCooldownMs: ENEMY_MOVE_INTERVAL_MS
      };
      break;
    }

    if (movedEnemy === nextEnemy) {
      movedEnemy = {
        ...nextEnemy,
        moveCooldownMs: ENEMY_MOVE_INTERVAL_MS
      };
    }

    if (player.alive && player.x === movedEnemy.x && player.y === movedEnemy.y) {
      player = {
        ...player,
        alive: false
      };
    }

    occupiedEnemyKeys.add(cellKey(movedEnemy.x, movedEnemy.y));
    return movedEnemy;
  });

  if (player === state.player && enemies.every((enemy, index) => enemy === state.enemies[index])) {
    return state;
  }

  return {
    ...state,
    player,
    enemies
  };
}

export function collectExplosionTiles(board, x, y, radius, boardEditor = null) {
  const tiles = [{ x, y }];

  DIRECTIONS.forEach(direction => {
    for (let step = 1; step <= radius; step += 1) {
      const nextX = x + direction.dx * step;
      const nextY = y + direction.dy * step;
      const activeBoard = boardEditor ? boardEditor.getBoard() : board;
      const tile = getTile(activeBoard, nextX, nextY);

      if (tile === TILE_WALL) {
        break;
      }

      tiles.push({ x: nextX, y: nextY });

      if (tile === TILE_BRICK) {
        if (boardEditor) {
          boardEditor.destroyBrick(nextX, nextY);
        }
        break;
      }
    }
  });

  return tiles;
}

function mergeExplosions(existingExplosions, freshExplosionMap) {
  const merged = new Map(existingExplosions.map(explosion => [cellKey(explosion.x, explosion.y), explosion]));

  freshExplosionMap.forEach(explosion => {
    merged.set(cellKey(explosion.x, explosion.y), explosion);
  });

  return [...merged.values()];
}

function tickBombs(state, deltaMs) {
  if (state.bombs.length === 0) {
    return state;
  }

  const tickingBombs = state.bombs.map(bomb => ({
    ...bomb,
    timerMs: bomb.timerMs - deltaMs
  }));
  const queue = tickingBombs.filter(bomb => bomb.timerMs <= 0);

  if (queue.length === 0) {
    return {
      ...state,
      bombs: tickingBombs
    };
  }

  const boardEditor = createBoardEditor(state.board);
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

  const remainingBombs = tickingBombs.filter(
    bomb => bomb.timerMs > 0 && !detonatedBombIds.has(bomb.id)
  );
  const bricksDestroyed = boardEditor.destroyedCount();

  const nextState = {
    ...state,
    board: boardEditor.getBoard(),
    bombs: remainingBombs,
    explosions: mergeExplosions(state.explosions, freshExplosionMap)
  };

  if (bricksDestroyed === 0) {
    return nextState;
  }

  return {
    ...nextState,
    score: nextState.score + bricksDestroyed * SCORE_PER_BRICK,
    stats: {
      ...nextState.stats,
      bricksDestroyed: nextState.stats.bricksDestroyed + bricksDestroyed
    }
  };
}

export function placeBomb(state) {
  if (state.phase !== "playing" || !state.player.alive) {
    return state;
  }

  if (countPlayerBombs(state.bombs) >= state.player.bombLimit) {
    return state;
  }

  if (hasBombAt(state.bombs, state.player.x, state.player.y)) {
    return state;
  }

  return {
    ...state,
    bombs: state.bombs.concat({
      id: nextBombId(),
      x: state.player.x,
      y: state.player.y,
      timerMs: BOMB_TIMER_MS,
      radius: state.player.blastRadius,
      owner: "player"
    })
  };
}

export function advanceGameState(state, input, deltaMs) {
  if (state.phase !== "playing") {
    return state;
  }

  const safeDelta = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0;
  let nextState = {
    ...state,
    tick: state.tick + 1,
    elapsedMs: state.elapsedMs + safeDelta,
    explosions: ageExplosions(state.explosions, safeDelta)
  };

  nextState = applyExplosionDamage(nextState);
  nextState = resolvePhase(nextState);
  if (nextState.phase !== "playing") {
    return nextState;
  }

  nextState = updatePlayer(nextState, input, safeDelta);
  nextState = updateEnemies(nextState, safeDelta);
  nextState = applyContactDamage(nextState);
  nextState = tickBombs(nextState, safeDelta);
  nextState = applyExplosionDamage(nextState);
  return resolvePhase(nextState);
}

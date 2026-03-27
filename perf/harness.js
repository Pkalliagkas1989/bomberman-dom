import { createApp, createElement, createStore } from "../framework/framework.js";

// Lightweight stress harness that measures update and frame stability.
const GRID_WIDTH = 15;
const GRID_HEIGHT = 11;
const TEST_DURATION_MS = 15_000;
const DROP_FRAME_THRESHOLD_MS = 20;
const BOMB_COUNT = 14;

const app = createApp();
const map = createMap(GRID_WIDTH, GRID_HEIGHT);

const initialState = buildInitialHarnessState();
const store = createStore(initialState);

let rafId = null;
let runStartedAt = 0;
let lastFrameTime = 0;
let frameCount = 0;
let droppedFrames = 0;
let worstFrameMs = 0;
let accumulatedFrameTimeMs = 0;

const unsubscribeStore = store.subscribe(
  state => [
    state.running,
    state.elapsedMs,
    state.players,
    state.bombs,
    state.explosions,
    state.metrics,
    state.result
  ],
  () => {
    app.update();
  },
  {
    // Only repaint when render-relevant slices changed.
    equalityFn: sameRenderSlice
  }
);

function sameRenderSlice(prev, next) {
  if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) {
    return false;
  }

  for (let i = 0; i < prev.length; i += 1) {
    if (!Object.is(prev[i], next[i])) {
      return false;
    }
  }

  return true;
}

function createMap(width, height) {
  const grid = [];

  for (let y = 0; y < height; y += 1) {
    const row = [];
    for (let x = 0; x < width; x += 1) {
      const border = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      const pillar = x % 2 === 0 && y % 2 === 0;
      // Deterministic pseudo-random brick placement for repeatable runs.
      const brick = (x * 17 + y * 31) % 7 === 0;

      if (border || pillar) {
        row.push("wall");
      } else if (brick) {
        row.push("brick");
      } else {
        row.push("floor");
      }
    }
    grid.push(row);
  }

  return grid;
}

function isBlocked(mapGrid, x, y) {
  if (y < 0 || y >= mapGrid.length || x < 0 || x >= mapGrid[0].length) {
    return true;
  }
  const tile = mapGrid[y][x];
  return tile === "wall" || tile === "brick";
}

function randomDirection() {
  const directions = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
    [0, 0]
  ];
  return directions[Math.floor(Math.random() * directions.length)];
}

function createInitialPlayers() {
  return [
    { id: 1, x: 1, y: 1 },
    { id: 2, x: GRID_WIDTH - 2, y: 1 },
    { id: 3, x: 1, y: GRID_HEIGHT - 2 },
    { id: 4, x: GRID_WIDTH - 2, y: GRID_HEIGHT - 2 }
  ];
}

function nextBombId() {
  nextBombId.value = (nextBombId.value || 0) + 1;
  return nextBombId.value;
}

function pickFreeCell(mapGrid, occupiedKeys) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const x = 1 + Math.floor(Math.random() * (GRID_WIDTH - 2));
    const y = 1 + Math.floor(Math.random() * (GRID_HEIGHT - 2));
    const key = `${x}:${y}`;

    if (!isBlocked(mapGrid, x, y) && !occupiedKeys.has(key)) {
      return { x, y };
    }
  }

  return null;
}

function createInitialBombs(players) {
  const occupiedKeys = new Set(players.map(player => `${player.x}:${player.y}`));
  const bombs = [];

  while (bombs.length < BOMB_COUNT) {
    const spot = pickFreeCell(map, occupiedKeys);
    if (!spot) {
      break;
    }

    const key = `${spot.x}:${spot.y}`;
    occupiedKeys.add(key);
    bombs.push({
      id: nextBombId(),
      x: spot.x,
      y: spot.y,
      ttlMs: 900 + Math.floor(Math.random() * 1200)
    });
  }

  return bombs;
}

function buildInitialHarnessState() {
  const players = createInitialPlayers();
  return {
    running: false,
    tick: 0,
    elapsedMs: 0,
    players,
    bombs: createInitialBombs(players),
    explosions: [],
    metrics: {
      fps: 0,
      avgFps: 0,
      droppedFrames: 0,
      droppedPercent: 0,
      worstFrameMs: 0,
      frames: 0
    },
    result: null
  };
}

function collectExplosionTiles(x, y, radius = 2) {
  const cells = [{ x, y }];
  const vectors = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  vectors.forEach(([dx, dy]) => {
    for (let step = 1; step <= radius; step += 1) {
      const nextX = x + dx * step;
      const nextY = y + dy * step;

      if (isBlocked(map, nextX, nextY)) {
        break;
      }

      cells.push({ x: nextX, y: nextY });
    }
  });

  return cells;
}

function advanceSimulation(state, deltaMs) {
  const occupiedByBombs = new Set(state.bombs.map(bomb => `${bomb.x}:${bomb.y}`));
  const nextTick = state.tick + 1;

  // Move each player with simple random input while respecting collisions.
  const players = state.players.map(player => {
    if ((nextTick + player.id) % 2 !== 0) {
      return player;
    }

    const [dx, dy] = randomDirection();
    const nextX = player.x + dx;
    const nextY = player.y + dy;
    const key = `${nextX}:${nextY}`;

    if (isBlocked(map, nextX, nextY) || occupiedByBombs.has(key)) {
      return player;
    }

    return { ...player, x: nextX, y: nextY };
  });

  const nextBombs = [];
  const newExplosions = [];
  const occupiedAfterPlayers = new Set(players.map(player => `${player.x}:${player.y}`));

  state.bombs.forEach(bomb => {
    const ttlMs = bomb.ttlMs - deltaMs;
    if (ttlMs > 0) {
      nextBombs.push({ ...bomb, ttlMs });
      occupiedAfterPlayers.add(`${bomb.x}:${bomb.y}`);
      return;
    }

    // Expired bombs emit a short-lived cross-shaped blast area.
    const blastTiles = collectExplosionTiles(bomb.x, bomb.y, 2);
    blastTiles.forEach(tile => {
      newExplosions.push({ x: tile.x, y: tile.y, ttlMs: 220 });
    });

    const respawn = pickFreeCell(map, occupiedAfterPlayers);
    if (!respawn) {
      return;
    }

    occupiedAfterPlayers.add(`${respawn.x}:${respawn.y}`);
    nextBombs.push({
      id: nextBombId(),
      x: respawn.x,
      y: respawn.y,
      ttlMs: 800 + Math.floor(Math.random() * 1600)
    });
  });

  const explosions = state.explosions
    .map(explosion => ({ ...explosion, ttlMs: explosion.ttlMs - deltaMs }))
    .filter(explosion => explosion.ttlMs > 0)
    .concat(newExplosions);

  return {
    tick: nextTick,
    players,
    bombs: nextBombs,
    explosions
  };
}

function formatMs(ms) {
  return `${ms.toFixed(2)} ms`;
}

function formatPercent(value) {
  return `${value.toFixed(1)}%`;
}

function evaluateResult(metrics) {
  const passAvgFps = metrics.avgFps >= 58;
  const passDropped = metrics.droppedPercent <= 10;
  const passWorstFrame = metrics.worstFrameMs <= 40;
  const passed = passAvgFps && passDropped && passWorstFrame;

  return {
    passed,
    text: passed
      ? "PASS: frame budget is acceptable for current workload."
      : "FAIL: frame stability is below target for this workload.",
    checks: {
      avgFps: passAvgFps,
      droppedFrames: passDropped,
      worstFrame: passWorstFrame
    }
  };
}

function stopLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function finalizeRun(now) {
  stopLoop();

  const elapsedMs = now - runStartedAt;
  const avgFps = elapsedMs > 0 ? (frameCount * 1000) / elapsedMs : 0;
  const droppedPercent = frameCount > 0 ? (droppedFrames / frameCount) * 100 : 0;

  // Freeze final metrics so result evaluation uses a stable snapshot.
  const metrics = {
    fps: 0,
    avgFps,
    droppedFrames,
    droppedPercent,
    worstFrameMs,
    frames: frameCount,
    meanFrameMs: frameCount > 0 ? accumulatedFrameTimeMs / frameCount : 0
  };

  store.setState({
    running: false,
    elapsedMs,
    metrics,
    result: evaluateResult(metrics)
  });
}

function tick(now) {
  const state = store.getState();
  if (!state.running) {
    stopLoop();
    return;
  }

  if (lastFrameTime === 0) {
    lastFrameTime = now;
  }

  const frameDelta = now - lastFrameTime;
  lastFrameTime = now;
  frameCount += 1;
  accumulatedFrameTimeMs += frameDelta;
  worstFrameMs = Math.max(worstFrameMs, frameDelta);

  if (frameDelta > DROP_FRAME_THRESHOLD_MS) {
    droppedFrames += 1;
  }

  const elapsedMs = now - runStartedAt;
  const nextState = advanceSimulation(state, frameDelta);

  // Compute both instantaneous and aggregate frame metrics.
  const fps = frameDelta > 0 ? 1000 / frameDelta : 0;
  const avgFps = elapsedMs > 0 ? (frameCount * 1000) / elapsedMs : 0;
  const droppedPercent = frameCount > 0 ? (droppedFrames / frameCount) * 100 : 0;

  store.setState({
    ...nextState,
    elapsedMs,
    metrics: {
      fps,
      avgFps,
      droppedFrames,
      droppedPercent,
      worstFrameMs,
      frames: frameCount,
      meanFrameMs: frameCount > 0 ? accumulatedFrameTimeMs / frameCount : 0
    }
  });

  if (elapsedMs >= TEST_DURATION_MS) {
    finalizeRun(now);
    return;
  }

  rafId = requestAnimationFrame(tick);
}

function resetCounters() {
  runStartedAt = 0;
  lastFrameTime = 0;
  frameCount = 0;
  droppedFrames = 0;
  worstFrameMs = 0;
  accumulatedFrameTimeMs = 0;
}

function startRun() {
  stopLoop();
  resetCounters();

  const freshState = buildInitialHarnessState();
  runStartedAt = performance.now();

  store.setState({
    ...freshState,
    running: true,
    result: null
  });

  rafId = requestAnimationFrame(tick);
}

function stopRun() {
  const state = store.getState();
  if (!state.running) {
    return;
  }

  finalizeRun(performance.now());
}

function getEntityLookup() {
  const state = store.getState();
  const playerByCell = new Map();
  const bombCells = new Set();
  const explosionCells = new Set();

  // Build O(1) lookups so board rendering stays simple and fast.
  state.players.forEach(player => {
    playerByCell.set(`${player.x}:${player.y}`, player.id);
  });

  state.bombs.forEach(bomb => {
    bombCells.add(`${bomb.x}:${bomb.y}`);
  });

  state.explosions.forEach(explosion => {
    explosionCells.add(`${explosion.x}:${explosion.y}`);
  });

  return {
    playerByCell,
    bombCells,
    explosionCells
  };
}

function StatsPanel() {
  const { metrics, elapsedMs, running, result } = store.getState();
  const elapsedText = `${(elapsedMs / 1000).toFixed(1)}s / ${(TEST_DURATION_MS / 1000).toFixed(0)}s`;
  const statusText = running ? "running" : "idle";

  return createElement(
    "div",
    { class: "card" },
    createElement(
      "div",
      { class: "stats" },
      metricCard("Status", statusText),
      metricCard("Elapsed", elapsedText),
      metricCard("FPS (current)", metrics.fps.toFixed(1)),
      metricCard("FPS (average)", metrics.avgFps.toFixed(1)),
      metricCard("Frames", String(metrics.frames)),
      metricCard("Dropped Frames", String(metrics.droppedFrames)),
      metricCard("Dropped %", formatPercent(metrics.droppedPercent || 0)),
      metricCard("Worst Frame", formatMs(metrics.worstFrameMs || 0)),
      metricCard("Mean Frame", formatMs(metrics.meanFrameMs || 0))
    ),
    result
      ? createElement(
          "p",
          { class: result.passed ? "result-pass" : "result-fail" },
          `${result.text} `,
          createElement(
            "span",
            { class: "mono" },
            `[avg>=58:${result.checks.avgFps ? "yes" : "no"} | dropped<=10%:${result.checks.droppedFrames ? "yes" : "no"} | worst<=40ms:${result.checks.worstFrame ? "yes" : "no"}]`
          )
        )
      : createElement("p", {}, "Run the harness to collect frame metrics.")
  );
}

function metricCard(label, value) {
  return createElement(
    "div",
    { class: "stat" },
    createElement("div", { class: "stat-label" }, label),
    createElement("div", { class: "stat-value" }, value)
  );
}

function Board() {
  const { playerByCell, bombCells, explosionCells } = getEntityLookup();
  const children = [];

  for (let y = 0; y < GRID_HEIGHT; y += 1) {
    for (let x = 0; x < GRID_WIDTH; x += 1) {
      const key = `${x}:${y}`;
      const classes = ["cell", `tile-${map[y][x]}`];
      const playerId = playerByCell.get(key);

      if (bombCells.has(key)) {
        classes.push("bomb");
      }

      if (explosionCells.has(key)) {
        classes.push("explosion");
      }

      if (playerId) {
        classes.push(`player-${playerId}`);
      }

      children.push(
        createElement("div", {
          key,
          class: classes.join(" "),
          title: key
        })
      );
    }
  }

  return createElement("div", { class: "card" }, createElement("div", { class: "board" }, ...children));
}

function Header() {
  const { running } = store.getState();

  return createElement(
    "div",
    { class: "card headline" },
    createElement("h1", { class: "title" }, "Mini Framework Perf Harness"),
    createElement(
      "div",
      { class: "controls" },
      createElement(
        "button",
        {
          class: "btn",
          onClick: startRun,
          disabled: running
        },
        "Start 15s Run"
      ),
      createElement(
        "button",
        {
          class: "btn",
          onClick: stopRun,
          disabled: !running
        },
        "Stop"
      )
    )
  );
}

function App() {
  return createElement(
    "div",
    { class: "panel" },
    Header(),
    StatsPanel(),
    Board()
  );
}

const root = document.getElementById("app");
app.mount(App, root);

window.addEventListener(
  "beforeunload",
  () => {
    // Ensure animation loop and subscriptions are torn down on exit.
    stopLoop();
    unsubscribeStore();
    store.destroy();
    app.destroy();
  },
  { once: true }
);

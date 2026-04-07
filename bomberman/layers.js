import { createElement, render } from "../framework/framework.js";
import { TILE_BRICK, TILE_WALL } from "./game.js";
import { POWER_UP_TYPES } from "./powerUps.js";

export const GAME_TERRAIN_ROOT_ID = "bomberman-game-terrain-root";
export const GAME_BLOCK_ROOT_ID = "bomberman-game-block-root";
export const GAME_ITEM_ROOT_ID = "bomberman-game-item-root";
export const GAME_PLAYER_ROOT_ID = "bomberman-game-player-root";
export const GAME_BOMB_ROOT_ID = "bomberman-game-bomb-root";
export const GAME_EFFECT_ROOT_ID = "bomberman-game-effect-root";
export const GAME_HUD_ROOT_ID = "bomberman-game-hud-root";
export const GAME_DEBUG_ROOT_ID = "bomberman-game-debug-root";
export const SHARED_CHAT_ROOT_ID = "bomberman-shared-chat-root";

function sameRenderSlice(prev, next) {
  if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) {
    return false;
  }

  for (let index = 0; index < prev.length; index += 1) {
    if (!Object.is(prev[index], next[index])) {
      return false;
    }
  }

  return true;
}

function formatTime(ms) {
  return `${(ms / 1000).toFixed(1)}s`;
}

function gridCellStyle(x, y) {
  return `grid-column:${x + 1};grid-row:${y + 1};`;
}

function absoluteTokenStyle(x, y) {
  return `--grid-x:${x};--grid-y:${y};`;
}

function spriteFramePercent(frameIndex, frameCount) {
  if (frameCount <= 1) {
    return "0%";
  }

  const clamped = Math.max(0, Math.min(frameCount - 1, frameIndex));
  return `${(clamped / (frameCount - 1)) * 100}%`;
}

function terrainSpriteStyle(x, y) {
  return `--tile-x:${spriteFramePercent((x + y * 2) % 3, 3)};`;
}

function blockSpriteStyle(x, y) {
  return `${gridCellStyle(x, y)}--tile-x:${spriteFramePercent((x + y) % 3, 3)};--tile-y:${spriteFramePercent((x * 2 + y) % 3, 3)};`;
}

function TerrainLayerView(gameState) {
  const cells = [];

  for (let y = 0; y < gameState.height; y += 1) {
    for (let x = 0; x < gameState.width; x += 1) {
      const tileClass = gameState.board[y][x] === TILE_WALL ? "tile-wall" : "tile-floor";
      cells.push(
        createElement("div", {
          key: `terrain-${x}-${y}`,
          class: `board-cell board-cell-terrain ${tileClass}`,
          style: terrainSpriteStyle(x, y)
        })
      );
    }
  }

  return createElement("div", { class: "board-grid board-layer board-layer-terrain" }, ...cells);
}

function BlockLayerView(gameState) {
  const blocks = [];

  for (let y = 0; y < gameState.height; y += 1) {
    for (let x = 0; x < gameState.width; x += 1) {
      if (gameState.board[y][x] !== TILE_BRICK) {
        continue;
      }

      blocks.push(
        createElement("div", {
          key: `brick-${x}-${y}`,
          class: "board-token block-token tile-brick",
          style: blockSpriteStyle(x, y)
        })
      );
    }
  }

  return createElement("div", { class: "board-grid board-layer board-layer-overlay board-layer-blocks" }, ...blocks);
}

function tokenSprite(className) {
  return createElement("span", { class: className });
}

function powerUpSpriteClass(powerUp) {
  if (powerUp.type === POWER_UP_TYPES.BOMBS) {
    return "sprite sprite-powerup sprite-powerup-bombs";
  }

  if (powerUp.type === POWER_UP_TYPES.FLAMES) {
    return "sprite sprite-powerup sprite-powerup-flames";
  }

  return "sprite sprite-powerup sprite-powerup-speed";
}

function playerSpriteClass(player) {
  let className = "sprite sprite-player";

  if (!player.alive || player.eliminated) {
    className += " sprite-player-down";
  }

  if (player.shielded) {
    className += " sprite-player-shielded";
  }

  return className;
}

function PlayerLayerView(gameState, { getPlayerMotionRef } = {}) {
  const players = [];

  gameState.players.forEach(player => {
    const motionAttrs = {
      class: "player-token-motion",
      "data-player-id": player.id,
      "data-facing": "front"
    };

    if (typeof getPlayerMotionRef === "function") {
      motionAttrs.ref = getPlayerMotionRef(player.id);
    }

    players.push(
      createElement(
        "div",
        {
          key: `player-${player.id}`,
          class: player.isLocal
            ? `board-token board-token-absolute entity-token player-token-anchor player-token-slot-${player.slot || 1} is-local`
            : `board-token board-token-absolute entity-token player-token-anchor player-token-slot-${player.slot || 1}`,
          style: absoluteTokenStyle(player.x, player.y)
        },
        createElement(
          "div",
          motionAttrs,
          tokenSprite(playerSpriteClass(player))
        )
      )
    );
  });

  return createElement("div", { class: "board-layer board-overlay-layer board-layer-players" }, ...players);
}

function BombLayerView(gameState) {
  const bombs = [];

  gameState.bombs.forEach(bomb => {
    bombs.push(
      createElement(
        "div",
        {
          key: `bomb-${bomb.id}`,
          class: "board-token board-token-absolute entity-token bomb-token",
          style: absoluteTokenStyle(bomb.x, bomb.y)
        },
        tokenSprite("sprite sprite-bomb")
      )
    );
  });

  return createElement("div", { class: "board-layer board-overlay-layer board-layer-bombs" }, ...bombs);
}

function ExplosionLayerView(gameState) {
  const explosions = [];

  gameState.explosions.forEach(explosion => {
    explosions.push(
      createElement(
        "div",
        {
          key: `explosion-${explosion.x}-${explosion.y}`,
          class: "board-token board-token-absolute entity-token explosion-token",
          style: absoluteTokenStyle(explosion.x, explosion.y)
        },
        tokenSprite("sprite sprite-explosion")
      )
    );
  });

  return createElement("div", { class: "board-layer board-overlay-layer board-layer-effects" }, ...explosions);
}

function ItemLayerView(gameState) {
  const items = gameState.powerUps.map(powerUp => (
    createElement(
      "div",
      {
        key: powerUp.id,
        class: "board-token board-token-absolute item-token powerup-token",
        style: absoluteTokenStyle(powerUp.x, powerUp.y)
      },
      tokenSprite(powerUpSpriteClass(powerUp))
    )
  ));

  return createElement("div", { class: "board-layer board-overlay-layer board-layer-items" }, ...items);
}

function HudIcon(iconClass) {
  return createElement(
    "span",
    { class: "hud-stat-icon", "aria-hidden": "true" },
    tokenSprite(iconClass)
  );
}

function HudCard(label, value, fieldName = null, iconClass = null, valueRef = null) {
  const labelContent = iconClass
    ? createElement(
      "span",
      { class: "hud-stat-heading" },
      HudIcon(iconClass),
      createElement("span", { class: "hud-stat-label" }, label)
    )
    : createElement("span", { class: "hud-stat-label" }, label);

  const valueAttrs = { class: "hud-stat-value" };
  if (fieldName) {
    valueAttrs["data-hud-field"] = fieldName;
  }
  if (typeof valueRef === "function") {
    valueAttrs.ref = valueRef;
  }

  return createElement("div", { class: "hud-stat" }, labelContent, createElement("strong", valueAttrs, value));
}

function HintChip(label, value) {
  return createElement(
    "div",
    { class: "hint-chip" },
    createElement("span", { class: "hint-chip-label" }, label),
    createElement("strong", { class: "hint-chip-value" }, value)
  );
}

function findLocalPlayer(gameState, nickname) {
  return gameState.players.find(player => player.isLocal || player.nickname === nickname) || null;
}

function selectHudSlice(gameState) {
  const localPlayer = gameState.players.find(player => player.isLocal) || null;
  const survivors = gameState.players.filter(player => !player.eliminated).length;

  return [
    gameState.phase,
    gameState.winnerNickname,
    localPlayer ? localPlayer.nickname : null,
    localPlayer ? localPlayer.lives : null,
    localPlayer ? localPlayer.bombLimit : null,
    localPlayer ? localPlayer.blastRadius : null,
    localPlayer ? localPlayer.speedLevel : null,
    survivors
  ];
}

function HudView({ gameState, nickname, connectionState, onLeaveRoom, timeRef }) {
  const localPlayer = findLocalPlayer(gameState, nickname);
  const survivors = gameState.players.filter(player => !player.eliminated).length;
  const phaseText = gameState.phase === "match_over" ? "Match Over" : "Playing";
  const statusText = gameState.phase === "match_over"
    ? gameState.winnerNickname
      ? `${gameState.winnerNickname} won the round.`
      : "The round ended in a draw."
    : "Server-authoritative state is driving this board.";

  return createElement(
    "section",
    { class: "panel-card hud-panel" },
    createElement("p", { class: "eyebrow" }, "Game HUD"),
    createElement("h2", { class: "section-title" }, localPlayer ? localPlayer.nickname : nickname || "Player"),
    createElement("p", { class: "muted" }, statusText),
    createElement("div", { class: "inline-meta" }, createElement("span", { class: "status-chip" }, connectionState)),
    createElement(
      "div",
      { class: "hint-strip" },
      HintChip("Move", "WASD"),
      HintChip("Bomb", "Space"),
      HintChip("Debug", "F3")
    ),
    createElement(
      "div",
      { class: "hud-grid" },
      HudCard("Phase", phaseText),
      HudCard("Time", formatTime(gameState.elapsedMs), "time", null, timeRef),
      HudCard("Lives", localPlayer ? String(localPlayer.lives) : "-"),
      HudCard(
        "Bombs",
        localPlayer ? String(localPlayer.bombLimit) : "-",
        null,
        "sprite sprite-powerup sprite-powerup-bombs"
      ),
      HudCard(
        "Range",
        localPlayer ? String(localPlayer.blastRadius) : "-",
        null,
        "sprite sprite-powerup sprite-powerup-flames"
      ),
      HudCard(
        "Speed",
        localPlayer ? `+${localPlayer.speedLevel || 0}` : "-",
        null,
        "sprite sprite-powerup sprite-powerup-speed"
      ),
      HudCard("Survivors", String(survivors))
    ),
    createElement(
      "div",
      { class: "action-row" },
      createElement(
        "button",
        {
          type: "button",
          class: "secondary-btn",
          onClick: onLeaveRoom
        },
        "Leave Room"
      )
    )
  );
}

function ChatMessageView(message) {
  return createElement(
    "div",
    {
      key: message.id,
      class: message.tone === "system" ? "chat-message system" : "chat-message"
    },
    createElement("span", { class: "chat-sender" }, message.sender),
    createElement("span", { class: "chat-text" }, message.text)
  );
}

function ChatPanelView({ title, hint, nickname, chatState, onDraftChange, onSend, inputRef = null }) {
  return createElement(
    "section",
    { class: "panel-card chat-panel" },
    createElement("p", { class: "eyebrow" }, title),
    createElement("h2", { class: "section-title" }, "Chat"),
    createElement("p", { class: "muted" }, hint),
    createElement(
      "div",
      { class: "inline-meta" },
      createElement("span", { class: "status-chip" }, `${chatState.messages.length} messages`),
      createElement("span", { class: "status-chip" }, nickname ? `as ${nickname}` : "guest")
    ),
    createElement("div", { class: "chat-scroll" }, ...chatState.messages.map(ChatMessageView)),
    createElement(
      "form",
      {
        class: "chat-form",
        onSubmit: event => {
          event.preventDefault();
          onSend();
        }
      },
      createElement("input", {
        type: "text",
        class: "text-input chat-input",
        value: chatState.draft,
        placeholder: nickname ? `Message as ${nickname}` : "Type a message",
        ref: inputRef,
        onInput: event => onDraftChange(event.target.value)
      }),
      createElement(
        "button",
        {
          type: "submit",
          class: "primary-btn"
        },
        "Send"
      )
    )
  );
}

function DiagnosticsRow(label, value) {
  return createElement(
    "div",
    { class: "diagnostics-row" },
    createElement("span", { class: "diagnostics-label" }, label),
    createElement("strong", { class: "diagnostics-value" }, value)
  );
}

function DiagnosticsPanelView(diagnosticsState) {
  if (!diagnosticsState || diagnosticsState.visible !== true) {
    return createElement("section", { class: "diagnostics-panel is-hidden" });
  }

  return createElement(
    "section",
    { class: "panel-card diagnostics-panel" },
    createElement("p", { class: "eyebrow" }, "Diagnostics"),
    createElement(
      "div",
      { class: "diagnostics-grid" },
      DiagnosticsRow("FPS", diagnosticsState.fps.toFixed(1)),
      DiagnosticsRow("Conn", diagnosticsState.connectionState),
      DiagnosticsRow("In/s", diagnosticsState.inboundMessagesPerSecond.toFixed(1)),
      DiagnosticsRow("Snap/s", diagnosticsState.gameSnapshotsPerSecond.toFixed(1)),
      DiagnosticsRow("Bytes", `${diagnosticsState.averagePayloadBytes} avg`),
      DiagnosticsRow("Last", `${diagnosticsState.lastPayloadBytes} b`),
      DiagnosticsRow("Room", diagnosticsState.roomStatus),
      DiagnosticsRow("Tick Avg", `${diagnosticsState.serverTickAverageMs} ms`),
      DiagnosticsRow("Tick Max", `${diagnosticsState.serverTickMaxMs} ms`),
      DiagnosticsRow("Out/s", String(diagnosticsState.serverOutboundMessagesPerSecond)),
      DiagnosticsRow("Game Bcasts", String(diagnosticsState.serverGameBroadcastsPerSecond))
    )
  );
}

function clearContainer(container) {
  if (container) {
    container.innerHTML = "";
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function createGameVisualRuntime({ overlayContainers = [], measurementContainer, gameStore, reportFrame }) {
  const playerAnimations = new Map();
  const playerMotionNodes = new Map();
  const playerMotionRefs = new Map();
  const sizedOverlayContainers = overlayContainers.filter(Boolean);
  const ResizeObserverCtor = window.ResizeObserver || globalThis.ResizeObserver;
  let hudTimeNode = null;
  let frameId = null;
  let destroyed = false;
  let boardMetrics = { stepX: 0, stepY: 0 };
  let resizeObserver = null;
  let elapsedBaseMs = gameStore.getState().elapsedMs;
  let elapsedAnchorMs = performance.now();
  let phase = gameStore.getState().phase;

  function getInterpolatedPosition(entry, now) {
    if (!entry || entry.durationMs <= 0) {
      return {
        x: entry ? entry.targetX : 0,
        y: entry ? entry.targetY : 0
      };
    }

    const progress = clamp((now - entry.startedAtMs) / entry.durationMs, 0, 1);
    return {
      x: entry.startX + (entry.targetX - entry.startX) * progress,
      y: entry.startY + (entry.targetY - entry.startY) * progress
    };
  }

  function inferFacing(fromX, fromY, toX, toY, fallback = "front") {
    if (toX > fromX) {
      return "right";
    }

    if (toX < fromX) {
      return "left";
    }

    if (toY < fromY) {
      return "back";
    }

    if (toY > fromY) {
      return "front";
    }

    return fallback;
  }

  function applyOverlayMetrics(cellWidth, cellHeight, stepX, stepY) {
    sizedOverlayContainers.forEach(container => {
      container.style.setProperty("--board-step-x", `${stepX}px`);
      container.style.setProperty("--board-step-y", `${stepY}px`);
      container.style.setProperty("--token-size-x", `${cellWidth}px`);
      container.style.setProperty("--token-size-y", `${cellHeight}px`);
    });
  }

  function updateBoardMetrics(rect = null) {
    const nextWidth = rect && typeof rect.width === "number"
      ? rect.width
      : measurementContainer.clientWidth;
    const nextHeight = rect && typeof rect.height === "number"
      ? rect.height
      : measurementContainer.clientHeight;
    if (!nextWidth || !nextHeight) {
      return;
    }

    const styles = window.getComputedStyle(measurementContainer);
    const gap = parseFloat(styles.getPropertyValue("--board-gap")) || 0;
    const { width, height } = gameStore.getState();
    const cellWidth = (nextWidth - gap * Math.max(0, width - 1)) / width;
    const cellHeight = (nextHeight - gap * Math.max(0, height - 1)) / height;
    const stepX = cellWidth + gap;
    const stepY = cellHeight + gap;

    boardMetrics = {
      stepX,
      stepY
    };
    applyOverlayMetrics(cellWidth, cellHeight, stepX, stepY);
  }

  function getPlayerMotionRef(playerId) {
    if (playerMotionRefs.has(playerId)) {
      return playerMotionRefs.get(playerId);
    }

    const ref = node => {
      if (node) {
        playerMotionNodes.set(playerId, node);
        return;
      }

      playerMotionNodes.delete(playerId);
    };

    playerMotionRefs.set(playerId, ref);
    return ref;
  }

  function setHudTimeRef(node) {
    hudTimeNode = node;
  }

  function syncPlayers(players) {
    const now = performance.now();
    const nextIds = new Set();

    players.forEach(player => {
      nextIds.add(player.id);
      const existing = playerAnimations.get(player.id);

      if (!existing) {
        playerAnimations.set(player.id, {
          startX: player.x,
          startY: player.y,
          targetX: player.x,
          targetY: player.y,
          startedAtMs: now,
          durationMs: 0,
          facing: "front",
          player
        });
        return;
      }

      const positionChanged = player.x !== existing.targetX || player.y !== existing.targetY;
      const stateChanged = !existing.player
        || existing.player.eliminated !== player.eliminated
        || existing.player.alive !== player.alive;

      if (!positionChanged && !stateChanged) {
        existing.player = player;
        return;
      }

      const currentPosition = getInterpolatedPosition(existing, now);
      const travelDistance = Math.abs(player.x - existing.targetX) + Math.abs(player.y - existing.targetY);
      const shouldSnap = stateChanged || travelDistance > 1;

      existing.startX = shouldSnap ? player.x : currentPosition.x;
      existing.startY = shouldSnap ? player.y : currentPosition.y;
      existing.targetX = player.x;
      existing.targetY = player.y;
      existing.startedAtMs = now;
      existing.durationMs = shouldSnap
        ? 0
        : Math.max(48, Math.min(180, player.moveIntervalMs || 140));
      if (positionChanged) {
        existing.facing = inferFacing(
          existing.startX,
          existing.startY,
          existing.targetX,
          existing.targetY,
          existing.facing
        );
      }
      existing.player = player;
    });

    [...playerAnimations.keys()].forEach(playerId => {
      if (!nextIds.has(playerId)) {
        playerAnimations.delete(playerId);
        playerMotionNodes.delete(playerId);
        playerMotionRefs.delete(playerId);
      }
    });
  }

  function syncClock(nextElapsedMs, nextPhase) {
    elapsedBaseMs = nextElapsedMs;
    elapsedAnchorMs = performance.now();
    phase = nextPhase;
  }

  function applyFrame(now) {
    playerMotionNodes.forEach((node, playerId) => {
      const entry = playerAnimations.get(playerId);
      if (!entry) {
        return;
      }

      const position = getInterpolatedPosition(entry, now);
      const offsetX = (position.x - entry.targetX) * boardMetrics.stepX;
      const offsetY = (position.y - entry.targetY) * boardMetrics.stepY;
      const nextTransform = (Math.abs(offsetX) < 0.01 && Math.abs(offsetY) < 0.01)
        ? ""
        : `translate3d(${offsetX}px, ${offsetY}px, 0)`;
      const isMoving = entry.durationMs > 0 && now - entry.startedAtMs < entry.durationMs;

      if (node.style.transform !== nextTransform) {
        node.style.transform = nextTransform;
      }

      if (node.dataset.facing !== entry.facing) {
        node.dataset.facing = entry.facing;
      }

      node.classList.toggle("is-moving", isMoving);
    });

    if (hudTimeNode) {
      const displayElapsedMs = phase === "playing"
        ? elapsedBaseMs + (now - elapsedAnchorMs)
        : elapsedBaseMs;
      const nextText = formatTime(displayElapsedMs);
      if (hudTimeNode.textContent !== nextText) {
        hudTimeNode.textContent = nextText;
      }
    }
  }

  function renderFrame(now) {
    if (destroyed) {
      return;
    }

    if (typeof reportFrame === "function") {
      reportFrame(now);
    }

    applyFrame(now);
    frameId = window.requestAnimationFrame(renderFrame);
  }

  function handleResize() {
    updateBoardMetrics();
    applyFrame(performance.now());
  }

  syncPlayers(gameStore.getState().players);
  syncClock(gameStore.getState().elapsedMs, gameStore.getState().phase);
  updateBoardMetrics();
  if (ResizeObserverCtor) {
    resizeObserver = new ResizeObserverCtor(entries => {
      entries.forEach(entry => {
        if (entry.target === measurementContainer) {
          updateBoardMetrics(entry.contentRect);
          applyFrame(performance.now());
        }
      });
    });
    resizeObserver.observe(measurementContainer);
  } else {
    window.addEventListener("resize", handleResize);
  }
  frameId = window.requestAnimationFrame(renderFrame);

  return {
    getPlayerMotionRef,
    setHudTimeRef,
    syncPlayers,
    syncClock,
    renderNow() {
      applyFrame(performance.now());
    },
    destroy() {
      if (destroyed) {
        return;
      }

      destroyed = true;
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener("resize", handleResize);
      }
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
      playerAnimations.clear();
      playerMotionNodes.clear();
      playerMotionRefs.clear();
      hudTimeNode = null;
    }
  };
}

export function mountChatRuntime({
  container,
  chatStore,
  uiStore,
  title,
  hint,
  onDraftChange,
  onSend
}) {
  if (!container) {
    return {
      destroy() {}
    };
  }

  let inputNode = null;

  function renderChat() {
    render(
      ChatPanelView({
        title,
        hint,
        nickname: uiStore.getState().nickname,
        chatState: chatStore.getState(),
        inputRef: node => {
          inputNode = node;
        },
        onDraftChange,
        onSend
      }),
      container
    );
  }

  renderChat();

  const unsubscribeChat = chatStore.subscribe(
    state => state.messages,
    renderChat,
    { equalityFn: Object.is }
  );
  const unsubscribeDraft = chatStore.subscribe(
    state => state.draft,
    draft => {
      if (inputNode && inputNode.value !== draft) {
        inputNode.value = draft;
      }
    }
  );
  const unsubscribeNickname = uiStore.subscribe(
    state => state.nickname,
    renderChat
  );

  return {
    destroy() {
      unsubscribeChat();
      unsubscribeDraft();
      unsubscribeNickname();
      clearContainer(container);
      inputNode = null;
    }
  };
}

function mountDiagnosticsRuntime({ container, diagnosticsStore }) {
  if (!container || !diagnosticsStore) {
    return {
      destroy() {}
    };
  }

  function renderDiagnostics() {
    render(DiagnosticsPanelView(diagnosticsStore.getState()), container);
  }

  renderDiagnostics();
  const unsubscribe = diagnosticsStore.subscribe(renderDiagnostics);

  return {
    destroy() {
      unsubscribe();
      clearContainer(container);
    }
  };
}

export function mountGameRuntime({
  terrainContainer,
  blockContainer,
  itemContainer,
  playerContainer,
  bombContainer,
  effectContainer,
  hudContainer,
  debugContainer,
  chatContainer,
  gameStore,
  chatStore,
  diagnosticsStore,
  reportFrame,
  uiStore,
  onDraftChange,
  onSend,
  onLeaveRoom
}) {
  if (
    !terrainContainer
    || !blockContainer
    || !itemContainer
    || !playerContainer
    || !bombContainer
    || !effectContainer
    || !hudContainer
    || !chatContainer
  ) {
    return null;
  }

  const visualRuntime = createGameVisualRuntime({
    overlayContainers: [itemContainer, playerContainer, bombContainer, effectContainer],
    measurementContainer: playerContainer,
    gameStore,
    reportFrame
  });

  render(TerrainLayerView(gameStore.getState()), terrainContainer);

  function renderBlocks() {
    render(BlockLayerView(gameStore.getState()), blockContainer);
  }

  function renderPlayers() {
    visualRuntime.syncPlayers(gameStore.getState().players);
    render(
      PlayerLayerView(gameStore.getState(), {
        getPlayerMotionRef: visualRuntime.getPlayerMotionRef
      }),
      playerContainer
    );
    visualRuntime.renderNow();
  }

  function renderBombs() {
    render(BombLayerView(gameStore.getState()), bombContainer);
  }

  function renderEffects() {
    render(ExplosionLayerView(gameStore.getState()), effectContainer);
  }

  function renderItems() {
    render(ItemLayerView(gameStore.getState()), itemContainer);
  }

  function renderHud() {
    render(
      HudView({
        gameState: gameStore.getState(),
        nickname: uiStore.getState().nickname,
        connectionState: uiStore.getState().connectionState,
        onLeaveRoom,
        timeRef: visualRuntime.setHudTimeRef
      }),
      hudContainer
    );
    visualRuntime.renderNow();
  }

  const chatRuntime = mountChatRuntime({
    container: chatContainer,
    chatStore,
    uiStore,
    title: "Gameplay Panel",
    hint: "Messages in this panel relay through the room server while the match runs.",
    onDraftChange,
    onSend
  });
  const diagnosticsRuntime = mountDiagnosticsRuntime({
    container: debugContainer,
    diagnosticsStore
  });

  renderBlocks();
  renderItems();
  renderPlayers();
  renderBombs();
  renderEffects();
  renderHud();

  const unsubscribeBlocks = gameStore.subscribe(
    state => state.board,
    renderBlocks
  );
  const unsubscribePlayers = gameStore.subscribe(
    state => state.players,
    renderPlayers
  );
  const unsubscribeBombs = gameStore.subscribe(
    state => state.bombs,
    renderBombs
  );
  const unsubscribeEffects = gameStore.subscribe(
    state => state.explosions,
    renderEffects
  );
  const unsubscribeItems = gameStore.subscribe(
    state => state.powerUps,
    renderItems
  );
  const unsubscribeHud = gameStore.subscribe(
    selectHudSlice,
    renderHud,
    { equalityFn: sameRenderSlice }
  );
  const unsubscribeClock = gameStore.subscribe(
    state => [state.elapsedMs, state.phase],
    slice => {
      visualRuntime.syncClock(slice[0], slice[1]);
      visualRuntime.renderNow();
    },
    { equalityFn: sameRenderSlice }
  );
  const unsubscribeNickname = uiStore.subscribe(
    state => [state.nickname, state.connectionState],
    renderHud,
    { equalityFn: sameRenderSlice }
  );

  return {
    destroy() {
      unsubscribeBlocks();
      unsubscribeItems();
      unsubscribePlayers();
      unsubscribeBombs();
      unsubscribeEffects();
      unsubscribeHud();
      unsubscribeClock();
      unsubscribeNickname();
      visualRuntime.destroy();
      chatRuntime.destroy();
      diagnosticsRuntime.destroy();
      clearContainer(terrainContainer);
      clearContainer(blockContainer);
      clearContainer(itemContainer);
      clearContainer(playerContainer);
      clearContainer(bombContainer);
      clearContainer(effectContainer);
      clearContainer(hudContainer);
    }
  };
}

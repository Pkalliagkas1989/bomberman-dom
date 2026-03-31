import { createApp, createInputManager } from "../framework/framework.js";
import {
  GAME_BOMB_ROOT_ID,
  GAME_DEBUG_ROOT_ID,
  GAME_BLOCK_ROOT_ID,
  GAME_EFFECT_ROOT_ID,
  GAME_HUD_ROOT_ID,
  GAME_ITEM_ROOT_ID,
  GAME_PLAYER_ROOT_ID,
  GAME_TERRAIN_ROOT_ID,
  SHARED_CHAT_ROOT_ID,
  mountChatRuntime,
  mountGameRuntime
} from "./layers.js";
import { createDiagnosticsController } from "./debug/diagnostics.js";
import { createBombermanSocketClient } from "./network/socketClient.js";
import { MESSAGE_TYPES } from "./network/messageTypes.js";
import { GameScreen, LobbyScreen, NicknameScreen, ResultScreen } from "./screens.js";
import {
  appendServerChatMessage,
  chatStore,
  postSystemMessage,
  resetChatState,
  setChatDraft
} from "./state/chatStore.js";
import { applyGameSnapshot, gameStore, resetGameState } from "./state/gameStore.js";
import {
  applyLobbySnapshot,
  lobbyStore,
  resetLobbyState,
  setLobbyConnecting,
  setLobbyDisconnected
} from "./state/lobbyStore.js";
import {
  setConnectionState,
  setNicknameDraft,
  submitNickname,
  uiStore
} from "./state/uiStore.js";

const app = createApp({ mode: "hash" });
const input = createInputManager({ trackBy: "code" });
const socketClient = createBombermanSocketClient();
const diagnostics = createDiagnosticsController();

const directionStack = [];

let runtimeSyncQueued = false;
let activeRuntimeKey = null;
let screenRuntime = null;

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

function clearTransientControls() {
  directionStack.length = 0;
}

function isDirectionCode(code) {
  return code === "ArrowUp"
    || code === "ArrowRight"
    || code === "ArrowDown"
    || code === "ArrowLeft"
    || code === "KeyW"
    || code === "KeyD"
    || code === "KeyS"
    || code === "KeyA";
}

function codeToDirection(code) {
  switch (code) {
    case "ArrowUp":
    case "KeyW":
      return "up";
    case "ArrowRight":
    case "KeyD":
      return "right";
    case "ArrowDown":
    case "KeyS":
      return "down";
    case "ArrowLeft":
    case "KeyA":
      return "left";
    default:
      return null;
  }
}

function pushDirection(direction) {
  const existingIndex = directionStack.indexOf(direction);
  if (existingIndex >= 0) {
    directionStack.splice(existingIndex, 1);
  }

  directionStack.unshift(direction);
}

function removeDirection(direction) {
  const index = directionStack.indexOf(direction);
  if (index >= 0) {
    directionStack.splice(index, 1);
  }
}

function getMovementDirection() {
  return directionStack[0] || null;
}

function sendMovementIntent() {
  if (app.getCurrentPath() !== "/game") {
    return;
  }

  socketClient.sendInput(getMovementDirection());
}

function isEditableTarget(target) {
  if (!target || typeof target.tagName !== "string") {
    return false;
  }

  const tagName = target.tagName.toUpperCase();
  return tagName === "INPUT" || tagName === "TEXTAREA" || target.isContentEditable === true;
}

function destroyScreenRuntime() {
  if (!screenRuntime) {
    return;
  }

  screenRuntime.destroy();
  screenRuntime = null;
  activeRuntimeKey = null;
}

function queueRuntimeSync() {
  if (runtimeSyncQueued) {
    return;
  }

  runtimeSyncQueued = true;
  window.requestAnimationFrame(() => {
    runtimeSyncQueued = false;
    syncScreenRuntime();
  });
}

function queueUiRender() {
  app.update();
  queueRuntimeSync();
}

function ensureAccessibleRoute() {
  const path = app.getCurrentPath();
  const nickname = uiStore.getState().nickname;

  if (!nickname && path !== "/") {
    app.navigate("/");
    queueUiRender();
    return false;
  }

  if (path === "/result" && gameStore.getState().phase !== "match_over") {
    app.navigate("/game");
    queueUiRender();
    return false;
  }

  return true;
}

function connectToLobby() {
  const nickname = uiStore.getState().nickname;
  if (!nickname) {
    return;
  }

  setConnectionState("connecting");
  diagnostics.setConnectionState("connecting");
  setLobbyConnecting(nickname);
  socketClient.connectLobby(nickname);
  queueUiRender();
}

function sendChatMessage() {
  const trimmedText = chatStore.getState().draft.trim();
  if (!trimmedText) {
    return;
  }

  if (!socketClient.sendChatMessage(trimmedText)) {
    postSystemMessage("Chat is unavailable while disconnected.");
    return;
  }

  setChatDraft("");
}

function toggleReadyState() {
  const lobbyState = lobbyStore.getState();
  const localPlayer = lobbyState.players.find(player => player.isLocal) || null;
  if (!localPlayer) {
    postSystemMessage("Ready check is not available until your lobby slot is confirmed.");
    return;
  }

  const nextReady = localPlayer.ready !== true;
  if (!socketClient.sendReady(nextReady)) {
    postSystemMessage("Ready check is unavailable while disconnected.");
  }
}

function leaveRoom() {
  clearTransientControls();
  destroyScreenRuntime();
  socketClient.disconnect();
  setConnectionState("disconnected");
  diagnostics.setConnectionState("disconnected");
  resetChatState();
  resetGameState();
  resetLobbyState();
  app.navigate("/");
  queueUiRender();
}

function handleNicknameSubmit() {
  const nickname = submitNickname();
  if (!nickname) {
    return;
  }

  clearTransientControls();
  resetChatState();
  resetLobbyState();
  resetGameState();
  setLobbyConnecting(nickname);
  postSystemMessage(`Connecting ${nickname} to the room server.`);
  app.navigate("/lobby");
  queueUiRender();
  connectToLobby();
}

function handleSocketMessage(payload) {
  if (!payload || typeof payload !== "object") {
    return;
  }

  diagnostics.recordSocketMessage(payload);

  if (payload.type === MESSAGE_TYPES.LOBBY_STATE) {
    applyLobbySnapshot(payload.payload || {}, uiStore.getState().nickname);

    if (payload.payload && payload.payload.status === "in_game" && app.getCurrentPath() !== "/game") {
      app.navigate("/game");
    } else if (
      payload.payload
      && payload.payload.status !== "match_over"
      && (app.getCurrentPath() === "/game" || app.getCurrentPath() === "/result")
    ) {
      app.navigate("/lobby");
    }

    queueUiRender();
    return;
  }

  if (payload.type === MESSAGE_TYPES.MATCH_STARTED) {
    resetGameState();
    postSystemMessage("Server started the match.");
    app.navigate("/game");
    queueUiRender();
    return;
  }

  if (payload.type === MESSAGE_TYPES.GAME_STATE) {
    applyGameSnapshot(payload.payload || {}, uiStore.getState().nickname);
    if (app.getCurrentPath() !== "/game" && gameStore.getState().phase === "playing") {
      app.navigate("/game");
      queueUiRender();
      return;
    }

    queueRuntimeSync();
    return;
  }

  if (payload.type === MESSAGE_TYPES.MATCH_ENDED) {
    applyGameSnapshot(payload.payload || {}, uiStore.getState().nickname);
    const snapshot = payload.payload || {};
    postSystemMessage(
      snapshot.winnerNickname
        ? `${snapshot.winnerNickname} won the round.`
        : "The round ended in a draw."
    );
    app.navigate("/result");
    queueUiRender();
    return;
  }

  if (payload.type === MESSAGE_TYPES.DEBUG_STATS) {
    diagnostics.recordServerStats(payload.payload || {});
    return;
  }

  if (payload.type === MESSAGE_TYPES.CHAT_MESSAGE) {
    appendServerChatMessage(payload.payload || {});
    return;
  }

  if (payload.type === MESSAGE_TYPES.ERROR) {
    const message = payload.payload && payload.payload.message
      ? payload.payload.message
      : "Unknown server error.";
    setConnectionState("error");
    setLobbyDisconnected(message);
    postSystemMessage(message);
    queueUiRender();
  }
}

socketClient.on("open", () => {
  setConnectionState("connected");
  diagnostics.setConnectionState("connected");
  postSystemMessage("Connected to the lobby server.");
  queueUiRender();
  sendMovementIntent();
});

socketClient.on("close", () => {
  setConnectionState("disconnected");
  diagnostics.setConnectionState("disconnected");
  setLobbyDisconnected("Disconnected from the room server.");
  postSystemMessage("Disconnected from the lobby server.");
  queueUiRender();
});

socketClient.on("error", payload => {
  const message = payload && payload.error && payload.error.message
    ? payload.error.message
    : "Socket error.";
  setConnectionState("error");
  diagnostics.setConnectionState("error");
  setLobbyDisconnected(message);
  postSystemMessage(message);
  queueUiRender();
});

socketClient.on("reconnect_scheduled", payload => {
  const delaySeconds = payload && typeof payload.delay === "number"
    ? (payload.delay / 1000).toFixed(1)
    : "?";
  setConnectionState("reconnecting");
  diagnostics.setConnectionState("reconnecting");
  setLobbyDisconnected(`Reconnecting to the room server in ${delaySeconds}s.`);
  queueUiRender();
});

socketClient.on("message", handleSocketMessage);

function NicknameView() {
  return NicknameScreen({
    uiState: uiStore.getState(),
    onNicknameInput: setNicknameDraft,
    onSubmit: handleNicknameSubmit
  });
}

function LobbyView() {
  return LobbyScreen({
    uiState: uiStore.getState(),
    lobbyState: lobbyStore.getState(),
    onToggleReady: toggleReadyState,
    onReconnect: connectToLobby,
    onBackToEntry: leaveRoom
  });
}

function GameView() {
  return GameScreen({
    uiState: uiStore.getState(),
    onLeaveRoom: leaveRoom
  });
}

function ResultView() {
  return ResultScreen({
    uiState: uiStore.getState(),
    gameState: gameStore.getState(),
    onReturnToEntry: leaveRoom
  });
}

function syncScreenRuntime() {
  if (!ensureAccessibleRoute()) {
    return;
  }

  const path = app.getCurrentPath();
  const nextRuntimeKey = path === "/game"
    ? "game"
    : path === "/lobby"
      ? "lobby-chat"
      : null;

  if (nextRuntimeKey !== activeRuntimeKey) {
    destroyScreenRuntime();
  }

  if (path !== "/game") {
    clearTransientControls();
  }

  if (path === "/lobby") {
    if (screenRuntime) {
      return;
    }

    const chatContainer = document.getElementById(SHARED_CHAT_ROOT_ID);
    if (!chatContainer) {
      queueRuntimeSync();
      return;
    }

    screenRuntime = mountChatRuntime({
      container: chatContainer,
      chatStore,
      uiStore,
      title: "Lobby Panel",
      hint: "Messages in this panel relay through the room server.",
      onDraftChange: setChatDraft,
      onSend: sendChatMessage
    });
    activeRuntimeKey = nextRuntimeKey;
    return;
  }

  if (path === "/game") {
    if (screenRuntime) {
      return;
    }

    const terrainContainer = document.getElementById(GAME_TERRAIN_ROOT_ID);
    const blockContainer = document.getElementById(GAME_BLOCK_ROOT_ID);
    const itemContainer = document.getElementById(GAME_ITEM_ROOT_ID);
    const playerContainer = document.getElementById(GAME_PLAYER_ROOT_ID);
    const bombContainer = document.getElementById(GAME_BOMB_ROOT_ID);
    const effectContainer = document.getElementById(GAME_EFFECT_ROOT_ID);
    const hudContainer = document.getElementById(GAME_HUD_ROOT_ID);
    const debugContainer = document.getElementById(GAME_DEBUG_ROOT_ID);
    const chatContainer = document.getElementById(SHARED_CHAT_ROOT_ID);

    if (
      !terrainContainer
      || !blockContainer
      || !itemContainer
      || !playerContainer
      || !bombContainer
      || !effectContainer
      || !hudContainer
      || !debugContainer
      || !chatContainer
    ) {
      queueRuntimeSync();
      return;
    }

    screenRuntime = mountGameRuntime({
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
      diagnosticsStore: diagnostics.store,
      reportFrame: now => diagnostics.recordFrame(now),
      uiStore,
      onDraftChange: setChatDraft,
      onSend: sendChatMessage,
      onLeaveRoom: leaveRoom
    });
    activeRuntimeKey = nextRuntimeKey;
    return;
  }

  destroyScreenRuntime();
}

input.onKeyDown(payload => {
  if (app.getCurrentPath() !== "/game" || isEditableTarget(payload.event.target)) {
    return;
  }

  if (isDirectionCode(payload.key)) {
    payload.event.preventDefault();

    if (payload.firstPress) {
      pushDirection(codeToDirection(payload.key));
      sendMovementIntent();
    }
    return;
  }

  if (!payload.firstPress) {
    return;
  }

  if (payload.key === "Space" || payload.key === "KeyX" || payload.key === "Enter") {
    payload.event.preventDefault();
    socketClient.placeBomb();
  }

  if (payload.key === "F3") {
    payload.event.preventDefault();
    diagnostics.toggleVisible();
  }

  if (payload.key === "Escape") {
    payload.event.preventDefault();
    leaveRoom();
  }
});

input.onKeyUp(payload => {
  if (app.getCurrentPath() !== "/game" || isEditableTarget(payload.event.target)) {
    return;
  }

  if (!isDirectionCode(payload.key)) {
    return;
  }

  removeDirection(codeToDirection(payload.key));
  sendMovementIntent();
});

const handleWindowBlur = () => {
  clearTransientControls();
  input.clear();
  socketClient.sendInput(null);
};

window.addEventListener("blur", handleWindowBlur);

const unsubscribeUi = uiStore.subscribe(
  state => [state.nicknameDraft, state.nickname, state.connectionState],
  queueUiRender,
  { equalityFn: sameRenderSlice }
);

const unsubscribeLobby = lobbyStore.subscribe(
  state => [
    state.status,
    state.roomStatusText,
    state.playerCount,
    state.minimumPlayers,
    state.readyCount,
    state.countdownSeconds,
    state.players
  ],
  queueUiRender,
  { equalityFn: sameRenderSlice }
);

app.createRouter({
  "/": NicknameView,
  "/lobby": LobbyView,
  "/game": GameView,
  "/result": ResultView
});

const root = document.getElementById("app");
app.mount(NicknameView, root);
queueUiRender();

window.addEventListener("beforeunload", () => {
  destroyScreenRuntime();
  unsubscribeUi();
  unsubscribeLobby();
  window.removeEventListener("blur", handleWindowBlur);
  socketClient.destroy();
  diagnostics.destroy();
  input.destroy();
  chatStore.destroy();
  gameStore.destroy();
  lobbyStore.destroy();
  uiStore.destroy();
  app.destroy();
}, { once: true });

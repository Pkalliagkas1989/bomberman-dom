import { createStore } from "../../framework/framework.js";
import { MESSAGE_TYPES } from "../network/messageTypes.js";

const FRAME_WINDOW_MS = 500;
const MESSAGE_WINDOW_MS = 1000;

function round1(value) {
  return Number(value.toFixed(1));
}

function createInitialDiagnosticsState({ visible = false } = {}) {
  return {
    visible,
    fps: 0,
    connectionState: "disconnected",
    inboundMessagesPerSecond: 0,
    gameSnapshotsPerSecond: 0,
    averagePayloadBytes: 0,
    lastPayloadBytes: 0,
    roomStatus: "idle",
    serverTickAverageMs: 0,
    serverTickMaxMs: 0,
    serverOutboundMessagesPerSecond: 0,
    serverGameBroadcastsPerSecond: 0
  };
}

export function createDiagnosticsController({
  visible = typeof window !== "undefined" && window.location.search.includes("debug=1")
} = {}) {
  const store = createStore(createInitialDiagnosticsState({ visible }));

  let destroyed = false;
  let frameWindowStartMs = performance.now();
  let frameCount = 0;
  let messageWindowStartMs = Date.now();
  let messageCount = 0;
  let gameSnapshotCount = 0;
  let payloadBytes = 0;
  let lastPayloadBytes = 0;

  function flushMessageWindow(nowMs = Date.now()) {
    if (destroyed) {
      return;
    }

    const elapsedMs = nowMs - messageWindowStartMs;
    if (elapsedMs < MESSAGE_WINDOW_MS) {
      return;
    }

    store.setState({
      inboundMessagesPerSecond: round1((messageCount * 1000) / elapsedMs),
      gameSnapshotsPerSecond: round1((gameSnapshotCount * 1000) / elapsedMs),
      averagePayloadBytes: messageCount > 0 ? Math.round(payloadBytes / messageCount) : 0,
      lastPayloadBytes
    });

    messageWindowStartMs = nowMs;
    messageCount = 0;
    gameSnapshotCount = 0;
    payloadBytes = 0;
  }

  function recordFrame(nowMs = performance.now()) {
    if (destroyed) {
      return;
    }

    frameCount += 1;
    flushMessageWindow(Date.now());

    const elapsedMs = nowMs - frameWindowStartMs;
    if (elapsedMs < FRAME_WINDOW_MS) {
      return;
    }

    store.setState({
      fps: round1((frameCount * 1000) / elapsedMs)
    });

    frameWindowStartMs = nowMs;
    frameCount = 0;
  }

  function recordSocketMessage(message) {
    if (destroyed || !message || typeof message !== "object") {
      return;
    }

    flushMessageWindow(Date.now());

    const size = JSON.stringify(message).length;
    messageCount += 1;
    payloadBytes += size;
    lastPayloadBytes = size;

    if (message.type === MESSAGE_TYPES.GAME_STATE) {
      gameSnapshotCount += 1;
    }
  }

  function recordServerStats(snapshot) {
    if (destroyed || !snapshot || typeof snapshot !== "object") {
      return;
    }

    store.setState({
      roomStatus: snapshot.roomStatus || "idle",
      serverTickAverageMs: typeof snapshot.avgGameTickMs === "number" ? snapshot.avgGameTickMs : 0,
      serverTickMaxMs: typeof snapshot.maxGameTickMs === "number" ? snapshot.maxGameTickMs : 0,
      serverOutboundMessagesPerSecond: typeof snapshot.outboundMessagesPerSecond === "number"
        ? snapshot.outboundMessagesPerSecond
        : 0,
      serverGameBroadcastsPerSecond: typeof snapshot.gameBroadcastsPerSecond === "number"
        ? snapshot.gameBroadcastsPerSecond
        : 0
    });
  }

  function setConnectionState(connectionState) {
    if (destroyed) {
      return;
    }

    store.setState({ connectionState });
  }

  function toggleVisible() {
    if (destroyed) {
      return;
    }

    store.setState({
      visible: !store.getState().visible
    });
  }

  function destroy() {
    destroyed = true;
    store.destroy();
  }

  return {
    store,
    recordFrame,
    recordSocketMessage,
    recordServerStats,
    setConnectionState,
    toggleVisible,
    destroy
  };
}

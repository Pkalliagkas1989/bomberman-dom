import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { dirname, extname, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket, WebSocketServer } from "ws";
import { MESSAGE_TYPES } from "../bomberman/network/messageTypes.js";
import { RoomManager } from "./rooms/roomManager.js";
import {
  createChatMessage,
  createDebugStatsMessage,
  createErrorMessage,
  createGameStateMessage,
  createLobbyStateMessage,
  createMatchEndedMessage,
  createMatchStartedMessage,
  parseIncomingMessage
} from "./ws/protocol.js";

const DEFAULT_PORT = Number(process.env.BOMBERMAN_PORT || process.env.BOMBERMAN_WS_PORT || 8081);
const DEFAULT_ROOM_ID = "main";
const DEFAULT_LOBBY_TICK_MS = 1000;
const DEFAULT_GAME_TICK_MS = 80;
const DEFAULT_DEBUG_TICK_MS = 1000;
const DEFAULT_STATIC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WS_PATH = "/ws";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8"
};

function applySecurityHeaders(response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader("Content-Security-Policy", [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self' ws: wss:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'"
  ].join("; "));
}

function getStaticPathFromRequest(requestPathname) {
  let pathname = requestPathname;

  if (pathname === "/") {
    pathname = "/index.html";
  } else if (pathname.endsWith("/")) {
    pathname = `${pathname}index.html`;
  }

  try {
    const decodedPathname = decodeURIComponent(pathname);
    return normalize(decodedPathname).replace(/^[/\\]+/, "");
  } catch {
    return null;
  }
}

function resolveStaticFilePath(staticRoot, requestPathname) {
  const relativePath = getStaticPathFromRequest(requestPathname);
  if (!relativePath) {
    return null;
  }

  const absolutePath = resolve(staticRoot, relativePath);
  const normalizedRoot = resolve(staticRoot);
  const rootPrefix = `${normalizedRoot}${sep}`;

  if (absolutePath !== normalizedRoot && !absolutePath.startsWith(rootPrefix)) {
    return null;
  }

  return absolutePath;
}

function getMimeType(filePath) {
  return MIME_TYPES[extname(filePath).toLowerCase()] || "application/octet-stream";
}

function sendHttpError(response, statusCode, message) {
  applySecurityHeaders(response);
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  response.end(message);
}

async function handleStaticRequest(request, response, { staticRoot }) {
  const method = request.method || "GET";
  if (method !== "GET" && method !== "HEAD") {
    sendHttpError(response, 405, "Method Not Allowed");
    return;
  }

  const requestUrl = new URL(request.url || "/", "http://localhost");
  if (requestUrl.pathname === WS_PATH) {
    sendHttpError(response, 426, "Upgrade Required");
    return;
  }

  const filePath = resolveStaticFilePath(staticRoot, requestUrl.pathname);
  if (!filePath) {
    sendHttpError(response, 400, "Invalid Request Path");
    return;
  }

  let fileStats;
  try {
    fileStats = await stat(filePath);
  } catch {
    sendHttpError(response, 404, "Not Found");
    return;
  }

  if (!fileStats.isFile()) {
    sendHttpError(response, 404, "Not Found");
    return;
  }

  applySecurityHeaders(response);
  response.statusCode = 200;
  response.setHeader("Content-Type", getMimeType(filePath));
  response.setHeader("Content-Length", String(fileStats.size));
  response.setHeader("Cache-Control", requestUrl.pathname.endsWith(".html")
    ? "no-store"
    : "public, max-age=3600");

  if (method === "HEAD") {
    response.end();
    return;
  }

  const stream = createReadStream(filePath);
  stream.on("error", () => {
    if (!response.headersSent) {
      sendHttpError(response, 500, "Internal Server Error");
      return;
    }

    response.destroy();
  });
  stream.pipe(response);
}

function isAllowedUpgradePath(pathname) {
  return pathname === "/" || pathname === WS_PATH;
}

function countBytes(value) {
  return Buffer.byteLength(typeof value === "string" ? value : JSON.stringify(value));
}

function createEmptyWindowStats() {
  return {
    inboundMessages: 0,
    inboundBytes: 0,
    outboundMessages: 0,
    outboundBytes: 0,
    lobbyBroadcasts: 0,
    gameBroadcasts: 0,
    chatBroadcasts: 0,
    debugBroadcasts: 0,
    errorMessages: 0,
    gameTickCount: 0,
    gameTickTotalMs: 0,
    gameTickMaxMs: 0
  };
}

function createMetricsState() {
  return {
    totals: {
      inboundMessages: 0,
      inboundBytes: 0,
      outboundMessages: 0,
      outboundBytes: 0
    },
    window: createEmptyWindowStats(),
    lastSnapshot: {
      activeClients: 0,
      playerCount: 0,
      roomStatus: "idle",
      inboundMessagesPerSecond: 0,
      outboundMessagesPerSecond: 0,
      inboundBytesPerSecond: 0,
      outboundBytesPerSecond: 0,
      lobbyBroadcastsPerSecond: 0,
      gameBroadcastsPerSecond: 0,
      chatBroadcastsPerSecond: 0,
      debugBroadcastsPerSecond: 0,
      errorMessagesPerSecond: 0,
      avgGameTickMs: 0,
      maxGameTickMs: 0,
      totalIncomingMessages: 0,
      totalOutgoingMessages: 0
    }
  };
}

export function createBombermanServer({
  port = DEFAULT_PORT,
  staticRoot = DEFAULT_STATIC_ROOT,
  roomId = DEFAULT_ROOM_ID,
  lobbyTickMs = DEFAULT_LOBBY_TICK_MS,
  gameTickMs = DEFAULT_GAME_TICK_MS,
  debugTickMs = DEFAULT_DEBUG_TICK_MS,
  roomOptions = {},
  roomManager = new RoomManager({ roomOptions }),
  silent = false
} = {}) {
  const httpServer = createHttpServer((request, response) => {
    void handleStaticRequest(request, response, { staticRoot });
  });
  const server = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (request, socket, head) => {
    const requestUrl = new URL(request.url || "/", "http://localhost");
    if (!isAllowedUpgradePath(requestUrl.pathname)) {
      socket.write("HTTP/1.1 404 Not Found\\r\\n\\r\\n");
      socket.destroy();
      return;
    }

    server.handleUpgrade(request, socket, head, upgradedSocket => {
      server.emit("connection", upgradedSocket, request);
    });
  });

  httpServer.listen(port);
  const clients = new Map();
  const metrics = createMetricsState();
  let clientSequence = 0;

  function nextClientId() {
    clientSequence += 1;
    return `client-${clientSequence}`;
  }

  function getRoom() {
    return roomManager.getRoom(roomId);
  }

  function recordInbound(rawMessage) {
    const size = countBytes(String(rawMessage));
    metrics.totals.inboundMessages += 1;
    metrics.totals.inboundBytes += size;
    metrics.window.inboundMessages += 1;
    metrics.window.inboundBytes += size;
  }

  function sendSerialized(socket, serializedMessage) {
    if (socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    socket.send(serializedMessage);
    const size = countBytes(serializedMessage);
    metrics.totals.outboundMessages += 1;
    metrics.totals.outboundBytes += size;
    metrics.window.outboundMessages += 1;
    metrics.window.outboundBytes += size;
    return true;
  }

  function send(socket, message) {
    return sendSerialized(socket, JSON.stringify(message));
  }

  function broadcast(message, sockets, category = "generic") {
    if (!Array.isArray(sockets) || sockets.length === 0) {
      return;
    }

    if (category === "lobby") {
      metrics.window.lobbyBroadcasts += 1;
    } else if (category === "game") {
      metrics.window.gameBroadcasts += 1;
    } else if (category === "chat") {
      metrics.window.chatBroadcasts += 1;
    } else if (category === "debug") {
      metrics.window.debugBroadcasts += 1;
    }

    const serializedMessage = JSON.stringify(message);
    sockets.forEach(socket => {
      sendSerialized(socket, serializedMessage);
    });
  }

  function getRoomSockets(targetRoomId) {
    return [...clients.values()]
      .filter(client => client.roomId === targetRoomId)
      .map(client => client.socket);
  }

  function broadcastLobbyState(room) {
    const snapshot = room.getLobbySnapshot();
    broadcast(createLobbyStateMessage(snapshot), getRoomSockets(room.roomId), "lobby");
  }

  function broadcastGameState(room, { includeBoard = false } = {}) {
    const snapshot = room.getGameSnapshot({ includeBoard });
    if (!snapshot) {
      return;
    }

    broadcast(createGameStateMessage(snapshot), getRoomSockets(room.roomId), "game");
  }

  function broadcastMatchEnded(room) {
    const snapshot = room.getGameSnapshot({ includeBoard: true });
    if (!snapshot) {
      return;
    }

    broadcast(createMatchEndedMessage(snapshot), getRoomSockets(room.roomId), "game");
  }

  function maybeBroadcastMatchStarted(room, updateResult) {
    if (!updateResult.matchStarted) {
      return;
    }

    const snapshot = room.getLobbySnapshot();
    broadcast(createMatchStartedMessage(snapshot), getRoomSockets(room.roomId), "game");
    broadcastGameState(room, { includeBoard: true });
  }

  function getClientRoom(client, errorMessage) {
    if (!client.roomId) {
      metrics.window.errorMessages += 1;
      send(client.socket, createErrorMessage(errorMessage));
      return null;
    }

    return roomManager.getRoom(client.roomId);
  }

  function handleJoin(client, payload) {
    const room = getRoom();
    const result = room.addPlayer({
      id: client.id,
      nickname: payload.nickname
    });

    if (!result.ok) {
      metrics.window.errorMessages += 1;
      send(client.socket, createErrorMessage(result.error));
      return;
    }

    client.roomId = roomId;
    const updateResult = room.updateState();
    broadcastLobbyState(room);
    maybeBroadcastMatchStarted(room, updateResult);
  }

  function handleChat(client, payload) {
    const room = getClientRoom(client, "Join a room before chatting.");
    if (!room) {
      return;
    }

    const result = room.addChatMessage(client.id, payload.text);

    if (!result.ok) {
      metrics.window.errorMessages += 1;
      send(client.socket, createErrorMessage(result.error));
      return;
    }

    broadcast(createChatMessage(result.message), getRoomSockets(room.roomId), "chat");
  }

  function handleReady(client, payload) {
    const room = getClientRoom(client, "Join a room before updating ready state.");
    if (!room) {
      return;
    }

    if (typeof payload.ready !== "boolean") {
      metrics.window.errorMessages += 1;
      send(client.socket, createErrorMessage("Ready state must be a boolean."));
      return;
    }

    const result = room.setPlayerReady(client.id, payload.ready);
    if (!result.ok) {
      metrics.window.errorMessages += 1;
      send(client.socket, createErrorMessage(result.error));
      return;
    }

    if (result.changed || result.matchStarted) {
      broadcastLobbyState(room);
    }

    maybeBroadcastMatchStarted(room, result);
  }

  function handleInput(client, payload) {
    const room = getClientRoom(client, "Join a room before sending input.");
    if (!room) {
      return;
    }

    if (!room.isInMatch()) {
      metrics.window.errorMessages += 1;
      send(client.socket, createErrorMessage("Match is not active."));
      return;
    }

    const direction = payload.direction;
    const allowedDirection = direction === null
      || direction === "up"
      || direction === "right"
      || direction === "down"
      || direction === "left";

    if (!allowedDirection) {
      metrics.window.errorMessages += 1;
      send(client.socket, createErrorMessage("Unsupported input direction."));
      return;
    }

    room.setPlayerDirection(client.id, direction);
  }

  function handlePlaceBomb(client) {
    const room = getClientRoom(client, "Join a room before placing bombs.");
    if (!room) {
      return;
    }

    if (!room.isInMatch()) {
      metrics.window.errorMessages += 1;
      send(client.socket, createErrorMessage("Match is not active."));
      return;
    }

    room.queueBombPlacement(client.id);
  }

  function buildDebugSnapshot() {
    const room = getRoom();
    const nextSnapshot = {
      activeClients: clients.size,
      playerCount: room.getPlayerCount(),
      roomStatus: room.getStatus(),
      inboundMessagesPerSecond: metrics.window.inboundMessages,
      outboundMessagesPerSecond: metrics.window.outboundMessages,
      inboundBytesPerSecond: metrics.window.inboundBytes,
      outboundBytesPerSecond: metrics.window.outboundBytes,
      lobbyBroadcastsPerSecond: metrics.window.lobbyBroadcasts,
      gameBroadcastsPerSecond: metrics.window.gameBroadcasts,
      chatBroadcastsPerSecond: metrics.window.chatBroadcasts,
      debugBroadcastsPerSecond: metrics.window.debugBroadcasts,
      errorMessagesPerSecond: metrics.window.errorMessages,
      avgGameTickMs: metrics.window.gameTickCount > 0
        ? Number((metrics.window.gameTickTotalMs / metrics.window.gameTickCount).toFixed(2))
        : 0,
      maxGameTickMs: Number(metrics.window.gameTickMaxMs.toFixed(2)),
      totalIncomingMessages: metrics.totals.inboundMessages,
      totalOutgoingMessages: metrics.totals.outboundMessages
    };

    metrics.lastSnapshot = nextSnapshot;
    metrics.window = createEmptyWindowStats();
    return nextSnapshot;
  }

  function broadcastDebugStats() {
    const sockets = [...clients.values()].map(client => client.socket);
    const snapshot = buildDebugSnapshot();
    if (sockets.length === 0) {
      return;
    }

    broadcast(createDebugStatsMessage(snapshot), sockets, "debug");
  }

  function forceStartMatch(targetRoomId = roomId) {
    const room = roomManager.getRoom(targetRoomId);
    const started = room.startMatch();
    if (!started) {
      return false;
    }

    broadcastLobbyState(room);
    maybeBroadcastMatchStarted(room, { matchStarted: true });
    return true;
  }

  server.on("connection", socket => {
    const client = {
      id: nextClientId(),
      socket,
      roomId: null
    };
    clients.set(client.id, client);

    socket.on("message", rawMessage => {
      recordInbound(rawMessage);

      let decoded;

      try {
        decoded = JSON.parse(String(rawMessage));
      } catch {
        metrics.window.errorMessages += 1;
        send(socket, createErrorMessage("Invalid JSON payload."));
        return;
      }

      const parsed = parseIncomingMessage(decoded);
      if (!parsed.ok) {
        metrics.window.errorMessages += 1;
        send(socket, createErrorMessage(parsed.error));
        return;
      }

      const { message } = parsed;

      if (message.type === MESSAGE_TYPES.JOIN_ROOM) {
        handleJoin(client, message.payload || {});
        return;
      }

      if (message.type === MESSAGE_TYPES.CHAT_MESSAGE) {
        handleChat(client, message.payload || {});
        return;
      }

      if (message.type === MESSAGE_TYPES.SET_READY) {
        handleReady(client, message.payload || {});
        return;
      }

      if (message.type === MESSAGE_TYPES.INPUT) {
        handleInput(client, message.payload || {});
        return;
      }

      if (message.type === MESSAGE_TYPES.PLACE_BOMB) {
        handlePlaceBomb(client);
        return;
      }

      metrics.window.errorMessages += 1;
      send(socket, createErrorMessage(`Unsupported message type: ${message.type}`));
    });

    socket.on("close", () => {
      clients.delete(client.id);

      if (!client.roomId) {
        return;
      }

      const room = roomManager.getRoom(client.roomId);
      const removed = room.removePlayer(client.id);
      if (!removed) {
        return;
      }

      if (room.consumeMatchEnded()) {
        broadcastMatchEnded(room);
        return;
      }

      if (room.isInMatch()) {
        broadcastGameState(room);
        return;
      }

      broadcastLobbyState(room);
    });
  });

  const roomTickTimer = setInterval(() => {
    const room = getRoom();
    if (room.getPlayerCount() === 0) {
      return;
    }

    const updateResult = room.updateState();
    if (updateResult.matchStarted) {
      broadcastLobbyState(room);
      maybeBroadcastMatchStarted(room, updateResult);
      return;
    }

    if (room.isInMatch()) {
      return;
    }

    broadcastLobbyState(room);
  }, lobbyTickMs);

  const gameTickTimer = setInterval(() => {
    const room = getRoom();
    if (!room.isInMatch()) {
      return;
    }

    const startedAtMs = performance.now();
    const tickResult = room.tickMatch(gameTickMs);
    const tickDurationMs = performance.now() - startedAtMs;

    metrics.window.gameTickCount += 1;
    metrics.window.gameTickTotalMs += tickDurationMs;
    metrics.window.gameTickMaxMs = Math.max(metrics.window.gameTickMaxMs, tickDurationMs);

    if (tickResult.ended && room.consumeMatchEnded()) {
      broadcastMatchEnded(room);
      return;
    }

    if (tickResult.changed) {
      broadcastGameState(room, { includeBoard: tickResult.boardChanged });
    }
  }, gameTickMs);

  const debugTickTimer = setInterval(() => {
    broadcastDebugStats();
  }, debugTickMs);

  server.on("close", () => {
    clearInterval(roomTickTimer);
    clearInterval(gameTickTimer);
    clearInterval(debugTickTimer);

    [...clients.values()].forEach(client => {
      if (
        client.socket.readyState === WebSocket.OPEN
        || client.socket.readyState === WebSocket.CONNECTING
      ) {
        client.socket.close(1001, "server closing");
      }
    });
    clients.clear();
  });

  if (!silent) {
    const address = httpServer.address();
    const resolvedPort = typeof address === "object" && address ? address.port : port;
    console.log(`Bomberman server listening on http://localhost:${resolvedPort} (WebSocket at ws://localhost:${resolvedPort}${WS_PATH})`);
  }

  return {
    server,
    roomManager,
    getMetrics() {
      return metrics.lastSnapshot;
    },
    getPort() {
      const address = httpServer.address();
      if (typeof address === "object" && address) {
        return address.port;
      }

      return port;
    },
    forceStartMatch,
    close() {
      return new Promise(resolve => {
        function closeHttpServer() {
          if (!httpServer.listening) {
            resolve();
            return;
          }

          httpServer.close(() => resolve());
        }

        if (server.clients.size === 0) {
          server.close(() => closeHttpServer());
          return;
        }

        let pendingClients = server.clients.size;
        server.clients.forEach(socket => {
          socket.once("close", () => {
            pendingClients -= 1;
            if (pendingClients === 0) {
              server.close(() => closeHttpServer());
            }
          });
          socket.close(1001, "server closing");
        });
      });
    }
  };
}

const isMainModule = process.argv[1]
  && fileURLToPath(import.meta.url) === process.argv[1];

if (isMainModule) {
  createBombermanServer();
}

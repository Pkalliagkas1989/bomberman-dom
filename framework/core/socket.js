const READY_STATE_CONNECTING = 0;
const READY_STATE_OPEN = 1;
const READY_STATE_CLOSED = 3;

function defaultParseMessage(data) {
  if (typeof data !== "string") {
    return data;
  }

  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
}

function defaultSerializeMessage(message) {
  if (typeof message === "string") {
    return message;
  }

  return JSON.stringify(message);
}

function defaultShouldReconnect(event) {
  return event && event.code !== 1000;
}

function createDefaultSocketFactory() {
  return (targetUrl, targetProtocols) => {
    if (typeof WebSocket !== "function") {
      throw new Error("WebSocket is not available in this environment");
    }

    if (targetProtocols === undefined) {
      return new WebSocket(targetUrl);
    }

    return new WebSocket(targetUrl, targetProtocols);
  };
}

/**
 * Creates a socket channel with event subscriptions and optional auto-reconnect.
 * @param {{
 *   url?: string,
 *   protocols?: string | string[],
 *   autoConnect?: boolean,
 *   autoReconnect?: boolean,
 *   reconnectDelay?: number,
 *   maxReconnectDelay?: number,
 *   backoffFactor?: number,
 *   parseMessage?: (data: unknown) => unknown,
 *   serializeMessage?: (message: unknown) => string,
 *   shouldReconnect?: (event: CloseEvent | unknown) => boolean,
 *   createSocket?: (url?: string, protocols?: string | string[]) => WebSocket
 * }} [options]
 * @returns {{
 *   connect: () => WebSocket | null,
 *   disconnect: (code?: number, reason?: string) => void,
 *   send: (message: unknown) => boolean,
 *   subscribe: (listener: (snapshot: unknown) => void) => () => void,
 *   on: (type: "open" | "message" | "close" | "error" | "reconnect_scheduled", listener: (...args: unknown[]) => void) => () => void,
 *   getReadyState: () => number,
 *   isConnected: () => boolean,
 *   destroy: () => void
 * }}
 */
export function createSocketChannel({
  url,
  protocols,
  autoConnect = true,
  autoReconnect = false,
  reconnectDelay = 500,
  maxReconnectDelay = 5000,
  backoffFactor = 1.5,
  parseMessage = defaultParseMessage,
  serializeMessage = defaultSerializeMessage,
  shouldReconnect = defaultShouldReconnect,
  createSocket
} = {}) {
  const allListeners = new Set();
  const typedListeners = {
    open: new Set(),
    message: new Set(),
    close: new Set(),
    error: new Set(),
    reconnect_scheduled: new Set()
  };

  const socketFactory = typeof createSocket === "function"
    ? createSocket
    : createDefaultSocketFactory();

  let socket = null;
  let reconnectTimer = null;
  let reconnectAttempt = 0;
  let manualClose = false;
  let destroyed = false;

  function emit(type, payload, event = null) {
    const snapshot = {
      type,
      payload,
      event,
      readyState: socket ? socket.readyState : READY_STATE_CLOSED
    };

    allListeners.forEach(listener => listener(snapshot));
    if (typedListeners[type]) {
      typedListeners[type].forEach(listener => listener(payload, event, snapshot));
    }
  }

  function clearReconnectTimer() {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function scheduleReconnect(closeEvent) {
    if (!autoReconnect || destroyed || manualClose || reconnectTimer !== null) {
      return;
    }

    if (!shouldReconnect(closeEvent)) {
      return;
    }

    // Exponential backoff bounded by a configured maximum delay.
    const delay = Math.min(
      reconnectDelay * Math.pow(backoffFactor, reconnectAttempt),
      maxReconnectDelay
    );
    reconnectAttempt += 1;

    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);

    emit("reconnect_scheduled", { delay, attempt: reconnectAttempt }, closeEvent);
  }

  function detachSocketListeners(targetSocket) {
    if (!targetSocket || !targetSocket.__channelHandlers) {
      return;
    }

    const handlers = targetSocket.__channelHandlers;
    targetSocket.removeEventListener("open", handlers.open);
    targetSocket.removeEventListener("message", handlers.message);
    targetSocket.removeEventListener("close", handlers.close);
    targetSocket.removeEventListener("error", handlers.error);
    delete targetSocket.__channelHandlers;
  }

  function attachSocketListeners(targetSocket) {
    const handlers = {
      open: event => {
        reconnectAttempt = 0;
        emit("open", null, event);
      },
      message: event => {
        let payload;
        try {
          payload = parseMessage(event.data);
        } catch (error) {
          // Surface parse failures as channel errors without crashing listeners.
          emit("error", { error, source: "parse", data: event.data }, event);
          return;
        }

        emit("message", payload, event);
      },
      close: event => {
        emit("close", event, event);
        if (socket === targetSocket) {
          socket = null;
        }
        scheduleReconnect(event);
      },
      error: event => {
        emit("error", event, event);
      }
    };

    targetSocket.__channelHandlers = handlers;
    targetSocket.addEventListener("open", handlers.open);
    targetSocket.addEventListener("message", handlers.message);
    targetSocket.addEventListener("close", handlers.close);
    targetSocket.addEventListener("error", handlers.error);
  }

  function connect() {
    if (destroyed) {
      return null;
    }

    if (!url && typeof createSocket !== "function") {
      throw new Error("createSocketChannel requires `url` or `createSocket`");
    }

    if (socket && (socket.readyState === READY_STATE_OPEN || socket.readyState === READY_STATE_CONNECTING)) {
      return socket;
    }

    manualClose = false;
    clearReconnectTimer();

    const nextSocket = socketFactory(url, protocols);
    socket = nextSocket;
    attachSocketListeners(nextSocket);
    return nextSocket;
  }

  function disconnect(code = 1000, reason = "manual disconnect") {
    manualClose = true;
    clearReconnectTimer();

    if (!socket) {
      return;
    }

    const currentSocket = socket;
    socket = null;
    detachSocketListeners(currentSocket);

    if (
      currentSocket.readyState === READY_STATE_OPEN ||
      currentSocket.readyState === READY_STATE_CONNECTING
    ) {
      currentSocket.close(code, reason);
    }
  }

  function send(message) {
    if (!socket || socket.readyState !== READY_STATE_OPEN) {
      return false;
    }

    socket.send(serializeMessage(message));
    return true;
  }

  function subscribe(listener) {
    allListeners.add(listener);
    return function unsubscribe() {
      allListeners.delete(listener);
    };
  }

  function on(type, listener) {
    if (!typedListeners[type]) {
      throw new Error(`Unsupported socket event type: ${type}`);
    }

    typedListeners[type].add(listener);
    return function unsubscribe() {
      typedListeners[type].delete(listener);
    };
  }

  function getReadyState() {
    return socket ? socket.readyState : READY_STATE_CLOSED;
  }

  function isConnected() {
    return getReadyState() === READY_STATE_OPEN;
  }

  function destroy() {
    if (destroyed) {
      return;
    }

    destroyed = true;
    clearReconnectTimer();
    disconnect(1000, "channel destroyed");
    allListeners.clear();
    Object.values(typedListeners).forEach(listenerSet => listenerSet.clear());
  }

  if (autoConnect) {
    connect();
  }

  return {
    connect,
    disconnect,
    send,
    subscribe,
    on,
    getReadyState,
    isConnected,
    destroy
  };
}

import { createSocketChannel } from "../../framework/framework.js";
import { MESSAGE_TYPES } from "./messageTypes.js";

function resolveSocketUrl() {
  const configuredUrl = typeof window.__BOMBERMAN_WS_URL__ === "string"
    ? window.__BOMBERMAN_WS_URL__.trim()
    : "";
  if (configuredUrl) {
    return configuredUrl;
  }

  const { protocol, host } = window.location;
  const socketProtocol = protocol === "https:" ? "wss:" : "ws:";
  return `${socketProtocol}//${host || "localhost"}/ws`;
}

export function createBombermanSocketClient({ url = resolveSocketUrl() } = {}) {
  const channel = createSocketChannel({
    url,
    autoConnect: false,
    autoReconnect: true
  });

  let desiredNickname = null;
  let lastDirection = null;

  function sendJoin(nickname) {
    const trimmedNickname = String(nickname || "").trim();
    if (!trimmedNickname) {
      return false;
    }

    desiredNickname = trimmedNickname;
    return channel.send({
      type: MESSAGE_TYPES.JOIN_ROOM,
      payload: {
        nickname: trimmedNickname
      }
    });
  }

  channel.on("open", () => {
    lastDirection = null;
    if (desiredNickname) {
      sendJoin(desiredNickname);
    }
  });

  return {
    url,
    connectLobby(nickname) {
      desiredNickname = String(nickname || "").trim() || desiredNickname;
      channel.connect();

      if (channel.isConnected() && desiredNickname) {
        sendJoin(desiredNickname);
      }
    },
    sendChatMessage(text) {
      const trimmedText = String(text || "").trim();
      if (!trimmedText) {
        return false;
      }

      return channel.send({
        type: MESSAGE_TYPES.CHAT_MESSAGE,
        payload: {
          text: trimmedText
        }
      });
    },
    sendReady(ready) {
      if (!channel.isConnected() || typeof ready !== "boolean") {
        return false;
      }

      return channel.send({
        type: MESSAGE_TYPES.SET_READY,
        payload: {
          ready
        }
      });
    },
    sendInput(direction) {
      const nextDirection = direction === "up"
        || direction === "right"
        || direction === "down"
        || direction === "left"
        ? direction
        : null;

      if (!channel.isConnected()) {
        return false;
      }

      if (lastDirection === nextDirection) {
        return true;
      }

      const sent = channel.send({
        type: MESSAGE_TYPES.INPUT,
        payload: {
          direction: nextDirection
        }
      });

      if (sent) {
        lastDirection = nextDirection;
      }

      return sent;
    },
    placeBomb() {
      if (!channel.isConnected()) {
        return false;
      }

      return channel.send({
        type: MESSAGE_TYPES.PLACE_BOMB,
        payload: {}
      });
    },
    disconnect() {
      desiredNickname = null;
      lastDirection = null;
      channel.disconnect(1000, "manual disconnect");
    },
    on(type, listener) {
      return channel.on(type, listener);
    },
    subscribe(listener) {
      return channel.subscribe(listener);
    },
    isConnected() {
      return channel.isConnected();
    },
    destroy() {
      desiredNickname = null;
      lastDirection = null;
      channel.destroy();
    }
  };
}

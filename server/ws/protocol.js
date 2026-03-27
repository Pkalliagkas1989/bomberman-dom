import { MESSAGE_TYPES } from "../../bomberman/network/messageTypes.js";

export function parseIncomingMessage(rawMessage) {
  if (typeof rawMessage !== "object" || rawMessage === null) {
    return {
      ok: false,
      error: "Message must be an object."
    };
  }

  if (typeof rawMessage.type !== "string") {
    return {
      ok: false,
      error: "Message type is required."
    };
  }

  return {
    ok: true,
    message: rawMessage
  };
}

export function createLobbyStateMessage(snapshot) {
  return {
    type: MESSAGE_TYPES.LOBBY_STATE,
    payload: snapshot
  };
}

export function createMatchStartedMessage(snapshot) {
  return {
    type: MESSAGE_TYPES.MATCH_STARTED,
    payload: {
      roomId: snapshot.roomId,
      players: snapshot.players
    }
  };
}

export function createGameStateMessage(snapshot) {
  return {
    type: MESSAGE_TYPES.GAME_STATE,
    payload: snapshot
  };
}

export function createMatchEndedMessage(snapshot) {
  return {
    type: MESSAGE_TYPES.MATCH_ENDED,
    payload: snapshot
  };
}

export function createDebugStatsMessage(snapshot) {
  return {
    type: MESSAGE_TYPES.DEBUG_STATS,
    payload: snapshot
  };
}

export function createChatMessage(message) {
  return {
    type: MESSAGE_TYPES.CHAT_MESSAGE,
    payload: message
  };
}

export function createErrorMessage(message) {
  return {
    type: MESSAGE_TYPES.ERROR,
    payload: {
      message
    }
  };
}

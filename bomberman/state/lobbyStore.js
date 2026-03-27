import { createStore } from "../../framework/framework.js";

function createInitialLobbyState() {
  return {
    roomLabel: "Main Room",
    status: "idle",
    roomStatusText: "Enter a nickname to join the room.",
    playerCount: 0,
    minimumPlayers: 2,
    roomCapacity: 4,
    readyCount: 0,
    countdownSeconds: null,
    players: []
  };
}

export const lobbyStore = createStore(createInitialLobbyState());

export function resetLobbyState() {
  lobbyStore.setState(createInitialLobbyState());
}

export function setLobbyConnecting(nickname) {
  lobbyStore.setState({
    roomLabel: "Main Room",
    status: "waiting_for_players",
    roomStatusText: `Connecting ${nickname} to the room server...`,
    playerCount: 0,
    minimumPlayers: 2,
    roomCapacity: 4,
    readyCount: 0,
    countdownSeconds: null,
    players: []
  });
}

export function applyLobbySnapshot(snapshot, localNickname = "") {
  const nextPlayers = Array.isArray(snapshot.players)
    ? snapshot.players.map(player => ({
        ...player,
        ready: player.ready === true,
        isLocal: player.nickname === localNickname
      }))
    : [];

  lobbyStore.setState({
    roomLabel: snapshot.roomId ? `Room ${snapshot.roomId}` : "Main Room",
    status: snapshot.status || "waiting_for_players",
    roomStatusText: snapshot.roomStatusText || "Waiting for players.",
    playerCount: typeof snapshot.playerCount === "number" ? snapshot.playerCount : nextPlayers.length,
    minimumPlayers: typeof snapshot.minimumPlayers === "number" ? snapshot.minimumPlayers : 2,
    roomCapacity: typeof snapshot.roomCapacity === "number" ? snapshot.roomCapacity : 4,
    readyCount: typeof snapshot.readyCount === "number"
      ? snapshot.readyCount
      : nextPlayers.filter(player => player.ready).length,
    countdownSeconds: snapshot.countdownSeconds ?? null,
    players: nextPlayers
  });
}

export function setLobbyDisconnected(reason = "Disconnected from the room server.") {
  lobbyStore.setState({
    status: "waiting_for_players",
    roomStatusText: reason,
    countdownSeconds: null
  });
}

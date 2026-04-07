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

function sameLobbyPlayer(previousPlayer, nextPlayer) {
  return previousPlayer.id === nextPlayer.id
    && previousPlayer.nickname === nextPlayer.nickname
    && previousPlayer.ready === nextPlayer.ready
    && previousPlayer.isLocal === nextPlayer.isLocal;
}

function reconcileLobbyPlayers(previousPlayers, snapshotPlayers, localNickname) {
  if (!Array.isArray(snapshotPlayers)) {
    return previousPlayers;
  }

  const previousById = new Map(previousPlayers.map(player => [player.id, player]));
  let changed = previousPlayers.length !== snapshotPlayers.length;

  const nextPlayers = snapshotPlayers.map(snapshotPlayer => {
    const nextPlayer = {
      ...snapshotPlayer,
      ready: snapshotPlayer.ready === true,
      isLocal: snapshotPlayer.nickname === localNickname
    };
    const previousPlayer = previousById.get(nextPlayer.id);

    if (previousPlayer && sameLobbyPlayer(previousPlayer, nextPlayer)) {
      return previousPlayer;
    }

    changed = true;
    return nextPlayer;
  });

  if (!changed && previousPlayers.every((player, index) => player === nextPlayers[index])) {
    return previousPlayers;
  }

  return nextPlayers;
}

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
  const currentState = lobbyStore.getState();
  const nextPlayers = reconcileLobbyPlayers(currentState.players, snapshot.players, localNickname);
  const nextRoomLabel = snapshot.roomId ? `Room ${snapshot.roomId}` : "Main Room";
  const nextStatus = snapshot.status || "waiting_for_players";
  const nextRoomStatusText = snapshot.roomStatusText || "Waiting for players.";
  const nextPlayerCount = typeof snapshot.playerCount === "number" ? snapshot.playerCount : nextPlayers.length;
  const nextMinimumPlayers = typeof snapshot.minimumPlayers === "number" ? snapshot.minimumPlayers : 2;
  const nextRoomCapacity = typeof snapshot.roomCapacity === "number" ? snapshot.roomCapacity : 4;
  const nextReadyCount = typeof snapshot.readyCount === "number"
    ? snapshot.readyCount
    : nextPlayers.filter(player => player.ready).length;
  const nextCountdownSeconds = snapshot.countdownSeconds ?? null;

  if (
    currentState.roomLabel === nextRoomLabel
    && currentState.status === nextStatus
    && currentState.roomStatusText === nextRoomStatusText
    && currentState.playerCount === nextPlayerCount
    && currentState.minimumPlayers === nextMinimumPlayers
    && currentState.roomCapacity === nextRoomCapacity
    && currentState.readyCount === nextReadyCount
    && currentState.countdownSeconds === nextCountdownSeconds
    && currentState.players === nextPlayers
  ) {
    return;
  }

  lobbyStore.setState({
    roomLabel: nextRoomLabel,
    status: nextStatus,
    roomStatusText: nextRoomStatusText,
    playerCount: nextPlayerCount,
    minimumPlayers: nextMinimumPlayers,
    roomCapacity: nextRoomCapacity,
    readyCount: nextReadyCount,
    countdownSeconds: nextCountdownSeconds,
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

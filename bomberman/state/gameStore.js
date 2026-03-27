import { createStore } from "../../framework/framework.js";
import { BOARD_HEIGHT, BOARD_WIDTH, createBoard } from "../game.js";

function createInitialNetworkGameState() {
  return {
    width: BOARD_WIDTH,
    height: BOARD_HEIGHT,
    phase: "idle",
    elapsedMs: 0,
    board: createBoard(),
    players: [],
    bombs: [],
    explosions: [],
    powerUps: [],
    winnerId: null,
    winnerNickname: null
  };
}

export const gameStore = createStore(createInitialNetworkGameState());

export function resetGameState() {
  gameStore.setState(createInitialNetworkGameState());
}

export function applyGameSnapshot(snapshot, localNickname = "") {
  const currentState = gameStore.getState();
  const nextPlayers = Array.isArray(snapshot.players)
    ? snapshot.players.map(player => ({
        ...player,
        isLocal: player.nickname === localNickname
      }))
    : currentState.players;

  gameStore.setState({
    width: typeof snapshot.width === "number" ? snapshot.width : currentState.width,
    height: typeof snapshot.height === "number" ? snapshot.height : currentState.height,
    phase: snapshot.phase || currentState.phase,
    elapsedMs: typeof snapshot.elapsedMs === "number" ? snapshot.elapsedMs : currentState.elapsedMs,
    board: Array.isArray(snapshot.board) ? snapshot.board : currentState.board,
    players: nextPlayers,
    bombs: Array.isArray(snapshot.bombs) ? snapshot.bombs : currentState.bombs,
    explosions: Array.isArray(snapshot.explosions) ? snapshot.explosions : currentState.explosions,
    powerUps: Array.isArray(snapshot.powerUps) ? snapshot.powerUps : currentState.powerUps,
    winnerId: Object.prototype.hasOwnProperty.call(snapshot, "winnerId")
      ? snapshot.winnerId
      : currentState.winnerId,
    winnerNickname: Object.prototype.hasOwnProperty.call(snapshot, "winnerNickname")
      ? snapshot.winnerNickname
      : currentState.winnerNickname
  });
}

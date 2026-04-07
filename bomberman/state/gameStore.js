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

function sameBoard(previousBoard, nextBoard) {
  if (previousBoard === nextBoard) {
    return true;
  }

  if (!Array.isArray(previousBoard) || !Array.isArray(nextBoard) || previousBoard.length !== nextBoard.length) {
    return false;
  }

  for (let rowIndex = 0; rowIndex < nextBoard.length; rowIndex += 1) {
    const previousRow = previousBoard[rowIndex];
    const nextRow = nextBoard[rowIndex];

    if (!Array.isArray(previousRow) || !Array.isArray(nextRow) || previousRow.length !== nextRow.length) {
      return false;
    }

    for (let cellIndex = 0; cellIndex < nextRow.length; cellIndex += 1) {
      if (previousRow[cellIndex] !== nextRow[cellIndex]) {
        return false;
      }
    }
  }

  return true;
}

function samePlayer(previousPlayer, nextPlayer) {
  return previousPlayer.id === nextPlayer.id
    && previousPlayer.nickname === nextPlayer.nickname
    && previousPlayer.slot === nextPlayer.slot
    && previousPlayer.x === nextPlayer.x
    && previousPlayer.y === nextPlayer.y
    && previousPlayer.lives === nextPlayer.lives
    && previousPlayer.alive === nextPlayer.alive
    && previousPlayer.eliminated === nextPlayer.eliminated
    && previousPlayer.bombLimit === nextPlayer.bombLimit
    && previousPlayer.blastRadius === nextPlayer.blastRadius
    && previousPlayer.moveIntervalMs === nextPlayer.moveIntervalMs
    && previousPlayer.speedLevel === nextPlayer.speedLevel
    && previousPlayer.shielded === nextPlayer.shielded
    && previousPlayer.isLocal === nextPlayer.isLocal;
}

function sameBomb(previousBomb, nextBomb) {
  return previousBomb.id === nextBomb.id
    && previousBomb.x === nextBomb.x
    && previousBomb.y === nextBomb.y
    && previousBomb.ownerId === nextBomb.ownerId;
}

function sameExplosion(previousExplosion, nextExplosion) {
  return previousExplosion.x === nextExplosion.x
    && previousExplosion.y === nextExplosion.y;
}

function samePowerUp(previousPowerUp, nextPowerUp) {
  return previousPowerUp.id === nextPowerUp.id
    && previousPowerUp.type === nextPowerUp.type
    && previousPowerUp.x === nextPowerUp.x
    && previousPowerUp.y === nextPowerUp.y;
}

function reconcileEntries(previousEntries, incomingEntries, { getKey, mapIncoming, areEqual }) {
  if (!Array.isArray(incomingEntries)) {
    return previousEntries;
  }

  const previousByKey = new Map(previousEntries.map(entry => [getKey(entry), entry]));
  let changed = previousEntries.length !== incomingEntries.length;

  const nextEntries = incomingEntries.map(incomingEntry => {
    const mappedEntry = mapIncoming(incomingEntry);
    const previousEntry = previousByKey.get(getKey(mappedEntry));

    if (previousEntry && areEqual(previousEntry, mappedEntry)) {
      return previousEntry;
    }

    changed = true;
    return mappedEntry;
  });

  if (!changed && previousEntries.every((entry, index) => entry === nextEntries[index])) {
    return previousEntries;
  }

  return nextEntries;
}

export function applyGameSnapshot(snapshot, localNickname = "") {
  const currentState = gameStore.getState();
  const nextWidth = typeof snapshot.width === "number" ? snapshot.width : currentState.width;
  const nextHeight = typeof snapshot.height === "number" ? snapshot.height : currentState.height;
  const nextPhase = snapshot.phase || currentState.phase;
  const nextElapsedMs = typeof snapshot.elapsedMs === "number" ? snapshot.elapsedMs : currentState.elapsedMs;
  const nextBoard = Array.isArray(snapshot.board) && sameBoard(currentState.board, snapshot.board)
    ? currentState.board
    : (Array.isArray(snapshot.board) ? snapshot.board : currentState.board);
  const nextPlayers = reconcileEntries(currentState.players, snapshot.players, {
    getKey: player => player.id,
    mapIncoming: player => ({
      ...player,
      isLocal: player.nickname === localNickname
    }),
    areEqual: samePlayer
  });
  const nextBombs = reconcileEntries(currentState.bombs, snapshot.bombs, {
    getKey: bomb => bomb.id,
    mapIncoming: bomb => bomb,
    areEqual: sameBomb
  });
  const nextExplosions = reconcileEntries(currentState.explosions, snapshot.explosions, {
    getKey: explosion => `${explosion.x}:${explosion.y}`,
    mapIncoming: explosion => explosion,
    areEqual: sameExplosion
  });
  const nextPowerUps = reconcileEntries(currentState.powerUps, snapshot.powerUps, {
    getKey: powerUp => powerUp.id,
    mapIncoming: powerUp => powerUp,
    areEqual: samePowerUp
  });
  const nextWinnerId = Object.prototype.hasOwnProperty.call(snapshot, "winnerId")
    ? snapshot.winnerId
    : currentState.winnerId;
  const nextWinnerNickname = Object.prototype.hasOwnProperty.call(snapshot, "winnerNickname")
    ? snapshot.winnerNickname
    : currentState.winnerNickname;

  if (
    currentState.width === nextWidth
    && currentState.height === nextHeight
    && currentState.phase === nextPhase
    && currentState.elapsedMs === nextElapsedMs
    && currentState.board === nextBoard
    && currentState.players === nextPlayers
    && currentState.bombs === nextBombs
    && currentState.explosions === nextExplosions
    && currentState.powerUps === nextPowerUps
    && currentState.winnerId === nextWinnerId
    && currentState.winnerNickname === nextWinnerNickname
  ) {
    return;
  }

  gameStore.setState({
    width: nextWidth,
    height: nextHeight,
    phase: nextPhase,
    elapsedMs: nextElapsedMs,
    board: nextBoard,
    players: nextPlayers,
    bombs: nextBombs,
    explosions: nextExplosions,
    powerUps: nextPowerUps,
    winnerId: nextWinnerId,
    winnerNickname: nextWinnerNickname
  });
}

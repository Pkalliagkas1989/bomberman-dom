import { ServerMatch } from "../game/serverMatch.js";

const MAX_PLAYERS = 4;
const MIN_PLAYERS = 2;
const WAIT_FOR_READY_CHECK_MS = 20_000;
const READY_COUNTDOWN_MS = 10_000;
const MATCH_OVER_HOLD_MS = 6_000;

function clampNickname(input) {
  return String(input || "").trim().slice(0, 18);
}

function defaultClock() {
  return Date.now();
}

function createSnapshotPlayers(players) {
  return players.map(player => ({
    id: player.id,
    nickname: player.nickname,
    slot: player.slot,
    ready: player.ready === true
  }));
}

export class GameRoom {
  constructor({
    roomId = "main",
    now = defaultClock,
    waitForReadyCheckMs = WAIT_FOR_READY_CHECK_MS,
    readyCountdownMs = READY_COUNTDOWN_MS
  } = {}) {
    this.roomId = roomId;
    this.now = now;
    this.waitForReadyCheckMs = Number.isFinite(waitForReadyCheckMs)
      ? Math.max(0, waitForReadyCheckMs)
      : WAIT_FOR_READY_CHECK_MS;
    this.readyCountdownMs = Number.isFinite(readyCountdownMs)
      ? Math.max(0, readyCountdownMs)
      : READY_COUNTDOWN_MS;
    this.players = new Map();
    this.minimumPlayersReachedAtMs = null;
    this.readyDeadlineAtMs = null;
    this.matchStartedAtMs = null;
    this.matchEndedAtMs = null;
    this.match = null;
    this.pendingMatchEnded = false;
    this.chatSequence = 0;
  }

  clearReadyStates() {
    this.players.forEach(player => {
      player.ready = false;
    });
  }

  addPlayer({ id, nickname }) {
    const trimmedNickname = clampNickname(nickname);

    if (!trimmedNickname) {
      return {
        ok: false,
        error: "Nickname is required."
      };
    }

    if (this.match !== null) {
      return {
        ok: false,
        error: "Match already started."
      };
    }

    if (!this.players.has(id) && this.players.size >= MAX_PLAYERS) {
      return {
        ok: false,
        error: "Room is full."
      };
    }

    const duplicatePlayer = [...this.players.values()].find(
      player => player.nickname.toLowerCase() === trimmedNickname.toLowerCase() && player.id !== id
    );
    if (duplicatePlayer) {
      return {
        ok: false,
        error: "Nickname already in use."
      };
    }

    const now = this.now();
    this.players.set(id, {
      id,
      nickname: trimmedNickname,
      joinedAtMs: now,
      ready: false
    });
    this.reassignSlots();
    this.updateState(now);

    return {
      ok: true,
      player: this.players.get(id)
    };
  }

  removePlayer(playerId) {
    const removed = this.players.delete(playerId);
    if (!removed) {
      return false;
    }

    if (this.match) {
      this.match.removePlayer(playerId);
      if (this.match.hasEnded() && this.matchEndedAtMs === null) {
        this.matchEndedAtMs = this.now();
        this.pendingMatchEnded = true;
      }
    }

    this.reassignSlots();

    if (this.players.size === 0) {
      this.minimumPlayersReachedAtMs = null;
      this.readyDeadlineAtMs = null;
      this.matchStartedAtMs = null;
      this.matchEndedAtMs = null;
      this.match = null;
      this.pendingMatchEnded = false;
      return true;
    }

    this.updateState(this.now());
    return true;
  }

  reassignSlots() {
    const players = [...this.players.values()].sort((left, right) => left.joinedAtMs - right.joinedAtMs);
    players.forEach((player, index) => {
      player.slot = index + 1;
    });
  }

  getPlayerCount() {
    return this.players.size;
  }

  isInMatch() {
    return this.match !== null && !this.match.hasEnded();
  }

  hasMatch() {
    return this.match !== null;
  }

  getReadyCount() {
    return [...this.players.values()].reduce((count, player) => count + (player.ready === true ? 1 : 0), 0);
  }

  getStatus(now = this.now()) {
    return this.computeDerivedState(now).status;
  }

  getLobbySnapshot(now = this.now()) {
    const derived = this.computeDerivedState(now);

    return {
      roomId: this.roomId,
      playerCount: this.players.size,
      minimumPlayers: MIN_PLAYERS,
      roomCapacity: MAX_PLAYERS,
      readyCount: this.getReadyCount(),
      status: derived.status,
      roomStatusText: derived.roomStatusText,
      countdownSeconds: derived.countdownSeconds,
      players: createSnapshotPlayers(
        [...this.players.values()].sort((left, right) => left.slot - right.slot)
      )
    };
  }

  startMatch(now = this.now()) {
    if (this.match !== null || this.players.size < MIN_PLAYERS) {
      return null;
    }

    const orderedPlayers = [...this.players.values()]
      .sort((left, right) => left.slot - right.slot)
      .map(player => ({
        id: player.id,
        nickname: player.nickname,
        slot: player.slot
      }));

    this.match = new ServerMatch({ players: orderedPlayers });
    this.matchStartedAtMs = now;
    this.matchEndedAtMs = null;
    this.pendingMatchEnded = false;
    this.minimumPlayersReachedAtMs = null;
    this.readyDeadlineAtMs = null;
    return this.match;
  }

  resetMatch(now = this.now()) {
    this.match = null;
    this.matchStartedAtMs = null;
    this.matchEndedAtMs = null;
    this.pendingMatchEnded = false;
    this.clearReadyStates();
    this.minimumPlayersReachedAtMs = this.players.size >= MIN_PLAYERS
      ? now
      : null;
    this.readyDeadlineAtMs = null;
  }

  consumeMatchEnded() {
    const pending = this.pendingMatchEnded;
    this.pendingMatchEnded = false;
    return pending;
  }

  setPlayerDirection(playerId, direction) {
    if (!this.match || this.match.hasEnded()) {
      return false;
    }

    return this.match.setInputDirection(playerId, direction);
  }

  queueBombPlacement(playerId) {
    if (!this.match || this.match.hasEnded()) {
      return false;
    }

    return this.match.queueBombPlacement(playerId);
  }

  areAllPlayersReady() {
    return this.players.size >= MIN_PLAYERS
      && [...this.players.values()].every(player => player.ready === true);
  }

  setPlayerReady(playerId, ready, now = this.now()) {
    const player = this.players.get(playerId);
    if (!player) {
      return {
        ok: false,
        error: "Player is not in the room."
      };
    }

    if (this.match !== null) {
      return {
        ok: false,
        error: "Match already started."
      };
    }

    if (this.readyDeadlineAtMs === null) {
      return {
        ok: false,
        error: "Ready check is not active yet."
      };
    }

    const nextReady = ready === true;
    if (player.ready === nextReady) {
      return {
        ok: true,
        changed: false,
        matchStarted: false
      };
    }

    player.ready = nextReady;
    const update = this.updateState(now);

    return {
      ok: true,
      changed: true,
      matchStarted: update.matchStarted
    };
  }

  tickMatch(deltaMs) {
    if (!this.match || this.match.hasEnded()) {
      return {
        changed: false,
        boardChanged: false,
        ended: false
      };
    }

    const result = this.match.tick(deltaMs);
    if (result.ended) {
      this.matchEndedAtMs = this.now();
      this.pendingMatchEnded = true;
    }

    return result;
  }

  getGameSnapshot({ includeBoard = false } = {}) {
    if (!this.match) {
      return null;
    }

    return this.match.getSnapshot({ includeBoard });
  }

  addChatMessage(senderId, text) {
    const player = this.players.get(senderId);
    if (!player) {
      return {
        ok: false,
        error: "Player is not in the room."
      };
    }

    const trimmedText = String(text || "").trim().slice(0, 240);
    if (!trimmedText) {
      return {
        ok: false,
        error: "Message is empty."
      };
    }

    this.chatSequence += 1;
    return {
      ok: true,
      message: {
        id: `room-chat-${this.chatSequence}`,
        sender: player.nickname,
        text: trimmedText,
        order: this.chatSequence
      }
    };
  }

  updateState(now = this.now()) {
    if (this.players.size === 0) {
      this.minimumPlayersReachedAtMs = null;
      this.readyDeadlineAtMs = null;
      this.matchStartedAtMs = null;
      this.matchEndedAtMs = null;
      this.match = null;
      this.pendingMatchEnded = false;
      return {
        changed: true,
        matchStarted: false
      };
    }

    const playerCount = this.players.size;
    const previousMinimumPlayersReachedAtMs = this.minimumPlayersReachedAtMs;
    const previousReadyDeadline = this.readyDeadlineAtMs;

    if (this.match !== null) {
      if (this.match.hasEnded()) {
        if (this.matchEndedAtMs === null) {
          this.matchEndedAtMs = now;
        }

        if (now - this.matchEndedAtMs >= MATCH_OVER_HOLD_MS) {
          this.resetMatch(now);
          return {
            changed: true,
            matchStarted: false
          };
        }
      }

      return {
        changed: false,
        matchStarted: false
      };
    }

    if (playerCount < MIN_PLAYERS) {
      const hadReadyPlayers = [...this.players.values()].some(player => player.ready === true);
      if (hadReadyPlayers) {
        this.clearReadyStates();
      }
      this.minimumPlayersReachedAtMs = null;
      this.readyDeadlineAtMs = null;
      return {
        changed: previousMinimumPlayersReachedAtMs !== this.minimumPlayersReachedAtMs
          || previousReadyDeadline !== this.readyDeadlineAtMs
          || hadReadyPlayers,
        matchStarted: false
      };
    }

    if (this.minimumPlayersReachedAtMs === null) {
      this.minimumPlayersReachedAtMs = now;
    }

    if (this.readyDeadlineAtMs === null) {
      const roomFilled = playerCount === MAX_PLAYERS;
      const waitedLongEnough = now - this.minimumPlayersReachedAtMs >= this.waitForReadyCheckMs;

      if (roomFilled || waitedLongEnough) {
        this.readyDeadlineAtMs = now + this.readyCountdownMs;
      }
    }

    if (this.readyDeadlineAtMs !== null && (this.areAllPlayersReady() || now >= this.readyDeadlineAtMs)) {
      this.startMatch(now);
      return {
        changed: true,
        matchStarted: true
      };
    }

    return {
      changed: previousMinimumPlayersReachedAtMs !== this.minimumPlayersReachedAtMs
        || previousReadyDeadline !== this.readyDeadlineAtMs,
      matchStarted: false
    };
  }

  computeDerivedState(now = this.now()) {
    if (this.players.size === 0) {
      return {
        status: "idle",
        countdownSeconds: null,
        roomStatusText: "Waiting for the first player."
      };
    }

    if (this.match !== null) {
      const matchSnapshot = this.match.getSnapshot();
      if (this.match.hasEnded()) {
        const remainingSeconds = this.matchEndedAtMs === null
          ? 0
          : Math.max(0, Math.ceil((MATCH_OVER_HOLD_MS - (now - this.matchEndedAtMs)) / 1000));
        return {
          status: "match_over",
          countdownSeconds: remainingSeconds,
          roomStatusText: matchSnapshot.winnerNickname
            ? `${matchSnapshot.winnerNickname} won the match. Returning to lobby in ${remainingSeconds}s.`
            : `Match ended in a draw. Returning to lobby in ${remainingSeconds}s.`
        };
      }

      return {
        status: "in_game",
        countdownSeconds: 0,
        roomStatusText: "Match in progress."
      };
    }

    if (this.players.size < MIN_PLAYERS) {
      const missingPlayers = MIN_PLAYERS - this.players.size;
      return {
        status: "waiting_for_players",
        countdownSeconds: null,
        roomStatusText: `Need ${missingPlayers} more player${missingPlayers === 1 ? "" : "s"} to unlock ready check.`
      };
    }

    if (this.readyDeadlineAtMs === null) {
      const readyWindowOpensAtMs = (this.minimumPlayersReachedAtMs ?? now) + this.waitForReadyCheckMs;
      const remainingSeconds = Math.max(0, Math.ceil((readyWindowOpensAtMs - now) / 1000));
      const openSlots = MAX_PLAYERS - this.players.size;

      return {
        status: "waiting_for_countdown",
        countdownSeconds: remainingSeconds,
        roomStatusText: openSlots > 0
          ? `${this.players.size}/${MAX_PLAYERS} players in room. Ready check opens in ${remainingSeconds}s unless the room fills sooner.`
          : "Room is full. Ready check opens shortly."
      };
    }

    const readyCount = this.getReadyCount();
    const remainingSeconds = Math.max(0, Math.ceil((this.readyDeadlineAtMs - now) / 1000));

    return {
      status: "ready_check",
      countdownSeconds: remainingSeconds,
      roomStatusText: `${readyCount}/${this.players.size} players ready. Match launches in ${remainingSeconds}s, or immediately if everyone is ready.`
    };
  }
}

export const ROOM_CONSTANTS = {
  MAX_PLAYERS,
  MIN_PLAYERS,
  WAIT_FOR_READY_CHECK_MS,
  READY_COUNTDOWN_MS,
  MATCH_OVER_HOLD_MS
};

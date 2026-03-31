import { createElement } from "../framework/framework.js";
import {
  GAME_BLOCK_ROOT_ID,
  GAME_DEBUG_ROOT_ID,
  GAME_BOMB_ROOT_ID,
  GAME_EFFECT_ROOT_ID,
  GAME_HUD_ROOT_ID,
  GAME_ITEM_ROOT_ID,
  GAME_PLAYER_ROOT_ID,
  GAME_TERRAIN_ROOT_ID,
  SHARED_CHAT_ROOT_ID
} from "./layers.js";

function screenShell(className, ...children) {
  return createElement("main", { class: `screen-shell ${className}` }, ...children);
}

function infoPill(label, value) {
  return createElement(
    "div",
    { class: "info-pill" },
    createElement("span", { class: "info-pill-label" }, label),
    createElement("strong", { class: "info-pill-value" }, value)
  );
}

function formatDuration(seconds) {
  if (typeof seconds !== "number" || Number.isNaN(seconds)) {
    return "Waiting";
  }

  const clampedSeconds = Math.max(0, seconds);
  const minutes = Math.floor(clampedSeconds / 60);
  const remainder = String(clampedSeconds % 60).padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function slotCard(player, slotNumber) {
  if (!player) {
    return createElement(
      "div",
      {
        key: `empty-slot-${slotNumber}`,
        class: `slot-card slot-card-${slotNumber} is-empty`
      },
      createElement(
        "div",
        { class: "slot-status-row" },
        createElement("span", { class: "slot-label" }, `Slot ${slotNumber}`),
        createElement("span", { class: "status-badge slot-ready-badge is-empty" }, "Open")
      ),
      createElement("strong", { class: "slot-name" }, "Waiting")
    );
  }

  return createElement(
    "div",
    {
      key: player.id,
      class: [
        "slot-card",
        `slot-card-${slotNumber}`,
        player.isLocal ? "is-local" : "",
        player.ready ? "is-ready" : ""
      ].filter(Boolean).join(" ")
    },
    createElement(
      "div",
      { class: "slot-status-row" },
      createElement("span", { class: "slot-label" }, `Slot ${slotNumber}`),
      createElement(
        "span",
        {
          class: player.ready
            ? "status-badge slot-ready-badge is-ready"
            : "status-badge slot-ready-badge is-waiting"
        },
        player.ready ? "Ready" : "Waiting"
      )
    ),
    createElement("strong", { class: "slot-name" }, player.nickname),
    createElement(
      "span",
      { class: "slot-meta" },
      player.isLocal
        ? (player.ready ? "You · locked in" : "You · needs ready check")
        : (player.ready ? "Connected peer · locked in" : "Connected peer · waiting")
    )
  );
}

export function NicknameScreen({ uiState, onNicknameInput, onSubmit }) {
  const canSubmit = uiState.nicknameDraft.trim().length > 0 && uiState.connectionState !== "connecting";

  return screenShell(
    "screen-center",
    createElement(
      "section",
      { class: "panel-card hero-card hero-card-entry compact-card" },
      createElement("p", { class: "eyebrow" }, "Bomberman Arena"),
      createElement("h1", { class: "hero-title" }, "Minefield Entry"),
      createElement(
        "p",
        { class: "hero-copy" },
        "Enter the room. Lobby state, countdowns, gameplay snapshots, and chat are synchronized by the server."
      ),
      createElement(
        "div",
        { class: "feature-strip" },
        infoPill("Players", "2-4"),
        infoPill("Move", "WASD / Arrows"),
        infoPill("Bomb", "Space")
      ),
      createElement(
        "form",
        {
          class: "stack-form",
          onSubmit: event => {
            event.preventDefault();
            onSubmit();
          }
        },
        createElement("label", { class: "field-label", for: "nickname-input" }, "Nickname"),
        createElement("input", {
          id: "nickname-input",
          type: "text",
          class: "text-input hero-input",
          value: uiState.nicknameDraft,
          maxLength: 18,
          autocomplete: "nickname",
          spellcheck: "false",
          placeholder: "Enter a nickname",
          onInput: event => onNicknameInput(event.target.value)
        }),
        createElement("p", { class: "field-help" }, "Names are capped at 18 characters."),
        createElement(
          "div",
          { class: "inline-meta" },
          createElement("span", { class: "status-chip" }, uiState.connectionState),
          createElement(
            "button",
            {
              type: "submit",
              class: "primary-btn",
              disabled: !canSubmit
            },
            uiState.connectionState === "connecting" ? "Connecting..." : "Enter Lobby"
          )
        )
      )
    )
  );
}

export function LobbyScreen({ uiState, lobbyState, onToggleReady, onReconnect, onBackToEntry }) {
  const slots = Array.from({ length: lobbyState.roomCapacity }, (_, index) => (
    lobbyState.players[index] || null
  ));
  const localPlayer = lobbyState.players.find(player => player.isLocal) || null;
  const readyButtonDisabled = !localPlayer
    || uiState.connectionState !== "connected"
    || lobbyState.status !== "ready_check";
  const countdownText = formatDuration(lobbyState.countdownSeconds);
  const readySummary = lobbyState.playerCount > 0
    ? `${lobbyState.readyCount} / ${lobbyState.playerCount}`
    : "0 / 0";
  const countdownLabel = lobbyState.status === "ready_check" ? "Launch In" : "Ready Check";
  const readyNote = lobbyState.status === "ready_check"
    ? "Ready up during the 10 second countdown. Everyone ready launches immediately."
    : lobbyState.status === "waiting_for_countdown"
      ? "Ready check unlocks when the 20 second lobby window expires or the room fills to four players."
      : `Ready check opens at ${lobbyState.minimumPlayers} players.`;

  return screenShell(
    "screen-grid-layout",
    createElement(
      "section",
      { class: "panel-card hero-card hero-card-lobby compact-card" },
      createElement("p", { class: "eyebrow" }, lobbyState.roomLabel),
      createElement("h1", { class: "hero-title" }, "Staging Room"),
      createElement(
        "p",
        { class: "hero-copy" },
        `${uiState.nickname} is locked into the room. The lobby waits up to 20 seconds for more players, then runs a 10 second ready countdown. Filling the room to four players starts that countdown immediately.`
      ),
      createElement(
        "div",
        { class: "feature-strip feature-strip-compact" },
        infoPill("Lobby Wait", "0:20"),
        infoPill("Ready Check", "0:10"),
        infoPill("Chat", "Live")
      ),
      createElement("div", { class: "inline-meta" }, createElement("span", { class: "status-chip" }, uiState.connectionState)),
      createElement(
        "div",
        { class: "lobby-stats" },
        createElement("div", { class: "lobby-stat" }, createElement("span", { class: "slot-label" }, "Players"), createElement("strong", { class: "slot-name" }, `${lobbyState.playerCount} / ${lobbyState.roomCapacity}`)),
        createElement("div", { class: "lobby-stat" }, createElement("span", { class: "slot-label" }, "Status"), createElement("strong", { class: "slot-name" }, lobbyState.status.replace(/_/g, " "))),
        createElement("div", { class: "lobby-stat" }, createElement("span", { class: "slot-label" }, "Ready"), createElement("strong", { class: "slot-name" }, readySummary)),
        createElement("div", { class: "lobby-stat" }, createElement("span", { class: "slot-label" }, countdownLabel), createElement("strong", { class: "slot-name" }, countdownText))
      ),
      createElement("p", { class: "muted" }, lobbyState.roomStatusText),
      createElement(
        "div",
        { class: "action-row lobby-primary-actions" },
        createElement(
          "button",
          {
            type: "button",
            class: localPlayer && localPlayer.ready ? "secondary-btn" : "primary-btn",
            disabled: readyButtonDisabled,
            onClick: onToggleReady
          },
          localPlayer && localPlayer.ready ? "Cancel Ready" : "I'm Ready"
        ),
        createElement(
          "span",
          { class: "muted ready-note" },
          readyNote
        )
      ),
      createElement(
        "div",
        { class: "slot-grid" },
        ...slots.map((player, index) => slotCard(player, index + 1))
      ),
      createElement(
        "div",
        { class: "action-row" },
        createElement(
          "button",
          {
            type: "button",
            class: "secondary-btn",
            onClick: onBackToEntry
          },
          "Back"
        ),
        createElement(
          "button",
          {
            type: "button",
            class: "primary-btn",
            disabled: uiState.connectionState === "connecting",
            onClick: onReconnect
          },
          uiState.connectionState === "connecting" ? "Connecting" : "Reconnect"
        )
      )
    ),
    createElement(
      "aside",
      { class: "screen-sidebar" },
      createElement("div", { id: SHARED_CHAT_ROOT_ID })
    )
  );
}

export function GameScreen({ uiState, onLeaveRoom }) {
  return screenShell(
    "screen-grid-layout screen-grid-layout-game screen-shell-game",
    createElement(
      "aside",
      { class: "screen-sidebar screen-sidebar-chat" },
      createElement("div", { id: SHARED_CHAT_ROOT_ID })
    ),
    createElement(
      "section",
      { class: "panel-card stage-panel" },
      createElement("p", { class: "eyebrow" }, "Arena"),
      createElement("h1", { class: "section-title" }, "Live Match"),
      createElement(
        "p",
        { class: "muted" },
        `${uiState.nickname} is in a server-authoritative round. Terrain stays static while crates, items, players, bombs, explosions, HUD, and chat update on separate render paths.`
      ),
      createElement("p", { class: "muted" }, "Press F3 or use `?debug=1` to show runtime diagnostics."),
      createElement("div", { class: "inline-meta" }, createElement("span", { class: "status-chip" }, uiState.connectionState)),
      createElement(
        "div",
        { class: "feature-strip feature-strip-compact" },
        infoPill("Move", "WASD"),
        infoPill("Bomb", "Space"),
        infoPill("Chat", "Enter")
      ),
      createElement(
        "div",
        { class: "action-row stage-actions" },
        createElement(
          "button",
          {
            type: "button",
            class: "secondary-btn",
            onClick: onLeaveRoom
          },
          "Leave Room"
        )
      ),
      createElement(
        "div",
        { class: "board-stage-shell" },
        createElement(
          "div",
          { class: "board-stage" },
          createElement("div", { id: GAME_TERRAIN_ROOT_ID, class: "board-root board-root-terrain" }),
          createElement("div", { id: GAME_BLOCK_ROOT_ID, class: "board-root board-root-overlay" }),
          createElement("div", { id: GAME_ITEM_ROOT_ID, class: "board-root board-root-overlay" }),
          createElement("div", { id: GAME_PLAYER_ROOT_ID, class: "board-root board-root-overlay" }),
          createElement("div", { id: GAME_BOMB_ROOT_ID, class: "board-root board-root-overlay" }),
          createElement("div", { id: GAME_EFFECT_ROOT_ID, class: "board-root board-root-overlay" })
        )
      )
    ),
    createElement(
      "aside",
      { class: "screen-sidebar screen-sidebar-hud" },
      createElement("div", { id: GAME_HUD_ROOT_ID }),
      createElement("div", { id: GAME_DEBUG_ROOT_ID })
    )
  );
}

export function ResultScreen({ uiState, gameState, onReturnToEntry }) {
  const winnerText = gameState.winnerNickname
    ? `${gameState.winnerNickname} won the round.`
    : "The round ended in a draw.";
  const localPlayer = gameState.players.find(player => player.isLocal || player.nickname === uiState.nickname) || null;
  const title = localPlayer && !localPlayer.eliminated ? "Round Complete" : "Eliminated";
  const survivors = gameState.players.filter(player => !player.eliminated).length;

  return screenShell(
    "screen-center",
    createElement(
      "section",
      { class: "panel-card hero-card hero-card-result compact-card" },
      createElement("p", { class: "eyebrow" }, "Result"),
      createElement("h1", { class: "hero-title" }, title),
      createElement("p", { class: "hero-copy" }, winnerText),
      createElement(
        "div",
        { class: "feature-strip feature-strip-compact" },
        infoPill("Return", "Lobby"),
        infoPill("Review", "Stats"),
        infoPill("Session", uiState.nickname || "Player")
      ),
      createElement(
        "div",
        { class: "lobby-stats" },
        createElement("div", { class: "lobby-stat" }, createElement("span", { class: "slot-label" }, "Winner"), createElement("strong", { class: "slot-name" }, gameState.winnerNickname || "Draw")),
        createElement("div", { class: "lobby-stat" }, createElement("span", { class: "slot-label" }, "Time"), createElement("strong", { class: "slot-name" }, `${(gameState.elapsedMs / 1000).toFixed(1)}s`)),
        createElement("div", { class: "lobby-stat" }, createElement("span", { class: "slot-label" }, "Survivors"), createElement("strong", { class: "slot-name" }, String(survivors)))
      ),
      createElement(
        "div",
        { class: "action-row" },
        createElement(
          "button",
          {
            type: "button",
            class: "secondary-btn",
            onClick: onReturnToEntry
          },
          "Leave Room"
        )
      )
    )
  );
}

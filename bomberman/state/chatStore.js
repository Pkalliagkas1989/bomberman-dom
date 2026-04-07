import { createStore } from "../../framework/framework.js";

const MAX_MESSAGES = 60;

let messageSequence = 0;

function nextMessageId() {
  messageSequence += 1;
  return `chat-${messageSequence}`;
}

function buildMessage(sender, text, tone = "chat") {
  return {
    id: nextMessageId(),
    sender,
    text,
    tone
  };
}

function createInitialChatState() {
  messageSequence = 0;

  return {
    draft: "",
    messages: [
      buildMessage(
        "System",
        "Room chat is live. Use Enter to send messages while the match stays on its own render path.",
        "system"
      )
    ]
  };
}

function appendMessage(message) {
  const messages = chatStore.getState().messages.concat(message).slice(-MAX_MESSAGES);
  chatStore.setState({ messages });
}

export const chatStore = createStore(createInitialChatState());

export function resetChatState() {
  chatStore.setState(createInitialChatState());
}

export function setChatDraft(draft) {
  const nextDraft = String(draft ?? "");
  if (chatStore.getState().draft === nextDraft) {
    return;
  }

  chatStore.setState({ draft: nextDraft });
}

export function appendServerChatMessage(message) {
  if (!message || !message.text || !message.sender) {
    return false;
  }

  appendMessage({
    id: message.id || nextMessageId(),
    sender: message.sender,
    text: message.text,
    tone: "chat"
  });
  return true;
}

export function postSystemMessage(text) {
  const trimmedText = String(text || "").trim();
  if (!trimmedText) {
    return false;
  }

  appendMessage(buildMessage("System", trimmedText, "system"));
  return true;
}

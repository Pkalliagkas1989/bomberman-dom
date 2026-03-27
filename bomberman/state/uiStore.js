import { createStore } from "../../framework/framework.js";

function createInitialUiState() {
  return {
    nicknameDraft: "",
    nickname: "",
    connectionState: "disconnected"
  };
}

export const uiStore = createStore(createInitialUiState());

export function resetUiState() {
  uiStore.setState(createInitialUiState());
}

export function setNicknameDraft(nicknameDraft) {
  uiStore.setState({ nicknameDraft });
}

export function setConnectionState(connectionState) {
  uiStore.setState({ connectionState });
}

export function submitNickname() {
  const trimmedNickname = uiStore.getState().nicknameDraft.trim().slice(0, 18);
  if (!trimmedNickname) {
    return null;
  }

  uiStore.setState({
    nicknameDraft: trimmedNickname,
    nickname: trimmedNickname
  });

  return trimmedNickname;
}

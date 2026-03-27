/**
 * Creates a keyboard input manager with subscription helpers.
 * @param {{ target?: EventTarget, trackBy?: "code" | "key", preventDefault?: boolean }} [options]
 * @returns {{
 *   onKeyDown: (listener: (payload: unknown) => void) => () => void,
 *   onKeyUp: (listener: (payload: unknown) => void) => () => void,
 *   isPressed: (key: string) => boolean,
 *   getPressedKeys: () => string[],
 *   clear: () => void,
 *   destroy: () => void
 * }}
 */
export function createInputManager({
  target = window,
  trackBy = "code",
  preventDefault = false
} = {}) {
  const pressedKeys = new Set();
  const keyDownListeners = new Set();
  const keyUpListeners = new Set();
  let destroyed = false;

  function getEventKey(event) {
    if (trackBy === "key") {
      return event.key;
    }
    return event.code || event.key;
  }

  function notify(listeners, payload) {
    listeners.forEach(listener => listener(payload));
  }

  function handleKeyDown(event) {
    if (destroyed) {
      return;
    }

    if (preventDefault) {
      event.preventDefault();
    }

    const key = getEventKey(event);
    const firstPress = !pressedKeys.has(key);
    pressedKeys.add(key);

    // Emit a copy of key state so listeners cannot mutate internal data.
    notify(keyDownListeners, {
      key,
      firstPress,
      pressedKeys: new Set(pressedKeys),
      event
    });
  }

  function handleKeyUp(event) {
    if (destroyed) {
      return;
    }

    if (preventDefault) {
      event.preventDefault();
    }

    const key = getEventKey(event);
    const wasPressed = pressedKeys.delete(key);

    // Emit a copy of key state so listeners cannot mutate internal data.
    notify(keyUpListeners, {
      key,
      wasPressed,
      pressedKeys: new Set(pressedKeys),
      event
    });
  }

  function handleBlur() {
    pressedKeys.clear();
  }

  function onKeyDown(listener) {
    keyDownListeners.add(listener);
    return function unsubscribe() {
      keyDownListeners.delete(listener);
    };
  }

  function onKeyUp(listener) {
    keyUpListeners.add(listener);
    return function unsubscribe() {
      keyUpListeners.delete(listener);
    };
  }

  function isPressed(key) {
    return pressedKeys.has(key);
  }

  function getPressedKeys() {
    return Array.from(pressedKeys);
  }

  function clear() {
    pressedKeys.clear();
  }

  function destroy() {
    if (destroyed) {
      return;
    }

    target.removeEventListener("keydown", handleKeyDown);
    target.removeEventListener("keyup", handleKeyUp);
    window.removeEventListener("blur", handleBlur);
    keyDownListeners.clear();
    keyUpListeners.clear();
    pressedKeys.clear();
    destroyed = true;
  }

  target.addEventListener("keydown", handleKeyDown);
  target.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", handleBlur);

  return {
    onKeyDown,
    onKeyUp,
    isPressed,
    getPressedKeys,
    clear,
    destroy
  };
}

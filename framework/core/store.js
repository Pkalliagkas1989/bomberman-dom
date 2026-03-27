/**
 * Creates a small state container with selector-based subscriptions.
 * @param {Record<string, unknown>} [initialState]
 * @returns {{
 *   getState: () => Record<string, unknown>,
 *   setState: (newState: Record<string, unknown>) => void,
 *   subscribe: (
 *     selectorOrListener: Function,
 *     maybeListenerOrOptions?: Function | { equalityFn?: (a: unknown, b: unknown) => boolean, fireImmediately?: boolean },
 *     maybeOptions?: { equalityFn?: (a: unknown, b: unknown) => boolean, fireImmediately?: boolean }
 *   ) => () => void,
 *   destroy: () => void
 * }}
 */
export function createStore(initialState = {}) {
  let state = initialState;
  const subscriptions = new Set();

  function getState() {
    return state;
  }

  function notifySubscribers(previousState, nextState) {
    subscriptions.forEach(subscription => {
      const nextSelected = subscription.selector(nextState);

      // Notify only when selected state changed under the chosen equality fn.
      if (!subscription.equalityFn(subscription.lastSelected, nextSelected)) {
        const previousSelected = subscription.lastSelected;
        subscription.lastSelected = nextSelected;
        subscription.listener(nextSelected, nextState, previousState, previousSelected);
      }
    });
  }

  function setState(newState) {
    const previousState = state;
    // Keep updates shallow and predictable for selector-based subscriptions.
    state = { ...state, ...newState };
    notifySubscribers(previousState, state);
  }

  function subscribe(selectorOrListener, maybeListenerOrOptions, maybeOptions = {}) {
    if (typeof selectorOrListener !== "function") {
      throw new TypeError("subscribe expects a function");
    }

    let selector;
    let listener;
    let options;

    if (typeof maybeListenerOrOptions === "function") {
      selector = selectorOrListener;
      listener = maybeListenerOrOptions;
      options = maybeOptions || {};
    } else {
      selector = currentState => currentState;
      listener = selectorOrListener;
      options = maybeListenerOrOptions || {};
    }

    const equalityFn = typeof options.equalityFn === "function"
      ? options.equalityFn
      : Object.is;

    const subscription = {
      selector,
      listener,
      equalityFn,
      lastSelected: selector(state)
    };

    subscriptions.add(subscription);

    if (options.fireImmediately) {
      listener(subscription.lastSelected, state, state, subscription.lastSelected);
    }

    return function unsubscribe() {
      subscriptions.delete(subscription);
    };
  }

  function destroy() {
    subscriptions.clear();
  }

  return {
    getState,
    setState,
    subscribe,
    destroy
  };
}

import assert from "node:assert/strict";
import test from "node:test";

import {
  createApp,
  createElement,
  createInputManager,
  createSocketChannel,
  createStore,
  render
} from "../framework/framework.js";

class FakeEventTarget {
  constructor() {
    this._listeners = new Map();
  }

  addEventListener(type, handler) {
    if (!this._listeners.has(type)) {
      this._listeners.set(type, new Set());
    }
    this._listeners.get(type).add(handler);
  }

  removeEventListener(type, handler) {
    const listeners = this._listeners.get(type);
    if (!listeners) {
      return;
    }
    listeners.delete(handler);
  }

  dispatch(type, event = {}) {
    const listeners = this._listeners.get(type);
    if (!listeners) {
      return;
    }

    [...listeners].forEach(listener => listener(event));
  }

  listenerCount(type) {
    const listeners = this._listeners.get(type);
    return listeners ? listeners.size : 0;
  }
}

class FakeTextNode {
  constructor(value) {
    this.nodeType = 3;
    this.nodeValue = String(value);
    this.parentNode = null;
  }

  get textContent() {
    return this.nodeValue;
  }

  set textContent(nextValue) {
    this.nodeValue = String(nextValue);
  }
}

class FakeElement extends FakeEventTarget {
  constructor(tagName) {
    super();
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.childNodes = [];
    this.parentNode = null;
    this.attributes = new Map();
    this.value = "";
    this.checked = false;
    this.className = "";
  }

  get firstChild() {
    return this.childNodes[0] || null;
  }

  get textContent() {
    return this.childNodes.map(child => child.textContent).join("");
  }

  set textContent(nextValue) {
    this.innerHTML = "";
    this.appendChild(new FakeTextNode(String(nextValue)));
  }

  get innerHTML() {
    return this.textContent;
  }

  set innerHTML(_value) {
    this.childNodes.forEach(child => {
      child.parentNode = null;
    });
    this.childNodes = [];
  }

  appendChild(node) {
    if (node.parentNode) {
      node.parentNode.removeChild(node);
    }

    this.childNodes.push(node);
    node.parentNode = this;
    return node;
  }

  insertBefore(node, referenceNode) {
    if (node.parentNode) {
      node.parentNode.removeChild(node);
    }

    if (!referenceNode) {
      this.childNodes.push(node);
      node.parentNode = this;
      return node;
    }

    const index = this.childNodes.indexOf(referenceNode);
    if (index === -1) {
      this.childNodes.push(node);
    } else {
      this.childNodes.splice(index, 0, node);
    }

    node.parentNode = this;
    return node;
  }

  replaceChild(newNode, oldNode) {
    const index = this.childNodes.indexOf(oldNode);
    if (index === -1) {
      throw new Error("old node is not a child");
    }

    if (newNode.parentNode) {
      newNode.parentNode.removeChild(newNode);
    }

    this.childNodes[index] = newNode;
    oldNode.parentNode = null;
    newNode.parentNode = this;
    return oldNode;
  }

  removeChild(node) {
    const index = this.childNodes.indexOf(node);
    if (index === -1) {
      throw new Error("node is not a child");
    }

    this.childNodes.splice(index, 1);
    node.parentNode = null;
    return node;
  }

  setAttribute(name, value) {
    const normalizedValue = String(value);
    this.attributes.set(name, normalizedValue);

    if (name === "value") {
      this.value = normalizedValue;
    }
    if (name === "checked") {
      this.checked = true;
    }
    if (name === "class") {
      this.className = normalizedValue;
    }
  }

  removeAttribute(name) {
    this.attributes.delete(name);

    if (name === "value") {
      this.value = "";
    }
    if (name === "checked") {
      this.checked = false;
    }
    if (name === "class") {
      this.className = "";
    }
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }
}

class FakeDocument {
  createElement(tagName) {
    return new FakeElement(tagName);
  }

  createTextNode(value) {
    return new FakeTextNode(value);
  }
}

class FakeWindow extends FakeEventTarget {
  constructor() {
    super();
    this.location = { pathname: "/" };
    this.historyPushes = [];
    this.history = {
      pushState: (_state, _title, nextPath) => {
        this.location.pathname = nextPath;
        this.historyPushes.push(nextPath);
      }
    };
    this._rafQueue = new Map();
    this._rafId = 1;
  }

  requestAnimationFrame(callback) {
    const id = this._rafId++;
    this._rafQueue.set(id, callback);
    return id;
  }

  cancelAnimationFrame(id) {
    this._rafQueue.delete(id);
  }

  flushAnimationFrames(timestamp = 16) {
    const queued = [...this._rafQueue.entries()];
    this._rafQueue.clear();
    queued.forEach(([, callback]) => callback(timestamp));
  }

  queuedAnimationFrameCount() {
    return this._rafQueue.size;
  }

  setTimeout(callback, _delay) {
    return setTimeout(callback, 0);
  }

  clearTimeout(timerId) {
    clearTimeout(timerId);
  }
}

class FakeSocket extends FakeEventTarget {
  constructor() {
    super();
    this.readyState = 0;
    this.sentPayloads = [];
    this.closeCalls = [];
  }

  send(payload) {
    this.sentPayloads.push(payload);
  }

  close(code = 1000, reason = "") {
    this.readyState = 3;
    this.closeCalls.push({ code, reason });
    this.dispatch("close", { type: "close", code, reason });
  }

  emitOpen() {
    this.readyState = 1;
    this.dispatch("open", { type: "open" });
  }

  emitMessage(data) {
    this.dispatch("message", { type: "message", data });
  }

  emitClose(code = 1000, reason = "") {
    this.readyState = 3;
    this.dispatch("close", { type: "close", code, reason });
  }
}

async function withGlobals({ window, document }, run) {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;

  globalThis.window = window;
  globalThis.document = document;

  try {
    await run();
  } finally {
    if (previousWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = previousWindow;
    }

    if (previousDocument === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = previousDocument;
    }
  }
}

test("createStore supports selector subscriptions and unsubscribe lifecycle", () => {
  const store = createStore({ score: 0, lives: 3 });

  let allStateCalls = 0;
  let scoreCalls = 0;
  let immediateCalls = 0;

  const stopAll = store.subscribe(() => {
    allStateCalls += 1;
  });

  const stopScore = store.subscribe(
    state => state.score,
    (score, state) => {
      assert.equal(score, state.score);
      scoreCalls += 1;
    }
  );

  const stopImmediate = store.subscribe(
    state => state.lives,
    () => {
      immediateCalls += 1;
    },
    { fireImmediately: true }
  );

  assert.equal(immediateCalls, 1);

  store.setState({ lives: 2 });
  assert.equal(allStateCalls, 1);
  assert.equal(scoreCalls, 0);

  store.setState({ score: 1 });
  assert.equal(allStateCalls, 2);
  assert.equal(scoreCalls, 1);

  stopScore();
  store.setState({ score: 2 });
  assert.equal(scoreCalls, 1);

  stopAll();
  stopImmediate();
  store.destroy();
});

test("render patches keyed children in place and reconciles events", async () => {
  const fakeWindow = new FakeWindow();
  const fakeDocument = new FakeDocument();

  await withGlobals({ window: fakeWindow, document: fakeDocument }, () => {
    const container = fakeDocument.createElement("div");

    const firstTree = createElement(
      "ul",
      {},
      createElement("li", { key: "a" }, "A"),
      createElement("li", { key: "b" }, "B")
    );

    render(firstTree, container);
    const list = container.firstChild;
    const firstLi = list.childNodes[0];
    const secondLi = list.childNodes[1];

    const secondTree = createElement(
      "ul",
      {},
      createElement("li", { key: "b" }, "B"),
      createElement("li", { key: "a" }, "A2")
    );

    render(secondTree, container);

    assert.strictEqual(container.firstChild, list);
    assert.strictEqual(list.childNodes[0], secondLi);
    assert.strictEqual(list.childNodes[1], firstLi);
    assert.equal(list.childNodes[1].textContent, "A2");

    const handlerA = () => {};
    const handlerB = () => {};

    render(createElement("button", { onClick: handlerA }, "Click"), container);
    const button = container.firstChild;
    assert.equal(button.listenerCount("click"), 1);

    render(createElement("button", { onClick: handlerB }, "Click"), container);
    assert.strictEqual(container.firstChild, button);
    assert.equal(button.listenerCount("click"), 1);
    assert.strictEqual(button.__listeners.click, handlerB);
  });
});

test("render wires ref callbacks for mount, change, and removal", async () => {
  const fakeWindow = new FakeWindow();
  const fakeDocument = new FakeDocument();

  await withGlobals({ window: fakeWindow, document: fakeDocument }, () => {
    const container = fakeDocument.createElement("div");
    const calls = [];
    const refA = node => {
      calls.push(["a", node ? node.tagName : null]);
    };
    const refB = node => {
      calls.push(["b", node ? node.tagName : null]);
    };

    render(createElement("div", { ref: refA }, "A"), container);
    assert.deepEqual(calls, [["a", "DIV"]]);

    render(createElement("div", { ref: refA }, "A2"), container);
    assert.deepEqual(calls, [["a", "DIV"]]);

    render(createElement("div", { ref: refB }, "B"), container);
    assert.deepEqual(calls, [["a", "DIV"], ["a", null], ["b", "DIV"]]);

    render(createElement("span", {}, "C"), container);
    assert.deepEqual(calls, [["a", "DIV"], ["a", null], ["b", "DIV"], ["b", null]]);

    calls.length = 0;

    render(
      createElement(
        "ul",
        {},
        createElement("li", { key: "one", ref: refA }, "One")
      ),
      container
    );
    assert.deepEqual(calls, [["a", "LI"]]);

    render(createElement("ul", {}, createElement("li", { key: "two" }, "Two")), container);
    assert.deepEqual(calls, [["a", "LI"], ["a", null]]);
  });
});

test("createApp batches updates per animation frame and cleans router listeners", async () => {
  const fakeWindow = new FakeWindow();
  const fakeDocument = new FakeDocument();

  await withGlobals({ window: fakeWindow, document: fakeDocument }, () => {
    const app = createApp();
    const root = fakeDocument.createElement("div");

    function Home() {
      return createElement("div", {}, "home");
    }

    function About() {
      return createElement("div", {}, "about");
    }

    app.createRouter({
      "/": Home,
      "/about": About
    });

    app.mount(Home, root);
    assert.equal(fakeWindow.queuedAnimationFrameCount(), 1);
    assert.equal(root.firstChild, null);

    app.update();
    app.update();
    assert.equal(fakeWindow.queuedAnimationFrameCount(), 1);

    fakeWindow.flushAnimationFrames();
    assert.equal(root.firstChild.textContent, "home");

    app.navigate("/about");
    assert.equal(fakeWindow.location.pathname, "/about");
    assert.equal(fakeWindow.queuedAnimationFrameCount(), 1);

    fakeWindow.flushAnimationFrames();
    assert.equal(root.firstChild.textContent, "about");

    fakeWindow.location.pathname = "/";
    fakeWindow.dispatch("popstate", { type: "popstate" });
    fakeWindow.flushAnimationFrames();
    assert.equal(root.firstChild.textContent, "home");

    assert.equal(fakeWindow.listenerCount("popstate"), 1);
    app.destroy();
    assert.equal(fakeWindow.listenerCount("popstate"), 0);
    assert.equal(root.firstChild, null);
  });
});

test("createApp supports hash routing for static-server friendly screens", async () => {
  const fakeWindow = new FakeWindow();
  const fakeDocument = new FakeDocument();
  fakeWindow.location.hash = "#/";

  await withGlobals({ window: fakeWindow, document: fakeDocument }, () => {
    const app = createApp({ mode: "hash" });
    const root = fakeDocument.createElement("div");

    function Nickname() {
      return createElement("div", {}, "nickname");
    }

    function Lobby() {
      return createElement("div", {}, "lobby");
    }

    app.createRouter({
      "/": Nickname,
      "/lobby": Lobby
    });

    app.mount(Nickname, root);
    fakeWindow.flushAnimationFrames();
    assert.equal(root.firstChild.textContent, "nickname");

    app.navigate("/lobby");
    assert.equal(fakeWindow.location.hash, "#/lobby");
    fakeWindow.flushAnimationFrames();
    assert.equal(root.firstChild.textContent, "lobby");

    fakeWindow.location.hash = "#/";
    fakeWindow.dispatch("hashchange", { type: "hashchange" });
    fakeWindow.flushAnimationFrames();
    assert.equal(root.firstChild.textContent, "nickname");

    assert.equal(fakeWindow.listenerCount("hashchange"), 1);
    app.destroy();
    assert.equal(fakeWindow.listenerCount("hashchange"), 0);
  });
});

test("createInputManager tracks held keys and supports cleanup", async () => {
  const fakeWindow = new FakeWindow();
  const target = new FakeEventTarget();
  const fakeDocument = new FakeDocument();

  await withGlobals({ window: fakeWindow, document: fakeDocument }, () => {
    const input = createInputManager({ target, trackBy: "code" });
    const downPayloads = [];
    const upPayloads = [];

    const stopDown = input.onKeyDown(payload => {
      downPayloads.push(payload);
    });
    const stopUp = input.onKeyUp(payload => {
      upPayloads.push(payload);
    });

    const keyEvent = {
      code: "ArrowUp",
      key: "ArrowUp",
      preventDefault() {}
    };

    target.dispatch("keydown", keyEvent);
    target.dispatch("keydown", keyEvent);
    assert.equal(downPayloads[0].firstPress, true);
    assert.equal(downPayloads[1].firstPress, false);
    assert.equal(input.isPressed("ArrowUp"), true);

    target.dispatch("keyup", keyEvent);
    assert.equal(upPayloads[0].wasPressed, true);
    assert.equal(input.isPressed("ArrowUp"), false);

    target.dispatch("keydown", keyEvent);
    assert.equal(input.isPressed("ArrowUp"), true);
    fakeWindow.dispatch("blur", { type: "blur" });
    assert.equal(input.isPressed("ArrowUp"), false);

    stopDown();
    stopUp();
    input.destroy();

    assert.equal(target.listenerCount("keydown"), 0);
    assert.equal(target.listenerCount("keyup"), 0);
    assert.equal(fakeWindow.listenerCount("blur"), 0);
  });
});

test("createSocketChannel handles message flow, reconnect scheduling, and destroy", () => {
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;

  let scheduledTimer = null;
  globalThis.setTimeout = (callback, delay) => {
    scheduledTimer = { callback, delay };
    return 1;
  };
  globalThis.clearTimeout = () => {
    scheduledTimer = null;
  };

  try {
    let createdSockets = 0;
    const sockets = [];

    const channel = createSocketChannel({
      autoConnect: true,
      autoReconnect: true,
      createSocket: () => {
        createdSockets += 1;
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket;
      }
    });

    const receivedMessages = [];
    const reconnects = [];
    const stopMessages = channel.on("message", payload => {
      receivedMessages.push(payload);
    });
    const stopReconnects = channel.on("reconnect_scheduled", payload => {
      reconnects.push(payload);
    });

    const socket = sockets[0];
    socket.emitOpen();
    assert.equal(channel.isConnected(), true);

    const sent = channel.send({ type: "chat", text: "hello" });
    assert.equal(sent, true);
    assert.equal(socket.sentPayloads[0], "{\"type\":\"chat\",\"text\":\"hello\"}");

    socket.emitMessage("{\"type\":\"state\",\"tick\":12}");
    assert.deepEqual(receivedMessages[0], { type: "state", tick: 12 });

    socket.emitClose(1006, "abnormal closure");
    assert.equal(reconnects.length, 1);
    assert.equal(reconnects[0].attempt, 1);
    assert.equal(scheduledTimer.delay, 500);

    scheduledTimer.callback();
    assert.equal(createdSockets, 2);

    stopMessages();
    stopReconnects();
    channel.destroy();

    assert.equal(channel.isConnected(), false);
    assert.equal(sockets[sockets.length - 1].listenerCount("message"), 0);
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
});

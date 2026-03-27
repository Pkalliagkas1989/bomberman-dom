# Mini Framework

A minimal reactive JavaScript framework — no build step, no dependencies, pure ES6 modules.

## Overview

Mini Framework gives you five building blocks:

| Building block | What it does |
|---|---|
| **Virtual DOM** | Describe your UI as plain JS objects (`createElement`), then let `render()` figure out which real DOM nodes to add, change, or remove |
| **Store** | A single reactive state container. Components read from it; `setState()` triggers re-renders automatically |
| **App & Router** | Mounts a component tree to the DOM and maps URL paths to views. Updates are batched — one DOM commit per animation frame regardless of how many state changes happen |
| **Input manager** | Tracks which keys are currently held down — useful for game loops and keyboard-driven UIs |
| **WebSocket channel** | A thin adapter over the browser WebSocket API with typed event listeners, auto-reconnect, and clean teardown |

The core idea is a one-way data flow:

```
User action → event handler → store.setState() → app.update() → render()
```

Components are plain functions. They read state, return virtual nodes, and never touch the DOM directly.

---

## API Reference

### DOM

- `createElement(tag, attrs, ...children)` — create a virtual DOM node
- `render(vNode, container)` — render/patch a virtual node tree into a real DOM container

### State

- `createStore(initialState)` — create a reactive store
  - `store.getState()` — read current state
  - `store.setState(partial)` — shallow-merge new state
  - `store.subscribe(listener)` — subscribe to all changes
  - `store.subscribe(selector, listener, { equalityFn, fireImmediately })` — subscribe to a state slice
  - `store.destroy()` — clear all subscriptions

### App & Router

- `createApp()` — create an app instance
  - `app.createRouter(routes)` — map paths to component functions
  - `app.navigate(path)` — client-side navigation via `pushState`
  - `app.mount(component, container)` — mount root component
  - `app.update()` — queue a re-render (batched to one per animation frame)
  - `app.getCurrentPath()` — read active path
  - `app.destroy()` — full teardown

### Input

- `createInputManager({ trackBy })` — global keyboard tracker
  - `input.isPressed(key)` — check if a key is currently held
  - `input.onKeyDown(listener)` — subscribe to keydown events (returns unsubscribe)
  - `input.destroy()` — detach listeners

### WebSocket

- `createSocketChannel({ url, autoReconnect })` — WebSocket adapter
  - `channel.on(type, listener)` — subscribe to one event type (`open`, `message`, `close`, `error`, `reconnect_scheduled`)
  - `channel.subscribe(listener)` — subscribe to all events
  - `channel.send(payload)` — send JSON or string (returns `false` if not connected)
  - `channel.destroy()` — close socket and clear all listeners

---

## Quick Start Examples

### Creating an element

`createElement(tag, attrs, ...children)` returns a virtual DOM node — a plain JS object describing what should be in the DOM. Nothing is written to the page until you pass it to `render()`.

```javascript
import { createElement } from './framework.js';

// A simple paragraph
const para = createElement('p', {}, 'Hello world');

// A heading
const title = createElement('h1', {}, 'My App');

// An input field
const field = createElement('input', {});
```

### Adding attributes

Pass any HTML attribute as a key in the second argument. Use `class` (not `className`), `id`, `type`, `placeholder`, `checked`, `value`, etc.

```javascript
const button = createElement('button', {
  class: 'btn primary',
  id: 'submit-btn',
  type: 'button'
}, 'Save');

const textInput = createElement('input', {
  type: 'text',
  placeholder: 'Enter your name',
  class: 'form-input'
});

const checkbox = createElement('input', {
  type: 'checkbox',
  checked: true
});
```

### Attaching events

Event handlers are attributes too — use `onClick`, `onInput`, `onKeyDown`, `onDoubleClick`, `onBlur`, etc. The framework binds them for you; no `addEventListener` needed.

```javascript
// Click
const button = createElement('button', {
  onClick: () => console.log('clicked')
}, 'Click me');

// Input with keydown
const searchBox = createElement('input', {
  type: 'text',
  onInput: (e) => console.log('typed:', e.target.value),
  onKeyDown: (e) => {
    if (e.key === 'Enter') search(e.target.value);
    if (e.key === 'Escape') e.target.value = '';
  }
});

// Double-click maps to the native dblclick event
const label = createElement('label', {
  onDoubleClick: () => startEditing()
}, 'Double-click to edit');
```

### Nesting elements

Pass child nodes as additional arguments after the attrs object. Children can be strings, other virtual nodes, or spread arrays.

```javascript
// Simple nesting
const card = createElement(
  'div',
  { class: 'card' },
  createElement('h2', {}, 'Card Title'),
  createElement('p', {}, 'Card content goes here')
);

// A form with several children
const form = createElement(
  'form',
  { class: 'signup-form' },
  createElement('h2', {}, 'Sign Up'),
  createElement('input', { type: 'email', placeholder: 'Email' }),
  createElement('input', { type: 'password', placeholder: 'Password' }),
  createElement('button', { type: 'submit' }, 'Submit')
);

// Dynamic list — spread an array of virtual nodes
const menu = createElement(
  'ul',
  { class: 'menu' },
  ...['Home', 'About', 'Contact'].map(item =>
    createElement('li', { key: item }, item)
  )
);
```

### Event handling (combined example)

```javascript
const editInput = createElement('input', {
  type: 'text',
  value: 'Edit me',
  onInput: (e) => updateText(e.target.value),
  onKeyDown: (e) => {
    if (e.key === 'Enter') save();
    if (e.key === 'Escape') cancel();
  },
  onBlur: () => save()
});
```

### State management

```javascript
import { createStore, createElement, createApp } from './framework.js';

const app = createApp();
const store = createStore({ count: 0 });

function Counter() {
  const { count } = store.getState();
  return createElement('div', {},
    createElement('p', {}, `Count: ${count}`),
    createElement('button', { onClick: () => store.setState({ count: count + 1 }) }, '+')
  );
}

store.subscribe(
  state => [state.count],
  () => app.update(),
  { equalityFn: (a, b) => a[0] === b[0] }
);

app.mount(Counter, document.getElementById('app'));
```

### Routing

```javascript
import { createApp, createElement } from './framework.js';

const app = createApp();

function Home() {
  return createElement('div', {},
    createElement('h1', {}, 'Home'),
    createElement('button', { onClick: () => app.navigate('/about') }, 'About')
  );
}

function About() {
  return createElement('div', {},
    createElement('h1', {}, 'About'),
    createElement('button', { onClick: () => app.navigate('/') }, 'Home')
  );
}

app.createRouter({ '/': Home, '/about': About });
app.mount(Home, document.getElementById('app'));
```

### Input manager (game loop)

```javascript
import { createInputManager } from './framework.js';

const input = createInputManager({ trackBy: 'code' });

function update() {
  if (input.isPressed('ArrowUp'))    moveUp();
  if (input.isPressed('ArrowDown'))  moveDown();
  if (input.isPressed('ArrowLeft'))  moveLeft();
  if (input.isPressed('ArrowRight')) moveRight();
}

// Cleanup
input.destroy();
```

### WebSocket channel

```javascript
import { createSocketChannel } from './framework.js';

const channel = createSocketChannel({ url: 'ws://localhost:8080/ws', autoReconnect: true });

const stop = channel.on('message', (msg) => console.log('Received:', msg));
channel.send({ type: 'chat', text: 'Hello' });

// Cleanup
stop();
channel.destroy();
```

---

## Module Structure

```
framework/
  framework.js        # Public API — re-exports all core modules
  core/
    element.js        # createElement() — VNode factory, no DOM writes
    store.js          # createStore() — state and selector subscriptions
    renderer.js       # render() — VNode → DOM, incremental patching
    app.js            # createApp() — lifecycle, router, frame scheduler
    input.js          # createInputManager() — keyboard tracking
    socket.js         # createSocketChannel() — WebSocket adapter
```

Each module owns exactly one side-effect domain (DOM, state, input, or network).

---

## Design Principles

1. **No direct DOM manipulation** — all DOM writes go through `render()`
2. **Declarative events** — event handlers are VNode attributes, not imperative `addEventListener` calls
3. **Single source of truth** — all app state lives in a store
4. **Batched rendering** — multiple state writes per frame coalesce into one DOM commit
5. **Explicit teardown** — every long-lived API (`app`, `store`, `input`, `channel`) has a `destroy()` method

---

## How the Framework Works

The framework follows a strict one-way data flow. Here's what happens from the moment a user interacts with the page to when the DOM updates:

**1. User action → event handler**
You declare event handlers as attributes on virtual nodes (`onClick`, `onInput`, etc.). When the browser fires the event, the framework calls your handler.

**2. Event handler → store.setState()**
Your handler calls `store.setState({ ... })` with just the fields that changed. The store shallow-merges the update into the current state.

**3. Store → subscribers notified**
The store calls every registered subscriber. Your app subscriber calls `app.update()`.

**4. app.update() → batched to one frame**
`app.update()` schedules a render via `requestAnimationFrame`. If multiple state changes happen before the next frame, they're all coalesced into a single DOM commit — no redundant repaints.

**5. Frame fires → component tree called**
The framework resolves the active route, calls the matching component function, which calls child component functions. Each component reads from the store and returns a tree of virtual nodes.

**6. render() → incremental DOM patch**
The renderer compares the new virtual node tree against the previous one. It only touches DOM nodes that actually changed: new nodes are created, removed nodes are deleted, changed attributes are updated, and event listeners are reconciled to avoid duplicates or stale references.

```
User action (click, keydown, …)
  → event handler in VNode attrs
  → store.setState(partial)
  → store notifies subscribers
  → app.update() queued
  → one render per animation frame
  → route resolved → component function called
  → render(vNode, container)
  → incremental DOM patch
  → UI reflects new state
```

**Virtual DOM in one sentence:** components never write to the DOM — they return plain JS objects describing what the DOM *should* look like, and the renderer figures out the minimum set of changes needed.

---

## DOM Reconciliation

- **Keyed children** — `attrs.key` gives stable identity across reorders
- **Attribute diffing** — only changed attributes are written to the DOM
- **Event reconciliation** — stale listeners are removed, new ones registered; no duplicates
- **`onDoubleClick`** — mapped to native `dblclick`
- **Null/false/undefined children** — normalized to empty strings, never cause crashes

---

## Routing Model

- Routes are a plain object: `{ '/path': ComponentFn }`
- `navigate(path)` calls `history.pushState` — no page reload
- Browser back/forward triggers `popstate` → internal path update → re-render
- Unmatched paths fall back to the mounted root component
- Route matching is exact string equality — no dynamic parameters

---

## Lifecycle and Cleanup

| API | What `destroy()` does |
|---|---|
| `app.destroy()` | Cancels pending frame, removes `popstate` listener, clears container and renderer cache |
| `store.destroy()` | Clears all subscriptions |
| `input.destroy()` | Removes `keydown`/`keyup`/`blur` listeners, clears held-key set |
| `channel.destroy()` | Clears reconnect timers, closes socket, removes all listeners |

---

## Limitations

- No component lifecycle hooks (`onMount`, `onUnmount`, etc.)
- No ref support for imperative DOM access
- Simple route matching — no dynamic parameters (e.g. `/user/:id`)
- Patching algorithm not optimized for very large or deeply nested trees
- Edit inputs don't auto-focus on mount (would require direct DOM access)

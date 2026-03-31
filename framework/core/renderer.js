const renderState = new WeakMap();

function isTextVNode(vNode) {
  return typeof vNode === "string";
}

function normalizeVNode(vNode) {
  if (vNode === null || vNode === undefined || vNode === false) {
    return "";
  }

  if (typeof vNode === "string") {
    return vNode;
  }

  if (typeof vNode === "number") {
    return String(vNode);
  }

  if (typeof vNode !== "object") {
    return String(vNode);
  }

  // Normalize sparse children into a stable structure used by diffing.
  const attrs = vNode.attrs || {};
  const children = (vNode.children || [])
    .flat(Infinity)
    .filter(child => child !== null && child !== undefined && child !== false)
    .map(child => normalizeVNode(child));

  return {
    tag: vNode.tag,
    attrs,
    children
  };
}

function getNodeKey(vNode) {
  if (typeof vNode !== "object" || vNode === null) {
    return null;
  }

  if (!vNode.attrs || vNode.attrs.key === undefined) {
    return null;
  }

  return vNode.attrs.key;
}

function getEventName(attrName) {
  const eventName = attrName.slice(2).toLowerCase();

  // React-like `onDoubleClick` should map to native `dblclick`.
  if (eventName === "doubleclick") {
    return "dblclick";
  }

  return eventName;
}

function applyElementRef(element, ref) {
  if (typeof ref === "function") {
    ref(element);
  }
}

function clearElementRef(ref) {
  if (typeof ref === "function") {
    ref(null);
  }
}

function cleanupRefs(vNode, domNode) {
  if (isTextVNode(vNode) || !domNode) {
    return;
  }

  clearElementRef(vNode.attrs ? vNode.attrs.ref : null);

  vNode.children.forEach((child, index) => {
    cleanupRefs(child, domNode.childNodes[index]);
  });
}

function setElementValue(element, key, value) {
  if (key === "className") {
    element.setAttribute("class", String(value));
    return;
  }

  if (key === "value") {
    const nextValue = String(value);
    if (element.value !== nextValue) {
      element.value = nextValue;
    }
    element.setAttribute("value", nextValue);
    return;
  }

  if (key === "checked") {
    const isChecked = Boolean(value);
    element.checked = isChecked;
    if (isChecked) {
      element.setAttribute("checked", "");
    } else {
      element.removeAttribute("checked");
    }
    return;
  }

  if (value === true) {
    element.setAttribute(key, "");
    return;
  }

  element.setAttribute(key, String(value));
}

function removeElementValue(element, key) {
  if (key === "className") {
    element.removeAttribute("class");
    return;
  }

  if (key === "value") {
    element.value = "";
    element.removeAttribute("value");
    return;
  }

  if (key === "checked") {
    element.checked = false;
    element.removeAttribute("checked");
    return;
  }

  element.removeAttribute(key);
}

function updateAttributes(element, oldAttrs = {}, newAttrs = {}) {
  const listeners = element.__listeners || (element.__listeners = {});
  const oldRef = oldAttrs.ref;
  const newRef = newAttrs.ref;

  if (oldRef !== newRef) {
    clearElementRef(oldRef);
    applyElementRef(element, newRef);
  }

  for (const key in oldAttrs) {
    if (key === "key" || key === "ref") {
      continue;
    }

    const oldValue = oldAttrs[key];
    const hasNewValue = Object.prototype.hasOwnProperty.call(newAttrs, key);

    if (!hasNewValue) {
      if (key.startsWith("on") && typeof oldValue === "function") {
        const eventName = getEventName(key);
        const existing = listeners[eventName];
        if (existing) {
          element.removeEventListener(eventName, existing);
          delete listeners[eventName];
        }
      } else {
        removeElementValue(element, key);
      }
    }
  }

  for (const key in newAttrs) {
    if (key === "key" || key === "ref") {
      continue;
    }

    const newValue = newAttrs[key];
    const oldValue = oldAttrs[key];

    if (key.startsWith("on")) {
      const eventName = getEventName(key);
      const existing = listeners[eventName];

      if (typeof newValue === "function") {
        if (existing && existing !== newValue) {
          element.removeEventListener(eventName, existing);
        }

        if (existing !== newValue) {
          element.addEventListener(eventName, newValue);
          listeners[eventName] = newValue;
        }
      } else if (existing) {
        element.removeEventListener(eventName, existing);
        delete listeners[eventName];
      }

      continue;
    }

    if (newValue === null || newValue === undefined || newValue === false) {
      removeElementValue(element, key);
      continue;
    }

    if (oldValue !== newValue) {
      setElementValue(element, key, newValue);
    }
  }
}

function createDomNode(vNode) {
  if (isTextVNode(vNode)) {
    return document.createTextNode(vNode);
  }

  const element = document.createElement(vNode.tag);
  updateAttributes(element, {}, vNode.attrs);

  vNode.children.forEach(child => {
    element.appendChild(createDomNode(child));
  });

  return element;
}

function patchNode(parent, domNode, oldVNode, newVNode) {
  if (!domNode) {
    const nextNode = createDomNode(newVNode);
    parent.appendChild(nextNode);
    return nextNode;
  }

  if (isTextVNode(oldVNode) || isTextVNode(newVNode)) {
    if (!isTextVNode(oldVNode) || !isTextVNode(newVNode)) {
      const replacement = createDomNode(newVNode);
      cleanupRefs(oldVNode, domNode);
      parent.replaceChild(replacement, domNode);
      return replacement;
    }

    if (oldVNode !== newVNode && domNode.nodeValue !== newVNode) {
      domNode.nodeValue = newVNode;
    }
    return domNode;
  }

  if (oldVNode.tag !== newVNode.tag) {
    const replacement = createDomNode(newVNode);
    cleanupRefs(oldVNode, domNode);
    parent.replaceChild(replacement, domNode);
    return replacement;
  }

  updateAttributes(domNode, oldVNode.attrs, newVNode.attrs);
  patchChildren(domNode, oldVNode.children, newVNode.children);
  return domNode;
}

function patchChildren(parentElement, oldChildren = [], newChildren = []) {
  const oldDomNodes = Array.from(parentElement.childNodes);
  const oldKeyedIndexes = new Map();

  oldChildren.forEach((child, index) => {
    const key = getNodeKey(child);
    if (key !== null) {
      oldKeyedIndexes.set(key, index);
    }
  });

  // Track which previous nodes are consumed so leftovers can be removed.
  const usedOldIndexes = new Set();
  const nextDomOrder = [];
  let nextUnkeyedIndex = 0;

  newChildren.forEach(newChild => {
    const newKey = getNodeKey(newChild);
    let oldIndex = -1;

    if (newKey !== null && oldKeyedIndexes.has(newKey)) {
      oldIndex = oldKeyedIndexes.get(newKey);
    } else {
      while (nextUnkeyedIndex < oldChildren.length) {
        const candidateKey = getNodeKey(oldChildren[nextUnkeyedIndex]);
        if (candidateKey === null && !usedOldIndexes.has(nextUnkeyedIndex)) {
          oldIndex = nextUnkeyedIndex;
          nextUnkeyedIndex += 1;
          break;
        }
        nextUnkeyedIndex += 1;
      }
    }

    if (oldIndex === -1) {
      nextDomOrder.push(createDomNode(newChild));
      return;
    }

    usedOldIndexes.add(oldIndex);
    const patchedNode = patchNode(
      parentElement,
      oldDomNodes[oldIndex],
      oldChildren[oldIndex],
      newChild
    );
    nextDomOrder.push(patchedNode);
  });

  // Remove old nodes that could not be matched to any new child.
  oldChildren.forEach((_, index) => {
    if (usedOldIndexes.has(index)) {
      return;
    }

    const nodeToRemove = oldDomNodes[index];
    if (nodeToRemove && nodeToRemove.parentNode === parentElement) {
      cleanupRefs(oldChildren[index], nodeToRemove);
      parentElement.removeChild(nodeToRemove);
    }
  });

  // Reorder DOM to match the final virtual child order.
  nextDomOrder.forEach((node, index) => {
    const currentAtIndex = parentElement.childNodes[index];
    if (currentAtIndex !== node) {
      parentElement.insertBefore(node, currentAtIndex || null);
    }
  });
}

/**
 * Clears the cached previous virtual node for a render container.
 * @param {Element} container
 */
export function clearRenderState(container) {
  renderState.delete(container);
}

/**
 * Renders a virtual node tree into a container with incremental patching.
 * @param {unknown} vNode
 * @param {Element} container
 */
export function render(vNode, container) {
  const normalizedVNode = normalizeVNode(vNode);
  const previousVNode = renderState.get(container);

  if (!previousVNode || !container.firstChild) {
    container.innerHTML = "";
    container.appendChild(createDomNode(normalizedVNode));
    renderState.set(container, normalizedVNode);
    return;
  }

  patchNode(container, container.firstChild, previousVNode, normalizedVNode);
  renderState.set(container, normalizedVNode);
}

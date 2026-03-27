/**
 * Creates a virtual DOM node description.
 * @param {string} tag
 * @param {Record<string, unknown>} [attrs]
 * @param {...unknown} children
 * @returns {{ tag: string, attrs: Record<string, unknown>, children: unknown[] }}
 */
export function createElement(tag, attrs = {}, ...children) {
  return {
    tag,
    attrs,
    children: children.flat(Infinity)
  };
}

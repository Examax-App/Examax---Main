/*
 * The check every redrawn CKE figure passes before it is uploaded, and again
 * before the figure route serves it. A figure is a static drawing, so the
 * check is an allowlist, not a blocklist: only drawing elements and drawing
 * attributes, nothing that can run, load or reference anything (no scripts,
 * foreignObject, links, event attributes, url(…), entities or doctype). Any
 * other markup is refused with the reason.
 */

const ELEMENTS = new Set(["svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "title", "desc"]);

const ATTRIBUTES = new Set([
  "xmlns",
  "viewBox",
  "width",
  "height",
  "d",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "points",
  "transform",
  "fill",
  "fill-rule",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-miterlimit",
  "stroke-opacity",
  "opacity",
  "paint-order",
]);

const SVG_NS = "http://www.w3.org/2000/svg";

export type SvgFigure = { width: number; height: number };

/** Throws, naming the problem, unless `source` is a static drawing made only of the allowed elements and attributes. */
export function checkFigureSvg(source: string): SvgFigure {
  if (source.length > 512 * 1024) throw new Error("SVG: larger than 512 KB");
  if (/<!|<\?|&/.test(source)) throw new Error("SVG: doctype, entities, comments, CDATA and processing instructions are not allowed");
  let root: SvgFigure | null = null;
  let depth = 0;
  let inText = 0;
  // Tags and the text between them, in order; anything left over between tags must be whitespace (or a title's text).
  const pattern = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[^\s=/>]+="[^"<]*")*)\s*(\/?)>|([^<]+)/g;
  let consumed = 0;
  for (const match of source.trim().matchAll(pattern)) {
    if (match.index !== consumed) throw new Error("SVG: malformed markup");
    consumed = match.index + match[0].length;
    const [, closing, name, rawAttributes, selfClosing, text] = match;
    if (text !== undefined) {
      if (text.trim() && !inText) throw new Error("SVG: text outside a title or description");
      continue;
    }
    if (!ELEMENTS.has(name)) throw new Error(`SVG: element <${name}> is not allowed`);
    if (closing) {
      depth -= 1;
      if (name === "title" || name === "desc") inText -= 1;
      continue;
    }
    if (depth === 0 && name !== "svg") throw new Error("SVG: the root element must be <svg>");
    const attributes: Record<string, string> = {};
    for (const [, key, value] of rawAttributes.matchAll(/\s+([^\s=/>]+)="([^"<]*)"/g)) {
      if (!ATTRIBUTES.has(key)) throw new Error(`SVG: attribute ${key} on <${name}> is not allowed`);
      if (/url\(|javascript:|data:|expression\(/i.test(value)) throw new Error(`SVG: ${key} on <${name}> refers to something outside the drawing`);
      attributes[key] = value;
    }
    if (name === "svg" && depth === 0) {
      if (attributes.xmlns !== SVG_NS) throw new Error("SVG: the root needs the SVG namespace");
      const width = Number(attributes.width);
      const height = Number(attributes.height);
      if (!(width > 0 && height > 0) || !attributes.viewBox) throw new Error("SVG: the root needs a viewBox, a width and a height");
      root = { width: Math.round(width), height: Math.round(height) };
    } else if ("xmlns" in attributes) throw new Error(`SVG: a namespace on <${name}> is not allowed`);
    if (!selfClosing) {
      depth += 1;
      if (name === "title" || name === "desc") inText += 1;
    }
  }
  if (consumed !== source.trim().length || depth !== 0 || !root) throw new Error("SVG: malformed markup");
  return root;
}

// Small helpers shared by the vendor rules.

/** Collapses whitespace and strips Amazon's invisible direction marks. */
export function clean(text: string | null | undefined): string {
  return (text ?? "").replace(/[‎‏]/g, "").replace(/\s+/g, " ").trim();
}

/** First number in a string, ignoring $ and thousands separators: "$1,234.50 ea" -> 1234.5. */
export function parseAmount(text: string | null | undefined): number | null {
  const match = clean(text).replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

/** A whole quantity of at least 1, or 1 when the value is missing or invalid. */
export function parseQuantity(value: string | null | undefined): number {
  const n = Number.parseInt(clean(value).replace(/,/g, ""), 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/** Rounds a price to whole cents. */
export function cents(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Text of an element's own text nodes, without its children (e.g. a cell with a badge inside). */
export function ownText(el: Element | null | undefined): string {
  if (!el) return "";
  let text = "";
  for (const node of el.childNodes) {
    if (node.nodeType === 3) text += node.textContent ?? "";
  }
  return clean(text);
}

// Shared between Relay and the browser extension (extension/).
// Field names match Relay's Item model in prisma/schema.prisma.
// Keep this file free of runtime imports so both projects can use it.

/** Where the extracted data came from. */
export type ExtractionSource =
  | "rules" // hand-written vendor extractor (Amazon, McMaster-Carr, Mouser, ...)
  | "jsonld" // structured page data: JSON-LD Product or og:/product: meta tags
  | "llm"; // AI fallback in the extension (extension/lib/llm.ts), with the user's own OpenAI key

export interface ExtractedItem {
  name: string;
  partNumber: string | null;
  vendorSKU: string | null;
  quantity: number;
  /** Unit price in USD, or null if the page didn't show one. */
  price: number | null;
  link: string | null;
}

export interface ExtractedOrder {
  vendor: string;
  /** The page the data was read from. */
  url: string;
  orderName: string;
  items: ExtractedItem[];
  /** Sum of price * quantity, or null if any price is missing. */
  totalCost: number | null;
  source: ExtractionSource;
}

// ---------------------------------------------------------------------------
// #prefill handoff: the extension opens {RELAY_URL}/#prefill=<base64url JSON>.
// The URL fragment is never sent to the server or written to server logs.
// ---------------------------------------------------------------------------

export const PREFILL_HASH_KEY = "prefill";

const MAX_ITEMS = 100;
const MAX_TEXT = 500;
const MAX_URL = 2000;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export function encodePrefill(order: ExtractedOrder): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(order)));
}

/** Builds the Relay URL that opens the order form with this order filled in. */
export function buildPrefillUrl(relayUrl: string, order: ExtractedOrder): string {
  return `${relayUrl.replace(/\/+$/, "")}/#${PREFILL_HASH_KEY}=${encodePrefill(order)}`;
}

function cleanText(value: unknown, max = MAX_TEXT): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, max);
  return trimmed === "" ? null : trimmed;
}

/** Only http(s) links are kept, so a crafted link can't become a javascript: URL in Relay. */
function cleanUrl(value: unknown): string | null {
  const text = cleanText(value, MAX_URL);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function cleanNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Decodes and validates a #prefill value. Anyone can craft a link with a #prefill,
 * so everything is checked and capped. Returns null if the data is unusable.
 */
export function decodePrefill(encoded: string): ExtractedOrder | null {
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded)));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const data = raw as Record<string, unknown>;

  const rawItems = Array.isArray(data.items) ? data.items.slice(0, MAX_ITEMS) : [];
  const items: ExtractedItem[] = [];
  for (const entry of rawItems) {
    if (typeof entry !== "object" || entry === null) continue;
    const item = entry as Record<string, unknown>;
    const name = cleanText(item.name);
    if (!name) continue;
    const quantity = cleanNumber(item.quantity);
    items.push({
      name,
      partNumber: cleanText(item.partNumber),
      vendorSKU: cleanText(item.vendorSKU),
      quantity: quantity !== null && quantity >= 1 ? Math.floor(quantity) : 1,
      price: cleanNumber(item.price),
      link: cleanUrl(item.link),
    });
  }

  const url = cleanUrl(data.url);
  // Need at least one item, or a page URL to use as a cart link.
  if (items.length === 0 && !url) return null;

  const source: ExtractionSource =
    data.source === "rules" || data.source === "llm" ? data.source : "jsonld";

  return {
    vendor: cleanText(data.vendor, 100) ?? "",
    url: url ?? "",
    orderName: cleanText(data.orderName, 200) ?? items[0]?.name ?? "",
    items,
    totalCost: computeTotalCost(items),
    source,
  };
}

export function computeTotalCost(items: ExtractedItem[]): number | null {
  if (items.length === 0 || items.some((item) => item.price === null)) {
    return null;
  }
  const total = items.reduce(
    (sum, item) => sum + (item.price ?? 0) * item.quantity,
    0,
  );
  return Math.round(total * 100) / 100;
}

// Walmart: product pages (walmart.com/ip/<slug>/<item number>) and the cart (walmart.com/cart).
//
// Product pages have no JSON-LD Product data; the generic extractor reads the meta title
// and price, and enhanceWalmart() adds the item number from the URL as the vendor SKU.
//
// Cart: each line has a quantity stepper, the product name and an /ip/ link with the item
// number. The price is read from the screen-reader text Walmart puts on each line:
// "Current price $41.78, $20.89 ea" (line total, then unit price when quantity > 1).
//
// Fixture: test/fixtures/walmart-cart.html

import type { ExtractedItem } from "../../../../shared/extracted-order";
import type { ExtractionResult } from "../types";
import { missingFields } from "../structured";
import type { VendorRule } from "./types";
import { cents, clean, parseAmount, parseQuantity } from "./util";

export function matchesWalmart(url: URL): boolean {
  return /(^|\.)walmart\.com$/.test(url.hostname);
}

/** Reads the Walmart item number from a product URL, or null on non-product pages. */
export function walmartItemId(url: URL): string | null {
  const match = url.pathname.match(/\/ip\/(?:[^/]+\/)?(\d{5,})/);
  return match?.[1] ?? null;
}

/** Fills in what the generic extractor can't get from Walmart product pages. */
export function enhanceWalmart(result: ExtractionResult, url: URL): ExtractionResult {
  const { order } = result;
  if (!order) return result;

  const itemId = walmartItemId(url);
  const items = order.items.map((item) =>
    order.items.length === 1 && itemId && !item.vendorSKU
      ? { ...item, vendorSKU: itemId }
      : item,
  );

  return {
    ...result,
    // Matches how the team has always written it in Relay.
    order: { ...order, vendor: "Walmart", items },
    missing: missingFields(items),
  };
}

function isCartPage(url: URL): boolean {
  return /^\/cart\b/i.test(url.pathname);
}

/** The smallest element around a quantity stepper that also holds the product name. */
function lineFor(stepper: Element): Element | null {
  let el: Element | null = stepper.parentElement;
  while (el && !el.querySelector('[data-testid="productName"]')) el = el.parentElement;
  return el;
}

function extractCartPage(doc: Document): ExtractedItem[] {
  const items: ExtractedItem[] = [];
  const seen = new Set<Element>();
  for (const stepper of doc.querySelectorAll('[data-testid="quantity-stepper"]')) {
    const line = lineFor(stepper);
    if (!line || seen.has(line)) continue;
    seen.add(line);

    const name = clean(line.querySelector('[data-testid="productName"]')?.textContent);
    if (!name) continue;

    const label = stepper.querySelector("button[aria-label]")?.getAttribute("aria-label") ?? "";
    const quantity = parseQuantity(label.match(/Current Quantity (\d+)/i)?.[1] ?? stepper.textContent);

    const priceText = clean(line.textContent).match(/Current price \$([\d,]+(?:\.\d+)?)(?:,\s*\$([\d,]+(?:\.\d+)?) ea)?/i);
    const lineTotal = parseAmount(priceText?.[1]);
    const each = parseAmount(priceText?.[2]);
    const price = each ?? (lineTotal === null ? null : cents(lineTotal / quantity));

    const href = line.querySelector<HTMLAnchorElement>('a[href*="/ip/"]')?.href;
    const itemId = href ? walmartItemId(new URL(href)) : null;

    items.push({
      name,
      partNumber: null,
      vendorSKU: itemId,
      quantity,
      price,
      link: itemId ? `https://www.walmart.com/ip/${itemId}` : href ?? null,
    });
  }
  return items;
}

/** Cart rule. On product pages it returns nothing, so the generic extractor + enhanceWalmart run. */
export const walmartRule: VendorRule = {
  name: "Walmart",
  matches: matchesWalmart,
  extract: (doc, url) => (isCartPage(url) ? extractCartPage(doc) : []),
};

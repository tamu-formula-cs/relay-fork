// Home Depot: product pages (homedepot.com/p/<slug>-<model>/<Internet #>) and the cart.
//
// Part number = model number, vendor SKU = Internet #, on both pages.
//
// Product page: JSON-LD Product has the name, unit price, model and Internet # (as
// productID). The generic extractor would put the Internet # in part number and the store
// SKU in vendor SKU, so this rule maps them itself and reads the quantity picker.
//
// Cart: each line is a "cart-item:CartItem" component with the brand and product name,
// a quantity box and a price. The bold price is the line total (quantity x unit, after
// discounts), so the unit price is the total divided by the quantity.
//
// Home Depot's model number is the last part of the product URL slug
// (/p/Kwikset-...-400CV514SMT6AK3/316628924) and the number after it is the Internet #.
//
// Fixtures: test/fixtures/homedepot-product.html, test/fixtures/homedepot-cart.html

import type { ExtractedItem } from "../../../../shared/extracted-order";
import { extractStructured } from "../structured";
import type { VendorRule } from "./types";
import { cents, clean, parseAmount, parseQuantity } from "./util";

/** Model number and Internet # from a product URL. */
export function homeDepotIds(url: URL): { model: string | null; internetNumber: string | null } {
  const match = url.pathname.match(/\/p\/(?:([^/]+)\/)?(\d{6,})/);
  const slug = match?.[1] ?? "";
  const last = slug.split("-").pop() ?? "";
  // Model numbers contain a digit and are usually upper case; plain words aren't models.
  const model = /\d/.test(last) && last === last.toUpperCase() ? last : null;
  return { model, internetNumber: match?.[2] ?? null };
}

/** The JSON-LD Product node, for the fields the generic extractor doesn't keep (model, productID). */
function jsonLdProduct(doc: Document): Record<string, unknown> | null {
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data: unknown = JSON.parse(script.textContent ?? "");
      if (data && typeof data === "object" && (data as Record<string, unknown>)["@type"] === "Product") {
        return data as Record<string, unknown>;
      }
    } catch {
      // Skip invalid blocks.
    }
  }
  return null;
}

function extractProductPage(doc: Document, url: URL): ExtractedItem[] {
  const ids = homeDepotIds(url);
  if (!ids.internetNumber) return []; // not a product page

  const base = extractStructured(doc, url.href).order?.items[0];
  const product = jsonLdProduct(doc);
  const model = clean(String(product?.model ?? "")) || ids.model;
  const internetNumber = clean(String(product?.productID ?? "")) || ids.internetNumber;
  // JSON-LD names end with the model number ("... (1-Pack) 562702"); the cart doesn't.
  const rawName = base?.name ?? clean(doc.querySelector("h1")?.textContent);
  const name = model && rawName.endsWith(` ${model}`) ? rawName.slice(0, -model.length - 1) : rawName;
  if (!name) return [];

  return [
    {
      name,
      partNumber: model || null,
      vendorSKU: internetNumber,
      quantity: parseQuantity(doc.querySelector<HTMLInputElement>('[data-testid="quantity-picker"] input')?.value),
      price: base?.price ?? null,
      link: url.origin + url.pathname,
    },
  ];
}

function isCartPage(url: URL): boolean {
  return /^\/cart\b/i.test(url.pathname);
}

function extractCartPage(doc: Document): ExtractedItem[] {
  const items: ExtractedItem[] = [];
  for (const line of doc.querySelectorAll('[data-component^="cart-item:CartItem:"]')) {
    const summary = line.querySelector('[data-component^="cart-item:ProductSummary"]');
    const link = (summary ?? line).querySelector<HTMLAnchorElement>('a[href*="/p/"]');
    if (!link) continue;

    // The summary's first two text blocks are the brand and the product name.
    const texts = [...(summary ?? line).querySelectorAll("div")]
      .filter((div) => div.children.length === 0)
      .map((div) => clean(div.textContent))
      .filter(Boolean);
    const name = clean(`${texts[0] ?? ""} ${texts[1] ?? ""}`) || clean(link.textContent);
    if (!name) continue;

    const quantity = parseQuantity(
      line.querySelector<HTMLInputElement>('[data-component^="cart-item:CartItemQuantity"] input')?.value,
    );
    const priceBlock = line.querySelector('[data-component^="price:Price"]');
    const total = parseAmount(priceBlock?.querySelector(".sui-font-bold")?.textContent);

    const { model, internetNumber } = homeDepotIds(new URL(link.href));
    items.push({
      name,
      partNumber: model,
      vendorSKU: internetNumber,
      quantity,
      price: total === null ? null : cents(total / quantity),
      link: link.href.split("?")[0] ?? link.href,
    });
  }
  return items;
}

export const homeDepotRule: VendorRule = {
  name: "Home Depot",
  matches: (url) => /(^|\.)homedepot\.com$/i.test(url.hostname),
  extract: (doc, url) => (isCartPage(url) ? extractCartPage(doc) : extractProductPage(doc, url)),
};

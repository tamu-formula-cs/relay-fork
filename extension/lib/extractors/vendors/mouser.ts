// Mouser: product pages (mouser.com/ProductDetail/<manufacturer>/<part>?qs=...) and the
// cart (mouser.com/Cart/).
//
// Mouser publishes JSON-LD Product data (sku = Mouser #, mpn = Mfr. #, offers = 1-unit
// price), so the generic extractor already finds the item. This rule adds what it can't see:
//   - quantity: what's typed in the "Quantity" box (#BuyQty), or picked from the price table.
//   - price: Mouser's price breaks, so 10 units use the 10+ unit price, not the 1-unit price.
//   - name: the product description instead of "Brand PartNumber".
//
// Cart: each line is a tr.grid-row with the Mouser # and Mfr. # as data attributes, a
// Description cell, an editable quantity box and a Unit Price cell. The unit price is
// Mouser's price break for the saved quantity: after changing a quantity, click Update in
// the cart before opening the extension, or the price will be for the old quantity.
//
// Fixtures: test/fixtures/mouser-product.html, test/fixtures/mouser-cart.html

import type { ExtractedItem } from "../../../../shared/extracted-order";
import { extractStructured } from "../structured";
import type { VendorRule } from "./types";
import { ownText, parseQuantity } from "./util";

function clean(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

function parseNumber(text: string | null | undefined): number | null {
  const match = clean(text).replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

export interface PriceBreak {
  /** Minimum quantity for this price. */
  quantity: number;
  /** Unit price in USD. */
  price: number;
}

/** Reads the "Pricing (USD)" table. Rows without a price (e.g. "Quote") are skipped. */
export function mouserPriceBreaks(doc: Document): PriceBreak[] {
  const breaks: PriceBreak[] = [];
  for (const row of doc.querySelectorAll('[data-testid="PricingTablePriceBreakRow"]')) {
    const quantity = parseNumber(row.querySelector("th")?.textContent);
    // First cell is the unit price, the second the extended price.
    const price = parseNumber(row.querySelector("td")?.textContent);
    if (quantity !== null && quantity >= 1 && price !== null) breaks.push({ quantity, price });
  }
  return breaks.sort((a, b) => a.quantity - b.quantity);
}

/** Unit price for a quantity: the highest price break at or below it. */
export function priceForQuantity(breaks: PriceBreak[], quantity: number): number | null {
  let price: number | null = null;
  for (const priceBreak of breaks) {
    if (priceBreak.quantity <= quantity) price = priceBreak.price;
  }
  return price ?? breaks[0]?.price ?? null;
}

function isProductPage(url: URL): boolean {
  return /\/ProductDetail\//i.test(url.pathname);
}

function extractProductPage(doc: Document, url: URL): ExtractedItem[] {
  if (!isProductPage(url)) return [];

  const base = extractStructured(doc, url.href).order?.items[0];
  const mouserNumber =
    clean(doc.querySelector("#spnMouserPartNumFormattedForProdInfo")?.textContent) || base?.vendorSKU || null;
  const mfrNumber =
    clean(doc.querySelector("#spnManufacturerPartNumber")?.textContent) || base?.partNumber || null;
  const description = clean(doc.querySelector("#spnDescription")?.textContent);
  const name = description && mfrNumber ? `${mfrNumber} ${description}` : description || base?.name || mfrNumber;
  if (!name) return [];

  const typed = Number.parseInt(clean(doc.querySelector<HTMLInputElement>("#BuyQty")?.value), 10);
  const quantity = Number.isFinite(typed) && typed >= 1 ? typed : 1;
  const price = priceForQuantity(mouserPriceBreaks(doc), quantity) ?? base?.price ?? null;

  return [
    {
      name,
      partNumber: mfrNumber,
      vendorSKU: mouserNumber,
      quantity,
      price,
      link: url.href,
    },
  ];
}

function isCartPage(url: URL): boolean {
  return /^\/(?:[a-z]{2}\/)?Cart\b/i.test(url.pathname);
}

function extractCartPage(doc: Document): ExtractedItem[] {
  const items: ExtractedItem[] = [];
  for (const row of doc.querySelectorAll<HTMLElement>("tr.grid-row[data-partnumber]")) {
    const mouserNumber = clean(row.dataset.partnumber);
    const productLink = row.querySelector<HTMLAnchorElement>('a[href*="/ProductDetail/"]');
    const mfrNumber =
      clean(row.querySelector<HTMLInputElement>('input[id^="hiddenManufacturerPartNumber_"]')?.value) ||
      clean(row.dataset.mfrpartnumber).toUpperCase() ||
      null;
    // The description cell also holds "RoHS Compliant" and a QuickView button; keep its own text.
    const description = ownText(row.querySelector("td.col-desc .col-sm-12"));
    if (!mouserNumber && !mfrNumber) continue;

    items.push({
      name: [mfrNumber, description].filter(Boolean).join(" ") || mouserNumber,
      partNumber: mfrNumber,
      vendorSKU: mouserNumber || null,
      quantity: parseQuantity(row.querySelector<HTMLInputElement>("input.jsQuantityInput")?.value),
      price: parseNumber(row.querySelector("td.col-unitprice")?.textContent?.split(":").pop()),
      link: productLink?.href ?? `https://www.mouser.com/c/?q=${encodeURIComponent(mouserNumber || mfrNumber || "")}`,
    });
  }
  return items;
}

export const mouserRule: VendorRule = {
  name: "Mouser",
  matches: (url) => /(^|\.)mouser\.com$/i.test(url.hostname),
  extract: (doc, url) => (isCartPage(url) ? extractCartPage(doc) : extractProductPage(doc, url)),
};

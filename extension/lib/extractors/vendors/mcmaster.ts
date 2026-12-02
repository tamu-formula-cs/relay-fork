// McMaster-Carr: product pages (mcmaster.com/4690A611/) and the order/cart page (mcmaster.com/orders/).
//
// McMaster's catalog number is both the part number and the vendor SKU: there is
// usually no separate manufacturer part number, and it's what the team orders by.
//
// Product pages use CSS-module class names with build hashes (e.g. "_price_1y02s_5")
// that change whenever McMaster redeploys, so we match on the stable prefix
// ([class*="_price_"]). The order page uses plain class names.
//
// Fixtures: test/fixtures/mcmaster-product.html, test/fixtures/mcmaster-cart.html

import type { ExtractedItem } from "../../../../shared/extracted-order";
import type { VendorRule } from "./types";

/** McMaster part numbers look like 4690A611, 91251A540, 9369T941. */
const PART_NUMBER = /^\d{2,6}[A-Z]\d{1,6}$/i;

function clean(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

/** First dollar amount in a string: "$9.92 per pack of 25" -> 9.92. */
function parseDollars(text: string | null | undefined): number | null {
  const match = clean(text).replace(/,/g, "").match(/\$\s*(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : null;
}

function parseQuantity(value: string | null | undefined): number {
  const n = Number.parseInt(clean(value), 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

function productLink(partNumber: string): string {
  return `https://www.mcmaster.com/${partNumber}/`;
}

/** Joins a title and its detail line: "Sanding Roll" + "for Rough Finish, 1/4" ..." */
function joinName(title: string, detail: string): string {
  return detail ? `${title}, ${detail}` : title;
}

function isOrderPage(url: URL): boolean {
  return /^\/orders\/?$/i.test(url.pathname);
}

/** Each line on the order page becomes one item. Empty "add a line" rows are skipped. */
function extractOrderPage(doc: Document): ExtractedItem[] {
  const items: ExtractedItem[] = [];
  for (const line of doc.querySelectorAll<HTMLElement>(".order-pad-line")) {
    const partInput = line.querySelector<HTMLInputElement>(".line-part-number-input");
    const partNumber = clean(partInput?.value);
    if (!PART_NUMBER.test(partNumber)) continue;

    const info = line.querySelector(".line-item-info");
    // ":scope >" skips the "title-text" labels on spec choices like "Grit".
    const title = clean(info?.querySelector(":scope > .title-text")?.textContent);
    // The print description includes the chosen spec, e.g. "..., 60 Grit".
    const detail = clean(
      info?.querySelector(".description-print--view")?.textContent ??
        info?.querySelector(".details-web--view")?.textContent,
    );

    const quantity = parseQuantity(line.querySelector<HTMLInputElement>(".line-quantity-input")?.value);
    const price = parseDollars(line.querySelector(".line-unit-price")?.textContent);

    items.push({
      name: joinName(title || partNumber, detail),
      partNumber,
      vendorSKU: partNumber,
      quantity,
      price,
      link: productLink(partNumber),
    });
  }
  return items;
}

/** A single product page. Returns [] for catalog/category pages with many parts. */
function extractProductPage(doc: Document, url: URL): ExtractedItem[] {
  const partNumber =
    clean(doc.querySelector('[class*="_productDetailPartNumber_"]')?.textContent) ||
    clean(url.pathname.replace(/\//g, ""));
  if (!PART_NUMBER.test(partNumber)) return [];

  const title = clean(doc.querySelector('h1[class*="_productDetailHeaderPrimary_"]')?.textContent);
  if (!title) return [];
  const detail = clean(doc.querySelector('[class*="_productDetailHeaderSecondary_"]')?.textContent);

  return [
    {
      name: joinName(title, detail),
      partNumber,
      vendorSKU: partNumber,
      quantity: parseQuantity(doc.querySelector<HTMLInputElement>('input[class*="_quantityInput_"]')?.value),
      price: parseDollars(doc.querySelector('[class*="_price_"]')?.textContent),
      link: productLink(partNumber),
    },
  ];
}

export const mcmasterRule: VendorRule = {
  name: "McMaster-Carr",
  matches: (url) => /(^|\.)mcmaster\.com$/i.test(url.hostname),
  extract: (doc, url) => (isOrderPage(url) ? extractOrderPage(doc) : extractProductPage(doc, url)),
};

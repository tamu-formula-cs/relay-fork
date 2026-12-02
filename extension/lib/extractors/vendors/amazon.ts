// Amazon: product pages (amazon.com/<slug>/dp/<ASIN>, amazon.com/gp/product/<ASIN>)
// and the cart (amazon.com/gp/cart/view.html, amazon.com/cart).
//
// Amazon pages carry no JSON-LD Product data, so everything is read from the page.
// Selectors come from the first version of the extension (feature/extension-tobi);
// Amazon serves several price layouts, so the price selectors are tried in order.
//
// The ASIN is Amazon's own item id, so it is the vendor SKU. The manufacturer part
// number, when the listing has one, is in the product details table.
//
// The cart keeps each line's ASIN, title, unit price and quantity as data-* attributes on
// the row; the quantity stepper shows what the user changed it to before Amazon saves it.
// The cart has no manufacturer part numbers, so those stay empty.
//
// Fixtures: test/fixtures/amazon-product.html, test/fixtures/amazon-cart.html

import type { ExtractedItem } from "../../../../shared/extracted-order";
import type { VendorRule } from "./types";
import { parseAmount, parseQuantity } from "./util";

const ASIN = /^[A-Z0-9]{10}$/;

const PRICE_SELECTORS = [
  "#corePrice_feature_div .a-offscreen",
  "#corePriceDisplay_desktop_feature_div .a-offscreen",
  "#apex_desktop .a-price .a-offscreen",
  "#priceblock_ourprice",
  "#priceblock_dealprice",
  "#price_inside_buybox",
];

/** Product details labels that hold a manufacturer part number, best first. */
const PART_NUMBER_LABELS = ["manufacturer part number", "part number", "item model number", "model number"];

function clean(text: string | null | undefined): string {
  // Amazon pads labels with invisible direction marks (U+200E/U+200F).
  return (text ?? "").replace(/[‎‏]/g, "").replace(/\s+/g, " ").trim();
}

function parseDollars(text: string | null | undefined): number | null {
  const match = clean(text).replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

/** Reads the ASIN from /dp/<ASIN> or /gp/product/<ASIN> URLs. */
export function amazonAsin(url: URL): string | null {
  const match = url.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?]|$)/i);
  return match?.[1]?.toUpperCase() ?? null;
}

/**
 * Finds a value in the product details section by its label. Amazon uses either a table
 * (th/td rows) or a bullet list ("Item model number : ABC-123").
 */
function detailValue(doc: Document, labels: string[]): string | null {
  const pairs: [string, string][] = [];
  for (const row of doc.querySelectorAll("#productDetails_feature_div tr, #prodDetails tr, [id^='productDetails_'] tr")) {
    pairs.push([clean(row.querySelector("th")?.textContent), clean(row.querySelector("td")?.textContent)]);
  }
  for (const li of doc.querySelectorAll("#detailBullets_feature_div li")) {
    const spans = li.querySelectorAll(".a-list-item > span");
    if (spans.length >= 2) pairs.push([clean(spans[0]?.textContent), clean(spans[1]?.textContent)]);
  }
  for (const label of labels) {
    const hit = pairs.find(([key, value]) => value && key.replace(/:$/, "").trim().toLowerCase() === label);
    if (hit) return hit[1];
  }
  return null;
}

function extractProductPage(doc: Document, url: URL): ExtractedItem[] {
  const name = clean(doc.querySelector("#productTitle")?.textContent);
  if (!name) return [];

  const formAsin = clean(doc.querySelector<HTMLInputElement>("input#ASIN")?.value);
  const asin = amazonAsin(url) ?? (ASIN.test(formAsin) ? formAsin : null);

  let price: number | null = null;
  for (const selector of PRICE_SELECTORS) {
    price = parseDollars(doc.querySelector(selector)?.textContent);
    if (price !== null) break;
  }

  const quantityValue = Number.parseInt(
    doc.querySelector<HTMLSelectElement | HTMLInputElement>("#quantity")?.value ?? "",
    10,
  );

  return [
    {
      name,
      partNumber: detailValue(doc, PART_NUMBER_LABELS),
      vendorSKU: asin,
      quantity: Number.isFinite(quantityValue) && quantityValue >= 1 ? quantityValue : 1,
      price,
      // Canonical short link instead of the long tracking URL.
      link: asin ? `https://www.amazon.com/dp/${asin}` : url.href,
    },
  ];
}

function isCartPage(url: URL): boolean {
  return /^\/(gp\/cart\/|cart\b)/i.test(url.pathname);
}

/** Active cart lines only; "Saved for later" rows have a different data-itemtype. */
function extractCartPage(doc: Document): ExtractedItem[] {
  const items: ExtractedItem[] = [];
  for (const row of doc.querySelectorAll<HTMLElement>('.sc-list-item[data-asin][data-itemtype="active"]')) {
    const asin = clean(row.dataset.asin).toUpperCase();
    const name =
      clean(row.dataset.producttitle) || clean(row.querySelector(".sc-product-title")?.textContent);
    if (!name || !ASIN.test(asin)) continue;

    const stepper = row.querySelector('[data-a-selector="inner-value"]')?.textContent;
    const quantity = parseQuantity(stepper || row.dataset.quantity);
    items.push({
      name,
      partNumber: null,
      vendorSKU: asin,
      quantity,
      price: parseAmount(row.dataset.price),
      link: `https://www.amazon.com/dp/${asin}`,
    });
  }
  return items;
}

export const amazonRule: VendorRule = {
  name: "Amazon",
  matches: (url) => /(^|\.)amazon\.com$/i.test(url.hostname),
  extract: (doc, url) => (isCartPage(url) ? extractCartPage(doc) : extractProductPage(doc, url)),
};

// DigiKey: product pages (digikey.com/en/products/detail/<manufacturer>/<mfr-part-number>/<id>)
// and the cart (digikey.com/ordering/shoppingcart).
//
// Part number = manufacturer product number (what the team orders by); vendor SKU =
// DigiKey part number (e.g. 1470-HPT5K0TS400-ND).
//
// Product page: the "Product Attributes" table at the top has labelled rows (DigiKey Part
// Number, Manufacturer Product Number, Description). The price table shows the unit price
// for the quantity typed in the Quantity box, so both are read together. JSON-LD and the
// URL are fallbacks.
//
// Cart: each line is a set of form fields named Details[N].* (part numbers, description,
// unit price) plus the editable quantity box.
//
// Fixtures: test/fixtures/digikey-product.html, test/fixtures/digikey-cart.html

import type { ExtractedItem } from "../../../../shared/extracted-order";
import { extractStructured } from "../structured";
import type { VendorRule } from "./types";
import { clean, parseAmount, parseQuantity } from "./util";

/** Reads the manufacturer part number from a DigiKey product URL. */
export function digikeyUrlPartNumber(url: URL): string | null {
  const match = url.pathname.match(/\/products\/detail\/[^/]+\/([^/]+)\/\d+/i);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/** Value of a labelled row in the product info table, e.g. "Description". */
function infoValue(doc: Document, label: string): string | null {
  for (const row of doc.querySelectorAll('[data-testid="product-info"] tr, #product-overview tr')) {
    const cells = row.querySelectorAll("td, th");
    if (cells.length >= 2 && clean(cells[0]?.textContent).toLowerCase() === label.toLowerCase()) {
      return clean(cells[1]?.textContent) || null;
    }
  }
  return null;
}

/** Unit price for the typed quantity: the first row of the price table (columns: packaging, qty, unit, ext). */
function selectedUnitPrice(doc: Document): number | null {
  const row = doc.querySelector('[data-testid="pricing-option-table-row"]');
  return parseAmount(row?.querySelectorAll("td")[2]?.textContent);
}

function extractProductPage(doc: Document, url: URL): ExtractedItem[] {
  const urlPartNumber = digikeyUrlPartNumber(url);
  if (!urlPartNumber) return []; // search/category pages: let the generic extractor try

  const base = extractStructured(doc, url.href).order?.items[0];
  const mfrNumber =
    infoValue(doc, "Manufacturer Product Number") ??
    (clean(doc.querySelector('[data-testid="mfr-number"]')?.textContent) || null) ??
    // JSON-LD mpn, unless the generic extractor fell back to the DigiKey number.
    (base?.partNumber && base.partNumber !== base.vendorSKU ? base.partNumber : null) ??
    urlPartNumber;
  const digikeyNumber = infoValue(doc, "DigiKey Part Number") ?? base?.vendorSKU ?? null;
  const description = infoValue(doc, "Description");

  return [
    {
      name: description ? `${mfrNumber} ${description}` : base?.name || mfrNumber,
      partNumber: mfrNumber,
      vendorSKU: digikeyNumber,
      quantity: parseQuantity(doc.querySelector<HTMLInputElement>("#quantity-input")?.value),
      price: selectedUnitPrice(doc) ?? base?.price ?? null,
      link: url.origin + url.pathname,
    },
  ];
}

function isCartPage(url: URL): boolean {
  return /\/ordering\/shoppingcart/i.test(url.pathname);
}

function extractCartPage(doc: Document): ExtractedItem[] {
  const field = (n: number, name: string) =>
    clean(doc.querySelector<HTMLInputElement>(`#Details_${n}__${name}`)?.value);

  const items: ExtractedItem[] = [];
  for (let n = 0; doc.getElementById(`Details_${n}__PartNumber`); n++) {
    const digikeyNumber = field(n, "PartNumber");
    const mfrNumber = field(n, "ManufacturerPartNumber");
    const description = field(n, "Description");
    if (!digikeyNumber && !mfrNumber) continue;

    // The visible box holds what the user typed; the hidden field is the saved value.
    const quantityBox = doc.querySelector<HTMLInputElement>(`input.part-quantity[name="Details[${n}].Quantity"]`);
    const partId = field(n, "PartId");
    const link =
      (partId &&
        [...doc.querySelectorAll<HTMLAnchorElement>('a[href*="/products/detail/"]')]
          .map((a) => a.href)
          .find((href) => href.split("?")[0]?.endsWith(`/${partId}`))) ||
      `https://www.digikey.com/en/products/result?keywords=${encodeURIComponent(digikeyNumber || mfrNumber)}`;

    items.push({
      name: [mfrNumber, description].filter(Boolean).join(" ") || digikeyNumber,
      partNumber: mfrNumber || null,
      vendorSKU: digikeyNumber || null,
      quantity: parseQuantity(quantityBox?.value || field(n, "Quantity")),
      price: parseAmount(field(n, "UnitPrice")),
      link,
    });
  }
  return items;
}

export const digikeyRule: VendorRule = {
  name: "DigiKey",
  matches: (url) => /(^|\.)digikey\.com$/i.test(url.hostname),
  extract: (doc, url) => (isCartPage(url) ? extractCartPage(doc) : extractProductPage(doc, url)),
};

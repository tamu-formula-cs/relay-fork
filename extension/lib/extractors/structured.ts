// Generic extractor: reads JSON-LD Product data and og:/product: meta tags.
// Works on any shop that publishes structured data, with no per-vendor code.

import {
  computeTotalCost,
  type ExtractedItem,
} from "../../../shared/extracted-order";
import type { ExtractionResult } from "./types";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.replace(/\s+/g, " ").trim();
    return trimmed === "" ? null : trimmed;
  }
  if (typeof value === "number") return String(value);
  if (isObject(value)) return text(value.name ?? value["@value"]);
  if (Array.isArray(value)) return text(value[0]);
  return null;
}

function parsePrice(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  // Handles "$1,234.56", "1234.56", "1.234,56" is not expected on US vendor sites.
  const match = value.replace(/,/g, "").match(/\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function hasType(node: JsonObject, type: string): boolean {
  const t = node["@type"];
  const types = Array.isArray(t) ? t : [t];
  return types.some(
    (value) =>
      typeof value === "string" &&
      (value === type || value.endsWith(`/${type}`)),
  );
}

/** Walks a JSON-LD value and collects every Product node, including ones inside @graph or nested objects. */
function collectProducts(value: unknown, out: JsonObject[], depth = 0): void {
  if (depth > 8) return;
  if (Array.isArray(value)) {
    for (const entry of value) collectProducts(entry, out, depth + 1);
    return;
  }
  if (!isObject(value)) return;
  if (hasType(value, "Product") || hasType(value, "ProductGroup")) {
    out.push(value);
    return;
  }
  for (const child of Object.values(value)) {
    if (typeof child === "object") collectProducts(child, out, depth + 1);
  }
}

function readJsonLdProducts(doc: Document): JsonObject[] {
  const products: JsonObject[] = [];
  const scripts = doc.querySelectorAll<HTMLScriptElement>(
    'script[type="application/ld+json"]',
  );
  for (const script of scripts) {
    try {
      collectProducts(JSON.parse(script.textContent ?? ""), products);
    } catch {
      // Some sites ship invalid JSON-LD; skip it and keep going.
    }
  }
  return products;
}

/** Picks a unit price from offers, which can be an Offer, an AggregateOffer, or an array of either. */
function offerPrice(offers: unknown): number | null {
  const list = Array.isArray(offers) ? offers : [offers];
  for (const offer of list) {
    if (!isObject(offer)) continue;
    const price =
      parsePrice(offer.price) ??
      parsePrice(offer.lowPrice) ??
      (isObject(offer.priceSpecification)
        ? parsePrice(offer.priceSpecification.price)
        : null);
    if (price !== null) return price;
  }
  return null;
}

function productToItem(product: JsonObject, pageUrl: string): ExtractedItem {
  const sku = text(product.sku);
  const partNumber = text(product.mpn) ?? text(product.productID) ?? sku;
  // A ProductGroup (product with variants) keeps its prices on hasVariant.
  const variants = Array.isArray(product.hasVariant) ? product.hasVariant : [];
  const price =
    offerPrice(product.offers) ??
    variants
      .filter(isObject)
      .map((variant) => offerPrice(variant.offers))
      .find((p) => p !== null) ??
    null;
  return {
    name: text(product.name) ?? "",
    partNumber,
    vendorSKU: sku,
    quantity: 1,
    price,
    link: text(product.url) ?? pageUrl,
  };
}

function meta(doc: Document, ...keys: string[]): string | null {
  for (const key of keys) {
    const el = doc.querySelector<HTMLMetaElement>(
      `meta[property="${key}"], meta[name="${key}"], meta[itemprop="${key}"]`,
    );
    const value = text(el?.content);
    if (value) return value;
  }
  return null;
}

/**
 * Reads schema.org microdata: any element with itemprop="..." (not just <meta>).
 * Some shops mark up the visible price this way, e.g. <span itemprop="price">$21.96</span>.
 */
function microdata(doc: Document, prop: string): string | null {
  for (const el of doc.querySelectorAll<HTMLElement>(`[itemprop="${prop}"]`)) {
    const value =
      text(el.getAttribute("content")) ??
      text(el.getAttribute("value")) ??
      text(el.textContent);
    if (value) return value;
  }
  return null;
}

/** Lists the fields that are empty on any item, for the popup's "What was found" section. */
export function missingFields(items: ExtractedItem[]): string[] {
  const missing: string[] = [];
  if (items.some((item) => item.price === null)) missing.push("price");
  if (items.some((item) => item.partNumber === null)) missing.push("partNumber");
  if (items.some((item) => item.vendorSKU === null)) missing.push("vendorSKU");
  return missing;
}

/** Turns "www.homedepot.com" into "homedepot.com" as a last-resort vendor name. */
function vendorFromHost(host: string): string {
  return host.replace(/^www\./, "");
}

export function extractStructured(doc: Document, pageUrl: string): ExtractionResult {
  const products = readJsonLdProducts(doc);
  const jsonLdItems = products
    .map((product) => productToItem(product, pageUrl))
    .filter((item) => item.name !== "");

  const metaName = meta(doc, "og:title", "twitter:title");
  const metaPrice = parsePrice(
    meta(doc, "product:price:amount", "og:price:amount", "price"),
  );
  const metaFound = metaName !== null || metaPrice !== null;

  const microPrice = parsePrice(microdata(doc, "price"));
  const microSku = microdata(doc, "sku");
  const microMpn = microdata(doc, "mpn") ?? microdata(doc, "model");
  const microdataFound = microPrice !== null || microSku !== null || microMpn !== null;
  const fallbackPrice = metaPrice ?? microPrice;

  let items: ExtractedItem[] = [];
  if (jsonLdItems.length > 0) {
    // Product pages sometimes repeat the same product in several JSON-LD blocks.
    const seen = new Set<string>();
    items = jsonLdItems.filter((item) => {
      const key = `${item.name}|${item.vendorSKU ?? ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    // Fill a missing price from meta tags or microdata when there's a single product.
    const [only] = items;
    if (items.length === 1 && only && only.price === null && fallbackPrice !== null) {
      items = [{ ...only, price: fallbackPrice }];
    }
  } else if (metaName) {
    items = [
      {
        name: metaName,
        partNumber: microMpn ?? microSku,
        vendorSKU: microSku,
        quantity: 1,
        price: fallbackPrice,
        link: meta(doc, "og:url") ?? pageUrl,
      },
    ];
  }

  const found = {
    vendorRule: null,
    jsonLdProduct: jsonLdItems.length > 0,
    metaTags: metaFound,
    microdata: microdataFound,
  };

  if (items.length === 0) {
    return { order: null, found, missing: ["items"] };
  }

  const vendor =
    meta(doc, "og:site_name", "application-name") ??
    vendorFromHost(new URL(pageUrl).hostname);

  const missing = missingFields(items);

  return {
    order: {
      vendor,
      url: pageUrl,
      orderName: items.length === 1 && items[0] ? items[0].name : `${vendor} order`,
      items,
      totalCost: computeTotalCost(items),
      source: "jsonld",
    },
    found,
    missing,
  };
}

// Extractor pipeline. Runs inside the vendor page (see entrypoints/extract.ts).
// Order of tiers from the plan:
//   1. vendor rules (McMaster-Carr, Amazon, DigiKey, Mouser, Walmart, Home Depot) <- vendors/*.ts
//   2. structured data (JSON-LD, microdata, meta tags)   <- structured.ts
//   3. AI fallback with the user's own OpenAI key       <- ../llm.ts (run from the popup)
// Small vendor fixes (like Walmart's item number) run after tier 2.

import { computeTotalCost, type ExtractedItem } from "../../../shared/extracted-order";
import { extractStructured, missingFields } from "./structured";
import type { ExtractionResult } from "./types";
import { amazonRule } from "./vendors/amazon";
import { digikeyRule } from "./vendors/digikey";
import { homeDepotRule } from "./vendors/homedepot";
import { mcmasterRule } from "./vendors/mcmaster";
import { mouserRule } from "./vendors/mouser";
import type { VendorRule } from "./vendors/types";
import { enhanceWalmart, matchesWalmart, walmartRule } from "./vendors/walmart";

/** Tier 1 rules, checked in order. Add new vendors here. */
export const VENDOR_RULES: VendorRule[] = [
  mcmasterRule,
  amazonRule,
  digikeyRule,
  mouserRule,
  walmartRule,
  homeDepotRule,
];

/**
 * Confidence check: every item has a name, a price and a quantity.
 * When this passes, later tiers (the LLM fallback) can be skipped.
 */
export function isComplete(items: ExtractedItem[]): boolean {
  return (
    items.length > 0 &&
    items.every((item) => item.name.trim() !== "" && item.price !== null && item.quantity >= 1)
  );
}

function fromVendorRule(rule: VendorRule, doc: Document, url: URL): ExtractionResult | null {
  let items: ExtractedItem[];
  try {
    items = rule.extract(doc, url).filter((item) => item.name.trim() !== "");
  } catch (error) {
    // A broken selector shouldn't take down the whole pipeline; fall back to tier 2.
    console.warn(`[Relay] ${rule.name} rule failed:`, error);
    return null;
  }
  if (items.length === 0) return null;

  return {
    order: {
      vendor: rule.name,
      url: url.href,
      orderName: items.length === 1 && items[0] ? items[0].name : `${rule.name} order`,
      items,
      totalCost: computeTotalCost(items),
      source: "rules",
    },
    found: { vendorRule: rule.name, jsonLdProduct: false, metaTags: false, microdata: false },
    missing: missingFields(items),
  };
}

export function runExtractors(doc: Document, pageUrl: string): ExtractionResult {
  const url = new URL(pageUrl);

  const rule = VENDOR_RULES.find((candidate) => candidate.matches(url));
  if (rule) {
    const result = fromVendorRule(rule, doc, url);
    if (result) return result;
  }

  let result = extractStructured(doc, pageUrl);
  if (rule && result.order) {
    // The rule didn't recognise the page, but we still know who the vendor is.
    result = { ...result, order: { ...result.order, vendor: rule.name } };
  }
  if (matchesWalmart(url)) result = enhanceWalmart(result, url);
  return result;
}

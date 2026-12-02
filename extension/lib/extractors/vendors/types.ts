import type { ExtractedItem } from "../../../../shared/extracted-order";

/**
 * A hand-written extractor for one vendor's product and cart pages (tier 1 in the plan).
 * Each rule lives in its own file next to this one and is listed in ../index.ts.
 */
export interface VendorRule {
  /** Vendor name as the team writes it in Relay, e.g. "McMaster-Carr". */
  name: string;
  /** True when this rule should handle the page. */
  matches(url: URL): boolean;
  /**
   * Reads items from the page. Return an empty array when the page isn't one the
   * rule understands (e.g. a search page); the pipeline then falls back to tier 2.
   */
  extract(doc: Document, url: URL): ExtractedItem[];
}

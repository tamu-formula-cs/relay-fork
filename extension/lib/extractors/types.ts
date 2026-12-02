import type { ExtractedOrder } from "../../../shared/extracted-order";

/** What one run of the extractor pipeline reports back to the popup. */
export interface ExtractionResult {
  /** null when nothing usable was found on the page. */
  order: ExtractedOrder | null;
  /** Which methods found something, shown in the popup to help decide which vendors need their own rules. */
  found: {
    /** Name of the vendor rule that produced the result, or null if none did. */
    vendorRule: string | null;
    jsonLdProduct: boolean;
    metaTags: boolean;
    microdata: boolean;
  };
  /** Fields the extractor could not fill in. */
  missing: string[];
}

/** Message the popup sends to the background worker. */
export interface ExtractRequest {
  type: "extract";
}

export type ExtractResponse =
  | { ok: true; result: ExtractionResult }
  | { ok: false; error: string };

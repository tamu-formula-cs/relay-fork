// Hand-written page snippets modelled on Amazon's and DigiKey's markup.
// Replace with saved live pages in test/fixtures/ once we have them.

import { describe, expect, it } from "vitest";
import { runExtractors } from "@/lib/extractors";
import { amazonAsin, amazonRule } from "@/lib/extractors/vendors/amazon";
import { digikeyRule, digikeyUrlPartNumber } from "@/lib/extractors/vendors/digikey";
import { docFrom } from "./helpers";

const AMAZON_URL =
  "https://www.amazon.com/Anderson-Powerpole-Connectors/dp/B07Q2Y5P7Z/ref=sr_1_3?keywords=powerpole";

const AMAZON_PAGE = `
  <span id="productTitle">  Anderson Powerpole Connectors, 45 Amp, 10 Pairs  </span>
  <div id="corePrice_feature_div"><span class="a-price"><span class="a-offscreen">$1,024.99</span></span></div>
  <select id="quantity"><option value="1">1</option><option value="3" selected>3</option></select>
  <div id="detailBullets_feature_div"><ul>
    <li><span class="a-list-item"><span>Item model number &#x200F; : &#x200E;</span><span>PP45-10</span></span></li>
  </ul></div>`;

describe("Amazon rule", () => {
  it("matches amazon.com only", () => {
    expect(amazonRule.matches(new URL("https://www.amazon.com/dp/B07Q2Y5P7Z"))).toBe(true);
    expect(amazonRule.matches(new URL("https://notamazon.com/dp/B07Q2Y5P7Z"))).toBe(false);
  });

  it("reads the ASIN from product URLs", () => {
    expect(amazonAsin(new URL(AMAZON_URL))).toBe("B07Q2Y5P7Z");
    expect(amazonAsin(new URL("https://www.amazon.com/gp/product/B000BQNE3E?th=1"))).toBe("B000BQNE3E");
    expect(amazonAsin(new URL("https://www.amazon.com/s?k=powerpole"))).toBeNull();
  });

  it("reads a product page", () => {
    const { order, found } = runExtractors(docFrom(AMAZON_PAGE, AMAZON_URL), AMAZON_URL);
    expect(found.vendorRule).toBe("Amazon");
    expect(order?.vendor).toBe("Amazon");
    expect(order?.items).toEqual([
      {
        name: "Anderson Powerpole Connectors, 45 Amp, 10 Pairs",
        partNumber: "PP45-10",
        vendorSKU: "B07Q2Y5P7Z",
        quantity: 3,
        price: 1024.99,
        link: "https://www.amazon.com/dp/B07Q2Y5P7Z",
      },
    ]);
  });

  it("falls back to the generic extractor on non-product pages", () => {
    const url = "https://www.amazon.com/s?k=powerpole";
    const { found } = runExtractors(docFrom("<h1>Results</h1>", url), url);
    expect(found.vendorRule).toBeNull();
  });
});

const DIGIKEY_URL =
  "https://www.digikey.com/en/products/detail/texas-instruments/LM317T%2FNOPB/280523?s=N4IgTCBcDaIC";

describe("DigiKey rule", () => {
  it("matches digikey.com only", () => {
    expect(digikeyRule.matches(new URL(DIGIKEY_URL))).toBe(true);
    expect(digikeyRule.matches(new URL("https://digikey.example/x"))).toBe(false);
  });

  it("reads the manufacturer part number from the URL", () => {
    expect(digikeyUrlPartNumber(new URL(DIGIKEY_URL))).toBe("LM317T/NOPB");
    expect(digikeyUrlPartNumber(new URL("https://www.digikey.com/en/products/filter/x/123"))).toBeNull();
  });

  it("uses JSON-LD for name and price, keeping the DigiKey and manufacturer numbers apart", () => {
    const page = `<script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Product",
      name: "IC REG LIN POS ADJ 1.5A TO220-3",
      sku: "LM317T/NOPB-ND",
      mpn: "LM317T/NOPB",
      offers: { "@type": "Offer", price: "2.13", priceCurrency: "USD" },
    })}</script>`;
    const { order, found, missing } = runExtractors(docFrom(page, DIGIKEY_URL), DIGIKEY_URL);
    expect(found.vendorRule).toBe("DigiKey");
    expect(missing).toEqual([]);
    expect(order?.items[0]).toEqual({
      name: "IC REG LIN POS ADJ 1.5A TO220-3",
      partNumber: "LM317T/NOPB",
      vendorSKU: "LM317T/NOPB-ND",
      quantity: 1,
      price: 2.13,
      link: "https://www.digikey.com/en/products/detail/texas-instruments/LM317T%2FNOPB/280523",
    });
  });

  it("still gives a part number when the page has no structured data", () => {
    const { order } = runExtractors(docFrom("<h1>LM317T/NOPB</h1>", DIGIKEY_URL), DIGIKEY_URL);
    expect(order?.items[0]?.partNumber).toBe("LM317T/NOPB");
    expect(order?.items[0]?.price).toBeNull();
  });
});

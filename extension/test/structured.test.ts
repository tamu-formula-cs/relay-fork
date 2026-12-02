import { describe, expect, it } from "vitest";
import { extractStructured } from "@/lib/extractors/structured";
import { docFrom } from "./helpers";

const URL_ = "https://www.example-shop.com/p/1";
const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

describe("extractStructured", () => {
  it("reads a JSON-LD Product inside @graph with a formatted price", () => {
    const doc = docFrom(
      ld({ "@graph": [{ "@type": "WebPage" }, { "@type": "Product", name: "M18 Battery", sku: "1000123", mpn: "48-11-1850", offers: { price: "$149.00" } }] }) +
        `<meta property="og:site_name" content="The Home Depot">`,
    );
    const { order, found, missing } = extractStructured(doc, URL_);
    expect(order?.vendor).toBe("The Home Depot");
    expect(order?.items).toEqual([
      { name: "M18 Battery", partNumber: "48-11-1850", vendorSKU: "1000123", quantity: 1, price: 149, link: URL_ },
    ]);
    expect(order?.totalCost).toBe(149);
    expect(found.jsonLdProduct).toBe(true);
    expect(missing).toEqual([]);
  });

  it("handles AggregateOffer, @type arrays and duplicate blocks", () => {
    const doc = docFrom(
      ld([{ "@type": ["Product"], name: "Brake Line", sku: "SUM-1", offers: { "@type": "AggregateOffer", lowPrice: 43.97 } }]) +
        ld({ "@type": "Product", name: "Brake Line", sku: "SUM-1" }),
    );
    const { order } = extractStructured(doc, URL_);
    expect(order?.items).toHaveLength(1);
    expect(order?.items[0]?.price).toBe(43.97);
  });

  it("reads prices from ProductGroup variants", () => {
    const doc = docFrom(ld({ "@type": "ProductGroup", name: "Totes", hasVariant: [{ "@type": "Product", offers: { price: "21.96" } }] }));
    expect(extractStructured(doc, URL_).order?.items[0]?.price).toBe(21.96);
  });

  it("fills a missing JSON-LD price from meta tags", () => {
    const doc = docFrom(ld({ "@type": "Product", name: "Thing" }) + `<meta property="product:price:amount" content="1,234.50">`);
    expect(extractStructured(doc, URL_).order?.items[0]?.price).toBe(1234.5);
  });

  it("falls back to meta tags and microdata when there is no JSON-LD", () => {
    const doc = docFrom(`<meta property="og:title" content="Bolt"><div itemscope><meta itemprop="price" content="3.50"><span itemprop="sku">AB-12</span></div>`);
    const { order, found } = extractStructured(doc, URL_);
    expect(order?.items[0]).toMatchObject({ name: "Bolt", price: 3.5, vendorSKU: "AB-12" });
    expect(found).toMatchObject({ jsonLdProduct: false, metaTags: true, microdata: true });
  });

  it("returns no order when the page has nothing usable, even with invalid JSON-LD", () => {
    const doc = docFrom(`<script type="application/ld+json">{bad json</script>`);
    expect(extractStructured(doc, URL_)).toMatchObject({ order: null, missing: ["items"] });
  });
});

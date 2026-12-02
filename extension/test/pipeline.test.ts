import { describe, expect, it } from "vitest";
import { isComplete, runExtractors } from "@/lib/extractors";
import { walmartItemId } from "@/lib/extractors/vendors/walmart";
import { docFrom } from "./helpers";

describe("Walmart", () => {
  const url = "https://www.walmart.com/ip/Sterilite-6-Qt-Storage-Box/123456789?classType=REGULAR";

  it("reads the item number from product URLs", () => {
    expect(walmartItemId(new URL(url))).toBe("123456789");
    expect(walmartItemId(new URL("https://www.walmart.com/ip/987654321"))).toBe("987654321");
    expect(walmartItemId(new URL("https://www.walmart.com/search?q=totes"))).toBeNull();
  });

  it("combines meta title, microdata price and URL item number", () => {
    const doc = docFrom(`<meta property="og:title" content="Sterilite 6 qt Storage Box"><span itemprop="price">$21.96</span>`, url);
    const { order } = runExtractors(doc, url);
    expect(order).toMatchObject({ vendor: "Walmart", totalCost: 21.96 });
    expect(order?.items[0]).toMatchObject({ vendorSKU: "123456789", price: 21.96, partNumber: null });
  });
});

describe("isComplete", () => {
  const item = { name: "A", partNumber: null, vendorSKU: null, quantity: 1, price: 2, link: null };
  it("needs a name, price and quantity on every item", () => {
    expect(isComplete([item])).toBe(true);
    expect(isComplete([])).toBe(false);
    expect(isComplete([{ ...item, price: null }])).toBe(false);
    expect(isComplete([item, { ...item, name: " " }])).toBe(false);
  });
});

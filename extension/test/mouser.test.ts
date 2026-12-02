import { describe, expect, it } from "vitest";
import { runExtractors } from "@/lib/extractors";
import { mouserPriceBreaks, mouserRule, priceForQuantity } from "@/lib/extractors/vendors/mouser";
import { docFrom, fixture } from "./helpers";

const URL_ =
  "https://www.mouser.com/en/ProductDetail/Toshiba/TMPM4L4FYAUGDBB?qs=bDnubaabCY%2FkrNFU4shcTw%3D%3D";

/** The saved page with a quantity typed into Mouser's Quantity box, as the user would. */
function pageWithQuantity(quantity: string): Document {
  const doc = fixture("mouser-product.html", URL_);
  const input = doc.querySelector<HTMLInputElement>("#BuyQty");
  if (!input) throw new Error("fixture has no #BuyQty");
  input.value = quantity;
  return doc;
}

describe("Mouser rule", () => {
  it("matches mouser.com only", () => {
    expect(mouserRule.matches(new URL(URL_))).toBe(true);
    expect(mouserRule.matches(new URL("https://notmouser.com/ProductDetail/x"))).toBe(false);
  });

  it("reads a product page with part numbers the right way round", () => {
    const { order, found, missing } = runExtractors(fixture("mouser-product.html", URL_), URL_);
    expect(found.vendorRule).toBe("Mouser");
    expect(missing).toEqual([]);
    expect(order?.vendor).toBe("Mouser");
    expect(order?.items).toEqual([
      {
        name: "TMPM4L4FYAUG(DBB) ARM Microcontrollers - MCU MCU, Cortex M4F, VE, 80MHz, 256KB Flash/ 32KB RAM, LQFP64",
        partNumber: "TMPM4L4FYAUG(DBB)",
        vendorSKU: "757-TMPM4L4FYAUGDBB",
        quantity: 1,
        price: 6.19,
        link: URL_,
      },
    ]);
  });

  it("reads the price table", () => {
    expect(mouserPriceBreaks(fixture("mouser-product.html", URL_))).toEqual([
      { quantity: 1, price: 6.19 },
      { quantity: 10, price: 5.14 },
      { quantity: 25, price: 4.52 },
      { quantity: 100, price: 4.17 },
      { quantity: 500, price: 3.85 },
      { quantity: 1000, price: 3.81 },
      { quantity: 2500, price: 3.71 },
    ]);
  });

  it("uses the typed quantity and its price break", () => {
    const { order } = runExtractors(pageWithQuantity("30"), URL_);
    expect(order?.items[0]).toMatchObject({ quantity: 30, price: 4.52 });
    expect(order?.totalCost).toBeCloseTo(135.6);
  });

  it("uses the top price break for very large quantities", () => {
    const { order } = runExtractors(pageWithQuantity("6000"), URL_);
    expect(order?.items[0]).toMatchObject({ quantity: 6000, price: 3.71 });
  });

  it("picks the break at or below the quantity", () => {
    const breaks = [{ quantity: 1, price: 2 }, { quantity: 10, price: 1.5 }];
    expect(priceForQuantity(breaks, 9)).toBe(2);
    expect(priceForQuantity(breaks, 10)).toBe(1.5);
    expect(priceForQuantity([], 5)).toBeNull();
  });

  it("leaves non-product pages to the generic extractor", () => {
    const url = "https://www.mouser.com/c/semiconductors/";
    expect(runExtractors(docFrom("<h1>Semiconductors</h1>", url), url).found.vendorRule).toBeNull();
  });
});

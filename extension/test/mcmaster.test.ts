import { describe, expect, it } from "vitest";
import { runExtractors } from "@/lib/extractors";
import { mcmasterRule } from "@/lib/extractors/vendors/mcmaster";
import { docFrom, fixture } from "./helpers";

describe("McMaster-Carr rule", () => {
  it("matches mcmaster.com only", () => {
    expect(mcmasterRule.matches(new URL("https://www.mcmaster.com/4690A611/"))).toBe(true);
    expect(mcmasterRule.matches(new URL("https://mcmaster.com/orders/"))).toBe(true);
    expect(mcmasterRule.matches(new URL("https://notmcmaster.com/x"))).toBe(false);
  });

  it("reads a product page", () => {
    const url = "https://www.mcmaster.com/4690A611/";
    const { order, found, missing } = runExtractors(fixture("mcmaster-product.html", url), url);
    expect(found.vendorRule).toBe("McMaster-Carr");
    expect(missing).toEqual([]);
    expect(order).toEqual({
      vendor: "McMaster-Carr",
      url,
      orderName: 'Spiral-Wound Straight Cartridge Sanding Roll, for Rough Finish, 1/4" Diameter, 1" Long',
      items: [
        {
          name: 'Spiral-Wound Straight Cartridge Sanding Roll, for Rough Finish, 1/4" Diameter, 1" Long',
          partNumber: "4690A611",
          vendorSKU: "4690A611",
          quantity: 1,
          price: 9.92,
          link: "https://www.mcmaster.com/4690A611/",
        },
      ],
      totalCost: 9.92,
      source: "rules",
    });
  });

  it("reads every line of the order page, with quantities and chosen specs", () => {
    const url = "https://www.mcmaster.com/orders/";
    const { order, missing } = runExtractors(fixture("mcmaster-cart.html", url), url);
    expect(missing).toEqual([]);
    expect(order?.orderName).toBe("McMaster-Carr order");
    expect(order?.items.map(({ partNumber, quantity, price }) => ({ partNumber, quantity, price }))).toEqual([
      { partNumber: "4690A611", quantity: 2, price: 9.92 },
      { partNumber: "74605A911", quantity: 1, price: 9.65 },
      { partNumber: "9369T941", quantity: 1, price: 18.88 },
    ]);
    expect(order?.items[0]?.name).toBe('Spiral-Wound Straight Cartridge Sanding Roll, for Rough Finish, 1/4" Diameter, 1" Long, 60 Grit');
    expect(order?.items[2]?.name).toBe('UV-Resistant Hard FEP Plastic Tubing for Chemicals, Clear, 1/32" ID, 1/16" OD, 25 Feet Long');
    // Matches the "Merchandise $48.37" total on the page.
    expect(order?.totalCost).toBe(48.37);
  });

  it("uses the quantity the user typed, not the original page value", () => {
    const url = "https://www.mcmaster.com/orders/";
    const doc = fixture("mcmaster-cart.html", url);
    doc.querySelector<HTMLInputElement>("#line-quantity-input-2")!.value = "5";
    expect(runExtractors(doc, url).order?.items[1]?.quantity).toBe(5);
  });

  it("falls back to generic extraction on pages it doesn't recognise, keeping the vendor name", () => {
    const url = "https://www.mcmaster.com/bolts/";
    const doc = docFrom(`<meta property="og:title" content="Bolts | McMaster-Carr">`, url);
    const { order, found } = runExtractors(doc, url);
    expect(found.vendorRule).toBeNull();
    expect(order).toMatchObject({ vendor: "McMaster-Carr", source: "jsonld" });
  });

  it("returns nothing for an empty order page", () => {
    const url = "https://www.mcmaster.com/orders/";
    expect(mcmasterRule.extract(docFrom(`<div class="order-pad-line"><input class="line-part-number-input" value=""></div>`, url), new URL(url))).toEqual([]);
  });
});

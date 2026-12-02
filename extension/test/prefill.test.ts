import { describe, expect, it } from "vitest";
import { buildPrefillUrl, decodePrefill, encodePrefill, type ExtractedOrder } from "../../shared/extracted-order";

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

const order: ExtractedOrder = {
  vendor: "Mouser",
  url: "https://www.mouser.com/c/x",
  orderName: "Résistor 10kΩ 🔋",
  items: [
    { name: "Résistor 10kΩ 🔋", partNumber: "3266W-1-103LF", vendorSKU: "652-3266W-1-103LF", quantity: 3, price: 4.25, link: "https://www.mouser.com/p/1" },
    { name: "Cap", partNumber: null, vendorSKU: null, quantity: 1, price: null, link: null },
  ],
  totalCost: null,
  source: "jsonld",
};

describe("#prefill encoding", () => {
  it("round-trips, including non-ASCII text, using URL-safe characters", () => {
    const encoded = encodePrefill(order);
    expect(encoded).not.toMatch(/[+/=]/);
    expect(decodePrefill(encoded)).toEqual(order);
    expect(buildPrefillUrl("http://localhost:3000/", order)).toMatch(/^http:\/\/localhost:3000\/#prefill=/);
  });

  it("rejects garbage", () => {
    expect(decodePrefill("%%%")).toBeNull();
    expect(decodePrefill(Buffer.from("hello").toString("base64url"))).toBeNull();
    expect(decodePrefill(b64({}))).toBeNull();
  });

  it("sanitizes crafted input", () => {
    const evil = decodePrefill(
      b64({
        vendor: "x".repeat(1000),
        url: "javascript:alert(1)",
        items: [{ name: "a", link: "javascript:alert(1)", quantity: -5, price: -3 }, { name: "" }, { nope: 1 }, "str"],
        totalCost: 999999,
        source: "<script>",
      }),
    );
    expect(evil).toMatchObject({ url: "", totalCost: null, source: "jsonld" });
    expect(evil?.vendor).toHaveLength(100);
    expect(evil?.items).toEqual([{ name: "a", partNumber: null, vendorSKU: null, quantity: 1, price: null, link: null }]);
  });

  it("caps items at 100 and recomputes the total", () => {
    const many = decodePrefill(b64({ items: Array.from({ length: 500 }, (_, i) => ({ name: `i${i}`, quantity: 2.7, price: 1 })) }));
    expect(many?.items).toHaveLength(100);
    expect(many?.items[0]?.quantity).toBe(2);
    expect(many?.totalCost).toBe(200);
  });

  it("accepts a cart-only order with no items", () => {
    expect(decodePrefill(b64({ vendor: "Mouser", url: "https://www.mouser.com/Cart/", items: [] }))?.items).toEqual([]);
  });
});

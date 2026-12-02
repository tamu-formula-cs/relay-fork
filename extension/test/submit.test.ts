import { describe, expect, it, vi } from "vitest";
import type { ExtractedOrder } from "../../shared/extracted-order";
import { buildPlacePayload, emptyCostBreakdown, placeOrder, type OrderDetails } from "@/lib/submit";

const ORDER: ExtractedOrder = {
  vendor: "Amazon",
  url: "https://www.amazon.com/dp/B07Q2Y5P7Z",
  orderName: "",
  items: [
    {
      name: "Powerpole connectors",
      partNumber: "PP45-10",
      vendorSKU: "B07Q2Y5P7Z",
      quantity: 3,
      price: 10.1,
      link: "https://www.amazon.com/dp/B07Q2Y5P7Z",
    },
  ],
  totalCost: 30.3,
  source: "rules",
};

const DETAILS: OrderDetails = {
  deliveryLocation: "FEDC",
  notes: "for the LV harness",
  costBreakdown: { ...emptyCostBreakdown(), ECE: 60, BAT: 40 },
};

describe("buildPlacePayload", () => {
  it("builds the body /api/orders/place expects", () => {
    const built = buildPlacePayload(ORDER, DETAILS);
    expect(built).toEqual({
      ok: true,
      payload: {
        orderName: "Powerpole connectors",
        vendor: "Amazon",
        totalCost: 30.3,
        comments: "for the LV harness\nVendor SKU: B07Q2Y5P7Z",
        deliveryLocation: "FEDC",
        costBreakdown: DETAILS.costBreakdown,
        items: [
          {
            itemName: "Powerpole connectors",
            partNumber: "PP45-10",
            quantity: 3,
            cost: 10.1,
            link: "https://www.amazon.com/dp/B07Q2Y5P7Z",
          },
        ],
      },
    });
  });

  it("lists every problem when the order isn't ready", () => {
    const built = buildPlacePayload(
      { ...ORDER, vendor: " ", items: [{ ...ORDER.items[0]!, price: null }] },
      { ...DETAILS, deliveryLocation: "", costBreakdown: { ...emptyCostBreakdown(), ECE: 50 } },
    );
    expect(built.ok).toBe(false);
    expect(!built.ok && built.problems).toEqual([
      "Enter the vendor.",
      "Enter a unit price above $0.",
      "Choose a delivery location.",
      "Subteam shares must add up to 100% (now 50%).",
    ]);
  });

  it("refuses multi-item orders", () => {
    const built = buildPlacePayload({ ...ORDER, items: [ORDER.items[0]!, ORDER.items[0]!] }, DETAILS);
    expect(!built.ok && built.problems[0]).toMatch(/one item/);
  });
});

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const PAYLOAD = (() => {
  const built = buildPlacePayload(ORDER, DETAILS);
  if (!built.ok) throw new Error("fixture payload is invalid");
  return built.payload;
})();

describe("placeOrder", () => {
  it("checks the login, then posts the order with the Relay cookie", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(200, { user: { email: "a@tamu.edu", needsRegistration: false } }))
      .mockResolvedValueOnce(json(200, { message: "Single item order created successfully" }));

    const outcome = await placeOrder("http://localhost:3000/", PAYLOAD, fetchImpl);

    expect(outcome).toEqual({ status: "created", orderName: "Powerpole connectors" });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe("http://localhost:3000/api/auth/session");
    const [url, init] = fetchImpl.mock.calls[1]!;
    expect(url).toBe("http://localhost:3000/api/orders/place");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(JSON.parse(String(init?.body))).toEqual(PAYLOAD);
  });

  it("stops before posting when signed out", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(json(200, {}));
    const outcome = await placeOrder("http://localhost:3000", PAYLOAD, fetchImpl);
    expect(outcome.status).toBe("signedOut");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("reports over-budget orders sent for approval", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(200, { user: { email: "a@tamu.edu" } }))
      .mockResolvedValueOnce(json(200, { needsApproval: true, exceededSubteams: ["ECE"] }));
    const outcome = await placeOrder("http://localhost:3000", PAYLOAD, fetchImpl);
    expect(outcome).toEqual({ status: "needsApproval", orderName: "Powerpole connectors", exceededSubteams: ["ECE"] });
  });

  it("explains a 403 from Relay (signed in, but no Relay role)", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(200, { user: { email: "a@tamu.edu" } }))
      .mockResolvedValueOnce(json(403, { error: "Forbidden" }));
    const outcome = await placeOrder("http://localhost:3000", PAYLOAD, fetchImpl);
    expect(outcome).toMatchObject({ status: "error", uncertain: false, message: expect.stringMatching(/ordering access/) });
  });

  it("says when Relay can't be reached, without marking it uncertain", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const outcome = await placeOrder("http://localhost:3000", PAYLOAD, fetchImpl);
    expect(outcome).toMatchObject({ status: "error", uncertain: false });
  });

  it("marks a lost response to the order request as uncertain", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(200, { user: { email: "a@tamu.edu" } }))
      .mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));
    const outcome = await placeOrder("http://localhost:3000", PAYLOAD, fetchImpl);
    expect(outcome).toMatchObject({ status: "error", uncertain: true });
  });

  it("handles an HTML error page from Relay", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(200, { user: { email: "a@tamu.edu" } }))
      .mockResolvedValueOnce(new Response("<html>Internal Server Error</html>", { status: 500 }));
    const outcome = await placeOrder("http://localhost:3000", PAYLOAD, fetchImpl);
    expect(outcome).toEqual({
      status: "error",
      message: "Relay couldn't create the order: HTTP 500",
      uncertain: true,
    });
  });
});

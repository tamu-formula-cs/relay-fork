import { describe, expect, it, vi } from "vitest";
import type { ExtractedOrder } from "../../shared/extracted-order";
import { applyAiDetails, lookUpWithClaude, lookUpWithOpenAI, parseAiDetails } from "@/lib/llm";

const PAGE_URL = "https://shop.example/p/relay-module";

function openAiReply(content: unknown, status = 200): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("parseAiDetails", () => {
  it("keeps only usable values", () => {
    expect(
      parseAiDetails(JSON.stringify({ name: " Relay module ", partNumber: null, price: 4.5, currency: "USD", vendor: "" })),
    ).toEqual({ name: "Relay module", price: 4.5 });
  });

  it("drops prices that aren't positive USD amounts", () => {
    expect(parseAiDetails(JSON.stringify({ name: "x", price: 4.5, currency: "EUR" }))).toEqual({ name: "x" });
    expect(parseAiDetails(JSON.stringify({ name: "x", price: "4.50", currency: "USD" }))).toEqual({ name: "x" });
    expect(parseAiDetails(JSON.stringify({ name: "x", price: 0, currency: "USD" }))).toEqual({ name: "x" });
  });

  it("rejects non-JSON and non-objects", () => {
    expect(parseAiDetails("not json")).toBeNull();
    expect(parseAiDetails("[1,2]")).toBeNull();
  });
});

describe("lookUpWithOpenAI", () => {
  it("sends the page text with the user's key and returns the details", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(openAiReply({ name: "Relay module", partNumber: "RM-5V", price: 4.5, currency: "USD", vendor: "Shop" }));

    const result = await lookUpWithOpenAI({ url: PAGE_URL, text: "x".repeat(20_000) }, "sk-test", fetchImpl);

    expect(result).toEqual({
      ok: true,
      pageUrl: PAGE_URL,
      details: { name: "Relay module", partNumber: "RM-5V", price: 4.5, vendor: "Shop" },
    });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer sk-test");
    const body = JSON.parse(String(init?.body));
    expect(JSON.parse(body.messages[1].content).pageText).toHaveLength(12_000);
  });

  it("explains a rejected key and usage limits", async () => {
    const reject = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("{}", { status: 401 }));
    expect(await lookUpWithOpenAI({ url: PAGE_URL, text: "t" }, "bad", reject)).toEqual({
      ok: false,
      error: "OpenAI rejected your API key. Check or replace it in Settings.",
    });
    const limit = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("{}", { status: 429 }));
    expect(await lookUpWithOpenAI({ url: PAGE_URL, text: "t" }, "k", limit)).toMatchObject({ ok: false });
  });

  it("handles network failures", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await lookUpWithOpenAI({ url: PAGE_URL, text: "t" }, "k", fetchImpl)).toMatchObject({ ok: false });
  });
});

function claudeReply(content: unknown, stopReason = "end_turn"): Response {
  return new Response(
    JSON.stringify({
      id: "msg_test",
      type: "message",
      role: "assistant",
      model: "claude-haiku-5-5",
      content: [{ type: "text", text: JSON.stringify(content) }],
      stop_reason: stopReason,
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 10 },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function claudeError(status: number): Response {
  return new Response(JSON.stringify({ type: "error", error: { type: "error", message: "nope" } }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("lookUpWithClaude", () => {
  it("sends the page text with the user's key and returns the details", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(claudeReply({ name: "Relay module", partNumber: "RM-5V", price: 4.5, currency: "USD", vendor: null }));

    const result = await lookUpWithClaude({ url: PAGE_URL, text: "x".repeat(20_000) }, "sk-ant-test", fetchImpl);

    expect(result).toEqual({
      ok: true,
      pageUrl: PAGE_URL,
      details: { name: "Relay module", partNumber: "RM-5V", price: 4.5 },
    });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages/);
    const headers = init?.headers as Headers;
    expect(headers.get("authorization")).toBe("Bearer sk-ant-test");
    expect(headers.get("anthropic-dangerous-direct-browser-access")).toBe("true");
    const body = JSON.parse(String(init?.body));
    expect(body.model).toBe("claude-haiku-5-5");
    expect(body.output_config.format.type).toBe("json_schema");
    expect(JSON.parse(body.messages[0].content).pageText).toHaveLength(12_000);
  });

  it("explains a rejected key, usage limits and refusals", async () => {
    const reject = vi.fn<typeof fetch>().mockResolvedValue(claudeError(401));
    expect(await lookUpWithClaude({ url: PAGE_URL, text: "t" }, "bad", reject)).toEqual({
      ok: false,
      error: "Anthropic rejected your API key. Check or replace it in Settings.",
    });
    const limit = vi.fn<typeof fetch>().mockResolvedValue(claudeError(429));
    expect(await lookUpWithClaude({ url: PAGE_URL, text: "t" }, "k", limit)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/limit/),
    });
    const refused = vi.fn<typeof fetch>().mockResolvedValueOnce(claudeReply({}, "refusal"));
    expect(await lookUpWithClaude({ url: PAGE_URL, text: "t" }, "k", refused)).toMatchObject({ ok: false });
  });

  it("handles network failures", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await lookUpWithClaude({ url: PAGE_URL, text: "t" }, "k", fetchImpl)).toEqual({
      ok: false,
      error: "Couldn't reach Anthropic. Check your connection and try again.",
    });
  });
});

const PARTIAL: ExtractedOrder = {
  vendor: "Shop",
  url: PAGE_URL,
  orderName: "Relay module",
  items: [{ name: "Relay module", partNumber: null, vendorSKU: "S-1", quantity: 2, price: null, link: PAGE_URL }],
  totalCost: null,
  source: "jsonld",
};

describe("applyAiDetails", () => {
  it("replaces every field the AI found and marks the order as AI", () => {
    const { order, filled } = applyAiDetails(
      PARTIAL,
      { name: "Relay module 5V", partNumber: "RM-5V", vendorSKU: "S-2", price: 4.5, vendor: "Other" },
      PAGE_URL,
    );
    expect(filled).toEqual(["name", "part number", "vendor SKU", "price", "vendor"]);
    expect(order).toMatchObject({ vendor: "Other", orderName: "Relay module 5V", totalCost: 9, source: "llm" });
    expect(order?.items[0]).toMatchObject({ name: "Relay module 5V", partNumber: "RM-5V", vendorSKU: "S-2", price: 4.5, quantity: 2 });
  });

  it("keeps fields the AI left out and an order name the user typed", () => {
    const typed = { ...PARTIAL, orderName: "Dash relays" };
    const { order, filled } = applyAiDetails(typed, { price: 4.5 }, PAGE_URL);
    expect(filled).toEqual(["price"]);
    expect(order).toMatchObject({ vendor: "Shop", orderName: "Dash relays" });
    expect(order?.items[0]).toMatchObject({ name: "Relay module", partNumber: null, vendorSKU: "S-1", price: 4.5 });
  });

  it("leaves the order alone when the AI agrees with the page", () => {
    const { order, filled } = applyAiDetails(PARTIAL, { name: "Relay module", vendor: "Shop" }, PAGE_URL);
    expect(filled).toEqual([]);
    expect(order).toBe(PARTIAL);
  });

  it("builds a single-item order when the page had nothing", () => {
    const { order, filled } = applyAiDetails(null, { name: "Relay module", price: 4.5 }, PAGE_URL);
    expect(filled).toEqual(["name", "price"]);
    expect(order).toMatchObject({ vendor: "shop.example", orderName: "Relay module", totalCost: 4.5, source: "llm" });
  });

  it("needs at least a name to build an order", () => {
    expect(applyAiDetails(null, { price: 4.5 }, PAGE_URL).order).toBeNull();
  });
});

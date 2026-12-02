import type {
  ExtractionResult,
  ExtractRequest,
  ExtractResponse,
} from "@/lib/extractors/types";
import { AI_PROVIDERS, getApiKey, getProvider, lookUp, MAX_PAGE_TEXT, type AiLookupRequest, type AiLookupResponse } from "@/lib/llm";
import { loadOutcome, placeOrder, saveOutcome, type SubmitOutcome, type SubmitRequest } from "@/lib/submit";

async function extractFromActiveTab(): Promise<ExtractResponse> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !tab.url) {
    return { ok: false, error: "No active tab found." };
  }
  if (!/^https?:/.test(tab.url)) {
    return {
      ok: false,
      error: "This page can't be read. Open a vendor product or cart page and try again.",
    };
  }

  try {
    const [injection] = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["/extract.js"],
    });
    const result = injection?.result as ExtractionResult | undefined;
    if (!result) {
      return { ok: false, error: "The page didn't return any data." };
    }
    return { ok: true, result };
  } catch (error) {
    // Chrome blocks injection on some pages (Chrome Web Store, PDF viewer, etc.).
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `Couldn't read this page: ${message}` };
  }
}

/**
 * Places the order and records the outcome in session storage. Runs here rather than in
 * the popup so it finishes even if the popup closes; see lib/submit.ts.
 */
async function submit(request: SubmitRequest): Promise<SubmitOutcome> {
  const previous = await loadOutcome();
  if (previous?.outcome.status === "submitting") {
    return { status: "error", message: "An order is already being submitted. Wait for it to finish.", uncertain: false };
  }

  await saveOutcome({ status: "submitting", startedAt: Date.now() }, request.pageUrl);
  // Keep the service worker alive while the request runs (Chrome can stop idle workers).
  const keepAlive = setInterval(() => void browser.runtime.getPlatformInfo(), 20_000);
  try {
    const outcome = await placeOrder(request.relayUrl, request.payload);
    await saveOutcome(outcome, request.pageUrl);
    return outcome;
  } finally {
    clearInterval(keepAlive);
  }
}

/** Reads the active tab's visible text and asks the chosen AI for the details (see lib/llm.ts). */
async function aiLookup(): Promise<AiLookupResponse> {
  const provider = await getProvider();
  const { company, origin } = AI_PROVIDERS[provider];
  const apiKey = await getApiKey(provider);
  if (!apiKey) return { ok: false, error: `Add your ${company} API key in Settings first.` };
  if (!(await browser.permissions.contains({ origins: [origin] }))) {
    return { ok: false, error: `The extension needs access to ${company} for AI lookup.` };
  }

  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !tab.url || !/^https?:/.test(tab.url)) {
    return { ok: false, error: "Open a product page and try again." };
  }
  let pageText = "";
  try {
    const [injection] = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      func: (max: number) => (document.body?.innerText ?? "").slice(0, max),
      args: [MAX_PAGE_TEXT],
    });
    pageText = typeof injection?.result === "string" ? injection.result : "";
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `Couldn't read this page: ${message}` };
  }
  if (!pageText.trim()) return { ok: false, error: "This page has no text to read." };

  return lookUp(provider, { url: tab.url, text: pageText }, apiKey);
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener(
    (message: ExtractRequest | SubmitRequest | AiLookupRequest, _sender, sendResponse) => {
      if (message?.type === "extract") {
        extractFromActiveTab().then(sendResponse);
        return true; // keep the message channel open for the async response
      }
      if (message?.type === "submit") {
        submit(message).then(sendResponse);
        return true;
      }
      if (message?.type === "aiLookup") {
        aiLookup().then(sendResponse);
        return true;
      }
    },
  );
});

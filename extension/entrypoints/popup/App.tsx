import { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildPrefillUrl,
  computeTotalCost,
  type ExtractedItem,
  type ExtractedOrder,
} from "../../../shared/extracted-order";
import type {
  ExtractionResult,
  ExtractRequest,
  ExtractResponse,
} from "@/lib/extractors/types";
import { getRelayUrl } from "@/lib/settings";
import {
  AI_PROVIDERS,
  applyAiDetails,
  getApiKey,
  getProvider,
  type AiLookupRequest,
  type AiLookupResponse,
  type AiProvider,
} from "@/lib/llm";
import {
  DELIVERY_LOCATIONS,
  TEAMS,
  buildPlacePayload,
  clearOutcome,
  costBreakdownTotal,
  loadOutcome,
  type SubmitOutcome,
  type SubmitRequest,
  type Team,
} from "@/lib/submit";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; result: ExtractionResult };

const SOURCE_LABELS: Record<ExtractedOrder["source"], string> = {
  rules: "Vendor rules",
  jsonld: "Page data",
  llm: "AI (check carefully)",
};

/** One color per subteam, in TEAMS order, for the cost split pie. */
const TEAM_COLORS = [
  "#1261a0", "#e76f51", "#2a9d8f", "#e9c46a", "#8b5cf6", "#f472b6",
  "#06b6d4", "#84cc16", "#f97316", "#64748b", "#a855f7", "#b45309",
  "#0f766e",
];

function formatMoney(value: number | null): string {
  return value === null ? "—" : `$${value.toFixed(2)}`;
}

/** Text the user typed in each subteam's % box; parsed when submitting. */
type Allocations = Record<Team, string>;
const EMPTY_ALLOCATIONS = Object.fromEntries(TEAMS.map((team) => [team, ""])) as Allocations;

function toCostBreakdown(allocations: Allocations): Record<Team, number> {
  return Object.fromEntries(
    TEAMS.map((team) => [team, allocations[team].trim() === "" ? 0 : Number(allocations[team])]),
  ) as Record<Team, number>;
}

function outcomeMessage(outcome: SubmitOutcome): string {
  switch (outcome.status) {
    case "submitting":
      return "Submitting order to Relay…";
    case "created":
      return `Order "${outcome.orderName}" created. Find it in Relay's order table.`;
    case "needsApproval":
      return `Order "${outcome.orderName}" is over budget${
        outcome.exceededSubteams.length ? ` for ${outcome.exceededSubteams.join(", ")}` : ""
      } and was sent for PM approval. Track it in Relay's Approvals tab.`;
    case "signedOut":
    case "error":
      return outcome.message;
  }
}

/** Asks for access to the Relay site when it isn't one of the built-in Relay URLs. */
async function ensureRelayAccess(relayUrl: string): Promise<boolean> {
  const origins = [`${new URL(relayUrl).origin}/*`];
  if (await browser.permissions.contains({ origins })) return true;
  return browser.permissions.request({ origins });
}

function App() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [order, setOrder] = useState<ExtractedOrder | null>(null);
  const [relayUrl, setRelayUrlState] = useState<string>("");
  const [deliveryLocation, setDeliveryLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [allocations, setAllocations] = useState<Allocations>(EMPTY_ALLOCATIONS);
  const [problems, setProblems] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<SubmitOutcome | null>(null);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [provider, setProviderState] = useState<AiProvider>("openai");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMessage, setAiMessage] = useState<{ kind: "info" | "error"; text: string } | null>(null);

  const extract = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const response: ExtractResponse = await browser.runtime.sendMessage({
        type: "extract",
      } satisfies ExtractRequest);
      if (!response) {
        setState({ status: "error", message: "No response from the extension." });
      } else if (!response.ok) {
        setState({ status: "error", message: response.error });
      } else {
        setState({ status: "done", result: response.result });
        setOrder(response.result.order);
        // Show the last submit's result if it was for this page (or is still running).
        const last = await loadOutcome();
        if (last && (last.outcome.status === "submitting" || last.pageUrl === response.result.order?.url)) {
          setOutcome(last.outcome);
        }
      }
    } catch (error) {
      setState({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }, []);

  useEffect(() => {
    extract();
    getRelayUrl().then(setRelayUrlState);
    getProvider().then(async (chosen) => {
      setProviderState(chosen);
      setHasApiKey((await getApiKey(chosen)) !== null);
    });
  }, [extract]);

  // Follow a submit that is running in the background, e.g. after reopening the popup.
  useEffect(() => {
    const onChange = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      const entry = changes.lastSubmit?.newValue as { outcome: SubmitOutcome } | undefined;
      if (area === "session" && entry) setOutcome(entry.outcome);
    };
    browser.storage.onChanged.addListener(onChange);
    return () => browser.storage.onChanged.removeListener(onChange);
  }, []);

  /** Opens Relay in a new tab with the (possibly edited) order in #prefill. */
  async function openInRelay() {
    if (!order) return;
    const url = await getRelayUrl();
    await browser.tabs.create({ url: buildPrefillUrl(url, order) });
    window.close();
  }

  /** Creates the order in Relay directly. The background does the request (see lib/submit.ts). */
  async function submitToRelay() {
    if (!order) return;
    const built = buildPlacePayload(order, {
      deliveryLocation,
      notes,
      costBreakdown: toCostBreakdown(allocations),
    });
    if (!built.ok) {
      setProblems(built.problems);
      return;
    }
    setProblems([]);

    const url = await getRelayUrl();
    try {
      if (!(await ensureRelayAccess(url))) {
        setProblems([`The extension needs access to ${url} to submit orders.`]);
        return;
      }
    } catch (error) {
      setProblems([error instanceof Error ? error.message : String(error)]);
      return;
    }

    setOutcome({ status: "submitting", startedAt: Date.now() });
    try {
      const result: SubmitOutcome = await browser.runtime.sendMessage({
        type: "submit",
        relayUrl: url,
        pageUrl: order.url,
        payload: built.payload,
      } satisfies SubmitRequest);
      setOutcome(result ?? { status: "error", message: "No response from the extension.", uncertain: true });
    } catch (error) {
      setOutcome({
        status: "error",
        message: `${error instanceof Error ? error.message : String(error)}. Check Relay's order table before submitting again.`,
        uncertain: true,
      });
    }
  }

  /** Asks the chosen AI (with the user's own key) to check and update the item's details. */
  async function findWithAi() {
    setAiMessage(null);
    const { company, origin } = AI_PROVIDERS[provider];
    try {
      // Must be asked from the click itself, so it happens here rather than in the background.
      const allowed =
        (await browser.permissions.contains({ origins: [origin] })) ||
        (await browser.permissions.request({ origins: [origin] }));
      if (!allowed) {
        setAiMessage({ kind: "error", text: `The extension needs access to ${company} for AI lookup.` });
        return;
      }
      setAiBusy(true);
      const response: AiLookupResponse = await browser.runtime.sendMessage({
        type: "aiLookup",
      } satisfies AiLookupRequest);
      if (!response) {
        setAiMessage({ kind: "error", text: "No response from the extension." });
      } else if (!response.ok) {
        setAiMessage({ kind: "error", text: response.error });
      } else {
        const { order: next, filled } = applyAiDetails(order, response.details, response.pageUrl);
        setOrder(next);
        setAiMessage(
          filled.length
            ? { kind: "info", text: `AI updated ${filled.join(", ")}. Check these against the page before submitting.` }
            : { kind: "info", text: "AI found nothing to change on this page." },
        );
      }
    } catch (error) {
      setAiMessage({ kind: "error", text: error instanceof Error ? error.message : String(error) });
    } finally {
      setAiBusy(false);
    }
  }

  async function startOver() {
    await clearOutcome();
    setOutcome(null);
  }

  async function openRelay() {
    await browser.tabs.create({ url: await getRelayUrl() });
    window.close();
  }

  function updateOrder(changes: Partial<ExtractedOrder>) {
    setOrder((prev) => (prev ? { ...prev, ...changes } : prev));
  }

  function updateItem(index: number, changes: Partial<ExtractedItem>) {
    setOrder((prev) => {
      if (!prev) return prev;
      const items = prev.items.map((item, i) =>
        i === index ? { ...item, ...changes } : item,
      );
      return { ...prev, items, totalCost: computeTotalCost(items) };
    });
  }

  const singleItem = order?.items.length === 1;
  const onlyItem = singleItem ? order?.items[0] : undefined;
  // Offer the AI only when the page left something it can fill: no product at all, or a
  // single item missing its name, part number, price or vendor.
  // The AI reads one product, so it's offered when there's no order yet or a single item.
  const aiCanHelp = state.status === "done" && (!order || onlyItem !== undefined);
  const allocated = costBreakdownTotal(toCostBreakdown(allocations));
  const total = order?.totalCost ?? 0;
  // Once an order is sent (or might have been), lock the form so it can't go twice.
  const locked =
    outcome !== null &&
    (outcome.status === "submitting" ||
      outcome.status === "created" ||
      outcome.status === "needsApproval" ||
      (outcome.status === "error" && outcome.uncertain));

  const pieStyle = useMemo(() => {
    let start = 0;
    const slices = TEAMS.map((team, index) => {
      const share = Math.max(0, Number(allocations[team]) || 0);
      const slice = `${TEAM_COLORS[index]} ${start}% ${start + share}%`;
      start += share;
      return slice;
    });
    if (start < 100) slices.push(`#e5e7eb ${start}% 100%`);
    return { background: `conic-gradient(${slices.join(", ")})` };
  }, [allocations]);

  return (
    <main>
      <header>
        <h1>Relay Order Capture</h1>
        {order && <span className={`badge badge-${order.source}`}>{SOURCE_LABELS[order.source]}</span>}
      </header>

      {state.status === "loading" && <p className="muted">Reading this page…</p>}

      {state.status === "error" && <p className="error">{state.message}</p>}

      {state.status === "done" && !order && (
        <div>
          <p>No product details found on this page.</p>
          <p className="muted">
            This shop doesn't publish structured product data. Try the AI lookup below, or
            open Relay and enter the order by hand.
          </p>
        </div>
      )}

      {order && (
        <form onSubmit={(e) => e.preventDefault()}>
          <fieldset disabled={locked} className="plain">
            <label>
              Vendor
              <input value={order.vendor} onChange={(e) => updateOrder({ vendor: e.target.value })} />
            </label>
            <label>
              Order name
              <input value={order.orderName} onChange={(e) => updateOrder({ orderName: e.target.value })} />
            </label>

            {order.items.map((item, index) => (
              <fieldset key={index}>
                <legend>Item {order.items.length > 1 ? index + 1 : ""}</legend>
                <label>
                  Name
                  <input value={item.name} onChange={(e) => updateItem(index, { name: e.target.value })} />
                </label>
                <div className="row">
                  <label>
                    Part number
                    <input
                      value={item.partNumber ?? ""}
                      onChange={(e) => updateItem(index, { partNumber: e.target.value || null })}
                    />
                  </label>
                  <label>
                    Vendor SKU
                    <input
                      value={item.vendorSKU ?? ""}
                      onChange={(e) => updateItem(index, { vendorSKU: e.target.value || null })}
                    />
                  </label>
                </div>
                <div className="row">
                  <label>
                    Quantity
                    <input
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(e) => updateItem(index, { quantity: Math.max(1, Number(e.target.value) || 1) })}
                    />
                  </label>
                  <label>
                    Unit price ($)
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={item.price ?? ""}
                      onChange={(e) =>
                        updateItem(index, { price: e.target.value === "" ? null : Number(e.target.value) })
                      }
                    />
                  </label>
                </div>
              </fieldset>
            ))}

            <p className="total">
              Total: <strong>{formatMoney(order.totalCost)}</strong>
            </p>

            {singleItem && (
              <fieldset>
                <legend>Submit details</legend>
                <label>
                  Delivery location
                  <input
                    list="delivery-locations"
                    value={deliveryLocation}
                    onChange={(e) => setDeliveryLocation(e.target.value)}
                    placeholder="Pick one or type a location"
                    maxLength={300}
                  />
                  <datalist id="delivery-locations">
                    {DELIVERY_LOCATIONS.map((location) => (
                      <option key={location} value={location} />
                    ))}
                  </datalist>
                </label>
                <label>
                  Notes
                  <textarea rows={2} maxLength={5000} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </label>

                <div className="split">
                  <div className="pie" role="img" aria-label="Cost split by subteam; amounts listed alongside" style={pieStyle} />
                  <div className="teams">
                    {TEAMS.map((team, index) => {
                      const share = Number(allocations[team]) || 0;
                      return (
                        <label className="team-row" key={team}>
                          <span style={{ borderColor: TEAM_COLORS[index] }}>{team}</span>
                          <input
                            aria-label={`${team} percent`}
                            type="number"
                            min={0}
                            max={100}
                            step="any"
                            placeholder="0"
                            value={allocations[team]}
                            onChange={(e) => setAllocations((prev) => ({ ...prev, [team]: e.target.value }))}
                          />
                          <output>{formatMoney((total * share) / 100)}</output>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <p className={Math.abs(allocated - 100) < 0.001 ? "muted" : "error"}>
                  {allocated}% of the cost allocated{Math.abs(allocated - 100) < 0.001 ? "" : ", must be 100%"}
                </p>
              </fieldset>
            )}
          </fieldset>
        </form>
      )}

      {aiCanHelp && !locked && (
        <div className="ai">
          {hasApiKey ? (
            <button type="button" onClick={findWithAi} disabled={aiBusy}>
              {aiBusy ? "Asking AI…" : "Check details with AI"}
            </button>
          ) : (
            <p className="muted">
              Want AI to check the details? Add your own ChatGPT or Claude API key in{" "}
              <button type="button" className="link" onClick={() => browser.runtime.openOptionsPage()}>
                Settings
              </button>{" "}
              to use AI lookup.
            </p>
          )}
          {hasApiKey && !aiMessage && (
            <p className="muted">
              Sends this page's address and visible text to {AI_PROVIDERS[provider].company} with your key.
            </p>
          )}
          {aiMessage && <p className={aiMessage.kind === "error" ? "error" : "muted"}>{aiMessage.text}</p>}
        </div>
      )}

      {problems.length > 0 && (
        <ul className="error problems">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}

      {outcome && (
        <div className={`outcome outcome-${outcome.status}`} role="status" aria-live="polite">
          <p>{outcomeMessage(outcome)}</p>
          {outcome.status === "signedOut" && (
            <button type="button" onClick={openRelay}>Open Relay to sign in</button>
          )}
          {outcome.status !== "submitting" && (
            <button type="button" className="link" onClick={startOver}>
              {locked ? "Submit another order" : "Dismiss"}
            </button>
          )}
        </div>
      )}

      {state.status === "done" && (
        <details className="debug">
          <summary>What was found</summary>
          <ul>
            <li>Vendor rules: {state.result.found.vendorRule ?? "none"}</li>
            <li>JSON-LD product data: {state.result.found.jsonLdProduct ? "yes" : "no"}</li>
            <li>Meta tags: {state.result.found.metaTags ? "yes" : "no"}</li>
            <li>Microdata: {state.result.found.microdata ? "yes" : "no"}</li>
            <li>Missing: {state.result.missing.length ? state.result.missing.join(", ") : "nothing"}</li>
          </ul>
        </details>
      )}

      <div className="actions">
        <button type="button" onClick={extract} disabled={state.status === "loading" || locked}>
          Read page again
        </button>
        <button
          type="button"
          className={singleItem ? "" : "primary"}
          disabled={!order || locked || order.items.some((item) => !item.name.trim())}
          onClick={openInRelay}
          title="Opens Relay's order form with these details filled in"
        >
          Open in Relay
        </button>
        {singleItem && (
          <button
            type="button"
            className="primary"
            disabled={locked}
            onClick={submitToRelay}
            title="Creates the order in Relay without opening it"
          >
            {outcome?.status === "submitting" ? "Submitting…" : "Submit to Relay"}
          </button>
        )}
      </div>

      <footer>
        <span className="muted">Relay: {relayUrl || "…"}</span>
        <button type="button" className="link" onClick={() => browser.runtime.openOptionsPage()}>
          Settings
        </button>
      </footer>
    </main>
  );
}

export default App;

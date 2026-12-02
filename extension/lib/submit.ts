// Direct submit: the extension creates the order in Relay itself (POST /api/orders/place),
// instead of opening Relay's order form.
//
// This runs in the background service worker, not the popup. A popup is destroyed as soon
// as it loses focus, which killed the in-flight request in the first version of the
// extension, so the call "never resolved". The background keeps running until the request
// finishes and stores the outcome, so a reopened popup can show it.
//
// The request is a plain fetch to Relay with the user's Relay login cookie
// (credentials: "include"). The extension has host permission for Relay, so there is no
// CORS check and no need to inject code into a Relay tab.

import type { ExtractedOrder } from "../../shared/extracted-order";

/** Subteams Relay splits an order's cost between. Matches Relay's order form. */
export const TEAMS = [
  "AERO",
  "CHS",
  "SUS",
  "BAT",
  "ECE",
  "PT",
  "SW",
  "DBMS",
  "OPS",
  "FACIL",
  "FLEET",
  "MKTG",
  "VD",
] as const;
export type Team = (typeof TEAMS)[number];

/** Delivery locations offered by Relay's order form; anything else is typed in. */
export const DELIVERY_LOCATIONS = ["Instrumentation", "FEDC", "USB", "Thompson"] as const;

/** What the popup adds on top of the extracted order. */
export interface OrderDetails {
  deliveryLocation: string;
  notes: string;
  /** Percent of the cost per subteam; must add up to 100. */
  costBreakdown: Record<Team, number>;
}

/** Body of POST /api/orders/place for a single-item order. */
export interface PlaceOrderPayload {
  orderName: string;
  vendor: string;
  totalCost: number;
  comments: string;
  deliveryLocation: string;
  costBreakdown: Record<Team, number>;
  items: { itemName: string; partNumber: string; quantity: number; cost: number; link: string }[];
}

export interface SubmitRequest {
  type: "submit";
  relayUrl: string;
  /** The vendor page the order came from, so a reopened popup knows the result is for it. */
  pageUrl: string;
  payload: PlaceOrderPayload;
}

export type SubmitOutcome =
  | { status: "submitting"; startedAt: number }
  | { status: "created"; orderName: string }
  | { status: "needsApproval"; orderName: string; exceededSubteams: string[] }
  | { status: "signedOut"; message: string }
  | { status: "error"; message: string; /** True when the order may have been created anyway. */ uncertain: boolean };

export function emptyCostBreakdown(): Record<Team, number> {
  return Object.fromEntries(TEAMS.map((team) => [team, 0])) as Record<Team, number>;
}

export function costBreakdownTotal(costBreakdown: Record<Team, number>): number {
  return TEAMS.reduce((sum, team) => sum + (Number(costBreakdown[team]) || 0), 0);
}

/** Puts the vendor SKU in the notes when it differs from the part number, like Relay's form does. */
function commentsFor(order: ExtractedOrder, notes: string): string {
  const item = order.items[0];
  const skuNote =
    item?.vendorSKU && item.vendorSKU !== item.partNumber ? `Vendor SKU: ${item.vendorSKU}` : "";
  return [notes.trim(), skuNote].filter(Boolean).join("\n");
}

/**
 * Checks the order can be submitted directly and builds the request body.
 * Returns a list of problems instead when it can't.
 */
export function buildPlacePayload(
  order: ExtractedOrder,
  details: OrderDetails,
): { ok: true; payload: PlaceOrderPayload } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const item = order.items[0];

  if (order.items.length !== 1 || !item) {
    problems.push("Direct submit handles one item. Use Open in Relay for carts and multi-item orders.");
  }
  if (!item?.name.trim()) problems.push("Enter the item name.");
  if (!order.vendor.trim()) problems.push("Enter the vendor.");
  if (!item || item.price === null || !Number.isFinite(item.price) || item.price <= 0) {
    problems.push("Enter a unit price above $0.");
  }
  if (!item || !Number.isSafeInteger(item.quantity) || item.quantity < 1) {
    problems.push("Enter a whole-number quantity of at least 1.");
  }
  if (!details.deliveryLocation.trim()) problems.push("Choose a delivery location.");

  const values = TEAMS.map((team) => details.costBreakdown[team]);
  if (values.some((value) => !Number.isFinite(value) || value < 0 || value > 100)) {
    problems.push("Each subteam's share must be between 0 and 100%.");
  } else if (Math.abs(costBreakdownTotal(details.costBreakdown) - 100) > 0.001) {
    problems.push(`Subteam shares must add up to 100% (now ${costBreakdownTotal(details.costBreakdown)}%).`);
  }

  if (problems.length > 0 || !item || item.price === null) return { ok: false, problems };

  return {
    ok: true,
    payload: {
      orderName: order.orderName.trim() || item.name.trim(),
      vendor: order.vendor.trim(),
      totalCost: Math.round(item.price * item.quantity * 100) / 100,
      comments: commentsFor(order, details.notes),
      deliveryLocation: details.deliveryLocation.trim(),
      costBreakdown: { ...details.costBreakdown },
      items: [
        {
          itemName: item.name.trim(),
          partNumber: item.partNumber?.trim() ?? "",
          quantity: item.quantity,
          cost: item.price,
          link: item.link ?? order.url,
        },
      ],
    },
  };
}

const TIMEOUT_MS = 20_000;

async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const data: unknown = await response.json();
    return typeof data === "object" && data !== null ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Sends the order to Relay. Never throws; every failure becomes an outcome the popup can show. */
export async function placeOrder(
  relayUrl: string,
  payload: PlaceOrderPayload,
  fetchImpl: typeof fetch = fetch,
): Promise<SubmitOutcome> {
  const base = relayUrl.replace(/\/+$/, "");

  // 1. Check the login first: nothing has been sent yet, so failures here are safe to retry.
  let session: Record<string, unknown> | null;
  try {
    const response = await fetchImpl(`${base}/api/auth/session`, {
      credentials: "include",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      return { status: "error", message: `Relay returned HTTP ${response.status} when checking your login.`, uncertain: false };
    }
    session = await readJson(response);
  } catch {
    return { status: "error", message: `Couldn't reach Relay at ${base}. Is it running?`, uncertain: false };
  }
  const user = session?.user as { email?: unknown; needsRegistration?: unknown } | undefined;
  if (typeof user?.email !== "string" || !user.email) {
    return { status: "signedOut", message: "Sign in to Relay in this browser, then submit again." };
  }
  if (user.needsRegistration) {
    return { status: "signedOut", message: "Finish registering your Relay account, then submit again." };
  }

  // 2. Place the order. From here on a lost response means it may have been created.
  let response: Response;
  try {
    response = await fetchImpl(`${base}/api/orders/place`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return {
      status: "error",
      message: "No answer from Relay. Check Relay's order table before submitting again.",
      uncertain: true,
    };
  }

  const data = await readJson(response);
  if (response.status === 401) {
    return { status: "signedOut", message: "Sign in to Relay in this browser, then submit again." };
  }
  if (response.status === 403) {
    // Signed in, but admin-service gives this account no Relay (EV_OMS) role.
    return {
      status: "error",
      message: "Your Relay account doesn't have ordering access. Ask a software lead to add your Relay role.",
      uncertain: false,
    };
  }
  if (!response.ok) {
    const reason = typeof data?.error === "string" ? data.error : `HTTP ${response.status}`;
    return { status: "error", message: `Relay couldn't create the order: ${reason}`, uncertain: response.status >= 500 };
  }
  if (data?.needsApproval) {
    const exceeded = Array.isArray(data.exceededSubteams)
      ? data.exceededSubteams.filter((team): team is string => typeof team === "string")
      : [];
    return { status: "needsApproval", orderName: payload.orderName, exceededSubteams: exceeded };
  }
  return { status: "created", orderName: payload.orderName };
}

// The last submit's outcome, kept in session storage (cleared when the browser closes)
// so a reopened popup shows it and can't accidentally submit twice.

const OUTCOME_KEY = "lastSubmit";

/** How long a "submitting" entry blocks a new submit if the background died mid-request. */
const STALE_SUBMIT_MS = 2 * TIMEOUT_MS + 5_000;

export async function saveOutcome(outcome: SubmitOutcome, pageUrl: string): Promise<void> {
  await browser.storage.session.set({ [OUTCOME_KEY]: { outcome, pageUrl } });
}

export async function loadOutcome(): Promise<{ outcome: SubmitOutcome; pageUrl: string } | null> {
  const stored = await browser.storage.session.get(OUTCOME_KEY);
  const value = stored[OUTCOME_KEY] as { outcome: SubmitOutcome; pageUrl: string } | undefined;
  if (!value) return null;
  if (value.outcome.status === "submitting" && Date.now() - value.outcome.startedAt > STALE_SUBMIT_MS) {
    return {
      pageUrl: value.pageUrl,
      outcome: {
        status: "error",
        message: "The last submit didn't finish. Check Relay's order table before submitting again.",
        uncertain: true,
      },
    };
  }
  return value;
}

export async function clearOutcome(): Promise<void> {
  await browser.storage.session.remove(OUTCOME_KEY);
}

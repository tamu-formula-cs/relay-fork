// Extension settings, stored in chrome.storage.sync so they follow the user's Chrome profile.
//
// Store (release) builds always use production Relay: the Web Store version only has
// permission for that site, and a "localhost" left in synced storage by a dev build would
// otherwise follow the member to the store version and break it. Only dev builds
// (`npm run dev`) let you pick another Relay URL in Settings.

export const LOCAL_RELAY_URL = "http://localhost:3000";
export const PRODUCTION_RELAY_URL = "https://relay.tamuformulaelectric.com";

/** True for `npm run dev`; false for `npm run build` / `npm run zip` (what goes to the store). */
export const IS_DEV_BUILD = import.meta.env.DEV;

export const DEFAULT_RELAY_URL = IS_DEV_BUILD ? LOCAL_RELAY_URL : PRODUCTION_RELAY_URL;

const RELAY_URL_KEY = "relayUrl";

export async function getRelayUrl(): Promise<string> {
  if (!IS_DEV_BUILD) return PRODUCTION_RELAY_URL;
  const stored = await browser.storage.sync.get(RELAY_URL_KEY);
  const value = stored[RELAY_URL_KEY];
  return typeof value === "string" && value !== "" ? value : DEFAULT_RELAY_URL;
}

/** Validates and saves the Relay URL (dev builds only). Returns the normalized URL (no trailing slash). */
export async function setRelayUrl(input: string): Promise<string> {
  if (!IS_DEV_BUILD) throw new Error("This version of the extension always uses production Relay.");
  const url = new URL(input.trim()); // throws on invalid input
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("The URL must start with http:// or https://");
  }
  const normalized = url.origin;
  await browser.storage.sync.set({ [RELAY_URL_KEY]: normalized });
  return normalized;
}

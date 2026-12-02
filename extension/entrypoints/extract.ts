// Injected into the active tab by the background worker, only when the user
// opens the popup (activeTab + scripting). Not a persistent content script.
// The value returned from main() is passed back to executeScript's caller.

import { runExtractors } from "@/lib/extractors";

export default defineUnlistedScript(() => {
  return runExtractors(document, location.href);
});

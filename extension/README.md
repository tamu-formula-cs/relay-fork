# Relay Order Capture (Chrome extension)

Reads the vendor page you're on and prefills a Relay order request. See `relay-extension-report` for the full plan.

## Run it

```bash
cd extension
npm install
npm run dev     # opens a Chrome window with the extension loaded and hot reload
```

Or load a production build by hand:

```bash
npm run build
```

Then in Chrome go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick `extension/.output/chrome-mv3`.

## Supported sites

| Site | Product page | Quantity from product page | Cart |
|---|---|---|---|
| McMaster-Carr | ✅ | ✅ | ✅ |
| Mouser | ✅ (price break for the quantity) | ✅ | ✅ |
| Amazon | ✅ | ✅ | ✅ (no manufacturer part numbers in the cart) |
| DigiKey | ✅ (price for the quantity) | ✅ | ✅ |
| Walmart | basic (generic extractor + item number) | n/a, the page has no quantity box (always 1) | ✅ |
| Home Depot | ✅ | ✅ | ✅ |
| Any other shop | generic extractor if it publishes product data, otherwise AI lookup with your own key | always 1 | no |

Each vendor rule has a test against a page saved from the real site (`test/fixtures/`). Carts with
more than one line go to Relay with **Open in Relay**; **Submit to Relay** is for single items.

To add or fix a vendor: save its product or cart page in Chrome (Cmd+S, **Webpage, Complete**),
delete the `_files` folder, put the `.html` in `test/fixtures/`, and add a test next to
`test/carts.test.ts`.

## Layout

- `entrypoints/popup/`: the popup that shows the extracted order as editable fields, with **Open in Relay** (prefills Relay's order form) and, for single items, **Submit to Relay** (creates the order directly)
- `entrypoints/background.ts`: injects `extract.js` into the active tab when the popup opens, and runs direct submits so they finish even if the popup closes
- `lib/llm.ts`: optional AI lookup for missing details, using the member's own ChatGPT (OpenAI) or Claude (Anthropic) API key (provider and key set in Settings, kept in this browser only, each key sent only to its own provider)
- `lib/submit.ts`: builds the `/api/orders/place` request and sends it with your Relay login cookie
- `entrypoints/extract.ts`: runs the extractor pipeline inside the vendor page
- `entrypoints/options/`: settings page (Relay URL, stored in `chrome.storage.sync`)
- `lib/extractors/`: extractors; `vendors/` has McMaster-Carr, Amazon and DigiKey rules, `structured.ts` reads JSON-LD and meta tags for every other shop
- `../shared/extracted-order.ts`: the `ExtractedOrder` type shared with Relay

Relay's `tsconfig.json` excludes this folder so `next build` doesn't type-check extension code.

## Dev build vs store build

- `npm run dev`: development build. Defaults to local Relay (`http://localhost:3000`), and
  Settings lets you pick any Relay URL.
- `npm run build` / `npm run zip`: store build. Always uses production Relay
  (`https://relay.tamuformulaelectric.com`), hides the Relay URL setting, and only asks for
  access to production Relay (plus OpenAI or Anthropic if a member adds an AI key).

## Releasing to the Chrome Web Store

1. Raise `version` in `package.json` (the store rejects an upload with the same or a lower
   version than the last one).
2. `npm test && npm run compile && npm run zip`. The upload file is
   `.output/relay-extension-<version>-chrome.zip`.
3. In the Chrome Web Store Developer Dashboard, open the item, go to Package, upload the
   zip, and submit for review. Listing text, permission justifications and privacy answers
   are in `store/listing.md`; the privacy policy is the Relay page `/extension-privacy`.

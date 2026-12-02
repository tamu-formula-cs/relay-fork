# Chrome Web Store listing: Relay Order Capture

Copy these into the Chrome Web Store Developer Dashboard. Fields are in the order the
dashboard shows them.

## Store listing tab

**Name** (from the manifest): Relay Order Capture

**Summary** (from the manifest description, max 132 characters):
Reads the vendor page you are on and prefills a Relay order request for TAMU Formula Electric.

**Description:**

> Relay Order Capture is the ordering helper for TAMU Formula Electric members. Open it on a
> vendor product or cart page and it reads the item name, part number, vendor SKU, quantity
> and price, so you don't have to copy them into Relay by hand.
>
> - Works best on McMaster-Carr, DigiKey, Mouser, Amazon, Walmart and Home Depot, including
>   their cart pages (every line with its quantity).
> - Other stores work when the page publishes standard product data.
> - Submit a single item straight to Relay with delivery location, notes and team cost split,
>   or open Relay with the whole order (or cart) filled in.
> - Optional: check the details with ChatGPT or Claude using your own API key.
>
> You need a Relay account (TAMU Formula Electric members only). The extension only reads a
> page when you open it on that page, and only sends order details to Relay when you click
> Submit or Open in Relay.

**Category:** Productivity (Workflow & Planning)

**Language:** English (United States)

**Graphics:**
- Store icon 128×128: `extension/public/icon/128.png`
- At least one screenshot, 1280×800 or 640×400 (PNG or JPEG). Suggested: the popup open on
  a McMaster-Carr or DigiKey product page with the fields filled in. Take it in a 1280×800
  window, or place a popup screenshot on a plain 1280×800 background.
- Small promo tile 440×280: optional, but the dashboard may ask for it.

**Official URL / Homepage URL:** https://relay.tamuformulaelectric.com

**Support URL:** the team's contact page or email (fill in).

## Privacy practices tab

**Single purpose:**
Capture product details from the vendor page the user is on and create order requests in
TAMU Formula Electric's Relay ordering system.

**Permission justifications:**

| Permission | Justification |
|---|---|
| `activeTab` | Reads the vendor page the user is on, only after they click the extension icon, to find the product details for the order. |
| `scripting` | Runs the page-reading script in that tab (only after the click) and, when the user asks for AI help, reads the page's visible text. |
| `storage` | Saves the user's settings (AI provider and optional API key) and the status of the last order submission so it survives the popup closing. |
| Host permission `https://relay.tamuformulaelectric.com/*` | Sends the order to the team's Relay ordering system using the member's existing Relay sign-in. |
| Optional host permissions `https://api.openai.com/*`, `https://api.anthropic.com/*` | Requested only if the user saves their own OpenAI or Anthropic API key, to ask that provider to read product details from the page. |

**Remote code:** No, I am not using remote code. All code is in the package; the only network
requests are data requests to Relay and, if the user enables it, to OpenAI or Anthropic.

**Data usage** (tick these):
- Website content: yes (product details read from the page; page text if the user asks AI).
- Authentication information: yes (the user's own AI API key, stored locally and sent only to
  that provider).
- Everything else: no.

Certify all three: not sold to third parties, not used for unrelated purposes, not used for
creditworthiness or lending.

**Privacy policy URL:** https://relay.tamuformulaelectric.com/extension-privacy
(the page is `app/extension-privacy/page.tsx` in the Relay repo; it must be deployed before
you submit).

## Distribution tab

**Visibility:** Unlisted (only people with the link can find and install it).

**Regions:** United States is enough; all regions is fine too.

## Notes for the reviewer (Test instructions field)

> This extension is for members of the TAMU Formula Electric team and works with the team's
> ordering system, Relay, which requires a team account. Page reading can be tested without
> an account: open a product page such as
> https://www.mcmaster.com/4690A611/ or https://www.digikey.com/en/products/detail/xp-power/HPT5K0TS400/28771390,
> click the extension icon, and the popup shows the name, part number, quantity and price.
> "Open in Relay" and "Submit to Relay" need a Relay sign-in. The AI check is optional and
> needs the tester's own OpenAI or Anthropic API key.

If the review is rejected because the reviewer can't sign in, provide a test Relay account in
this field.

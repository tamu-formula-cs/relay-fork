// Privacy policy for the Relay Order Capture Chrome extension (extension/ in this repo).
// Public on purpose: the Chrome Web Store links to it, so it must load without signing in.
// Keep it in step with what the extension does (extension/store/listing.md, extension/lib/).

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Relay Order Capture: Privacy Policy',
};

const LAST_UPDATED = 'November 30, 2026';

export default function ExtensionPrivacyPage() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '40px 20px', lineHeight: 1.6 }}>
      <h1>Relay Order Capture: Privacy Policy</h1>
      <p>Last updated: {LAST_UPDATED}</p>

      <p>
        Relay Order Capture is a Chrome extension made by TAMU Formula Electric for its members. It
        reads product details from vendor pages and creates order requests in Relay, the team&apos;s
        ordering system. This policy explains what the extension reads, where that information
        goes, and what it stores.
      </p>

      <h2>What the extension reads</h2>
      <p>
        The extension reads a web page only when you click its icon while on that page. It reads
        the product details on the page (such as item name, part number, vendor item number,
        quantity and price) inside your browser. It does not read pages in the background, and it
        does not record your browsing history.
      </p>

      <h2>Where information is sent</h2>
      <ul>
        <li>
          <strong>Relay.</strong> When you click &quot;Submit to Relay&quot; or &quot;Open in
          Relay&quot;, the order details you see in the extension (items, vendor, delivery
          location, notes and team cost split) are sent to Relay at
          relay.tamuformulaelectric.com, using your existing Relay sign-in.
        </li>
        <li>
          <strong>AI providers (optional).</strong> If you save your own OpenAI or Anthropic API
          key in the extension&apos;s settings and click &quot;Check details with AI&quot;, the
          address of the current page and up to 12,000 characters of its visible text are sent to
          the provider you chose (OpenAI or Anthropic), together with your key. That provider&apos;s
          own privacy policy applies to that request. Nothing is sent to an AI provider unless you
          set this up and click the button.
        </li>
      </ul>
      <p>
        The extension sends nothing else anywhere. It has no analytics, tracking or advertising,
        and the information is never sold or shared with anyone else.
      </p>

      <h2>What is stored in your browser</h2>
      <ul>
        <li>
          Your AI provider choice and API key, if you add one. These stay in this browser only
          (they are not synced to your other devices) and are stored unencrypted, so remove the
          key in the extension&apos;s settings when using a shared computer.
        </li>
        <li>
          The result of your most recent order submission, so it is still shown if the popup
          closes. It is cleared when you close the browser.
        </li>
      </ul>
      <p>
        Uninstalling the extension deletes everything it stored. Orders you submitted stay in
        Relay, like orders entered in Relay directly.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about this policy or the extension: contact the TAMU Formula Electric software
        team.
      </p>
    </main>
  );
}

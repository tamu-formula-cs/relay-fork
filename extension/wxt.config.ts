import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'wxt';

const here = fileURLToPath(new URL('.', import.meta.url));

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  // Store builds (`npm run build` / `npm run zip`) ask only for what the Web Store version
  // uses; dev builds (`npm run dev`) also reach local Relay and any Relay URL set in Settings.
  manifest: ({ mode }) => {
    const dev = mode === 'development';
    return {
      name: 'Relay Order Capture',
      description:
        'Reads the vendor page you are on and prefills a Relay order request for TAMU Formula Electric.',
      homepage_url: 'https://relay.tamuformulaelectric.com',
      // activeTab + scripting: the extension only reads a page when you open the popup on it.
      permissions: ['activeTab', 'scripting', 'storage'],
      // Relay itself: lets the background submit orders with your Relay login (no CORS, no tab injection).
      host_permissions: dev
        ? ['http://localhost:3000/*', 'https://relay.tamuformulaelectric.com/*']
        : ['https://relay.tamuformulaelectric.com/*'],
      // Asked for only when a member saves an AI key in Settings (see lib/llm.ts).
      // Dev builds also allow any other Relay URL set in Settings.
      optional_host_permissions: dev
        ? ['https://*/*', 'http://localhost/*', 'http://127.0.0.1/*']
        : ['https://api.openai.com/*', 'https://api.anthropic.com/*'],
    };
  },
  // WXT's dev server defaults to port 3000, which is Relay's port. Keep them apart.
  dev: {
    server: {
      port: 3100,
      origin: 'http://localhost:3100',
      strictPort: true,
    },
  },
  vite: () => ({
    server: {
      fs: {
        // Allow the dev server to load ../shared (the ExtractedOrder type shared with Relay).
        allow: [resolve(here), resolve(here, '../shared')],
      },
    },
  }),
});

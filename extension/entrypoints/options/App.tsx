import { useEffect, useState } from "react";
import {
  DEFAULT_RELAY_URL,
  IS_DEV_BUILD,
  LOCAL_RELAY_URL,
  PRODUCTION_RELAY_URL,
  getRelayUrl,
  setRelayUrl,
} from "@/lib/settings";
import {
  AI_PROVIDERS,
  getApiKey,
  getProvider,
  removeApiKey,
  setApiKey,
  setProvider,
  type AiProvider,
} from "@/lib/llm";

/** Optional AI provider and key for the AI lookup. Each member brings their own; see lib/llm.ts. */
function ApiKeySection() {
  const [provider, setProviderState] = useState<AiProvider>("openai");
  const [input, setInput] = useState("");
  const [saved, setSaved] = useState<Record<AiProvider, boolean>>({ openai: false, anthropic: false });
  const [message, setMessage] = useState<{ kind: "saved" | "error"; text: string } | null>(null);
  const { company, label, origin, keyHint } = AI_PROVIDERS[provider];

  useEffect(() => {
    getProvider().then(setProviderState);
    Promise.all([getApiKey("openai"), getApiKey("anthropic")]).then(([openai, anthropic]) =>
      setSaved({ openai: openai !== null, anthropic: anthropic !== null }),
    );
  }, []);

  async function choose(next: AiProvider) {
    await setProvider(next);
    setProviderState(next);
    setInput("");
    setMessage({ kind: "saved", text: `AI lookup will use ${AI_PROVIDERS[next].label}.` });
  }

  async function save() {
    const key = input.trim();
    if (!key) return;
    try {
      // Ask for access now, while the user is clicking, so the popup doesn't have to.
      const allowed = await browser.permissions.request({ origins: [origin] });
      await setApiKey(provider, key);
      setInput("");
      setSaved((current) => ({ ...current, [provider]: true }));
      setMessage({
        kind: "saved",
        text: allowed
          ? `${company} key saved in this browser.`
          : `Key saved, but ${company} access was declined. You'll be asked again the first time you use AI lookup.`,
      });
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof Error ? error.message : "Couldn't save the key." });
    }
  }

  async function remove() {
    await removeApiKey(provider);
    setSaved((current) => ({ ...current, [provider]: false }));
    setMessage({ kind: "saved", text: `${company} key removed from this browser.` });
  }

  return (
    <section>
      <h2>AI lookup (optional)</h2>
      <p className="muted">
        When a page doesn't show all the product details, the popup can ask an AI to read them
        from the page. Use your own API key: the popup then sends the page's address and visible
        text to the provider you pick, billed to your account. Nothing is sent to Relay.
      </p>
      <fieldset className="plain">
        <legend>Provider</legend>
        {(Object.keys(AI_PROVIDERS) as AiProvider[]).map((id) => (
          <label key={id} className="radio">
            <input type="radio" name="provider" checked={provider === id} onChange={() => choose(id)} />
            {AI_PROVIDERS[id].label}
            {saved[id] ? " (key saved)" : ""}
          </label>
        ))}
      </fieldset>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label>
          {company} API key
          <input
            type="password"
            autoComplete="off"
            maxLength={300}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setMessage(null);
            }}
            placeholder={saved[provider] ? `Key saved in this browser` : keyHint}
          />
        </label>
        <div className="actions" style={{ justifyContent: "flex-start" }}>
          <button type="submit" className="primary" disabled={!input.trim()}>
            {saved[provider] ? "Replace key" : "Save key"}
          </button>
          {saved[provider] && (
            <button type="button" onClick={remove}>
              Remove key
            </button>
          )}
        </div>
      </form>
      {message && <p className={message.kind === "saved" ? "saved" : "error"}>{message.text}</p>}
      <p className="muted">
        Using {label}. Keys stay in this browser only (they don't sync to your other devices) and
        are stored unencrypted, so remove them on shared computers.
      </p>
    </section>
  );
}

/** Relay URL picker. Only in dev builds; the store version always uses production Relay. */
function RelayUrlSection() {
  const [value, setValue] = useState("");
  const [message, setMessage] = useState<{ kind: "saved" | "error"; text: string } | null>(null);

  useEffect(() => {
    getRelayUrl().then(setValue);
  }, []);

  async function save(url: string) {
    try {
      const saved = await setRelayUrl(url);
      setValue(saved);
      setMessage({ kind: "saved", text: `Saved. The extension will use ${saved}.` });
    } catch (error) {
      setMessage({
        kind: "error",
        text: error instanceof Error ? error.message : "That isn't a valid URL.",
      });
    }
  }

  return (
    <section>
      <h2>Relay URL (dev build only)</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(value);
        }}
      >
        <label>
          Relay URL
          <input
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setMessage(null);
            }}
            placeholder={DEFAULT_RELAY_URL}
          />
        </label>
        <div className="actions" style={{ justifyContent: "flex-start" }}>
          <button type="submit" className="primary">
            Save
          </button>
          <button type="button" onClick={() => save(LOCAL_RELAY_URL)}>
            Use local ({LOCAL_RELAY_URL})
          </button>
          <button type="button" onClick={() => save(PRODUCTION_RELAY_URL)}>
            Use production
          </button>
        </div>
      </form>
      {message && <p className={message.kind === "saved" ? "saved" : "error"}>{message.text}</p>}
      <p className="muted">
        Use the local URL while developing (run <code>npm run dev</code> in the Relay repo). This
        setting syncs across your Chrome profile.
      </p>
    </section>
  );
}

function App() {
  return (
    <main className="options">
      <h1>Relay Order Capture Settings</h1>
      {IS_DEV_BUILD ? (
        <RelayUrlSection />
      ) : (
        <p className="muted">
          Orders are sent to <code>{PRODUCTION_RELAY_URL}</code>. Sign in there with your TAMU
          account before submitting from the extension.
        </p>
      )}
      <ApiKeySection />
    </main>
  );
}

export default App;

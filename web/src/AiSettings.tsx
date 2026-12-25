import { useEffect, useState } from "react";
import type { AiModel, AiProvider, AiSettingsPublic, AiSettingsUpdate } from "./api";
import { plural, rich, saveLanguage, t, useLanguage, type MessageKey } from "./i18n";

/** Each language is named in itself, so it can be found from either one. */
const LANGUAGES = [
  { id: "en", name: "English" },
  { id: "de", name: "Deutsch" },
] as const;

function LanguageSetting() {
  const language = useLanguage();
  return (
    <section className="block">
      <h3>{t("language.title")}</h3>
      <div className="filters" role="group" aria-label={t("language.title")}>
        {LANGUAGES.map((item) => (
          <button key={item.id} type="button" className="chip" lang={item.id} aria-pressed={language === item.id} onClick={() => saveLanguage(item.id)}>
            {item.name}
          </button>
        ))}
      </div>
    </section>
  );
}

/** A status line kept as its key, so it follows the language. `text` is what the server or the browser said. */
type Message = { key: MessageKey; params?: Record<string, string | number> } | { text: string };

function say(message: Message | null): string {
  if (!message) return "";
  return "text" in message ? message.text : t(message.key, message.params);
}

function failure(reason: unknown, key: MessageKey): Message {
  return reason instanceof Error ? { text: reason.message } : { key };
}

const PRESETS: { label: MessageKey; provider: AiProvider; baseUrl: string }[] = [
  {
    label: "ai.presetOllama",
    provider: "openai",
    baseUrl: "http://127.0.0.1:11434/v1",
  },
  {
    label: "ai.presetLmStudio",
    provider: "openai",
    baseUrl: "http://127.0.0.1:1234/v1",
  },
  {
    label: "ai.presetOpenAi",
    provider: "openai",
    baseUrl: "https://api.openai.com/v1",
  },
  {
    label: "ai.presetAnthropic",
    provider: "anthropic",
    baseUrl: "https://api.anthropic.com",
  },
];

function parseUrlParts(raw: string): { hostname: string; port: string } {
  try {
    const parsed = new URL(raw);
    return { hostname: parsed.hostname.toLowerCase(), port: parsed.port };
  } catch {
    return { hostname: "", port: "" };
  }
}

export function AiSettingsForm({
  initial,
  onSave,
  onTest,
  onLoadModels,
}: {
  initial: AiSettingsPublic;
  onLoadModels?: (body: AiSettingsUpdate) => Promise<{ models: AiModel[] }>;
  onSave: (body: AiSettingsUpdate) => Promise<AiSettingsPublic>;
  onTest: (body: AiSettingsUpdate) => Promise<{ ok: boolean; model: string; latencyMs: number; error?: string }>;
}) {
  const [provider, setProvider] = useState<AiProvider>(initial.provider);
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl);
  const [model, setModel] = useState(initial.model);
  const [apiKey, setApiKey] = useState("");
  const [clearApiKey, setClearApiKey] = useState(false);
  const [autoExtractOnSave, setAutoExtractOnSave] = useState(initial.autoExtractOnSave);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<Message | null>(null);
  const [failed, setError] = useState<Message | null>(null);

  const [models, setModels] = useState<AiModel[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelError, setModelError] = useState<Message | null>(null);
  const [reloadModels, setReloadModels] = useState(0);
  const [manualModel, setManualModel] = useState(false);

  useEffect(() => {
    let active = true;
    setModels([]);
    setModelError(null);
    setLoadingModels(provider !== "none" && Boolean(onLoadModels));
    if (provider === "none" || !onLoadModels) return;
    const timer = window.setTimeout(() => {
      void onLoadModels({ provider, baseUrl, ...(clearApiKey ? { clearApiKey: true } : apiKey.trim() ? { apiKey: apiKey.trim() } : {}) })
        .then((result) => {
          if (active) setModels(result.models);
        })
        .catch((reason: unknown) => {
          if (active) setModelError(failure(reason, "ai.loadModelsFailed"));
        })
        .finally(() => { if (active) setLoadingModels(false); });
    }, 350);
    return () => { active = false; window.clearTimeout(timer); };
  }, [provider, baseUrl, apiKey, clearApiKey, reloadModels, onLoadModels]);

  function currentPayload(): AiSettingsUpdate {
    return {
      provider,
      baseUrl,
      model,
      autoExtractOnSave,
      ...(clearApiKey ? { clearApiKey: true } : apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
    };
  }

  const statusMsg = say(status);
  const error = say(failed);

  return (
    <div className="panel">
      <p className="kicker">{t("ai.kicker")}</p>
      <h2>{t("ai.title")}</h2>
      <p className="lede">{t("ai.lede")}</p>

      <div className="filters" style={{ marginBottom: 12 }}>
        {PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            className="chip"
            onClick={() => {
              setProvider(preset.provider);
              setBaseUrl(preset.baseUrl);
              if (preset.provider !== provider) {
                setModel("");
                setManualModel(false);
              }
              setStatus(null);
              setError(null);
            }}
          >
            {t(preset.label)}
          </button>
        ))}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          setBusy(true);
          setError(null);
          setStatus(null);
          void onSave(currentPayload())
            .then((saved) => {
              setApiKey("");
              setClearApiKey(false);
              setStatus(saved.configured ? { key: "ai.saved", params: { provider: saved.provider, model: saved.model } } : { key: "ai.savedDisabled" });
            })
            .catch((reason: unknown) => {
              setError(failure(reason, "ai.saveFailed"));
            })
            .finally(() => setBusy(false));
        }}
      >
        <div className="fields">
          <label>
            {t("ai.provider")}
            <select
              value={provider}
              onChange={(event) => {
                const next = event.target.value as AiProvider;
                setProvider(next);
                setModel("");
                setManualModel(false);
                const current = parseUrlParts(baseUrl);
                if (next === "anthropic" && current.port === "11434") {
                  setBaseUrl("https://api.anthropic.com");
                } else if (next === "openai" && current.hostname === "api.anthropic.com") {
                  setBaseUrl("http://127.0.0.1:11434/v1");
                }
              }}
            >
              <option value="none">{t("ai.providerNone")}</option>
              <option value="openai">{t("ai.providerOpenAi")}</option>
              <option value="anthropic">{t("ai.providerAnthropic")}</option>
            </select>
          </label>

          {provider !== "none" ? (
            <>
              <div className="pair">
                <label>
                  {t("ai.baseUrl")}
                  <input
                    value={baseUrl}
                    onChange={(event) => setBaseUrl(event.target.value)}
                    placeholder={provider === "anthropic" ? "https://api.anthropic.com" : "http://127.0.0.1:11434/v1"}
                  />
                  <small className="meta">
                    {rich("ai.allowedHosts", {
                      ipv4: <code>127.0.0.1</code>,
                      localhost: <code>{"localhost"}</code>,
                      docker: <code>{"host.docker.internal"}</code>,
                      openai: <code>{"api.openai.com"}</code>,
                      anthropic: <code>{"api.anthropic.com"}</code>,
                    })}
                  </small>
                </label>
                <label>
                  {t("ai.modelName")}
                  <select
                    aria-label={t("ai.modelName")}
                    value={manualModel ? "__manual__" : model}
                    onChange={(event) => {
                      if (event.target.value === "__manual__") setManualModel(true);
                      else { setManualModel(false); setModel(event.target.value); }
                    }}
                    aria-busy={loadingModels}
                  >
                    <option value="">{loadingModels ? t("ai.loadingModels") : t("ai.selectModel")}</option>
                    {model && !models.some((item) => item.id === model) ? <option value={model}>{t("ai.currentModel", { model })}</option> : null}
                    {models.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    <option value="__manual__">{t("ai.manualOption")}</option>
                  </select>
                </label>
              </div>
              {manualModel ? <label>{t("ai.customModel")}<input value={model} onChange={(event) => setModel(event.target.value)} /></label> : null}
              <div className="row-actions">
                <button type="button" className="text-button" disabled={loadingModels} onClick={() => setReloadModels((value) => value + 1)}>{t("ai.refreshModels")}</button>
                <span className="meta" role="status">{loadingModels ? t("ai.loadingModels") : say(modelError) || (models.length ? plural(models.length, "ai.modelsAvailable.one", "ai.modelsAvailable.other") : t("ai.noModels"))}</span>
              </div>

              <label>
                {provider === "openai" ? t("ai.apiKeyOptional") : t("ai.apiKeyRequired")}
                <input
                  type="password"
                  autoComplete="off"
                  value={apiKey}
                  onChange={(event) => {
                    setApiKey(event.target.value);
                    if (event.target.value) setClearApiKey(false);
                  }}
                  placeholder={
                    clearApiKey
                      ? t("ai.keyCleared")
                      : initial.apiKeyPreview
                        ? initial.apiKeySource === "env" // pragma: allowlist secret
                          ? t("ai.keyFromEnv", { preview: initial.apiKeyPreview })
                          : t("ai.keyStored", { preview: initial.apiKeyPreview })
                        : t("ai.keyPaste")
                  }
                />
              </label>

              {initial.encryptionEnabled === false ? (
                <p className="meta">
                  {rich("ai.noEncryption", { variable: <code>{"DB_ENCRYPTION_KEY"}</code> })}
                </p>
              ) : null}

              {initial.hasApiKey && initial.apiKeySource === "env" ? ( // pragma: allowlist secret
                <p className="meta">
                  {rich("ai.usingEnv", { variable: <code>{"AI_API_KEY"}</code>, file: <code>{".env"}</code>, preview: initial.apiKeyPreview })}
                </p>
              ) : null}

              {initial.hasApiKey && initial.apiKeySource !== "env" && !clearApiKey ? ( // pragma: allowlist secret
                <div className="row-actions">
                  <span className="meta">{t("ai.storedKey", { preview: initial.apiKeyPreview ?? "" })}</span>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setClearApiKey(true);
                      setApiKey("");
                    }}
                  >
                    {t("ai.clearKey")}
                  </button>
                </div>
              ) : null}

              <div className="choice">
                <label>
                  <input
                    type="checkbox"
                    checked={autoExtractOnSave}
                    onChange={(event) => setAutoExtractOnSave(event.target.checked)}
                  />
                  {t("ai.autoExtract")}
                </label>
              </div>
            </>
          ) : null}
        </div>

        {error ? <p className="error">{error}</p> : null}
        {statusMsg ? <p className="note">{statusMsg}</p> : null}

        <div className="row-actions" style={{ marginTop: 14 }}>
          <button className="primary" type="submit" disabled={busy}>
            {busy ? t("common.saving") : t("ai.save")}
          </button>
          {provider !== "none" ? (
            <button
              className="quiet"
              type="button"
              disabled={testing}
              onClick={() => {
                setTesting(true);
                setError(null);
                setStatus(null);
                void onTest(currentPayload())
                  .then((res) => {
                    if (res.ok) {
                      setStatus({ key: "ai.connected", params: { model: res.model, latency: res.latencyMs } });
                    } else {
                      setError(res.error ? { text: res.error } : { key: "ai.testFailed" });
                    }
                  })
                  .catch((reason: unknown) => {
                    setError(failure(reason, "ai.testFailed"));
                  })
                  .finally(() => setTesting(false));
              }}
            >
              {testing ? t("ai.testing") : t("ai.test")}
            </button>
          ) : null}
        </div>
      </form>

      <LanguageSetting />

      <section className="block" style={{ marginTop: 22 }}>
        <h3>{t("ai.mcpTitle")}</h3>
        <p className="meta">{t("ai.mcpIntro")}</p>
        <p className="note">
          <strong>{t("ai.mcpStdio")}</strong> {t("ai.mcpStdioNote")}
        </p>
        <pre className="code-box">{`{
  "mcpServers": {
    "duomogrid": {
      "command": "npm",
      "args": ["run", "--silent", "mcp"]
    }
  }
}`}</pre>
        <p className="note">
          <strong>{t("ai.mcpHttp")}</strong> {t("ai.mcpHttpNote")}
        </p>
        <pre className="code-box">{`POST /mcp
Authorization: Bearer <INGEST_TOKEN>
Content-Type: application/json`}</pre>
      </section>
    </div>
  );
}

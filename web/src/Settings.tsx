import { useEffect, useState, type ReactNode } from "react";
import { copyText } from "./copy";
import { NUMBER_SAMPLES, saveNumberStyle, useNumberStyle } from "./format";
import { saveLanguage, t, useLanguage, type MessageKey } from "./i18n";
import { PhoneAndBrowser } from "./PhoneAndBrowser";
import { formatRoute } from "./route";
import { saveThemeChoice, useThemeChoice } from "./theme";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { Chip } from "./ui/Chip";
import { useAutoSave } from "./ui/useAutoSave";
import "./settings.css";

/** Each language is named in itself, so it can be found from either one. */
const LANGUAGES = [
  { id: "en", name: "English" },
  { id: "de", name: "Deutsch" },
] as const;

const THEMES = [
  { id: "system", name: "theme.system" },
  { id: "light", name: "theme.light" },
  { id: "dark", name: "theme.dark" },
] as const satisfies readonly { id: string; name: MessageKey }[];

const NUMBER_STYLES = ["en", "de"] as const;

const SECTIONS = [
  { id: "calendar", title: "calendar.title" },
  { id: "model", title: "ai.title" },
  { id: "tools", title: "ai.mcpTitle" },
  { id: "people", title: "people.title" },
  { id: "places", title: "places.title" },
  { id: "rent-indexes", title: "rentIndex.title" },
  { id: "desk", title: "desk.title" },
  { id: "phone-and-browser", title: "phone.title" },
] as const satisfies readonly { id: string; title: MessageKey }[];

type SectionId = (typeof SECTIONS)[number]["id"];

const STDIO_CONFIG = `{
  "mcpServers": {
    "duomogrid": {
      "command": "npm",
      "args": ["run", "--silent", "mcp"]
    }
  }
}`;

const HTTP_CONFIG = `POST /mcp
Authorization: Bearer <INGEST_TOKEN>
Content-Type: application/json`;

export function Settings({
  section,
  session,
  onForgetToken,
  model,
  people,
  calendar,
  places,
  rentIndexes,
}: {
  /** The card the address names. */
  section?: string;
  session: "token" | "proxy";
  onForgetToken: () => void;
  /** The language model's form, once its settings have loaded. */
  model: ReactNode;
  /** The household's names, once they have loaded. */
  people?: ReactNode;
  /** The calendar feed's card. */
  calendar?: ReactNode;
  /** The household's places, once they have loaded. */
  places?: ReactNode;
  /** The loaded rent indexes, once they have loaded. */
  rentIndexes?: ReactNode;
}) {
  const content: Partial<Record<SectionId, ReactNode>> = { model, calendar, people, places, "rent-indexes": rentIndexes };
  const shown = SECTIONS.filter((item) => !(item.id in content) || content[item.id]);
  const present = shown.some((item) => item.id === section);

  useEffect(() => {
    if (section && present) document.getElementById(`settings-${section}`)?.scrollIntoView?.();
  }, [section, present]);

  const card = (id: SectionId, children: ReactNode) => (
    <Card id={`settings-${id}`} className="settings-card">
      {children}
    </Card>
  );

  return (
    <div className="settings">
      <nav className="settings-nav" aria-label={t("settings.sections")}>
        {shown.map((item) => (
          <a key={item.id} href={formatRoute({ screen: "settings", section: item.id })} aria-current={section === item.id ? "true" : undefined}>
            {t(item.title)}
          </a>
        ))}
        <a className="settings-nav-note" href={formatRoute({ screen: "assumptions" })}>
          {t("settings.seeAssumptions")}
        </a>
      </nav>
      <div className="settings-cards">
        <h1>{t("nav.settings")}</h1>
        {/* Below 1200 px the navigation has no entry for the assumptions. */}
        <div className="settings-links">
          <a href={formatRoute({ screen: "assumptions" })}>
            <span>{t("nav.assumptions")}</span>
            <span aria-hidden="true">›</span>
          </a>
        </div>
        {calendar ? card("calendar", calendar) : null}
        {model ? card("model", model) : null}
        {card("tools", <OtherTools />)}
        {people ? card("people", people) : null}
        {places ? card("places", places) : null}
        {rentIndexes ? card("rent-indexes", rentIndexes) : null}
        {card("desk", <ThisDesk session={session} onForgetToken={onForgetToken} />)}
        {card("phone-and-browser", <PhoneAndBrowser />)}
      </div>
    </div>
  );
}

function OtherTools() {
  return (
    <>
      <h2>{t("ai.mcpTitle")}</h2>
      <p className="meta">{t("ai.mcpIntro")}</p>
      <p className="note">
        <strong>{t("ai.mcpStdio")}</strong> {t("ai.mcpStdioNote")}
      </p>
      <Snippet text={STDIO_CONFIG} name={t("ai.mcpStdio")} />
      <p className="note">
        <strong>{t("ai.mcpHttp")}</strong> {t("ai.mcpHttpNote")}
      </p>
      <Snippet text={HTTP_CONFIG} name={t("ai.mcpHttp")} />
    </>
  );
}

function Snippet({ text, name }: { text: string; name: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <div className="snippet">
      <pre className="code-box">{text}</pre>
      <div className="row-actions">
        <Button variant="quiet" aria-label={t("copy.named", { name })} onClick={() => void copyText(text).then(setCopied)}>
          {t("copy.label")}
        </Button>
        <span className={copied === false ? "error" : "meta"} role="status">
          {copied == null ? "" : copied ? t("copy.done") : t("copy.failed")}
        </span>
      </div>
    </div>
  );
}

function ThisDesk({ session, onForgetToken }: { session: "token" | "proxy"; onForgetToken: () => void }) {
  // Kept on the device, so it cannot fail; the toast and its Undo are the same as everywhere.
  const language = useAutoSave({ value: useLanguage(), save: async (next) => saveLanguage(next) });
  // It applies at once and the whole desk shows it, so it has no toast.
  const theme = useThemeChoice();
  const numbers = useAutoSave({ value: useNumberStyle(), save: async (next) => saveNumberStyle(next) });
  return (
    <>
      <h2>{t("desk.title")}</h2>
      <div className="settings-row">
        <div>
          <strong>{t(session === "token" ? "desk.tokenTitle" : "desk.proxyTitle")}</strong>
          <p className="meta">{t(session === "token" ? "desk.tokenText" : "desk.proxyText")}</p>
        </div>
        {session === "token" ? (
          <Button variant="quiet" onClick={onForgetToken}>
            {t("desk.forget")}
          </Button>
        ) : null}
      </div>
      <div className="settings-row">
        <strong>{t("language.title")}</strong>
        <div className="row-actions" role="group" aria-label={t("language.title")}>
          {LANGUAGES.map((item) => (
            <Chip key={item.id} lang={item.id} pressed={language.value === item.id} onPressedChange={() => language.change(item.id)}>
              {item.name}
            </Chip>
          ))}
        </div>
      </div>
      <div className="settings-row">
        <div>
          <strong>{t("theme.title")}</strong>
          <p className="meta">{t("theme.text")}</p>
        </div>
        <div className="row-actions" role="group" aria-label={t("theme.title")}>
          {THEMES.map((item) => (
            <Chip key={item.id} pressed={theme === item.id} onPressedChange={() => saveThemeChoice(item.id)}>
              {t(item.name)}
            </Chip>
          ))}
        </div>
      </div>
      <div className="settings-row">
        <div>
          <strong>{t("numbers.title")}</strong>
          <p className="meta">{t("numbers.text")}</p>
        </div>
        <div className="row-actions" role="group" aria-label={t("numbers.title")}>
          {NUMBER_STYLES.map((id) => (
            <Chip key={id} pressed={numbers.value === id} onPressedChange={() => numbers.change(id)}>
              {NUMBER_SAMPLES[id]}
            </Chip>
          ))}
        </div>
      </div>
    </>
  );
}

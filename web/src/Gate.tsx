/**
 * What stands before the desk: one centred card per state.
 */
import { useId, useState, type ReactNode } from "react";
import { say, t, type Message } from "./i18n";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { useDelayed } from "./useDelayed";
import "./gate.css";

function Gate({ children }: { children: ReactNode }) {
  return (
    <main className="gate">
      <div className="gate-brand">
        <span className="mark">{t("app.name")}</span>
        <p>{t("gate.tagline")}</p>
      </div>
      {children}
    </main>
  );
}

/** Empty for the first 300 ms, so a quick check does not flash. */
export function GateChecking() {
  const slow = useDelayed(300);
  if (!slow) return <main className="gate" />;
  return (
    <Gate>
      <div className="gate-progress" role="status">
        <span className="sr-only">{t("gate.opening")}</span>
        <span className="skeleton gate-line" aria-hidden="true" />
      </div>
    </Gate>
  );
}

type TokenProps = { error: Message | null; typed: string; busy: boolean; onOpen: (token: string) => void };

export function GateToken({ error, typed, busy, onOpen }: TokenProps) {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <Gate>
      <Card className="gate-card">
        <h1>{t("gate.title")}</h1>
        <p className="gate-text">{t("gate.lede")}</p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const token = String(new FormData(event.currentTarget).get("token") ?? "").trim();
            if (token) onOpen(token);
          }}
        >
          <div className="ui-field">
            <label className="ui-field-label" htmlFor={id}>
              {t("gate.token")}
            </label>
            <div className="gate-secret">
              <input
                id={id}
                className="ui-field-input"
                name="token"
                defaultValue={typed}
                type={shown ? "text" : "password"}
                autoComplete="current-password"
                autoCapitalize="off"
                spellCheck={false}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error ${id}-hint` : `${id}-hint`}
              />
              <Button variant="quiet" aria-controls={id} aria-label={shown ? t("gate.hideToken") : t("gate.showToken")} onClick={() => setShown(!shown)}>
                {shown ? t("gate.hide") : t("gate.show")}
              </Button>
            </div>
            {error ? (
              <p className="ui-field-error" id={`${id}-error`} role="alert">
                {say(error)}
              </p>
            ) : null}
            <p className="ui-field-hint" id={`${id}-hint`}>
              {t("gate.hint")}
            </p>
          </div>
          <Button type="submit" disabled={busy} aria-busy={busy || undefined}>
            {t("gate.open")}
          </Button>
        </form>
      </Card>
    </Gate>
  );
}

function GateNotice({ title, text, action, onAction, busy, quiet }: { title: string; text: string; action: string; onAction: () => void; busy?: boolean; quiet?: boolean }) {
  return (
    <Gate>
      <Card className="gate-card">
        <h1>{title}</h1>
        <p className="gate-text">{text}</p>
        <Button variant={quiet ? "quiet" : "primary"} disabled={busy} aria-busy={busy || undefined} onClick={onAction}>
          {action}
        </Button>
      </Card>
    </Gate>
  );
}

export function GateExpired() {
  return <GateNotice title={t("gate.expiredTitle")} text={t("gate.expiredText")} action={t("gate.signIn")} onAction={() => window.location.reload()} />;
}

export function GateUnset({ busy, onCheck }: { busy: boolean; onCheck: () => void }) {
  return <GateNotice title={t("gate.unsetTitle")} text={t("gate.unsetText")} action={t("gate.checkAgain")} onAction={onCheck} busy={busy} quiet />;
}

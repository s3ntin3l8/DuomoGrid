/**
 * The introduction of the apps (docs/design/DESIGN.md, "First start in the apps"): who uses this phone, and how a
 * listing is saved. It shows once per phone, and again from the "This phone" card.
 */
import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { addPerson, rememberPerson, type PeopleResponse } from "./api";
import { failure, say, t, type Message } from "./i18n";
import { inApp, onIos } from "./nativeApp";
import { parseRoute } from "./route";
import { Button } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { Dialog } from "./ui/Dialog";
import { Field } from "./ui/Field";
import "./intro.css";

const KEY = "duomo.introduced";

function introduced(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

function markIntroduced() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // Without storage it comes again at the next start.
  }
}

type Step = "name" | "save";

/** `withName` is fixed when it opens: choosing a name must not take the step away. */
type Shown = { withName: boolean; step: Step };

/**
 * Opens by itself once the desk and the people are read, inside an app that has not shown it, and only when the desk
 * started at the shortlist.
 */
export function useIntroduction(loaded: boolean, people: PeopleResponse | null) {
  const [startedAtList] = useState(() => parseRoute(window.location.hash).screen === "shortlist");
  const [shown, setShown] = useState<Shown | null>(null);
  const offered = useRef(false);

  useEffect(() => {
    if (offered.current || !loaded || !people) return;
    offered.current = true;
    if (!startedAtList || !inApp() || introduced()) return;
    const withName = people.me === null;
    setShown({ withName, step: withName ? "name" : "save" });
  }, [loaded, people]);

  function close() {
    markIntroduced();
    setShown(null);
  }

  return {
    shown,
    close,
    show: () => setShown({ withName: true, step: "name" }),
    next: () => setShown((current) => current && { ...current, step: "save" }),
    /** Back, and Escape: one step back, and from the first step it closes. */
    back: () => {
      // The updater leaves a closed one closed, should a change of screen call this late.
      if (shown?.withName && shown.step === "save") setShown((current) => current && { ...current, step: "name" });
      else close();
    },
  };
}

export function Introduction({
  token,
  people,
  introduction,
  onSkip,
  onChanged,
  onFinish,
}: {
  token: string;
  people: PeopleResponse | null;
  introduction: ReturnType<typeof useIntroduction>;
  onSkip: () => void;
  /** Reads the household again. */
  onChanged: () => Promise<void>;
  onFinish: () => void;
}) {
  const { shown, next, back } = introduction;
  const heading = useRef<HTMLHeadingElement>(null);
  const step = shown?.step;
  // The button that was pressed is gone with its step.
  useEffect(() => heading.current?.focus(), [step]);

  return (
    <Dialog full open={shown !== null} onOpenChange={(open) => (open ? undefined : back())} title={t("intro.title")} initialFocus={heading}>
      {shown && people ? (
        <div className="intro">
          <div className="intro-column">
            {shown.withName ? <Progress step={shown.step} /> : null}
            {shown.step === "name" ? (
              <NameStep
                heading={heading}
                token={token}
                people={people}
                onChanged={onChanged}
                onContinue={next}
                onSkip={() => {
                  onSkip();
                  next();
                }}
              />
            ) : (
              <SaveStep heading={heading} onFinish={onFinish} />
            )}
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}

function Progress({ step }: { step: Step }) {
  const at = step === "name" ? 1 : 2;
  return (
    <div className="intro-dots" role="img" aria-label={t("intro.progress", { step: at })}>
      {[1, 2].map((dot) => (
        <span key={dot} className={dot === at ? "intro-dot intro-dot-on" : "intro-dot"} />
      ))}
    </div>
  );
}

type Heading = { heading: RefObject<HTMLHeadingElement | null> };

function NameStep({
  heading,
  token,
  people,
  onChanged,
  onContinue,
  onSkip,
}: Heading & { token: string; people: PeopleResponse; onChanged: () => Promise<void>; onContinue: () => void; onSkip: () => void }) {
  const [chosen, setChosen] = useState(people.me?.id ?? null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Message | null>(null);
  // The sign-in decides who this is, so there is nothing to choose.
  const byLogin = people.me?.basis === "login" ? people.people.find((person) => person.id === people.me?.id) : undefined;

  function choose(id: string) {
    setRefused(null);
    try {
      rememberPerson(id);
    } catch (reason: unknown) {
      setRefused(failure(reason, "toast.failed"));
      return;
    }
    setChosen(id);
    void onChanged();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!name.trim()) return onContinue();
    setBusy(true);
    setRefused(null);
    try {
      // A toast would lie under this screen, so every failure is said at the field.
      const person = await addPerson(token, name);
      rememberPerson(person.id);
      await onChanged();
      onContinue();
    } catch (reason: unknown) {
      setRefused(failure(reason, "toast.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="intro-step" onSubmit={(event) => void submit(event)}>
      <h1 ref={heading} tabIndex={-1}>
        {t("intro.who")}
      </h1>
      <p className="intro-lede">{t("intro.whoText")}</p>
      {byLogin ? (
        <p>{t("people.byLogin", { name: byLogin.name })}</p>
      ) : (
        <>
          {people.people.length > 0 ? (
            <div className="row-actions" role="group" aria-label={t("intro.who")}>
              {people.people.map((person) => (
                <Chip key={person.id} pressed={person.id === chosen} disabled={busy} onPressedChange={() => choose(person.id)}>
                  {person.name}
                </Chip>
              ))}
            </div>
          ) : null}
          <Field
            label={t(people.people.length > 0 ? "intro.orAdd" : "people.newName")}
            value={name}
            maxLength={80}
            error={say(refused) || undefined}
            onChange={(event) => setName(event.target.value)}
          />
        </>
      )}
      <div className="intro-actions">
        <Button type="submit" disabled={busy || (!byLogin && !chosen && !name.trim())} aria-busy={busy || undefined}>
          {t("intro.continue")}
        </Button>
        {byLogin ? null : (
          <Button variant="quiet" disabled={busy} onClick={onSkip}>
            {t("intro.skip")}
          </Button>
        )}
      </div>
    </form>
  );
}

function SaveStep({ heading, onFinish }: Heading & { onFinish: () => void }) {
  return (
    <div className="intro-step">
      <h1 ref={heading} tabIndex={-1}>
        {t("intro.save")}
      </h1>
      <ol className="intro-list">
        <li>
          <strong>{t("intro.step1")}</strong>
          <span>{t("intro.step1Note")}</span>
        </li>
        <li>
          <strong>{t("intro.step2")}</strong>
        </li>
        <li>
          <strong>{t("intro.step3")}</strong>
          {onIos() ? <span>{t("intro.step3Ios")}</span> : null}
        </li>
      </ol>
      {/* A drawing only: the steps say it in words. */}
      <div className="intro-sheet" aria-hidden="true">
        <span className="intro-grip" />
        <div className="intro-apps">
          <span className="intro-app" />
          <span className="intro-app" />
          <span className="intro-marked">
            <img className="intro-app" src="/favicon.svg" alt="" />
            <span>{t("intro.appName")}</span>
          </span>
          <span className="intro-app" />
        </div>
      </div>
      <div className="intro-actions">
        <Button onClick={onFinish}>{t("intro.open")}</Button>
      </div>
    </div>
  );
}

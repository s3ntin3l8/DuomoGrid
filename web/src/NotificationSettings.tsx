import { useState } from "react";
import { savePerson, sendTestNotification, type Person } from "./api";
import { copyText } from "./copy";
import { say, t } from "./i18n";
import { Button } from "./ui/Button";
import { useWrite } from "./useWrite";
import { usePressed } from "./ui/usePressed";

/** The current person's phone notifications, inside the People card. The topic is theirs alone. */
export function NotificationSettings({ token, person, onChanged }: { token: string; person: Person; onChanged: () => Promise<void> }) {
  const { write, busy, refused, toast } = useWrite(onChanged);
  const topic = person.ntfyTopic;
  const [pressed, press] = usePressed<"test">(busy);

  function turn(on: boolean) {
    void write(async () => {
      await savePerson(token, person.id, { notifications: on });
      // No Undo: turning them on again makes a new topic, which the phone would have to subscribe to.
      toast.done({ key: on ? "notify.turnedOn" : "notify.turnedOff" });
    });
  }

  return (
    <div className="person-row">
      <strong>{t("notify.title")}</strong>
      {!person.ntfyUrl ? (
        <p className="meta">{t("notify.off")}</p>
      ) : (
        <>
          <p className="meta">{t("notify.intro")}</p>
          <div className="choice">
            <label>
              <input type="checkbox" role="switch" checked={Boolean(topic)} disabled={busy} onChange={(event) => turn(event.target.checked)} />
              {t("notify.switch", { name: person.name })}
            </label>
          </div>
          {topic ? (
            <>
              <p className="meta">{t("notify.subscribe", { url: person.ntfyUrl })}</p>
              <pre className="code-box notify-topic">{topic}</pre>
              <div className="row-actions">
                <Topic topic={topic} />
                <Button
                  variant="quiet"
                  disabled={busy}
                  aria-busy={pressed === "test" || undefined}
                  onClick={() => {
                    press("test");
                    void write(async () => {
                      await sendTestNotification(token);
                      toast.done({ key: "notify.testSent" });
                    });
                  }}
                >
                  {t("notify.test")}
                </Button>
              </div>
            </>
          ) : null}
          {refused ? <p className="error">{say(refused)}</p> : null}
        </>
      )}
    </div>
  );
}

function Topic({ topic }: { topic: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <>
      <Button variant="quiet" aria-label={t("copy.named", { name: t("notify.topic") })} onClick={() => void copyText(topic).then(setCopied)}>
        {t("copy.label")}
      </Button>
      <span className={copied === false ? "error" : "meta"} role="status">
        {copied == null ? "" : copied ? t("copy.done") : t("copy.failed")}
      </span>
    </>
  );
}

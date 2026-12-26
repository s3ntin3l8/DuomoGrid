import { useEffect, useState } from "react";
import { failure, say, t, type Message } from "./i18n";
import { Button } from "./ui/Button";

/** The bar of placing mode: which listing gets the point, and the two ways out. Escape cancels. */
export function PlacingBar({
  title,
  where,
  disabled,
  onSet,
  onCancel,
}: {
  title: string;
  where: string;
  /** There is no map to read a point from. */
  disabled: boolean;
  onSet: () => Promise<void>;
  onCancel: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<Message | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !saving) onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [saving, onCancel]);

  async function set() {
    setSaving(true);
    setFailed(null);
    try {
      await onSet();
    } catch (reason: unknown) {
      setFailed(failure(reason, "map.placeFailed"));
    }
    setSaving(false);
  }

  return (
    <section className="placing-bar" aria-label={t("map.placingLabel")}>
      <div className="placing-text">
        <strong>{title}</strong>
        {where ? <span>{where}</span> : null}
        <small>{t("map.placeHint")}</small>
        {failed ? <p className="error" role="alert">{say(failed)}</p> : null}
      </div>
      <div className="placing-actions">
        <Button disabled={disabled || saving} aria-busy={saving || undefined} onClick={() => void set()}>{t("map.setPoint")}</Button>
        <Button variant="quiet" disabled={saving} onClick={onCancel}>{t("map.cancel")}</Button>
      </div>
    </section>
  );
}

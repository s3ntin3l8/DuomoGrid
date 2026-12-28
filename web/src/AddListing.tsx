import { useRef, useState, type FormEvent } from "react";
import { addProblems, EMPTY_DRAFT, newExternalId, newListing, type AddDraft, type AddField } from "./addModel";
import type { NewListing } from "./api";
import { propertyLabel } from "./format";
import { failure, say, t, type Message } from "./i18n";
import { Button } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { Dialog } from "./ui/Dialog";
import { Field } from "./ui/Field";
import "./add.css";

const TYPES = ["apartment", "house", "land", "multi", "other"] as const;

/** The dialog for a home from anywhere but a portal. Each opening starts empty, with an id of its own. */
export function AddListing({
  open,
  onOpenChange,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Saves the listing and shows it. It rejects when the server refused. */
  onAdd: (body: NewListing) => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t("add.title")}>
      <AddForm onAdd={onAdd} />
    </Dialog>
  );
}

function AddForm({ onAdd }: { onAdd: (body: NewListing) => Promise<void> }) {
  // One id a form, so trying a save again after a lost answer cannot make a second listing.
  const [externalId] = useState(newExternalId);
  const [draft, setDraft] = useState<AddDraft>(EMPTY_DRAFT);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Message | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const problems = tried ? addProblems(draft) : {};
  const set = (field: keyof AddDraft, value: string) => setDraft((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setTried(true);
    setRefused(null);
    const [wrong] = Object.keys(addProblems(draft));
    if (wrong) {
      form.current?.querySelector<HTMLElement>(`[name="${wrong}"]`)?.focus();
      return;
    }
    setBusy(true);
    try {
      await onAdd(newListing(draft, externalId));
    } catch (reason: unknown) {
      setRefused(failure(reason, "add.failed"));
    } finally {
      setBusy(false);
    }
  }

  const field = (name: AddField, label: string, extra: { inputMode?: "decimal" | "numeric" | "url"; required?: boolean } = {}) => {
    const problem = problems[name];
    return (
      <Field
        name={name}
        label={label}
        autoComplete="off"
        {...extra}
        value={draft[name]}
        error={problem ? t(problem) : undefined}
        onChange={(event) => set(name, event.target.value)}
      />
    );
  };

  return (
    <form ref={form} className="add-form" noValidate onSubmit={(event) => void submit(event)}>
      <div className="add-offers" role="group" aria-label={t("add.offer")}>
        {(["buy", "rent"] as const).map((offer) => (
          <Chip key={offer} pressed={draft.offer === offer} onPressedChange={() => set("offer", offer)}>
            {t(offer === "buy" ? "offer.buy" : "offer.rent")}
          </Chip>
        ))}
      </div>
      <div className="ui-field">
        <label className="ui-field-label" htmlFor="add-type">{t("add.type")}</label>
        <select
          id="add-type"
          className="ui-field-input"
          name="propertyType"
          required
          aria-invalid={problems.propertyType ? true : undefined}
          aria-describedby={problems.propertyType ? "add-type-error" : undefined}
          value={draft.propertyType}
          onChange={(event) => set("propertyType", event.target.value)}
        >
          <option value="" disabled>{t("add.choose")}</option>
          {TYPES.map((type) => (
            <option key={type} value={type}>{propertyLabel(type)}</option>
          ))}
        </select>
        {problems.propertyType ? <p className="ui-field-error" id="add-type-error">{t(problems.propertyType)}</p> : null}
      </div>
      {field("title", t("add.name"), { required: true })}
      {field("price", t(draft.offer === "rent" ? "add.coldRent" : "add.price"), { inputMode: "decimal", required: true })}
      {field("city", t("add.town"), { required: true })}
      <fieldset className="add-more">
        <legend>{t("add.optional")}</legend>
        {field("postalCode", t("add.postalCode"), { inputMode: "numeric" })}
        {field("street", t("add.street"))}
        {field("livingArea", t("add.livingArea"), { inputMode: "decimal" })}
        {field("plotArea", t("add.plotArea"), { inputMode: "decimal" })}
        {field("rooms", t("add.rooms"), { inputMode: "decimal" })}
        {field("yearBuilt", t("add.yearBuilt"), { inputMode: "numeric" })}
        <div className="add-wide">{field("link", t("add.link"), { inputMode: "url" })}</div>
      </fieldset>
      {refused ? <p className="ui-field-error" role="alert">{say(refused)}</p> : null}
      <div className="ui-dialog-actions">
        <Button type="submit" disabled={busy} aria-busy={busy || undefined}>{t("add.submit")}</Button>
      </div>
    </form>
  );
}

/** The named sets of assumptions: one chip per set, to save, take, rename and delete them. */
import { useRef, useState, type RefObject } from "react";
import {
  activateAssumptionSet,
  addAssumptionSet,
  loadAssumptionSets,
  removeAssumptionSet,
  saveAssumptionSet,
  type Assumptions,
  type AssumptionSet,
  type AssumptionsResponse,
} from "../api";
import { say, t } from "../i18n";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Dialog } from "../ui/Dialog";
import { LoadState, useLoad } from "../ui/LoadState";
import { Popover } from "../ui/Popover";
import { Skeleton } from "../ui/Skeleton";
import { useWrite } from "../useWrite";
import { sameValues } from "./sameValues";

/** What the row asks of the page around it before and while it replaces the values. */
export type PageEdits = {
  /** Something on the page is not what the server holds. */
  unsaved: () => boolean;
  /** Some of it can be sent again. A field's refused text cannot. */
  canSave: () => boolean;
  save: () => void;
  discard: () => void;
  settled: () => Promise<void>;
  /** Keeps the fields from being changed. */
  hold: (on: boolean) => void;
};

type Ask = { kind: "use" | "unsaved" | "delete"; set: AssumptionSet } | { kind: "name"; set: AssumptionSet | null };

export function AssumptionSets({
  token,
  live,
  page,
  onActivated,
}: {
  token: string;
  /** The assumptions as the server holds them. */
  live: Assumptions;
  page: PageEdits;
  onActivated: (next: AssumptionsResponse) => void;
}) {
  // An answer of another shape is one that cannot be read.
  const read = async () => {
    const list = await loadAssumptionSets(token);
    if (!Array.isArray(list)) throw new Error("Unreadable answer.");
    return list;
  };
  const load = useLoad(read, token);
  const sets = load.data ?? [];
  const [ask, setAsk] = useState<Ask | null>(null);
  const [open, setOpen] = useState(false);
  // Each opening of the name dialog is a new one, without the last one's text and refusal.
  const [opening, setOpening] = useState(0);
  const [menu, setMenu] = useState<string | null>(null);
  /** Where the focus goes when a dialog closes. */
  const returnTo = useRef<HTMLElement | null>(null);
  const newChip = useRef<HTMLButtonElement>(null);
  const options = useRef(new Map<string, HTMLButtonElement>());
  const cancel = useRef<HTMLButtonElement>(null);
  // A list that cannot be read is not a failed write: the row on screen stays.
  const reload = () => read().then(load.set, load.retry);
  const { write, busy, toast } = useWrite(reload);

  function show(next: Ask, from: HTMLElement | null) {
    returnTo.current = from;
    setMenu(null);
    if (next.kind === "name") setOpening((count) => count + 1);
    setAsk(next);
    setOpen(true);
  }

  async function choose(set: AssumptionSet, from: HTMLElement) {
    // Leaving a field has just sent it, so wait for that before judging what is unsaved.
    await page.settled();
    show({ kind: page.unsaved() ? "unsaved" : "use", set }, from);
  }

  async function saveFirst(set: AssumptionSet) {
    setOpen(false);
    page.save();
    await page.settled();
    if (!page.unsaved()) show({ kind: "use", set }, returnTo.current);
    // A refused entry is all that is left, so ask about it. A save that failed again has said so.
    else if (!page.canSave()) show({ kind: "unsaved", set }, returnTo.current);
  }

  function activate(set: AssumptionSet) {
    setOpen(false);
    page.hold(true);
    void write(async () => {
      onActivated(await activateAssumptionSet(token, set.id));
      toast.saved();
    }).finally(() => page.hold(false));
  }

  function update(set: AssumptionSet) {
    setMenu(null);
    void write(async () => {
      await page.settled();
      await saveAssumptionSet(token, set.id, { fromCurrent: true });
      toast.saved();
    });
  }

  function remove(set: AssumptionSet) {
    setOpen(false);
    // The set's own buttons are gone afterwards.
    returnTo.current = newChip.current;
    void write(async () => {
      await removeAssumptionSet(token, set.id);
      toast.done({ key: "sets.deleted" });
    });
  }

  const inUse = new Set(sets.filter((set) => sameValues(set.assumptions, live)).map((set) => set.id));
  const name = ask?.set?.name ?? "";

  return (
    <LoadState
      load={load}
      title={t("sets.loadFailed")}
      onRetry={load.retry}
      compact
      placeholder={<Skeleton width="60%" height="var(--control-min)" radius="var(--radius-pill)" />}
    >
      <div className="sets">
        <div className="sets-row" role="group" aria-label={t("sets.group")}>
          <span className="meta">{t("sets.label")}</span>
          {sets.map((set) => (
            <span key={set.id} className="sets-set">
              <Chip
                pressed={inUse.has(set.id)}
                // Not `disabled`: a closing dialog hands the focus back to this button while the write runs.
                aria-disabled={busy || undefined}
                // The chip is pressed by the values matching, not by the click.
                onPressedChange={() => {}}
                onClick={(event) => {
                  if (!busy && !inUse.has(set.id)) void choose(set, event.currentTarget);
                }}
              >
                {inUse.has(set.id) ? t("sets.inUse", { name: set.name }) : set.name}
              </Chip>
              <Popover
                label={t("sets.options", { name: set.name })}
                open={menu === set.id}
                onOpenChange={(next) => setMenu(next && !busy ? set.id : null)}
                trigger={
                  <button
                    type="button"
                    className="ui-close sets-options"
                    aria-disabled={busy || undefined}
                    aria-label={t("sets.options", { name: set.name })}
                    ref={(node) => {
                      if (node) options.current.set(set.id, node);
                      else options.current.delete(set.id);
                    }}
                  >
                    ⋯
                  </button>
                }
              >
                <div className="sets-menu">
                  <Button variant="quiet" onClick={() => show({ kind: "name", set }, options.current.get(set.id) ?? null)}>
                    {t("sets.rename")}
                  </Button>
                  <Button variant="quiet" onClick={() => update(set)}>
                    {t("sets.update")}
                  </Button>
                  <Button variant="quiet" onClick={() => show({ kind: "delete", set }, options.current.get(set.id) ?? null)}>
                    {t("sets.delete")}
                  </Button>
                </div>
              </Popover>
            </span>
          ))}
          <button
            type="button"
            className="ui-chip sets-new"
            ref={newChip}
            aria-disabled={busy || undefined}
            onClick={(event) => {
              if (!busy) show({ kind: "name", set: null }, event.currentTarget);
            }}
          >
            {t("sets.new")}
          </button>
        </div>
        {inUse.size ? null : <p className="meta">{t("sets.unmatched")}</p>}

        <Dialog
          open={open && ask != null && ask.kind !== "name"}
          onOpenChange={setOpen}
          closable={false}
          initialFocus={cancel}
          returnFocus={returnTo}
          title={ask?.kind === "unsaved" ? t("sets.unsavedTitle") : t(ask?.kind === "delete" ? "sets.deleteTitle" : "sets.useTitle", { name })}
          description={
            ask?.kind === "unsaved"
              ? t(page.canSave() ? "sets.unsavedText" : "sets.unsavedInvalid", { name })
              : t(ask?.kind === "delete" ? "sets.deleteText" : "sets.useText")
          }
          actions={
            <>
              <Button ref={cancel} variant="quiet" onClick={() => setOpen(false)}>
                {t("sets.cancel")}
              </Button>
              {ask?.kind === "use" ? <Button onClick={() => activate(ask.set)}>{t("sets.use")}</Button> : null}
              {ask?.kind === "delete" ? (
                <Button variant="danger" onClick={() => remove(ask.set)}>
                  {t("sets.delete")}
                </Button>
              ) : null}
              {ask?.kind === "unsaved" ? (
                <>
                  <Button
                    variant="quiet"
                    onClick={() => {
                      page.discard();
                      show({ kind: "use", set: ask.set }, returnTo.current);
                    }}
                  >
                    {t("sets.discard")}
                  </Button>
                  {page.canSave() ? <Button onClick={() => void saveFirst(ask.set)}>{t("sets.save")}</Button> : null}
                </>
              ) : null}
            </>
          }
        />
        <NameDialog
          key={opening}
          open={open && ask?.kind === "name"}
          set={ask?.kind === "name" ? ask.set : null}
          onClose={() => setOpen(false)}
          returnFocus={returnTo}
          save={async (value, set) => {
            await page.settled();
            if (set) await saveAssumptionSet(token, set.id, { name: value });
            else await addAssumptionSet(token, value);
          }}
          reload={reload}
        />
      </div>
    </LoadState>
  );
}

/** The name of a new set, or a new name for one. A refused name stays in its field with the server's reason. */
function NameDialog({
  open,
  set,
  onClose,
  returnFocus,
  save,
  reload,
}: {
  open: boolean;
  set: AssumptionSet | null;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
  save: (name: string, set: AssumptionSet | null) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [name, setName] = useState(set?.name ?? "");
  const input = useRef<HTMLInputElement>(null);
  const { write, busy, refused, toast } = useWrite(reload);

  async function submit() {
    const done = await write(async () => {
      await save(name, set);
      toast.saved();
    });
    if (done) onClose();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      initialFocus={input}
      returnFocus={returnFocus}
      title={set ? t("sets.renameTitle", { name: set.name }) : t("sets.newTitle")}
      description={set ? undefined : t("sets.newText")}
    >
      <form
        className="sets-name"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() && !busy) void submit();
        }}
      >
        <label>
          {t("sets.name")}
          <input ref={input} value={name} aria-invalid={refused ? true : undefined} onChange={(event) => setName(event.target.value)} />
        </label>
        {refused ? (
          <p className="error" role="alert">
            {say(refused)}
          </p>
        ) : null}
        <div className="ui-dialog-actions">
          <Button variant="quiet" onClick={onClose}>
            {t("sets.cancel")}
          </Button>
          <Button type="submit" disabled={busy || !name.trim()} aria-busy={busy || undefined}>
            {t("sets.save")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

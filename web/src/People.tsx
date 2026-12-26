import { useState, type FormEvent } from "react";
import { addPerson, rememberPerson, removePerson, savePerson, storedPerson, type PeopleResponse, type Person } from "./api";
import { say, t } from "./i18n";
import { NotificationSettings } from "./NotificationSettings";
import { Button } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { Dialog } from "./ui/Dialog";
import { Field } from "./ui/Field";
import { useWrite } from "./useWrite";
import { usePressed } from "./ui/usePressed";
import "./people.css";

type Changed = () => Promise<void>;

function choose(id: string, onChanged: Changed) {
  rememberPerson(id);
  return onChanged();
}

function AddPerson({ token, onChanged, then }: { token: string; onChanged: Changed; then?: (person: Person) => void }) {
  const [name, setName] = useState("");
  const { write, busy, refused, toast } = useWrite(onChanged);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    void write(async () => {
      const person = await addPerson(token, name);
      setName("");
      then?.(person);
      toast.done({ key: "people.added", params: { name: person.name } });
    });
  }
  return (
    <form className="person-add" onSubmit={submit}>
      <Field label={t("people.newName")} value={name} maxLength={80} error={say(refused) || undefined} onChange={(event) => setName(event.target.value)} />
      <Button type="submit" variant="quiet" disabled={busy || !name.trim()} aria-busy={busy || undefined}>
        {t("people.add")}
      </Button>
    </form>
  );
}

/** Asked above the list while the desk does not know who this is. It can be closed and blocks nothing. */
export function PersonBar({ token, people, onChanged, onDismiss }: { token: string; people: Person[]; onChanged: Changed; onDismiss: () => void }) {
  return (
    <section className="person-bar" aria-label={t("people.who")}>
      <div className="person-bar-head">
        <strong>{t("people.who")}</strong>
        <button type="button" className="ui-close" aria-label={t("people.dismiss")} onClick={onDismiss}>
          ×
        </button>
      </div>
      <PersonChoice token={token} people={people} onChanged={onChanged} />
    </section>
  );
}

/** The names to choose from, and a new one. */
export function PersonChoice({ token, people, onChanged }: { token: string; people: Person[]; onChanged: Changed }) {
  return (
    <>
      {people.length > 0 ? (
        <div className="row-actions">
          {people.map((person) => (
            <Button key={person.id} variant="quiet" onClick={() => void choose(person.id, onChanged)}>
              {person.name}
            </Button>
          ))}
        </div>
      ) : null}
      {/* Stored before the list is read again, so that read already names the new person. */}
      <AddPerson token={token} onChanged={onChanged} then={(person) => rememberPerson(person.id)} />
    </>
  );
}

/** The settings card: the names, who uses this device, and the proxy's user name. */
export function PeopleSettings({ token, data, onChanged }: { token: string; data: PeopleResponse; onChanged: Changed }) {
  const { people, me, proxyLogin } = data;
  const mine = people.find((person) => person.id === me?.id);
  const byLogin = me?.basis === "login";
  // One person per login, so the offer goes away once somebody has it.
  const free = proxyLogin != null && !people.some((person) => person.login === proxyLogin) ? proxyLogin : null;
  return (
    <>
      <h2>{t("people.title")}</h2>
      <p className="meta">{t("people.intro")}</p>
      {people.length === 0 ? <p className="meta">{t("people.none")}</p> : null}
      {people.map((person) => (
        // Keyed by the name too, so the field takes over a rename made elsewhere or undone.
        <PersonRow key={`${person.id}:${person.name}`} token={token} person={person} freeLogin={free} onChanged={onChanged} />
      ))}
      {people.length > 0 ? (
        <div className="settings-row">
          <strong>{t("people.who")}</strong>
          {byLogin && mine ? (
            <p className="meta">{t("people.byLogin", { name: mine.name })}</p>
          ) : (
            <div className="row-actions" role="group" aria-label={t("people.who")}>
              {people.map((person) => (
                <Chip key={person.id} pressed={person.id === me?.id} onPressedChange={() => void choose(person.id, onChanged)}>
                  {person.name}
                </Chip>
              ))}
            </div>
          )}
        </div>
      ) : null}
      <AddPerson token={token} onChanged={onChanged} />
      {mine ? (
        <NotificationSettings key={mine.id} token={token} person={mine} onChanged={onChanged} />
      ) : people.length > 0 ? (
        <p className="meta">{t("notify.who")}</p>
      ) : null}
    </>
  );
}

function PersonRow({ token, person, freeLogin, onChanged }: { token: string; person: Person; freeLogin: string | null; onChanged: Changed }) {
  const [name, setName] = useState(person.name);
  const [confirming, setConfirming] = useState(false);
  const { write, busy, refused, toast } = useWrite(onChanged);
  const [pressed, press] = usePressed<"rename" | "unlink" | "link">(busy);

  /** A change to one person, with Undo like every other save. */
  function save(next: { name?: string; login?: string | null }, previous: { name?: string; login?: string | null }) {
    void write(async () => {
      await savePerson(token, person.id, next);
      toast.saved({
        undo: () =>
          void savePerson(token, person.id, previous)
            .then(onChanged)
            .catch(() => toast.failed()),
      });
    });
  }

  function remove() {
    void write(async () => {
      await removePerson(token, person.id);
      if (storedPerson() === person.id) rememberPerson("");
      toast.done({ key: "people.removed", params: { name: person.name } });
    }).then(() => setConfirming(false));
  }

  return (
    <div className="person-row">
      <form
        className="person-add"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim() || name.trim() === person.name) return;
          press("rename");
          save({ name }, { name: person.name });
        }}
      >
        <Field
          label={t("people.name", { name: person.name })}
          value={name}
          maxLength={80}
          error={say(refused) || undefined}
          onChange={(event) => setName(event.target.value)}
        />
        <Button type="submit" variant="quiet" disabled={busy || !name.trim() || name.trim() === person.name} aria-busy={pressed === "rename" || undefined}>
          {t("people.rename")}
        </Button>
      </form>
      <div className="row-actions">
        {person.login ? (
          <>
            <span className="meta">{t("people.linked", { login: person.login })}</span>
            <Button variant="quiet" disabled={busy} onClick={() => { press("unlink"); save({ login: null }, { login: person.login }); }} aria-busy={pressed === "unlink" || undefined}>
              {t("people.unlink")}
            </Button>
          </>
        ) : null}
        {freeLogin ? (
          <Button variant="quiet" disabled={busy} onClick={() => { press("link"); save({ login: freeLogin }, { login: person.login }); }} aria-busy={pressed === "link" || undefined}>
            {t("people.link", { login: freeLogin })}
          </Button>
        ) : null}
        <Dialog
          open={confirming}
          onOpenChange={setConfirming}
          trigger={
            <Button variant="quiet" aria-label={t("people.removeNamed", { name: person.name })}>
              {t("people.remove")}
            </Button>
          }
          title={t("people.removeConfirm", { name: person.name })}
          description={t("people.removeNote")}
          actions={
            <>
              <Button variant="quiet" disabled={busy} onClick={() => setConfirming(false)}>
                {t("people.keep")}
              </Button>
              <Button variant="danger" disabled={busy} aria-busy={busy || undefined} onClick={remove}>
                {t("people.remove")}
              </Button>
            </>
          }
        />
      </div>
    </div>
  );
}

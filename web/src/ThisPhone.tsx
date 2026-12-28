/** The settings card of the apps: which server this phone is paired with and what still waits to be sent there. */
import type { ReactNode } from "react";
import type { PeopleResponse } from "./api";
import { t } from "./i18n";
import { sendToApp, useAppDetail } from "./nativeApp";
import { formatRoute } from "./route";
import { Button } from "./ui/Button";

export function ThisPhone({ people, onIntroduce }: { people: PeopleResponse | null; onIntroduce: () => void }) {
  const app = useAppDetail();
  const me = people?.people.find((person) => person.id === people.me?.id);
  return (
    <>
      <h2>{t("thisPhone.title")}</h2>
      {app?.server ? <Row name={t("thisPhone.server")} value={new URL(app.server).host} /> : null}
      {/* Until the household is read, nobody can be named or said to be missing. */}
      {people ? (
        <Row name={t("thisPhone.usedBy")} value={me?.name ?? t("thisPhone.nobody")}>
          <a className="ui-button ui-button-quiet settings-row-link" href={formatRoute({ screen: "settings", section: "people" })}>
            {t("thisPhone.change")}
          </a>
        </Row>
      ) : null}
      {app?.waiting !== undefined ? (
        <Row name={t("thisPhone.waiting")} value={app.waiting === 0 ? t("thisPhone.nothingWaiting") : String(app.waiting)} />
      ) : null}
      {app?.version ? <Row name={t("thisPhone.version")} value={app.version} /> : null}
      <div className="row-actions">
        <Button variant="quiet" onClick={() => sendToApp("changeConnection")}>
          {t("thisPhone.changeConnection")}
        </Button>
        {/* It asks who this is, so it waits for the household. */}
        <Button variant="quiet" disabled={!people} onClick={onIntroduce}>
          {t("thisPhone.introduce")}
        </Button>
      </div>
    </>
  );
}

function Row({ name, value, children }: { name: string; value: string; children?: ReactNode }) {
  return (
    <div className="settings-row">
      <div>
        <strong>{name}</strong>
        <p className="meta">{value}</p>
      </div>
      {children}
    </div>
  );
}

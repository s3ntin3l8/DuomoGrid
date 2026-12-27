/** The assumptions while they load: the title and the section titles real, the fields placeholders. */
import { Fragment } from "react";
import { SECTIONS, useCards } from "./assumptions/Layout";
import { t } from "./i18n";
import { FieldsSkeleton } from "./Skeleton";
import "./assumptions.css";
import { Disclosure } from "./ui/Disclosure";

export function AssumptionsSections() {
  const cards = useCards();
  // The collapsible placeholders leave "Building a house" out.
  const shown = SECTIONS.filter((item) => cards || item.id !== "building");
  // As cards they are spaced like the loaded ones; collapsible, each is wrapped with its subheading.
  const Wrap = cards ? Fragment : "div";
  return (
    <div className="assumptions-sections" role="status">
      <span className="ui-hidden">{t("skeleton.fields")}</span>
      {shown.map((item) => (
        <Wrap key={item.id}>
          {item.id === "buying" ? <h2 className="assumptions-rare">{t("settings.rare")}</h2> : null}
          <Disclosure card={cards} title={t(item.title)} summary="" open={item.id === "money" || item.id === "financing"} onOpenChange={() => {}}>
            <FieldsSkeleton />
          </Disclosure>
        </Wrap>
      ))}
    </div>
  );
}

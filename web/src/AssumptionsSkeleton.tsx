/** The assumptions while they load: the title and the section titles real, the fields placeholders. */
import { t } from "./i18n";
import { FieldsSkeleton } from "./Skeleton";
import "./assumptions.css";
import { Disclosure } from "./ui/Disclosure";

const SECTIONS = [
  ["settings.money", true],
  ["settings.financing", true],
  ["settings.buyingCosts", false],
  ["settings.heating", false],
  ["settings.owning", false],
  ["settings.market", false],
  ["settings.context", false],
] as const;

export function AssumptionsSections() {
  return (
    <div className="assumptions-sections" role="status">
      <span className="ui-hidden">{t("skeleton.fields")}</span>
      {SECTIONS.map(([title, open], index) => (
        <div key={title}>
          {index === 2 ? <h2 className="assumptions-rare">{t("settings.rare")}</h2> : null}
          <Disclosure title={t(title)} summary="" open={open} onOpenChange={() => {}}>
            <FieldsSkeleton />
          </Disclosure>
        </div>
      ))}
    </div>
  );
}

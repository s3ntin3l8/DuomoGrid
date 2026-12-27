/** The assumptions' sections and their layout: open cards beside a list from 1100 px, collapsible below. */
import type { ReactNode } from "react";
import { t, type MessageKey } from "../i18n";
import { formatRoute } from "../route";
import { SectionCards } from "../SectionCards";
import { useMedia } from "../useWide";

export const SECTIONS = [
  { id: "money", title: "settings.money" },
  { id: "financing", title: "settings.financing" },
  { id: "buying", title: "settings.buyingCosts" },
  { id: "heating", title: "settings.heating" },
  { id: "owning", title: "settings.owning" },
  { id: "building", title: "settings.building" },
  { id: "market", title: "settings.market" },
  { id: "where", title: "settings.context" },
] as const satisfies readonly { id: string; title: MessageKey }[];

export type Section = (typeof SECTIONS)[number]["id"];

/** The width at which the settings show their list (`settings.css`). */
export const useCards = () => useMedia("(min-width: 1100px)");

export function AssumptionsLayout({
  section,
  figures,
  children,
}: {
  section?: string;
  /** Left out while the assumptions are not there. */
  figures?: Record<Section, string>;
  children: ReactNode;
}) {
  const cards = useCards();
  return (
    <SectionCards
      list={cards}
      label={t("settings.assumptionSections")}
      entries={SECTIONS.map((item) => ({
        id: item.id,
        href: formatRoute({ screen: "assumptions", section: item.id }),
        title: t(item.title),
        figure: figures?.[item.id],
      }))}
      current={section}
      prefix="assumptions"
      className="assumptions"
    >
      {children}
    </SectionCards>
  );
}

import type { DeskListing, ListingPatch } from "../api";
import { t } from "../i18n";
import { useAutoSave } from "../ui/useAutoSave";

type Props = { row: DeskListing; onPatch: (body: ListingPatch) => Promise<unknown> | void };

/** The owner's word that the condo fee holds the heating. Only a purchase with a stated condo fee can say so. */
export function HeatingInFee(props: Props) {
  const { listing } = props.row;
  return listing.offer === "buy" && listing.condoFeeEur != null ? <Box {...props} /> : null;
}

function Box({ row, onPatch }: Props) {
  const included = useAutoSave<boolean | null>({
    value: row.heatingInCondoFee,
    save: async (heatingInCondoFee) => void (await onPatch({ heatingInCondoFee })),
  });
  return (
    <label className="calc-check">
      <input type="checkbox" checked={included.value === true} onChange={(event) => included.change(event.target.checked)} />
      {t("calc.heatingInFee")}
    </label>
  );
}

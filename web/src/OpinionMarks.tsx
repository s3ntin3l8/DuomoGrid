import type { DeskListing, Person } from "./api";
import { plural, t } from "./i18n";

/** The first letter, or two where another name starts the same way. */
function initial(person: Person, people: Person[]): string {
  const first = (name: string) => [...name][0]?.toLocaleUpperCase() ?? "";
  const shared = people.some((other) => other.id !== person.id && first(other.name) === first(person.name));
  return shared ? [...person.name].slice(0, 2).join("") : first(person.name);
}

/** On a row: who rated it how, whether everyone likes it, and how many comments there are. All in words. */
export function OpinionMarks({ row, people }: { row: DeskListing; people: Person[] }) {
  const rated = people.flatMap((person) => {
    const value = (row.reactions ?? []).find((item) => item.personId === person.id)?.value;
    return value ? [{ person, value }] : [];
  });
  const everyone = people.length > 1 && rated.length === people.length && rated.every((item) => item.value === "like");
  const comments = row.commentCount ?? 0;
  if (!rated.length && !comments) return null;
  return (
    <span className="sl-marks sl-opinions">
      {everyone ? <span className="ui-tag ui-tag-good">♥ {t(people.length > 2 ? "row.everyoneLikes" : "row.bothLike")}</span> : null}
      {rated.map(({ person, value }) => (
        <span key={person.id} className="ui-tag ui-tag-neutral">
          <span aria-hidden="true">
            {initial(person, people)} · {t(`rating.${value}`)}
          </span>
          <span className="ui-hidden">
            {person.name}: {t(`rating.state.${value}`)}
          </span>
        </span>
      ))}
      {comments > 0 ? <span className="ui-tag ui-tag-neutral">{plural(comments, "row.comments.one", "row.comments.other")}</span> : null}
    </span>
  );
}

/**
 * The small Markdown subset of the assistant's answers: paragraphs, bold, italic, bulleted and numbered lists, inline
 * code, and headings as bold lines. The text is the model's and can quote a portal's page, so it only ever becomes
 * React elements and text: a link, an image, a table or raw HTML stays on screen as it was written.
 */
import { Fragment, type ReactNode } from "react";

/** Code, `**bold**`, `__bold__`, `*italic*`, `_italic_`. A marker with no partner stays text. */
const INLINE =
  /`([^`\n]+)`|\*\*(?=\S)([\s\S]+?)(?<=\S)\*\*|(?<![\p{L}\p{N}_])__(?=\S)([\s\S]+?)(?<=\S)__(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}*])\*(?![\s*])([^*]+?)(?<![\s*])\*(?![\p{L}\p{N}*])|(?<![\p{L}\p{N}_])_(?![\s_])([^_]+?)(?<![\s_])_(?![\p{L}\p{N}_])/gu;

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let done = 0;
  for (const match of text.matchAll(INLINE)) {
    const [all, code, stars, underscores, star, underscore] = match;
    if (match.index > done) out.push(text.slice(done, match.index));
    const key = match.index;
    if (code !== undefined) out.push(<code key={key}>{code}</code>);
    else if (stars !== undefined || underscores !== undefined) out.push(<strong key={key}>{inline(stars ?? underscores!)}</strong>);
    else out.push(<em key={key}>{inline(star ?? underscore!)}</em>);
    done = match.index + all.length;
  }
  if (done < text.length) out.push(text.slice(done));
  return out;
}

type Item = { indent: number; ordered: boolean; number: number; text: string };
type Block = { kind: "text" | "raw" | "heading"; text: string } | { kind: "list"; items: Item[] };

const ITEM = /^(\s*)(?:([-*+])|(\d{1,9})[.)])\s+(.*)$/;
const HEADING = /^ {0,3}#{1,6}\s+(.*?)(?:\s+#+)?\s*$/;

function blocks(source: string): Block[] {
  const out: Block[] = [];
  let open: Block | null = null;
  let fenced = false;
  const close = () => (open = null);
  const start = (block: Block) => {
    out.push(block);
    open = block;
  };
  for (const line of source.replace(/\r\n?/g, "\n").split("\n")) {
    const current = open as Block | null;
    const fence = /^\s*```/.test(line);
    // Code blocks and tables are not in the subset: their lines stay exactly as written.
    if (fenced || fence || /^\s*\|/.test(line)) {
      if (current?.kind === "raw") current.text += `\n${line}`;
      else start({ kind: "raw", text: line });
      if (fence) fenced = !fenced;
      continue;
    }
    const heading = HEADING.exec(line);
    const found = ITEM.exec(line);
    if (!line.trim()) {
      // A blank line between two items keeps one list.
      if (current?.kind !== "list") close();
    } else if (heading) {
      start({ kind: "heading", text: heading[1]! });
      close();
    } else if (found && !(current?.kind === "text" && found[3] !== undefined && found[3] !== "1")) {
      const item = { indent: found[1]!.length, ordered: found[2] === undefined, number: Number(found[3] ?? 1), text: found[4]! };
      if (current?.kind === "list") current.items.push(item);
      else start({ kind: "list", items: [item] });
    } else if (current?.kind === "list" && /^\s/.test(line)) {
      current.items.at(-1)!.text += `\n${line.trim()}`;
    } else if (current?.kind === "text") {
      current.text += `\n${line}`;
    } else {
      start({ kind: "text", text: line });
    }
  }
  return out;
}

/** Items indented further than the first one of a list belong to the item above them. */
function lists(items: Item[]): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  while (at < items.length) {
    const first = items[at]!;
    const own: { item: Item; below: Item[] }[] = [];
    for (; at < items.length; at += 1) {
      const item = items[at]!;
      if (own.length && item.indent > first.indent + 1) own.at(-1)!.below.push(item);
      else if (item.ordered === first.ordered) own.push({ item, below: [] });
      else break;
    }
    const rows = own.map(({ item, below }, index) => (
      <li key={index}>
        {inline(item.text)}
        {below.length ? lists(below) : null}
      </li>
    ));
    out.push(
      first.ordered ? (
        <ol key={at} start={first.number === 1 ? undefined : first.number}>
          {rows}
        </ol>
      ) : (
        <ul key={at}>{rows}</ul>
      ),
    );
  }
  return out;
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      {blocks(text).map((block, index) =>
        block.kind === "list" ? (
          <Fragment key={index}>{lists(block.items)}</Fragment>
        ) : block.kind === "heading" ? (
          <p key={index}>
            <strong>{inline(block.text)}</strong>
          </p>
        ) : (
          <p key={index}>{block.kind === "raw" ? block.text : inline(block.text)}</p>
        ),
      )}
    </div>
  );
}

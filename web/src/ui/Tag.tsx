import type { ComponentProps } from "react";
import { cx } from "./Button";

export type Tone = "neutral" | "good" | "warn" | "bad" | "info";

export function Tag({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: Tone }) {
  return <span {...props} className={cx("ui-tag", `ui-tag-${tone}`, className)} />;
}

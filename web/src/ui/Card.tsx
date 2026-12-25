import type { ComponentProps } from "react";
import { cx } from "./Button";

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section {...props} className={cx("ui-card", className)} />;
}

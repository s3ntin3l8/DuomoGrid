import type { ComponentProps } from "react";
import { cx } from "./cx";

export type ButtonVariant = "primary" | "accent" | "quiet" | "danger";

export function Button({
  variant = "primary",
  type = "button",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return <button {...props} type={type} className={cx("ui-button", `ui-button-${variant}`, className)} />;
}

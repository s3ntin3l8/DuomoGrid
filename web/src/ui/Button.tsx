import type { ComponentProps } from "react";

export type ButtonVariant = "primary" | "accent" | "quiet" | "danger";

export function Button({
  variant = "primary",
  type = "button",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return <button {...props} type={type} className={cx("ui-button", `ui-button-${variant}`, className)} />;
}

/** Joins the class names that are set. */
export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ");
}

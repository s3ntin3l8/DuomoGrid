import type { ComponentProps } from "react";
import { cx } from "./Button";

/** A toggle. The caller holds the state. */
export function Chip({
  pressed,
  onPressedChange,
  className,
  onClick,
  ...props
}: ComponentProps<"button"> & { pressed: boolean; onPressedChange: (pressed: boolean) => void }) {
  return (
    <button
      {...props}
      type="button"
      className={cx("ui-chip", className)}
      aria-pressed={pressed}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) onPressedChange(!pressed);
      }}
    />
  );
}

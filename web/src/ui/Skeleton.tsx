/**
 * A block in `--track` with a light sweep, standing for something that is on its way. It says nothing to a screen reader.
 */
import { cx } from "./cx";

export function Skeleton({ width, height, radius, className }: { width?: number | string; height?: number | string; radius?: number | string; className?: string }) {
  return <span className={cx("skeleton", className)} aria-hidden="true" style={{ width, height, borderRadius: radius }} />;
}

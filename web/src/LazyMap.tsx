/**
 * The map's code, loaded when a map is first shown. A load that fails leaves its own box with "Try again".
 */
import { Component, lazy, Suspense, useState, type ComponentProps, type ReactNode } from "react";
import { t } from "./i18n";
import type { ListingMap } from "./Map";
import { MapSkeleton } from "./Skeleton";
import { Failed } from "./ui/LoadState";

const load = () => lazy(() => import("./Map").then((mod) => ({ default: mod.ListingMap })));
// A lazy component keeps its failure, so trying again takes a new one.
let Loaded = load();

class Boundary extends Component<{ onRetry: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <Failed compact title={t("load.map")} onRetry={this.props.onRetry} />;
  }
}

export function LazyMap(props: ComponentProps<typeof ListingMap>) {
  const [attempt, setAttempt] = useState(0);
  const again = () => setAttempt((held) => held + 1);
  return (
    <Boundary
      key={attempt}
      onRetry={() => {
        Loaded = load();
        again();
      }}
    >
      <Suspense fallback={<MapSkeleton />}>
        {/* A map that starts but cannot draw is made again from nothing. */}
        <Loaded {...props} onRetry={again} />
      </Suspense>
    </Boundary>
  );
}

import { Component, createRef, type ReactNode } from "react";
import { cx } from "./cx";

type Props = {
  /** A change of this fades the old content out over the new one. */
  on: string;
  className?: string;
  children: ReactNode;
};

type Before = { copy: HTMLElement; top: number; height: number; scrolled: [index: number, left: number, top: number][] };

/**
 * A cross-fade for content that must stay mounted, such as the panel `Tabs` shares between its tabs. What fades out is
 * a copy of the DOM, taken before React writes the new content: inert, hidden from assistive technology and gone when
 * its animation ends. Without an animation (reduced motion) there is no copy to see.
 */
export class CrossFade extends Component<Props> {
  private live = createRef<HTMLDivElement>();
  private copy: HTMLElement | null = null;

  getSnapshotBeforeUpdate(previous: Props): Before | null {
    const live = this.live.current;
    if (!live || previous.on === this.props.on) return null;
    const { top, height } = live.getBoundingClientRect();
    // A copy starts unscrolled, so what was scrolled is noted here.
    const scrolled: Before["scrolled"] = [];
    live.querySelectorAll("*").forEach((node, index) => {
      if (node.scrollLeft || node.scrollTop) scrolled.push([index, node.scrollLeft, node.scrollTop]);
    });
    return { copy: live.cloneNode(true) as HTMLElement, top, height, scrolled };
  }

  componentDidUpdate(_props: Props, _state: unknown, before: Before | null) {
    const live = this.live.current;
    const host = live?.parentElement;
    if (!before || !live || !host) return;
    this.copy?.remove();

    const { copy } = before;
    this.copy = copy;
    copy.removeAttribute("data-fading");
    copy.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
    copy.setAttribute("inert", "");
    copy.setAttribute("aria-hidden", "true");
    // As a leaving Radix panel says it, so `settleExits.ts` ends it too.
    copy.dataset.state = "inactive";
    // Where it was on the screen, also when the new content is shorter and the scroller has moved.
    copy.style.top = `${before.top - host.getBoundingClientRect().top}px`;
    copy.style.height = `${before.height}px`;
    // Not held on to once it is gone, with the pictures cloned into it.
    const drop = () => {
      copy.remove();
      if (this.copy === copy) this.copy = null;
    };
    const done = (event: Event) => {
      if (event.target === copy) drop();
    };
    copy.addEventListener("animationend", done);
    copy.addEventListener("animationcancel", done);
    host.append(copy);
    const nodes = copy.querySelectorAll("*");
    for (const [index, left, top] of before.scrolled) {
      nodes[index]!.scrollLeft = left;
      nodes[index]!.scrollTop = top;
    }
    const animation = getComputedStyle(copy).animationName;
    if (!animation || animation === "none") drop();

    // The new content stays the same node, so its fade is started again by hand.
    live.removeAttribute("data-fading");
    void live.offsetWidth;
    live.setAttribute("data-fading", "");
  }

  render() {
    return (
      <div className="ui-cross">
        <div ref={this.live} className={cx("ui-cross-content", this.props.className)}>
          {this.props.children}
        </div>
      </div>
    );
  }
}

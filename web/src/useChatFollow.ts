import { useLayoutEffect, useRef } from "react";

function readPosition({ scrollTop, scrollHeight, clientHeight }: HTMLElement) {
  // scrollTop can be fractional while the two heights are rounded.
  return { atEnd: scrollHeight - clientHeight - scrollTop <= 1, top: scrollTop };
}

/** Follow new messages. Follow layout changes only while the reader is at the end. */
export function useChatFollow<T extends HTMLElement>(
  scroll: HTMLElement | null,
  messageCount: number,
  error: string,
  keyboardOpen: boolean,
) {
  const content = useRef<T>(null);
  const position = useRef({ atEnd: true, top: 0 });
  const previous = useRef({ scroll, messageCount: 0, error: "", keyboardOpen: false });
  const talking = messageCount > 0;

  function follow(element: HTMLElement) {
    element.scrollTop = element.scrollHeight;
    position.current = { atEnd: true, top: element.scrollTop };
  }

  useLayoutEffect(() => {
    if (!scroll || !talking || !content.current) return;
    const scrollEvents = scroll === document.documentElement ? document : scroll;
    const remember = () => {
      // The scroll event from our own write can arrive after more content has loaded.
      if (scroll.scrollTop !== position.current.top) position.current = readPosition(scroll);
    };
    scrollEvents.addEventListener("scroll", remember);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      if (position.current.atEnd) follow(scroll);
    });
    observer?.observe(content.current, { box: "border-box" });
    // In the panel, the composer can change the visible height without changing the log's height.
    if (scrollEvents === scroll) observer?.observe(scroll);
    return () => {
      observer?.disconnect();
      scrollEvents.removeEventListener("scroll", remember);
    };
  }, [scroll, talking]);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { scroll, messageCount, error, keyboardOpen };
    if (!scroll || !talking) return;
    if (
      !before.scroll || messageCount !== before.messageCount ||
      (error && error !== before.error) || (keyboardOpen && !before.keyboardOpen)
    ) {
      follow(scroll);
    } else if (scroll !== before.scroll) {
      // The panel replaces its scroll box when it switches between a dialog and a sidebar.
      if (position.current.atEnd) follow(scroll);
      else {
        scroll.scrollTop = position.current.top;
        position.current = readPosition(scroll);
      }
    }
  }, [scroll, talking, messageCount, error, keyboardOpen]);

  return content;
}

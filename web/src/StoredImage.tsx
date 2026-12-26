import { createContext, useContext, useEffect, useRef, useState } from "react";
import { t } from "./i18n";
import { followImage, whenNear, type ImageSource, type Shown } from "./images";
import { Button } from "./ui/Button";

/** The token API calls send. Empty behind a sign-in proxy. */
export const DeskToken = createContext("");

type Props = ImageSource & {
  alt: string;
  className?: string;
  /** Shown when neither address works. Without it the box stays empty. */
  goneText?: string;
  /**
   * Offers "Try again": a button beside `goneText`, or with "mark" one that fills the box, for a
   * thumbnail. Not for a picture inside a button or link.
   */
  retry?: boolean | "mark";
  /** Says that neither address works, with a way to start over. */
  onGone?: (retry: () => void) => void;
};

function Loader({ copyPath, url, alt, className, goneText, retry, onGone, token, again }: Props & { token: string; again: () => void }) {
  const box = useRef<HTMLSpanElement>(null);
  const follow = useRef<ReturnType<typeof followImage> | null>(null);
  const [shown, setShown] = useState<Shown>("loading");

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const stop = whenNear(element, () => {
      follow.current = followImage({ copyPath, url }, token, setShown);
    });
    return () => {
      stop();
      follow.current?.release();
      follow.current = null;
    };
  }, [copyPath, url, token]);

  useEffect(() => {
    if (shown === "gone") onGone?.(again);
  }, [shown]);

  if (typeof shown === "string") {
    return (
      <span ref={box} className={className ? `image-box ${className}` : "image-box"}>
        {shown === "gone" ? goneText : null}
        {shown === "gone" && retry === "mark" ? (
          <button type="button" className="image-retry" aria-label={t("unreachable.retry")} title={t("unreachable.retry")} onClick={again}>
            <span aria-hidden="true">↻</span>
          </button>
        ) : shown === "gone" && retry ? (
          <Button variant="quiet" onClick={again}>
            {t("unreachable.retry")}
          </Button>
        ) : null}
      </span>
    );
  }
  return (
    <img
      key={shown.src}
      className={className}
      src={shown.src}
      alt={alt}
      referrerPolicy={shown.portal ? "no-referrer" : undefined}
      onError={() => follow.current?.broken()}
    />
  );
}

/** Every image in the desk that React renders. A different image or token starts over. */
export function StoredImage(props: Props) {
  const token = useContext(DeskToken);
  const [attempt, setAttempt] = useState(0);
  return <Loader key={JSON.stringify([props.copyPath, props.url, token, attempt])} {...props} token={token} again={() => setAttempt(attempt + 1)} />;
}

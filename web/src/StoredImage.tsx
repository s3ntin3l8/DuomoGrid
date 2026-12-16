import { createContext, useContext, useEffect, useRef, useState } from "react";
import { followImage, whenNear, type ImageSource, type Shown } from "./images";

/** The token API calls send. Empty behind a sign-in proxy. */
export const DeskToken = createContext("");

type Props = ImageSource & {
  alt: string;
  className?: string;
  /** Shown when neither address works. Without it the box stays empty. */
  goneText?: string;
};

function Loader({ copyPath, url, alt, className, goneText, token }: Props & { token: string }) {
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

  if (typeof shown === "string") {
    return (
      <span ref={box} className={className ? `image-box ${className}` : "image-box"}>
        {shown === "gone" ? goneText : null}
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
  return <Loader key={JSON.stringify([props.copyPath, props.url, token])} {...props} token={token} />;
}

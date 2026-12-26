import { useEffect, useState } from "react";

/**
 * Which of several buttons sharing one `busy` was pressed, so only that one shows that it waits. Call the second
 * value only from a press that starts the write.
 */
export function usePressed<Key extends string>(busy: boolean): [Key | null, (key: Key) => void] {
  const [pressed, setPressed] = useState<Key | null>(null);
  useEffect(() => {
    if (!busy) setPressed(null);
  }, [busy]);
  return [busy ? pressed : null, setPressed];
}

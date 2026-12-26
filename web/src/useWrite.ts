import { useState } from "react";
import { ApiError } from "./api";
import { failure, type Message } from "./i18n";
import { useSaveToast } from "./ui/Toast";

/**
 * One write of the household, reported through the toast. A refusal the field can explain (a name that
 * is taken or too long) is shown there instead.
 */
export function useWrite(onChanged: () => Promise<void>) {
  const toast = useSaveToast();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Message | null>(null);
  async function write(action: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setRefused(null);
    try {
      await action();
      await onChanged();
      return true;
    } catch (reason: unknown) {
      if (reason instanceof ApiError && (reason.status === 400 || reason.status === 409)) {
        setRefused(failure(reason, "toast.failed"));
      } else toast.failed({ retry: () => void write(action) });
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { write, busy, refused, toast };
}

/**
 * "Connect a phone": the QR code the apps scan. It holds the server's address and, on a server in token mode, a
 * one-time code; never the token itself. The QR encoder is loaded only when the dialog opens.
 */
import { useContext, useEffect, useState } from "react";
import { createPairCode } from "./api";
import { t } from "./i18n";
import { FieldsSkeleton } from "./Skeleton";
import { DeskToken } from "./StoredImage";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { LoadState, useLoad } from "./ui/LoadState";

type Mode = "token" | "proxy";

/** How long the server accepts a code. Counted from the request, so a wrong clock on this device cannot matter. */
const CODE_TTL_MS = 5 * 60 * 1000;

/** The apps only speak https. A desk on this machine is let through, for trying it out. */
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];

export function pairLink(origin: string, code?: string): string {
  const link = `duomogrid://pair?server=${encodeURIComponent(origin)}`;
  return code ? `${link}&code=${encodeURIComponent(code)}` : link;
}

export function ConnectPhone({ mode }: { mode: Mode }) {
  const [open, setOpen] = useState(false);
  // Every opening and every "New code" starts over, with a code of its own.
  const [attempt, setAttempt] = useState(0);
  const again = () => setAttempt((held) => held + 1);
  const secure = window.location.protocol === "https:" || LOOPBACK.includes(window.location.hostname);
  return (
    <Dialog
      trigger={<Button variant="quiet">{t("phone.connect")}</Button>}
      open={open}
      onOpenChange={(next) => {
        if (next) again();
        setOpen(next);
      }}
      title={t("phone.connect")}
      description={t(secure ? "phone.scan" : "phone.needsHttps")}
    >
      {secure ? <PairCode key={attempt} mode={mode} onNewCode={again} /> : null}
    </Dialog>
  );
}

function PairCode({ mode, onNewCode }: { mode: Mode; onNewCode: () => void }) {
  const token = useContext(DeskToken);
  const origin = window.location.origin;
  const load = useLoad(async () => {
    const askedAt = Date.now();
    const [{ encode }, pair] = await Promise.all([import("uqr"), mode === "token" ? createPairCode(token) : null]);
    const { data, size } = encode(pairLink(origin, pair?.code), { ecc: "M", border: 4 });
    const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("");
    return { path, size, until: pair ? askedAt + CODE_TTL_MS : null };
  }, mode);
  const until = load.data?.until ?? null;
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (until === null) return;
    // Looked at every second, not one long timer: that would stand still while the computer sleeps.
    const timer = window.setInterval(() => setExpired(Date.now() >= until), 1000);
    return () => window.clearInterval(timer);
  }, [until]);

  return (
    <div className="connect-phone">
      <LoadState load={load} compact title={t("phone.codeFailed")} onRetry={load.retry} placeholder={<FieldsSkeleton rows={4} />}>
        {load.data ? (
          <div className="connect-phone">
            {expired ? (
              <>
                <p role="status">{t("phone.expired")}</p>
                <Button onClick={onNewCode}>{t("phone.newCode")}</Button>
              </>
            ) : (
              <svg className="pair-qr" viewBox={`0 0 ${load.data.size} ${load.data.size}`} role="img" aria-label={t("phone.qr")} shapeRendering="crispEdges">
                <rect className="pair-qr-paper" width={load.data.size} height={load.data.size} />
                <path className="pair-qr-ink" d={load.data.path} />
              </svg>
            )}
            {load.data.until !== null && !expired ? <p className="meta">{t("phone.once")}</p> : null}
          </div>
        ) : null}
      </LoadState>
      <pre className="code-box calendar-address" aria-label={t("phone.address")}>
        {origin}
      </pre>
    </div>
  );
}

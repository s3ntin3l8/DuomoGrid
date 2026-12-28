import { t, type MessageKey } from "./i18n";
import { ConnectPhone } from "./ConnectPhone";

const REPOSITORY = "https://github.com/s3ntin3l8/DuomoGrid/blob/main";

const CLIENTS = [
  { name: "phone.extension", text: "phone.extensionText", how: "phone.howInstall", page: "README.md#extension" },
  { name: "phone.android", text: "phone.androidText", how: "phone.howPair", page: "android/README.md#install-on-a-phone" },
  { name: "phone.ios", text: "phone.iosText", how: "phone.howPair", page: "ios/README.md#install-and-pair-on-a-phone-once" },
] as const satisfies readonly { name: MessageKey; text: MessageKey; how: MessageKey; page: string }[];

/** The settings card for the extension and the apps: what each does, and where its setup is written down. */
export function PhoneAndBrowser({ mode }: { mode: "token" | "proxy" }) {
  return (
    <>
      <h2>{t("phone.title")}</h2>
      <p className="meta">{t("phone.intro")}</p>
      {CLIENTS.map((client) => (
        <div key={client.name} className="settings-row">
          <div>
            <strong>{t(client.name)}</strong>
            <p className="meta">{t(client.text)}</p>
          </div>
          {/* Three links read "How to …", so each is named with what it is for. */}
          <a
            className="ui-button ui-button-quiet settings-row-link"
            href={`${REPOSITORY}/${client.page}`}
            target="_blank"
            rel="noreferrer"
            aria-label={`${t(client.how)}: ${t(client.name)}`}
          >
            {t(client.how)}
          </a>
        </div>
      ))}
      <div className="settings-row">
        <ConnectPhone mode={mode} />
      </div>
    </>
  );
}

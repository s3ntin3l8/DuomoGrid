/** The popup's texts and formats follow the browser's interface language. The messages are in `_locales/`. */

export function getMessage(key, ...values) {
  return chrome.i18n.getMessage(key, values.map(String));
}

export function uiLanguage() {
  return chrome.i18n.getUILanguage();
}

const key = "vng-ask-draft";
/** Carries a question from the home page to the request form in the same tab. */
export function saveAskDraft(text: string) {
  try { window.sessionStorage.setItem(key, text); } catch { /* The form simply opens empty. */ }
}
export function takeAskDraft() {
  try {
    const text = window.sessionStorage.getItem(key) ?? "";
    window.sessionStorage.removeItem(key);
    return text.slice(0, 6000);
  } catch { return ""; }
}

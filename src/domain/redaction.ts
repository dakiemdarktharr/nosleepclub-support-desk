// A label followed by a plain word about its state is a problem report, not a secret: "password expired".
// Each word must stand alone, so a value that only starts with one ("expired-2026") is still redacted.
const wordEnd = String.raw`(?=[.,;:!?)]*(?:\s|$))`;
const stateWords = String.raw`(?:stored|kept|saved|managed|redacted|masked|secured|encrypted|rotated|generated|configured|expired|expiring|incorrect|wrong|invalid|locked|blocked|rejected|forgotten|missing|required|unknown|correct|sai|đúng|gì)${wordEnd}`;
const stateNotes = String.raw`${stateWords}|in\s+(?:the\s+)?vault\b|(?:not|no longer)\s+(?:working|accepted|correct|recogni[sz]ed|valid|known|set)${wordEnd}|bao nhiêu${wordEnd}`;
const afterLabel = String.raw`(?:reset|changed?|updated|setup|policy|field|expires|expiry|manager|management|protection|recovery|windows|outlook|office|github|gitlab|confluence)${wordEnd}`;
const secretLabels = String.raw`password|passwd|pwd|token|api[ _-]?key|secret|credential|mật khẩu|mat khau`;
const isSign = String.raw`(?:(?:\bis\b|(?:là|\bla)(?=[\s:=]))|[:=])`;
// People also type more than one sign, as in "password: = …" or "password => > …". The value starts after the last one.
// Only this part may take the spaces and signs that follow: two parts sharing a long run make matching slow.
const moreSigns = String.raw`[\s:=>]*`;
const pastSigns = String.raw`(?![\s:=>])`;
const labelledSecret = new RegExp(
  String.raw`\b((?:aws[ _-]?(?:secret[ _-]?access[ _-]?key|access[ _-]?key[ _-]?id|session[ _-]?token)|secret[ _-]?access[ _-]?key|access[ _-]?key[ _-]?id|private[ _-]?key|${secretLabels})\s*(?:["']\s*)?${isSign}${moreSigns}(?:-\s+)?)${pastSigns}(?!${stateNotes})(?:"[^"]*"|'[^']*'|[^\s,;]+)`, "gi");
const adjacentSecret = new RegExp(
  String.raw`\b((?:${secretLabels})\s+)(?!${stateWords}|${afterLabel})(?:(?=[^\s,;]*\d)(?=[^\s,;]*\p{L})[^\s,;]{6,}|[A-Za-z0-9_./+@-]{6,}\b)`, "giu");
// A date or an error code is readable only when the word before it announces one: "changed on: 2026-10-01".
// "mk wifi: 01-01-1990" and "password for VPN is Admin-2024" are values.
const announcedNote = String.raw`(?<=(?:\bon|since|until|date|expir\w+|ngày|ngay|hạn|\bhan)\s*${isSign}${moreSigns})\d{1,4}[-/]\d{1,2}[-/]\d{1,4}${wordEnd}|(?<=(?:error|code|lỗi|\bloi|mã)\s*${isSign}${moreSigns})0x[0-9a-f]+${wordEnd}`;
// "mật khẩu của tôi là …", "password for VPN is …": words may stand between the label and its value.
const qualifiedSecret = new RegExp(
  String.raw`((?<![\p{L}\p{N}_])(?:${secretLabels}|passcode|passphrase|pass|mk)(?:[ \t]+[\p{L}\p{N}_.'-]{1,24}){0,5}?\s*${isSign}${moreSigns}["']?)${pastSigns}` +
  // Links stay readable; other values need a digit or symbol, so ordinary words after ":" are kept.
  String.raw`(?!${announcedNote}|https?://|(?<=https?:)//|\[REDACTED)(?=[^\s,;]*[0-9!@#$%^&*])[^\s,;]{4,}`, "giu");
// One Vietnamese word has at most seven letters, so a longer or plain-ASCII run after "của tôi là" is a value.
const ownSecret = new RegExp(
  String.raw`((?<![\p{L}\p{N}_])(?:${secretLabels}|mk)(?:\s+(?:của (?:tôi|mình|em|tớ)|cua (?:toi|minh|em|to)|mới|moi|cũ|hiện tại|hien tai))+\s*${isSign}${moreSigns}["']?)${pastSigns}` +
  String.raw`(?!${stateNotes}|(?:không|khong)\s+\p{L})(?:[!-+\--:<-~]{4,}(?=[\s,;]|$)|[^\s,;]{8,})`, "giu");

// Read a complete quoted value before shorter patterns can hide just one word of it.
const quotedSecret = new RegExp(
  String.raw`((?<![\p{L}\p{N}_])(?:${secretLabels}|passcode|passphrase|pass|mk)(?:[ \t]+[\p{L}\p{N}_-]{1,24}){0,5}?\s*${isSign}${moreSigns})(?:"[^"]*"|'[^']*')`, "giu");
// With no separator, require a known service and preserve status reports and product names.
const servicePassword = new RegExp(
  String.raw`((?<![\p{L}\p{N}_])(?:password|passwd|passcode|pass|pwd|mật khẩu|mat khau|mk)\s+(?:wi-?fi|outlook|vpn|windows|office|github|gitlab)\s+)` +
  String.raw`(?!${stateNotes}|${afterLabel}|(?:office365|microsoft365|windows1[01]|connection|authentication|validation)${wordEnd})(?:"[^"]*"|'[^']*'|[a-z\d]{8,}[.!?:)]*(?=[\s,;]|$))`, "giu");

// "Mật khẩu wifi phòng họp Abc@12345": a few words name the place and the value follows without a sign.
// Require a symbol after an arbitrary place name. Keep mixed Unicode wifi values masked.
const namedSecret = new RegExp(
  String.raw`((?<![\p{L}\p{N}_])(?:password|passwd|passcode|pass|pwd|mật khẩu|mat khau|mk)\s+(?:[\p{L}\p{N}_-]{1,24}\s+){1,3}?)(?!https?://|\[REDACTED|[A-Z0-9][A-Z0-9.!#$%&'*+/=?^_\x60{|}~-]*@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+(?=[\s,;]|$))(?=[^\s,;]*\d)(?=[^\s,;]*\p{L})(?:(?=[^\s,;]*[!@#$%^&*])[^\s,;]{6,}|(?<=\bwi-?fi\s+)[^\s,;]{8,})`, "giu");

// Only the tool's own options may stand before its "-u"; after an image or another command it can be a login.
const dockerOptions = String.raw`(?:[ \t]+(?:(?:--name|--network|--workdir|--volume|--publish|--env|-v|-p|-e|-w)[ \t]+[^\s-]\S*|-[^\s]+)){0,12}`;
const notLogin = String.raw`(?<=\b(?:docker|podman)[ \t]+(?:run|exec|create)${dockerOptions}[ \t]+(?:-u|--user)(?:[ \t]{1,20}|=))["']?(?:\d{1,6}:\d{1,6}|([\w-]+):\1)(?=[\s"',;]|$)|(?<=\brsync(?:[ \t]+-[^\s]+){0,12}[ \t]+-u[ \t]{1,20})["']?[^\s:"']+:[/~.]`;
// One word as a shell reads it: quoted and plain parts may follow each other, as in admin:"Sec ret1".
const shellWord = String.raw`(?:"(?:\\.|[^"\\\n])*"|'[^'\n]*'|\\.|[^\s\\])+`;
const loginOption = new RegExp(String.raw`(?<=\s(?:-u|--user)(?:[ \t]{1,20}|=))(?!${notLogin})(?=[^\s:]+:\S)${shellWord}`, "g");
const curlLogin = new RegExp(String.raw`(\bcurl\b(?:[^\n]|\\\r?\n)*?\s(?:-[a-z]{0,8}u|--user)(?:[ \t=]|\\\r?\n){0,20})(?=["']|[^\s:]+:\S)${shellWord}`, "gi");

// Redact before extraction, persistence, audit and response. Never retain the original secret.
export function redact(text: string): { text: string; markers: string[] } {
  const markers = new Set<string>();
  // Match the same Unicode forms that extraction understands, before any boundary.
  let safe = text.normalize("NFKC").replace(/[\u200B-\u200F\u2060\uFEFF]/g, "");
  const replace = (pattern: RegExp, marker: string, replacement: string) => {
    safe = safe.replace(pattern, () => {
      markers.add(marker);
      return replacement;
    });
  };
  replace(
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|$)/gi,
    "PRIVATE_KEY",
    "[REDACTED_PRIVATE_KEY]",
  );
  replace(
    /\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{8,}|glpat-[A-Za-z0-9_-]{8,}|xox[a-z]-[A-Za-z0-9-]{8,}|AIza[A-Za-z0-9_-]{30,}|github_pat_[A-Za-z0-9_]+|(?:AKIA|ASIA)[A-Z0-9]{16})\b/g,
    "TOKEN",
    "[REDACTED_TOKEN]",
  );
  safe = safe.replace(
    /\b((?:aws_secret_access_key|aws_session_token|client_secret|access_token|refresh_token|private_key)\s*["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}]+)/gi,
    (_, prefix: string) => {
      markers.add("SECRET_VALUE");
      return prefix + "[REDACTED]";
    },
  );
  safe = safe.replace(
    /((?:mã xác minh|ma xac minh|mã otp|ma otp|\botp|verification code|one[ -]time code)\s*(?:["']\s*)?(?:(?::|=|là|la|is)\s*)?["']?)[0-9](?:[ -]?[0-9]){3,9}(?![ -]*[0-9])/gi,
    (_, prefix: string) => {
      markers.add("VERIFICATION_CODE");
      return prefix + "[REDACTED_VERIFICATION_CODE]";
    },
  );
  replace(/\bBearer\s+[^\s,;]+/gi, "TOKEN", "Bearer [REDACTED_TOKEN]");
  replace(/(?<=\bAuthorization\s*["']?\s*[:=]\s*["']?)Basic\s+[A-Za-z0-9+/=_-]+/gi, "TOKEN", "Basic [REDACTED_TOKEN]");
  replace(/\bhttps:\/\/hooks\.slack\.com\/[^\s,;]+/gi, "TOKEN", "[REDACTED_TOKEN]");
  // "-u name:password" is a login. Only a user and group for docker ("1000:1000", "root:root") and a path for rsync are not.
  replace(loginOption, "CONNECTION_CREDENTIAL", "[REDACTED]");
  // curl also takes it without a space, after other short options, and in quotes with spaces inside.
  safe = safe.replace(curlLogin, (_, prefix: string) => {
    markers.add("CONNECTION_CREDENTIAL");
    return prefix + "[REDACTED]";
  });
  replace(
    /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
    "TOKEN",
    "[REDACTED_TOKEN]",
  );
  for (const pattern of [quotedSecret, labelledSecret, servicePassword]) safe = safe.replace(pattern, (_, prefix: string) => {
    markers.add("SECRET_VALUE");
    return prefix + "[REDACTED]";
  });
  // Tickets frequently paste `token VALUE` without `=` or `:`. Keep common
  // support phrases such as "password reset" intact, but redact value-like
  // material before it reaches extraction, persistence, audit or a model.
  safe = safe.replace(
    adjacentSecret,
    (_, prefix: string) => {
      markers.add("SECRET_VALUE");
      return prefix + "[REDACTED]";
    },
  );
  for (const pattern of [ownSecret, qualifiedSecret, namedSecret]) safe = safe.replace(pattern, (_, prefix: string) => {
    markers.add("SECRET_VALUE");
    return prefix + "[REDACTED]";
  });
  safe = safe.replace(
    // A database password may itself contain "/" or "@"; a web link may have both in its path.
    /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:(?:(?<!https?:\/\/[^\s/@:]+:)[^\s]+|[^\s/@]+)@/gi,
    (_, protocol: string) => {
      markers.add("CONNECTION_CREDENTIAL");
      return protocol + "[REDACTED]@";
    },
  );
  // Only explicit labels and bounded formats: unlabeled numbers may be ticket
  // IDs/resources. These masks neither validate identity nor anonymize all PII.
  safe = safe.replace(
    /((?:\bCCCD|căn cước(?: công dân)?|can cuoc(?: cong dan)?)\s*(?:["']\s*)?(?:(?:[:=]|là|la|is)\s*)?["']?)[0-9](?:[ .-]?[0-9]){11}(?![ .-]*[0-9])/gi,
    (_, prefix: string) => {
      markers.add("LABELED_IDENTITY_NUMBER");
      return prefix + "[REDACTED_IDENTITY_NUMBER]";
    },
  );
  safe = safe.replace(
    /((?:số điện thoại|so dien thoai|\bsđt|\bsdt|\bphone(?: number)?|\bmobile(?: number)?)\s*(?:[:=]|là|la|is)?\s*)(?:0|\+84[ .-]?)[35789](?:[ .-]?[0-9]){8}(?![ .-]*[0-9])/gi,
    (_, prefix: string) => {
      markers.add("LABELED_PHONE_NUMBER");
      return prefix + "[REDACTED_PHONE_NUMBER]";
    },
  );
  replace(/\b[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+\b/gi,
    "EMAIL", "[REDACTED_EMAIL]");
  safe = safe.replace(
    /((?:số tài khoản|so tai khoan|\bstk|bank account(?: number)?)\s*(?:[:=]|là|la|is)?\s*)[0-9](?:[ .-]?[0-9]){5,23}(?![ .-]*[0-9])/gi,
    (_, prefix: string) => { markers.add("LABELED_BANK_ACCOUNT"); return prefix + "[REDACTED_BANK_ACCOUNT]"; },
  );
  safe = safe.replace(
    /((?:hộ chiếu|ho chieu|passport(?: number)?)\s*(?:[:=]|là|la|is)?\s*)[a-z]{0,2}[0-9]{6,9}\b/gi,
    (_, prefix: string) => { markers.add("LABELED_PASSPORT"); return prefix + "[REDACTED_PASSPORT]"; },
  );
  safe = safe.replace(
    /((?:employee[ _-]?id|mã nhân viên|ma nhan vien)\s*["']?\s*[:=]\s*["']?)[a-z0-9][a-z0-9_-]{2,63}\b/gi,
    (_, prefix: string) => {
      markers.add("LABELED_EMPLOYEE_ID");
      return prefix + "[REDACTED_EMPLOYEE_ID]";
    },
  );
  return { text: safe, markers: [...markers] };
}

// src/content-check/contentCheck.ts
var CONTENT_REFUSED = "content_refused";
var SCREENING_UNAVAILABLE = "screening_unavailable";
var CONTENT_SUPPORT_EMAIL = "support@omni.dev";
var CONTENT_SUPPORT_MAILTO = `mailto:${CONTENT_SUPPORT_EMAIL}`;
var REFUSED_SUMMARY = {
  image: "This image didn't pass Omni's content check.",
  "attached-image": "One of the attached images didn't pass Omni's content check.",
  video: "This video didn't pass Omni's content check.",
  text: "This text didn't pass Omni's content check.",
  content: "This didn't pass Omni's content check."
};
var REFUSED_NEXT_STEP = {
  image: "Try a different image.",
  "attached-image": "Remove it and try a different one.",
  video: "Try a different video.",
  text: "Try different wording.",
  content: "Try something different."
};
var UNAVAILABLE_SUMMARY = {
  image: "This image couldn't be checked right now.",
  "attached-image": "The attached images couldn't be checked right now.",
  video: "This video couldn't be checked right now.",
  text: "This text couldn't be checked right now.",
  content: "This couldn't be checked right now."
};
var UNAVAILABLE_NEXT_STEP = {
  image: "Try again in a moment.",
  "attached-image": "Try again in a moment, or send without them.",
  video: "Try again in a moment.",
  text: "Try again in a moment.",
  content: "Try again in a moment."
};
var SUPPORT_LINE_LEAD = "If you think this is a mistake, contact";
var NOTHING_CHARGED = "Nothing was charged.";
var contentCheckCopy = (code, options = {}) => {
  const kind = options.kind ?? "content";
  const charge = options.nothingCharged ? NOTHING_CHARGED : undefined;
  if (code === SCREENING_UNAVAILABLE) {
    const summary = UNAVAILABLE_SUMMARY[kind];
    const nextStep = UNAVAILABLE_NEXT_STEP[kind];
    return {
      code,
      summary,
      nextStep,
      ...charge && { charge },
      message: [summary, nextStep, charge].filter(Boolean).join(" ")
    };
  }
  const summary = REFUSED_SUMMARY[kind];
  const nextStep = REFUSED_NEXT_STEP[kind];
  const supportLine = `${SUPPORT_LINE_LEAD} ${CONTENT_SUPPORT_EMAIL}.`;
  return {
    code: CONTENT_REFUSED,
    summary,
    nextStep,
    ...charge && { charge },
    supportEmail: CONTENT_SUPPORT_EMAIL,
    supportLead: SUPPORT_LINE_LEAD,
    supportLine,
    message: [summary, nextStep, charge, supportLine].filter(Boolean).join(" ")
  };
};
var contentCheckMessage = (code, options) => contentCheckCopy(code, options).message;
var CONTENT_CHECK_STATUS = {
  [CONTENT_REFUSED]: 422,
  [SCREENING_UNAVAILABLE]: 503
};
var contentCheckRefusal = (code, options) => ({
  ok: false,
  status: CONTENT_CHECK_STATUS[code],
  code,
  error: contentCheckMessage(code, options)
});
var contentCheckGraphQLCode = (code) => code === CONTENT_REFUSED ? "CONTENT_REFUSED" : "SCREENING_UNAVAILABLE";
var isContentCheckCode = (value) => value === CONTENT_REFUSED || value === SCREENING_UNAVAILABLE;
var LEGACY_CODES = {
  image_refused: CONTENT_REFUSED,
  image_rejected: CONTENT_REFUSED,
  content_flagged: CONTENT_REFUSED,
  image_check_unavailable: SCREENING_UNAVAILABLE,
  moderation_unavailable: SCREENING_UNAVAILABLE
};
var toContentCheckCode = (value) => {
  if (typeof value !== "string")
    return null;
  const code = value.toLowerCase();
  if (isContentCheckCode(code))
    return code;
  return LEGACY_CODES[code] ?? null;
};
var MAX_DEPTH = 4;
var readCode = (value, depth) => {
  if (depth > MAX_DEPTH || value === null || value === undefined)
    return null;
  if (typeof value === "string")
    return toContentCheckCode(value);
  if (typeof value !== "object")
    return null;
  const record = value;
  const direct = toContentCheckCode(record.code);
  if (direct)
    return direct;
  const errors = Array.isArray(record.errors) ? record.errors : [];
  for (const candidate of [
    record.extensions,
    record.body,
    record.response,
    record.cause,
    ...errors
  ]) {
    const found = readCode(candidate, depth + 1);
    if (found)
      return found;
  }
  return null;
};
var contentCheckCodeOf = (value) => readCode(value, 0);
export {
  CONTENT_CHECK_STATUS,
  CONTENT_REFUSED,
  CONTENT_SUPPORT_EMAIL,
  CONTENT_SUPPORT_MAILTO,
  SCREENING_UNAVAILABLE,
  contentCheckCodeOf,
  contentCheckCopy,
  contentCheckGraphQLCode,
  contentCheckMessage,
  contentCheckRefusal,
  isContentCheckCode,
  toContentCheckCode
};

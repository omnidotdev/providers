// src/email/suggestEmail.ts
var MISTYPED_COM = new Set([
  "cim",
  "cin",
  "cmo",
  "comm",
  "coml",
  "con",
  "conm",
  "cpm",
  "ocm",
  "vom",
  "xom"
]);
var MISTYPED_PROVIDER_COM = new Set(["cm", "co", "om"]);
var PROVIDERS = [
  "gmail",
  "yahoo",
  "hotmail",
  "outlook",
  "icloud",
  "protonmail"
];
var REAL_LOOKALIKES = new Set(["cloud", "email", "mail", "ymail"]);
var isOneSlipAway = (typed, meant) => {
  if (typed === meant || Math.abs(typed.length - meant.length) > 1) {
    return false;
  }
  let i = 0;
  while (i < typed.length && typed[i] === meant[i])
    i++;
  const typedRest = typed.slice(i);
  const meantRest = meant.slice(i);
  return typedRest.slice(1) === meantRest.slice(1) || typedRest.slice(1) === meantRest || typedRest === meantRest.slice(1) || typedRest.length > 1 && typedRest[0] === meantRest[1] && typedRest[1] === meantRest[0] && typedRest.slice(2) === meantRest.slice(2);
};
function suggestEmail(email) {
  const match = /^([^\s@]+)@([^\s@.]+)\.([^\s@]+)$/.exec(email.trim());
  if (!match)
    return null;
  const [, local, rawName, rawEnding] = match;
  if (!local || !rawName || !rawEnding)
    return null;
  const name = rawName.toLowerCase();
  const ending = rawEnding.toLowerCase();
  const provider = PROVIDERS.includes(name) ? name : REAL_LOOKALIKES.has(name) ? undefined : PROVIDERS.find((known) => isOneSlipAway(name, known));
  const endingIsSlip = MISTYPED_COM.has(ending) || provider !== undefined && MISTYPED_PROVIDER_COM.has(ending);
  if (ending !== "com" && !endingIsSlip)
    return null;
  const domain = `${provider ?? name}.com`;
  return domain === `${name}.${ending}` ? null : `${local}@${domain}`;
}
export {
  suggestEmail
};

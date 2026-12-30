/**
 * Spot the common slips in an email address (`gmail.con`, `gmial.com`) and
 * offer the address that was probably meant. A mistyped address saves fine and
 * then no email ever reaches its owner, password resets included.
 *
 * Only ever a suggestion: a few people really do have an unusual domain, so
 * nothing is corrected or refused on its own
 */

/** Endings that do not exist, so they are a slip on any domain */
const MISTYPED_COM = new Set([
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
  "xom",
]);

/** Real country endings, so only a slip after a provider that has no such site */
const MISTYPED_PROVIDER_COM = new Set(["cm", "co", "om"]);

const PROVIDERS = [
  "gmail",
  "yahoo",
  "hotmail",
  "outlook",
  "icloud",
  "protonmail",
];

/** Real domains that sit one letter away from a provider */
const REAL_LOOKALIKES = new Set(["cloud", "email", "mail", "ymail"]);

/** One letter added, missing, wrong, or swapped with its neighbour */
const isOneSlipAway = (typed: string, meant: string): boolean => {
  if (typed === meant || Math.abs(typed.length - meant.length) > 1) {
    return false;
  }
  let i = 0;
  while (i < typed.length && typed[i] === meant[i]) i++;
  const typedRest = typed.slice(i);
  const meantRest = meant.slice(i);
  return (
    typedRest.slice(1) === meantRest.slice(1) ||
    typedRest.slice(1) === meantRest ||
    typedRest === meantRest.slice(1) ||
    (typedRest.length > 1 &&
      typedRest[0] === meantRest[1] &&
      typedRest[1] === meantRest[0] &&
      typedRest.slice(2) === meantRest.slice(2))
  );
};

/** The address probably meant, or null when nothing looks mistyped */
export function suggestEmail(email: string): string | null {
  const match = /^([^\s@]+)@([^\s@.]+)\.([^\s@]+)$/.exec(email.trim());
  if (!match) return null;
  const [, local, rawName, rawEnding] = match;
  if (!local || !rawName || !rawEnding) return null;
  const name = rawName.toLowerCase();
  const ending = rawEnding.toLowerCase();

  const provider = PROVIDERS.includes(name)
    ? name
    : REAL_LOOKALIKES.has(name)
      ? undefined
      : PROVIDERS.find((known) => isOneSlipAway(name, known));

  const endingIsSlip =
    MISTYPED_COM.has(ending) ||
    (provider !== undefined && MISTYPED_PROVIDER_COM.has(ending));
  if (ending !== "com" && !endingIsSlip) return null;

  const domain = `${provider ?? name}.com`;
  return domain === `${name}.${ending}` ? null : `${local}@${domain}`;
}

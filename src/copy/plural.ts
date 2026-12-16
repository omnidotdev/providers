/**
 * Count-aware noun forms for user-facing copy. Every count shown to a user
 * goes through these helpers so a label never reads "1 visits"
 *
 * Plural categories come from `Intl.PluralRules` (CLDR) rather than a
 * hand-rolled `count === 1` check, so negatives ("-1 day") and fractions
 * ("1.5 hours") pick the right form
 */

// Noun forms are English, so the category is always chosen by English rules
const englishPluralRules = new Intl.PluralRules("en-US");

const numberFormats = new Map<string, Intl.NumberFormat>();

/** Cached number formatter per locale (construction is relatively costly) */
const getNumberFormat = (locale: string): Intl.NumberFormat => {
  let format = numberFormats.get(locale);

  if (!format) {
    format = new Intl.NumberFormat(locale);
    numberFormats.set(locale, format);
  }

  return format;
};

/**
 * Pick the singular or plural form of a noun for a count. Only the noun is
 * returned, so the caller keeps control of how the number renders; use
 * `formatCount` for a complete label.
 *
 * @param count - The count the noun describes.
 * @param one - Singular form, e.g. `"visit"`.
 * @param other - Plural form. Defaults to `one` + `"s"`; pass it for irregular nouns (`"person"`, `"people"`).
 * @returns `one` when the count takes the singular, otherwise `other`.
 *
 * @example
 * pluralize(1, "visit"); // "visit"
 * pluralize(3, "repository", "repositories"); // "repositories"
 */
export const pluralize = (
  count: number,
  one: string,
  other = `${one}s`,
): string => (englishPluralRules.select(count) === "one" ? one : other);

/**
 * Format a count and its noun as one label, e.g. `"1,234 visits"`.
 *
 * @param count - The count to show.
 * @param one - Singular form, e.g. `"visit"`.
 * @param other - Plural form. Defaults to `one` + `"s"`.
 * @param locale - Locale for the number only (grouping and decimal separators). Defaults to `"en-US"`; the noun forms are English, so the singular or plural choice always follows English rules.
 * @returns The formatted number, a space, and the matching noun form.
 *
 * @example
 * formatCount(1, "visit"); // "1 visit"
 * formatCount(1234, "person", "people"); // "1,234 people"
 */
export const formatCount = (
  count: number,
  one: string,
  other = `${one}s`,
  locale = "en-US",
): string =>
  `${getNumberFormat(locale).format(count)} ${pluralize(count, one, other)}`;

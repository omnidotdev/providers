// src/copy/plural.ts
var englishPluralRules = new Intl.PluralRules("en-US");
var numberFormats = new Map;
var getNumberFormat = (locale) => {
  let format = numberFormats.get(locale);
  if (!format) {
    format = new Intl.NumberFormat(locale);
    numberFormats.set(locale, format);
  }
  return format;
};
var pluralize = (count, one, other = `${one}s`) => englishPluralRules.select(count) === "one" ? one : other;
var formatCount = (count, one, other = `${one}s`, locale = "en-US") => `${getNumberFormat(locale).format(count)} ${pluralize(count, one, other)}`;
export {
  formatCount,
  pluralize
};

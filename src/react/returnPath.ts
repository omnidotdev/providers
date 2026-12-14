/**
 * Search param that carries the page a signed-out visitor asked for through
 * sign-in, so they land back on it afterwards (e.g. `/?redirect=/case/42`)
 */
export const RETURN_PATH_PARAM = "redirect";

/**
 * The page to return to after sign-in, from the `redirect` search param. The
 * value is user-controlled, so only a same-origin relative path is honored: it
 * must start with a single `/`, and may not hold `//`, a backslash, a scheme,
 * or a control character (browsers strip tabs and newlines, which would turn
 * `/\t/host` into `//host`). Anything else answers null, so a crafted link can
 * never redirect off-site
 * @param value - The raw search param value
 * @returns The path, or null when it is missing or unsafe
 */
export const safeReturnPath = (value: unknown): string | null => {
  if (typeof value !== "string" || value.length > 2048) return null;
  if (!value.startsWith("/")) return null;
  if (value.includes("//") || value.includes("\\")) return null;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting them is the point
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  if (/^\/[a-z][a-z0-9+.-]*:/i.test(value)) return null;

  return value;
};

/**
 * Route `validateSearch` for a sign-in or landing page that honors a return
 * path: keeps `redirect` only when it is a safe same-origin path
 * @param search - The raw route search params
 * @returns `{ redirect }` when safe, otherwise an empty object
 */
export const validateReturnSearch = (
  search: Record<string, unknown>,
): { redirect?: string } => {
  const redirect = safeReturnPath(search[RETURN_PATH_PARAM]);

  return redirect ? { redirect } : {};
};

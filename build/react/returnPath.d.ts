/**
 * Search param that carries the page a signed-out visitor asked for through
 * sign-in, so they land back on it afterwards (e.g. `/?redirect=/case/42`)
 */
export declare const RETURN_PATH_PARAM = "redirect";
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
export declare const safeReturnPath: (value: unknown) => string | null;
/**
 * Route `validateSearch` for a sign-in or landing page that honors a return
 * path: keeps `redirect` only when it is a safe same-origin path
 * @param search - The raw route search params
 * @returns `{ redirect }` when safe, otherwise an empty object
 */
export declare const validateReturnSearch: (search: Record<string, unknown>) => {
    redirect?: string;
};

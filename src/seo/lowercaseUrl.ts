/**
 * Lowercase handle and slug URLs. An Omni `@handle` and the slugs users mint
 * under it are stored lowercase, so an address typed with capitals
 * (`/@Acme/Roadmap`) moves permanently to its lowercase form
 * (`/@acme/roadmap`): the link still opens, and search engines keep a single
 * address. Only the segments the caller names change. An item key (`API-42`),
 * an ID, a token, or a file name can be case-sensitive, so every other segment
 * keeps its case, as do the query string and the fragment
 */

export interface LowercaseUrlOptions {
  /**
   * Which path segments hold a handle or slug, counted from 0 after the
   * leading slash: in `/@acme/roadmap/API-42`, 0 is `@acme`, 1 is `roadmap`,
   * and 2 is the key `API-42`. Defaults to `[0]`, the handle alone
   */
  segments?: readonly number[];
}

/** Leading `scheme://authority` of an absolute URL, kept as it is */
const ORIGIN = /^[a-z][a-z\d+.-]*:\/\/[^/?#]*/i;

/**
 * ASCII capitals in a segment, lowercased. A percent escape keeps its case,
 * so an encoded character never bounces between two spellings
 */
const lowercaseSegment = (segment: string): string =>
  segment.replace(/%[\dA-Fa-f]{2}|[A-Z]/g, (match) =>
    match.startsWith("%") ? match : match.toLowerCase(),
  );

/**
 * Where to send a URL whose handle or slug segments carry capitals, or null
 * when they are already lowercase. Takes a path (`/@Acme?tab=About#Top`) or an
 * absolute URL and answers in the same form, keeping the origin, every other
 * segment, the query string, and the fragment exactly as sent
 * @param url - The requested path or URL
 * @param options - Which segments hold a handle or slug
 * @returns The lowercase URL, or null when nothing needs to change
 */
export const lowercaseRedirect = (
  url: string,
  { segments = [0] }: LowercaseUrlOptions = {},
): string | null => {
  const origin = url.match(ORIGIN)?.[0] ?? "";
  const rest = url.slice(origin.length);
  const end = rest.search(/[?#]/);
  const path = end === -1 ? rest : rest.slice(0, end);
  const tail = end === -1 ? "" : rest.slice(end);

  // a path starts with "/", so part 0 is empty and segment n is part n + 1
  const parts = path.split("/");
  let changed = false;

  for (const index of segments) {
    const at = index + 1;
    const part = parts[at];
    if (index < 0 || part === undefined) continue;

    const lower = lowercaseSegment(part);
    if (lower !== part) {
      parts[at] = lower;
      changed = true;
    }
  }

  return changed ? `${origin}${parts.join("/")}${tail}` : null;
};

/** The redirect a router throws, such as TanStack Router's `redirect` */
export type RedirectFactory = (options: {
  href: string;
  statusCode: number;
}) => unknown;

export interface CreateLowercaseRedirectOptions extends LowercaseUrlOptions {
  /**
   * The router's redirect builder, passed in so this module stays free of
   * any router (`import { redirect } from "@tanstack/react-router"`)
   */
  redirect: RedirectFactory;
}

/**
 * A route `beforeLoad` that sends an address with capitals in its handle or
 * slug segments to the lowercase form for good (301), on the server render
 * and on client navigation alike. Call it first in an existing `beforeLoad`,
 * or pass it as the whole hook:
 *
 * ```ts
 * import { redirect } from "@tanstack/react-router";
 * import { createLowercaseRedirect } from "@omnidotdev/providers/seo";
 *
 * const toLowercase = createLowercaseRedirect({ redirect, segments: [0, 1] });
 *
 * export const Route = createFileRoute("/@{$workspaceSlug}/$projectSlug")({
 *   beforeLoad: toLowercase,
 * });
 * ```
 * @param options - The router's redirect builder and which segments hold a handle or slug
 * @returns A hook that throws the redirect when the address has capitals there
 */
export const createLowercaseRedirect = ({
  redirect,
  segments,
}: CreateLowercaseRedirectOptions) => {
  return ({ location }: { location: { href: string } }): void => {
    const href = lowercaseRedirect(location.href, { segments });
    if (href) throw redirect({ href, statusCode: 301 });
  };
};

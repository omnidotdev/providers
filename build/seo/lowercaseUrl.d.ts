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
/**
 * Where to send a URL whose handle or slug segments carry capitals, or null
 * when they are already lowercase. Takes a path (`/@Acme?tab=About#Top`) or an
 * absolute URL and answers in the same form, keeping the origin, every other
 * segment, the query string, and the fragment exactly as sent
 * @param url - The requested path or URL
 * @param options - Which segments hold a handle or slug
 * @returns The lowercase URL, or null when nothing needs to change
 */
export declare const lowercaseRedirect: (url: string, { segments }?: LowercaseUrlOptions) => string | null;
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
export declare const createLowercaseRedirect: ({ redirect, segments, }: CreateLowercaseRedirectOptions) => ({ location }: {
    location: {
        href: string;
    };
}) => void;

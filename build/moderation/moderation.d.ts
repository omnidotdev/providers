/**
 * Content moderation via Say Less.
 *
 * A thin, swappable client with a configurable failure stance. With no `url`,
 * moderation is a noop that allows everything (a service with no provider
 * cannot block content). When configured, text is checked against the Say Less
 * `/check` endpoint, presenting `apiKey` (when set) in the `x-api-key` header.
 *
 * On a provider error, timeout, non-200, or unreadable reply the client fails
 * OPEN (allow) by default, so an outage never blocks legitimate input.
 * Public-serve paths that must not leak unscreened content should set
 * `failClosed: true`, which treats any such failure as flagged. Either way the
 * result carries `unavailable: true`, so a caller can tell "try again" (an
 * outage) apart from "this content is not allowed" (a real flag).
 *
 * Tell people what happened with the shared content check copy
 * (`@omnidotdev/providers/content-check`): `content_refused` for a flag,
 * `screening_unavailable` for an outage, never the provider's name.
 */
/** Outcome of a moderation check. */
export interface ModerationResult {
    /** True when the content must not be accepted (a real flag, or an outage with `failClosed`) */
    flagged: boolean;
    /**
     * Present (true) only when the provider could not be asked or understood.
     * Check it before `flagged` to tell an outage from a refusal
     */
    unavailable?: true;
}
/** Configuration for {@link createModerator}. */
export interface ModeratorConfig {
    /** Say Less base URL. Absent disables moderation (allow all). */
    url?: string;
    /**
     * Say Less API key, sent in the `x-api-key` header. Absent sends no key,
     * which Say Less refuses once it requires keys.
     */
    apiKey?: string;
    /**
     * Failure stance. `false` (default) allows content on any provider
     * error/timeout/non-200; `true` flags it. Use `true` on public-serve paths.
     */
    failClosed?: boolean;
    /** Request timeout in milliseconds. Defaults to 2000. */
    timeoutMs?: number;
    /** Injectable fetch, for testing. Defaults to the global `fetch`. */
    fetchImpl?: typeof fetch;
}
/** A moderation client. */
export interface Moderator {
    moderateText(text: string): Promise<ModerationResult>;
}
/** Create a moderation client bound to a provider URL and failure stance. */
export declare const createModerator: (config?: ModeratorConfig) => Moderator;

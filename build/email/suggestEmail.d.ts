/**
 * Spot the common slips in an email address (`gmail.con`, `gmial.com`) and
 * offer the address that was probably meant. A mistyped address saves fine and
 * then no email ever reaches its owner, password resets included.
 *
 * Only ever a suggestion: a few people really do have an unusual domain, so
 * nothing is corrected or refused on its own
 */
/** The address probably meant, or null when nothing looks mistyped */
export declare function suggestEmail(email: string): string | null;

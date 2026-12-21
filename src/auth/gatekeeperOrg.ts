import { gatekeeperForwardingHeaders } from "./gatekeeperForwarding";
import { normalizeWorkspaceLinks } from "./workspaceLinks";

import type { GatekeeperForwarder } from "./gatekeeperForwarding";
import type { WorkspaceLink } from "./types";

/** Organization management types returned by Gatekeeper */
type GatekeeperOrganization = {
  id: string;
  name: string;
  slug: string;
  /** Organization logo URL, if set */
  logo?: string | null;
  /**
   * Workspace links (website, socials, etc.), if any. Always a parsed array:
   * the fetch methods below run the raw response through `normalizeWorkspaceLinks`,
   * because Gatekeeper's `get-full-organization` returns the stored JSON string.
   */
  links?: WorkspaceLink[];
  type: "personal" | "team";
  createdAt: string;
};

type GatekeeperMember = {
  id: string;
  userId: string;
  organizationId: string;
  role: "owner" | "admin" | "member";
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    image: string | null;
  };
};

type GatekeeperInvitation = {
  id: string;
  email: string;
  role: string | null;
  status: "pending" | "accepted" | "rejected" | "cancelled";
  expiresAt: string;
  inviterId: string;
  organizationId: string;
  createdAt: string;
};

type GatekeeperMemberRole = "owner" | "admin" | "member";

/**
 * Result of a unified-namespace availability check (usernames + team org
 * slugs). `conflict` names what already owns the handle, when taken.
 */
type NamespaceAvailability = {
  available: boolean;
  conflict?: "username" | "organization" | null;
};

/** Error thrown by GatekeeperOrgClient methods */
class GatekeeperOrgError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GatekeeperOrgError";
    this.status = status;
  }

  get isSessionExpired() {
    return this.status === 401;
  }

  get isForbidden() {
    return this.status === 403;
  }
}

/** Generate a URL-safe slug from a name */
const slugify = (name: string): string =>
  name
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);

/**
 * Typed client for Better Auth organization plugin endpoints on Gatekeeper.
 * GET endpoints pass query params directly (not as serialized JSON).
 * POST endpoints use JSON body.
 *
 * Member reads and mutations use Better Auth's permission-checked organization
 * endpoints (`/organization/*`): the caller's OAuth access token is resolved to
 * a session by Gatekeeper's oidc-access-token plugin, and Better Auth enforces
 * that the caller is an appropriately-privileged member of the target org. These
 * must run server-side, since the client sets an `Origin` header (which browsers
 * forbid overriding) and Gatekeeper only trusts the IdP origin.
 *
 * `listMembersViaService` is the exception: it hits the service-only
 * `/api/organization/members` route (gated on `ORG_SYNC_SERVICE_TOKEN`) for
 * trusted server-to-server callers that act without a user session.
 */
class GatekeeperOrgClient {
  private baseUrl: string;
  private forwarder: GatekeeperForwarder | undefined;

  /**
   * @param baseUrl - Gatekeeper's base URL
   * @param options.forwarder - The app's OAuth client credentials and the
   * current request's client IP, so each user call carries the user's IP for
   * Gatekeeper's per-IP limits (see `gatekeeperForwardingHeaders`)
   */
  constructor(
    baseUrl: string,
    options: { forwarder?: GatekeeperForwarder } = {},
  ) {
    this.baseUrl = baseUrl;
    this.forwarder = options.forwarder;
  }

  /** Build authorization and origin headers */
  private authHeaders(
    accessToken: string,
    json?: boolean,
  ): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      Origin: this.baseUrl,
      ...gatekeeperForwardingHeaders(this.forwarder),
    };

    if (json) {
      headers["Content-Type"] = "application/json";
    }

    return headers;
  }

  /** Parse an error response into a GatekeeperOrgError */
  private async parseError(
    response: Response,
    fallback: string,
  ): Promise<GatekeeperOrgError> {
    if (response.status === 401) {
      return new GatekeeperOrgError(
        "Session expired. Please sign out and sign back in to re-authenticate.",
        401,
      );
    }

    try {
      const body = (await response.json()) as { message?: string };

      return new GatekeeperOrgError(body.message || fallback, response.status);
    } catch {
      return new GatekeeperOrgError(fallback, response.status);
    }
  }

  /** Create an organization */
  async createOrganization(
    params: { name: string; slug?: string },
    accessToken: string,
  ): Promise<GatekeeperOrganization> {
    const slug = params.slug || slugify(params.name);

    const response = await fetch(`${this.baseUrl}/organization/create`, {
      method: "POST",
      headers: this.authHeaders(accessToken, true),
      body: JSON.stringify({ name: params.name, slug }),
    });

    if (!response.ok) {
      throw await this.parseError(response, "Failed to create workspace");
    }

    return response.json() as Promise<GatekeeperOrganization>;
  }

  /**
   * Check whether a workspace handle (slug) is free across the ecosystem-global
   * namespace (usernames + team org slugs). Public endpoint, no auth required,
   * so products can gate the create form before submitting.
   */
  async checkNamespaceAvailability(
    slug: string,
  ): Promise<NamespaceAvailability> {
    const url = new URL(`${this.baseUrl}/api/namespace/check`);
    url.searchParams.set("slug", slug);

    const response = await fetch(url.toString());

    if (!response.ok) {
      throw await this.parseError(response, "Failed to check availability");
    }

    return response.json() as Promise<NamespaceAvailability>;
  }

  /** Invite a member to an organization */
  async inviteMember(
    params: { organizationId: string; email: string; role: "admin" | "member" },
    accessToken: string,
  ): Promise<GatekeeperInvitation> {
    const response = await fetch(`${this.baseUrl}/organization/invite-member`, {
      method: "POST",
      headers: this.authHeaders(accessToken, true),
      body: JSON.stringify(params),
    });

    if (!response.ok) {
      throw await this.parseError(response, "Failed to invite member");
    }

    return response.json() as Promise<GatekeeperInvitation>;
  }

  /** List pending invitations for an organization */
  async listInvitations(
    organizationId: string,
    accessToken: string,
  ): Promise<GatekeeperInvitation[]> {
    const url = new URL(`${this.baseUrl}/organization/list-invitations`);
    url.searchParams.set("organizationId", organizationId);

    const response = await fetch(url.toString(), {
      headers: this.authHeaders(accessToken),
    });

    if (!response.ok) {
      throw await this.parseError(response, "Failed to list invitations");
    }

    return response.json() as Promise<GatekeeperInvitation[]>;
  }

  /** Cancel a pending invitation */
  async cancelInvitation(
    invitationId: string,
    accessToken: string,
  ): Promise<GatekeeperInvitation | null> {
    const response = await fetch(
      `${this.baseUrl}/organization/cancel-invitation`,
      {
        method: "POST",
        headers: this.authHeaders(accessToken, true),
        body: JSON.stringify({ invitationId }),
      },
    );

    if (!response.ok) {
      throw await this.parseError(response, "Failed to cancel invitation");
    }

    return response.json() as Promise<GatekeeperInvitation | null>;
  }

  /** Get full organization details by slug (returns null on error) */
  async getOrganizationBySlug(
    slug: string,
    accessToken: string,
  ): Promise<GatekeeperOrganization | null> {
    const url = new URL(`${this.baseUrl}/organization/get-full-organization`);
    url.searchParams.set("organizationSlug", slug);

    try {
      const response = await fetch(url.toString(), {
        headers: this.authHeaders(accessToken),
      });

      if (!response.ok) {
        return null;
      }

      // `get-full-organization` returns the stored `links` JSON string verbatim;
      // normalize so the resolved value matches the `WorkspaceLink[]` type
      const org = (await response.json()) as GatekeeperOrganization;
      return { ...org, links: normalizeWorkspaceLinks(org.links) };
    } catch {
      return null;
    }
  }

  /** Fetch organization by slug via public API (no auth required) */
  async fetchOrganizationBySlug(
    slug: string,
  ): Promise<GatekeeperOrganization | null> {
    const response = await fetch(
      `${this.baseUrl}/api/organization/by-slug/${encodeURIComponent(slug)}`,
    );

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw await this.parseError(
        response,
        "Failed to fetch organization by slug",
      );
    }

    // The public endpoint already parses and public-filters links, but normalize
    // defensively so this method's return always satisfies `WorkspaceLink[]`
    const org = (await response.json()) as GatekeeperOrganization;
    return { ...org, links: normalizeWorkspaceLinks(org.links) };
  }

  /**
   * List members of an organization (user context).
   *
   * Hits Better Auth's permission-checked `list-members` endpoint; Gatekeeper
   * resolves the OAuth access token to a session and enforces that the caller is
   * a member of the org. Must run server-side (see class docs re: Origin).
   */
  async listMembers(
    organizationId: string,
    accessToken: string,
  ): Promise<{ data: GatekeeperMember[] }> {
    const url = new URL(`${this.baseUrl}/organization/list-members`);
    url.searchParams.set("organizationId", organizationId);

    const response = await fetch(url.toString(), {
      headers: this.authHeaders(accessToken),
    });

    if (!response.ok) {
      throw await this.parseError(response, "Failed to list members");
    }

    const body = (await response.json()) as {
      members: GatekeeperMember[];
      total: number;
    };

    return { data: body.members };
  }

  /**
   * List members using the org-sync service token (server-to-server).
   *
   * Hits Gatekeeper's service-only `/api/organization/members` route, gated on
   * `ORG_SYNC_SERVICE_TOKEN`, for trusted backend callers that act without a user
   * session (e.g. org sync). Prefer `listMembers` for user-context reads.
   */
  async listMembersViaService(
    organizationId: string,
    serviceToken: string,
  ): Promise<{ data: GatekeeperMember[] }> {
    const url = new URL(`${this.baseUrl}/api/organization/members`);
    url.searchParams.set("orgId", organizationId);

    const response = await fetch(url.toString(), {
      headers: this.authHeaders(serviceToken),
    });

    if (!response.ok) {
      throw await this.parseError(response, "Failed to list members");
    }

    return response.json() as Promise<{ data: GatekeeperMember[] }>;
  }

  /**
   * Resolve an IdP subject to the user's email (server-to-server).
   *
   * Hits Gatekeeper's service-only `/api/user/resolve-email` route, gated on
   * `ORG_SYNC_SERVICE_TOKEN`. The central consent ledger is keyed by IdP subject,
   * but email systems (e.g. Herald) are keyed by address, so a consumer acting on
   * a consent change uses this to turn the subject into the email it must suppress
   * or resubscribe, and the name lets it greet the person. Returns only the
   * subject, email, and display name (`name` is absent from older Gatekeepers).
   */
  async resolveUserEmail(
    sub: string,
    serviceToken: string,
  ): Promise<{ data: { id: string; email: string; name?: string | null } }> {
    const url = new URL(`${this.baseUrl}/api/user/resolve-email`);
    url.searchParams.set("sub", sub);

    const response = await fetch(url.toString(), {
      headers: this.authHeaders(serviceToken),
    });

    if (!response.ok) {
      throw await this.parseError(response, "Failed to resolve user email");
    }

    return response.json() as Promise<{
      data: { id: string; email: string; name?: string | null };
    }>;
  }

  /**
   * Update a member's role (user context).
   *
   * Uses Better Auth's `update-member-role` endpoint, which enforces caller
   * privileges and syncs the change to the authz plane via Gatekeeper's org
   * hooks. Must run server-side.
   */
  async updateMemberRole(
    params: {
      organizationId: string;
      memberId: string;
      role: GatekeeperMemberRole;
    },
    accessToken: string,
  ): Promise<GatekeeperMember> {
    const response = await fetch(
      `${this.baseUrl}/organization/update-member-role`,
      {
        method: "POST",
        headers: this.authHeaders(accessToken, true),
        body: JSON.stringify({
          organizationId: params.organizationId,
          memberId: params.memberId,
          role: params.role,
        }),
      },
    );

    if (!response.ok) {
      throw await this.parseError(response, "Failed to update member role");
    }

    const body = (await response.json()) as { member: GatekeeperMember };

    return body.member;
  }

  /**
   * Remove a member from an organization (user context).
   *
   * Uses Better Auth's `remove-member` endpoint, which enforces caller
   * privileges and syncs the removal to the authz plane via Gatekeeper's org
   * hooks. Must run server-side.
   */
  async removeMember(
    params: { organizationId: string; memberId: string },
    accessToken: string,
  ): Promise<void> {
    const response = await fetch(`${this.baseUrl}/organization/remove-member`, {
      method: "POST",
      headers: this.authHeaders(accessToken, true),
      body: JSON.stringify({
        organizationId: params.organizationId,
        memberIdOrEmail: params.memberId,
      }),
    });

    if (!response.ok) {
      throw await this.parseError(response, "Failed to remove member");
    }
  }
}

/**
 * Check whether an invitation has expired based on its `expiresAt` timestamp.
 */
const isInvitationExpired = (invitation: GatekeeperInvitation): boolean =>
  new Date(invitation.expiresAt) < new Date();

type InvitationValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

interface ValidateInvitationParams {
  email: string;
  pendingInvitations: GatekeeperInvitation[];
  memberEmails: string[];
}

/**
 * Validate that an invitation email doesn't conflict with existing
 * active (non-expired) pending invitations or current org members.
 */
const validateInvitation = ({
  email,
  pendingInvitations,
  memberEmails,
}: ValidateInvitationParams): InvitationValidationResult => {
  const normalizedEmail = email.toLowerCase();

  const hasActivePendingInvite = pendingInvitations.some(
    (inv) =>
      inv.status === "pending" &&
      !isInvitationExpired(inv) &&
      inv.email.toLowerCase() === normalizedEmail,
  );

  if (hasActivePendingInvite) {
    return {
      valid: false,
      reason: "An invitation is already pending for this email",
    };
  }

  const isExistingMember = memberEmails.some(
    (memberEmail) => memberEmail.toLowerCase() === normalizedEmail,
  );

  if (isExistingMember) {
    return {
      valid: false,
      reason: "This email is already a member of the workspace",
    };
  }

  return { valid: true };
};

type InviteTimeInfo = {
  sentAgo: string;
  expiresLabel: string;
  isExpired: boolean;
};

/**
 * Derive human-readable time info for an invitation.
 * @param invitation - Gatekeeper invitation with `createdAt` and `expiresAt`
 */
const getInviteTimeInfo = (
  invitation: GatekeeperInvitation,
): InviteTimeInfo => {
  const now = Date.now();
  const created = new Date(invitation.createdAt).getTime();
  const expires = new Date(invitation.expiresAt).getTime();
  const expired = expires < now;

  return {
    sentAgo: formatRelativeTime(now - created),
    expiresLabel: expired
      ? `Expired ${formatRelativeTime(now - expires)} ago`
      : `Expires in ${formatRelativeTime(expires - now)}`,
    isExpired: expired,
  };
};

/**
 * Format a millisecond duration as a human-readable relative time string.
 * @param ms - Duration in milliseconds
 */
const formatRelativeTime = (ms: number): string => {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `${days}d`;
  if (hours > 0) return `${hours}h`;
  if (minutes > 0) return `${minutes}m`;
  return "just now";
};

export type {
  GatekeeperInvitation,
  GatekeeperMember,
  GatekeeperMemberRole,
  GatekeeperOrganization,
  InvitationValidationResult,
  InviteTimeInfo,
  NamespaceAvailability,
  ValidateInvitationParams,
};
export {
  GatekeeperOrgClient,
  GatekeeperOrgError,
  formatRelativeTime,
  getInviteTimeInfo,
  isInvitationExpired,
  slugify,
  validateInvitation,
};

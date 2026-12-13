/**
 * Warden authorization relation contract.
 *
 * This is the single source of truth, for consumers, of which user-assignable
 * role relations exist on each resource type in Warden's OpenFGA model. Permission
 * checks are typed against it (see {@link WardenRelation}), so passing a relation
 * that does not exist on a given resource type is a compile error rather than a
 * silent fail-closed at runtime.
 *
 * Staleness is guarded upstream: warden-api ships a contract test asserting that
 * the relations derived from its live OpenFGA model exactly match this map. When
 * Warden's model changes, that test fails until this contract is updated and
 * republished, at which point consumers re-type-check against the new shape.
 *
 * Only user-assignable roles are listed; structural/parent relations (e.g. the
 * `organization` relation on `workspace`, which links objects rather than users)
 * are intentionally excluded, since you never check a user against them.
 */
export declare const WARDEN_RELATIONS: {
    readonly organization: readonly ["owner", "admin", "member"];
    readonly workspace: readonly ["owner", "admin", "member"];
    readonly project: readonly ["owner", "admin", "editor", "member", "viewer"];
    readonly resource: readonly ["owner", "editor", "viewer"];
    readonly vortex_workflow: readonly ["owner", "editor", "viewer"];
    readonly vortex_integration: readonly ["owner", "editor", "viewer"];
    readonly vortex_plugin: readonly ["owner", "editor", "viewer"];
    readonly vortex_mcp_server: readonly ["owner", "editor", "viewer"];
    readonly profile: readonly ["creator"];
    readonly store: readonly ["owner", "admin", "editor", "member"];
    readonly keystone_site: readonly ["admin", "editor", "viewer"];
    readonly platform: readonly ["admin", "staff"];
};
/**
 * Resource types one person can be given a role on through Warden's share
 * routes, without joining the workspace. Mirrors Warden's whitelist, which its
 * contract test holds to this list
 */
export declare const WARDEN_SHAREABLE_TYPES: readonly ["keystone_site"];
/** Roles a share can grant, strongest first */
export declare const WARDEN_SHARE_RELATIONS: readonly ["admin", "editor", "viewer"];
/** A resource type that can be shared with one person. */
export type WardenShareableType = (typeof WARDEN_SHAREABLE_TYPES)[number];
/** A role a share can grant. */
export type WardenShareRelation = (typeof WARDEN_SHARE_RELATIONS)[number];
/** A resource type that has user-assignable role relations in Warden. */
export type WardenResourceType = keyof typeof WARDEN_RELATIONS;
/**
 * A valid user-assignable relation for a given resource type. With no type
 * argument it resolves to the union of every relation across all resource types.
 */
export type WardenRelation<T extends WardenResourceType = WardenResourceType> = (typeof WARDEN_RELATIONS)[T][number];

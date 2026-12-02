import type { BetterAuthPlugin } from "better-auth";
/** The hook handler shape Better Auth calls with the endpoint context */
type AuthMiddleware = NonNullable<NonNullable<BetterAuthPlugin["hooks"]>["after"]>[number]["handler"];
declare const redactSessionToken: () => {
    id: "omni-redact-session-token";
    hooks: {
        after: {
            matcher: (ctx: import("better-auth").HookEndpointContext) => boolean;
            handler: AuthMiddleware;
        }[];
    };
};
export { redactSessionToken };

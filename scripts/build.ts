/**
 * Build script for @omnidotdev/providers.
 *
 * Produces three entry points (core, graphql, react) with peer
 * dependencies externalized, then emits type declarations.
 */

import { dirname, join } from "node:path";

import type { BunPlugin } from "bun";

/**
 * Resolve graphql-armor packages to their ESM build (`module`) instead of
 * their CJS `main`. Bundled CJS loads graphql through a runtime `require`,
 * which a service that bundles its server (`bun build`) cannot dedupe: it
 * pulls a second graphql copy (CJS) next to the bundled ESM one, so the
 * GraphQLError armor throws is not recognized and gets masked as a 500. ESM
 * keeps a static `import ... from "graphql"` the service's bundler resolves to
 * the same copy GraphQL Yoga uses
 */
const armorEsm: BunPlugin = {
  name: "graphql-armor-esm",
  setup(build) {
    build.onResolve(
      { filter: /^@escape\.tech\/graphql-armor(-[a-z-]+)?$/ },
      ({ path, resolveDir }) => {
        const manifest = Bun.resolveSync(`${path}/package.json`, resolveDir);
        const { module } = require(manifest) as { module: string };

        return { path: join(dirname(manifest), module) };
      },
    );
  },
};

const entries = [
  {
    entrypoint: "./src/index.ts",
    outdir: "./build",
    target: "node" as const,
    // Bundle all deps so consumers don't need them installed.
    // Post-build step patches `createRequire` to a runtime-safe
    // fallback that works on Bun/Node and doesn't break Vite.
    external: [] as string[],
  },
  // Per-domain entry points so consumers can import individual
  // providers without pulling in the entire bundle (e.g. importing
  // billing won't bring in unleash-client's node:stream dependency)
  {
    entrypoint: "./src/ai/index.ts",
    outdir: "./build/ai",
    // Dependency-free Synapse client (global fetch, no SDK); safe anywhere
    target: "browser" as const,
  },
  {
    entrypoint: "./src/ai-client/index.ts",
    outdir: "./build/ai-client",
    // Browser AI layer (PKCE auth shaping + managed-AI session + gateway client)
    // plus a thin React hook; global fetch/crypto/storage only, no SDK. React is
    // externalized like the react/analytics entries
    target: "browser" as const,
    external: ["react"],
  },
  {
    entrypoint: "./src/analytics/index.ts",
    outdir: "./build/analytics",
    // Dependency-free client + a React hook; safe in both browser and server
    // consumers (SSR-guarded). React is externalized like the react entry.
    target: "browser" as const,
    external: ["react"],
  },
  {
    entrypoint: "./src/apiKey/index.ts",
    outdir: "./build/apiKey",
    target: "node" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/attachments/index.ts",
    outdir: "./build/attachments",
    // Server-only chat attachment checks; unpdf is an optional peer, loaded
    // lazily for PDF text
    target: "node" as const,
    external: ["unpdf"],
  },
  {
    entrypoint: "./src/auth/index.ts",
    outdir: "./build/auth",
    target: "node" as const,
    // The app's own Better Auth (redactSessionToken's middleware)
    external: ["better-auth"],
  },
  {
    entrypoint: "./src/authz/index.ts",
    outdir: "./build/authz",
    target: "node" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/db/index.ts",
    outdir: "./build/db",
    target: "node" as const,
    // drizzle-orm + pg are optional peers provided by the consuming service;
    // externalize them so this entry uses the service's own installed copy
    external: [
      "drizzle-orm",
      "drizzle-orm/node-postgres",
      "drizzle-orm/node-postgres/migrator",
      "pg",
    ] as string[],
  },
  {
    entrypoint: "./src/deleted-identity/index.ts",
    outdir: "./build/deleted-identity",
    target: "node" as const,
    // drizzle-orm is an optional peer provided by the consuming service, and
    // its table and query builders must be the service's own copy
    external: ["drizzle-orm", "drizzle-orm/pg-core"] as string[],
  },
  {
    entrypoint: "./src/billing/index.ts",
    outdir: "./build/billing",
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/brand/index.ts",
    outdir: "./build/brand",
    // Plain string constants; safe in both browser and server consumers
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/billing-emails/index.ts",
    outdir: "./build/billing-emails",
    // Pure string templates; safe in both browser and server consumers
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/invoicing/index.ts",
    outdir: "./build/invoicing",
    // Pure types + money math; safe in both browser and server consumers
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/brand-sync/index.ts",
    outdir: "./build/brand-sync",
    // Dev-time script helper: writes a product's logo kit to disk (node:fs)
    target: "node" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/catalog/index.ts",
    outdir: "./build/catalog",
    // Fetch + pure normalization; safe in both browser and server consumers
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/content-check/index.ts",
    outdir: "./build/content-check",
    // Content check refusal codes and messages; dependency-free, safe in both browser and server consumers
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/copy/index.ts",
    outdir: "./build/copy",
    // Pure `Intl` helpers for user-facing copy; safe in both browser and server consumers
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/email/index.ts",
    outdir: "./build/email",
    // Pure string checks for email fields; safe in both browser and server consumers
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/ecosystem/index.ts",
    outdir: "./build/ecosystem",
    // Transport-agnostic broker + injected connections; safe in both browser
    // and server consumers
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/events/index.ts",
    outdir: "./build/events",
    target: "node" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/flags/index.ts",
    outdir: "./build/flags",
    target: "node" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/legal/index.ts",
    outdir: "./build/legal",
    // Plain string constants; safe in both browser and server consumers
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/seo/index.ts",
    outdir: "./build/seo",
    // Pure string builders and web-standard Response handlers; safe in both
    // browser and server consumers
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/media/index.ts",
    outdir: "./build/media",
    // Pure TS constants and validation; safe in both browser and server
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/media-server/index.ts",
    outdir: "./build/media-server",
    // Server-only image helpers; sharp is an optional peer, loaded lazily
    target: "node" as const,
    external: ["sharp"],
  },
  {
    entrypoint: "./src/net/index.ts",
    outdir: "./build/net",
    // Server-only SSRF-safe fetch for user-supplied URLs (node:http, node:https,
    // node:dns); dependency-free, nothing to externalize
    target: "node" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/notifications/index.ts",
    outdir: "./build/notifications",
    target: "node" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/social/index.ts",
    outdir: "./build/social",
    // Fetch-only Gatekeeper client; safe in both browser and server consumers
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/storage/index.ts",
    outdir: "./build/storage",
    target: "node" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/graphql/index.ts",
    outdir: "./build/graphql",
    target: "node" as const,
    // Only externalize framework packages consumers already have.
    // Bundle implementation deps (graphql-armor, query-core) so
    // consumers don't need them as direct dependencies. graphql itself stays
    // external: armor rejects a query by throwing a GraphQLError, and the
    // consumer's GraphQL server only shows it to the client when it is an
    // instance of the server's own graphql copy (a bundled copy turns every
    // rejection into a masked 500 "Unexpected error")
    external: [
      "graphql",
      "graphile-export",
      "graphile-export/helpers",
      "postgraphile",
      "postgraphile/grafast",
      "postgraphile/utils",
    ],
    plugins: [armorEsm],
  },
  {
    entrypoint: "./src/graphql-cost/index.ts",
    outdir: "./build/graphql-cost",
    target: "node" as const,
    // Client test helper; the client's own graphql copy, nothing else
    external: ["graphql"],
  },
  {
    entrypoint: "./src/graphql-surface/index.ts",
    outdir: "./build/graphql-surface",
    target: "node" as const,
    // Test-time guard; use the service's own graphql copy so schema objects
    // built by the service pass `instanceof` checks here
    external: ["graphql"],
  },
  {
    entrypoint: "./src/react/index.ts",
    outdir: "./build/react",
    target: "browser" as const,
    external: ["react"],
  },
  {
    entrypoint: "./src/server/index.ts",
    outdir: "./build/server",
    target: "node" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/referral/index.ts",
    outdir: "./build/referral",
    // Partner referral cookie; dependency-free, safe in both browser and server consumers
    target: "browser" as const,
    external: [] as string[],
  },
  {
    entrypoint: "./src/workspace-links/index.ts",
    outdir: "./build/workspace-links",
    // Pure parsing/normalization; safe in both browser and server consumers,
    // and intentionally free of the auth bundle so client consumers stay light
    target: "browser" as const,
    external: [] as string[],
  },
];

for (const { entrypoint, outdir, target, external, plugins } of entries) {
  const result = await Bun.build({
    entrypoints: [entrypoint],
    outdir,
    format: "esm",
    target,
    external,
    plugins,
    // Use production JSX runtime (react/jsx-runtime, not react/jsx-dev-runtime)
    define: { "process.env.NODE_ENV": '"production"' },
  });

  if (!result.success) {
    console.error(`Build failed for ${entrypoint}:`);

    for (const log of result.logs) {
      console.error(log);
    }

    process.exit(1);
  }
}

// Patch every node-target bundle so it works in Node ESM (Nitro), Bun,
// and Vite browser builds. Bun's bundler injects CJS interop
// (`createRequire`) and leaves top-level `import … from "node:*"`
// for built-in modules. Static node:* imports break Vite when it
// resolves the file for a client bundle. This must run on EVERY
// node-target entry a consumer might pull into a browser graph, not
// just the main bundle: `auth` in particular is imported by apps'
// SSR code and can end up in the client graph, so an unpatched
// `import { createRequire } from "node:module"` there breaks their
// `vite build` ("createRequire is not exported by __vite-browser-external").
//
// Fix: keep `createRequire` for Node ESM compat (where bare `require`
// is undefined), prefer native `require` when available (Bun/CJS),
// and convert static `node:*` imports to lazy `__require` calls that
// only execute at runtime and never in the browser.
const patchNodeInterop = async (bundlePath: string): Promise<void> => {
  const before = await Bun.file(bundlePath).text();
  let patched = before;

  // NB: patch order matters — the createRequire import must be removed
  // first, otherwise step 2's `import { X } from "node:*"` regex would
  // convert it to a `__require("node:module")` call (before __require
  // is defined). Step 3 must run after step 1, because step 1 inserts
  // `await import("node:module")` which step 3 would incorrectly catch.

  // 1. Remove Bun's static `createRequire` import (will be replaced in step 4)
  patched = patched.replace(
    'import { createRequire } from "node:module";\n',
    "",
  );

  // 2. Convert `import { X, Y } from "node:*"` to `var { X, Y } = __require("node:*")`
  //    so Vite doesn't try to resolve Node built-ins for the browser bundle. An
  //    aliased import (`isIP as isIP2`, which Bun emits when two modules import
  //    the same name) becomes a destructuring rename (`isIP: isIP2`)
  patched = patched.replace(
    /^import \{([^}]+)\} from "(node:[^"]+)";$/gm,
    (_match, names: string, mod) =>
      `var {${names.replace(/\s+as\s+/g, ": ")}} = __require("${mod}");`,
  );

  // 3. Convert dynamic `await import("node:*")` and `await import("@react-email/*")`
  //    to `__require()` calls so Vite/Rollup doesn't try to resolve them.
  //    These are optional runtime deps that only execute on the server.
  patched = patched.replace(
    /await import\("(node:[^"]+)"\)/g,
    (_match, mod) => `__require("${mod}")`,
  );
  patched = patched.replace(
    /await import\("(@react-email\/[^"]+)"\)/g,
    (_match, mod) => `__require("${mod}")`,
  );

  // 4. Replace __require with runtime-safe fallback (only if the bundle
  //    actually declares one; a bundle Bun did not inject interop into
  //    has no `__require` to replace and is left untouched by steps 1-3).
  //    Works in CJS / Bun ESM (`require` defined), Node ESM / Nitro
  //    (`createRequire`), and never runs in a Vite browser build.
  patched = patched.replace(
    /^var __require = .+$/m,
    `var __require = typeof require !== "undefined" ? require : (await import("node:module")).createRequire(import.meta.url);`,
  );

  // 4b. If step 2 converted plain-ESM `node:*` named imports into
  //     `__require(...)` calls but Bun injected no `var __require` declaration
  //     to seed step 4 (e.g. the db entry, whose only interop is node: builtins
  //     it imports directly), define __require at the top so the calls resolve.
  //     Same runtime-safe fallback as step 4.
  if (/\b__require\(/.test(patched) && !/\bvar __require = /.test(patched)) {
    patched = `var __require = typeof require !== "undefined" ? require : (await import("node:module")).createRequire(import.meta.url);\n${patched}`;
  }

  // 5. Make the optional TanStack Start import UNFOLLOWABLE by bundlers.
  //    getAuth is server-only, but some consuming apps pull providers/auth
  //    into their client (browser) graph. A literal
  //    `import("@tanstack/react-start/server")` makes Vite/Rollup follow the
  //    edge into TanStack's SSR internals (which import node:stream /
  //    node:async_hooks) and fail the browser build. Replacing the literal
  //    specifier with an IIFE-returned string defeats static analysis, so
  //    bundlers leave it as a runtime import that only executes on the server;
  //    @vite-ignore silences the "cannot be analyzed" warning.
  patched = patched.replace(
    /await import\("(@tanstack\/react-start\/server)"\)/g,
    (_match, mod) => `await import(/* @vite-ignore */ (() => "${mod}")())`,
  );

  if (patched !== before) await Bun.write(bundlePath, patched);
};

// Every node-target entry (browser-target entries carry no node:* imports).
const nodeTargetBundles = entries
  .filter((e) => e.target === "node")
  .map((e) => `${e.outdir}/index.js`);

for (const bundle of nodeTargetBundles) {
  await patchNodeInterop(bundle);
}

// Emit type declarations. The build config leaves tests out, so consumers
// never get `.d.ts` files for test modules
const tsc = Bun.spawn(
  ["tsc", "-p", "tsconfig.build.json", "--emitDeclarationOnly"],
  {
    stdio: ["inherit", "inherit", "inherit"],
  },
);

const exitCode = await tsc.exited;

if (exitCode !== 0) process.exit(exitCode);

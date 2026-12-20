export default {
  project: ["src/**/*.{ts,tsx}"],
  ignore: ["build/**"],
  ignoreDependencies: [
    "happy-dom",
    // test-only: imported from the better-auth integration harness under
    // test/auth/support, which knip does not trace for dependency usage (it
    // analyzes .test files, not their non-test helper modules)
    "better-auth",
    // test-only: the in-memory Postgres server under test/graphql/support runs
    // as a spawned process, so knip never sees it imported
    "@electric-sql/pglite-socket",
    "@openfeature/server-sdk",
    "@envelop/types",
    "@escape.tech/graphql-armor",
    "@iggy.rs/sdk",
    "@tanstack/query-core",
    "@tanstack/react-start",
    "graphile-export",
    "graphql",
    "postgraphile",
    "react",
    "unleash-client",
    "@aws-sdk/client-s3",
    "@aws-sdk/s3-request-presigner",
    "@smithy/node-http-handler",
    "ajv",
    "drizzle-orm",
    "pg",
    // optional peer, loaded lazily by media-server's generateLqip
    "sharp",
    // optional peer, loaded lazily by attachments' readPdfText
    "unpdf",
  ],
};

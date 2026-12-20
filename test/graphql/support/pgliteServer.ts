/**
 * In-memory Postgres (PGlite) served on a Unix socket, for tests that need a
 * real database without a container. Runs as its own process: the test
 * preload swaps in happy-dom's `Event`, which the socket server cannot dispatch
 *
 * Usage: bun test/graphql/support/pgliteServer.ts <socket path>
 */
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const [path] = process.argv.slice(2);

if (!path) throw new Error("socket path required");

const db = await PGlite.create();
const server = new PGLiteSocketServer({ db, path });

await server.start();
process.stdout.write("ready\n");

const stop = async () => {
  await server.stop();
  await db.close();
  process.exit(0);
};

process.on("SIGTERM", stop);
process.on("SIGINT", stop);

import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { Server } from "socket.io";
import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { dirname, resolve } from "node:path";
import { GameStore, safeDataPath } from "./store.js";
import { classes } from "./domain.js";
import { PORTFOLIO_ROOT } from "./project-root.js";
import { loadOrCreateAdminCredential } from "./security.js";

if (process.env.NODE_ENV === "production" || process.env.DATABASE_URL)
  throw new Error(
    "Production mode and external database configuration are unsupported by this local demo",
  );
const project = PORTFOLIO_ROOT;
const databasePath = safeDataPath();
const dataDir = dirname(databasePath);
const credential = loadOrCreateAdminCredential(dataDir);
console.log(
  "Local administrator credential is stored in the ignored portfolio .data directory.",
);
const store = new GameStore(databasePath);
const app = Fastify({ logger: true, bodyLimit: 8192, trustProxy: false });
await app.register(fastifyStatic, {
  root: resolve(project, "dist"),
});
const io = new Server(app.server, {
  cors: {
    origin: [
      "http://127.0.0.1:5173",
      "http://localhost:5173",
      "http://127.0.0.1:3001",
      "http://localhost:3001",
    ],
    methods: ["GET"],
  },
  maxHttpBufferSize: 8192,
  allowRequest: (req, callback) => {
    const host = req.headers.host ?? "";
    const origin = req.headers.origin ?? "";
    const address = req.socket.remoteAddress ?? "";
    const loopback =
      address === "::1" ||
      address === "127.0.0.1" ||
      address.startsWith("::ffff:127.");
    callback(
      null,
      allowedHosts.has(host) &&
        allowedOrigins.has(origin) &&
        loopback &&
        isIP(address.replace(/^::ffff:/, "")) !== 0,
    );
  },
});
const allowedOrigins = new Set([
  "http://127.0.0.1:5173",
  "http://localhost:5173",
  "http://127.0.0.1:3001",
  "http://localhost:3001",
]);
const allowedHosts = new Set([
  "127.0.0.1:3001",
  "localhost:3001",
  "127.0.0.1:5173",
  "localhost:5173",
]);
app.addHook("onRequest", async (req, reply) => {
  if (!allowedHosts.has(req.headers.host ?? ""))
    return reply.code(403).send({ error: "Local host only" });
  const origin = req.headers.origin;
  if (origin && !allowedOrigins.has(origin))
    return reply.code(403).send({ error: "Origin rejected" });
});
function authorized(req: { headers: { authorization?: string } }) {
  const got = req.headers.authorization?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(got),
    b = Buffer.from(credential);
  return a.length === b.length && timingSafeEqual(a, b);
}
app.get("/api/state", async () => store.snapshot());
app.post("/api/auth", async (req, reply) => {
  const token = (req.body as { token?: unknown })?.token;
  if (
    typeof token !== "string" ||
    !authorized({ headers: { authorization: `Bearer ${token}` } })
  )
    return reply.code(401).send({ error: "Invalid administrator credential" });
  return { authenticated: true };
});
app.post("/api/events", async (req, reply) => {
  if (!authorized(req))
    return reply
      .code(401)
      .send({ error: "Administrator authentication required" });
  try {
    const result = store.process(req.body);
    if (!result.duplicate) io.emit("state", result.state);
    return result;
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    return reply.code(e.statusCode ?? 400).send({ error: e.message });
  }
});
app.get("/api/diagnostics", async (req, reply) => {
  if (!authorized(req))
    return reply
      .code(401)
      .send({ error: "Administrator authentication required" });
  return {
    storage: ".data/raidbound.sqlite",
    revision: store.snapshot().revision,
    eventLimit: 250000,
    playerLimit: 1000,
    historyLimit: 60,
    classes,
  };
});
io.on("connection", (socket) => {
  socket.emit("state", store.snapshot());
});
app.get("/health", async () => ({ ok: true }));
app.get("/", async (_req, reply) => reply.sendFile("index.html"));
app.get("/admin", async (_req, reply) => reply.sendFile("index.html"));
app.setNotFoundHandler((req, reply) => {
  if (
    !req.url.startsWith("/api/") &&
    !req.url.startsWith("/socket.io") &&
    req.headers.accept?.includes("text/html")
  )
    return reply.sendFile("index.html");
  return reply.code(404).send({ error: "Not found" });
});
const port = Number(process.env.PORT ?? 3001);
if (port !== 3001)
  throw new Error("Only the local default port 3001 is supported");
await app.listen({ host: "127.0.0.1", port });
console.log("RAIDBOUND demo listening at http://127.0.0.1:3001");
const close = async () => {
  io.close();
  await app.close();
  store.close();
  process.exit(0);
};
process.once("SIGINT", close);
process.once("SIGTERM", close);

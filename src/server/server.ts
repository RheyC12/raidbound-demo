import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { Server } from "socket.io";
import { randomBytes, timingSafeEqual } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  chmodSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { GameStore, safeDataPath } from "./store.js";
import { classes } from "./domain.js";

const project = resolve(".");
const databasePath = safeDataPath();
const dataDir = dirname(databasePath);
mkdirSync(dataDir, { recursive: true });
const credentialPath = resolve(dataDir, "admin-credential.txt");
if (!existsSync(credentialPath)) {
  writeFileSync(credentialPath, randomBytes(32).toString("base64url"), {
    mode: 0o600,
    flag: "wx",
  });
  try {
    chmodSync(credentialPath, 0o600);
  } catch {}
}
const credential = readFileSync(credentialPath, "utf8").trim();
console.log(
  "Local admin credential available in ignored .data/admin-credential.txt",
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
});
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
  if (
    origin &&
    ![
      "http://127.0.0.1:5173",
      "http://localhost:5173",
      "http://127.0.0.1:3001",
      "http://localhost:3001",
    ].includes(origin)
  )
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

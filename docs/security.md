# Security boundaries

- HTTP and Socket.IO bind to IPv4 loopback only. Fastify checks the Host header and permitted local browser Origins. Socket.IO CORS permits only the local dev and production origins.
- Public state and Phaser connections are read-only. The server registers no socket mutation handlers. Admin mutation and diagnostics routes require the generated credential using a bearer header and constant-time comparison.
- The 256-bit credential is generated once per local data directory and stored in `.data/admin-credential.txt`, which Git ignores. It is not embedded in source, exposed by an API, or emitted into server logs. Do not host this local credential or commit the local data directory.
- Request bodies and Socket.IO messages are limited to 8 KiB. Display names, classes, event types, amounts and identifiers use strict schemas. Player count, visible history and event journal have explicit caps.
- SQLite location is restricted to the repository `.data` or `data` directory. Symlinked storage directories and database files are rejected. Tests use isolated temporary database paths.
- This repository does not connect to TikTok, TikFinity, livestream accounts, production services, deployments or the protected source database. It contains only original geometric procedural visuals and synthetic names.
- Keep the application on localhost. No TLS, internet-facing deployment, multi-tenant session management or production threat review is claimed.

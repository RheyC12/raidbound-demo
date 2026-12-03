import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const sensitiveFileDeny = [
  // Preserve Vite's documented defaults when specifying a custom deny list.
  ".env",
  ".env.*",
  "*.{crt,pem,key,p12,pfx,cer,der}",
  ".npmrc",
  ".yarnrc.yml",
  "**/.git/**",
  // Deny runtime storage through both project paths and /@fs/ routes.
  ".data/**",
  "**/.data/**",
  "**/admin-credential.txt",
  "**/*.sqlite",
  "**/*.sqlite-*",
  "**/*.sqlite-journal",
  "**/*.sqlite-wal",
  "**/*.sqlite-shm",
  "**/*.sqlite3",
  "**/*.sqlite3-*",
  "**/*.db",
  "**/*.db-*",
];

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    fs: { deny: sensitiveFileDeny },
    proxy: {
      "/api": "http://127.0.0.1:3001",
      "/socket.io": { target: "http://127.0.0.1:3001", ws: true },
    },
  },
});

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function findPortfolioRoot() {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const candidate of [resolve(here, "../.."), resolve(here, "..")]) {
    const manifest = resolve(candidate, "package.json");
    if (!existsSync(manifest) || !existsSync(resolve(candidate, ".gitignore")))
      continue;
    try {
      if (
        (JSON.parse(readFileSync(manifest, "utf8")) as { name?: string })
          .name === "raidbound-demo"
      )
        return candidate;
    } catch {
      /* try the other supported source/build layout */
    }
  }
  throw new Error("Could not verify the RAIDBOUND portfolio project root");
}

export const PORTFOLIO_ROOT = findPortfolioRoot();

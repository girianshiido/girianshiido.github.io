import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../dist/", import.meta.url);
const assets = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name !== "service-worker.js" && !entry.name.startsWith("."))
  .map((entry) => relative(fileURLToPath(root), join(entry.parentPath, entry.name)))
  .sort();

const template = await readFile(new URL("service-worker.js", import.meta.url), "utf8");
const hash = createHash("sha256").update(template);
for (const file of assets) hash.update(file).update(await readFile(new URL(file, root)));
const version = hash.digest("hex").slice(0, 12);
await writeFile(
  new URL("service-worker.js", root),
  template.replace("__BUILD__", version).replace("__PRECACHE__", JSON.stringify(assets)),
);
console.log(`Version ${version} · ${assets.length} fichiers disponibles hors connexion.`);

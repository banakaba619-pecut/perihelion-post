// main.ts — hand in PERIHELION POST.
// Node 22, standard library only. Copies game/ and screenshots/ from
// this repository into /output (or $MAKEFUN_OUTPUT_DIR outside the
// grader) and writes /output/dossier.json with buildDossier from the
// kit's library, vendor/makefun-game.ts. The output is deterministic:
// no timestamps, no absolute paths, no randomness anywhere, so two
// runs write byte-identical files.
//
// Usage: node main.ts
import { buildDossier } from "./vendor/makefun-game.ts";
import {
  mkdirSync, readdirSync, writeFileSync, rmSync,
  statSync, copyFileSync, chmodSync,
} from "node:fs";
import { join } from "node:path";

const root = import.meta.dirname;
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

/** Delete only the contents of a directory, never the directory itself. */
function clearDir(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

/** Copy a directory tree, file by file, creating directories as needed. */
function copyTree(fromDir: string, toDir: string): void {
  mkdirSync(toDir, { recursive: true });
  for (const entry of readdirSync(fromDir)) {
    const from = join(fromDir, entry);
    const to = join(toDir, entry);
    const info = statSync(from);
    if (info.isDirectory()) {
      copyTree(from, to);
    } else if (info.isFile()) {
      copyFileSync(from, to);
    }
  }
}

/**
 * Normalise permissions in a copied tree: every file 0644, every
 * directory 0755, top directory included. The grader runs as uid
 * 65534, so modes must be readable and traversable by anyone.
 */
function fixModes(dir: string): void {
  chmodSync(dir, 0o755);
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const info = statSync(path);
    if (info.isDirectory()) {
      fixModes(path);
    } else if (info.isFile()) {
      chmodSync(path, 0o644);
    }
  }
}

/** The entry's own caps, matching the bounty gate. */
const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

clearDir(outDir);
copyTree(join(root, "game"), join(outDir, "game"));
copyTree(join(root, "screenshots"), join(outDir, "screenshots"));
const dossierPath = join(outDir, "dossier.json");
writeFileSync(dossierPath, buildDossier(outDir, DOSSIER_CAPS));
chmodSync(dossierPath, 0o644);
fixModes(join(outDir, "game"));
fixModes(join(outDir, "screenshots"));
fixModes(outDir);

const gameFiles = readdirSync(join(outDir, "game"));
const shotFiles = readdirSync(join(outDir, "screenshots"));
console.log("PERIHELION POST handed in to " + outDir);
console.log("game entries: " + gameFiles.length + ", screenshots: " + shotFiles.join(", "));
console.log("dossier.json: " + statSync(dossierPath).size + " bytes");

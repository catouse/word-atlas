// Run after Vite. Only the copied audio in dist is replaced. The source assets
// in public/atlas/audio are also used to verify every file before deploying.
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { bundle } from "./audio.mjs";

const root = "dist/atlas/audio";
const groups = new Map();
let count = 0;
for (const name of readdirSync(root, { recursive: true }).sort()) {
  if (statSync(root + "/" + name).isDirectory()) continue;
  if (!/^[\w-]+\/[\w-]+\.mp3$/.test(name))
    throw Error("Unexpected media path: " + name);
  const path = "/atlas/audio/" + name;
  const key = bundle(path);
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(path);
  count++;
}
if (!count) throw Error("No audio files found");
mkdirSync("dist/atlas/bundles", { recursive: true });
let largest = 0;
for (const [key, paths] of groups) {
  const index = {};
  const tracks = [];
  let offset = 0;
  for (const path of paths) {
    const file = readFileSync("dist" + path);
    if (!file.length || !file.equals(readFileSync("public" + path)))
      throw Error(path);
    const digest = createHash("sha256").update(file).digest("hex").slice(0, 24);
    index[path] = [offset, file.length, digest];
    tracks.push(file);
    offset += file.length;
  }
  const data = Buffer.concat([
    Buffer.from(JSON.stringify(index) + "\n"),
    ...tracks,
  ]);
  if (data.length > 2 * 1024 * 1024) throw Error("Oversized bundle: " + key);
  largest = Math.max(largest, data.length);
  writeFileSync("dist" + key, data);
}
rmSync(root, { recursive: true });
copyFileSync(new URL("audio.mjs", import.meta.url), "dist/_worker.js");
writeFileSync(
  "dist/_routes.json",
  JSON.stringify({
    version: 1,
    include: ["/atlas/audio/*"],
    exclude: [],
  }),
);
copyFileSync("CONTENT_LICENSE.md", "dist/CONTENT_LICENSE.md");
copyFileSync("LICENSE", "dist/LICENSE");
writeFileSync(
  "dist/_headers",
  '/*\n  Link: </CONTENT_LICENSE.md>; rel="license"\n',
);
const files = readdirSync("dist", {
  recursive: true,
  withFileTypes: true,
}).filter((f) => f.isFile());
if (files.length > 20000)
  throw Error("Pages file limit exceeded: " + files.length);
console.log({
  tracks: count,
  bundles: groups.size,
  largest,
  files: files.length,
});

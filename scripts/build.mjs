import * as esbuild from "esbuild"
import { cp, mkdir, rm } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const dist = join(root, "dist")
const testDist = join(root, "dist-test")

await rm(dist, { recursive: true, force: true })
await rm(testDist, { recursive: true, force: true })
await mkdir(dist, { recursive: true })
await mkdir(testDist, { recursive: true })

await esbuild.build({
  entryPoints: {
    background: join(root, "src/background/service-worker.ts"),
    offscreen: join(root, "src/offscreen/offscreen.ts"),
  },
  bundle: true,
  format: "esm",
  target: "chrome116",
  outdir: dist,
})

await esbuild.build({
  entryPoints: [join(root, "src/inject/content.ts")],
  bundle: true,
  format: "iife",
  target: "chrome116",
  outfile: join(dist, "inject.js"),
})

await esbuild.build({
  entryPoints: [join(root, "test/engine.test.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: join(testDist, "engine.test.cjs"),
  external: ["node:test", "node:assert/strict"],
})

await esbuild.build({
  entryPoints: [join(root, "test/page/main.ts")],
  bundle: true,
  format: "iife",
  target: "chrome116",
  outfile: join(testDist, "page.js"),
})

await cp(join(root, "src/manifest.json"), join(dist, "manifest.json"))
await cp(join(root, "src/offscreen/offscreen.html"), join(dist, "offscreen.html"))
await cp(join(root, "icons"), join(dist, "icons"), { recursive: true })
await cp(join(root, "test/page/index.html"), join(testDist, "index.html"))

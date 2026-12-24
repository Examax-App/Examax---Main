// Dev only: the browser half of scripts/checkout-tiles.py, which runs this. Writes the moving metal, from metal-fx, to frames-light/ and frames-dark/ in the folder it is given.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";

const work = resolve(process.argv[2]);
const repo = process.cwd();

const METAL = `import { createRoot } from "react-dom/client";
import * as metal from "metal-fx";
const mode = new URLSearchParams(location.search).get("mode") === "dark" ? "dark" : "light";
metal.setSharedPresetMode({ ...metal.PRESETS.chromatic.modes[mode], speed: 0.22 });
const style = document.createElement("style"); style.textContent = ".metal-fx-glow-svg{display:none!important}"; document.head.append(style);
createRoot(document.getElementById("root")).render(<metal.MetalBadge theme={mode} scale={18} metalOpacity={1} shaderScale={1.6} gradient={0} glow={0} core={{ r: 0, blur: 0, a: 0, size: 0 }}>{""}</metal.MetalBadge>);`;

writeFileSync(join(work, "metal.jsx"), METAL);
writeFileSync(join(work, "metal.html"), `<!doctype html><body style="margin:0;background:#000"><div id="root" style="position:absolute;left:0;top:0;width:810px"></div><script src="metal.js"></script>`);
execFileSync(join(repo, "node_modules/.bin/esbuild"), [join(work, "metal.jsx"), "--bundle", "--format=iife", "--jsx=automatic", '--define:process.env.NODE_ENV="production"', "--loader:.css=empty", `--outfile=${join(work, "metal.js")}`, "--log-level=error"], {
  env: { ...process.env, NODE_PATH: join(repo, "node_modules") },
  stdio: "inherit",
});

// Software WebGL, so this runs the same on any machine.
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

const FRAMES = 124;
const STEP_MS = 125;
for (const mode of ["light", "dark"]) {
  const folder = join(work, `frames-${mode}`);
  mkdirSync(folder, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 830, height: 470 } });
  await page.goto(`file://${join(work, "metal.html")}?mode=${mode}`);
  await page.waitForTimeout(2500);
  const start = Date.now();
  for (let i = 0; i < FRAMES; i++) {
    const wait = start + i * STEP_MS - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    await page.screenshot({ path: join(folder, `${String(i).padStart(3, "0")}.png`), clip: { x: 245, y: 65, width: 320, height: 320 } });
  }
  await page.close();
}
await browser.close();

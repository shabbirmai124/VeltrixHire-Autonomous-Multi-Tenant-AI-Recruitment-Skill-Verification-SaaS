import { build } from "esbuild";
import { copyFile } from "node:fs/promises";
import sharp from "sharp";

await build({
  entryPoints: ["src/app.tsx"],
  bundle: true,
  outfile: "dist/app.js",
  minify: true,
  target: ["chrome100", "safari16"],
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});
await copyFile("src/index.html", "dist/index.html");
await sharp("src/mark.svg")
  .resize(1024, 1024)
  .flatten({ background: "#0c1421" })
  .removeAlpha()
  .png()
  .toFile("icon.png");

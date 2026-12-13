// Fails if a colour literal appears outside src/themes, so every theme can be swapped by editing one folder.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../src", import.meta.url));
const pattern = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|oklab)\(/g;
const offenders = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name !== "themes") walk(path);
    } else if (/\.(css|tsx?|html)$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      readFileSync(path, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (line.includes("theme-ok")) return;
          const hits = line.match(pattern);
          if (hits) offenders.push(`${relative(root, path)}:${i + 1}  ${hits.join(" ")}`);
        });
    }
  }
}

walk(root);
if (offenders.length) {
  console.error("Colour literals outside src/themes (use a token from the theme files instead):\n" + offenders.join("\n"));
  process.exit(1);
}
console.log("theme check passed: no colour literals outside src/themes");

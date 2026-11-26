// Verifica o CSS gerado contra recursos que não existem no Chromium 66
// (mínimo suportado no tablet). Rode depois de `npm run build`.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = ".next/static/css";
const files = readdirSync(dir).filter((f) => f.endsWith(".css"));
const css = files.map((f) => readFileSync(join(dir, f), "utf8")).join("\n");

// Seletores do preflight do Tailwind que usam :where() e já têm equivalente em globals.css.
const allowedWhere = [
  "abbr:where([title])",
  "input:where([type=button])",
  "input:where([type=reset])",
  "input:where([type=submit])",
  "[hidden]:where(:not([hidden=until-found]))",
];
let cleaned = css;
for (const a of allowedWhere) cleaned = cleaned.split(a).join("");

const forbidden = [
  [/[{;]inset:/, "propriedade `inset` (Chromium 87) — use top/right/bottom/left"],
  [/:where\(/, ":where() (Chromium 88)"],
  [/:is\(/, ":is() (Chromium 88)"],
  [/color-mix\(/, "color-mix() (Chromium 111)"],
  [/oklch\(/, "oklch() (Chromium 111)"],
  [/@property/, "@property (Chromium 85)"],
  [/@layer/, "@layer (Chromium 99)"],
  [/[{;]aspect-ratio:/, "aspect-ratio (Chromium 88)"],
  [/backdrop-filter/, "backdrop-filter (pesado no SM-T560)"],
  [/@container/, "container queries (Chromium 105)"],
];

const problems = forbidden.filter(([re]) => re.test(cleaned)).map(([, msg]) => msg);
if (problems.length) {
  console.error("✗ CSS incompatível com o tablet:\n  - " + problems.join("\n  - "));
  process.exit(1);
}
console.log("✓ CSS compatível com Chromium 66+ (" + files.length + " arquivo(s), " + css.length + " bytes)");

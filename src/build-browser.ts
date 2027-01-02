import { readFile, writeFile } from "node:fs/promises";
import ts from "typescript";

const source = new URL("../plugins/ui-design/preview/preview.ts", import.meta.url);
const output = new URL("../plugins/ui-design/preview/preview.js", import.meta.url);
const text = await readFile(source, "utf8");
const result = ts.transpileModule(text, {
  compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, newLine: ts.NewLineKind.LineFeed },
});
const generated = "// Generated from preview.ts by npm run build:browser. Do not edit.\n" + result.outputText.replace(/^export \{\};\r?\n/gm, "");
if (process.argv.includes("--check")) {
  if (await readFile(output, "utf8") !== generated) throw new Error("Browser preview is stale; run npm run build:browser");
} else {
  await writeFile(output, generated, "utf8");
}

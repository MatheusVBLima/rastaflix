// Permite rodar os testes direto no Node (sem bundler): resolve o alias "@/"
// e os imports relativos sem extensão que o Next aceita.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const SRC = path.resolve(import.meta.dirname, "../src");

function withExtension(file) {
  for (const candidate of [file, `${file}.ts`, `${file}.tsx`, path.join(file, "index.ts")]) {
    if (existsSync(candidate) && !candidate.endsWith(path.sep) && path.extname(candidate)) return candidate;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    let target = null;
    if (specifier.startsWith("@/")) {
      target = withExtension(path.join(SRC, specifier.slice(2)));
    } else if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      target = withExtension(path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier));
    }
    return nextResolve(target ? pathToFileURL(target).href : specifier, context);
  },
});

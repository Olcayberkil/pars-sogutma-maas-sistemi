import { registerHooks } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
import ts from "typescript";

export const project = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
// Only the hosting identity and D1 adapter are substituted. The production
// route handlers, validation, authorization and generated SQL run unchanged.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/local-env") return { url: "pars-test:cloudflare:workers", shortCircuit: true };
    if (specifier === "@/app/local-auth") return { url: "pars-test:local-auth", shortCircuit: true };
    if (["cloudflare:workers", "next/headers", "next/navigation"].includes(specifier)) return { url: `pars-test:${specifier}`, shortCircuit: true };
    const stem = specifier.startsWith("@/") ? path.join(project, specifier.slice(2)) : specifier.startsWith(".") && context.parentURL?.startsWith("file:") ? path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier) : null;
    if (stem && !path.extname(stem) && existsSync(`${stem}.ts`)) return { url: pathToFileURL(`${stem}.ts`).href, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    const mockSources = {
      "pars-test:local-auth": "export async function getLocalUser() { const h=globalThis.__parsTest.headers;const userId=h.get('oai-authenticated-user-id'),email=h.get('oai-authenticated-user-email');return userId&&email?{userId,email,displayName:email,fullName:null}:null; }",
      "pars-test:cloudflare:workers": "export const env = globalThis.__parsTest.env;",
      "pars-test:next/headers": "export async function headers() { return globalThis.__parsTest.headers; }",
      "pars-test:next/navigation": "export function redirect(url) { throw new Error('Redirect: ' + url); }",
    };
    if (mockSources[url]) return { format: "module", source: mockSources[url], shortCircuit: true };
    if (url.startsWith("file:") && url.endsWith(".ts") && !url.includes("/node_modules/")) return { format: "module", source: ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText, shortCircuit: true };
    return next(url, context);
  },
});

export function d1(sqlite) {
  function prepared(sql, values = []) {
    return {
      bind(...args) { return prepared(sql, args); },
      async first() { return sqlite.prepare(sql).get(...values) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...values), success: true }; },
      run() { if (/^\s*SELECT\b/i.test(sql)) return { success: true, results: sqlite.prepare(sql).all(...values), meta: { changes: 0 } }; const result = sqlite.prepare(sql).run(...values); return { success: true, meta: { changes: Number(result.changes) } }; },
    };
  }
  return { prepare: prepared, async batch(statements) { sqlite.exec("BEGIN"); try { const result = []; for (const statement of statements) result.push(statement.run()); sqlite.exec("COMMIT"); return result; } catch (error) { sqlite.exec("ROLLBACK"); throw error; } } };
}


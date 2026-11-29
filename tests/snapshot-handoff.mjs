// A catalog change hands the snapshot rebuild to the database (request_catalog_snapshot), which
// asks the 300-second endpoint to do it. Rebuilding inside the caller is what timed out the
// 60-second jobs worker. Only when the hand-off fails does the caller rebuild, as before.
import { build } from "esbuild";
import vm from "node:vm";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);

async function load({ rpcError = null, serviceKey = true } = {}) {
  const out = await build({
    stdin: { contents: `export {queueCatalogSnapshot} from './lib/catalog-snapshot';`, loader: "ts", resolveDir: process.cwd() },
    bundle: true, write: false, format: "cjs", platform: "node",
    external: ["server-only", "@supabase/supabase-js", "next/server", "./data", "@/lib/data"],
    alias: { "@": process.cwd() },
  });
  const calls = { rpc: [], rebuildReads: 0 };
  const pending = [];
  const failing = () => { calls.rebuildReads++; throw new Error("rebuilt here"); };
  const client = {
    rpc: async (name) => { calls.rpc.push(name); return { error: rpcError ? { message: rpcError } : null }; },
    from: failing,
    storage: { from: failing },
  };
  const fakes = {
    "server-only": {},
    "next/server": { after: (fn) => pending.push(fn()) },
    "@supabase/supabase-js": { createClient: () => client },
  };
  const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "k" };
  if (serviceKey) env.SUPABASE_SERVICE_ROLE_KEY = "service"; else delete env.SUPABASE_SERVICE_ROLE_KEY;
  const mod = { exports: {} };
  const quiet = { ...console, warn: () => {}, error: () => {} };
  vm.runInNewContext(out.outputFiles[0].text, {
    module: mod, exports: mod.exports, console: quiet, TextEncoder, TextDecoder, setTimeout, Promise, Buffer,
    process: { ...process, env },
    require: (name) => {
      if (name in fakes) return fakes[name];
      if (name.startsWith("node:")) return require_(name);
      if (name.endsWith("/data")) return { anonClient: () => client, fetchCatalog: async () => { calls.rebuildReads++; throw new Error("rebuilt here"); } };
      throw new Error(`unexpected require: ${name}`);
    },
  });
  const run = async () => { mod.exports.queueCatalogSnapshot(); await Promise.all(pending); };
  return { run, calls };
}

{
  const { run, calls } = await load();
  await run();
  assert.deepEqual(calls.rpc, ["request_catalog_snapshot"], "the rebuild is handed to the database");
  assert.equal(calls.rebuildReads, 0, "nothing is rebuilt inside the caller");
}
{
  const { run, calls } = await load({ rpcError: "function does not exist" });
  await run();
  assert.equal(calls.rpc.length, 1);
  assert.ok(calls.rebuildReads > 0, "if the hand-off fails, the caller rebuilds as before");
}
console.log("ok  catalog changes hand the snapshot rebuild to the long-running endpoint");

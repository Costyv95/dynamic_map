// Syntax-check every .js/.mjs file under the given directories in one process: the lander's
// quick pre-screen (bugs/worker/projects.conf field 10). `node --check a b` checks only `a`
// (vault_dev, #1536), and one node per file costs ~0.3 s each on a loaded host.
// The frontend is "type": "module", so every file parses as an ES module
// (vm.SourceTextModule needs --experimental-vm-modules). Skips node_modules.
// Exits 1 listing every file that does not parse.
//
//   node --experimental-vm-modules --no-warnings scripts/check-syntax.mjs custom_components/dynamic_map/frontend
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const SKIP = new Set(["node_modules", ".git"]);

function* files(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else if (/\.m?js$/.test(e.name)) yield p;
  }
}

const bad = [];
let n = 0;
for (const dir of process.argv.slice(2)) {
  for (const file of files(dir)) {
    n++;
    try {
      new vm.SourceTextModule(fs.readFileSync(file, "utf8"), { identifier: file });
    } catch (e) {
      bad.push(`${file}: ${e.message}`);
    }
  }
}
for (const b of bad) console.error(`FAIL ${b}`);
console.log(`syntax: ${n - bad.length}/${n} file(s) parse`);
process.exit(bad.length || !n ? 1 : 0);

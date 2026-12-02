// scripts/check-syntax.mjs, the lander's quick pre-screen: it must fail on ANY broken file,
// not only the first one (`node --check a b` checks only `a`).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../scripts/check-syntax.mjs");

function check(dir) {
  try {
    execFileSync(process.execPath, ["--experimental-vm-modules", "--no-warnings", SCRIPT, dir], { stdio: "pipe" });
    return 0;
  } catch (e) {
    return e.status;
  }
}

describe("check-syntax", () => {
  it("passes good modules and fails when any later file is broken", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dm-syntax-"));
    fs.writeFileSync(path.join(dir, "a.js"), "import x from './b.js';\nexport const y = x;\n");
    fs.mkdirSync(path.join(dir, "sub"));
    fs.writeFileSync(path.join(dir, "sub", "b.js"), "export default 1;\n");
    expect(check(dir)).toBe(0);
    fs.writeFileSync(path.join(dir, "sub", "c.js"), "export const = ;\n");
    expect(check(dir)).toBe(1);
    fs.rmSync(dir, { recursive: true });
  });
});

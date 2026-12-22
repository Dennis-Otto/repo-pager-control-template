// The scripts of the workflows, which the tests run with bash as GitHub runs them.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT } from "./where.mjs";

/** The script of a step of a workflow, such as ask.yml, without its indent. */
export function scriptOf(workflow, name) {
  const text = readFileSync(join(ROOT, ".github/workflows", workflow), "utf8");
  const start = text.indexOf(`      - name: ${name}\n`);
  assert.notEqual(start, -1, name);
  const rest = text.slice(start).split("\n");
  const at = rest.indexOf("        run: |");
  assert.notEqual(at, -1, `${name} runs a script`);
  const lines = [];
  for (const line of rest.slice(at + 1)) {
    if (line !== "" && !line.startsWith(" ".repeat(10))) {
      break;
    }
    lines.push(line.slice(10));
  }
  return `${lines.join("\n")}\n`;
}

/**
 * The bash of the runner: Git's on Windows, where the bash of the path may be
 * that of WSL, and none where neither is.
 */
export const BASH =
  process.platform === "win32"
    ? ["C:/Program Files/Git/bin/bash.exe"].find((path) => existsSync(path))
    : "bash";

// The workflow Check the Claude token: its script, run here with a Claude Code of the
// test in place of the real one, says why the token didn't answer.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { BASH, scriptOf } from "./script.mjs";

/** Run the step with a claude that says something and ends with an exit code. */
async function ask(said, code = 0, token = "a-token") {
  const dir = await mkdtemp(join(tmpdir(), "check-token-"));
  const bin = join(dir, "tools/claude-code/node_modules/.bin");
  await mkdir(bin, { recursive: true });
  await writeFile(join(dir, "said"), said);
  const claude = join(bin, "claude");
  await writeFile(claude, `#!/bin/sh\ncat said\nexit ${code}\n`);
  await chmod(claude, 0o755);
  const script = scriptOf("check-token.yml", "Ask Claude for two words");
  const { status, stdout } = spawnSync(BASH, ["-e", "-c", script], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: token },
  });
  return { status, stdout };
}

describe("the check of the token of Claude", {
  skip: !BASH && "no bash",
}, () => {
  it("passes when Claude says the two words", async () => {
    assert.deepEqual(await ask("Token works\n"), {
      status: 0,
      stdout: "Claude answered: Token works\n",
    });
  });

  it("fails with what Claude Code said, such as that the token expired", async () => {
    assert.deepEqual(
      await ask("Failed to authenticate.\nAPI Error: 401\n", 1),
      {
        status: 1,
        stdout:
          "::error::Claude Code failed: Failed to authenticate. API Error: 401\n",
      },
    );
  });

  it("fails without the token, and for another answer", async () => {
    assert.deepEqual(await ask("Token works\n", 0, ""), {
      status: 1,
      stdout: "::error::The secret CLAUDE_CODE_OAUTH_TOKEN is missing.\n",
    });
    const other = await ask("Hello\n");
    assert.equal(other.status, 1);
    assert.match(
      other.stdout,
      /^Claude answered: Hello\n::error::The token didn't get the expected answer\.\n$/,
    );
  });
});

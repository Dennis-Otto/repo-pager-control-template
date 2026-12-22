// The pull request of a fix: the patch on a fresh checkout, one signed commit
// through the API, and the pull request; or the reason why there is none.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { GitHub, GitHubError } from "../pager/github.mjs";
import {
  changesOf,
  commitMessage,
  gitIn,
  LIMIT,
  openPull,
  pullBody,
  runsInCi,
  workflowsAllowed,
} from "../pager/pull.mjs";
import { ITEM, json, Net, REPO } from "./fake.mjs";

const job = {
  kind: "fix",
  item: ITEM,
  repo: REPO,
  thing: "alarm",
  entries: [
    { label: "lint [main] (fails)", url: `https://github.com/${REPO}/runs/5` },
  ],
};
const plan = {
  answer: "A pin.",
  changed: true,
  title: "fix(ci): pin the linter",
  body: "The linter moved.",
};

const raw = (...changes) =>
  changes
    .map(
      ([status, mode, path]) => `:100644 ${mode} aaa bbb ${status}\0${path}\0`,
    )
    .join("");

function world({
  changes = raw(["M", "100644", "a.txt"], ["D", "000000", "old.txt"]),
  apply,
} = {}) {
  const net = new Net()
    .on("GET", "/user", () => json({ login: "monalisa", id: 42 }))
    .on("GET", `/repos/${REPO}`, () => json({ default_branch: "main" }))
    .on("POST", "/git/refs", () => json({}, 201))
    .on("POST", "/graphql", () =>
      json({ data: { createCommitOnBranch: { commit: { oid: "c1" } } } }),
    )
    .on("POST", "/pulls", () =>
      json({ html_url: `https://github.com/${REPO}/pull/40` }, 201),
    )
    .on(
      "DELETE",
      /\/git\/refs\/heads\//,
      () => new Response(null, { status: 204 }),
    );
  const commands = [];
  const files = { "a.txt": Buffer.from("new") };
  // A git that returns bytes, as gitIn does: the blobs of the index from `files`.
  const git = (args) => {
    commands.push(args);
    if (args[0] === "apply") {
      apply?.();
      return Buffer.alloc(0);
    }
    if (args[0] === "cat-file") {
      const blob = files[args[2].replace(/^:0:/, "")] ?? Buffer.alloc(0);
      return args[1] === "-s"
        ? Buffer.from(`${blob.length}
`)
        : blob;
    }
    return Buffer.from(changes);
  };
  const open = (fields = {}) =>
    openPull({
      job,
      plan,
      base: "b".repeat(40),
      token: "github_pat_test",
      runId: "77",
      patch: "/tmp/fix/fix.patch",
      api: new GitHub("github_pat_test", net.fetch),
      git,
      ...fields,
    });
  return { net, commands, files, open };
}

describe("the pull request of a fix", () => {
  it("is one signed commit on a new branch, and a pull request to the default branch", async () => {
    const w = world();
    assert.deepEqual(await w.open(), {
      url: `https://github.com/${REPO}/pull/40`,
      error: "",
    });
    assert.deepEqual(w.commands[0], [
      "apply",
      "--index",
      "--binary",
      "--whitespace=nowarn",
      "/tmp/fix/fix.patch",
    ]);
    assert.deepEqual(w.commands[2], ["cat-file", "-s", ":0:a.txt"]);
    assert.deepEqual(w.commands[3], ["cat-file", "blob", ":0:a.txt"]);
    assert.equal(w.commands.length, 4);
    assert.deepEqual(w.net.to("/git/refs")[0].body, {
      ref: "refs/heads/fix/pager-fix-77",
      sha: "b".repeat(40),
    });
    const input = w.net.to("/graphql")[0].body.variables.input;
    assert.deepEqual(input.branch, {
      repositoryNameWithOwner: REPO,
      branchName: "fix/pager-fix-77",
    });
    assert.equal(input.expectedHeadOid, "b".repeat(40));
    assert.deepEqual(input.fileChanges, {
      additions: [
        { path: "a.txt", contents: Buffer.from("new").toString("base64") },
      ],
      deletions: [{ path: "old.txt" }],
    });
    assert.equal(input.message.headline, "fix(ci): pin the linter");
    assert.match(
      input.message.body,
      /Signed-off-by: monalisa <42\+monalisa@users.noreply.github.com>/,
    );
    const pull = w.net.to("/pulls")[0].body;
    assert.equal(pull.base, "main");
    assert.equal(pull.head, "fix/pager-fix-77");
    assert.match(
      pull.body,
      /- \[lint main fails\]\(https:\/\/github.com\/monalisa\/demo\/runs\/5\)/,
    );
    assert.match(pull.body, /🤖 Generated with \[Claude Code\]/);
    assert.equal(w.net.to("/git/refs/heads/fix/pager-fix-77").length, 0);
  });

  it("commits the blobs of the index, not the files of the checkout", async (t) => {
    // A checkout holds a file in its checked-out form: CRLF for `text eol=crlf`
    // and what a filter's smudge made of it, while the blob, which the commit
    // through the API has to hold, keeps LF and the clean form.
    const dir = await mkdtemp(join(tmpdir(), "pager-pull-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const repo = join(dir, "repo");
    const git = gitIn(repo);
    execFileSync("git", ["init", "-q", repo]);
    for (const [key, value] of [
      ["core.autocrlf", "false"],
      ["filter.up.smudge", "tr a-z A-Z"],
      ["filter.up.clean", "tr A-Z a-z"],
      ["user.name", "monalisa"],
      ["user.email", "monalisa@example.com"],
      ["commit.gpgsign", "false"],
    ]) {
      git(["config", key, value]);
    }
    await writeFile(
      join(repo, ".gitattributes"),
      "*.bat text eol=crlf\n*.up filter=up\n",
    );
    await writeFile(join(repo, "run.bat"), "echo one\n");
    await writeFile(join(repo, "notes.up"), "one\n");
    git(["add", "."]);
    git(["commit", "-q", "-m", "start"]);
    await writeFile(join(repo, "run.bat"), "echo one\r\necho two\r\n");
    await writeFile(join(repo, "notes.up"), "ONE\nTWO\n");
    const patch = join(dir, "fix.patch");
    await writeFile(patch, git(["diff", "--binary"]));
    git(["checkout", "--", "."]);
    const w = world();
    assert.deepEqual(await w.open({ git, patch }), {
      url: `https://github.com/${REPO}/pull/40`,
      error: "",
    });
    const additions = Object.fromEntries(
      w.net
        .to("/graphql")[0]
        .body.variables.input.fileChanges.additions.map((addition) => [
          addition.path,
          Buffer.from(addition.contents, "base64").toString(),
        ]),
    );
    assert.deepEqual(additions, {
      "notes.up": "one\ntwo\n",
      "run.bat": "echo one\necho two\n",
    });
  });

  it("needs PAGER_FIX_TOKEN", async () => {
    const w = world();
    assert.deepEqual(await w.open({ token: "" }), {
      url: "",
      error: "PAGER_FIX_TOKEN isn't set in the control repository",
    });
    assert.equal(w.commands.length, 0);
  });

  it("refuses a patch that doesn't apply, is empty, too large or holds a link", async () => {
    const broken = world({
      apply: () => {
        throw new Error("patch does not apply");
      },
    });
    assert.match(
      (await broken.open()).error,
      /^the change doesn't apply: patch does not apply/,
    );
    assert.equal(
      (await world({ changes: "" }).open()).error,
      "the change is empty",
    );
    const many = Array.from({ length: LIMIT.files + 1 }, (_, index) => [
      "A",
      "100644",
      `f${index}`,
    ]);
    assert.match(
      (await world({ changes: raw(...many) }).open()).error,
      /more than 100 files/,
    );
    assert.match(
      (await world({ changes: raw(["A", "120000", "link"]) }).open()).error,
      /symbolic link/,
    );
    assert.match(
      (await world({ changes: raw(["A", "160000", "sub"]) }).open()).error,
      /submodule/,
    );
    const large = world();
    large.files["a.txt"] = Buffer.alloc(LIMIT.bytes + 1);
    assert.equal((await large.open()).error, "the change is larger than 5 MB");
    assert.equal(large.net.calls.length, 0);
    // A blob too large for the buffer of git is never read.
    assert.equal(
      large.commands.some((args) => args[1] === "blob"),
      false,
    );
  });

  it("names what git said of a patch that doesn't apply, not the command", async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "pager-pull-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    execFileSync("git", ["init", "-q", dir]);
    const patch = join(dir, "fix.patch");
    await writeFile(
      patch,
      "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-old\n+new\n",
    );
    assert.equal(
      (await world().open({ git: gitIn(dir), patch })).error,
      "the change doesn't apply: error: a.txt: does not exist in index",
    );
  });

  it("refuses a change of what the CI runs, as long as PAGER_FIX_WORKFLOWS doesn't allow it", async () => {
    // The checks of the pull request run its workflows with the secrets of the
    // target repository before anyone has read it.
    const workflow = world({
      changes: raw(
        ["M", "100644", "a.txt"],
        ["M", "100644", ".github/workflows/ci.yml"],
      ),
    });
    assert.deepEqual(await workflow.open(), {
      url: "",
      error:
        "the change touches what the CI runs, which a fix doesn't change unless PAGER_FIX_WORKFLOWS allows it: .github/workflows/ci.yml",
    });
    assert.equal(workflow.net.calls.length, 0);
    const many = world({
      changes: raw(
        ["A", "100644", ".github/actions/setup/action.yml"],
        ["D", "000000", ".github/workflows/old.yml"],
        ["M", "100644", "tools/lint/action.yaml"],
      ),
    });
    assert.match(
      (await many.open()).error,
      /: \.github\/actions\/setup\/action\.yml and 2 more$/,
    );
    const allowed = world({
      changes: raw(["M", "100644", ".github/workflows/ci.yml"]),
    });
    allowed.files[".github/workflows/ci.yml"] = Buffer.from("on: push");
    assert.deepEqual(await allowed.open({ workflows: true }), {
      url: `https://github.com/${REPO}/pull/40`,
      error: "",
    });
    assert.deepEqual(
      allowed.net.to("/graphql")[0].body.variables.input.fileChanges.additions,
      [
        {
          path: ".github/workflows/ci.yml",
          contents: Buffer.from("on: push").toString("base64"),
        },
      ],
    );
  });

  it("knows the paths that the CI runs, and the value that allows them", () => {
    for (const path of [
      ".github/workflows/ci.yml",
      ".github/workflows/nested/x.yaml",
      ".GitHub/Workflows/CI.yml",
      ".github/actions/setup/action.yml",
      ".github/actions/run.sh",
      "action.yml",
      "action.yaml",
      "tools/lint/action.yml",
    ]) {
      assert.equal(runsInCi(path), true, path);
    }
    for (const path of [
      "README.md",
      ".github/dependabot.yml",
      ".github/workflows.md",
      "docs/workflows/ci.md",
      "src/action.yml.md",
      "my-action.yml",
    ]) {
      assert.equal(runsInCi(path), false, path);
    }
    assert.equal(workflowsAllowed("true"), true);
    assert.equal(workflowsAllowed(" True\n"), true);
    assert.equal(workflowsAllowed("false"), false);
    assert.equal(workflowsAllowed("yes"), false);
    assert.equal(workflowsAllowed(""), false);
    assert.equal(workflowsAllowed(undefined), false);
  });

  it("takes its branch back when GitHub refuses the commit or the pull request", async () => {
    const w = world();
    w.net.on("POST", "/pulls", () =>
      json({ message: "Validation Failed" }, 422),
    );
    assert.deepEqual(await w.open(), {
      url: "",
      error: "GitHub answered 422: Validation Failed",
    });
    assert.equal(
      w.net.to("/git/refs/heads/fix/pager-fix-77")[0].method,
      "DELETE",
    );
    const stuck = world();
    stuck.net
      .on("POST", "/graphql", () =>
        json({ errors: [{ message: "expectedHeadOid" }] }),
      )
      .on("DELETE", /\/git\/refs\/heads\//, () => json({ message: "no" }, 500));
    assert.equal(
      (await stuck.open()).error,
      "GitHub answered 200: expectedHeadOid",
    );
    const early = world();
    early.net.on("GET", "/user", () =>
      json({ message: "Bad credentials" }, 401),
    );
    assert.equal(
      (await early.open()).error,
      "GitHub answered 401: Bad credentials",
    );
    assert.equal(
      early.net.calls.filter((call) => call.method === "DELETE").length,
      0,
    );
  });

  it("lets an error that isn't GitHub's through", async () => {
    const w = world();
    const api = new GitHub("t", async () => {
      throw new TypeError("network");
    });
    await assert.rejects(w.open({ api }), TypeError);
    assert.ok(new GitHubError(1, "x").status === 1);
  });

  it("takes its branch back before it lets such an error through", async () => {
    const w = world();
    w.net.on("POST", "/graphql", () => {
      throw new TypeError("fetch failed");
    });
    await assert.rejects(w.open(), {
      name: "TypeError",
      message: "fetch failed",
    });
    assert.equal(
      w.net.to("/git/refs/heads/fix/pager-fix-77")[0].method,
      "DELETE",
    );
    // A branch that can't go doesn't hide the error that came first.
    const stuck = world();
    stuck.net
      .on("POST", "/pulls", () => {
        throw new TypeError("fetch failed");
      })
      .on("DELETE", /\/git\/refs\/heads\//, () => {
        throw new TypeError("network");
      });
    await assert.rejects(stuck.open(), { message: "fetch failed" });
    assert.equal(
      stuck.net.calls.filter((call) => call.method === "DELETE").length,
      1,
    );
  });

  it("reads the raw diff of git, and writes the trailers", () => {
    assert.deepEqual(changesOf(raw(["M", "100755", "run.sh"])), [
      { status: "M", mode: "100755", path: "run.sh" },
    ]);
    assert.deepEqual(changesOf(""), []);
    assert.deepEqual(commitMessage(plan, { login: "a", id: 1 }), {
      headline: plan.title,
      body: "The linter moved.\n\nSigned-off-by: a <1+a@users.noreply.github.com>\nCo-Authored-By: Claude <noreply@anthropic.com>",
    });
    assert.match(pullBody(job, plan), /^The linter moved\.\n\n---/);
  });
});

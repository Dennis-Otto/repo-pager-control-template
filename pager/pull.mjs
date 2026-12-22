// The pull request of a fix, in a job of its own: Claude's job hands over only its
// change as a patch, and the token that writes, PAGER_FIX_TOKEN, never reaches the
// machine on which Claude ran. The patch goes onto a fresh checkout at the commit
// that Claude saw, and becomes one commit through the API, which GitHub signs, on a
// new branch, and a pull request that runs the checks and the review of the
// repository as any other.
//
// Those checks run at once, with the secrets of the target repository, before its
// owner has read the change: a fix therefore doesn't change what the CI runs, its
// workflows and actions, unless the owner allows it with PAGER_FIX_WORKFLOWS.
//
// The commit holds what `git apply --index` wrote into the index, never the files of
// the checkout: those are in their checked-out form, with CRLF for a path of
// `text eol=crlf` or smudged by a filter, while the blob holds what the repository
// keeps.

import { execFileSync } from "node:child_process";

/** The most files and bytes that a fix may change. */
export const LIMIT = { files: 100, bytes: 5 * 1024 * 1024 };

const COMMIT = `mutation($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) { commit { oid } }
}`;

/**
 * The git of a checkout: it runs a command there and returns what the command
 * printed as bytes, so that the content of a blob reaches the commit unchanged.
 */
export function gitIn(repo) {
  return (args) =>
    execFileSync("git", ["-C", repo, ...args], {
      maxBuffer: 64 * 1024 * 1024,
    });
}

/**
 * The changes of `git diff --cached --raw -z --no-renames`: the status, the new
 * mode and the path of each file.
 */
export function changesOf(raw) {
  const parts = raw.split("\0");
  const changes = [];
  for (let index = 0; index + 1 < parts.length; index += 2) {
    const [, mode, , , status] = parts[index].slice(1).split(" ");
    changes.push({ status, mode, path: parts[index + 1] });
  }
  return changes;
}

/** A text of GitHub without the brackets of a link of its own. */
function plain(text) {
  return text.replace(/[[\]()]/g, "");
}

/** The description of the pull request: Claude's, and what the fix was for. */
export function pullBody(job, plan) {
  const entries = job.entries
    .map((entry) => `- [${plain(entry.label)}](${entry.url})`)
    .join("\n");
  return [
    plan.body,
    "",
    "---",
    "",
    `Started with 🛠 **Start fix** of the pager, for what fails on the default branch:`,
    "",
    entries,
    "",
    "🤖 Generated with [Claude Code](https://claude.com/claude-code)",
  ].join("\n");
}

/** The commit message: the title, the description and the trailers. */
export function commitMessage(plan, user) {
  return {
    headline: plan.title,
    body: [
      plan.body,
      "",
      `Signed-off-by: ${user.login} <${user.id}+${user.login}@users.noreply.github.com>`,
      "Co-Authored-By: Claude <noreply@anthropic.com>",
    ].join("\n"),
  };
}

/**
 * Whether GitHub Actions runs the file at a path: a workflow, a file of an action
 * under .github/actions/, or the action.yml of an action anywhere, which a
 * workflow may use by its path. Without regard to case, so that no spelling slips
 * through on a file system that ignores it.
 */
export function runsInCi(path) {
  const lower = path.toLowerCase();
  return (
    lower.startsWith(".github/workflows/") ||
    lower.startsWith(".github/actions/") ||
    /(^|\/)action\.ya?ml$/.test(lower)
  );
}

/** Whether the variable PAGER_FIX_WORKFLOWS allows a fix of what the CI runs. */
export function workflowsAllowed(value) {
  return (value ?? "").trim().toLowerCase() === "true";
}

function refused(error) {
  return { url: "", error };
}

/**
 * What git said of a command that failed, on one line and not too long: the message of
 * execFileSync begins with the whole command, which would leave no room for the reason.
 */
function saidBy(error) {
  const said = String(error.stderr ?? "").trim() || String(error.message);
  return said.replace(/\s*\n\s*/g, "; ").slice(0, 200);
}

/**
 * Open the pull request of a fix, with the `git` of the fresh checkout, which
 * returns bytes as that of `gitIn` does. Returns its address, or the reason why
 * there is none; it throws only on what isn't a refusal of git or GitHub. A change
 * of what the CI runs is refused unless `workflows` is true.
 */
export async function openPull({
  job,
  plan,
  base,
  token,
  runId,
  patch,
  api,
  git,
  workflows = false,
}) {
  if (token === "") {
    return refused("PAGER_FIX_TOKEN isn't set in the control repository");
  }
  try {
    git(["apply", "--index", "--binary", "--whitespace=nowarn", patch]);
  } catch (error) {
    return refused(`the change doesn't apply: ${saidBy(error)}`);
  }
  const changes = changesOf(
    String(git(["diff", "--cached", "--raw", "-z", "--no-renames"])),
  );
  if (changes.length === 0) {
    return refused("the change is empty");
  }
  if (changes.length > LIMIT.files) {
    return refused(`the change has more than ${LIMIT.files} files`);
  }
  if (changes.some((change) => ["120000", "160000"].includes(change.mode))) {
    return refused(
      "the change has a symbolic link or a submodule, which a commit through the API can't hold",
    );
  }
  const ci = workflows ? [] : changes.filter((change) => runsInCi(change.path));
  if (ci.length > 0) {
    const more = ci.length > 1 ? ` and ${ci.length - 1} more` : "";
    return refused(
      `the change touches what the CI runs, which a fix doesn't change unless PAGER_FIX_WORKFLOWS allows it: ${ci[0].path}${more}`,
    );
  }
  const deletions = changes
    .filter((change) => change.status === "D")
    .map((change) => ({ path: change.path }));
  // The blob at stage 0 of the index; `:0:` before the path has git take all of
  // it as the path, also one such as `0:x`.
  const kept = changes
    .filter((change) => change.status !== "D")
    .map((change) => `:0:${change.path}`);
  // The sizes first, so that a blob too large for the buffer of git is refused
  // before it is read.
  let bytes = 0;
  for (const blob of kept) {
    bytes += Number(String(git(["cat-file", "-s", blob])).trim());
    if (bytes > LIMIT.bytes) {
      return refused("the change is larger than 5 MB");
    }
  }
  const additions = kept.map((blob) => ({
    path: blob.slice(3),
    contents: git(["cat-file", "blob", blob]).toString("base64"),
  }));
  const type = /^[a-z]+/.exec(plan.title)[0];
  const branch = `${type}/pager-fix-${runId}`;
  let created = false;
  try {
    const user = await api.get("/user");
    const repository = await api.get(`/repos/${job.repo}`);
    await api.post(`/repos/${job.repo}/git/refs`, {
      ref: `refs/heads/${branch}`,
      sha: base,
    });
    created = true;
    await api.graphql(COMMIT, {
      input: {
        branch: { repositoryNameWithOwner: job.repo, branchName: branch },
        expectedHeadOid: base,
        message: commitMessage(plan, user),
        fileChanges: { additions, deletions },
      },
    });
    const pull = await api.post(`/repos/${job.repo}/pulls`, {
      title: plan.title,
      head: branch,
      base: repository.default_branch,
      body: pullBody(job, plan),
      maintainer_can_modify: true,
    });
    return { url: pull.html_url, error: "" };
  } catch (error) {
    if (created) {
      // A branch without its pull request helps nobody, also when the error isn't
      // GitHub's, such as a fetch that failed; one that can't go stays.
      await api
        .request("DELETE", `/repos/${job.repo}/git/refs/heads/${branch}`)
        .catch(() => undefined);
    }
    if (error?.status === undefined) {
      throw error;
    }
    return refused(error.message);
  }
}

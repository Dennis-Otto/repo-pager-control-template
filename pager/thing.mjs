// What the job of a free text reads on GitHub of the thing whose topic the text came
// from: which pages, by the links that the pager names, since the pager sends no text
// of GitHub itself. A pager from before this sends the same links, so its texts are
// answered with the thing at hand too.

/** The kinds of thing whose links lead to a pull request of the owner's repository. */
const PULLS = ["release", "pictures"];

/** The kinds of thing whose entries lead to the runs, the jobs and the issues of what fails. */
const FAILING = ["alarm", "workflow"];

/** A page of an issue, a pull request or a discussion, and the comment on it, if any. */
const PAGE =
  /^https:\/\/github\.com\/([^/]+\/[^/]+)\/(issues|pull|discussions)\/(\d+)(?:#(.*))?$/;

/** What a link names below an issue or a pull request, by the field of the job of a draft. */
const COMMENTS = {
  issueComment: /^issuecomment-(\d+)$/,
  review: /^pullrequestreview-(\d+)$/,
  reviewComment: /^discussion_r(\d+)$/,
};

/**
 * The thread of a contribution, a release or the pictures of a pull request, as the
 * job of a draft names it for thread() of pager/thread.mjs, or null for a thing
 * without one, and for a link that isn't of its own repository and number.
 */
export function threadOf(item) {
  if (item.kind !== "contribution" && !PULLS.includes(item.kind)) {
    return null;
  }
  const [, repo, page, number, anchor = ""] = PAGE.exec(item.links[0]) ?? [];
  if (
    repo?.toLowerCase() !== item.repo.toLowerCase() ||
    Number(number) !== item.number
  ) {
    return null;
  }
  const job = {
    repo: item.repo,
    number: item.number,
    pull: page === "pull",
    ...(page === "discussions" ? { discussion: true } : {}),
  };
  for (const [field, pattern] of Object.entries(COMMENTS)) {
    const id = Number(pattern.exec(anchor)?.[1]);
    if (id > 0) {
      return { ...job, [field]: id };
    }
  }
  return job;
}

/**
 * The thread as Claude reads it for a text: with the comment of a discussion that the
 * message of the thing is about in `answering`, found by the link of the thing among
 * the newest ones, and without the patches of a release or of pictures, whose files
 * say enough.
 */
export function shownFor(item, thread) {
  const [link] = item.links;
  const comment = thread.comments
    .flatMap((each) => [each, ...(each.replies ?? [])])
    .find((each) => each.url === link);
  if (comment !== undefined && thread.answering === undefined) {
    const { replies: _replies, ...said } = comment;
    thread.answering = said;
  }
  if (PULLS.includes(item.kind)) {
    for (const file of thread.pull.files) {
      file.patch = "";
    }
  }
  return thread;
}

/**
 * The entries of what fails in an alarm or a workflow, or of the check that stops a
 * release, whose links name its run after its pull request, as the job of a fix names
 * them for failures() of pager/prepare.mjs, or null for a thing without any. The labels
 * are in the message of the thing, and the page of all runs says nothing by itself.
 */
export function entriesOf(item) {
  const [, ...stopped] = item.links;
  const links = item.kind === "release" ? stopped : item.links;
  return FAILING.includes(item.kind) ||
    (item.kind === "release" && links.length > 0)
    ? links
        .filter(
          (url) =>
            url.startsWith(`https://github.com/${item.repo}/`) &&
            !url.endsWith("/actions"),
        )
        .map((url) => ({ label: url, url }))
    : null;
}

/**
 * Why a kind of thing has nothing to read on GitHub for this job, or undefined for
 * one that has, or that isn't about something there.
 */
export function unreadable(kind) {
  return {
    alert:
      "GitHub shows the alerts of a repository to nobody but its owner, so this job sees only what the message of the pager says of them",
    advisory:
      "a vulnerability report is under embargo: this job never reads it, and the maintainer reads it on GitHub alone",
  }[kind];
}

// What Claude reads for the draft of a reply, with the read-only token of the
// workflow: an issue with its newest comments, a pull request with its changes, its
// reviews, the threads in its code and the state of its checks as well, or a
// discussion with its comments and their replies; and what the reply answers, which
// may be older than all of these.
import { GitHubError } from "./github.mjs";

/**
 * The most of each text that Claude reads, in characters, and the most comments of a
 * list: the newest comments, reviews and threads in the code, and the newest replies
 * of each comment of a discussion and of each thread. Of the lines of the code that a
 * thread is about, `hunk` characters, up to the line that it is at.
 */
export const THREAD = {
  body: 20000,
  comment: 5000,
  comments: 50,
  replies: 20,
  hunk: 1000,
  patch: 4000,
  patches: 60000,
};

/** The most of a list that GitHub gives on one page. */
const PAGE = 100;

/** The start of a text, with … where it is cut, never within a character of two units. */
export function cut(value, max) {
  const text = String(value ?? "");
  return text.length > max
    ? `${text.slice(0, max).replace(/[\ud800-\udbff]$/, "")}…`
    : text;
}

/** The end of the lines of the code that a comment is about: the last one is its line. */
function hunkOf(value) {
  const text = String(value ?? "");
  return text.length > THREAD.hunk ? `…${text.slice(-THREAD.hunk)}` : text;
}

/** The state of the checks of a commit, and each of them, in GraphQL. */
export const ROLLUP = `statusCheckRollup {
  state
  contexts(first: 100) {
    nodes {
      __typename
      ... on CheckRun { name conclusion }
      ... on StatusContext { context state }
    }
  }
}`;

const FAILED = new Set([
  "FAILURE",
  "TIMED_OUT",
  "CANCELLED",
  "ACTION_REQUIRED",
  "STARTUP_FAILURE",
  "ERROR",
]);

/** The state of the checks of a commit, null without any, and the names of those that fail. */
export function checksOf(rollup) {
  return {
    checks: rollup?.state ?? null,
    failing: (rollup?.contexts?.nodes ?? [])
      .filter((each) => FAILED.has(each.conclusion ?? each.state))
      .map((each) => each.name ?? each.context),
  };
}

/** A comment, a review or a discussion, with its author, as Claude reads it, in GraphQL. */
const MESSAGE = "url body createdAt authorAssociation author { login }";

/** A discussion with its last comments and their last replies. */
const DISCUSSION = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    discussion(number: $number) {
      ${MESSAGE} title closed
      category { name }
      comments(last: ${THREAD.comments}) {
        totalCount
        nodes { ${MESSAGE} replies(last: ${THREAD.replies}) { nodes { ${MESSAGE} } } }
      }
    }
  }
}`;

/** The comment that the reply answers, which may be older than the last comments. */
const ANSWERING = `query($id: ID!) {
  node(id: $id) { ... on DiscussionComment { ${MESSAGE} } }
}`;

/**
 * What the REST API doesn't say of a pull request in a few requests: its last reviews,
 * the last threads in its code with the lines that each is about, and the state of the
 * checks of its newest commit.
 */
const REVIEWS = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewDecision
      commits(last: 1) { nodes { commit { ${ROLLUP} } } }
      reviews(last: ${THREAD.comments}) { totalCount nodes { ${MESSAGE} state } }
      reviewThreads(last: ${THREAD.comments}) {
        totalCount
        nodes {
          path line originalLine isResolved
          about: comments(first: 1) { nodes { diffHunk } }
          comments(last: ${THREAD.replies}) { nodes { ${MESSAGE} } }
        }
      }
    }
  }
}`;

/** A message of GraphQL: its author, when, and its text, not too long. */
function message(node, max) {
  return {
    url: node.url,
    author: node.author?.login ?? null,
    association: node.authorAssociation,
    created: node.createdAt,
    body: cut(node.body, max),
  };
}

/** Say in `omitted` of a thread how many of a list Claude doesn't see, if any. */
function omit(shown, key, count) {
  if (count > 0) {
    shown.omitted = {
      ...shown.omitted,
      [key]: (shown.omitted?.[key] ?? 0) + count,
    };
  }
}

/**
 * A discussion with its last comments and their replies, through the GraphQL API,
 * which alone has discussions, and in `answering` the comment that the reply
 * answers, if it answers one.
 */
export async function discussion(api, job) {
  const [owner, name] = job.repo.split("/");
  const data = await api.graphql(DISCUSSION, {
    owner,
    name,
    number: job.number,
  });
  const found = data?.repository?.discussion;
  if (!found) {
    throw new GitHubError(404, `${job.repo} has no discussion #${job.number}`);
  }
  const comments = found.comments?.nodes ?? [];
  const result = {
    repo: job.repo,
    number: job.number,
    kind: "discussion",
    ...message(found, THREAD.body),
    title: found.title,
    category: found.category?.name ?? null,
    state: found.closed ? "closed" : "open",
    comments: comments.map((comment) => ({
      ...message(comment, THREAD.comment),
      replies: (comment.replies?.nodes ?? []).map((reply) =>
        message(reply, THREAD.comment),
      ),
    })),
  };
  omit(
    result,
    "comments",
    (found.comments?.totalCount ?? 0) - result.comments.length,
  );
  if (job.comment === undefined) {
    return result;
  }
  const answering = (await api.graphql(ANSWERING, { id: job.comment }))?.node;
  if (!answering?.url) {
    throw new GitHubError(404, "the comment that the reply answers is gone");
  }
  return { ...result, answering: message(answering, THREAD.comment) };
}

/**
 * A comment of the REST API: its address, its author, when, and its text, not too
 * long; of a review, its state, such as CHANGES_REQUESTED; of a comment in the code,
 * its file, its line and the lines before that one.
 */
function restMessage(comment) {
  return {
    url: comment.html_url,
    author: comment.user?.login ?? null,
    association: comment.author_association,
    created: comment.created_at ?? comment.submitted_at,
    ...(comment.state === undefined ? {} : { state: comment.state }),
    ...(comment.path === undefined
      ? {}
      : {
          path: comment.path,
          line: comment.line ?? comment.original_line ?? null,
          hunk: hunkOf(comment.diff_hunk),
        }),
    body: cut(comment.body, THREAD.comment),
  };
}

/** What a path of the REST API holds, or null when it is gone. */
async function unlessGone(api, path) {
  try {
    return await api.get(path);
  } catch (error) {
    if (error instanceof GitHubError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

/** Where the REST API has what a draft answers, by the field of the job that names it. */
const ANSWERED = {
  issueComment: (id) => `issues/comments/${id}`,
  review: (id, number) => `pulls/${number}/reviews/${id}`,
  reviewComment: (id) => `pulls/comments/${id}`,
};

/**
 * The comment, the review or the comment in the code that the reply answers, which may
 * be older than the last ones, or none when it is gone or the reply answers none: the
 * reply goes below the issue or the pull request all the same. A comment in the code
 * that replies in a thread comes with the first comment of that thread.
 */
async function answeringOf(api, job) {
  const field = Object.keys(ANSWERED).find((name) => job[name] !== undefined);
  if (field === undefined) {
    return null;
  }
  const path = `/repos/${job.repo}`;
  const found = await unlessGone(
    api,
    `${path}/${ANSWERED[field](job[field], job.number)}`,
  );
  if (found === null) {
    return null;
  }
  const answering = restMessage(found);
  if (Number.isSafeInteger(found.in_reply_to_id)) {
    const first = await unlessGone(
      api,
      `${path}/${ANSWERED.reviewComment(found.in_reply_to_id)}`,
    );
    if (first !== null) {
      answering.inReplyTo = restMessage(first);
    }
  }
  return answering;
}

/**
 * The newest comments of an issue or a pull request, THREAD.comments at most, and how
 * many it has. GitHub lists the oldest first, so they are on its last page, and on the
 * one before while that holds too few.
 */
async function newestComments(api, path, count = 0) {
  const page = (number) =>
    api.get(`${path}?per_page=${PAGE}${number === 1 ? "" : `&page=${number}`}`);
  const last = Math.max(1, Math.ceil(count / PAGE));
  let comments = await page(last);
  if (last > 1 && comments.length < THREAD.comments) {
    comments = [...(await page(last - 1)), ...comments];
  }
  return {
    comments: comments.slice(-THREAD.comments),
    total: Math.max(count, comments.length),
  };
}

/**
 * The reviews of a pull request that say something, the threads in its code and the
 * state of its checks. A review without words, as GitHub makes one for each reply in a
 * thread, says nothing that the thread doesn't, unless it approves or asks for changes.
 */
async function reviewsOf(api, job, shown) {
  const [owner, name] = job.repo.split("/");
  const data = await api.graphql(REVIEWS, { owner, name, number: job.number });
  const found = data?.repository?.pullRequest;
  const reviews = found?.reviews?.nodes ?? [];
  const threads = found?.reviewThreads?.nodes ?? [];
  omit(shown, "reviews", (found?.reviews?.totalCount ?? 0) - reviews.length);
  omit(
    shown,
    "threads",
    (found?.reviewThreads?.totalCount ?? 0) - threads.length,
  );
  return {
    ...checksOf(found?.commits?.nodes?.[0]?.commit?.statusCheckRollup),
    decision: found?.reviewDecision ?? null,
    reviews: reviews
      .filter(
        (review) =>
          review.state !== "COMMENTED" || (review.body ?? "").trim() !== "",
      )
      .map((review) => ({
        state: review.state,
        ...message(review, THREAD.comment),
      })),
    threads: threads.map((each) => ({
      path: each.path,
      line: each.line ?? each.originalLine ?? null,
      resolved: each.isResolved,
      hunk: hunkOf(each.about?.nodes?.[0]?.diffHunk),
      comments: (each.comments?.nodes ?? []).map((comment) =>
        message(comment, THREAD.comment),
      ),
    })),
  };
}

/** The changes of a pull request, file by file, with their patches as far as they fit. */
function filesOf(files) {
  let left = THREAD.patches;
  return files.map((file) => {
    const patch = cut(file.patch, Math.min(THREAD.patch, Math.max(left, 0)));
    left -= patch.length;
    return {
      name: file.filename,
      status: file.status,
      additions: file.additions,
      deletions: file.deletions,
      patch,
    };
  });
}

/**
 * What a pull request has besides its comments: its branches, whether it is a draft or
 * has conflicts with its base (null while GitHub finds out), its checks, its reviews
 * and its changes. Without the reviews and the checks, `unread` says why, and the draft
 * still has the conversation.
 */
async function pullOf(api, job, shown) {
  const path = `/repos/${job.repo}/pulls/${job.number}`;
  const pull = await api.get(path);
  const files = await api.get(`${path}/files?per_page=${PAGE}`);
  omit(shown, "files", (pull.changed_files ?? 0) - files.length);
  let reviews;
  try {
    reviews = await reviewsOf(api, job, shown);
  } catch (error) {
    if (!(error instanceof GitHubError)) {
      throw error;
    }
    reviews = {
      unread: `the reviews and the checks didn't come: ${error.message}`,
      reviews: [],
      threads: [],
    };
  }
  return {
    head: pull.head?.label ?? null,
    base: pull.base?.ref ?? null,
    draft: pull.draft === true,
    conflicts: typeof pull.mergeable === "boolean" ? !pull.mergeable : null,
    additions: pull.additions,
    deletions: pull.deletions,
    ...reviews,
    files: filesOf(files),
  };
}

/**
 * An issue or pull request with its newest comments and, for a pull request, its
 * reviews, its checks and its changes, and in `answering` what the reply answers, if
 * it answers a comment or a review; a discussion with its comments and their replies.
 * `omitted` says how many comments, reviews, threads and files Claude doesn't see.
 */
export async function thread(api, job) {
  if (job.discussion) {
    return discussion(api, job);
  }
  const path = `/repos/${job.repo}/issues/${job.number}`;
  const issue = await api.get(path);
  const { comments, total } = await newestComments(
    api,
    `${path}/comments`,
    issue.comments,
  );
  const result = {
    repo: job.repo,
    number: job.number,
    kind: job.pull ? "pull request" : "issue",
    url: issue.html_url,
    title: issue.title,
    state: issue.state,
    author: issue.user?.login ?? null,
    association: issue.author_association,
    labels: (issue.labels ?? []).map((label) => label.name ?? label),
    created: issue.created_at,
    body: cut(issue.body, THREAD.body),
    comments: comments.map(restMessage),
  };
  omit(result, "comments", total - comments.length);
  const answering = await answeringOf(api, job);
  if (answering !== null) {
    result.answering = answering;
  }
  if (job.pull) {
    result.pull = await pullOf(api, job, result);
  }
  return result;
}

/** A text that no cut halves, since halving it gains too little. */
const SHORTEST = 200;

/** Halve each text under `key` that is longer than SHORTEST; false if none is. */
export function halve(holders, key) {
  let halved = false;
  for (const holder of holders) {
    const text = holder[key];
    if (text.length > SHORTEST) {
      holder[key] = cut(text, Math.floor(text.length / 2));
      halved = true;
    }
  }
  return halved;
}

/**
 * The cuts of a thread, for a draft whose data doesn't fit its pack: the older half of
 * its comments, with their replies in a discussion, of the reviews and of the threads
 * in the code of a pull request, and half of each patch. What the reply answers stays,
 * and `omitted` counts what goes. `write` writes the thread anew.
 */
export function threadCuts(shown, write) {
  const older = (holder, key) => ({
    size: () => JSON.stringify(holder[key]).length,
    cut: () => {
      const dropped = Math.ceil(holder[key].length / 2);
      holder[key] = holder[key].slice(dropped);
      omit(shown, key, dropped);
      return dropped > 0 && write();
    },
  });
  const comments = older(shown, "comments");
  if (shown.pull === undefined) {
    return [comments];
  }
  const { files } = shown.pull;
  return [
    comments,
    older(shown.pull, "reviews"),
    older(shown.pull, "threads"),
    {
      size: () => JSON.stringify(files.map((file) => file.patch)).length,
      cut: () => halve(files, "patch") && write(),
    },
  ];
}

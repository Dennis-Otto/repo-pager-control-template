// What a draft reads of an issue and of a pull request besides the tests of the job
// prepare: the newest comments of a long thread, the reviews and the threads in the
// code, the state of the checks, and the review or the comment that the reply answers.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { GitHub } from "../pager/github.mjs";
import { cut, THREAD, thread, threadCuts } from "../pager/thread.mjs";
import { json, Net, REPO } from "./fake.mjs";

const read = (net, job) =>
  thread(new GitHub("ghs_test", net.fetch), { repo: REPO, number: 12, ...job });

const comment = (index) => ({ body: `comment ${index}` });
const bodies = (comments) => comments.map(({ body }) => body);

/** An issue of so many comments, which GitHub lists the oldest first, 100 a page. */
function issueOf(count, { gone = 0 } = {}) {
  const all = Array.from({ length: count }, (_, index) => comment(index));
  return new Net()
    .on("GET", "/issues/12", () => json({ comments: count + gone }))
    .on("GET", /\/issues\/12\/comments\?/, (call) => {
      const page = Number(new URL(call.url).searchParams.get("page") ?? 1);
      return json(all.slice((page - 1) * 100, page * 100));
    });
}

const NODE = {
  createdAt: "2026-12-01T00:00:00Z",
  authorAssociation: "NONE",
  author: { login: "octocat" },
};

/** A pull request with what GraphQL says of its reviews and its checks. */
function pullOf(found, rest = {}) {
  return issueOf(0)
    .on("GET", "/pulls/12", () => json(rest))
    .on("GET", "/pulls/12/files?per_page=100", () =>
      json([{ filename: "a.mjs", patch: "+1" }]),
    )
    .on("POST", "/graphql", () =>
      json({ data: { repository: { pullRequest: found } } }),
    );
}

describe("the comments of a long thread", () => {
  it("are the newest ones, from the last pages, and `omitted` counts the others", async () => {
    for (const [count, pages, first] of [
      [3, [null], "comment 0"],
      [100, [null], "comment 50"],
      [110, ["2", null], "comment 60"],
      [232, ["3", "2"], "comment 182"],
      [270, ["3"], "comment 220"],
    ]) {
      const net = issueOf(count);
      const { comments, omitted } = await read(net, { pull: false });
      const shown = Math.min(count, THREAD.comments);
      assert.equal(comments.length, shown, String(count));
      assert.equal(comments[0].body, first);
      assert.equal(comments.at(-1).body, `comment ${count - 1}`);
      assert.deepEqual(
        omitted,
        count > shown ? { comments: count - shown } : undefined,
      );
      assert.deepEqual(
        net.calls
          .slice(1)
          .map((call) => new URL(call.url).searchParams.get("page")),
        pages,
      );
    }
  });

  it("come also when the last page emptied meanwhile", async () => {
    const { comments } = await read(issueOf(200, { gone: 1 }), { pull: false });
    assert.equal(comments.at(-1).body, "comment 199");
    assert.equal(comments.length, THREAD.comments);
  });
});

describe("a pull request", () => {
  const FOUND = {
    reviewDecision: "CHANGES_REQUESTED",
    commits: {
      nodes: [
        {
          commit: {
            statusCheckRollup: {
              state: "FAILURE",
              contexts: {
                nodes: [
                  { name: "lint", conclusion: "FAILURE" },
                  { name: "test", conclusion: "SUCCESS" },
                  { context: "dco", state: "ERROR" },
                ],
              },
            },
          },
        },
      ],
    },
    reviews: {
      totalCount: 60,
      nodes: [
        { ...NODE, url: "r1", state: "CHANGES_REQUESTED", body: "" },
        { ...NODE, url: "r2", state: "COMMENTED", body: " " },
        { ...NODE, url: "r3", state: "COMMENTED", body: null },
        { ...NODE, url: "r4", state: "COMMENTED", body: "Two remarks." },
      ],
    },
    reviewThreads: {
      totalCount: 3,
      nodes: [
        {
          path: "a.mjs",
          line: 7,
          originalLine: 5,
          isResolved: false,
          about: { nodes: [{ diffHunk: `${"x".repeat(THREAD.hunk)}+last` }] },
          comments: {
            nodes: [
              { ...NODE, url: "t1", body: "Why?" },
              { ...NODE, url: "t2", body: "Because.", author: null },
            ],
          },
        },
        { path: "b.mjs", line: null, originalLine: 3, isResolved: true },
        { path: "c.mjs", line: null, originalLine: null, isResolved: true },
      ],
    },
  };

  it("comes with its checks, the reviews that say something and the threads in its code", async () => {
    const { pull, omitted } = await read(
      pullOf(FOUND, { draft: true, mergeable: false, changed_files: 120 }),
      { pull: true },
    );
    assert.equal(pull.draft, true);
    assert.equal(pull.conflicts, true);
    assert.equal(pull.checks, "FAILURE");
    assert.deepEqual(pull.failing, ["lint", "dco"]);
    assert.equal(pull.decision, "CHANGES_REQUESTED");
    // A review without words says nothing, unless it approves or asks for changes.
    assert.deepEqual(
      pull.reviews.map(({ url, state }) => [url, state]),
      [
        ["r1", "CHANGES_REQUESTED"],
        ["r4", "COMMENTED"],
      ],
    );
    const [first, second, third] = pull.threads;
    assert.deepEqual(
      [first.path, first.line, first.resolved],
      ["a.mjs", 7, false],
    );
    // The end of the lines, where the comment is.
    assert.equal(first.hunk.length, THREAD.hunk + 1);
    assert.match(first.hunk, /^…x+\+last$/);
    assert.deepEqual(bodies(first.comments), ["Why?", "Because."]);
    assert.equal(first.comments[1].author, null);
    assert.deepEqual([second.line, second.hunk, second.comments], [3, "", []]);
    assert.equal(third.line, null);
    assert.deepEqual(omitted, { reviews: 56, files: 119 });
    assert.equal(pull.unread, undefined);
  });

  it("comes without what GitHub doesn't say yet", async () => {
    for (const found of [null, {}]) {
      const { pull, omitted } = await read(pullOf(found, { mergeable: true }), {
        pull: true,
      });
      assert.deepEqual(
        [pull.checks, pull.failing, pull.decision, pull.reviews, pull.threads],
        [null, [], null, [], []],
      );
      assert.equal(pull.conflicts, false);
      assert.equal(omitted, undefined);
    }
  });

  it("lets a broken network through", async () => {
    const net = pullOf({}).on("POST", "/graphql", () => {
      throw new TypeError("network");
    });
    await assert.rejects(read(net, { pull: true }), TypeError);
  });
});

describe("what the reply answers on a pull request", () => {
  it("is the review that the pager names, with its state", async () => {
    const net = pullOf({}).on("GET", "/pulls/12/reviews/7", () =>
      json({
        html_url: "review-7",
        user: { login: "hubot" },
        author_association: "MEMBER",
        submitted_at: "2026-12-02T00:00:00Z",
        state: "CHANGES_REQUESTED",
        body: "Please add a test.",
      }),
    );
    const { answering } = await read(net, { pull: true, review: 7 });
    assert.deepEqual(answering, {
      url: "review-7",
      author: "hubot",
      association: "MEMBER",
      created: "2026-12-02T00:00:00Z",
      state: "CHANGES_REQUESTED",
      body: "Please add a test.",
    });
  });

  it("is the comment in the code that the pager names, with its line and the start of its thread", async () => {
    const inCode = (id, extra) => ({
      html_url: `comment-${id}`,
      user: { login: "hubot" },
      author_association: "NONE",
      created_at: "2026-12-02T00:00:00Z",
      path: "a.mjs",
      line: 7,
      diff_hunk: "@@ -1 +7 @@\n+const a = 1;",
      body: `words ${id}`,
      ...extra,
    });
    const net = pullOf({})
      .on("GET", "/pulls/comments/9", () =>
        json(inCode(9, { line: null, original_line: 5, in_reply_to_id: 8 })),
      )
      .on("GET", "/pulls/comments/8", () => json(inCode(8)));
    const job = { pull: true, reviewComment: 9 };
    const { answering } = await read(net, job);
    assert.equal(answering.body, "words 9");
    assert.deepEqual([answering.path, answering.line], ["a.mjs", 5]);
    assert.match(answering.hunk, /const a = 1;$/);
    assert.equal(answering.inReplyTo.body, "words 8");
    assert.equal(answering.inReplyTo.line, 7);
    // The start of its thread was deleted, then the comment itself.
    net.on("GET", "/pulls/comments/8", () => json({}, 404));
    assert.equal((await read(net, job)).answering.inReplyTo, undefined);
    net.on("GET", "/pulls/comments/9", () =>
      json(inCode(9, { line: undefined })),
    );
    assert.equal((await read(net, job)).answering.line, null);
    net.on("GET", "/pulls/comments/9", () => json({}, 404));
    assert.equal((await read(net, job)).answering, undefined);
  });
});

describe("the cuts of a thread", () => {
  it("leave out the older half of each list, count it, and end when nothing is left", () => {
    const shown = {
      comments: [comment(0), comment(1), comment(2)],
      omitted: { comments: 10 },
      pull: {
        reviews: [comment(0), comment(1)],
        threads: [comment(0)],
        files: [{ patch: "p".repeat(300) }, { patch: "short" }],
      },
    };
    let written = 0;
    const cuts = threadCuts(shown, () => {
      written += 1;
      return true;
    });
    assert.deepEqual(
      cuts.map((each) => each.cut()),
      [true, true, true, true],
    );
    assert.deepEqual(bodies(shown.comments), ["comment 2"]);
    assert.deepEqual(bodies(shown.pull.reviews), ["comment 1"]);
    assert.deepEqual(shown.pull.threads, []);
    assert.deepEqual(shown.omitted, { comments: 12, reviews: 1, threads: 1 });
    assert.deepEqual(
      shown.pull.files.map(({ patch }) => patch.length),
      [151, 5],
    );
    assert.equal(written, 4);
    assert.equal(cuts[2].cut(), false);
    assert.equal(cuts[3].cut(), false);
    assert.equal(written, 4);
  });

  it("never end within a character of two units", () => {
    assert.equal(cut("ab🎉cd", 3), "ab…");
    assert.equal(cut("ab🎉cd", 4), "ab🎉…");
    assert.equal(cut("ab🎉", 4), "ab🎉");
    assert.equal(cut(null, 4), "");
  });
});

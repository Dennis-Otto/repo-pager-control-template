// What the job of a free text reads of the thing whose topic the text came from, on a
// simulated GitHub: the thread of a contribution with the comment that the message is
// about, the notes of a release, the logs of what fails, and never a word of a
// vulnerability report. The links that a pager has always sent are enough for it.
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { answerBody, schema, task } from "../pager/core.mjs";
import { GitHub } from "../pager/github.mjs";
import { prepare } from "../pager/prepare.mjs";
import { entriesOf, shownFor, threadOf } from "../pager/thing.mjs";
import { ITEM, json, Net, OWNER, REPO } from "./fake.mjs";

const PAGE = `https://github.com/${REPO}`;

/** A thing as the pager sends it with a text. */
function thing(kind, links, extra = {}) {
  return {
    id: ITEM,
    kind,
    repo: REPO,
    state: "done",
    links,
    text: "💬 New comment",
    ...extra,
  };
}

/** Prepare the job of a text in the topic of a thing. */
async function asked(net, item, more = {}) {
  const out = await mkdtemp(join(tmpdir(), "pager-"));
  const { job, outputs } = await prepare({
    eventName: "repository_dispatch",
    event: {
      action: "pager-text",
      client_payload: {
        text: "What can I answer?",
        message: 5,
        thing: item,
        ...more,
      },
    },
    owner: OWNER,
    api: new GitHub("ghs_test", net.fetch),
    out,
    read: async (name) => `the file ${name}`,
  });
  const names = (await readdir(out, { recursive: true })).sort();
  const file = (name) => readFile(join(out, name), "utf8");
  const value = async (name) => JSON.parse(await file(name));
  return { job, outputs, names, file, value };
}

const said = (id, body, extra = {}) => ({
  url: `${PAGE}/discussions/724#discussioncomment-${id}`,
  body,
  createdAt: "2026-12-22T22:27:46Z",
  authorAssociation: "NONE",
  author: { login: "octocat" },
  ...extra,
});

/** GitHub with a discussion, whose newest reply says thank you. */
function withDiscussion() {
  const discussion = {
    ...said(0, "How do I start?", { url: `${PAGE}/discussions/724` }),
    title: "Getting started",
    closed: false,
    category: { name: "Q&A" },
    comments: {
      totalCount: 1,
      nodes: [
        said(7, "Like this.", {
          author: { login: OWNER },
          replies: { nodes: [said(8, "Vielen Dank dafür!")] },
        }),
      ],
    },
  };
  return new Net().on("POST", "/graphql", (call) =>
    json({
      data: call.body.query.includes("discussion(number")
        ? { repository: { discussion } }
        : {},
    }),
  );
}

describe("a text in the topic of a contribution", () => {
  it("gets the discussion with the comment that the message is about, and the voice for a reply", async () => {
    const { job, outputs, value, file, names } = await asked(
      withDiscussion(),
      thing("contribution", [`${PAGE}/discussions/724#discussioncomment-8`], {
        number: 724,
        drafts: true,
      }),
    );
    const thread = await value("thread.json");
    assert.equal(thread.kind, "discussion");
    assert.equal(thread.comments[0].replies[0].body, "Vielen Dank dafür!");
    assert.equal(thread.answering.body, "Vielen Dank dafür!");
    assert.equal("unread" in (await value("item.json")), false);
    assert.ok(names.includes("voice.md"));
    assert.equal(outputs.repo, REPO);
    // The reply goes back to the thing: its id alone goes on to the next jobs.
    assert.equal(job.drafts, ITEM);
    assert.deepEqual(JSON.parse(outputs.job), {
      kind: "text",
      message: 5,
      drafts: ITEM,
      language: "en",
    });
    assert.ok("reply" in JSON.parse(outputs.schema).properties);
    const words = await file("task.md");
    assert.match(words, /write that reply in `reply`/);
    assert.match(words, /in the language in which that person wrote/);
    assert.match(words, /`data\/thread.json` holds it as GitHub shows it/);
  });

  it("gets the reply in the answer for a pager that takes no draft with it", async () => {
    const { job, outputs, file } = await asked(
      withDiscussion(),
      thing("contribution", [`${PAGE}/discussions/724`], { number: 724 }),
    );
    assert.equal(job.drafts, undefined);
    assert.equal("reply" in JSON.parse(outputs.schema).properties, false);
    assert.match(await file("task.md"), /write that reply out in `answer`/);
  });

  it("gets an issue with the comment that its link names", async () => {
    const comment = {
      html_url: `${PAGE}/issues/12#issuecomment-99`,
      user: { login: "octocat" },
      author_association: "NONE",
      created_at: "2026-12-22T00:00:00Z",
      body: "It still breaks.",
    };
    const net = new Net()
      .on("POST", "/graphql", () => json({ data: {} }))
      .on("GET", "/repos/monalisa/demo/issues/12", () =>
        json({
          html_url: `${PAGE}/issues/12`,
          title: "It breaks",
          comments: 0,
        }),
      )
      .on("GET", "/issues/12/comments?per_page=100", () => json([]))
      .on("GET", "/issues/comments/99", () => json(comment));
    const { value, outputs } = await asked(
      net,
      thing("contribution", [comment.html_url], { number: 12 }),
    );
    assert.equal((await value("thread.json")).answering.body, comment.body);
    assert.equal(outputs.repo, REPO);
  });

  it("says why GitHub shows nothing of it, and answers all the same", async () => {
    const { value, names, outputs, file } = await asked(
      new Net().on("POST", "/graphql", () => json({ data: {} })),
      thing("contribution", [`${PAGE}/issues/12`], { number: 12 }),
    );
    assert.equal(
      (await value("item.json")).unread,
      "it didn't come from GitHub: GitHub answered 404: Not Found",
    );
    assert.equal(names.includes("thread.json"), false);
    assert.equal(outputs.repo, "");
    assert.equal(outputs.error, "");
    // Without the thread, there is nobody to write to.
    assert.doesNotMatch(await file("task.md"), /asks for a reply/);
  });

  it("lets a broken network through", async () => {
    const net = new Net().on("GET", "/repos/monalisa/demo/issues/12", () => {
      throw new TypeError("fetch failed");
    });
    await assert.rejects(
      asked(net, thing("contribution", [`${PAGE}/issues/12`], { number: 12 })),
      TypeError,
    );
  });
});

describe("a text in the topic of another thing", () => {
  it("gets the notes of a release from its pull request, and the names of its files without their patches", async () => {
    const net = new Net()
      .on("POST", "/graphql", () => json({ data: {} }))
      .on("GET", "/issues/30", () =>
        json({ html_url: `${PAGE}/pull/30`, body: "### Features\n\n- One" }),
      )
      .on("GET", "/issues/30/comments?per_page=100", () => json([]))
      .on("GET", "/pulls/30", () => json({ changed_files: 1 }))
      .on("GET", "/pulls/30/files?per_page=100", () =>
        json([{ filename: "CHANGELOG.md", patch: "+ One" }]),
      );
    const { value, names, outputs } = await asked(
      net,
      thing("release", [`${PAGE}/pull/30`], { number: 30, version: "1.2.3" }),
    );
    const thread = await value("thread.json");
    assert.equal(thread.body, "### Features\n\n- One");
    assert.deepEqual(
      thread.pull.files.map(({ name, patch }) => ({ name, patch })),
      [{ name: "CHANGELOG.md", patch: "" }],
    );
    assert.equal(names.includes("voice.md"), false);
    assert.equal(outputs.repo, REPO);
  });

  it("gets the log of the check that stops a release beside its notes", async () => {
    const net = new Net()
      .on("POST", "/graphql", () => json({ data: {} }))
      .on("GET", "/issues/30", () =>
        json({ html_url: `${PAGE}/pull/30`, body: "- One" }),
      )
      .on("GET", "/issues/30/comments?per_page=100", () => json([]))
      .on("GET", "/pulls/30", () => json({ changed_files: 0 }))
      .on("GET", "/pulls/30/files?per_page=100", () => json([]))
      .on("GET", "/actions/jobs/51/logs", () => new Response("##[error]No"));
    const release = thing(
      "release",
      [`${PAGE}/pull/30`, `${PAGE}/actions/runs/5/job/51`],
      { number: 30, version: "1.2.3", state: "stopped" },
    );
    const { value, file, outputs } = await asked(net, release);
    assert.equal((await value("thread.json")).body, "- One");
    assert.equal((await value("failures.json"))[0].jobs[0].id, 51);
    assert.match(await file(join("logs", "1-51.txt")), /No/);
    assert.equal(outputs.repo, REPO);
  });

  it("hands what its pager takes on to the job that answers, which never gets the thing", async () => {
    const net = new Net().on("POST", "/graphql", () => json({ data: {} }));
    const path = ".github/workflows/ci.yml";
    const { outputs } = await asked(
      net,
      thing("workflow", [`${PAGE}/actions/runs/5`], { path, fixes: true }),
      { releases: true },
    );
    const job = JSON.parse(outputs.job);
    assert.equal("item" in job, false);
    const answered = (kind, more = {}) =>
      answerBody(
        job,
        {
          ask: "success",
          plan: JSON.stringify({
            answer: "I can.",
            proposal: { action: "fix", kind, repo: REPO, ...more },
          }),
        },
        OWNER,
      );
    assert.equal(answered("workflow", { path }).type, "proposal");
    assert.equal(answered("release").type, "proposal");
  });

  it("gets the logs of what fails, by the links of an alarm or a workflow", async () => {
    const net = new Net()
      .on("POST", "/graphql", () => json({ data: {} }))
      .on("GET", "/actions/jobs/51/logs", () => new Response("##[error]No"));
    const { value, file, outputs } = await asked(
      net,
      thing("alarm", [`${PAGE}/actions`, `${PAGE}/actions/runs/5/job/51`]),
    );
    const [entry] = await value("failures.json");
    assert.deepEqual(entry.jobs, [
      { id: 51, name: null, log: "logs/1-51.txt" },
    ]);
    assert.match(await file(join("logs", "1-51.txt")), /No/);
    assert.match(await file("task.md"), /`data\/failures.json` names what/);
    assert.equal(outputs.repo, REPO);
    // Where GitHub shows none of it, there is nothing to check out either.
    const hidden = await asked(
      new Net().on("POST", "/graphql", () => json({ data: {} })),
      thing("workflow", [`${PAGE}/actions/runs/5`], {
        path: ".github/workflows/ci.yml",
      }),
    );
    assert.match((await hidden.value("failures.json"))[0].unread, /404/);
    assert.equal(hidden.outputs.repo, "");
  });

  it("gets the repository of an alert, whose page GitHub shows to nobody but the owner", async () => {
    const links = [`${PAGE}/security`, `${PAGE}/security/code-scanning/3`];
    const net = new Net().on("POST", "/graphql", () => json({ data: {} }));
    const closed = await asked(net, thing("alert", links));
    assert.equal(closed.outputs.repo, "");
    assert.match((await closed.value("item.json")).unread, /but its owner/);
    net.on("GET", "/repos/monalisa/demo", () => json({}));
    const open = await asked(net, thing("alert", links));
    assert.equal(open.outputs.repo, REPO);
    assert.match((await open.value("item.json")).unread, /but its owner/);
  });

  it("never reads a vulnerability report, nor anything for a thing that isn't on GitHub", async () => {
    const net = new Net().on("POST", "/graphql", () => json({ data: {} }));
    const report = await asked(
      net,
      thing("advisory", [`${PAGE}/security/advisories/GHSA-4f6x-8m2c-jq7p`]),
    );
    assert.match((await report.value("item.json")).unread, /under embargo/);
    assert.equal(report.outputs.repo, "");
    const reminder = await asked(net, thing("reminder", []));
    assert.equal("unread" in (await reminder.value("item.json")), false);
    // The state of the repositories is all that either asked GitHub for.
    assert.deepEqual(
      net.calls.map((call) => call.url),
      ["https://api.github.com/graphql", "https://api.github.com/graphql"],
    );
  });
});

describe("the links of a thing", () => {
  const contribution = (link, number = 12) =>
    threadOf(thing("contribution", [link], { number }));

  it("name the thread, and the comment or the review that it is about", () => {
    assert.deepEqual(contribution(`${PAGE}/issues/12`), {
      repo: REPO,
      number: 12,
      pull: false,
    });
    for (const [anchor, field] of [
      ["issuecomment-5", "issueComment"],
      ["pullrequestreview-5", "review"],
      ["discussion_r5", "reviewComment"],
    ]) {
      const job = contribution(`${PAGE}/pull/12#${anchor}`);
      assert.equal(job.pull, true);
      assert.equal(job[field], 5);
    }
    assert.equal(contribution(`${PAGE}/discussions/12`).discussion, true);
  });

  it("name nothing of another repository, of another number or of another page", () => {
    for (const link of [
      "https://github.com/octocat/demo/issues/12",
      `${PAGE}/issues/13`,
      `${PAGE}/commit/12`,
      undefined,
    ]) {
      assert.equal(contribution(link), null);
    }
    assert.equal(threadOf(thing("alarm", [`${PAGE}/actions`])), null);
    assert.equal(entriesOf(thing("release", [`${PAGE}/pull/30`])), null);
    assert.deepEqual(
      entriesOf(
        thing("alarm", ["https://github.com/octocat/demo/actions/runs/5"]),
      ),
      [],
    );
  });

  it("find no comment that isn't among the newest, and keep the one that the thread names", () => {
    const item = thing("contribution", [`${PAGE}/issues/12#issuecomment-5`]);
    const thread = { comments: [{ url: "other", body: "x" }] };
    assert.equal(shownFor(item, thread).answering, undefined);
    const named = {
      comments: [{ url: item.links[0], body: "cut" }],
      answering: { body: "whole" },
    };
    assert.equal(shownFor(item, named).answering.body, "whole");
  });
});

describe("the schema of an answer with a reply", () => {
  it("has no single quote, and a task without the files of a thing says nothing of them", () => {
    assert.doesNotMatch(JSON.stringify(schema("text", 0, true)), /'/);
    const words = task({ kind: "text", language: "en" }, ["item.json"]);
    assert.doesNotMatch(words, /thread\.json|failures\.json|a reply/);
  });
});

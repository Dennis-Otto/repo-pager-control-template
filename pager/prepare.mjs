// The first job of a run: it reads the event, checks it, and collects what Claude
// reads into one folder, with the read-only token of the workflow. Claude's job
// gets that folder and the checkout of the repository, nothing else; it reaches
// no API of GitHub itself.
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import {
  LIMITS,
  limitsOf,
  PROMPT,
  Refusal,
  readJob,
  schema,
  task,
} from "./core.mjs";
import { GitHubError } from "./github.mjs";
import { dataOutputs, PACK, packOf, sizeOf } from "./pack.mjs";
import { entriesOf, shownFor, threadOf, unreadable } from "./thing.mjs";
import {
  checksOf,
  cut,
  halve,
  ROLLUP,
  THREAD,
  thread,
  threadCuts,
} from "./thread.mjs";

/**
 * The most of each text that Claude reads, in characters, as THREAD of
 * pager/thread.mjs says for a draft; of a log, its lines and the characters of each;
 * the most jobs whose logs it reads, and attempts of a run that the job looks through
 * for the one that failed.
 */
export const READ = {
  ...THREAD,
  log: 400,
  line: 1000,
  jobs: 5,
  attempts: 5,
};

const SNAPSHOT = `query($owner: String!, $pulls: String!, $issues: String!) {
  repositoryOwner(login: $owner) {
    repositories(first: 30, isArchived: false, privacy: PUBLIC, ownerAffiliations: OWNER, orderBy: {field: PUSHED_AT, direction: DESC}) {
      nodes {
        nameWithOwner
        latestRelease { tagName }
        defaultBranchRef {
          name
          target {
            ... on Commit { ${ROLLUP} }
          }
        }
      }
    }
  }
  pulls: search(query: $pulls, type: ISSUE, first: 50) {
    nodes {
      ... on PullRequest {
        number title url isDraft headRefName
        author { login }
        repository { nameWithOwner }
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
      }
    }
  }
  issues: search(query: $issues, type: ISSUE, first: 50) {
    nodes {
      ... on Issue {
        number title url
        author { login }
        repository { nameWithOwner }
        labels(first: 5) { nodes { name } }
      }
    }
  }
}`;

/** The state of the owner's repositories, open pull requests and open issues. */
export async function snapshot(api, owner) {
  const scope = `user:${owner} is:open archived:false sort:updated-desc`;
  const data = await api.graphql(SNAPSHOT, {
    owner,
    pulls: `${scope} is:pr`,
    issues: `${scope} is:issue`,
  });
  const repositories = (data?.repositoryOwner?.repositories?.nodes ?? []).map(
    (node) => ({
      repo: node.nameWithOwner,
      branch: node.defaultBranchRef?.name ?? null,
      ...checksOf(node.defaultBranchRef?.target?.statusCheckRollup),
      release: node.latestRelease?.tagName ?? null,
    }),
  );
  const pulls = (data?.pulls?.nodes ?? [])
    .filter((node) => node?.number !== undefined)
    .map((node) => ({
      repo: node.repository?.nameWithOwner,
      number: node.number,
      title: node.title,
      url: node.url,
      author: node.author?.login ?? null,
      draft: node.isDraft,
      branch: node.headRefName,
      checks:
        node.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state ?? null,
    }));
  const issues = (data?.issues?.nodes ?? [])
    .filter((node) => node?.number !== undefined)
    .map((node) => ({
      repo: node.repository?.nameWithOwner,
      number: node.number,
      title: node.title,
      url: node.url,
      author: node.author?.login ?? null,
      labels: (node.labels?.nodes ?? []).map((label) => label.name),
    }));
  return { repositories, pulls, issues };
}

/** A line of a log as Claude reads it: without its time and its colors, and not too long. */
function plain(line) {
  const text = line
    .replace(/^﻿/, "")
    .replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, "")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: the colors of a log start with ESC.
    .replace(/\u001b\[[\d;]*m/g, "");
  return text.length > READ.line ? `${text.slice(0, READ.line)}…` : text;
}

/**
 * A line of the report that Harden-Runner writes after the job: hundreds of them,
 * each domain resolved and each endpoint called, which say nothing about why the
 * job failed.
 */
const REPORT = /domain resolved:|endpoint called /;

/** The lines of a log, without the times, the colors and the report of Harden-Runner. */
function linesOf(log) {
  const lines = [];
  let report = false;
  for (const raw of log.split(/\r?\n/)) {
    const line = plain(raw);
    if (line.startsWith("[harden-runner] post-step")) {
      report = true;
    } else if (
      line === "Post job cleanup." ||
      line.startsWith("Cleaning up orphan processes")
    ) {
      report = false;
    }
    if (!report && !REPORT.test(line)) {
      lines.push(line);
    }
  }
  return lines;
}

/** The first line of a step in the log of a job, and that of an error. */
const STEP = "##[group]Run ";
const ERROR = "##[error]";

/**
 * The most lines of the command of a failed step, of those after an error, and the
 * most errors of a step whose lines around them the excerpt reads, besides its last.
 */
const COMMAND = 20;
const AFTER = 5;
const ERRORS = 20;

/** The kept lines of a log, in their order, with … where lines are left out. */
function shown(lines, keep) {
  const kept = [...keep].sort((a, b) => a - b);
  const out = [];
  let last = -1;
  for (const index of kept) {
    if (index > last + 1) {
      out.push("…");
    }
    out.push(lines[index]);
    last = index;
  }
  if (last < lines.length - 1) {
    out.push("…");
  }
  return out;
}

/**
 * The steps of a log that hold an error, in one pass over its lines: where each
 * starts (-1 for lines before the first step), the end of its command, where the
 * next step starts, and its errors.
 */
function failedSteps(lines) {
  const steps = [];
  let step = { start: -1, header: -1, errors: [] };
  const close = (next) => {
    if (step.errors.length > 0) {
      steps.push({ ...step, next });
    }
  };
  lines.forEach((line, index) => {
    if (line.startsWith(STEP)) {
      close(index);
      step = { start: index, header: -1, errors: [] };
    } else if (line.startsWith(ERROR)) {
      step.errors.push(index);
    } else if (line === "##[endgroup]" && step.header < 0) {
      step.header = index;
    }
  });
  close(lines.length);
  return steps;
}

/** Where the output of a step starts for an error: after its command, its shell and its env. */
function bodyOf({ start, header }, at) {
  return start >= 0 && header >= 0 && header < at ? header + 1 : start + 1;
}

/**
 * The part of the log of a job that says why it failed, in at most max lines. Each
 * step with an error gets its share first: its last `##[error]` and its command;
 * then its first errors, ERRORS at most, and the lines before them and before its
 * last, the nearest first, with a few after each; so that a step of hundreds of
 * annotations leaves room for the step that really failed after it. Without the
 * times, the colors and the report of Harden-Runner at the end, whose noise is all
 * that the end of such a log shows. A log without an error keeps its end.
 */
export function excerpt(log, max = READ.log) {
  const lines = linesOf(log);
  const steps = failedSteps(lines);
  if (steps.length === 0) {
    return lines.slice(-max).join("\n");
  }
  const keep = new Set();
  const added = [];
  const take = (index) => {
    if (keep.size === max || keep.has(index)) {
      return false;
    }
    keep.add(index);
    added.push(index);
    return true;
  };
  for (const { errors } of steps) {
    take(errors.at(-1));
  }
  for (const step of steps) {
    const end = Math.min(
      bodyOf(step, step.errors.at(-1)),
      step.start + COMMAND,
    );
    for (let index = Math.max(step.start, 0); index < end; index += 1) {
      take(index);
    }
  }
  // The errors whose lines around them the excerpt reads: the first of each step,
  // then the second of each, and so on, and its last.
  const anchors = steps.map((step) => ({ step, at: [] }));
  for (let rank = 0; rank < ERRORS; rank += 1) {
    for (const { step, at } of anchors) {
      if (rank < step.errors.length - 1) {
        take(step.errors[rank]);
        at.push(step.errors[rank]);
      }
    }
  }
  const around = anchors.flatMap(({ step, at }) =>
    [...at, step.errors.at(-1)].map((each) => ({
      at: each,
      body: bodyOf(step, each),
      next: step.next,
    })),
  );
  // The lines around them, one at a time, the nearest first, until a round adds
  // none: then every step is read back to its command.
  let more = true;
  for (let distance = 1; more && keep.size < max; distance += 1) {
    more = false;
    for (const { at, body, next } of around) {
      if (at - distance >= body && take(at - distance)) {
        more = true;
      }
      if (distance <= AFTER && at + distance < next && take(at + distance)) {
        more = true;
      }
    }
  }
  // The … between the parts count as lines too.
  let out = shown(lines, keep);
  while (out.length > max) {
    keep.delete(added.pop());
    out = shown(lines, keep);
  }
  return out.join("\n");
}

const JOB_FAILED = new Set(["failure", "timed_out", "startup_failure"]);

/** Whether a value is a positive whole number, such as the id of a run. */
function positive(value) {
  return Number.isSafeInteger(value) && value > 0;
}

/**
 * The run and the attempt that an issue of the bot-health bot names in its marker,
 * such as `<!-- bot-health {"attempt": 2, "run": 41995567564, …} -->`, or null for
 * another issue.
 */
export function healthRun(body) {
  const marker = /<!--\s*bot-health\s+(\{[^\n]*?\})\s*-->/.exec(
    String(body ?? ""),
  );
  let value;
  try {
    value = JSON.parse(marker?.[1] ?? "null");
  } catch {
    return null;
  }
  if (!positive(value?.run)) {
    return null;
  }
  return positive(value.attempt)
    ? { run: value.run, attempt: value.attempt }
    : { run: value.run };
}

/** The most jobs of an attempt that GitHub gives on one page. */
const PAGE = 100;

/** The jobs of one attempt of a run, those of its further pages too. */
async function jobsOfAttempt(api, repo, run, attempt) {
  const path = `/repos/${repo}/actions/runs/${run}/attempts/${attempt}/jobs?per_page=${PAGE}`;
  const jobs = [];
  let found;
  let page = 1;
  do {
    const answer = await api.get(page === 1 ? path : `${path}&page=${page}`);
    found = answer.jobs ?? [];
    jobs.push(...found);
    page += 1;
  } while (found.length === PAGE);
  return jobs;
}

/** What Claude reads of a job that GitHub cancelled, in `note`. */
const CANCELLED =
  "GitHub cancelled this job, at its time limit, by hand or for a newer run: its log ends where it stopped";

/** How long a job ran, in milliseconds. */
function ranFor(job) {
  return Date.parse(job.completed_at) - Date.parse(job.started_at);
}

/**
 * The attempt of a run that failed, and its failed jobs: the attempt named, or else
 * the newest of the last READ.attempts with a failed job. The jobs of a run without
 * an attempt are those of its newest, which may be a rerun that still runs, so the
 * job always names the attempt. The newest attempt and its state go along: one
 * that runs or passed says that the failure is being retried or passed on retry.
 *
 * GitHub calls a job that it stopped at its time limit cancelled, not timed out, and
 * the bot-health bot and the pager take a run of such a job for a failure: so without
 * a failed job in any attempt, the cancelled ones of the newest that has some are it,
 * the one that ran the longest first.
 */
async function runOf(api, repo, id, named) {
  const run = await api.get(`/repos/${repo}/actions/runs/${id}`);
  const newest = positive(run.run_attempt) ? run.run_attempt : 1;
  const latest = {
    attempt: newest,
    status: run.status ?? null,
    conclusion: run.conclusion ?? null,
  };
  const tries =
    named === undefined
      ? Array.from(
          { length: Math.min(newest, READ.attempts) },
          (_, index) => newest - index,
        )
      : [named];
  let stopped = { run: { id, attempt: null, latest }, jobs: [] };
  for (const attempt of tries) {
    const jobs = await jobsOfAttempt(api, repo, id, attempt);
    const failed = jobs
      .filter((job) => JOB_FAILED.has(job.conclusion))
      .map((job) => ({ id: job.id, name: job.name ?? null }));
    if (failed.length > 0) {
      return { run: { id, attempt, latest }, jobs: failed };
    }
    const cancelled = jobs.filter((job) => job.conclusion === "cancelled");
    if (cancelled.length > 0 && stopped.jobs.length === 0) {
      stopped = {
        run: { id, attempt, latest },
        jobs: cancelled
          .sort((a, b) => ranFor(b) - ranFor(a))
          .map((job) => ({
            id: job.id,
            name: job.name ?? null,
            note: CANCELLED,
          })),
      };
    }
  }
  return stopped;
}

/**
 * The jobs that an entry of the fix points to: those of a run, of the attempt that
 * failed, one of its jobs, a check, or those of the run that an issue of the
 * bot-health bot names. Returns the run as well, where there is one.
 */
async function jobsOf(api, repo, url, details) {
  const issue = /\/issues\/(\d+)$/.exec(url);
  if (issue !== null) {
    const found = await api.get(`/repos/${repo}/issues/${issue[1]}`);
    details.issue = { title: found.title, body: cut(found.body, READ.body) };
    const health = healthRun(found.body);
    return health === null
      ? { jobs: null }
      : runOf(api, repo, health.run, health.attempt);
  }
  const run =
    /\/actions\/runs\/(\d+)(?:\/attempts\/(\d+))?(?:\/job\/(\d+))?/.exec(url);
  if (run?.[3] !== undefined) {
    return { jobs: [{ id: Number(run[3]), name: null }] };
  }
  if (run !== null) {
    const attempt = run[2] === undefined ? undefined : Number(run[2]);
    return runOf(api, repo, Number(run[1]), attempt);
  }
  const check = /\/runs\/(\d+)(?:$|[?#])/.exec(url);
  return { jobs: check === null ? [] : [{ id: Number(check[1]), name: null }] };
}

/**
 * What fails, entry by entry: the part of the log of each failed job that says why,
 * of READ.jobs at most, the attempt of its run that failed with the state of the
 * newest, and the text of an issue of the bot-health bot with the logs of the run
 * that it names. What can't be read says why in `unread`, with the status of
 * GitHub: that of the entry, or that of a job whose log is missing. What GitHub
 * doesn't show the token of the workflow, such as code-scanning alerts, stays its
 * label and address. `full` keeps each whole log, from which the job prepare cuts
 * a shorter part when the data doesn't fit its pack.
 */
export async function failures(api, job) {
  const entries = [];
  const logs = {};
  const full = {};
  for (const entry of job.entries) {
    const details = { label: entry.label, url: entry.url };
    entries.push(details);
    let found;
    try {
      found = await jobsOf(api, job.repo, entry.url, details);
    } catch (error) {
      if (!(error instanceof GitHubError)) {
        throw error;
      }
      details.unread = error.message;
      continue;
    }
    if (found.run !== undefined) {
      details.run = found.run;
    }
    // An issue of another bot is its text alone.
    if (found.jobs === null) {
      continue;
    }
    details.jobs = [];
    for (const each of found.jobs) {
      const read = { ...each };
      details.jobs.push(read);
      if (Object.keys(logs).length === READ.jobs) {
        read.unread = `the job reads the logs of ${READ.jobs} jobs at most`;
        continue;
      }
      try {
        const log = await api.text(
          `/repos/${job.repo}/actions/jobs/${each.id}/logs`,
        );
        read.log = `logs/${Object.keys(logs).length + 1}-${each.id}.txt`;
        logs[read.log] = excerpt(log);
        full[read.log] = log;
      } catch (error) {
        if (!(error instanceof GitHubError)) {
          throw error;
        }
        read.unread = error.message;
      }
    }
  }
  return { entries, logs, full };
}

/**
 * The end of the title of a run that started by itself, which `run-name` of
 * pager.yml writes and PAGER_DAILY_RUNS counts: the two must say the same.
 */
export const BY_ITSELF = " (by itself)";
const WORKFLOW = "pager.yml";

/**
 * Whether a job started without a press of the owner: a translation, which the
 * pager asks for with each release, and the draft of a discussion, which it asks
 * for with each discussion or comment of someone else. The pager doesn't tell a
 * press of ✍️ Draft a reply on a discussion apart, so that counts too.
 */
export function byItself(job) {
  return (
    job.kind === "translate" ||
    (job.kind === "draft" && job.discussion === true)
  );
}

/**
 * The runs of today, in UTC, that started by themselves before this one, up to
 * limit. A run created after this one doesn't count: when several start within
 * seconds, the first ones run and only those beyond the limit are held.
 */
async function runsOfToday(api, { repository, run, now, limit }) {
  const day = new Date(now()).toISOString().slice(0, 10);
  const created = encodeURIComponent(`>=${day}T00:00:00Z`);
  let count = 0;
  for (let page = 1; ; page += 1) {
    const found = await api.get(
      `/repos/${repository}/actions/workflows/${WORKFLOW}/runs?event=repository_dispatch&created=${created}&per_page=${PAGE}&page=${page}`,
    );
    const runs = found?.workflow_runs ?? [];
    count += runs.filter(
      (other) =>
        Number(other.id) < Number(run) &&
        String(other.display_title ?? "").endsWith(BY_ITSELF),
    ).length;
    if (count >= limit || runs.length < PAGE) {
      return count;
    }
  }
}

/**
 * Why Claude doesn't run for this job, or "" when it does: PAGER_PAUSED with any
 * value holds every job, and PAGER_DAILY_RUNS the jobs that start by themselves
 * once today's are spent. The answer of the run then says why, so the pager brings
 * the button of a thing back at once. A press of the owner never counts.
 */
export async function held(job, api, { paused, daily, ...today }) {
  if (paused) {
    return "the jobs of the pager are paused by PAGER_PAUSED; delete the variable to start them again";
  }
  if (daily === "" || !byItself(job)) {
    return "";
  }
  if (!/^\d+$/.test(daily)) {
    return `PAGER_DAILY_RUNS isn't a whole number from 0 but ${daily.slice(0, 40)}, so no job that starts by itself runs`;
  }
  const limit = Number(daily);
  let count;
  try {
    count = await runsOfToday(api, { ...today, limit });
  } catch (failure) {
    if (!(failure instanceof GitHubError)) {
      throw failure;
    }
    return `today's runs of the pager didn't come from GitHub, so PAGER_DAILY_RUNS can't be kept: ${failure.message}`;
  }
  return count < limit
    ? ""
    : `today's runs that start by themselves, drafts of discussions and translations, reached PAGER_DAILY_RUNS, ${limit}; the count starts again at 00:00 UTC`;
}

/** The folders of the data of a job, which are there even when empty. */
const FOLDERS = ["logs"];

/**
 * The cuts of a fix: the part of each log, in half the lines, read again from the
 * whole log so that its errors stay; then the texts of the issues of bots.
 */
function fixCuts(found, files, write) {
  let lines = READ.log;
  const issues = found.entries.flatMap((entry) =>
    entry.issue === undefined ? [] : [entry.issue],
  );
  return [
    {
      size: () =>
        Object.keys(found.full).reduce(
          (sum, name) => sum + files[name].length,
          0,
        ),
      cut: () => {
        if (lines === 1) {
          return false;
        }
        lines = Math.floor(lines / 2);
        for (const [name, log] of Object.entries(found.full)) {
          files[name] = excerpt(log, lines);
        }
        return true;
      },
    },
    {
      size: () => JSON.stringify(issues.map((issue) => issue.body)).length,
      cut: () => halve(issues, "body") && write(),
    },
  ];
}

/** A thread in the files of a job, and the cuts that make it smaller. */
function threadFile(shown, files) {
  const write = () => {
    files["thread.json"] = JSON.stringify(shown, null, 1);
    return true;
  };
  write();
  return threadCuts(shown, write);
}

/** What fails in the files of a job, with its logs, and the cuts that make it smaller. */
function failuresFile(found, files) {
  const write = () => {
    files["failures.json"] = JSON.stringify(found.entries, null, 1);
    return true;
  };
  write();
  Object.assign(files, found.logs);
  return fixCuts(found, files, write);
}

/**
 * What GitHub shows of the thing whose topic a text came from, in the files of the
 * job: the thread of a contribution, a release or pictures, or what fails with its
 * logs. An answer without it is still an answer, so what GitHub doesn't show says why
 * in `unread` of the thing. Returns the cuts of those files, and the repository to
 * check out, which is there only once GitHub showed the job something of it.
 */
async function thingFiles(api, item, files) {
  const thing = { ...item };
  const shown = { cuts: [], repo: "" };
  const why = unreadable(item.kind);
  const named = threadOf(item);
  const entries = entriesOf(item);
  if (why !== undefined) {
    thing.unread = why;
  }
  try {
    if (named !== null) {
      const read = shownFor(item, await thread(api, named));
      shown.cuts = threadFile(read, files);
      shown.repo = item.repo;
    }
    if (entries !== null) {
      // Those of a release come beside its notes, once a check stops it.
      const found = await failures(api, { repo: item.repo, entries });
      shown.cuts.push(...failuresFile(found, files));
      if (found.entries.some((entry) => entry.unread === undefined)) {
        shown.repo = item.repo;
      }
    } else if (item.kind === "alert") {
      // The message names the file of an alert, which its repository shows.
      await api.get(`/repos/${item.repo}`);
      shown.repo = item.repo;
    }
  } catch (failure) {
    if (!(failure instanceof GitHubError)) {
      throw failure;
    }
    thing.unread ??= `it didn't come from GitHub: ${failure.message}`;
  }
  files["item.json"] = JSON.stringify(thing, null, 1);
  return shown;
}

/**
 * Collect what Claude reads for a job, and why it can't run without it, if so, with
 * the cuts that make it smaller when it doesn't fit its pack, and the repository of
 * the thing of a text, to check out.
 */
async function collect(job, { api, owner, read }) {
  const files = {};
  let error = "";
  let cuts = [];
  let repo = "";
  if (job.kind === "text") {
    files["text.txt"] = job.text;
    if (job.reply !== "") {
      files["reply.txt"] = job.reply;
    }
    // The thing whose topic the text came from, from a Worker with topics.
    if (job.item !== undefined) {
      ({ cuts, repo } = await thingFiles(api, job.item, files));
      // The answer may be a reply to someone, in the maintainer's voice.
      if (job.item.kind === "contribution") {
        files["voice.md"] = await read("voice.md");
      }
    }
    // An answer without the state of the repositories is still an answer.
    files["github.json"] = JSON.stringify(
      await snapshot(api, owner).catch((failure) => {
        if (!(failure instanceof GitHubError)) {
          throw failure;
        }
        return { unread: failure.message };
      }),
      null,
      1,
    );
  } else if (job.kind === "draft") {
    // A draft without its thread is none: the pager hears why, and brings back
    // its button, instead of waiting for an answer that never comes.
    try {
      cuts = threadFile(await thread(api, job), files);
    } catch (failure) {
      if (!(failure instanceof GitHubError)) {
        throw failure;
      }
      error = `the thread didn't come from GitHub: ${failure.message}`;
    }
    files["voice.md"] = await read("voice.md");
  } else if (job.kind === "fix") {
    cuts = failuresFile(await failures(api, job), files);
  }
  return { files, error, cuts, repo };
}

/**
 * The pack of the data of a job within `room` characters: while it is larger, the
 * cut of the largest part that still cuts makes it smaller, and it is packed anew.
 * Returns the pack, or null when every cut is spent and it is still too large.
 */
export function fit(files, cuts, room) {
  for (;;) {
    const pack = packOf(files, FOLDERS);
    if (pack.text.length <= room) {
      return pack;
    }
    const sorted = [...cuts].sort((a, b) => b.size() - a.size());
    if (!sorted.some((each) => each.cut())) {
      return null;
    }
  }
}

/**
 * Prepare a job: check its event, collect its data into out and return the job and
 * the outputs of the step, which name the limits and the schema of its kind. With
 * hold, the job keeps PAGER_PAUSED and PAGER_DAILY_RUNS: a job that they hold
 * collects nothing, and its error says why. Tuning holds PAGER_MODEL and
 * PAGER_LIMITS, as limitsOf of pager/core.mjs reads them: one that doesn't check
 * out holds the job in the same way, and `settings` of the result names it, for an
 * error of the run as well. The outputs hand on the data packed, all of them within
 * `budget` bytes as GitHub counts them; a job whose data no cut makes fit doesn't
 * run Claude, and its error says why.
 */
export async function prepare({
  eventName,
  event,
  owner,
  api,
  out,
  read,
  workflows = false,
  hold,
  tuning = {},
  budget = PACK.outputs,
}) {
  const job = readJob(eventName, event, owner);
  let limits = LIMITS;
  let settings = "";
  try {
    limits = limitsOf(tuning);
  } catch (refusal) {
    if (!(refusal instanceof Refusal)) {
      throw refusal;
    }
    settings = refusal.message;
  }
  let why = settings;
  if (why === "" && hold !== undefined) {
    why = await held(job, api, hold);
  }
  const collected =
    why === ""
      ? await collect(job, { api, owner, read })
      : { files: {}, error: why, cuts: [], repo: "" };
  const { files, cuts } = collected;
  let { error } = collected;
  // A translation has no tool to read a file with: its task holds its notes, between
  // lines that no note can hold, and is its prompt; data/task.md keeps it for the
  // maintainer, who may look at what Claude got.
  const data = `notes-${randomBytes(8).toString("hex")}`;
  files["task.md"] = task(job, Object.keys(files).sort(), data, workflows);
  files["rules.md"] = await read("rules.md");
  // The outputs name the job for the jobs after this one. The thing of a text is
  // data for Claude alone, but its id, to which a reply that comes with the answer
  // goes back (drafts); the item of a draft, a fix or a translation is the thing that
  // its answer goes back to, so it stays. A translation reads no checkout: its notes
  // are all that it needs.
  const { text: _text, reply: _reply, item, ...rest } = job;
  const named = job.kind === "text" ? rest : { ...rest, item };
  const translates = job.kind === "translate";
  const outputs = {
    job: JSON.stringify(named),
    kind: job.kind,
    repo: translates ? "" : (job.repo ?? collected.repo),
    ...limits[job.kind],
    schema: JSON.stringify(
      schema(job.kind, job.lines?.length, job.drafts !== undefined),
    ),
    prompt: translates ? files["task.md"] : PROMPT,
    error,
  };
  // The data reaches the job of Claude in the outputs, packed, within what the
  // other outputs leave of the budget, an error of TOO_LARGE counted besides.
  const others = sizeOf({
    ...outputs,
    error: `${error}${TOO_LARGE}`,
    ...dataOutputs({ text: "", sha256: "0".repeat(64) }),
  });
  const room = Math.min(
    PACK.data * PACK.chunk,
    Math.floor((budget - others) / 2),
  );
  let pack = fit(files, cuts, room);
  if (pack === null) {
    pack = packOf({}, FOLDERS);
    error = TOO_LARGE;
  }
  // The folder that the maintainer may look at holds what Claude gets.
  await mkdir(join(out, "logs"), { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(out, name), content);
  }
  return {
    job,
    settings,
    outputs: { ...outputs, error, ...dataOutputs(pack) },
  };
}

/** Why a job whose data no cut makes fit its pack doesn't run. */
const TOO_LARGE =
  "the data of the job is too large to hand over to Claude, even with its older comments, its patches and its logs cut";

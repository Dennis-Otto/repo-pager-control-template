// What the documentation shows, against what it shows it of: the words of each diagram
// against its two pictures, which Docker draws and nobody draws by himself, and in the
// template, whose README is the guide of every copy, the alt of the diagram, the table
// of the costs and the sample of the settings.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import { LIMITS } from "../pager/core.mjs";
import { SETTINGS } from "../pager/template.mjs";
import { IN_TEMPLATE, ROOT } from "./where.mjs";

const SOURCES = "docs/diagrams";
const PICTURES = "docs/images/diagrams";

const read = (path) => readFileSync(join(ROOT, path), "utf8");

/** The title and the description of a diagram, and the words of its boxes and arrows. */
function wordsOf(source) {
  const after = (key) =>
    new RegExp(`^\\s*${key}: (.+)$`, "m").exec(source)?.[1] ?? "";
  const labels = [
    ...source.matchAll(/\["`?([^"]+?)`?"\]/g),
    ...source.matchAll(/-- "([^"]+)" -->|-\. "([^"]+)" \.->/g),
  ].map(([, box, dotted]) => (box ?? dotted).replaceAll("**", ""));
  return { title: after("accTitle"), description: after("accDescr"), labels };
}

/** The text of a picture without its spaces, since a label breaks into lines there. */
function textOf(svg) {
  const named = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
  return svg
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:lt|gt|quot|#39);/g, (sign) => named[sign])
    .replaceAll("&amp;", "&")
    .replace(/\s/g, "");
}

describe("the pictures of the diagrams", () => {
  const names = readdirSync(join(ROOT, SOURCES))
    .filter((name) => name.endsWith(".mmd"))
    .map((name) => name.slice(0, -".mmd".length));

  it("say what their sources say", () => {
    assert.ok(names.length > 0);
    for (const name of names) {
      const source = `${SOURCES}/${name}.mmd`;
      const { title, description, labels } = wordsOf(read(source));
      // A copy may draw a diagram of its own in another way.
      assert.ok(labels.length > 0 || !IN_TEMPLATE, `${source} has no labels`);
      for (const picture of [`${name}.svg`, `${name}.dark.svg`]) {
        const text = textOf(read(`${PICTURES}/${picture}`));
        assert.deepEqual(
          [title, description, ...labels].filter(
            (words) => !text.includes(words.replace(/\s/g, "")),
          ),
          [],
          `${PICTURES}/${picture} is older than ${source}: bash scripts/diagrams.sh draws it anew`,
        );
      }
    }
  });
});

// A copy has a README of its own.
describe("the README of the template", {
  skip: !IN_TEMPLATE && "a control repository has a README of its own",
}, () => {
  const readme = read("README.md");

  it("gives each diagram the title and the description of its source as its alt", () => {
    const shown = [
      ...readme.matchAll(
        /<img src="docs\/images\/diagrams\/([\w-]+)\.svg" alt="([^"]*)">/g,
      ),
    ];
    assert.ok(shown.length > 0);
    for (const [, name, alt] of shown) {
      const { title, description } = wordsOf(read(`${SOURCES}/${name}.mmd`));
      assert.equal(alt, `${title}: ${description}`);
    }
  });

  it("names the model, the effort, the tools, the turns and the budget of each kind of job", () => {
    const models = {
      "claude-opus-5-5": "Opus 5.5",
      "claude-sonnet-5-5": "Sonnet 5.5",
    };
    const jobs = {
      text: "Free text",
      draft: "Draft",
      fix: "Fix",
      translate: "Translation",
    };
    for (const [kind, limits] of Object.entries(LIMITS)) {
      const row = [
        jobs[kind],
        models[limits.model],
        limits.effort === "xhigh" ? "extra high (`xhigh`)" : limits.effort,
        limits.tools.replaceAll(",", ", ") || "none",
        limits.turns === "" ? "no limit" : limits.turns,
        limits.budget,
      ].join(" | ");
      assert.ok(
        readme.includes(`\n| ${row} |\n`),
        `the README has no row ${row}`,
      );
    }
  });

  it("shows the settings as the template has them", () => {
    const [, sample] = /```json\n(\{\n {2}"template"[\s\S]*?\n\})\n```/.exec(
      readme,
    );
    assert.deepEqual(JSON.parse(sample), JSON.parse(read(SETTINGS)));
  });
});

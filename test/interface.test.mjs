// The interface document's examples are what the server answers, not what someone remembers it
// answering: a script writes them from the worked example and this holds the committed file to
// the script. CI checks the committed copy and never writes it.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { render, EXAMPLES } from "../scripts/interface.mjs";
import { TOOLS } from "../lib/tools.mjs";
import { SHAPES } from "../lib/schemas.mjs";
import { CODES } from "../lib/errors.mjs";

const file = new URL("../docs/INTERFACE.md", import.meta.url);
const text = fs.readFileSync(file, "utf8");

test("the committed examples are what the server answers; run `npm run interface` when they differ", async () => {
  assert.equal(await render(text), text);
});

test("every tool has a section with an example, and every error code a row", () => {
  for (const t of TOOLS) {
    assert.ok(text.includes(`### \`${t.name}\`\n`), `${t.name} has no section`);
    assert.ok(`\`${t.name}\`` in EXAMPLES, `${t.name} has no example call`);
  }
  for (const code of CODES) assert.ok(text.includes(`| \`${code}\` |`), `${code} has no row`);
});

test("an example is a real call: its answer is never an empty object", async () => {
  const blocks = [...(await render(text)).matchAll(/```json\n([\s\S]*?)\n```/g)].map((m) => JSON.parse(m[1]));
  assert.equal(blocks.length, Object.keys(EXAMPLES).length);
  for (const b of blocks) assert.ok(Object.keys(b.answer).length > 1, JSON.stringify(b.arguments));
});

// The sentence a client reads its enum from names every shape the server takes, in the server's
// own order; the script fills only the fences, so the sentence is held here.
// The file a flow's picture carries is named for what it is once, and the owner of the mark is
// credited once, as the notation's owner asks; no text claims more of the file than that.
test("the document says once what a flow's file is, and credits the mark once", () => {
  const once = (words) => text.split(words).length - 1;
  assert.equal(once("a BPMN™ 2.0 file"), 1);
  assert.equal(once("BPMN and Business Process Model and Notation are either registered trademarks or trademarks of Object Management Group, Inc. in the United States and/or other countries."), 1);
  for (const word of ["compliant", "conformant", "certified"]) assert.ok(!text.includes(word), word);
  for (const line of text.split("\n").filter((l) => l.startsWith("#"))) assert.ok(!/BPMN/.test(line), line);
});

test("the diagram paragraph names every shape", () => {
  const list = SHAPES.map((x) => `\`${x}\``);
  assert.ok(text.includes(`\`shape\` is ${list.slice(0, -1).join(", ")} or ${list.at(-1)}.`), "the shape sentence lists every value of SHAPES");
  // The refusal paragraph names the shapes a cap or an empty picture refuses: every shape but the
  // neighborhood can be too large, and every one that can draw nothing can be empty.
  assert.ok(text.includes("A concepts, process, schema, context, aggregate, flow, lifecycle, organization, system, holds, usecase, scenario, requirements or steps diagram that would hold more is refused"), "the too-large sentence names every shape but neighborhood");
  assert.ok(text.includes("a concepts, process, schema, aggregate, flow, lifecycle, organization, holds, scenario, requirements or steps diagram with nothing to draw"), "the empty sentence names every shape that can be empty");
  assert.ok(text.includes("a steps diagram its steps and gateways, its parties not counted"), "the steps diagram says what its fifty count");
  // The refusal table names every reason a picture is refused for, and says the two a flow brought are additions.
  assert.ok(text.includes("| `cannot_draw` | a diagram would draw nothing or more than it holds, a flow's path cannot be followed, or no flow realizes the phase or process named | `shape`, `reason`: `too_large`, `empty`, `unreadable` or `unrealized`, `nodes`, `limit` |"), "the cannot_draw row names the four reasons");
  assert.ok(text.includes("`unreadable` and `unrealized` are additions to the values of `reason`"), "the two new reasons are said to be additions");
  assert.ok(text.includes("`usecase` and `scenario` are refused with `unknown_type` on an instance without the requirements pack and with `invalid_argument` on `id` for an id that is no use case; `requirements` the same for an id that is no feature, product, use case or requirement"), "the refusal sentence of the three shapes");
});

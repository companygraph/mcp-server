// Writes the examples of docs/INTERFACE.md from what the server answers over the worked example.
// Under each heading named below, the first `json` fence is replaced with the call and its
// answer; the prose around it is a person's and is never touched. An example is abbreviated by
// one rule, stated in the document: an array keeps its first two entries, a string its first 200
// characters, and `model` shows placeholder versions so that a parser re-pin is not a change to
// the document. Run by `npm run interface`; test/interface.test.mjs holds the file to it.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createServer } from "../lib/server.mjs";
import { exampleSnapshot, withOwnedNameTwice, withContexts, CONTEXT_ID, idAt } from "../test/helpers.mjs";

// The worked example, and each entity an example names, by where its page sits: the id a call
// passes is the one the example's page carries, read off the snapshot as a client reads it off
// an answer.
const example = exampleSnapshot();
const DDD = idAt(example, "skills/domain-driven-design");

// Heading text → the call shown under it. `ambiguous` runs on the fixture in which two owners
// each hold one title, which the worked example does not. The pictures of a context run on
// the pack instance built for them, since the worked example takes the organization, landscape and requirements packs.
export const EXAMPLES = {
  "`list_types`": { name: "list_types", arguments: {} },
  "`describe_schema`": { name: "describe_schema", arguments: { type: "skill" } },
  "`describe_relations`": { name: "describe_relations", arguments: { type: "skill", direction: "declared-to" } },
  "`list_rules`": { name: "list_rules", arguments: {} },
  "`describe_rule`": { name: "describe_rule", arguments: { rule: "R4" } },
  "`list_checks`": { name: "list_checks", arguments: {} },
  "`describe_errors`": { name: "describe_errors", arguments: {} },
  "`list_entities`": { name: "list_entities", arguments: { type: "skill", limit: 2 } },
  "`list_entities` by newest": { name: "list_entities", arguments: { order: "newest", limit: 2 } },
  "`list_entities` on a date": { name: "list_entities", arguments: { type: "experience", on: "2024-06" } },
  "`get_entity`": { name: "get_entity", arguments: { id: DDD } },
  "`list_references`": { name: "list_references", arguments: { entity: idAt(example, "profiles/mira-halvorsen"), direction: "in", via: "nested-in" } },
  "`find_evidence`": { name: "find_evidence", arguments: { skill: DDD } },
  "`search`": { name: "search", arguments: { query: "bounded context", limit: 2 } },
  "`search` with `words`": { name: "search", arguments: { query: "decided the billing contexts", match: "words", limit: 2 } },
  "`search` falling back to `words`": { name: "search", arguments: { query: "contexts bounded", limit: 2 } },
  "`fetch`": { name: "fetch", arguments: { id: DDD } },
  "`diagram`": { name: "diagram", arguments: { shape: "process", id: idAt(example, "processes/delivery") } },
  "`diagram` of a context": { name: "diagram", contexts: true, arguments: { shape: "context", id: CONTEXT_ID } },
  "`diagram` of its aggregates": { name: "diagram", contexts: true, arguments: { shape: "aggregate", id: CONTEXT_ID } },
  "`diagram` of its flow": { name: "diagram", contexts: true, arguments: { shape: "flow", id: CONTEXT_ID } },
  "`diagram` of its lifecycle": { name: "diagram", contexts: true, arguments: { shape: "lifecycle", id: CONTEXT_ID } },
  "`diagram` of the organization": { name: "diagram", arguments: { shape: "organization", id: idAt(example, "groups/billing-run-team") } },
  "`diagram` of a system": { name: "diagram", arguments: { shape: "system", id: idAt(example, "systems/billing-service") } },
  "`diagram` of what a system holds": { name: "diagram", arguments: { shape: "holds", id: idAt(example, "systems/invoice-mailer") } },
  "`diagram` of a use case": { name: "diagram", arguments: { shape: "usecase", id: idAt(example, "use-cases/download-an-invoice") } },
  "`diagram` of its scenario": { name: "diagram", arguments: { shape: "scenario", id: idAt(example, "use-cases/download-an-invoice") } },
  "`diagram` of its requirements": { name: "diagram", arguments: { shape: "requirements", id: idAt(example, "requirements/a-copy-is-the-invoice-as-issued") } },
  "`diagram` of a flow's steps": { name: "diagram", arguments: { shape: "steps", id: idAt(example, "flows/build-a-change") } },
  "`diagram` of a flow's steps with its file": { name: "diagram", arguments: { shape: "steps", id: idAt(example, "flows/build-a-change"), file: true } },
  "`diagram` of a unit of the meta-model": { name: "diagram", arguments: { shape: "schema", unit: "organization" } },
  "A refusal": { name: "get_entity", ambiguous: true },
};

const abbreviate = (v) =>
  Array.isArray(v) ? v.slice(0, 2).map(abbreviate)
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, abbreviate(x)]))
      : typeof v === "string" && v.length > 200 ? `${v.slice(0, 200)}…` : v;

async function connect(s) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(s).connect(a);
  const client = new Client({ name: "interface", version: "0" });
  await client.connect(b);
  return client;
}

export async function render(text) {
  const plain = await connect(example);
  const twice = withOwnedNameTwice();
  const ambiguous = await connect(twice.snapshot);
  const contexts = await connect(withContexts());
  let out = text;
  for (const [heading, call] of Object.entries(EXAMPLES)) {
    const args = call.ambiguous ? { type: "experience", name: twice.title } : call.arguments;
    const r = await (call.contexts ? contexts : call.ambiguous ? ambiguous : plain).callTool({ name: call.name, arguments: args });
    const answer = abbreviate(r.structuredContent);
    answer.model = { ...answer.model, core: "0.0.0", parser: "v0.0.0" };
    const block = JSON.stringify({ tool: call.name, arguments: args, answer }, null, 2);
    const at = out.indexOf(`### ${heading}\n`);
    if (at < 0) throw new Error(`docs/INTERFACE.md has no heading "### ${heading}"`);
    const open = out.indexOf("```json\n", at);
    const next = out.indexOf("\n### ", at + 1);
    if (open < 0 || (next > 0 && open > next)) throw new Error(`"### ${heading}" has no json fence of its own`);
    const close = out.indexOf("\n```", open + 7);
    if (close < 0) throw new Error(`"### ${heading}" has no closing fence`);
    out = out.slice(0, open + 7) + "\n" + block + out.slice(close);
  }
  await plain.close();
  await ambiguous.close();
  await contexts.close();
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL("../docs/INTERFACE.md", import.meta.url);
  fs.writeFileSync(file, await render(fs.readFileSync(file, "utf8")));
}

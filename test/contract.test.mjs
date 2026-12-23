// The interface as a client meets it: every tool called through a real client, every answer
// parsed here against the schema the tool declares, so a failure names the field rather than
// surfacing as the SDK's protocol error. Empty results, every refusal and every page are held
// the same way, on the worked example and on the reference instance.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createServer } from "../lib/server.mjs";
import { OUTPUTS, ErrorResult } from "../lib/schemas.mjs";
import { CODES } from "../lib/errors.mjs";
import { sampleCalls, checkAnswer } from "../lib/contract.mjs";
import { words } from "../lib/words.mjs";
import { createdOf } from "../lib/model.mjs";
import { exampleSnapshot, instanceSnapshot, withOwnedNameTwice, withNothingToDraw, withContexts, CONTEXT_ID, CONTEXT_IDS, idAt } from "./helpers.mjs";

async function connect(s) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(s).connect(a);
  const client = new Client({ name: "contract", version: "0" });
  await client.connect(b);
  return client;
}

const FIXTURES = [["the worked example", exampleSnapshot()], ["the reference instance", instanceSnapshot()]];
// Every code a refusal below is seen to carry, so the last test can say none went unmet.
const reached = new Set();
const EMPTY_PAGE = { total: 0, returned: 0, hasMore: false, nextCursor: null };
const LISTS = { list_entities: "entities", list_references: "edges", search: "results" };
const largestType = (s) => {
  const counts = new Map();
  for (const e of s.entities) counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
};

for (const [label, s] of FIXTURES) {
  test(`${label}: every tool's answer satisfies the schema it declares`, async () => {
    const client = await connect(s);
    const { tools } = await client.listTools();
    const calls = sampleCalls(s);
    assert.deepEqual(tools.map((t) => t.name).sort(), Object.keys(OUTPUTS).sort(), "a tool without a schema, or a schema without a tool");
    assert.deepEqual(Object.keys(calls).sort(), Object.keys(OUTPUTS).sort(), "a tool without a sample call");
    for (const { name } of tools) {
      assert.ok(calls[name] !== undefined, `${name}: this fixture gives it something to be asked about`);
      const r = await client.callTool({ name, arguments: calls[name] });
      assert.equal(r.isError, undefined, `${name}: ${r.content[0].text}`);
      assert.deepEqual(JSON.parse(r.content[0].text), r.structuredContent, name);
      checkAnswer(name, r);
    }
    await client.close();
  });

  test(`${label}: an empty result still carries its arrays and its page`, async () => {
    const client = await connect(s);
    const found = checkAnswer("search", await client.callTool({ name: "search", arguments: { query: "zzzz-nothing-holds-this" } }));
    assert.deepEqual([found.results, found.page], [[], EMPTY_PAGE]);
    const named = checkAnswer("search", await client.callTool({ name: "search", arguments: { query: "zzzz-nothing-holds-this", match: "name" } }));
    assert.deepEqual([named.results, named.page], [[], EMPTY_PAGE]);
    const edges = checkAnswer("list_references", await client.callTool({ name: "list_references", arguments: { entity: s.rootId, via: "No.Such" } }));
    assert.deepEqual([edges.edges, edges.page], [[], EMPTY_PAGE]);
    const owned = checkAnswer("list_entities", await client.callTool({ name: "list_entities", arguments: { type: largestType(s), owner: s.rootId } }));
    assert.deepEqual([owned.entities, owned.page], [[], EMPTY_PAGE], "the identity owns nothing of the largest type");
    const none = checkAnswer("describe_relations", await client.callTool({ name: "describe_relations", arguments: { via: "No.Such" } }));
    assert.deepEqual([none.relations, none.enums], [[], []]);
    await client.close();
  });

  test(`${label}: a search by words answers in the schema, names what it searched for, and finds the identity by its own name`, async () => {
    const client = await connect(s);
    const root = s.entities.find((e) => e.id === s.rootId);
    const r = checkAnswer("search", await client.callTool({ name: "search", arguments: { query: root.name, match: "words", type: root.type } }));
    assert.equal(r.match, "words");
    assert.deepEqual(r.words.map((w) => w.word), words(root.name));
    assert.ok(r.results.some((x) => x.id === s.rootId), "the identity holds every word of its own name");
    const none = checkAnswer("search", await client.callTool({ name: "search", arguments: { query: "zzzz qqqq", match: "words" } }));
    assert.deepEqual([none.results, none.page], [[], EMPTY_PAGE]);
    const text = checkAnswer("search", await client.callTool({ name: "search", arguments: { query: root.name } }));
    assert.equal("words" in text, false);
    await client.close();
  });

  test(`${label}: a text search that finds no substring answers by words, inside the schema`, async () => {
    const client = await connect(s);
    const r = checkAnswer("search", await client.callTool({ name: "search", arguments: { query: "contexts bounded" } }));
    assert.deepEqual([r.match, r.fallback, r.words.map((w) => w.word)], ["words", true, ["contexts", "bounded"]]);
    assert.ok(r.page.total > 0);
    await client.close();
  });

  test(`${label}: a walk over the pages is the whole list, at any page size`, async () => {
    const client = await connect(s);
    async function walk(name, args, limit) {
      const all = [];
      let cursor, total, pages = 0;
      do {
        const a = checkAnswer(name, await client.callTool({ name, arguments: { ...args, limit, ...(cursor ? { cursor } : {}) } }));
        assert.equal(a.page.returned, a[LISTS[name]].length, name);
        assert.ok(a.page.returned <= limit, name);
        assert.equal(a.page.hasMore, a.page.nextCursor !== null, name);
        total ??= a.page.total;
        assert.equal(a.page.total, total, name);
        all.push(...a[LISTS[name]]);
        cursor = a.page.nextCursor;
        assert.ok(++pages < 5000, "the walk ends");
      } while (cursor);
      assert.equal(all.length, total, name);
      return all;
    }
    for (const [name, args] of [["list_entities", { type: largestType(s) }], ["search", { query: "a" }], ["list_references", {}]]) {
      const small = await walk(name, args, 2);
      const large = await walk(name, args, 200);
      assert.ok(small.length > 2, `${name} spans more than one small page here`);
      assert.deepEqual(small, large, `${name}: the same list whatever the page size`);
      if (name !== "list_references") assert.equal(new Set(small.map((x) => x.id)).size, small.length, `${name}: nothing twice`);
    }
    await client.close();
  });

  test(`${label}: every refusal carries its code, its details and the sentence, in the error schema`, async () => {
    const client = await connect(s);
    const type = largestType(s);
    const other = await connect({ ...s, commit: "f".repeat(40) });
    const theirs = checkAnswer("list_entities", await other.callTool({ name: "list_entities", arguments: { type, limit: 1 } })).page.nextCursor;
    assert.equal(typeof theirs, "string");
    const CASES = [
      ["describe_schema", { type: "person" }, "unknown_type", (d) => d.type === "person" && d.declared.includes("skill")],
      ["list_entities", { type: "person" }, "unknown_type", (d) => d.type === "person"],
      ["get_entity", { type: "skill", name: "Knitting" }, "unknown_entity", (d) => d.type === "skill" && d.name === "Knitting"],
      ["get_entity", { id: "nothing/here" }, "unknown_entity", (d) => d.id === "nothing/here"],
      ["fetch", { id: "nothing/here" }, "unknown_entity", (d) => d.id === "nothing/here"],
      ["list_references", { entity: "nothing/here" }, "unknown_entity", (d) => d.id === "nothing/here"],
      ["find_evidence", { skill: "Knitting" }, "unknown_entity", (d) => d.name === "Knitting"],
      ["diagram", { shape: "process", id: "nothing/here" }, "unknown_entity", (d) => d.id === "nothing/here"],
      ["diagram", { shape: "neighborhood" }, "invalid_argument", (d) => d.argument === "id"],
      ["diagram", { shape: "graph" }, "invalid_argument", (d) => d.argument === "shape"],
      ["diagram", { shape: "context", id: "nothing/here" }, "unknown_type", (d) => d.type === "bounded-context"],
      ["diagram", { shape: "aggregate", id: "nothing/here" }, "unknown_type", (d) => d.type === "aggregate"],
      ["diagram", { shape: "flow", id: "nothing/here" }, "unknown_type", (d) => d.type === "aggregate"],
      ["diagram", { shape: "lifecycle", id: "nothing/here" }, "unknown_type", (d) => d.type === "aggregate"],
      ["describe_rule", { rule: "R999" }, "unknown_rule", (d) => d.rule === "R999" && d.rules.includes("R4")],
      ["get_entity", {}, "invalid_argument", (d) => d.argument === "id"],
      ["search", { query: "   " }, "invalid_argument", (d) => d.argument === "query"],
      ["search", { query: "… — ...", match: "words" }, "invalid_argument", (d) => d.argument === "query"],
      ["list_references", { direction: "out" }, "invalid_argument", (d) => d.argument === "direction"],
      ["describe_relations", { direction: "declares" }, "invalid_argument", (d) => d.argument === "direction"],
      ["list_entities", { on: "not-a-date" }, "invalid_argument", (d) => d.argument === "on"],
      ["list_entities", { type, by: "nonsense", order: "newest" }, "invalid_argument", (d) => d.argument === "by"],
      ["list_entities", { type, where: { nonsense: "x" } }, "invalid_argument", (d) => d.argument === "where"],
      ["list_entities", { type, fields: ["nonsense"] }, "invalid_argument", (d) => d.argument === "fields"],
      ["list_entities", { type, cursor: "not-a-cursor" }, "invalid_cursor", (d) => d.reason === "malformed"],
      ["list_entities", { type, cursor: theirs }, "invalid_cursor", (d) => d.reason === "other_commit"],
    ];
    for (const [name, args, code, holds] of CASES) {
      const r = await client.callTool({ name, arguments: args });
      const where = `${name} ${JSON.stringify(args)}`;
      assert.equal(r.isError, true, where);
      const refusal = checkAnswer(name, r);
      assert.equal(refusal.error.code, code, where);
      reached.add(refusal.error.code);
      assert.equal(refusal.error.message, r.content[0].text, where);
      assert.ok(holds(refusal.error.details), `${where}: ${JSON.stringify(refusal.error.details)}`);
      assert.equal(refusal.model.commit, s.commit, where);
    }
    await client.close();
    await other.close();
  });

  test(`${label}: list_entities without a type, by newest, answers in order or says the ids carry no time`, async () => {
    const client = await connect(s);
    const r = await client.callTool({ name: "list_entities", arguments: { order: "newest", limit: 200 } });
    if (s.entities.some((e) => createdOf(e.id))) {
      const a = checkAnswer("list_entities", r);
      assert.equal(a.type, null);
      const times = a.entities.map((e) => e.created).filter(Boolean);
      assert.ok(times.length > 1);
      assert.deepEqual(times, [...times].sort().reverse());
    } else {
      assert.equal(r.isError, true);
      const { error } = checkAnswer("list_entities", r);
      assert.equal(error.code, "no_creation_time");
      assert.deepEqual(error.details, { order: "newest", type: null });
      assert.equal(error.message, r.content[0].text);
      reached.add(error.code);
    }
    await client.close();
  });
}

test("an ambiguous name is refused with every candidate's id, and each id then answers", async () => {
  const { snapshot, title, owners } = withOwnedNameTwice();
  const client = await connect(snapshot);
  const r = await client.callTool({ name: "get_entity", arguments: { type: "experience", name: title } });
  assert.equal(r.isError, true);
  const { error } = checkAnswer("get_entity", r);
  assert.deepEqual([error.code, error.rule, error.details.type, error.details.name], ["ambiguous_name", "R2", "experience", title]);
  reached.add(error.code);
  assert.deepEqual(error.details.candidates.map((c) => c.owner).sort(), [...owners].sort());
  for (const c of error.details.candidates) {
    const one = checkAnswer("get_entity", await client.callTool({ name: "get_entity", arguments: { id: c.id } }));
    assert.deepEqual([one.entity.id, one.entity.owner], [c.id, c.owner]);
  }
  await client.close();
});

test("a diagram with nothing to draw is refused by code, with what it would have drawn", async () => {
  const n = withNothingToDraw();
  const client = await connect(n);
  const { error } = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "process", id: idAt(n, "processes/intake") } }));
  assert.deepEqual([error.code, error.details], ["cannot_draw", { shape: "process", reason: "empty", nodes: 0, limit: 50 }]);
  reached.add(error.code);
  await client.close();
});

test("a context map, its aggregates, flow and lifecycle answer in the schema over an instance that takes the pack", async () => {
  const b = withContexts();
  const client = await connect(b);
  const map = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "context", id: CONTEXT_ID } }));
  assert.deepEqual([map.shape, map.title, map.nodes.length], ["context", "Quoting", 4]);
  const agg = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "aggregate", id: CONTEXT_ID } }));
  assert.deepEqual([agg.shape, agg.title, agg.nodes.length], ["aggregate", "Quoting", 7]);
  const { error } = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "aggregate", id: CONTEXT_IDS.archive } }));
  assert.deepEqual([error.code, error.details], ["cannot_draw", { shape: "aggregate", reason: "empty", nodes: 0, limit: 50 }]);
  reached.add(error.code);
  const flow = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "flow", id: CONTEXT_ID } }));
  assert.deepEqual([flow.shape, flow.title, flow.nodes.length, flow.links.length], ["flow", "Quoting", 4, 2]);
  const life = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "lifecycle", id: CONTEXT_ID } }));
  assert.deepEqual([life.shape, life.title, life.nodes.length, life.transitions.length], ["lifecycle", "Quoting", 1, 3]);
  for (const shape of ["flow", "lifecycle"]) {
    const none = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape, id: CONTEXT_IDS.archive } }));
    assert.deepEqual([none.error.code, none.error.details], ["cannot_draw", { shape, reason: "empty", nodes: 0, limit: 50 }]);
  }
  await client.close();
});

test("an organization answers in the schema over the example, and is refused where no group is written", async () => {
  const s = exampleSnapshot();
  const client = await connect(s);
  const whole = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "organization" } }));
  assert.deepEqual([whole.shape, whole.title, whole.nodes.length, whole.links.length, whole.omitted], ["organization", null, 11, 4, 1]);
  const team = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "organization", id: idAt(s, "groups/billing-run-team") } }));
  assert.deepEqual([team.title, team.nodes.map((/** @type {{ type: string }} */ n) => n.type), team.links], ["Billing Run Team", ["group", "profile", "profile", "profile", "profile"], [{ from: "n0", to: "n3", label: "directs" }]]);
  await client.close();
  const without = await connect(instanceSnapshot());
  const { error } = checkAnswer("diagram", await without.callTool({ name: "diagram", arguments: { shape: "organization" } }));
  assert.deepEqual([error.code, error.details.type], ["unknown_type", "group"]);
  await without.close();
});

test("a system and what it holds answer in the schema over the example, and are refused where no system is written", async () => {
  const s = exampleSnapshot();
  const client = await connect(s);
  const id = idAt(s, "systems/billing-service");
  const sys = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "system", id } }));
  assert.deepEqual([sys.shape, sys.title, sys.nodes.length, sys.links.length], ["system", "Billing service", 10, 9]);
  const held = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "holds", id } }));
  assert.deepEqual([held.shape, held.title, held.nodes.map((/** @type {{ type: string }} */ n) => n.type).filter((t) => t === "system").length], ["holds", "Billing service", 2]);
  const { error } = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "holds", id: idAt(s, "systems/beacon-cluster") } }));
  assert.deepEqual([error.code, error.details], ["cannot_draw", { shape: "holds", reason: "empty", nodes: 0, limit: 50 }]);
  await client.close();
  const without = await connect(instanceSnapshot());
  for (const shape of ["system", "holds"]) {
    const r = checkAnswer("diagram", await without.callTool({ name: "diagram", arguments: { shape, id: "nothing/here" } }));
    assert.deepEqual([r.error.code, r.error.details.type], ["unknown_type", "system"]);
  }
  await without.close();
});

test("a use case's three pictures answer in the schema over the example, and are refused where no use case is written", async () => {
  const s = exampleSnapshot();
  const client = await connect(s);
  const id = idAt(s, "use-cases/download-an-invoice");
  const uc = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "usecase", id } }));
  assert.deepEqual([uc.shape, uc.title, uc.nodes.length, uc.links.length], ["usecase", "Download an invoice", 4, 4]);
  const sc = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "scenario", id } }));
  assert.deepEqual([sc.shape, sc.steps.length, sc.extensions.length, sc.nodes.length], ["scenario", 3, 2, 0]);
  const rq = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "requirements", id: idAt(s, "requirements/a-copy-is-the-invoice-as-issued") } }));
  assert.deepEqual([rq.shape, rq.title, rq.links.map((/** @type {{ label: string }} */ l) => l.label)], ["requirements", "A copy is the invoice as issued", ["Applies to"]]);
  const { error } = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "requirements", id: idAt(s, "features/invoice-download") } }));
  assert.deepEqual([error.code, error.details], ["cannot_draw", { shape: "requirements", reason: "empty", nodes: 0, limit: 50 }]);
  await client.close();
  const without = await connect(instanceSnapshot());
  for (const shape of ["usecase", "scenario", "requirements"]) {
    const r = checkAnswer("diagram", await without.callTool({ name: "diagram", arguments: { shape, id: "nothing/here" } }));
    assert.deepEqual([r.error.code, r.error.details.type], ["unknown_type", "requirement"]);
  }
  await without.close();
});

test("a flow's steps answer in the schema over the example, with its file where asked, and are refused where no flow is written", async () => {
  const s = exampleSnapshot();
  const client = await connect(s);
  const id = idAt(s, "flows/build-a-change");
  const d = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "steps", id } }));
  assert.deepEqual([d.shape, d.title, d.nodes.length, d.links.length, d.path.length, d.asks.length, d.messages.length, d.omitted], ["steps", "Build a change", 9, 11, 8, 1, 1, 0]);
  assert.ok(!("xml" in d) && !("elements" in d));
  // The example marks the flow's one good end, so its success path is one way, round neither
  // the findings nor the loop back to the suite.
  const B = (slug) => idAt(s, `flows/build-a-change/steps/${slug}`);
  assert.deepEqual(d.success, { ways: [{ end: B("change-handed-to-release"), steps: ["specification-approved", "write-the-change", "run-the-suite", "review-the-change", "write-the-draft-page", "read-the-draft-page", "change-handed-to-release"].map(B) }] });
  const f = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "steps", id, file: true } }));
  assert.ok(f.xml.startsWith("<?xml"), f.xml.slice(0, 40));
  assert.equal(f.elements.length, 22);
  assert.equal(f.mermaid, d.mermaid);
  assert.deepEqual(f.success.ways, d.success.ways);
  assert.ok(f.success.elements.length > 0 && f.success.elements.every((e) => f.xml.includes(`id="${e}"`)), "every id on the path is the file's");
  assert.equal(new Set(f.success.elements).size, f.success.elements.length, "each id on the path once");
  const { error } = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "steps", id: idAt(s, "processes/delivery/phases/specify") } }));
  assert.deepEqual([error.code, error.details], ["cannot_draw", { shape: "steps", reason: "unrealized", nodes: 0, limit: 50 }]);
  const other = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "process", id: idAt(s, "processes/delivery"), file: true } }));
  assert.deepEqual([other.error.code, other.error.details], ["invalid_argument", { argument: "file", reason: "not taken by process" }]);
  const process = checkAnswer("diagram", await client.callTool({ name: "diagram", arguments: { shape: "process", id: idAt(s, "processes/delivery") } }));
  assert.ok(!("success" in process), "a success path is a flow's alone");
  await client.close();
  const without = await connect(instanceSnapshot());
  const r = checkAnswer("diagram", await without.callTool({ name: "diagram", arguments: { shape: "steps", id: "nothing/here" } }));
  assert.deepEqual([r.error.code, r.error.details.type], ["unknown_type", "flow"]);
  await without.close();
});

test("a snapshot that predates what a tool reads is refused by code", async () => {
  const { checks, ...old } = exampleSnapshot();
  const client = await connect(old);
  const { error } = checkAnswer("list_checks", await client.callTool({ name: "list_checks", arguments: {} }));
  assert.deepEqual([error.code, error.details], ["unsupported_snapshot", { missing: "checks" }]);
  reached.add(error.code);
  await client.close();
});

test("sampleCalls leaves out a tool the snapshot gives nothing to ask, by name", () => {
  const s = exampleSnapshot();
  const noRules = sampleCalls({ ...s, rules: null });
  assert.equal(noRules.list_rules, undefined);
  assert.equal(noRules.describe_rule, undefined);
  const { checks, ...noChecksSnapshot } = s;
  assert.equal(sampleCalls(noChecksSnapshot).list_checks, undefined);
  assert.doesNotThrow(() => sampleCalls({ ...s, rules: { tagline: "" } }));
  for (const [, fixture] of FIXTURES) {
    const calls = sampleCalls(fixture);
    for (const name of Object.keys(OUTPUTS)) assert.ok(calls[name] !== undefined, `${name}: this fixture gives it something to be asked about`);
  }
});

// Tests in one file run in the order written, so every refusal above has been seen by now.
test("the refusals above carried every code, so a code added meets a case or fails here", () => {
  assert.deepEqual([...reached].sort(), [...CODES].sort());
});

// A depth-first search of a real answer for the tool's own payload to corrupt, under any key but
// `model` and the two records a schema leaves open by design (`fields` on an entity, `attrs` on
// an edge, where a value of `z.unknown()` or a qualifier's union may legitimately survive a wrong
// type). The first array whose first element is a plain object is the target; failing that, the
// first string leaf. Either way the path returned reaches into the tool's own answer, never into
// `model`: `model` is the one sub-object every output shares, so corrupting it would prove that
// schema again and nothing about the tool whose answer is under test.
const OPEN_RECORDS = new Set(["fields", "attrs"]);
const PREFERRED_KEYS = ["id", "type", "name", "via", "heading", "rule", "title", "owner", "tagline", "part", "kind"];
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function firstArrayOfObjects(node, path = []) {
  if (Array.isArray(node)) {
    if (node.length > 0 && isPlainObject(node[0])) return { path, array: node };
    for (let i = 0; i < node.length; i++) {
      const found = firstArrayOfObjects(node[i], [...path, i]);
      if (found) return found;
    }
    return null;
  }
  if (isPlainObject(node)) {
    for (const [k, v] of Object.entries(node)) {
      if (path.length === 0 && k === "model") continue;
      if (OPEN_RECORDS.has(k)) continue;
      const found = firstArrayOfObjects(v, [...path, k]);
      if (found) return found;
    }
  }
  return null;
}

function firstStringLeaf(node, path = []) {
  if (typeof node === "string") return path.length ? path : null;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const found = firstStringLeaf(node[i], [...path, i]);
      if (found) return found;
    }
    return null;
  }
  if (isPlainObject(node)) {
    for (const [k, v] of Object.entries(node)) {
      if (path.length === 0 && k === "model") continue;
      if (OPEN_RECORDS.has(k)) continue;
      const found = firstStringLeaf(v, [...path, k]);
      if (found) return found;
    }
  }
  return null;
}

// A declared key the suite would recognize over one the walker merely happened upon, so the
// corrupted field reads as a real finding rather than an accident of object order.
const pickStringKey = (obj) => PREFERRED_KEYS.find((k) => typeof obj[k] === "string") ?? Object.keys(obj).find((k) => typeof obj[k] === "string");

function withAt(good, path, value) {
  const clone = structuredClone(good);
  let node = clone;
  for (let i = 0; i < path.length - 1; i++) node = node[path[i]];
  node[path[path.length - 1]] = value;
  return clone;
}

function withoutAt(good, path) {
  const clone = structuredClone(good);
  let node = clone;
  for (let i = 0; i < path.length - 1; i++) node = node[path[i]];
  delete node[path[path.length - 1]];
  return clone;
}

// A list kept to a date, ordered by one and kept to a value answers in the schema like any
// other, and an entity's facts are values and never an object.
test("list_entities on a date, by a date and where a value answers in the schema, and fields holds no object", async () => {
  const s = exampleSnapshot();
  const client = await connect(s);
  for (const args of [{ on: "2024-06" }, { type: "experience", by: "start", order: "newest" }, { type: "experience", where: { kind: "Role" } }, { type: "experience", fields: ["skills"] }]) {
    const r = checkAnswer("list_entities", await client.callTool({ name: "list_entities", arguments: args }));
    assert.ok(r.entities.length > 0, JSON.stringify(args));
  }
  const good = (await client.callTool({ name: "list_entities", arguments: { type: "experience", limit: 1 } })).structuredContent;
  assert.ok(OUTPUTS.list_entities.safeParse(good).success);
  assert.ok(!OUTPUTS.list_entities.safeParse(withAt(good, ["entities", 0, "fields", "start"], { at: "2022" })).success, "a fact that is an object is refused");
  await client.close();
});

// A schema that accepts anything passes every test above. Each one is shown a real answer with a
// required field gone, and one with a field of the wrong type, and has to refuse both — both at
// the shared `model` and, so a permissive tool schema cannot hide behind `model`'s own strictness,
// within the tool's own payload: the first array of objects the walker above finds, corrupted by
// type and by absence, or, where an answer holds no such array, its first string leaf by type.
test("every schema refuses a missing field, a wrong type and a field nobody declared", async () => {
  const s = exampleSnapshot();
  const client = await connect(s);
  const calls = sampleCalls(s);
  const controlled = new Set();
  for (const name of Object.keys(OUTPUTS)) {
    const good = (await client.callTool({ name, arguments: calls[name] })).structuredContent;
    assert.ok(OUTPUTS[name].safeParse(good).success, name);
    for (const key of Object.keys(good)) {
      const { [key]: gone, ...rest } = good;
      assert.ok(!OUTPUTS[name].safeParse(rest).success, `${name} accepts an answer without ${key}`);
    }
    assert.ok(!OUTPUTS[name].safeParse({ ...good, model: { ...good.model, core: 7 } }).success, `${name} accepts a number for model.core`);
    assert.ok(!OUTPUTS[name].safeParse({ ...good, undeclared: true }).success, `${name} accepts a field nobody declared`);

    const found = firstArrayOfObjects(good);
    if (found) {
      const key = pickStringKey(found.array[0]);
      assert.ok(key, `${name}: no declared string key in ${JSON.stringify(found.array[0])} to corrupt`);
      const at = [...found.path, 0, key];
      assert.ok(!OUTPUTS[name].safeParse(withAt(good, at, 7)).success, `${name} accepts ${at.join(".")} as a number`);
      assert.ok(!OUTPUTS[name].safeParse(withoutAt(good, at)).success, `${name} accepts ${found.path.join(".")}[0] without ${key}`);
    } else {
      const leaf = firstStringLeaf(good);
      assert.ok(leaf, `${name}: the walker finds nothing under its own payload to corrupt`);
      assert.ok(!OUTPUTS[name].safeParse(withAt(good, leaf, 7)).success, `${name} accepts ${leaf.join(".")} as a number`);
    }
    controlled.add(name);
  }
  assert.deepEqual([...controlled].sort(), Object.keys(OUTPUTS).sort(), "every tool's own payload, not only model, was shown a wrong type");
  const listed = (await client.callTool({ name: "list_entities", arguments: calls.list_entities })).structuredContent;
  assert.ok(!OUTPUTS.list_entities.safeParse({ ...listed, entities: [{ ...listed.entities[0], id: 7 }] }).success, "an id that is a number");
  const { id, ...idless } = listed.entities[0];
  assert.ok(!OUTPUTS.list_entities.safeParse({ ...listed, entities: [idless] }).success, "an entity without its id");
  assert.ok(OUTPUTS.list_entities.safeParse(listed).success && typeof listed.entities[0].created === "string", "the example's entities carry a moment");
  assert.ok(!OUTPUTS.list_entities.safeParse({ ...listed, entities: [{ ...listed.entities[0], created: "yesterday" }] }).success, "a created that is not an ISO time");
  assert.ok(!OUTPUTS.list_entities.safeParse({ ...listed, entities: [{ ...listed.entities[0], created: null }] }).success, "a created that is null rather than absent");
  const refused = (await client.callTool({ name: "get_entity", arguments: { id: "nothing/here" } })).structuredContent;
  assert.ok(ErrorResult.safeParse(refused).success);
  assert.ok(!ErrorResult.safeParse({ ...refused, error: { ...refused.error, code: "not_a_code" } }).success);
  const { code, ...codeless } = refused.error;
  assert.ok(!ErrorResult.safeParse({ ...refused, error: codeless }).success);
  await client.close();
});

test("checkAnswer itself fails with the tool and the field named", () => {
  assert.throws(() => checkAnswer("fetch", { structuredContent: { id: "a", title: "A", type: "t", url: null, model: {} } }), /fetch[\s\S]*text/);
  assert.throws(() => checkAnswer("no_such_tool", { structuredContent: {} }), /no_such_tool/);
  assert.throws(() => checkAnswer("no_such_tool", { isError: true, structuredContent: {} }), /no_such_tool/);
});

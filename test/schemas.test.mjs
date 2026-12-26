// Each tool declares what it answers, and the server registers exactly that. The answers here
// come from the queries directly; test/contract.test.mjs holds them through a client.
import { test } from "node:test";
import assert from "node:assert/strict";
import { OUTPUTS, ErrorResult, Edge, Page, Stamp } from "../lib/schemas.mjs";
import { TOOLS } from "../lib/tools.mjs";
import * as model from "../lib/model.mjs";
import { diagram } from "../lib/diagram.mjs";
import { exampleSnapshot, instanceSnapshot } from "./helpers.mjs";

test("every tool has an output schema, and no schema is left without a tool", () => {
  assert.deepEqual(Object.keys(OUTPUTS).sort(), TOOLS.map((t) => t.name).sort());
  for (const t of TOOLS) assert.equal(t.output, OUTPUTS[t.name], t.name);
});

test("fallback stands only beside match words, and is only ever true", () => {
  const { fallback: _, ...words } = /** @type {any} */ (model.search(exampleSnapshot(), "contexts bounded", { match: "words" }));
  const text = model.search(exampleSnapshot(), "zzzz qqqq");
  const ok = (a) => OUTPUTS.search.safeParse(JSON.parse(JSON.stringify(a))).success;
  assert.ok(ok(words) && ok({ ...words, fallback: true }));
  assert.ok(ok(text));
  assert.ok(!ok({ ...text, fallback: true }), "a text answer with fallback is refused");
  assert.ok(!ok({ ...words, fallback: false }), "fallback is true or absent");
});

test("the queries' own answers satisfy their schemas, on both fixtures", () => {
  for (const s of [exampleSnapshot(), instanceSnapshot()]) {
    const answers = {
      list_types: model.listTypes(s), describe_schema: model.describeSchema(s, "profile"), describe_relations: model.describeRelations(s),
      list_rules: model.listRules(s), describe_rule: model.describeRule(s, "R4"), list_checks: model.listChecks(s), describe_errors: model.describeErrors(s),
      list_entities: model.listEntities(s, "experience"), get_entity: model.getEntityById(s, s.entities.find((e) => e.type === "experience").id),
      list_references: model.listReferences(s, {}), find_evidence: model.findEvidence(s, s.entities.find((e) => e.type === "skill").id),
      search: model.search(s, "a"), fetch: model.fetchEntity(s, "identity"),
      diagram: diagram(s, { shape: "neighborhood", id: s.rootId }),
    };
    assert.deepEqual(Object.keys(answers).sort(), Object.keys(OUTPUTS).sort());
    for (const [name, answer] of Object.entries(answers)) {
      const parsed = OUTPUTS[name].safeParse(JSON.parse(JSON.stringify(answer)));
      assert.ok(parsed.success, `${name}: ${parsed.success ? "" : JSON.stringify(parsed.error.issues.slice(0, 3))}`);
    }
  }
});

test("a closed shape refuses what it does not declare, and an open one allows it", () => {
  const ref = { id: "a", type: "t", name: "A" };
  assert.ok(Edge.safeParse({ from: ref, via: "f", to: ref, attrs: { Level: ref, Note: "x" } }).success);
  assert.ok(!Edge.safeParse({ from: ref, via: "f", to: ref, attrs: {}, extra: 1 }).success);
  assert.ok(!Edge.safeParse({ from: ref, via: "f", to: { id: "a", type: "t" }, attrs: {} }).success);
  assert.ok(!Page.safeParse({ total: 1, returned: 1, hasMore: false }).success, "nextCursor is required, null when there is none");
});

// A flow's success path is a closed shape as every answer is: the meta-model promises each way's
// end and steps and, with the file, the ids on the path, and a field it has not promised is
// refused here before a client relies on it.
test("a steps answer's success path refuses what the meta-model does not promise", () => {
  const s = exampleSnapshot();
  const id = s.entities.find((e) => e.type === "flow" && e.name === "Build a change").id;
  const steps = diagram(s, { shape: "steps", id, file: true });
  const parsed = OUTPUTS.diagram.safeParse(steps);
  assert.ok(parsed.success, JSON.stringify(parsed.error?.issues));
  assert.ok(!OUTPUTS.diagram.safeParse({ ...steps, success: { ...steps.success, extra: 1 } }).success, "an extra key beside the ways");
  assert.ok(!OUTPUTS.diagram.safeParse({ ...steps, success: { ways: [{ steps: [] }] } }).success, "a way without its end");
  assert.ok(!OUTPUTS.diagram.safeParse({ ...steps, success: { ways: [{ end: "a", steps: [], more: true }] } }).success, "an extra key on a way");
});

// A flow that marks no end is answered with no way, and with its file no element on the path:
// the answer the meta-model gives once the example's marks are taken off.
test("a flow with no marked end answers an empty success path that the schema takes", () => {
  const s = exampleSnapshot();
  for (const e of s.entities) if (e.type === "step") delete e.fields.outcome;
  const id = s.entities.find((e) => e.type === "flow" && e.name === "Build a change").id;
  const bare = diagram(s, { shape: "steps", id }), withFile = diagram(s, { shape: "steps", id, file: true });
  assert.deepEqual([bare.success, withFile.success], [{ ways: [] }, { ways: [], elements: [] }]);
  for (const answer of [bare, withFile]) assert.ok(OUTPUTS.diagram.safeParse(answer).success);
});

// The parser attaches a stamp when either `kind` or `start` is set, never only when both are, so
// an entity with a start and no kind, or a kind and no start, legitimately carries a stamp with
// null in the other field; a schema that required both would refuse those real answers.
test("a stamp may lack its kind or its start, since the parser attaches one when either is set", () => {
  assert.ok(Stamp.safeParse({ kind: null, start: "2020-01", end: null }).success);
  assert.ok(Stamp.safeParse({ kind: "Role", start: null, end: null }).success);
  assert.ok(!Stamp.safeParse({ kind: 7, start: "2020-01", end: null }).success);
  assert.ok(!Stamp.safeParse({ kind: "Role", start: "2020-01" }).success, "end is required");
});

test("the error schema fixes the details of each code", () => {
  const model_ = { commit: null, repo: null, core: "0.0.0", parser: "v0" };
  const err = (code, details, rule = null) => ({ error: { code, message: "m", rule, details }, model: model_ });
  assert.ok(ErrorResult.safeParse(err("unknown_type", { type: "x", declared: ["a"] })).success);
  assert.ok(ErrorResult.safeParse(err("unknown_entity", { id: "x" })).success);
  assert.ok(ErrorResult.safeParse(err("unknown_entity", { type: "t", name: "n" }, "R4")).success);
  const two = [{ id: "o/a", type: "t", name: "n", owner: "o" }, { id: "p/a", type: "t", name: "n", owner: "p" }];
  assert.ok(ErrorResult.safeParse(err("ambiguous_name", { type: "t", name: "n", candidates: two }, "R2")).success);
  assert.ok(!ErrorResult.safeParse(err("ambiguous_name", { type: "t", name: "n", candidates: two.slice(0, 1) }, "R2")).success, "one candidate is no ambiguity");
  assert.ok(!ErrorResult.safeParse(err("ambiguous_name", { type: "t", name: "n" })).success, "candidates are required");
  assert.ok(!ErrorResult.safeParse(err("invalid_cursor", { reason: "stale" })).success, "the reasons are a closed list");
  assert.ok(!ErrorResult.safeParse(err("no_such_code", {})).success);
  assert.ok(!ErrorResult.safeParse({ error: { code: "unknown_rule", message: "m", rule: null, details: { rule: "R9", rules: [] } } }).success, "model is required");
});

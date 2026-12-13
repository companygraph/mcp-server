// The diagram tool over the meta-model's pictures. The shapes and their tests live in
// `@companygraph/meta-model/diagram` since meta-model 0.103.0; what is tested here is what the
// server adds: the snapshot passed as it is, a type node's link to its schema at the commit
// served, `model` on every answer, the meta-model's refusals as the server's own, `processDiagram`
// kept for the sites for one release, and that the viewer's reader opens every flow's file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BpmnModdle as Reader } from "bpmn-moddle";
import * as drawing from "@companygraph/meta-model/diagram";
import { diagram, processDiagram } from "../lib/diagram.mjs";
import { ModelError } from "../lib/errors.mjs";
import { SHAPES } from "../lib/schemas.mjs";
import { provenance } from "../lib/model.mjs";
import { exampleSnapshot, instanceSnapshot, COMMIT, idAt } from "./helpers.mjs";

const s = exampleSnapshot();
const I = (address) => idAt(s, address);
const refused = (fn, code, details, message) => assert.throws(fn, (e) => {
  assert.ok(e instanceof ModelError, String(e));
  assert.equal(e.code, code);
  if (details) assert.deepEqual(e.details, details);
  if (message) assert.equal(e.message, message);
  return true;
});

test("the tool draws what the meta-model draws, the snapshot passed as it is, and adds where the model came from", () => {
  for (const request of [{ shape: "process", id: I("processes/delivery") }, { shape: "neighborhood", id: I("seats/reviewer") },
    { shape: "concepts" }, { shape: "steps", id: I("flows/credit-a-charge"), file: true }]) {
    const { model, ...drawn } = diagram(s, request);
    assert.deepEqual(model, provenance(s));
    assert.deepEqual(drawn, drawing.diagram(s, request), request.shape);
  }
});

test("a type node links its schema's file at the commit served", () => {
  const d = diagram(s, { shape: "schema" });
  assert.deepEqual(d.nodes[0], { node: "n0", id: "core/achievement-kind", title: "achievement-kind", type: "schema",
    url: `https://github.com/companygraph/meta-model/blob/${COMMIT}/core/achievement-kind-schema.md` });
  // Without a commit the server knows no file, and the meta-model draws no link.
  assert.equal(diagram({ ...s, commit: null }, { shape: "schema" }).nodes[0].url, null);
});

test("a refusal is the server's own, with the meta-model's code and details", () => {
  refused(() => diagram(s, { shape: "process", id: "nothing/here" }), "unknown_entity", { id: "nothing/here" },
    'nothing has the id or the address "nothing/here"; search with match "name" finds an entity\'s id by its name');
  refused(() => diagram(s, { shape: "map" }), "invalid_argument", { argument: "shape", reason: `one of ${SHAPES.join(", ")}` });
  refused(() => diagram(s, { shape: "process" }), "invalid_argument", { argument: "id", reason: "needed by process" });
  refused(() => diagram(instanceSnapshot(), { shape: "steps", id: "anything" }), "unknown_type");
  refused(() => diagram(s, { shape: "steps", id: I("processes/delivery") }), "cannot_draw",
    { shape: "steps", reason: "unrealized", nodes: 0, limit: 50 });
});

test("the tool's shapes are the meta-model's", () => {
  assert.deepEqual([...SHAPES], [...drawing.SHAPES]);
});

test("processDiagram is the meta-model's, kept here for the sites for one release", () => {
  assert.equal(processDiagram, drawing.processDiagram);
});

test("the reader the viewer is built on opens every flow of the example with no warning", async () => {
  for (const slug of ["build-a-change", "credit-a-charge", "publish-a-release"]) {
    const { warnings } = await new Reader().fromXML(diagram(s, { shape: "steps", id: I(`flows/${slug}`), file: true }).xml);
    assert.equal(warnings.length, 0, `${slug}: ${warnings.map((w) => w.message).join("; ")}`);
  }
});

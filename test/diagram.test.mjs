// The diagram tool's pictures, over the worked example and over fixtures built for what the
// example does not hold. A shape's whole source is compared, because a client draws exactly what
// is sent and a line out of place is a different picture.
import { test } from "node:test";
import assert from "node:assert/strict";
import { typeOfAddress } from "@companygraph/meta-model/instance";
import { diagram, processDiagram, label, plain, cannot, DIAGRAM_CAP } from "../lib/diagram.mjs";
import { ModelError } from "../lib/errors.mjs";
import { exampleSnapshot, instanceSnapshot, withEveryPack, withHub, withLoops, withPunctuation, withNothingToDraw, withBackFlows, withContexts, CONTEXT_ID, CONTEXT_IDS, ODD, COMMIT, idAt } from "./helpers.mjs";

const s = exampleSnapshot();
// The example's entities by where their pages sit, and the ids the snapshot gives them. A fixture
// built from the example holds the same pages, so the same ids.
const I = (address) => idAt(s, address);
const lines = (d) => d.mermaid.split("\n");
const ids = (d) => d.nodes.map((n) => [n.node, n.id]);
const refused = (fn, code, details) => assert.throws(fn, (e) => {
  assert.ok(e instanceof ModelError, String(e));
  assert.equal(e.code, code);
  if (details) assert.deepEqual(e.details, details);
  return true;
});

test("a label escapes Mermaid's own characters, the hash first", () => {
  assert.equal(label('A "b" <c> #d\n  e'), "A #quot;b#quot; #lt;c#gt; #35;d e");
  assert.equal(label("x --> y"), "x --#gt; y");
  assert.equal(label("`bold`"), "#96;bold#96;");
});

// The associations of a concepts picture stand in the order every list of edges has: by where
// the page of the concept drawing each sits, then where the one it reaches sits, and rows to one
// concept in their table's order. Each arrow is `[from, to, label]`, by node.
const associations = (arrows) => arrows.map(([from, to, said]) => `  ${from} --> ${to} : ${said}`);
const linksOf = (arrows) => arrows.map(([from, to, label]) => ({ from, to, label }));

test("every concept, with each Relations row an association labeled with its cardinality and role", () => {
  const d = diagram(s, { shape: "concepts" });
  assert.deepEqual([d.shape, d.title, d.edges, d.omitted, d.model.commit], ["concepts", null, 11, 0, COMMIT]);
  const arrows = [
    ["n1", "n3", "one, signing customer"], ["n1", "n3", "maybe one, paying customer"], ["n1", "n6", "one to many, terms"],
    ["n2", "n4", "one, corrected invoice"], ["n2", "n5", "one to many, lines"], ["n4", "n0", "one"],
    ["n4", "n3", "one, billed customer"], ["n4", "n5", "one to many, lines"], ["n5", "n6", "one, rule"],
    ["n5", "n7", "many, usage read"], ["n7", "n1", "one"],
  ];
  assert.deepEqual(lines(d), [
    "classDiagram",
    '  class n0["Billing period"]', '  class n1["Contract"]', '  class n2["Credit note"]', '  class n3["Customer"]',
    '  class n4["Invoice"]', '  class n5["Invoice line"]', '  class n6["Pricing rule"]', '  class n7["Usage record"]',
    ...associations(arrows),
  ]);
  assert.deepEqual(d.nodes[4], { node: "n4", id: I("concepts/invoice"), title: "Invoice", type: "concept" });
  assert.equal(d.links.length, 11);
  assert.deepEqual(d.links, linksOf(arrows));
});

test("a domain draws its concepts, and one outside it that they reach carries its own domain's name", () => {
  const d = diagram(s, { shape: "concepts", domain: I("domains/invoicing") });
  assert.deepEqual([d.title, d.edges], ["Invoicing", 7]);
  const arrows = [
    ["n1", "n2", "one, corrected invoice"], ["n1", "n3", "one to many, lines"], ["n2", "n0", "one"],
    ["n2", "n4", "one, billed customer"], ["n2", "n3", "one to many, lines"], ["n3", "n5", "one, rule"], ["n3", "n6", "many, usage read"],
  ];
  assert.deepEqual(lines(d), [
    "classDiagram",
    '  class n0["Billing period"]', '  class n1["Credit note"]', '  class n2["Invoice"]', '  class n3["Invoice line"]',
    '  class n4["Customer · Pricing"]', '  class n5["Pricing rule · Pricing"]', '  class n6["Usage record · Pricing"]',
    ...associations(arrows),
  ]);
  assert.deepEqual(d.nodes[4], { node: "n4", id: I("concepts/customer"), title: "Customer", type: "concept" });
  assert.equal(d.links.length, 7);
  assert.deepEqual(d.links, linksOf(arrows));
});

test("an As cell's own colon and semicolon are escaped, since Mermaid ends an unquoted association label at either", () => {
  const d = diagram(withPunctuation(), { shape: "concepts" });
  const bond = d.nodes.find((n) => n.title === "Bond").node;
  const glue = d.nodes.find((n) => n.title === "Glue").node;
  assert.ok(lines(d).includes(`  ${bond} --> ${glue} : one, a#58; b#59; c`), d.mermaid);
  assert.deepEqual(d.links.find((l) => l.from === bond && l.to === glue), { from: bond, to: glue, label: "one, a: b; c" });
  const quoted = d.nodes.find((n) => n.title === "Quoted").node;
  assert.ok(lines(d).includes(`  ${quoted} --> ${glue} : one, the #quot;glue#quot;#59; a`), d.mermaid);
});

// The model's own parser reads every field one line at a time, so a raw value can never carry a
// line break through it; `plain()` is the fold a raw link label would still need if one ever did,
// the same fold `label()` applies before its own escaping, tested directly since a fixture holding
// a real line break cannot reach a link through the parser to prove it end to end.
test("plain() folds a line break and its surrounding spaces to one space, the fold a raw link label keeps", () => {
  assert.equal(plain("Reviewer\nSecond"), "Reviewer Second");
  assert.equal(plain("Reviewer \r\n  Second"), "Reviewer Second");
  assert.equal(plain("Reviewer, Second"), "Reviewer, Second");
  assert.equal(label("a\nb"), plain(label("a\nb")), "label()'s own fold matches plain()'s");
});

test("a process draws its phases in its table's order, who executes each, and each gate with its approvers", () => {
  const d = diagram(s, { shape: "process", id: I("processes/delivery") });
  assert.deepEqual([d.title, d.edges, d.omitted], ["Delivery", 4, 0]);
  assert.deepEqual(lines(d), [
    "flowchart LR",
    '  n0["<b>Specify</b><br/><small>Backend Engineer</small>"]', '  n1["<b>Build</b><br/><small>Backend Engineer, Reviewer</small>"]', '  n2["<b>Release</b><br/><small>Reviewer</small>"]',
    '  n0 -->|"Reviewer"| n1', '  n1 -->|"Reviewer"| n2',
    '  n0 -.->|"Reviewer: reshaped"| n0',
    '  n1 -.->|"Reviewer: reworked"| n1',
    "  stop((Stop))",
    '  n0 -.->|"Reviewer: dropped"| stop',
    '  n1 -.->|"Reviewer: abandoned"| stop',
    '  n2 -.->|"Reviewer: rolled back"| stop',
    "  classDef stop fill:none,stroke-dasharray:3 3",
    "  class stop stop",
  ]);
  assert.deepEqual(ids(d), [["n0", I("processes/delivery/phases/specify")], ["n1", I("processes/delivery/phases/build")], ["n2", I("processes/delivery/phases/release")]]);
  assert.deepEqual(d.links, [
    { from: "n0", to: "n1", label: "Reviewer" }, { from: "n1", to: "n2", label: "Reviewer" },
    { from: "n0", to: "n0", label: "Reviewer: reshaped" }, { from: "n1", to: "n1", label: "Reviewer: reworked" },
  ]);
});

test("rows to one phase merge into one arrow, in table order, escaped in the picture and raw in links; no stop row, no Stop node", () => {
  const d = diagram(withBackFlows(), { shape: "process", id: I("processes/delivery") });
  assert.deepEqual(lines(d).slice(6), [
    '  n0 -.->|"Reviewer: reshaped"| n0',
    '  n1 -.->|"Reviewer: respecified, held #quot;for now#quot; #lt;#35;1#gt;"| n0',
    '  n2 -.->|"Reviewer: held"| n2',
  ]);
  assert.ok(!d.mermaid.includes("stop"), d.mermaid);
  assert.deepEqual(d.links.slice(2), [
    { from: "n0", to: "n0", label: "Reviewer: reshaped" },
    { from: "n1", to: "n0", label: 'Reviewer: respecified, held "for now" <#1>' },
    { from: "n2", to: "n2", label: "Reviewer: held" },
  ]);
  assert.equal(d.edges, 6);
});

test("a site's model.json, the parser's entities and edges with no schemas, draws the tool's own process picture", () => {
  const { entities, edges, commit, repo } = withBackFlows();
  const { model, shape, ...drawn } = diagram(withBackFlows(), { shape: "process", id: I("processes/delivery") });
  assert.deepEqual(processDiagram(structuredClone({ entities, edges, commit, repo }), I("processes/delivery")), drawn);
});

test("the Stop node is never a node a client links, and its arrows are never links", () => {
  const d = diagram(s, { shape: "process", id: I("processes/delivery") });
  assert.ok(d.nodes.every((n) => n.node !== "stop"));
  assert.ok(d.links.every((l) => l.to !== "stop" && l.from !== "stop"));
});

test("a phase with no If not met section, as on an older core, draws exactly today's picture", () => {
  const old = structuredClone(exampleSnapshot());
  for (const e of old.entities) if (e.type === "phase") e.sections = e.sections.filter((x) => x.heading !== "If not met");
  old.edges = old.edges.filter((x) => x.via !== "If not met.Leads to");
  const d = diagram(old, { shape: "process", id: I("processes/delivery") });
  assert.deepEqual(lines(d), [
    "flowchart LR",
    '  n0["<b>Specify</b><br/><small>Backend Engineer</small>"]', '  n1["<b>Build</b><br/><small>Backend Engineer, Reviewer</small>"]', '  n2["<b>Release</b><br/><small>Reviewer</small>"]',
    '  n0 -->|"Reviewer"| n1', '  n1 -->|"Reviewer"| n2',
  ]);
  assert.equal(d.edges, 2);
});

test("a neighborhood draws one hop both ways, the smallest groups first", () => {
  // The landscape pack's example (meta-model 0.89.0) holds the concept in two places the
  // neighborhood now draws: a data object that realizes it and two systems that hold it; the flow
  // pack's example (0.100.0) adds a flow data object that realizes it too.
  const d = diagram(s, { shape: "neighborhood", id: I("concepts/invoice") });
  assert.deepEqual([d.title, d.edges, d.omitted], ["Invoice", 12, 0]);
  assert.deepEqual(lines(d), [
    "flowchart LR",
    '  n0["<small>«concept»</small><br/><b>Invoice</b>"]', '  n1["<small>«domain»</small><br/>Invoicing"]', '  n2["<small>«source»</small><br/>Local"]',
    '  n3["<small>«concept»</small><br/>Credit note"]', '  n4["<small>«system»</small><br/>Billing service"]', '  n5["<small>«system»</small><br/>Invoice mailer"]',
    '  n6["<small>«feature»</small><br/>Billing run"]', '  n7["<small>«feature»</small><br/>Credit notes"]', '  n8["<small>«flow-data-object»</small><br/>Disputed invoice"]',
    '  n9["<small>«data-object»</small><br/>Invoice record"]', '  n10["<small>«concept»</small><br/>Billing period"]', '  n11["<small>«concept»</small><br/>Customer"]',
    '  n12["<small>«concept»</small><br/>Invoice line"]',
    '  n0 -->|"domain"| n1', '  n0 -->|"source"| n2', '  n3 -->|"Relations.Concept"| n0', '  n4 -->|"Holds.Concept"| n0',
    '  n5 -->|"Holds.Concept"| n0', '  n6 -->|"concepts"| n0', '  n7 -->|"concepts"| n0', '  n8 -->|"realizes"| n0',
    '  n9 -->|"realizes"| n0', '  n0 -->|"Relations.Concept"| n10', '  n0 -->|"Relations.Concept"| n11', '  n0 -->|"Relations.Concept"| n12',
  ]);
  assert.deepEqual(d.nodes[0], { node: "n0", id: I("concepts/invoice"), title: "Invoice", type: "concept" });
  assert.deepEqual(d.links, [
    { from: "n0", to: "n1", label: "domain" }, { from: "n0", to: "n2", label: "source" },
    { from: "n3", to: "n0", label: "Relations.Concept" }, { from: "n4", to: "n0", label: "Holds.Concept" },
    { from: "n5", to: "n0", label: "Holds.Concept" }, { from: "n6", to: "n0", label: "concepts" },
    { from: "n7", to: "n0", label: "concepts" }, { from: "n8", to: "n0", label: "realizes" },
    { from: "n9", to: "n0", label: "realizes" }, { from: "n0", to: "n10", label: "Relations.Concept" },
    { from: "n0", to: "n11", label: "Relations.Concept" }, { from: "n0", to: "n12", label: "Relations.Concept" },
  ]);
  assert.ok(d.links.every((l) => l.from === "n0" || l.to === "n0"), "every link of the neighborhood touches the middle");
});

test("two rows drawing one edge are one arrow that says how many", () => {
  const d = diagram(s, { shape: "neighborhood", id: I("concepts/contract") });
  assert.ok(lines(d).includes('  n0 -->|"Relations.Concept ×2"| n4'), d.mermaid);
  assert.equal(d.nodes[4].id, I("concepts/customer"));
  assert.equal(d.edges, 9);
  assert.deepEqual(d.links.find((l) => l.to === "n4" || l.from === "n4"), { from: "n0", to: "n4", label: "Relations.Concept ×2" });
});

test("past the cap a neighborhood leaves out the largest group whole and names it", () => {
  const hub = withHub({ out: 60, into: 5 });
  const d = diagram(hub, { shape: "neighborhood", id: idAt(hub, "concepts/hub") });
  assert.deepEqual([d.nodes.length, d.edges, d.omitted], [7, 6, 60]);
  assert.deepEqual(lines(d).slice(-2), ['  more["+60: Relations.Concept"]', "  n0 -.- more"]);
  assert.ok(!d.nodes.some((n) => n.node === "more"));
  assert.equal(d.links.length, 6);
  assert.ok(!d.links.some((l) => l.from === "more" || l.to === "more"));
});

test("at the cap nothing is left out", () => {
  const hub = withHub({ out: DIAGRAM_CAP - 6, into: 5 });
  const d = diagram(hub, { shape: "neighborhood", id: idAt(hub, "concepts/hub") });
  assert.deepEqual([d.nodes.length, d.omitted], [DIAGRAM_CAP + 1, 0]);
  assert.ok(!d.mermaid.includes("more"));
});

test("a busy entity of the reference instance is drawn within the cap and says what it left out", () => {
  const i = instanceSnapshot();
  // Named by address, which reaches the profile whether or not the instance carries ids.
  const d = diagram(i, { shape: "neighborhood", id: "profiles/robert-blust" });
  assert.ok(d.nodes.length <= DIAGRAM_CAP + 1, `${d.nodes.length} nodes`);
  assert.ok(d.omitted > 0);
  assert.equal(lines(d).at(-1), "  n0 -.- more");
});

test("a self-reference is not drawn, an entity reached both ways is one node, and an odd title stays a label", () => {
  const loops = withLoops();
  const d = diagram(loops, { shape: "neighborhood", id: idAt(loops, "concepts/loop") });
  const odd = label(ODD);
  assert.equal(odd, "Partner #quot;A#quot; #lt;B#gt; #35;1 --#gt; C");
  assert.deepEqual(lines(d), [
    "flowchart LR", '  n0["<small>«concept»</small><br/><b>Loop</b>"]', `  n1["<small>«concept»</small><br/>${odd}"]`, '  n2["<small>«source»</small><br/>Local"]',
    '  n0 -->|"Relations.Concept"| n1', '  n0 -->|"source"| n2', '  n1 -->|"Relations.Concept"| n0',
  ]);
  assert.equal(d.nodes[1].title, ODD, "nodes carry the title as written, not escaped");
  const escapes = ["#quot;", "#lt;", "#gt;", "#35;", "#58;", "#59;", "#96;"];
  assert.ok(d.links.every((l) => escapes.every((esc) => !l.label.includes(esc))), "no link label carries a Mermaid escape");
  assert.equal(d.links.length, lines(d).filter((l) => l.includes("-->")).length);
});

test("every link's ends are drawn nodes, and the link count matches the arrow lines, over every shape", () => {
  for (const d of [
    diagram(s, { shape: "concepts" }),
    diagram(s, { shape: "process", id: I("processes/delivery") }),
    diagram(s, { shape: "neighborhood", id: I("concepts/invoice") }),
    diagram(s, { shape: "schema" }),
    diagram(s, { shape: "schema", type: "profile" }),
  ]) {
    const known = new Set(d.nodes.map((n) => n.node));
    for (const l of d.links) { assert.ok(known.has(l.from), l.from); assert.ok(known.has(l.to), l.to); }
    // A process's dashed arrow into the Stop node is an arrow line but never a link, since the
    // Stop node is no entity; every other arrow line, solid or dashed, is exactly one link.
    assert.equal(d.links.length, lines(d).filter((line) => /-->|\.\.>|--\*|-\.->/.test(line) && !line.endsWith(" stop")).length);
    // A concepts or process diagram holds one type throughout, which its caption already says,
    // so only a neighborhood's nodes carry a stereotype.
    if (d.shape !== "neighborhood") assert.ok(!d.mermaid.includes("«"), d.mermaid);
  }
});

test("the arguments each shape does not take, needs or cannot use are refused by name", () => {
  refused(() => diagram(s, { shape: "graph" }), "invalid_argument", { argument: "shape", reason: "one of concepts, process, neighborhood, schema, context, aggregate, flow, lifecycle, organization, system, holds, usecase, scenario, requirements, steps" });
  refused(() => diagram(s, { shape: "schema", id: "core/phase" }), "invalid_argument", { argument: "id", reason: "not taken by schema" });
  refused(() => diagram(s, { shape: "concepts", type: "phase" }), "invalid_argument", { argument: "type", reason: "not taken by concepts" });
  refused(() => diagram(s, { shape: "schema", domain: I("domains/pricing") }), "invalid_argument", { argument: "domain", reason: "not taken by schema" });
  refused(() => diagram(s, { shape: "schema", type: "nothing" }), "unknown_type");
  refused(() => diagram(s, { shape: "concepts", id: I("concepts/invoice") }), "invalid_argument", { argument: "id", reason: "not taken by concepts" });
  refused(() => diagram(s, { shape: "process", id: I("processes/delivery"), domain: I("domains/pricing") }), "invalid_argument", { argument: "domain", reason: "not taken by process" });
  refused(() => diagram(s, { shape: "neighborhood" }), "invalid_argument", { argument: "id", reason: "needed by neighborhood" });
  refused(() => diagram(s, { shape: "process", id: I("concepts/invoice") }), "invalid_argument", { argument: "id", reason: "not a process" });
  refused(() => diagram(s, { shape: "concepts", domain: I("concepts/invoice") }), "invalid_argument", { argument: "domain", reason: "not a domain" });
  refused(() => diagram(s, { shape: "process", id: "nothing/here" }), "unknown_entity", { id: "nothing/here" });
  refused(() => diagram(instanceSnapshot(), { shape: "concepts" }), "unknown_type");
});

test("a diagram with nothing to draw, or more than it holds, is refused rather than cut", () => {
  const n = withNothingToDraw();
  refused(() => diagram(n, { shape: "concepts", domain: idAt(n, "domains/support") }), "cannot_draw", { shape: "concepts", reason: "empty", nodes: 0, limit: DIAGRAM_CAP });
  refused(() => diagram(n, { shape: "process", id: idAt(n, "processes/intake") }), "cannot_draw", { shape: "process", reason: "empty", nodes: 0, limit: DIAGRAM_CAP });
  refused(() => diagram(withHub({ out: 60, into: 5 }), { shape: "concepts" }), "cannot_draw", { shape: "concepts", reason: "too_large", nodes: 74, limit: DIAGRAM_CAP });
});

test("the too-large hint to name a domain is said only when none was given", () => {
  let whole;
  try { diagram(withHub({ out: 60, into: 5 }), { shape: "concepts" }); assert.fail("expected a refusal"); } catch (e) { whole = e; }
  assert.match(whole.message, /name a domain/);

  // A too-large fixture that is already domain-filtered is costly to build, so the message
  // builder is asserted on directly here, with the same shape, reason and node count as above.
  const filtered = cannot("concepts", "too_large", 74, { id: I("domains/pricing"), name: "Pricing" });
  assert.doesNotMatch(filtered.message, /name a domain/);
  assert.deepEqual(filtered.details, { shape: "concepts", reason: "too_large", nodes: 74, limit: DIAGRAM_CAP });
});

test("a concept outside the domain that belongs to no domain is drawn by its title alone", () => {
  const n = withNothingToDraw();
  const d = diagram(n, { shape: "concepts", domain: I("domains/pricing") });
  const stray = d.nodes.find((x) => x.id === idAt(n, "concepts/stray"));
  assert.ok(d.mermaid.split("\n").includes(`  class ${stray.node}["Stray"]`), d.mermaid);
});

test("the schemas draw every type of core, each declared reference with its multiplicity and each nesting, and leave out what every type declares", () => {
  // The example takes four packs since meta-model 0.100.0 (the flow pack), and its 53 types are
  // more than one picture holds, so the schemas with no unit draw core alone, 37 types here.
  const d = diagram(s, { shape: "schema" });
  assert.equal(d.title, "core");
  assert.equal(d.unit, "core");
  assert.deepEqual(d.nodes.map((n) => n.title), s.schemas.filter((x) => x.address.startsWith("core/")).map((x) => typeOfAddress(x.address)).sort());
  assert.deepEqual(d.nodes[0], { node: "n0", id: "core/achievement-kind", title: "achievement-kind", type: "schema",
    url: `https://github.com/companygraph/meta-model/blob/${COMMIT}/core/achievement-kind-schema.md` });
  // Every type but the source's own declares `source`, so it is said once and drawn by none,
  // though the source type is still a class.
  assert.deepEqual(d.everyType, [{ via: "source", to: "source", multiplicity: "1" }]);
  assert.ok(!d.links.some((l) => l.label.startsWith("source ")), d.mermaid);
  assert.ok(d.nodes.some((n) => n.title === "source"));
  const at = (t) => d.nodes.find((n) => n.title === t).node;
  // Solid where the reference must resolve, dashed where it may stay a fact or only qualifies.
  assert.ok(lines(d).includes(`  ${at("experience")} --> "0..*" ${at("skill")} : skills`), d.mermaid);
  assert.ok(lines(d).includes(`  ${at("experience")} ..> "0..1" ${at("identity")} : organization`), d.mermaid);
  assert.ok(lines(d).includes(`  ${at("profile")} ..> "0..*" ${at("proficiency-level")} : Skills.Level`), d.mermaid);
  assert.ok(lines(d).includes(`  ${at("feature")} --> "1..*" ${at("product")} : products`), d.mermaid);
  assert.ok(lines(d).includes(`  ${at("experience")} --* ${at("profile")} : nested-in`), d.mermaid);
  assert.deepEqual(d.links.find((l) => l.label === "nested-in"), { from: at("experience"), to: at("profile"), label: "nested-in" });
  assert.equal(d.edges, d.links.length);
  assert.ok(d.omitted >= d.nodes.length, "every left-out source declaration is counted");
  assert.ok(!d.mermaid.includes("«"), d.mermaid);
});

test("a type narrows the schemas to itself, what it declares, what declares it and what it nests with", () => {
  const d = diagram(s, { shape: "schema", type: "phase" });
  assert.deepEqual([d.title, d.edges, d.omitted], ["phase", 10, 1]);
  assert.deepEqual(lines(d), [
    "classDiagram",
    '  class n0["phase"]', '  class n1["process"]', '  class n2["seat"]', '  class n3["track"]',
    '  n0 --> "0..*" n3 : Activities.Track', '  n0 --> "0..*" n0 : If not met.Leads to', '  n0 --> "1" n2 : escalation-authority', '  n0 --> "1..*" n2 : executed-by',
    '  n0 --> "1..*" n2 : gate-approvers', '  n0 --> "0..1" n0 : gate-to', '  n0 --> "1" n2 : owner',
    '  n0 --> "0..*" n2 : supported-by', '  n1 --> "0..*" n0 : Phases.Phase', "  n0 --* n1 : nested-in",
  ]);
  assert.deepEqual(d.links.at(0), { from: "n0", to: "n3", label: "Activities.Track 0..*" });
  assert.deepEqual(d.links.at(-1), { from: "n0", to: "n1", label: "nested-in" });
});

test("the source type narrowed draws itself alone and counts every declaration to it as left out", () => {
  const d = diagram(s, { shape: "schema", type: "source" });
  assert.deepEqual([d.nodes.length, d.edges, d.omitted], [1, 0, s.schemas.length - 1]);
});

// The meta-model a unit at a time: core, or one pack. A unit's picture is its own types and what
// they declare, so a pack reaches into core and core never into a pack.
const unitOf = (snap) => Object.fromEntries(snap.schemas.map((x) => [typeOfAddress(x.address), x.address.slice(0, x.address.indexOf("/"))]));
const unitsOf = (snap) => {
  const count = {};
  for (const u of Object.values(unitOf(snap))) count[u] = (count[u] || 0) + 1;
  return Object.keys(count).sort((a, b) => (a === "core" ? -1 : b === "core" ? 1 : a < b ? -1 : 1)).map((unit) => ({ unit, types: count[unit] }));
};

test("a unit narrows the schemas to its own types and what they declare", () => {
  const d = diagram(s, { shape: "schema", unit: "landscape" }), of = unitOf(s);
  assert.deepEqual([d.title, d.unit], ["landscape", "landscape"]);
  assert.deepEqual(d.nodes.filter((n) => of[n.title] === "landscape").map((n) => n.title), Object.keys(of).filter((t) => of[t] === "landscape").sort());
  const titled = Object.fromEntries(d.nodes.map((n) => [n.node, n.title]));
  assert.ok(d.links.length > 0);
  assert.ok(d.links.every((l) => of[titled[l.from]] === "landscape"), "a line starts at a type of the unit");
  assert.ok(d.nodes.some((n) => of[n.title] === "core"), "the pack reaches into core");
  for (const n of d.nodes) if (of[n.title] !== "landscape") assert.ok(d.links.some((l) => l.to === n.node), `${n.title} is drawn and reached by nothing`);
  assert.deepEqual(d.units, unitsOf(s));
  assert.equal(d.edges, d.links.length);
});

test("core as a unit draws core alone", () => {
  const d = diagram(s, { shape: "schema", unit: "core" }), of = unitOf(s);
  assert.deepEqual([d.title, d.unit], ["core", "core"]);
  assert.deepEqual(d.nodes.map((n) => n.title), Object.keys(of).filter((t) => of[t] === "core").sort());
  assert.ok(lines(d).includes(`  ${d.nodes.find((n) => n.title === "experience").node} --* ${d.nodes.find((n) => n.title === "profile").node} : nested-in`), d.mermaid);
});

test("a meta-model within the limit is drawn whole, and says which units it is made of", () => {
  // The reference instance takes no pack, so its 16 types are drawn whole. The example takes four
  // packs since meta-model 0.100.0 and holds 53 types, past the limit of 50: the schemas with no
  // unit then draw core alone, 37 types, and name flow, landscape, organization and requirements.
  const whole = instanceSnapshot(), d = diagram(whole, { shape: "schema" });
  assert.equal(d.unit, undefined);
  assert.deepEqual(d.units, unitsOf(whole));
  assert.deepEqual(d.units, [{ unit: "core", types: 16 }]);
  const example = diagram(s, { shape: "schema" });
  assert.deepEqual([example.unit, example.nodes.length], ["core", 37]);
  assert.deepEqual(example.units.map((u) => u.unit), ["core", "flow", "landscape", "organization", "requirements"]);
  assert.equal(diagram(s, { shape: "schema", type: "phase" }).unit, undefined);
  assert.equal(diagram(s, { shape: "concepts" }).units, undefined);
});

test("a meta-model past the limit draws core alone and names the units it left out", () => {
  const big = withEveryPack(), of = unitOf(big);
  assert.ok(Object.keys(of).length > DIAGRAM_CAP, "the fixture no longer holds more types than a picture");
  const d = diagram(big, { shape: "schema" });
  assert.deepEqual([d.title, d.unit], ["core", "core"]);
  assert.ok(d.nodes.every((n) => of[n.title] === "core"));
  assert.deepEqual(d.units, unitsOf(big));
  assert.deepEqual(d.units.map((u) => u.unit), ["core", "flow", "landscape", "organization", "requirements", "software"]);
  assert.equal(d.mermaid, diagram(big, { shape: "schema", unit: "core" }).mermaid);
  assert.equal(diagram(big, { shape: "schema", unit: "software" }).unit, "software");
  assert.equal(diagram(big, { shape: "schema", type: "phase" }).title, "phase");
});

test("a unit the model does not have, a unit beside a type and a unit for another shape are refused by name", () => {
  refused(() => diagram(s, { shape: "schema", unit: "software" }), "invalid_argument", { argument: "unit", reason: "one of core, flow, landscape, organization, requirements" });
  refused(() => diagram(s, { shape: "schema", type: "phase", unit: "core" }), "invalid_argument", { argument: "unit", reason: "not taken with type" });
  refused(() => diagram(s, { shape: "concepts", unit: "core" }), "invalid_argument", { argument: "unit", reason: "not taken by concepts" });
});

test("a schema node links nowhere where the repository or the commit is not known", () => {
  const d = diagram({ ...s, commit: null }, { shape: "schema", type: "phase" });
  assert.ok(d.nodes.every((n) => n.url === null));
});

test("the too-large hint for the schemas is to name a type, said only when none was given", () => {
  assert.match(cannot("schema", "too_large", 60).message, /name a type to draw part of it/);
  assert.doesNotMatch(cannot("schema", "too_large", 60, "phase").message, /name a type/);
});

// The software pack's pictures, over a pack instance built for them. A context map is drawn from
// the Relationships rows on both sides of the context, one hop out.
const B = withContexts();
const K = CONTEXT_IDS;

test("a context map draws its neighbours one hop out, upstream above downstream, each arrow labeled by its pattern", () => {
  const d = diagram(B, { shape: "context", id: CONTEXT_ID });
  assert.deepEqual([d.shape, d.title, d.edges, d.omitted], ["context", "Quoting", 4, 0]);
  assert.deepEqual(lines(d), [
    "flowchart TB",
    '  n0["<small>«bounded-context» · core</small><br/><b>Quoting</b>"]',
    '  n1["<small>«bounded-context» · supporting</small><br/>Catalog"]',
    '  n2["<small>«bounded-context» · core</small><br/>Invoicing"]',
    '  n3["<small>«bounded-context» · generic</small><br/>Ordering"]',
    '  n1 -->|"U → D · conformist"| n0',
    '  n2 <-->|"shared kernel"| n0',
    '  n0 -->|"U → D · customer/supplier"| n3',
  ]);
  assert.deepEqual(ids(d), [["n0", CONTEXT_ID], ["n1", K.catalog], ["n2", K.invoicing], ["n3", K.ordering]]);
  assert.deepEqual(d.nodes.map((n) => n.type), ["bounded-context", "bounded-context", "bounded-context", "bounded-context"]);
  assert.deepEqual(d.links, [
    { from: "n1", to: "n0", label: "U → D · conformist" },
    { from: "n2", to: "n0", label: "shared kernel" },
    { from: "n0", to: "n3", label: "U → D · customer/supplier" },
  ]);
});

test("a symmetric pattern named from both sides is one arrow, from either side's map", () => {
  const d = diagram(B, { shape: "context", id: K.invoicing });
  assert.deepEqual([d.title, d.edges], ["Invoicing", 2]);
  assert.deepEqual(lines(d).slice(1), [
    '  n0["<small>«bounded-context» · core</small><br/><b>Invoicing</b>"]',
    '  n1["<small>«bounded-context» · core</small><br/>Quoting"]',
    '  n0 <-->|"shared kernel"| n1',
  ]);
});

test("a symmetric arrow reads the same whichever row comes first", () => {
  const flipped = structuredClone(B);
  flipped.edges.reverse();
  for (const id of [K.invoicing, CONTEXT_ID]) {
    const [x, y] = [diagram(B, { shape: "context", id }), diagram(flipped, { shape: "context", id })];
    assert.deepEqual([y.mermaid, y.links], [x.mermaid, x.links]);
  }
});

test("two rows that disagree each keep their own arrow", () => {
  const d = diagram(withContexts({ disagree: true }), { shape: "context", id: CONTEXT_ID });
  assert.equal(d.edges, 5);
  assert.deepEqual(lines(d).slice(5), [
    '  n1 -->|"U → D · conformist"| n0',
    '  n1 <-->|"partnership"| n0',
    '  n2 <-->|"shared kernel"| n0',
    '  n0 -->|"U → D · customer/supplier"| n3',
  ]);
});

test("a context with no relationship is a map of one node", () => {
  const d = diagram(B, { shape: "context", id: K.archive });
  assert.deepEqual([lines(d), d.links, d.edges], [["flowchart TB", '  n0["<small>«bounded-context» · generic</small><br/><b>Archive</b>"]'], [], 0]);
});

test("a context naming itself draws no arrow to itself", () => {
  const self = structuredClone(B);
  self.edges.push({ from: CONTEXT_ID, via: "Relationships.Context", to: CONTEXT_ID, attrs: { Pattern: "conformist" } });
  assert.equal(diagram(self, { shape: "context", id: CONTEXT_ID }).mermaid, diagram(B, { shape: "context", id: CONTEXT_ID }).mermaid);
});

test("a context map holds fifty nodes, its middle among them, and refuses one more", () => {
  assert.equal(diagram(withContexts({ crowd: 46 }), { shape: "context", id: CONTEXT_ID }).nodes.length, 50);
  refused(() => diagram(withContexts({ crowd: 47 }), { shape: "context", id: CONTEXT_ID }), "cannot_draw", { shape: "context", reason: "too_large", nodes: 51, limit: DIAGRAM_CAP });
});

test("a context map is refused for an id of another type, and where the pack is not taken", () => {
  refused(() => diagram(B, { shape: "context", id: K.quote }), "invalid_argument", { argument: "id", reason: "not a bounded-context" });
  refused(() => diagram(B, { shape: "context" }), "invalid_argument", { argument: "id", reason: "needed by context" });
  refused(() => diagram(s, { shape: "context", id: "nothing/here" }), "unknown_type");
});

// An aggregate is drawn from its root, its members and the events that name it: what it holds,
// never what its root merely reaches.
test("an aggregate draws its root and members with their kinds and attributes, the cardinalities, and its events", () => {
  const d = diagram(B, { shape: "aggregate", id: K.quote });
  assert.deepEqual([d.shape, d.title, d.edges, d.omitted], ["aggregate", "Quote", 6, 0]);
  assert.deepEqual(lines(d), [
    "classDiagram",
    '  class n0["Quote"] {', "    <<aggregate root>>", "    Number : string", "    Total : Money",
    "    Note #quot;a#quot; #35;1#58; #123;x#125; : string", "  }",
    '  class n1["Quote line"] {', "    <<entity>>", "    Quantity : number", "  }",
    '  class n2["Money"] {', "    <<value object>>", "    Amount : decimal", "    Currency : ISO 4217 code", "  }",
    '  class n3["Discount"] {', "    <<value object>>", "  }",
    '  class n4["Quote accepted"] {', "    <<domain event>>", "  }",
    '  class n5["Quote sent"] {', "    <<domain event>>", "  }",
    '  n0 *-- "1..*" n1', '  n0 *-- "1" n2', "  n0 *-- n3", "  n1 --> n2 : one",
    "  n0 ..> n4 : emits", "  n0 ..> n5 : emits",
  ]);
  assert.deepEqual(ids(d), [["n0", K.quoteDesign], ["n1", K.lineDesign], ["n2", K.money], ["n3", K.discount], ["n4", K.accepted], ["n5", K.sent]]);
  assert.ok(!d.nodes.some((n) => n.id === K.customer), "Customer is reached by the root, never held");
  assert.deepEqual(d.links, [
    { from: "n0", to: "n1", label: "1..*" }, { from: "n0", to: "n2", label: "1" }, { from: "n0", to: "n3", label: "" },
    { from: "n1", to: "n2", label: "one" }, { from: "n0", to: "n4", label: "emits" }, { from: "n0", to: "n5", label: "emits" },
  ]);
});

test("a context's id draws every aggregate it holds in one picture, a term two of them hold drawn once", () => {
  const d = diagram(B, { shape: "aggregate", id: CONTEXT_ID });
  assert.deepEqual([d.title, d.edges], ["Quoting", 7]);
  assert.deepEqual(d.nodes.map((n) => n.title), ["Price list", "Money", "Quote", "Quote line", "Discount", "Quote accepted", "Quote sent"]);
  assert.deepEqual(lines(d).filter((l) => /\*--|-->|\.\.>/.test(l)), [
    '  n0 *-- "*" n1', '  n2 *-- "1..*" n3', '  n2 *-- "1" n1', "  n2 *-- n4", "  n3 --> n1 : one",
    "  n2 ..> n5 : emits", "  n2 ..> n6 : emits",
  ]);
});

test("a root that another aggregate of the context holds is drawn once, as a root, joined to both", () => {
  const both = structuredClone(B);
  const list = both.entities.find((e) => e.id === K.priceList);
  list.fields.members = ["Money", "Quote"];
  both.edges.push({ from: K.priceList, via: "members", to: K.quoteDesign, attrs: {} });
  const d = diagram(both, { shape: "aggregate", id: CONTEXT_ID });
  const quote = d.nodes.filter((n) => n.id === K.quoteDesign);
  assert.equal(quote.length, 1);
  const at = lines(d).indexOf(`  class ${quote[0].node}["Quote"] {`);
  assert.equal(lines(d)[at + 1], "    <<aggregate root>>");
  assert.ok(lines(d).includes(`  n0 *-- ${quote[0].node}`), d.mermaid);
});

test("an aggregate holds fifty nodes and refuses one more; a context with none, or another type, is refused", () => {
  assert.equal(diagram(withContexts({ crowd: 44 }), { shape: "aggregate", id: K.quote }).nodes.length, 50);
  refused(() => diagram(withContexts({ crowd: 45 }), { shape: "aggregate", id: K.quote }), "cannot_draw", { shape: "aggregate", reason: "too_large", nodes: 51, limit: DIAGRAM_CAP });
  refused(() => diagram(B, { shape: "aggregate", id: K.archive }), "cannot_draw", { shape: "aggregate", reason: "empty", nodes: 0, limit: DIAGRAM_CAP });
  const rootless = structuredClone(B);
  rootless.edges = rootless.edges.filter((x) => !(x.via === "root" && x.from === K.priceList));
  refused(() => diagram(rootless, { shape: "aggregate", id: K.priceList }), "cannot_draw", { shape: "aggregate", reason: "empty", nodes: 0, limit: DIAGRAM_CAP });
  refused(() => diagram(B, { shape: "aggregate", id: K.money }), "invalid_argument", { argument: "id", reason: "not an aggregate or a bounded-context" });
  refused(() => diagram(s, { shape: "aggregate", id: "nothing/here" }), "unknown_type");
});

// The flow and the lifecycle are read from an aggregate's handled commands and state transitions.
// `edited` is the context fixture with one aggregate's tables and the edges its commands draw replaced.
const edited = (aggregateId, { commands, transitions, edges }) => {
  const m = structuredClone(B);
  const a = m.entities.find((x) => x.id === aggregateId);
  const put = (heading, rows) => { if (rows) for (const t of a.sections.find((x) => x.heading === heading).tables) t.rows = rows; };
  put("Handled commands", commands);
  put("State transitions", transitions);
  for (const sec of a.sections) if (sec.table) sec.table = sec.tables[0];
  if (edges) m.edges = m.edges.filter((x) => !(x.via === "Handled commands.Emits" && x.from === aggregateId)).concat(edges);
  return m;
};
const emits = (from, to, command, when = "") => ({ from, to, via: "Handled commands.Emits", attrs: { Command: command, When: when, Description: "" } });

test("a flow draws each command sent to the aggregate and the events it emits, a command of several rows an alt", () => {
  const d = diagram(B, { shape: "flow", id: K.quote });
  assert.deepEqual([d.shape, d.title, d.edges, d.omitted], ["flow", "Quote", 2, 0]);
  assert.equal(d.mermaid, [
    "sequenceDiagram", "  participant caller as Caller", "  participant n0 as Quote",
    "  caller->>n0: Send quote", "  n0--)caller: Quote sent",
    "  caller->>n0: Accept quote", "  alt the customer signs before it expires", "    n0--)caller: Quote accepted",
    "  else it has expired (INV-T1)", "    Note over n0: —", "  end",
  ].join("\n"));
  assert.deepEqual(ids(d), [["n0", K.quote], ["n1", K.sent], ["n2", K.accepted]]);
  assert.deepEqual(d.nodes.map((n) => n.title), ["Quote", "Quote sent", "Quote accepted"]);
  assert.deepEqual(d.links, [{ from: "n0", to: "n1", label: "Send quote" }, { from: "n0", to: "n2", label: "Accept quote · the customer signs before it expires" }]);
});

test("a context's flow draws its aggregates in name order, one with a command and no answer included", () => {
  const d = diagram(B, { shape: "flow", id: CONTEXT_ID });
  assert.deepEqual(lines(d).slice(0, 6), ["sequenceDiagram", "  participant caller as Caller", "  participant n0 as Price list", "  participant n1 as Quote", "  caller->>n0: Publish price list", "  caller->>n1: Send quote"]);
  assert.deepEqual(ids(d).slice(0, 2), [["n0", K.priceList], ["n1", K.quote]]);
  assert.equal(d.links.length, 2);
});

test("a command whose rows all name no event draws its message and empty branches, never a refusal", () => {
  const m = edited(K.quote, { commands: [["Close", "", "it is paid", ""], ["Close", "", "it is void", ""]], edges: [] });
  const d = diagram(m, { shape: "flow", id: K.quote });
  assert.equal(d.mermaid, ["sequenceDiagram", "  participant caller as Caller", "  participant n0 as Quote", "  caller->>n0: Close",
    "  alt it is paid", "    Note over n0: —", "  else it is void", "    Note over n0: —", "  end"].join("\n"));
  assert.deepEqual([d.links, d.nodes.length, d.edges], [[], 1, 0]);
});

test("one event two commands emit is two links, each labeled with its own command", () => {
  const m = edited(K.quote, {
    commands: [["Send quote", "Quote sent", "", ""], ["Resend quote", "Quote sent", "", ""]],
    edges: [emits(K.quote, K.sent, "Send quote"), emits(K.quote, K.sent, "Resend quote")],
  });
  const d = diagram(m, { shape: "flow", id: K.quote });
  assert.deepEqual(d.links, [{ from: "n0", to: "n1", label: "Send quote" }, { from: "n0", to: "n1", label: "Resend quote" }]);
  assert.equal(d.nodes.length, 2);
});

test("one command naming the same event under two Whens draws two messages in its alt and two labeled links", () => {
  const m = edited(K.quote, {
    commands: [["Accept quote", "Quote accepted", "by the customer", ""], ["Accept quote", "Quote accepted", "by the agent", ""]],
    edges: [emits(K.quote, K.accepted, "Accept quote", "by the customer"), emits(K.quote, K.accepted, "Accept quote", "by the agent")],
  });
  const d = diagram(m, { shape: "flow", id: K.quote });
  assert.deepEqual(lines(d).slice(3), ["  caller->>n0: Accept quote", "  alt by the customer", "    n0--)caller: Quote accepted", "  else by the agent", "    n0--)caller: Quote accepted", "  end"]);
  assert.deepEqual(d.links, [{ from: "n0", to: "n1", label: "Accept quote · by the customer" }, { from: "n0", to: "n1", label: "Accept quote · by the agent" }]);
  assert.deepEqual([d.nodes.length, d.edges], [2, 2]);
});

test("a flow totalling exactly the cap is drawn", () => {
  const commands = Array.from({ length: DIAGRAM_CAP - 2 }, (_, i) => [`Command ${i}`, "", "", ""]);
  const d = diagram(edited(K.quote, { commands, edges: [] }), { shape: "flow", id: K.quote });
  assert.deepEqual([d.shape, d.nodes.length], ["flow", 1]);
});

test("a flow or a lifecycle past the cap is refused as too large", () => {
  // A flow counts the caller, each participant and each message, so fifty commands and one aggregate make fifty-two.
  const commands = Array.from({ length: DIAGRAM_CAP }, (_, i) => [`Command ${i}`, "", "", ""]);
  refused(() => diagram(edited(K.quote, { commands, edges: [] }), { shape: "flow", id: K.quote }), "cannot_draw", { shape: "flow", reason: "too_large", nodes: DIAGRAM_CAP + 2, limit: DIAGRAM_CAP });
  const transitions = Array.from({ length: DIAGRAM_CAP + 1 }, (_, i) => ["", `Step ${i}`, `State ${i}`]);
  refused(() => diagram(edited(K.quote, { transitions }), { shape: "lifecycle", id: K.quote }), "cannot_draw", { shape: "lifecycle", reason: "too_large", nodes: DIAGRAM_CAP + 1, limit: DIAGRAM_CAP });
});

test("a lifecycle draws the states, a blank From as the start and a state no step leaves as an end", () => {
  const d = diagram(B, { shape: "lifecycle", id: K.quote });
  assert.deepEqual([d.shape, d.title, d.edges, d.omitted, d.links, d.nodes], ["lifecycle", "Quote", 3, 0, [], [{ node: "n0", id: K.quote, title: "Quote", type: "aggregate" }]]);
  assert.equal(d.mermaid, [
    "stateDiagram-v2", '  state "Sent" as s0', '  state "Accepted" as s1', '  state "Expired" as s2',
    "  [*] --> s0 : Send quote", "  s0 --> s1 : Accept quote", "  s0 --> s2", "  s1 --> [*]", "  s2 --> [*]",
  ].join("\n"));
  assert.deepEqual(d.transitions, [
    { aggregate: "Quote", from: null, to: "Sent", command: "Send quote" },
    { aggregate: "Quote", from: "Sent", to: "Accepted", command: "Accept quote" },
    { aggregate: "Quote", from: "Sent", to: "Expired", command: null },
  ]);
});

test("a context's lifecycle wraps each aggregate's states in a composite state under its name", () => {
  const d = diagram(B, { shape: "lifecycle", id: CONTEXT_ID });
  const one = lines(diagram(B, { shape: "lifecycle", id: K.quote })).slice(1).map((l) => `  ${l}`);
  assert.deepEqual(lines(d), ["stateDiagram-v2", '  state "Quote" as n0 {', ...one, "  }"]);
});

test("a state named in two aggregates of one context is two states, one in each composite", () => {
  const m = structuredClone(B);
  const a = m.entities.find((x) => x.id === K.priceList);
  a.sections.push({ heading: "State transitions", text: "", tables: [{ caption: null, columns: ["From", "Command", "To"], rows: [["", "Publish price list", "Sent"]] }] });
  a.sections.at(-1).table = a.sections.at(-1).tables[0];
  const d = diagram(m, { shape: "lifecycle", id: CONTEXT_ID });
  const states = lines(d).filter((l) => l.includes('"Sent"'));
  assert.deepEqual(states, ['    state "Sent" as s0', '    state "Sent" as s1']);
  // Each "Sent" sits inside its own composite: between its opening line and the next closing brace.
  const all = lines(d);
  const open = all.map((l, i) => (/^  state ".*" as n\d+ \{$/.test(l) ? i : -1)).filter((i) => i >= 0);
  assert.equal(open.length, 2);
  open.forEach((from, k) => {
    const to = all.indexOf("  }", from);
    assert.deepEqual(all.slice(from, to).filter((l) => l.includes('"Sent"')), [`    state "Sent" as s${k}`]);
  });
  assert.deepEqual(d.nodes.map((n) => n.node), ["n0", "n1"]);
  assert.equal(d.transitions.length, 4);
});

test("nothing to draw, or another type, is refused by the flow and the lifecycle", () => {
  refused(() => diagram(B, { shape: "flow", id: K.archive }), "cannot_draw", { shape: "flow", reason: "empty", nodes: 0, limit: DIAGRAM_CAP });
  refused(() => diagram(B, { shape: "lifecycle", id: K.priceList }), "cannot_draw", { shape: "lifecycle", reason: "empty", nodes: 0, limit: DIAGRAM_CAP });
  for (const shape of ["flow", "lifecycle"]) {
    refused(() => diagram(B, { shape, id: K.money }), "invalid_argument", { argument: "id", reason: "not an aggregate or a bounded-context" });
    refused(() => diagram(B, { shape }), "invalid_argument", { argument: "id", reason: `needed by ${shape}` });
    refused(() => diagram(s, { shape, id: "nothing/here" }), "unknown_type");
  }
});

test("a When, a command and a state holding a quote, a colon and a semicolon are escaped", () => {
  const odd = 'a "q": b; c';
  const m = edited(K.quote, {
    commands: [[odd, "Quote sent", odd, ""], [odd, "Quote accepted", "or not", ""]],
    transitions: [[odd, odd, odd]],
    edges: [emits(K.quote, K.sent, odd, odd), emits(K.quote, K.accepted, odd, "or not")],
  });
  const flow = diagram(m, { shape: "flow", id: K.quote }).mermaid;
  const life = diagram(m, { shape: "lifecycle", id: K.quote }).mermaid;
  const esc = "a #quot;q#quot;#58; b#59; c";
  assert.ok(flow.includes(`caller->>n0: ${esc}`) && flow.includes(`alt ${esc}`), flow);
  // A state's words sit inside quotes, where only the quote is escaped, as for every quoted label.
  assert.ok(life.includes(`state "a #quot;q#quot;: b; c" as s0`) && life.includes(`s0 --> s0 : ${esc}`), life);
  assert.ok(!/[^#]"q"|: b;/.test(flow), flow);
});

// The organization: the example's Beacon Systems holds four units in the line, a team outside it,
// a staff person, a staff unit with only an opening, an opening for two and an open Lead beside a
// lead who stays. Fixtures edit the example's groups in place: the shape reads entities alone.
const today = new Date().toISOString().slice(0, 10);
const G = (name) => s.entities.find((e) => e.type === "group" && e.name === name).id;
// The example with its groups changed: `edit` takes each group by name and may change it in place,
// and `add` brings new entities, a group or a profile, in the shape the parser gives one.
const org = (edit = {}, add = []) => {
  const m = structuredClone(s);
  for (const e of m.entities) if (e.type === "group" && edit[e.name]) edit[e.name](e);
  m.entities.push(...add);
  return m;
};
// A section table as the parser gives one, under both names a section carries it by.
const table = (heading, columns, rows) => { const t = { columns, rows }; return { heading, tables: [t], table: t }; };
const group = (id, name, fields, sections = []) => ({ id, type: "group", name, fields: { id, source: "Local", ...fields }, sections });
const setRows = (e, heading, rows) => { const sec = e.sections.find((x) => x.heading === heading); sec.tables[0].rows = rows; sec.table = sec.tables[0]; };
const BEACON = [
  "flowchart TB",
  '  subgraph g0 ["Management"]',
  '    n0["fak:fa-human <b>Ines Marchetti</b><br/><small>Managing Director</small>"]:::lead',
  '    n1["fak:fa-human <b>Jonas Whitcombe</b><br/><small>Executive Assistant</small>"]',
  "    n0 -.- n1",
  "  end",
  '  subgraph g1 ["Legal"]',
  '    n2["<b>Legal Counsel</b>"]:::open',
  "  end",
  '  subgraph g2 ["Engineering"]',
  '    n3["fak:fa-human <b>Mira Halvorsen</b><br/><small>Engineering Lead</small>"]:::lead',
  '    n4["<b>Backend Engineer</b><br/><small>× 2</small>"]:::open',
  "    n3 ~~~ n4",
  "  end",
  '  subgraph g3 ["Product"]',
  '    n5["fak:fa-human <b>Tomas Reyes</b><br/><small>Head of Product</small>"]:::lead',
  '    n6["<b>Head of Product</b>"]:::open',
  "  end",
  "  n0 -.- n2",
  "  n0 --> n3",
  "  n0 --> n5",
  "  classDef lead stroke-width:2px",
  "  classDef open stroke-dasharray:5 4",
];

test("the company is its units in the line, in rank order, a box per person and per opening, the leads joined", () => {
  const d = diagram(s, { shape: "organization" });
  assert.deepEqual([d.shape, d.title, d.edges, d.omitted, d.model.commit], ["organization", null, 4, 1, COMMIT]);
  assert.deepEqual(lines(d), BEACON);
  assert.deepEqual(d.nodes.map((n) => [n.node, n.title, n.type]), [
    ["g0", "Management", "group"], ["n0", "Ines Marchetti", "profile"], ["n1", "Jonas Whitcombe", "profile"],
    ["g1", "Legal", "group"], ["n2", "Legal Counsel", "job"],
    ["g2", "Engineering", "group"], ["n3", "Mira Halvorsen", "profile"], ["n4", "Backend Engineer", "job"],
    ["g3", "Product", "group"], ["n5", "Tomas Reyes", "profile"], ["n6", "Head of Product", "job"],
  ]);
  assert.deepEqual(d.nodes[0], { node: "g0", id: G("Management"), title: "Management", type: "group" });
  // A line carries the model's own word for what it draws, and the source holds none: the dashed
  // line to a staff person is their place, the one to a staff unit its kind's field, and an arrow
  // between units the field that hangs one under the other.
  assert.deepEqual(d.links, [["n0", "n1", "Staff"], ["n0", "n2", "staff"], ["n0", "n3", "part-of"], ["n0", "n5", "part-of"]].map(([from, to, label]) => ({ from, to, label })));
});

test("a team named by its id draws its people, its agents in a frame of their own below them, and who directs an agent", () => {
  const d = diagram(s, { shape: "organization", id: G("Billing Run Team") });
  assert.deepEqual([d.title, d.edges, d.omitted, d.links], ["Billing Run Team", 1, 0, [{ from: "n0", to: "n3", label: "directs" }]]);
  assert.deepEqual(lines(d), [
    "flowchart TB",
    '  subgraph g0 ["Billing Run Team"]',
    '    n0["fak:fa-human <b>Mira Halvorsen</b><br/><small>Backend Engineer</small>"]:::lead',
    '    n1["fak:fa-human <b>Tomas Reyes</b><br/><small>Head of Product</small>"]',
    '    subgraph g0a [" "]',
    "      direction LR",
    '      n2["fak:fa-agent <b>AI Agent</b>"]',
    '      n3["fak:fa-agent <b>Build Agent</b>"]',
    "    end",
    "    n0 -.-> n3",
    "    n0 ~~~ n1",
    "    n1 ~~~ g0a",
    "  end",
    "  class g0a agents",
    "  classDef lead stroke-width:2px",
    "  classDef agents stroke-dasharray:2 3",
  ]);
});

test("a unit named by its id draws every unit under it, however deep, and not the one above", () => {
  const PLATFORM = "01a0ffff-0000-7000-8000-0000000000d1";
  const m = org({}, [group(PLATFORM, "Platform", { kind: "Department", rank: "25", "part-of": "Engineering" },
    [table("Openings", ["Job", "Place", "Count", "Since"], [["Backend Engineer", "Lead", "", ""]])])]);
  const d = diagram(m, { shape: "organization", id: G("Engineering") });
  assert.deepEqual([d.title, d.edges, d.omitted], ["Engineering", 1, 0]);
  assert.deepEqual(lines(d), [
    "flowchart TB",
    '  subgraph g0 ["Engineering"]',
    '    n0["fak:fa-human <b>Mira Halvorsen</b><br/><small>Engineering Lead</small>"]:::lead',
    '    n1["<b>Backend Engineer</b><br/><small>× 2</small>"]:::open',
    "    n0 ~~~ n1",
    "  end",
    '  subgraph g1 ["Platform"]',
    '    n2["<b>Backend Engineer</b>"]:::open',
    "  end",
    "  n0 --> n2",
    "  classDef lead stroke-width:2px",
    "  classDef open stroke-dasharray:5 4",
  ]);
  // One job open in two units is two boxes, each naming the job.
  assert.deepEqual([d.nodes[2].id, d.nodes[4].id], [d.nodes[2].id, d.nodes[2].id]);
  // The whole company draws Platform too, under Engineering's lead, after it in rank order.
  assert.ok(lines(diagram(m, { shape: "organization" })).includes("  n3 --> n5"));
});

test("people stand Lead, Deputy, Member, Staff; agents side by side; a unit with no lead is reached at its frame", () => {
  const AGENT = "01a0ffff-0000-7000-8000-0000000000d2", OPS = "01a0ffff-0000-7000-8000-0000000000d3";
  const agent = { id: AGENT, type: "profile", name: "Review Agent", fields: { id: AGENT, source: "Local", nature: "agent" }, sections: [] };
  const m = org({
    "Billing Run Team": (e) => setRows(e, "People", [["AI Agent", "", "Member"], ["Jonas Whitcombe", "", "Member"], ["Review Agent", "", "Member"], ["Tomas Reyes", "Head of Product", "Deputy"], ["Mira Halvorsen", "Backend Engineer", "Lead"]]),
  }, [agent, group(OPS, "Operations", { kind: "Department", rank: "40", "part-of": "Management" })]);
  const team = lines(diagram(m, { shape: "organization", id: G("Billing Run Team") }));
  assert.deepEqual(team.slice(1, 14), [
    '  subgraph g0 ["Billing Run Team"]',
    '    n0["fak:fa-human <b>Mira Halvorsen</b><br/><small>Backend Engineer</small>"]:::lead',
    '    n1["fak:fa-human <b>Tomas Reyes</b><br/><small>Head of Product</small>"]',
    '    n2["fak:fa-human <b>Jonas Whitcombe</b>"]',
    '    subgraph g0a [" "]',
    "      direction LR",
    '      n3["fak:fa-agent <b>AI Agent</b>"]',
    '      n4["fak:fa-agent <b>Review Agent</b>"]',
    "      n3 ~~~ n4",
    "    end",
    "    n0 ~~~ n1",
    "    n0 ~~~ n2",
    "    n2 ~~~ g0a",
  ]);
  // Operations has no one in it and nothing open: it draws no box, and the arrow ends at its frame.
  assert.ok(lines(diagram(m, { shape: "organization" })).includes("  n0 --> g4"));
});

// Who directs an agent is the group's Direction, one row per agent and human (meta-model #343):
// a dotted arrow from each human a row names to the agent, a `directs` link beside it, and an
// agent with no row keeps its frame alone, since every human in it directs it. One box per agent
// whatever its rows, and a row naming someone outside the frame draws nothing.
// The example's team carries one Direction row, Build Agent by Mira; a case sets its rows, or takes the section away.
const DIRECTED = (rows) => (e) => setRows(e, "Direction", rows);
const UNDIRECTED = (e) => { e.sections = e.sections.filter((x) => x.heading !== "Direction"); };

// The row link is left out once an arrow enters the frame: Mermaid then takes the chart's
// direction for the frame, and the link would stack the agents the arrows set side by side.
test("a team's Direction draws a dotted arrow from each human to the agent its row names, a link for each, and no row link", () => {
  const m = org({ "Billing Run Team": DIRECTED([["AI Agent", "Mira Halvorsen"], ["AI Agent", "Tomas Reyes"], ["Build Agent", "Mira Halvorsen"]]) });
  const d = diagram(m, { shape: "organization", id: G("Billing Run Team") });
  assert.deepEqual([d.title, d.edges, d.omitted], ["Billing Run Team", 3, 0]);
  assert.deepEqual(lines(d), [
    "flowchart TB",
    '  subgraph g0 ["Billing Run Team"]',
    '    n0["fak:fa-human <b>Mira Halvorsen</b><br/><small>Backend Engineer</small>"]:::lead',
    '    n1["fak:fa-human <b>Tomas Reyes</b><br/><small>Head of Product</small>"]',
    '    subgraph g0a [" "]',
    "      direction LR",
    '      n2["fak:fa-agent <b>AI Agent</b>"]',
    '      n3["fak:fa-agent <b>Build Agent</b>"]',
    "    end",
    "    n0 -.-> n2",
    "    n1 -.-> n2",
    "    n0 -.-> n3",
    "    n0 ~~~ n1",
    "    n1 ~~~ g0a",
    "  end",
    "  class g0a agents",
    "  classDef lead stroke-width:2px",
    "  classDef agents stroke-dasharray:2 3",
  ]);
  assert.deepEqual(d.links, [["n0", "n2"], ["n1", "n2"], ["n0", "n3"]].map(([from, to]) => ({ from, to, label: "directs" })));
});

test("an agent with no Direction row gets no arrow, a row naming someone outside the frame draws nothing, and the arrows come in row order", () => {
  const m = org({ "Billing Run Team": DIRECTED([["Build Agent", "Ines Marchetti"], ["Build Agent", "Tomas Reyes"], ["Build Agent", "Mira Halvorsen"]]) });
  const d = diagram(m, { shape: "organization", id: G("Billing Run Team") });
  assert.deepEqual(d.edges, 2);
  const got = lines(d);
  assert.deepEqual(got.filter((l) => l.includes("-.->")), ["    n1 -.-> n3", "    n0 -.-> n3"]);
  assert.ok(!got.some((l) => l.includes("Ines")), d.mermaid);
});

test("a team without a Direction draws no arrow and keeps its agents in a row by the invisible link", () => {
  const d = diagram(org({ "Billing Run Team": UNDIRECTED }), { shape: "organization", id: G("Billing Run Team") });
  assert.deepEqual([d.edges, d.links], [0, []]);
  assert.ok(!d.mermaid.includes("-.->") && d.mermaid.includes("      n2 ~~~ n3"), d.mermaid);
});

test("a model whose only groups are teams draws them for the company, and a group that has ended is left out", () => {
  const teams = org({ Management: (e) => { e.fields.kind = "Team"; }, Legal: (e) => { e.fields.kind = "Team"; }, Engineering: (e) => { e.fields.kind = "Team"; }, Product: (e) => { e.fields.kind = "Team"; } });
  const d = diagram(teams, { shape: "organization" });
  assert.deepEqual([d.omitted, d.nodes.filter((n) => n.type === "group").map((n) => n.title)], [0, ["Management", "Legal", "Engineering", "Product", "Billing Run Team"]]);
  // A person in two teams is a box in each, since every box is a node of its own.
  assert.equal(d.nodes.filter((n) => n.title === "Mira Halvorsen").length, 2);
  const ended = org({ Product: (e) => { e.fields.end = "2020-01"; }, Legal: (e) => { e.fields.end = today; } });
  const titles = diagram(ended, { shape: "organization" }).nodes.filter((n) => n.type === "group").map((n) => n.title);
  assert.deepEqual(titles, ["Management", "Legal", "Engineering"]);
  refused(() => diagram(ended, { shape: "organization", id: G("Product") }), "cannot_draw", { shape: "organization", reason: "empty", nodes: 0, limit: DIAGRAM_CAP });
});

test("a group is drawn from the first day its start covers, as it is drawn until the last day its end covers", () => {
  const year = Number(today.slice(0, 4)), month = today.slice(0, 7);
  const titles = (m) => diagram(m, { shape: "organization" }).nodes.filter((n) => n.type === "group").map((n) => n.title);
  const next = org({ Product: (e) => { e.fields.start = String(year + 1); } });
  assert.deepEqual(titles(next), ["Management", "Legal", "Engineering"]);
  refused(() => diagram(next, { shape: "organization", id: G("Product") }), "cannot_draw", { shape: "organization", reason: "empty", nodes: 0, limit: DIAGRAM_CAP });
  // Today, this month and this year have all begun; a month or a year that has not is left out.
  const begun = org({ Product: (e) => { e.fields.start = today; }, Legal: (e) => { e.fields.start = month; }, Engineering: (e) => { e.fields.start = String(year); } });
  assert.deepEqual(titles(begun), ["Management", "Legal", "Engineering", "Product"]);
  const later = new Date(Date.UTC(year, Number(today.slice(5, 7)), 1)).toISOString().slice(0, 7);
  assert.deepEqual(titles(org({ Legal: (e) => { e.fields.start = later; } })), ["Management", "Engineering", "Product"]);
  // A start that is no date in R9's forms is ignored, as a malformed end is.
  assert.deepEqual(titles(org({ Legal: (e) => { e.fields.start = "soon"; } })), ["Management", "Legal", "Engineering", "Product"]);
});

test("the organization refuses what it cannot draw, and a title is never read as a mark", () => {
  const crowd = org({ Engineering: (e) => setRows(e, "Openings", Array.from({ length: DIAGRAM_CAP }, () => ["Backend Engineer", "Member", "", ""])) });
  refused(() => diagram(crowd, { shape: "organization" }), "cannot_draw", { shape: "organization", reason: "too_large", nodes: DIAGRAM_CAP + 6, limit: DIAGRAM_CAP });
  let whole;
  try { diagram(crowd, { shape: "organization" }); } catch (e) { whole = e; }
  assert.match(whole.message, /name a group to draw part of it/);
  refused(() => diagram(s, { shape: "organization", id: I("concepts/invoice") }), "invalid_argument", { argument: "id", reason: "not a group" });
  refused(() => diagram(instanceSnapshot(), { shape: "organization" }), "unknown_type");
  // A frame's title and a box's label alike: a name holding `fas:fa-x` is never read as a mark.
  const odd = diagram(org({
    Legal: (e) => { e.name = "Ops fas:fa-x"; },
    Engineering: (e) => setRows(e, "People", [["Mira Halvorsen", "Lead fab:fa-x", "Lead"]]),
  }), { shape: "organization" });
  assert.ok(lines(odd).includes('  subgraph g1 ["Ops fas:#8203;fa-x"]'), odd.mermaid);
  assert.ok(lines(odd).includes('    n3["fak:fa-human <b>Mira Halvorsen</b><br/><small>Lead fab:#8203;fa-x</small>"]:::lead'), odd.mermaid);
  assert.equal(label("sofa:fa-bed and a: colon"), "sofa:#8203;fa-bed and a: colon");
});

test("a part-of loop the checks refuse, or a rank that is no number, still draws and never hangs", () => {
  const m = org({ Management: (e) => { e.fields["part-of"] = "Product"; e.fields.rank = "first"; } });
  const d = diagram(m, { shape: "organization", id: G("Engineering") });
  assert.deepEqual(d.nodes.filter((n) => n.type === "group").map((n) => n.title), ["Engineering"]);
  const whole = diagram(m, { shape: "organization" });
  // Management has no rank it can be ordered by, so it comes after the ranked units.
  assert.deepEqual(whole.nodes.filter((n) => n.type === "group").map((n) => n.title), ["Legal", "Engineering", "Product", "Management"]);
  const top = diagram(m, { shape: "organization", id: G("Management") });
  assert.deepEqual(top.nodes.filter((n) => n.type === "group").map((n) => n.title).sort(), ["Engineering", "Legal", "Management", "Product"]);
});

// The landscape: the example's Billing service runs on the Beacon cluster, feeds the Invoice
// mailer over one interface, provides the Invoice feed and holds six concepts, one of them as a
// data object. Fixtures edit the example's systems in place: the shapes read entities alone.
const S = (name) => s.entities.find((e) => e.type === "system" && e.name === name).id;
const land = (edit = {}, add = []) => {
  const m = structuredClone(s);
  for (const e of m.entities) if (e.type === "system" && edit[e.name]) edit[e.name](e);
  m.entities.push(...add);
  return m;
};
const CONNECTS = ["System", "As", "Service", "Carries", "Via"];
const system = (id, name, fields, sections = []) => ({ id, type: "system", name, fields: { id, source: "Local", ...fields }, sections });
const BILLING = [
  "flowchart LR",
  '  n0["fak:fa-application-component <b>Billing service</b><br/><small>«Service»</small>"]:::middle',
  '  n1["fak:fa-node <b>Beacon cluster</b><br/><small>«Platform»</small>"]',
  "  n0 -.- n1",
  '  n2["fak:fa-application-component <b>Invoice mailer</b><br/><small>«SaaS»</small>"]',
  '  n0 -->|"Feed endpoint · Invoice · REST"| n2',
  '  n3(["Invoice feed"])',
  "  n0 --o n3",
  '  n4[("Invoice record<br/><small>Invoice</small>")]',
  '  n0 ==>|"master"| n4',
  '  n5[("Invoice line")]',
  '  n0 ==>|"master"| n5',
  '  n6[("Credit note")]',
  '  n0 ==>|"master"| n6',
  '  n7[("Pricing rule")]',
  '  n0 ==>|"master"| n7',
  '  n8[("Customer")]',
  '  n0 -.->|"reads"| n8',
  '  n9[("Usage record")]',
  '  n0 -.->|"reads"| n9',
  "  classDef middle stroke-width:2px",
];

test("a system is drawn in its landscape: its host, what takes its data, its service and what it holds", () => {
  const d = diagram(s, { shape: "system", id: S("Billing service") });
  assert.deepEqual([d.shape, d.title, d.edges, d.omitted, d.model.commit], ["system", "Billing service", 9, 0, COMMIT]);
  assert.deepEqual(lines(d), BILLING);
  assert.deepEqual(d.nodes.map((n) => [n.node, n.title, n.type]), [
    ["n0", "Billing service", "system"], ["n1", "Beacon cluster", "system"], ["n2", "Invoice mailer", "system"], ["n3", "Invoice feed", "service"],
    ["n4", "Invoice record", "data-object"], ["n5", "Invoice line", "concept"], ["n6", "Credit note", "concept"], ["n7", "Pricing rule", "concept"],
    ["n8", "Customer", "concept"], ["n9", "Usage record", "concept"],
  ]);
  assert.deepEqual(d.nodes[0], { node: "n0", id: S("Billing service"), title: "Billing service", type: "system" });
  assert.equal(d.nodes[4].id, I("data-objects/invoice-record"));
  assert.deepEqual(d.links, [
    { from: "n0", to: "n1", label: "part-of" }, { from: "n0", to: "n2", label: "Feed endpoint · Invoice · REST" }, { from: "n0", to: "n3", label: "provided-by" },
    { from: "n0", to: "n4", label: "master" }, { from: "n0", to: "n5", label: "master" }, { from: "n0", to: "n6", label: "master" }, { from: "n0", to: "n7", label: "master" },
    { from: "n0", to: "n8", label: "reads" }, { from: "n0", to: "n9", label: "reads" },
  ]);
});

test("a system whose data arrives draws the arrow in, and one that only hosts draws its part", () => {
  const mailer = diagram(s, { shape: "system", id: S("Invoice mailer") });
  assert.deepEqual(lines(mailer), [
    "flowchart LR",
    '  n0["fak:fa-application-component <b>Invoice mailer</b><br/><small>«SaaS»</small>"]:::middle',
    '  n1["fak:fa-application-component <b>Billing service</b><br/><small>«Service»</small>"]',
    '  n1 -->|"Feed endpoint · Invoice · REST"| n0',
    '  n2[("Invoice record<br/><small>Invoice</small>")]',
    '  n0 -.->|"reads"| n2',
    '  n3[("Customer")]',
    '  n0 -.->|"reads"| n3',
    "  classDef middle stroke-width:2px",
  ]);
  assert.deepEqual(mailer.links[0], { from: "n1", to: "n0", label: "Feed endpoint · Invoice · REST" });
  const cluster = diagram(s, { shape: "system", id: S("Beacon cluster") });
  assert.deepEqual(lines(cluster), [
    "flowchart LR",
    '  n0["fak:fa-node <b>Beacon cluster</b><br/><small>«Platform»</small>"]:::middle',
    '  n1["fak:fa-application-component <b>Billing service</b><br/><small>«Service»</small>"]',
    "  n1 -.- n0",
    "  classDef middle stroke-width:2px",
  ]);
  assert.deepEqual([cluster.edges, cluster.links], [1, [{ from: "n1", to: "n0", label: "part-of" }]]);
});

test("a planned system is dashed, a bare connection row is an unlabeled arrow, and a system reached three ways is one box", () => {
  const ARCHIVE = "01a0ffff-0000-7000-8000-0000000000e1";
  const m = land({
    // The cluster also feeds the service, over an interface alone, and takes a bare row from it.
    "Billing service": (e) => e.sections.push({ heading: "Connects to", tables: [{ columns: CONNECTS, rows: [["Beacon cluster", "Node metrics", "", "", ""]] }] }),
    "Beacon cluster": (e) => { e.sections.push({ heading: "Connects to", tables: [{ columns: CONNECTS, rows: [["Billing service", "", "", "", ""]] }] }); },
  }, [system(ARCHIVE, "Archive", { kind: "SaaS", lifecycle: "planned" }, [{ heading: "Connects to", tables: [{ columns: CONNECTS, rows: [["Billing service", "", "", "Invoice", "SFTP"]] }] }])]);
  const d = diagram(m, { shape: "system", id: S("Billing service") });
  const got = lines(d);
  // Takers stand in name order, so the planned Archive comes before the cluster's bare row.
  assert.deepEqual(got.slice(0, 8), [
    "flowchart LR",
    '  n0["fak:fa-application-component <b>Billing service</b><br/><small>«Service»</small>"]:::middle',
    '  n1["fak:fa-node <b>Beacon cluster</b><br/><small>«Platform»</small>"]',
    "  n0 -.- n1",
    '  n1 -->|"Node metrics"| n0',
    '  n2["fak:fa-application-component <b>Archive</b><br/><small>«SaaS»</small>"]:::planned',
    '  n0 -->|"Invoice · SFTP"| n2',
    "  n0 --> n1",
  ]);
  assert.deepEqual(got.slice(-2), ["  classDef middle stroke-width:2px", "  classDef planned stroke-dasharray:5 4"]);
  assert.equal(d.nodes.filter((n) => n.title === "Beacon cluster").length, 1);
  assert.deepEqual(d.links.slice(0, 4), [{ from: "n0", to: "n1", label: "part-of" }, { from: "n1", to: "n0", label: "Node metrics" }, { from: "n0", to: "n2", label: "Invoice · SFTP" }, { from: "n0", to: "n1", label: "" }]);
  // The middle keeps its heavier border whatever its lifecycle, and a retired system's finer dash besides.
  const retired = diagram(land({ "Billing service": (e) => { e.fields.lifecycle = "retired"; } }), { shape: "system", id: S("Invoice mailer") });
  assert.ok(lines(retired).includes("  classDef retiring stroke-dasharray:2 3") && lines(retired)[2].endsWith(":::retiring"), retired.mermaid);
  const middleRetired = diagram(land({ "Invoice mailer": (e) => { e.fields.lifecycle = "retired"; } }), { shape: "system", id: S("Invoice mailer") });
  assert.ok(lines(middleRetired)[1].endsWith(":::middle") && lines(middleRetired).includes("  class n0 retiring"), middleRetired.mermaid);
});

test("a kind that resolves to no page draws the name alone, and a held row that resolves to nothing is skipped", () => {
  const m = land({ "Invoice mailer": (e) => { e.fields.kind = "Nowhere"; e.sections.find((x) => x.heading === "Holds").tables[0].rows.push(["Ghost", "", "reads"]); } });
  const d = diagram(m, { shape: "system", id: S("Invoice mailer") });
  assert.equal(lines(d)[1], '  n0["<b>Invoice mailer</b>"]:::middle');
  assert.ok(!d.mermaid.includes("Ghost") && !d.mermaid.includes("undefined"), d.mermaid);
  assert.equal(d.nodes.length, 4);
});

test("what a system holds is drawn among the systems that hold the same, the master heavy", () => {
  const d = diagram(s, { shape: "holds", id: S("Invoice mailer") });
  assert.deepEqual([d.shape, d.title, d.edges, d.omitted], ["holds", "Invoice mailer", 4, 0]);
  assert.deepEqual(lines(d), [
    "flowchart LR",
    '  n0["fak:fa-application-component <b>Invoice mailer</b><br/><small>«SaaS»</small>"]:::middle',
    '  n1[("Invoice record<br/><small>Invoice</small>")]',
    '  n0 -.->|"reads"| n1',
    '  n2[("Customer")]',
    '  n0 -.->|"reads"| n2',
    '  n3["fak:fa-application-component <b>Billing service</b><br/><small>«Service»</small>"]',
    '  n3 ==>|"master"| n1',
    '  n3 -.->|"reads"| n2',
    "  classDef middle stroke-width:2px",
  ]);
  assert.deepEqual(d.nodes.map((n) => [n.node, n.type]), [["n0", "system"], ["n1", "data-object"], ["n2", "concept"], ["n3", "system"]]);
  assert.deepEqual(d.links, [{ from: "n0", to: "n1", label: "reads" }, { from: "n0", to: "n2", label: "reads" }, { from: "n3", to: "n1", label: "master" }, { from: "n3", to: "n2", label: "reads" }]);
  const billing = diagram(s, { shape: "holds", id: S("Billing service") });
  assert.deepEqual([billing.title, billing.nodes.length, billing.edges], ["Billing service", 8, 8]);
  assert.ok(lines(billing).includes('  n7 -.->|"reads"| n1'), billing.mermaid);
  refused(() => diagram(s, { shape: "holds", id: S("Beacon cluster") }), "cannot_draw", { shape: "holds", reason: "empty", nodes: 0, limit: DIAGRAM_CAP });
});

test("the two shapes refuse what they cannot draw, and a name is never read as a mark", () => {
  const crowd = land({}, Array.from({ length: DIAGRAM_CAP }, (_, i) => system(`01a0ffff-0000-7000-8000-0000000003${String(i).padStart(2, "0")}`, `Taker ${String(i).padStart(2, "0")}`, { kind: "SaaS" },
    [{ heading: "Connects to", tables: [{ columns: CONNECTS, rows: [["Billing service", "", "", "", ""]] }] }])));
  refused(() => diagram(crowd, { shape: "system", id: S("Billing service") }), "cannot_draw", { shape: "system", reason: "too_large", nodes: DIAGRAM_CAP + 10, limit: DIAGRAM_CAP });
  const holders = land({}, Array.from({ length: DIAGRAM_CAP }, (_, i) => system(`01a0ffff-0000-7000-8000-0000000004${String(i).padStart(2, "0")}`, `Reader ${String(i).padStart(2, "0")}`, { kind: "SaaS" },
    [{ heading: "Holds", tables: [{ columns: ["Concept", "Data object", "Access"], rows: [["Customer", "", "reads"]] }] }])));
  refused(() => diagram(holders, { shape: "holds", id: S("Invoice mailer") }), "cannot_draw", { shape: "holds", reason: "too_large", nodes: DIAGRAM_CAP + 4, limit: DIAGRAM_CAP });
  for (const shape of ["system", "holds"]) {
    refused(() => diagram(s, { shape, id: I("concepts/invoice") }), "invalid_argument", { argument: "id", reason: "not a system" });
    refused(() => diagram(s, { shape }), "invalid_argument", { argument: "id", reason: `needed by ${shape}` });
    refused(() => diagram(instanceSnapshot(), { shape, id: "nothing/here" }), "unknown_type");
  }
  // The host is renamed, and the field that names it with it, since the shape resolves by name.
  const odd = diagram(land({ "Beacon cluster": (e) => { e.name = "Node fas:fa-x"; }, "Billing service": (e) => { e.fields["part-of"] = "Node fas:fa-x"; } }), { shape: "system", id: S("Billing service") });
  assert.ok(lines(odd).includes('  n1["fak:fa-node <b>Node fas:#8203;fa-x</b><br/><small>«Platform»</small>"]'), odd.mermaid);
});

// Hardening the review asked for: a cell a checked model never leaves blank or outside its enum
// still arrives in a served snapshot, since the checker flags and does not block.
test("a blank access, an element outside the six, and a data object beside a blank concept draw without empty labels or stray marks", () => {
  const m = land({
    "Invoice mailer": (e) => { const t = e.sections.find((x) => x.heading === "Holds").tables[0]; t.rows = [["Invoice", "Invoice record", ""], ["", "Invoice record", "reads"]]; },
  });
  for (const k of m.entities) if (k.type === "system-kind" && k.name === "SaaS") k.fields.element = "Node x";
  const d = diagram(m, { shape: "system", id: S("Invoice mailer") });
  assert.equal(lines(d)[1], '  n0["<b>Invoice mailer</b><br/><small>«SaaS»</small>"]:::middle', "an element outside the six draws no mark, and the kind still stands");
  assert.ok(lines(d).includes("  n0 --> n2"), d.mermaid);
  assert.ok(!d.mermaid.includes('|""|') && !d.mermaid.includes("<small></small>"), d.mermaid);
  assert.ok(lines(d).includes('  n2[("Invoice record<br/><small>Invoice</small>")]'), "a blank concept cell falls back to the data object's own realizes");
  assert.deepEqual(d.links.filter((l) => l.to === "n2").map((l) => l.label), ["", "reads"]);
});

test("a planned or retiring middle keeps its heavier border and takes its lifecycle's dash too", () => {
  const d = diagram(land({ "Invoice mailer": (e) => { e.fields.lifecycle = "planned"; } }), { shape: "system", id: S("Invoice mailer") });
  assert.ok(lines(d)[1].endsWith(":::middle"), d.mermaid);
  assert.ok(lines(d).includes("  class n0 planned") && lines(d).includes("  classDef planned stroke-dasharray:5 4"), d.mermaid);
  const h = diagram(land({ "Invoice mailer": (e) => { e.fields.lifecycle = "retiring"; } }), { shape: "holds", id: S("Invoice mailer") });
  assert.ok(lines(h).includes("  class n0 retiring") && lines(h).includes("  classDef retiring stroke-dasharray:2 3"), h.mermaid);
});

test("holds reads a row's concept as system does: a blank concept cell beside a data object still joins the systems that hold it", () => {
  // The Billing service masters the Invoice record under a blank concept cell; the mailer's picture
  // still shows the master's heavy arrow, and a middle whose only row is such a row is drawn, not refused.
  const m = land({
    "Billing service": (e) => { const t = e.sections.find((x) => x.heading === "Holds").tables[0]; t.rows[0] = ["", "Invoice record", "master"]; },
    "Invoice mailer": (e) => { const t = e.sections.find((x) => x.heading === "Holds").tables[0]; t.rows = [["", "Invoice record", "reads"]]; },
  });
  const d = diagram(m, { shape: "holds", id: S("Invoice mailer") });
  assert.deepEqual(lines(d), [
    "flowchart LR",
    '  n0["fak:fa-application-component <b>Invoice mailer</b><br/><small>«SaaS»</small>"]:::middle',
    '  n1[("Invoice record<br/><small>Invoice</small>")]',
    '  n0 -.->|"reads"| n1',
    '  n2["fak:fa-application-component <b>Billing service</b><br/><small>«Service»</small>"]',
    '  n2 ==>|"master"| n1',
    "  classDef middle stroke-width:2px",
  ]);
});

// The requirements pack: the example's Download an invoice, a user goal in scope system whose
// Payer is a string actor, includes Find an invoice, asks of Invoice download and is held to one
// requirement. Fixtures edit the example's pages in place: the shapes read entities alone.
const U = (name) => s.entities.find((e) => e.type === "use-case" && e.name === name).id;
const R = (name) => s.entities.find((e) => e.type === "requirement" && e.name === name).id;
const req = (edit = {}, add = []) => {
  const m = structuredClone(s);
  for (const e of m.entities) if (edit[e.type]?.[e.name]) edit[e.type][e.name](e);
  m.entities.push(...add);
  return m;
};
const unknownType = (fn) => assert.throws(fn, (e) => { assert.equal(e.code, "unknown_type"); assert.equal(e.details.type, "requirement"); return true; });
const PAYER = 'a0["fak:fa-actor <b>Payer</b>"]';
const DOWNLOAD = [
  "flowchart LR",
  `  ${PAYER}`,
  '  subgraph scope ["system"]',
  '    n0(["<b>Download an invoice</b><br/><small>«user goal»</small>"]):::middle',
  '    n1(["Find an invoice<br/><small>«subfunction»</small>"])',
  '    n0 -.->|"includes"| n1',
  "  end",
  "  a0 --> n0",
  '  n2["Invoice download<br/><small>«feature»</small>"]',
  '  n0 -->|"features"| n2',
  '  n3{{"<b>A copy is the invoice as issued</b><br/><small>«functional · must»</small>"}}:::must',
  "  n3 -.-> n0",
  "  classDef middle stroke-width:2px",
  "  classDef must stroke-width:2px",
];

test("a use case is drawn in its scope: the actor outside, what it includes and asks of, and what it is held to", () => {
  const d = diagram(s, { shape: "usecase", id: U("Download an invoice") });
  assert.deepEqual([d.shape, d.title, d.edges, d.omitted, d.actor, d.model.commit], ["usecase", "Download an invoice", 4, 0, "Payer", COMMIT]);
  assert.deepEqual(lines(d), DOWNLOAD);
  assert.deepEqual(d.nodes.map((n) => [n.node, n.title, n.type]), [["n0", "Download an invoice", "use-case"], ["n1", "Find an invoice", "use-case"], ["n2", "Invoice download", "feature"], ["n3", "A copy is the invoice as issued", "requirement"]]);
  assert.deepEqual(d.links, [{ from: "n0", to: "n1", label: "includes" }, { from: "a0", to: "n0", label: "" }, { from: "n0", to: "n2", label: "features" }, { from: "n3", to: "n0", label: "Applies to" }], "links in the order the source draws them");
  // A subfunction with no scope has no frame, and nothing applies to it.
  assert.deepEqual(lines(diagram(s, { shape: "usecase", id: U("Find an invoice") })), ["flowchart LR", `  ${PAYER}`, '  n0(["<b>Find an invoice</b><br/><small>«subfunction»</small>"]):::middle', "  a0 --> n0", "  classDef middle stroke-width:2px"]);
});

test("an actor that is a seat takes the mark of who holds it: a human's, an agent's, or the actor's where nobody does", () => {
  const seat = (id, name) => ({ id, type: "seat", name, fields: { id, source: "Local" }, sections: [] });
  const profile = (id, name, nature, seats) => ({ id, type: "profile", name, fields: { id, source: "Local", nature, seats }, sections: [] });
  const m = req({ "use-case": { "Download an invoice": (e) => { e.fields["primary-actor"] = "Billing Clerk"; } } }, [
    seat("01a0ffff-0000-7000-8000-0000000000a1", "Billing Clerk"), profile("01a0ffff-0000-7000-8000-0000000000a2", "Ines", "human", ["Billing Clerk"]), profile("01a0ffff-0000-7000-8000-0000000000a3", "Clerk Agent", "agent", ["Billing Clerk"]),
  ]);
  const human = diagram(m, { shape: "usecase", id: U("Download an invoice") });
  assert.equal(lines(human)[1], '  n0["fak:fa-human <b>Billing Clerk</b>"]');
  assert.deepEqual(human.nodes[0], { node: "n0", id: "01a0ffff-0000-7000-8000-0000000000a1", title: "Billing Clerk", type: "seat" });
  assert.equal(human.actor, "Billing Clerk");
  const agents = diagram(req({ "use-case": { "Download an invoice": (e) => { e.fields["primary-actor"] = "Billing Clerk"; } } }, [seat("01a0ffff-0000-7000-8000-0000000000a1", "Billing Clerk"), profile("01a0ffff-0000-7000-8000-0000000000a3", "Clerk Agent", "agent", ["Billing Clerk"])]), { shape: "usecase", id: U("Download an invoice") });
  assert.equal(lines(agents)[1], '  n0["fak:fa-agent <b>Billing Clerk</b>"]');
  const nobody = diagram(req({ "use-case": { "Download an invoice": (e) => { e.fields["primary-actor"] = "Billing Clerk"; } } }, [seat("01a0ffff-0000-7000-8000-0000000000a1", "Billing Clerk")]), { shape: "usecase", id: U("Download an invoice") });
  assert.equal(lines(nobody)[1], '  n0["fak:fa-actor <b>Billing Clerk</b>"]');
});

test("a scenario is the trigger, the steps in order with who acts, and each extension dashed from its step", () => {
  const d = diagram(s, { shape: "scenario", id: U("Download an invoice") });
  assert.deepEqual([d.shape, d.title, d.edges, d.omitted], ["scenario", "Download an invoice", 5, 0]);
  assert.deepEqual(lines(d), [
    "flowchart TB",
    `  t0(["The payer's bookkeeping asks for the invoice of a closed billing period."])`,
    '  s0["fak:fa-actor <b>Payer</b><br/><small>1</small> Finds the invoice on the Invoice Page, as Find an invoice says"]',
    "  t0 --> s0",
    '  s1["fak:fa-actor <b>Payer</b><br/><small>2</small> Asks for a copy"]',
    "  s0 --> s1",
    '  s2["fak:fa-actor <b>System</b><br/><small>3</small> Hands over the invoice as it was issued, every line and its explanation"]',
    "  s1 --> s2",
    '  x0["<small>1a</small> The billing period is still open, so no invoice is issued yet<br/><i>The page says when the period closes, and the payer comes back then, so the use case ends without a copy</i>"]:::ext',
    "  s0 -.-> x0",
    '  x1["<small>3a</small> A credit note has been issued against the invoice since<br/><i>The copy is still the invoice as issued, and the page names the credit note beside it</i>"]:::ext',
    "  s2 -.-> x1",
    "  classDef ext stroke-dasharray:5 4",
  ]);
  assert.deepEqual(d.nodes, [], "a string actor's step is no entity");
  assert.deepEqual(d.steps, [{ step: "1", actor: "Payer", action: "Finds the invoice on the Invoice Page, as Find an invoice says" }, { step: "2", actor: "Payer", action: "Asks for a copy" }, { step: "3", actor: "System", action: "Hands over the invoice as it was issued, every line and its explanation" }]);
  assert.deepEqual(d.extensions.map((x) => x.step), ["1a", "3a"]);
  assert.deepEqual(d.links.map((l) => [l.from, l.to, l.label]), [["t0", "s0", "1"], ["s0", "s1", "2"], ["s1", "s2", "3"], ["s0", "x0", "1a"], ["s2", "x1", "3a"]]);
});

test("a step whose actor is a seat links to it, an extension naming no step is left out and counted, and a scenario with no step is refused", () => {
  const m = req({ "use-case": { "Download an invoice": (e) => {
    const t = e.sections.find((x) => x.heading === "Main success scenario").tables[0];
    t.rows[1] = ["2", "Backend Engineer", "Asks for a copy"];
    e.sections.find((x) => x.heading === "Extensions").tables[0].rows.push(["9a", "Nothing", "Nothing happens"]);
  } } });
  const d = diagram(m, { shape: "scenario", id: U("Download an invoice") });
  assert.deepEqual(d.nodes.map((n) => [n.node, n.title, n.type]), [["s1", "Backend Engineer", "seat"]]);
  assert.ok(lines(d).some((l) => l.startsWith('  s1["fak:fa-human <b>Backend Engineer</b>')), d.mermaid);
  assert.equal(d.omitted, 1);
  assert.ok(!d.mermaid.includes("9a"), d.mermaid);
  const none = req({ "use-case": { "Find an invoice": (e) => { e.sections.find((x) => x.heading === "Main success scenario").tables[0].rows = []; } } });
  refused(() => diagram(none, { shape: "scenario", id: U("Find an invoice") }), "cannot_draw", { shape: "scenario", reason: "empty", nodes: 0, limit: DIAGRAM_CAP });
});

test("the requirements of a use case, a feature and a requirement are drawn by the id's type", () => {
  const uc = diagram(s, { shape: "requirements", id: U("Download an invoice") });
  assert.deepEqual(lines(uc), [
    "flowchart LR",
    '  n0(["<b>Download an invoice</b><br/><small>«use-case»</small>"]):::middle',
    '  subgraph functional ["functional"]',
    '    n1{{"<b>A copy is the invoice as issued</b><br/><small>«must»</small>"}}:::must',
    "  end",
    "  n1 --> n0",
    "  classDef middle stroke-width:2px",
    "  classDef must stroke-width:2px",
  ]);
  assert.deepEqual(uc.links, [{ from: "n1", to: "n0", label: "Applies to" }]);
  refused(() => diagram(s, { shape: "requirements", id: I("features/invoice-download") }), "cannot_draw", { shape: "requirements", reason: "empty", nodes: 0, limit: DIAGRAM_CAP });
  const one = diagram(s, { shape: "requirements", id: R("A copy is the invoice as issued") });
  assert.deepEqual(lines(one), [
    "flowchart LR",
    '  n0{{"<b>A copy is the invoice as issued</b><br/><small>«functional · must»</small>"}}:::middle',
    "  class n0 must",
    '  n1(["Download an invoice<br/><small>«use-case»</small>"])',
    '  n0 -->|"Applies to"| n1',
    "  classDef middle stroke-width:2px",
    "  classDef must stroke-width:2px",
  ]);
  assert.equal(one.actor, undefined, "only a use case names its actor");
});

test("a should is plain, a may dashed, a rule followed is dotted, two rows to one thing are one arrow, and the kinds stand in their order", () => {
  const rule = { id: "01a0ffff-0000-7000-8000-0000000000b1", type: "rule", name: "A copy is kept", fields: { id: "01a0ffff-0000-7000-8000-0000000000b1", source: "Local" }, sections: [] };
  const requirement = (id, name, kind, modality, rows, follows = []) => ({ id, type: "requirement", name, fields: { id, source: "Local", kind, modality, ...(follows.length ? { follows } : {}) }, sections: [{ heading: "Applies to", tables: [{ columns: ["Type", "Entity"], rows }] }] });
  const m = req({ requirement: { "A copy is the invoice as issued": (e) => { e.sections.find((x) => x.heading === "Applies to").tables[0].rows.push(["use-case", "Download an invoice"]); } } }, [
    rule,
    requirement("01a0ffff-0000-7000-8000-0000000000b2", "A copy arrives within a minute", "quality", "should", [["use-case", "Download an invoice"]]),
    requirement("01a0ffff-0000-7000-8000-0000000000b3", "A copy may be a PDF", "constraint", "may", [["use-case", "Download an invoice"], ["feature", "Invoice download"]], ["A copy is kept"]),
  ]);
  const d = diagram(m, { shape: "requirements", id: U("Download an invoice") });
  const got = lines(d);
  assert.equal(got.filter((l) => l.includes("A copy is the invoice as issued")).length, 1, "two rows naming the middle are one hexagon");
  assert.equal(d.links.filter((l) => l.to === "n0").length, 3);
  assert.ok(got.indexOf('  subgraph functional ["functional"]') < got.indexOf('  subgraph quality ["quality"]') && got.indexOf('  subgraph quality ["quality"]') < got.indexOf('  subgraph constraint ["constraint"]'), d.mermaid);
  assert.ok(got.some((l) => l.includes("A copy arrives within a minute") && !l.includes(":::")), "a should has no class");
  assert.ok(got.some((l) => l.includes("A copy may be a PDF") && l.endsWith(":::may")), "a may is dashed");
  assert.ok(got.includes('  n4["A copy is kept<br/><small>«rule»</small>"]') && got.some((l) => /n\d+ -\.->\|"follows"\| n4/.test(l)), d.mermaid);
  assert.deepEqual(got.slice(-3), ["  classDef middle stroke-width:2px", "  classDef must stroke-width:2px", "  classDef may stroke-dasharray:5 4"]);
  const feature = diagram(m, { shape: "requirements", id: I("features/invoice-download") });
  assert.equal(feature.nodes.filter((n) => n.type === "requirement").length, 1);
});

test("the three shapes refuse what they cannot draw, and a name is never read as a mark", () => {
  const crowd = req({}, Array.from({ length: DIAGRAM_CAP }, (_, i) => ({ id: `01a0ffff-0000-7000-8000-0000000005${String(i).padStart(2, "0")}`, type: "requirement", name: `Requirement ${i}`, fields: { id: `01a0ffff-0000-7000-8000-0000000005${String(i).padStart(2, "0")}`, source: "Local", kind: "functional", modality: "must" }, sections: [{ heading: "Applies to", tables: [{ columns: ["Type", "Entity"], rows: [["use-case", "Download an invoice"]] }] }] })));
  refused(() => diagram(crowd, { shape: "requirements", id: U("Download an invoice") }), "cannot_draw", { shape: "requirements", reason: "too_large", nodes: DIAGRAM_CAP + 2, limit: DIAGRAM_CAP });
  for (const shape of ["usecase", "scenario"]) {
    refused(() => diagram(s, { shape, id: I("concepts/invoice") }), "invalid_argument", { argument: "id", reason: "not a use-case" });
    refused(() => diagram(s, { shape }), "invalid_argument", { argument: "id", reason: `needed by ${shape}` });
    unknownType(() => diagram(instanceSnapshot(), { shape, id: "nothing/here" }));
  }
  refused(() => diagram(s, { shape: "requirements", id: I("concepts/invoice") }), "invalid_argument", { argument: "id", reason: "not a feature, product, use-case or requirement" });
  unknownType(() => diagram(instanceSnapshot(), { shape: "requirements", id: idAt(instanceSnapshot(), "surfaces/blust-ch-website") }));
  const odd = diagram(req({ "use-case": { "Find an invoice": (e) => { e.name = "Find fas:fa-x"; } } }), { shape: "usecase", id: U("Find an invoice") });
  assert.ok(lines(odd)[2].includes("Find fas:#8203;fa-x"), odd.mermaid);
});

test("a requirement in the middle keeps its modality beside the middle's class, so a may stays dashed", () => {
  const m = req({ requirement: { "A copy is the invoice as issued": (e) => { e.fields.modality = "may"; } } });
  const got = lines(diagram(m, { shape: "requirements", id: R("A copy is the invoice as issued") }));
  assert.ok(got.includes("  class n0 may") && got.includes("  classDef may stroke-dasharray:5 4") && !got.some((l) => l.includes("classDef must")), got.join("\n"));
  const should = req({ requirement: { "A copy is the invoice as issued": (e) => { e.fields.modality = "should"; } } });
  assert.ok(!lines(diagram(should, { shape: "requirements", id: R("A copy is the invoice as issued") })).some((l) => l.startsWith("  class n0")), "a should has no class line");
});

test("a scenario counts its trigger, its steps and the extensions it draws against the cap", () => {
  const big = req({ "use-case": { "Download an invoice": (e) => {
    e.sections.find((x) => x.heading === "Main success scenario").tables[0].rows = Array.from({ length: 26 }, (_, i) => [String(i + 1), "Payer", `Does thing ${i + 1}`]);
    e.sections.find((x) => x.heading === "Extensions").tables[0].rows = Array.from({ length: 26 }, (_, i) => [`${i + 1}a`, "Something", "Something else"]);
  } } });
  refused(() => diagram(big, { shape: "scenario", id: U("Download an invoice") }), "cannot_draw", { shape: "scenario", reason: "too_large", nodes: 53, limit: DIAGRAM_CAP });
});

test("a scenario table missing a column draws what it has and never throws", () => {
  const m = req({ "use-case": { "Download an invoice": (e) => {
    const s = e.sections.find((x) => x.heading === "Main success scenario").tables[0];
    s.columns = ["Step", "Action"]; s.rows = s.rows.map((r) => [r[0], r[2]]);
    const x = e.sections.find((x) => x.heading === "Extensions").tables[0];
    x.columns = ["Condition", "Handling"]; x.rows = x.rows.map((r) => [r[1], r[2]]);
  } } });
  const d = diagram(m, { shape: "scenario", id: U("Download an invoice") });
  assert.deepEqual([d.omitted, d.steps[0].actor, d.extensions.length], [2, "", 2]);
  assert.ok(lines(d).some((l) => l.startsWith('  s0["fak:fa-actor <b></b><br/><small>1</small> Finds')), d.mermaid);
});

test("a requirement of a kind the pack does not name is left out of a thing's picture and counted", () => {
  const m = req({}, [
    { id: "01a0ffff-0000-7000-8000-0000000000b1", type: "rule", name: "A copy is kept", fields: { id: "01a0ffff-0000-7000-8000-0000000000b1", source: "Local" }, sections: [] },
    { id: "01a0ffff-0000-7000-8000-0000000000b4", type: "requirement", name: "Oddly kinded", fields: { id: "01a0ffff-0000-7000-8000-0000000000b4", source: "Local", kind: "Functional", modality: "must", follows: ["A copy is kept"] }, sections: [{ heading: "Applies to", tables: [{ columns: ["Type", "Entity"], rows: [["use-case", "Download an invoice"]] }] }] },
  ]);
  const d = diagram(m, { shape: "requirements", id: U("Download an invoice") });
  assert.equal(d.omitted, 1);
  assert.ok(!d.nodes.some((n) => n.title === "Oddly kinded" || n.title === "A copy is kept"), JSON.stringify(d.nodes));
  assert.ok(!d.mermaid.includes("Oddly") && !d.mermaid.includes("A copy is kept"), d.mermaid);
});

test("a use case with no level writes no stereotype, and one with no primary actor draws no actor", () => {
  const m = req({ "use-case": { "Find an invoice": (e) => { delete e.fields.level; delete e.fields["primary-actor"]; } } });
  const d = diagram(m, { shape: "usecase", id: U("Find an invoice") });
  assert.deepEqual(lines(d), ["flowchart LR", '  n0(["<b>Find an invoice</b>"]):::middle', "  classDef middle stroke-width:2px"]);
  assert.deepEqual([d.links, d.actor], [[], ""]);
});

test("sixty requirements on a feature are refused, and a requirement naming one thing twice draws it once", () => {
  const sixty = req({}, Array.from({ length: 60 }, (_, i) => ({ id: `01a0ffff-0000-7000-8000-0000000006${String(i).padStart(2, "0")}`, type: "requirement", name: `Requirement ${i}`, fields: { id: `01a0ffff-0000-7000-8000-0000000006${String(i).padStart(2, "0")}`, source: "Local", kind: "quality", modality: "should" }, sections: [{ heading: "Applies to", tables: [{ columns: ["Type", "Entity"], rows: [["feature", "Invoice download"]] }] }] })));
  refused(() => diagram(sixty, { shape: "requirements", id: I("features/invoice-download") }), "cannot_draw", { shape: "requirements", reason: "too_large", nodes: 61, limit: DIAGRAM_CAP });
  const twice = req({ requirement: { "A copy is the invoice as issued": (e) => { e.sections.find((x) => x.heading === "Applies to").tables[0].rows.push(["use-case", "Download an invoice"]); } } });
  const d = diagram(twice, { shape: "requirements", id: R("A copy is the invoice as issued") });
  assert.deepEqual([d.nodes.length, d.links.length, d.edges], [2, 1, 1]);
});

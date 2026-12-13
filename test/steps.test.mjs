// The steps diagram: one flow of the flow pack as a flowchart, over the worked example's three
// flows and over clones of it edited in place for what the example does not hold. A picture's
// whole source is compared, written by hand from the example's pages, because a client draws
// exactly what is sent and a line out of place is a different picture.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { BpmnModdle as Reader } from "bpmn-moddle";
import { diagram, label } from "../lib/diagram.mjs";
import { ModelError } from "../lib/errors.mjs";
import { exampleSnapshot, instanceSnapshot, idAt, fixtureRoot } from "./helpers.mjs";

const s = exampleSnapshot();
const I = (address) => idAt(s, address);
// A flow by its folder, and one of its steps by its slug.
const F = (slug) => I(`flows/${slug}`);
const S = (flow, slug) => I(`flows/${flow}/steps/${slug}`);
const lines = (d) => d.mermaid.split("\n");
const refused = (fn, code, details) => assert.throws(fn, (e) => {
  assert.ok(e instanceof ModelError, String(e));
  assert.equal(e.code, code);
  if (details) assert.deepEqual(e.details, details);
  return true;
});
const steps = (m, id) => diagram(m, { shape: "steps", id });
// A clone's entity by id, to be edited in place.
const of = (m, id) => m.entities.find((e) => e.id === id);
// A frame's boxes, read from the source: the names declared between a subgraph and its end.
const frames = (d) => {
  const out = [];
  for (const line of lines(d)) {
    const open = line.match(/^ {2}subgraph (l\d+) \["(.*)"\]$/);
    if (open) out.push({ frame: open[1], label: open[2], boxes: [] });
    else if (line === "  end") continue;
    else if (/^ {4}\S/.test(line)) out.at(-1).boxes.push(line.trim().match(/^\w+/)[0]);
  }
  return out;
};

test("a flow is its steps in their lanes, its gateways as diamonds and its parties as boxes", () => {
  // the example's flow with a question, a path back and a message to another flow
  const d = steps(s, F("build-a-change"));
  assert.deepEqual([d.shape, d.title, d.omitted], ["steps", "Build a change", 0]);
  assert.deepEqual(lines(d), [
    "flowchart LR",
    '  subgraph l0 ["Backend Engineer"]',
    '    n0(("Specification approved"))',
    '    n1("Write the change")',
    "  end",
    '  subgraph l1 ["Build server"]',
    '    g0{"X"}',
    '    n2("Run the suite")',
    "  end",
    '  subgraph l2 ["Reviewer"]',
    '    n3("Review the change")',
    '    g1{"Change accepted?"}',
    "  end",
    '  subgraph l3 ["Backend Engineer"]',
    '    n4("Write the draft page")',
    "  end",
    '  subgraph l4 ["Reviewer"]',
    '    n5("Read the draft page")',
    '    n6(("Change handed to release"))',
    "  end",
    '  subgraph l5 ["Backend Engineer"]',
    '    n7("Fix the findings")',
    "  end",
    '  n8["Publish a release"]',
    "  n0 --> n1",
    "  n1 --> g0",
    "  g0 --> n2",
    "  n2 --> n3",
    "  n3 --> g1",
    '  g1 -->|"yes"| n4',
    '  g1 -->|"no"| n7',
    "  n4 --> n5",
    "  n5 --> n6",
    "  n7 --> g0",
    '  n6 -.->|"Release requested"| n8',
  ]);
  const step = (node, slug, title, lane) => ({ node, id: S("build-a-change", slug), title, type: "step", lane });
  assert.deepEqual(d.nodes, [
    step("n0", "specification-approved", "Specification approved", "Backend Engineer"),
    step("n1", "write-the-change", "Write the change", "Backend Engineer"),
    step("n2", "run-the-suite", "Run the suite", "Build server"),
    step("n3", "review-the-change", "Review the change", "Reviewer"),
    step("n4", "write-the-draft-page", "Write the draft page", "Backend Engineer"),
    step("n5", "read-the-draft-page", "Read the draft page", "Reviewer"),
    step("n6", "change-handed-to-release", "Change handed to release", "Reviewer"),
    step("n7", "fix-the-findings", "Fix the findings", "Backend Engineer"),
    { node: "n8", id: F("publish-a-release"), title: "Publish a release", type: "flow" },
  ]);
  const link = (from, to, l = "") => ({ from, to, label: l });
  assert.deepEqual(d.links, [
    link("n0", "n1"), link("n1", "g0"), link("g0", "n2"), link("n2", "n3"), link("n3", "g1"),
    link("g1", "n4", "yes"), link("g1", "n7", "no"), link("n4", "n5"), link("n5", "n6"), link("n7", "g0"),
    link("n6", "n8", "Release requested"),
  ]);
  assert.equal(d.edges, d.links.length);
  assert.ok(d.nodes.every((n) => n.type === "step" ? typeof n.lane === "string" : n.lane === undefined));
});

test("a flow with no question and no party is boxes and arrows in one walk", () => {
  // No flow of the example has neither: the one with no question is the party of the message the
  // other sends it. With that message taken away it is a straight walk in one lane.
  const m = structuredClone(s);
  const sender = of(m, S("build-a-change", "change-handed-to-release"));
  sender.sections = sender.sections.filter((x) => x.heading !== "Sends");
  m.edges = m.edges.filter((x) => !(x.from === sender.id && x.via === "Sends.Entity"));
  const d = steps(m, F("publish-a-release"));
  assert.deepEqual([d.title, d.edges, d.omitted], ["Publish a release", 4, 0]);
  assert.deepEqual(lines(d), [
    "flowchart LR",
    '  subgraph l0 ["Reviewer"]',
    '    n0(("Release requested"))',
    '    n1("Merge and tag the release")',
    '    n2("Publish the page")',
    '    n3("Watch the release")',
    '    n4(("Change released"))',
    "  end",
    "  n0 --> n1",
    "  n1 --> n2",
    "  n2 --> n3",
    "  n3 --> n4",
  ]);
  assert.deepEqual(d.nodes.map((n) => [n.node, n.title, n.lane]), [
    ["n0", "Release requested", "Reviewer"], ["n1", "Merge and tag the release", "Reviewer"], ["n2", "Publish the page", "Reviewer"],
    ["n3", "Watch the release", "Reviewer"], ["n4", "Change released", "Reviewer"],
  ]);
});

test("a phase and a process are drawn as the flow that realizes them", () => {
  // the phase's id gives the same answer as the flow's but for nothing
  assert.deepEqual(steps(s, I("processes/delivery/phases/build")), steps(s, F("build-a-change")));
  // and so does its address
  assert.deepEqual(steps(s, "processes/delivery/phases/build"), steps(s, F("build-a-change")));
  // The example has no flow that realizes a process end to end; a clone gives the process one.
  const m = structuredClone(s);
  m.edges.push({ from: F("credit-a-charge"), to: I("processes/delivery"), via: "Realizes.Entity", attrs: { Type: "process", Owner: "" } });
  assert.deepEqual(steps(m, I("processes/delivery")), steps(m, F("credit-a-charge")));
});

test("of two flows that realize one phase the first by name is drawn", () => {
  // A clone in which a second flow realizes the phase the example's release flow realizes. Its
  // page sits first, so its name alone decides: first by name it is drawn, renamed past the other
  // it is not.
  const m = structuredClone(s);
  m.edges.push({ from: F("credit-a-charge"), to: I("processes/delivery/phases/release"), via: "Realizes.Entity", attrs: { Type: "phase", Owner: "Delivery" } });
  const phase = I("processes/delivery/phases/release");
  assert.equal(steps(m, phase).title, "Credit a charge");
  assert.deepEqual(steps(m, phase), steps(m, phase));
  of(m, F("credit-a-charge")).name = "Settle a charge";
  assert.equal(steps(m, phase).title, "Publish a release");
  assert.deepEqual(steps(m, phase), steps(m, F("publish-a-release")));
});

test("a lane the path comes back to is two frames with one label", () => {
  const d = steps(s, F("build-a-change"));
  const f = frames(d);
  assert.deepEqual(f.map((x) => [x.frame, x.label]), [
    ["l0", "Backend Engineer"], ["l1", "Build server"], ["l2", "Reviewer"], ["l3", "Backend Engineer"], ["l4", "Reviewer"], ["l5", "Backend Engineer"],
  ]);
  // Every frame has an id of its own, and a lane's label stands on each frame it has.
  assert.equal(new Set(f.map((x) => x.frame)).size, f.length);
  assert.deepEqual([...new Set(f.map((x) => x.label))], ["Backend Engineer", "Build server", "Reviewer"]);
  // No frame holds boxes that are not neighbors on the path: each box in a frame is reached by an
  // arrow from the one before it, and every box stands in exactly one frame.
  for (const { boxes } of f)
    for (let i = 1; i < boxes.length; i++) assert.ok(d.links.some((l) => l.from === boxes[i - 1] && l.to === boxes[i]), `${boxes[i - 1]} → ${boxes[i]}`);
  const framed = f.flatMap((x) => x.boxes);
  assert.equal(new Set(framed).size, framed.length);
  // A step's lane in `nodes` is the label of the frame it stands in.
  for (const n of d.nodes.filter((x) => x.type === "step")) assert.equal(n.lane, f.find((x) => x.boxes.includes(n.node)).label, n.node);
});

test("a flow with no lanes has no frame and its nodes no lane", () => {
  // a clone with every step's lane removed
  const m = structuredClone(s);
  const flow = F("build-a-change");
  for (const e of m.entities) if (e.type === "step" && e.owner === flow) delete e.fields.lane;
  m.edges = m.edges.filter((x) => !(x.via === "lane" && of(m, x.from)?.owner === flow));
  const d = steps(m, flow);
  assert.ok(!d.mermaid.includes("subgraph"), d.mermaid);
  assert.ok(!lines(d).includes("  end"), d.mermaid);
  assert.deepEqual(lines(d).slice(0, 12), [
    "flowchart LR",
    '  n0(("Specification approved"))',
    '  n1("Write the change")',
    '  g0{"X"}',
    '  n2("Run the suite")',
    '  n3("Review the change")',
    '  g1{"Change accepted?"}',
    '  n4("Write the draft page")',
    '  n5("Read the draft page")',
    '  n6(("Change handed to release"))',
    '  n7("Fix the findings")',
    '  n8["Publish a release"]',
  ]);
  assert.ok(d.nodes.every((n) => !("lane" in n)), JSON.stringify(d.nodes));
  // The arrows are the flow's own, whatever its lanes.
  assert.deepEqual(d.links, steps(s, flow).links);
});

test("a name with a quote, a hash, an angle or a bar is escaped in a circle, a diamond and an arrow's label", () => {
  // a clone: the start event's name, the question and one of its answers each carry all four
  const odd = 'A "quote" #hash <angle> |bar';
  const m = structuredClone(s);
  of(m, S("build-a-change", "specification-approved")).name = odd;
  const asking = of(m, S("build-a-change", "review-the-change"));
  asking.fields.question = odd;
  const leads = asking.sections.find((x) => x.heading === "Leads to");
  for (const row of leads.table.rows) if (row[1] === "yes") row[1] = odd;
  for (const x of m.edges) if (x.from === asking.id && x.via === "Leads to.Step" && x.attrs.When === "yes") x.attrs.When = odd;
  const d = steps(m, F("build-a-change"));
  const escaped = label(odd);
  assert.notEqual(escaped, odd);
  assert.ok(lines(d).includes(`    n0(("${escaped}"))`), d.mermaid);
  assert.ok(lines(d).includes(`    g1{"${escaped}"}`), d.mermaid);
  assert.ok(lines(d).includes(`  g1 -->|"${escaped}"| n4`), d.mermaid);
  // The answer carries the words as written, for a client to show without decoding the source.
  assert.equal(d.nodes[0].title, odd);
  assert.deepEqual(d.links.find((l) => l.from === "g1" && l.to === "n4"), { from: "g1", to: "n4", label: odd });
  for (const raw of ['"quote"', "#hash", "<angle>"]) assert.ok(!d.mermaid.includes(raw), raw);
});

test("every end of a link is a box of the picture, and an end that is no node is a gateway or an outside party", () => {
  // over the three flows
  for (const slug of ["build-a-change", "publish-a-release", "credit-a-charge"]) {
    const d = steps(s, F(slug));
    const boxes = new Set(lines(d).map((line) => line.match(/^\s+([ngp]\d+)[([{]/)?.[1]).filter(Boolean));
    const nodes = new Set(d.nodes.map((n) => n.node));
    for (const n of nodes) assert.ok(boxes.has(n), `${slug}: ${n}`);
    for (const l of d.links) for (const end of [l.from, l.to]) {
      assert.ok(boxes.has(end), `${slug}: ${end}`);
      if (!nodes.has(end)) assert.match(end, /^[gp]\d+$/, `${slug}: ${end}`);
    }
    // Every arrow drawn is one link.
    assert.equal(d.links.length, lines(d).filter((line) => / -->| -\.->/.test(line)).length, slug);
    assert.equal(d.edges, d.links.length, slug);
  }
  // An outside party is a box of its words, which no entity stands behind.
  const d = steps(s, F("credit-a-charge"));
  assert.deepEqual(lines(d), [
    "flowchart LR",
    '  subgraph l0 ["Billing desk"]',
    '    n0(("Credit requested"))',
    '    n1("Check the charge")',
    '    g0{"Charge wrong?"}',
    '    n2("Issue the credit note")',
    '    n3(("Credit note sent"))',
    '    n4(("Request declined"))',
    "  end",
    '  p0["Customer"]',
    "  n0 --> n1",
    "  n1 --> g0",
    '  g0 -->|"yes"| n2',
    '  g0 -->|"no"| n4',
    "  n2 --> n3",
    "  p0 -.-> n0",
    "  n3 -.-> p0",
    "  n4 -.-> p0",
  ]);
  assert.deepEqual(d.nodes.map((n) => n.node), ["n0", "n1", "n2", "n3", "n4"]);
});

// The example with Credit a charge's own steps replaced by `n` in one line, `Step 0` and on. With
// `split`, the first asks a question whose two answers lead to the next and the one after, which
// so has two steps leading into it: one gateway after the first and one merge, two boxes more.
const credit = F("credit-a-charge");
const withSteps = (n, split = false) => {
  const m = structuredClone(s);
  const gone = new Set(m.entities.filter((e) => e.type === "step" && e.owner === credit).map((e) => e.id));
  m.entities = m.entities.filter((e) => !gone.has(e.id));
  m.edges = m.edges.filter((x) => !gone.has(x.from) && !gone.has(x.to));
  const task = I("step-kinds/task");
  const at = (i) => `chain-${String(i).padStart(2, "0")}`;
  for (let i = 0; i < n; i++) {
    const next = split && i === 0 ? [[1, "yes"], [2, "no"]] : i < n - 1 ? [[i + 1, ""]] : [];
    const t = { caption: null, columns: ["Step", "When"], rows: next.map(([j, when]) => [`Step ${j}`, when]) };
    m.entities.push({
      id: at(i), address: `flows/credit-a-charge/steps/${at(i)}`, type: "step", name: `Step ${i}`, tagline: "", owner: credit,
      path: `example/model/flows/credit-a-charge/steps/${at(i)}.md`, fields: { kind: "Task", ...(split && i === 0 ? { question: "Which?" } : {}) },
      sections: next.length ? [{ heading: "Leads to", text: "", tables: [t], table: t }] : [], markdown: "",
    });
    m.edges.push({ from: at(i), to: task, via: "kind", attrs: {} });
    for (const [j, when] of next) m.edges.push({ from: at(i), to: at(j), via: "Leads to.Step", attrs: { When: when } });
  }
  return m;
};

test("the limit counts the steps and the gateways, and no party", () => {
  // Forty-eight steps with a question and a merge are fifty boxes, and are drawn.
  const fifty = steps(withSteps(48, true), credit);
  assert.equal(lines(fifty).filter((line) => /^ {2}[ng]\d+[({]/.test(line)).length, 50);
  assert.deepEqual(lines(fifty).filter((line) => /^ {2}g\d+\{/.test(line)), ['  g0{"Which?"}', '  g1{"X"}']);
  // Forty-nine with the same are fifty-one, and are refused.
  refused(() => steps(withSteps(49, true), credit), "cannot_draw", { shape: "steps", reason: "too_large", nodes: 51, limit: 50 });
  // The sentence says what is counted: a gateway is a box and no node.
  assert.throws(() => steps(withSteps(49, true), credit), { message: "the steps diagram would draw 51 steps and gateways, more than the 50 it holds" });
  // A party is no box the limit counts: fifty boxes with a party to send to are drawn.
  const m = withSteps(48, true);
  m.entities.find((e) => e.id === "chain-47").fields["message-to"] = "Someone";
  const d = steps(m, credit);
  assert.ok(lines(d).includes('  p0["Someone"]'), d.mermaid);
  assert.ok(lines(d).includes("  n47 -.-> p0"), d.mermaid);
});

test("a party whose only message goes to the flow itself has no box and is no node", () => {
  // a clone in which a step of another flow sends to the flow as a whole, and to no step of it
  const m = structuredClone(s);
  const target = F("publish-a-release");
  const sender = of(m, S("credit-a-charge", "issue-the-credit-note"));
  const t = { caption: null, columns: ["Type", "Entity", "Owner"], rows: [["flow", "Publish a release", ""]] };
  sender.sections.push({ heading: "Sends", text: "", tables: [t], table: t });
  m.edges.push({ from: sender.id, to: target, via: "Sends.Entity", attrs: { Type: "flow", Owner: "" } });
  const d = steps(m, target), before = steps(s, target);
  assert.ok(!d.mermaid.includes("Credit a charge"), d.mermaid);
  assert.ok(!d.nodes.some((n) => n.id === credit), JSON.stringify(d.nodes));
  assert.deepEqual(lines(d), lines(before));
  assert.deepEqual([d.nodes, d.links], [before.nodes, before.links]);
});

test("steps refuses what it cannot draw", () => {
  // A model without the pack has no flow to name.
  refused(() => steps(instanceSnapshot(), "anything"), "unknown_type");
  assert.throws(() => steps(instanceSnapshot(), "anything"), (e) => e.details.type === "flow");
  // An id of another type.
  refused(() => steps(s, I("seats/reviewer")), "invalid_argument", { argument: "id", reason: "not a flow, a phase or a process" });
  // A phase and a process no flow realizes.
  const cannot = (reason, nodes = 0) => ({ shape: "steps", reason, nodes, limit: 50 });
  refused(() => steps(s, I("processes/delivery/phases/specify")), "cannot_draw", cannot("unrealized"));
  assert.throws(() => steps(s, I("processes/delivery/phases/specify")),
    { message: "no flow realizes Specify, so the steps diagram has nothing to draw; the process diagram draws a process" });
  refused(() => steps(s, I("processes/delivery")), "cannot_draw", cannot("unrealized"));
  // A flow with no steps.
  const empty = structuredClone(s);
  const gone = new Set(empty.entities.filter((e) => e.type === "step" && e.owner === credit).map((e) => e.id));
  empty.entities = empty.entities.filter((e) => !gone.has(e.id));
  empty.edges = empty.edges.filter((x) => !gone.has(x.from) && !gone.has(x.to));
  refused(() => steps(empty, credit), "cannot_draw", cannot("empty"));
  // A path the writer cannot follow: a row of ## Leads to that names no step of the flow. The
  // page is named by its address, as every answer names where a page sits, without the folder the
  // model was read from.
  const broken = structuredClone(s);
  of(broken, S("credit-a-charge", "credit-requested")).sections.find((x) => x.heading === "Leads to").table.rows[0][0] = "Nothing here";
  refused(() => steps(broken, credit), "cannot_draw", cannot("unreadable"));
  assert.throws(() => steps(broken, credit), {
    message: 'the steps diagram cannot follow the path: flows/credit-a-charge/steps/credit-requested: a row of ## Leads to names "Nothing here", which is no step of Credit a charge',
  });
  // Fifty-one steps in one line are more than a picture holds.
  refused(() => steps(withSteps(51), credit), "cannot_draw", cannot("too_large", 51));
});

// What a client words the picture from: every id an entity's, by the snapshot's own pages.
test("the path is every row of Leads to with its answer", () => {
  const d = steps(s, F("build-a-change"));
  const B = (slug) => S("build-a-change", slug);
  const row = (from, to, when = null) => ({ from: B(from), to: B(to), when });
  assert.deepEqual(d.path, [
    row("specification-approved", "write-the-change"),
    row("write-the-change", "run-the-suite"),
    row("run-the-suite", "review-the-change"),
    row("review-the-change", "write-the-draft-page", "yes"),
    row("review-the-change", "fix-the-findings", "no"),
    row("write-the-draft-page", "read-the-draft-page"),
    row("read-the-draft-page", "change-handed-to-release"),
    row("fix-the-findings", "run-the-suite"),
  ]);
  // One entry for each row of each step's table.
  const rows = s.entities.filter((e) => e.type === "step" && e.owner === F("build-a-change"))
    .reduce((n, e) => n + (e.sections.find((x) => x.heading === "Leads to")?.tables[0].rows.length ?? 0), 0);
  assert.equal(d.path.length, rows);
  assert.deepEqual(d.asks, [{ step: B("review-the-change"), question: "Change accepted?" }]);
  assert.deepEqual([d.splits, d.joins], [[], []]);
  // No other shape's answer carries them.
  const other = diagram(s, { shape: "process", id: I("processes/delivery") });
  for (const field of ["path", "asks", "splits", "joins", "messages"]) assert.ok(!(field in other), field);
});

test("a question, a split and a join are named by their steps", () => {
  // a clone with `split` and `join` set beside the example's question
  const m = structuredClone(s);
  const B = (slug) => S("build-a-change", slug);
  of(m, B("write-the-change")).fields.split = "parallel";
  of(m, B("run-the-suite")).fields.join = "parallel";
  const d = steps(m, F("build-a-change"));
  assert.deepEqual(d.asks, [{ step: B("review-the-change"), question: "Change accepted?" }]);
  assert.deepEqual(d.splits, [B("write-the-change")]);
  assert.deepEqual(d.joins, [B("run-the-suite")]);
  // The join is the gateway before the step it is written on, now parallel.
  assert.ok(lines(d).includes('    g0{"+"}'), d.mermaid);
});

test("a message has two ends, an entity's id or an outside party's words", () => {
  // the example's message between its two flows, seen from each
  const sent = { from: { id: S("build-a-change", "change-handed-to-release"), name: "Change handed to release" }, to: { id: F("publish-a-release"), name: "Publish a release" }, name: "Release requested" };
  assert.deepEqual(steps(s, F("build-a-change")).messages, [sent]);
  assert.deepEqual(steps(s, F("publish-a-release")).messages, [
    { from: { id: F("build-a-change"), name: "Build a change" }, to: { id: S("publish-a-release", "release-requested"), name: "Release requested" }, name: null },
  ]);
  // and a clone in which the sending step also tells an outside party, in words
  const m = structuredClone(s);
  of(m, S("build-a-change", "change-handed-to-release")).fields["message-to"] = "Release desk";
  const d = steps(m, F("build-a-change"));
  assert.deepEqual(d.messages, [sent, { from: sent.from, to: { id: null, name: "Release desk" }, name: null }]);
  assert.ok(lines(d).includes('  p0["Release desk"]'), d.mermaid);
  assert.ok(lines(d).includes("  n6 -.-> p0"), d.mermaid);
  assert.equal(d.omitted, 0);
});

test("a message to the flow itself is in messages, counted in omitted and not drawn", () => {
  // a clone whose step sends to its own flow as a whole
  const m = structuredClone(s);
  const flow = F("build-a-change");
  const sender = of(m, S("build-a-change", "fix-the-findings"));
  const t = { caption: null, columns: ["Type", "Entity", "Owner"], rows: [["flow", "Build a change", ""]] };
  sender.sections.push({ heading: "Sends", text: "", tables: [t], table: t });
  m.edges.push({ from: sender.id, to: flow, via: "Sends.Entity", attrs: { Type: "flow", Owner: "" } });
  const d = steps(m, flow), before = steps(s, flow);
  assert.deepEqual(d.messages, [
    before.messages[0],
    { from: { id: sender.id, name: "Fix the findings" }, to: { id: flow, name: "Build a change" }, name: null },
  ]);
  assert.equal(d.omitted, 1);
  assert.deepEqual([d.mermaid, d.links, d.edges], [before.mermaid, before.links, before.edges]);
});

test("a question that is no text asks nothing", () => {
  // a clone in which the asking step writes its question as a list, and another writes split and join as lists
  const m = structuredClone(s);
  const B = (slug) => S("build-a-change", slug);
  of(m, B("review-the-change")).fields.question = ["Change accepted?", "Really?"];
  of(m, B("write-the-change")).fields.split = ["parallel"];
  of(m, B("run-the-suite")).fields.join = ["parallel"];
  const d = steps(m, F("build-a-change"));
  assert.deepEqual([d.asks, d.splits, d.joins], [[], [], []]);
  assert.ok(!JSON.stringify(d).includes("undefined"), JSON.stringify(d.asks));
});

test("an answer written in backticks comes into the path without them, as on its arrow", () => {
  const m = structuredClone(s);
  const asking = of(m, S("build-a-change", "review-the-change"));
  for (const row of asking.sections.find((x) => x.heading === "Leads to").table.rows) row[1] = `\`${row[1]}\``;
  for (const x of m.edges) if (x.from === asking.id && x.via === "Leads to.Step") x.attrs.When = `\`${x.attrs.When}\``;
  const d = steps(m, F("build-a-change"));
  const answered = d.path.filter((p) => p.from === asking.id);
  assert.deepEqual(answered.map((p) => p.when), ["yes", "no"]);
  assert.deepEqual(d.links.filter((l) => l.from === "g1").map((l) => l.label), ["yes", "no"]);
});

test("a step with two rows and no question has two entries in the path, neither with an answer", () => {
  // a clone in which the asking step's question and answers are taken away
  const m = structuredClone(s);
  const asking = of(m, S("build-a-change", "review-the-change"));
  delete asking.fields.question;
  for (const row of asking.sections.find((x) => x.heading === "Leads to").table.rows) row[1] = "";
  for (const x of m.edges) if (x.from === asking.id && x.via === "Leads to.Step") x.attrs.When = "";
  const d = steps(m, F("build-a-change"));
  assert.deepEqual(d.path.filter((p) => p.from === asking.id), [
    { from: asking.id, to: S("build-a-change", "write-the-draft-page"), when: null },
    { from: asking.id, to: S("build-a-change", "fix-the-findings"), when: null },
  ]);
  assert.deepEqual(d.asks, []);
});

// The flow's file, only where the call asks for it, and what its elements stand for.
const FLOWS = ["build-a-change", "credit-a-charge", "publish-a-release"];
// The meta-model's kept file of each flow, fetched with the release it was written by, found
// by the flow's slug.
const kept = path.join(fixtureRoot, "verify", "fixtures", "flows");
const keptFile = (slug) => fs.readFileSync(path.join(kept, fs.readdirSync(kept).find((f) => f.startsWith(`${slug}.`))), "utf8");
const withFile = (slug) => diagram(s, { shape: "steps", id: F(slug), file: true });

test("the file is the meta-model's, byte for byte", () => {
  for (const slug of FLOWS) assert.equal(withFile(slug).xml, keptFile(slug), slug);
});

test("the reader the viewer is built on opens every flow of the example with no warning", async () => {
  for (const slug of FLOWS) {
    const { warnings } = await new Reader().fromXML(withFile(slug).xml);
    assert.equal(warnings.length, 0, `${slug}: ${warnings.map((w) => w.message).join("; ")}`);
  }
});

// Every element of a file as the reader reads it, by id: the kinds of the elements that carry
// each id, without the namespace's prefix, each element counted once however often another
// refers to it.
const kindsById = async (xml) => {
  const { rootElement } = await new Reader().fromXML(xml);
  const seen = new Set(), found = new Map();
  const walk = (v) => {
    if (!v || typeof v !== "object" || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (typeof v.$type === "string" && typeof v.id === "string") found.set(v.id, [...(found.get(v.id) ?? []), v.$type.replace(/^[^:]+:/, "")]);
    for (const k of Object.keys(v)) if (!k.startsWith("$")) walk(v[k]);
  };
  walk(rootElement);
  return found;
};
// The kind of element that stands for each type of entity: a flow is a pool, its own or another's,
// a seat a lane, a step a task or an event, and a data object a reference to it.
const KIND_OF = { flow: /^Participant$/, seat: /^Lane$/, step: /^(\w*Task|SubProcess|CallActivity|\w*Event)$/, "flow-data-object": /^DataObjectReference$/ };

test("every element is in the file and stands for the entity it names", async () => {
  const typeOf = new Map(s.entities.map((e) => [e.id, e.type]));
  for (const slug of FLOWS) {
    const d = withFile(slug);
    const kinds = await kindsById(d.xml);
    // Each element is the id of exactly one element of the file, of the kind its entity stands as.
    for (const { element, id } of d.elements) {
      const of = kinds.get(element) ?? [];
      assert.equal(of.length, 1, `${slug}: ${element} is ${of.join(", ") || "nothing"}`);
      assert.match(of[0], KIND_OF[typeOf.get(id)], `${slug}: ${element}, a ${typeOf.get(id)}, is ${of[0]}`);
    }
    // The pool comes first and stands for the flow; a step's element is its node's entity.
    assert.equal(d.elements[0].id, F(slug), slug);
    const stepIds = new Set(d.nodes.filter((n) => n.type === "step").map((n) => n.id));
    assert.deepEqual(d.elements.filter((e) => stepIds.has(e.id)).map((e) => e.id), d.nodes.filter((n) => n.type === "step").map((n) => n.id), slug);
    assert.equal(new Set(d.elements.map((e) => e.element)).size, d.elements.length, slug);
  }
  // The example's flow with lanes that are seats, data and another flow, whole: the pool, the two
  // lanes that are seats and not the one that is a name only, the steps, one data reference for
  // each step and data object it uses, those of one data object sharing its id, and the other flow.
  const d = withFile("build-a-change");
  // They come in that order, pool, lanes, steps, data references and parties, which is not the
  // order the file writes them in: one run of each kind of element, read from the file itself.
  const kinds = await kindsById(d.xml);
  const runs = d.elements.map(({ element }) => kinds.get(element)[0].replace(KIND_OF.step, "step"))
    .filter((k, i, all) => k !== all[i - 1]);
  assert.deepEqual(runs, ["Participant", "Lane", "step", "DataObjectReference", "Participant"]);
  const B = (slug) => S("build-a-change", slug);
  const D = (slug) => I(`flows/build-a-change/flow-data-objects/${slug}`);
  assert.deepEqual(d.elements.map((e) => e.id), [
    F("build-a-change"),
    I("seats/backend-engineer"), I("seats/reviewer"),
    B("specification-approved"), B("write-the-change"), B("run-the-suite"), B("review-the-change"),
    B("write-the-draft-page"), B("read-the-draft-page"), B("change-handed-to-release"), B("fix-the-findings"),
    D("specification"), D("reviewed-change"), D("reviewed-change"), D("reviewed-change"), D("review-findings"),
    D("specification"), D("draft-page"), D("draft-page"), D("review-findings"), D("reviewed-change"),
    F("publish-a-release"),
  ]);
  // An outside party is no element: the flow that holds one lists none for it.
  const credit = withFile("credit-a-charge");
  assert.ok(credit.elements.every((e) => s.entities.some((x) => x.id === e.id)));
});

test("an answer carries no file unless it is asked for", () => {
  for (const d of [steps(s, F("build-a-change")), diagram(s, { shape: "steps", id: F("build-a-change"), file: false })]) {
    assert.equal(d.xml, undefined);
    assert.equal(d.elements, undefined);
    assert.ok(!("xml" in d) && !("elements" in d));
  }
});

test("file is steps' alone", () => {
  for (const file of [true, false])
    refused(() => diagram(s, { shape: "process", id: I("processes/delivery"), file }), "invalid_argument", { argument: "file", reason: "not taken by process" });
});

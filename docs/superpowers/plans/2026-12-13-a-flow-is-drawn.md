# A flow is drawn, the MCP server's part — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `diagram` gains the shape `steps`: one flow of the flow pack as a Mermaid flowchart every client reads, the fields a client words it from, and, where the call asks with `file: true`, the flow's file with its diagram and the entities its elements stand for.

**Architecture:** One builder in `lib/diagram.mjs` over the meta-model's `flowGraphOf`, which already applies the pack's mapping: the builder writes the Mermaid, the nodes, the links and the wording fields from that one flow graph and reads no page itself except for the `## Leads to` rows. The file comes from `flowLayoutOf` and `flowFileOf`, called only for `file: true`. Nothing of the layout is built here.

**Tech Stack:** Node 22+, `node:test`, Zod, `@companygraph/meta-model` 0.101.0 with its export `./flow`, and `bpmn-moddle` as a development dependency for one test.

**Spec:** `companygraph/meta-model`, `docs/superpowers/specs/2026-12-12-a-flow-is-drawn-design.md`, "The name in code" and "Part 2: the MCP server serves it". The spec lives in the meta-model because it spans five repositories; this plan is Part 2 alone.

## Global Constraints

- The mark of the notation stands in no identifier: no function, argument, output field, shape name, test name, file name or commit message carries it. The shape is `steps`, the argument `file`, the fields `xml` and `elements`. Prose in `docs/INTERFACE.md` and `README.md` says what the file is once, "a BPMN™ 2.0 file", and then the document carries the line "BPMN and Business Process Model and Notation are either registered trademarks or trademarks of Object Management Group, Inc. in the United States and/or other countries." once. No text says compliant, conformant or certified.
- The Mermaid source holds no word in any language but the model's: names, questions, answers and message names from the pages, Mermaid's syntax, and the two signs `X` and `+` for a gateway that has no name.
- `test/portability.test.mjs` refuses any name of an entity of the example or the reference instance, longer than three characters, anywhere in `lib/` or `bin/`, comments included. `Task`, `Build`, `Release`, `Reviewer`, `Delivery`, `Service` and `Specification` are such names: write element kinds in lower case as the meta-model does (`task`, `user-task`), and name no example entity in a comment.
- The answer is a strict object: every field the builder returns is declared in `OUTPUTS.diagram` (`lib/schemas.mjs`) and described in `docs/INTERFACE.md` in the same pull request. `npm run interface` rewrites the document's examples.
- `types/` is built, never edited by hand: after a JSDoc change run `npm run build` and commit what it wrote; `npm run build:check` holds it.
- A tool's description is at most sixty words by `test/descriptions.test.mjs`'s count and keeps `list_references`, `landscape`, `usecase`, `scenario`, `requirements` and `Returns`.
- `processDiagram` is called by sites on a `model.json` with no schemas. Nothing shared with it starts to need schemas.
- At most 50 boxes (`DIAGRAM_CAP`): `steps` counts the steps and the gateways, and neither parties nor data.
- Commits: `--author "Implementer <implementer@companygraph.io>"`, a subject that is a sentence in plain words, a prose body, one line beginning `Verified:` naming what ran and passed, then `Process: Delivery`, `Phase: Implement`, `Track: Code` and `Co-Authored-By` with no blank line between them. This plan's own commit is the Planner's, `Phase: Plan`.
- `export PATH=/opt/homebrew/bin:$PATH` before any command. Before each commit: `npm test`, `npm run typecheck`, `npm run build:check`, `sh conventions/conventions-format`, `sh conventions/conventions-check`.
- Nothing is merged, tagged, released or re-pinned without the owner's word. No host and no chat server moves in this plan.

## Review Focus

1. A lane the path leaves and comes back to must be two frames with one label and two ids, never one frame holding steps that are not neighbors on the path. Pinned in Task 2.
2. A flow with no lanes must draw with no frame and nodes that carry no `lane`, not throw. Pinned in Task 2.
3. A question, an answer or a name that holds a quote, a `#`, a `<` or a `|` must reach Mermaid through `label()` inside a circle, a diamond and an arrow's label alike. Pinned in Task 2.
4. A phase two flows realize must draw the first by name, the same on every call; a phase none realizes and a model without the pack must be refused with a reason a client can tell apart. Pinned in Task 2.
5. A message whose end is the flow itself has no box to end on: it must be in `messages`, counted in `omitted`, and neither drawn from nowhere nor refused. Pinned in Task 3.

---

## Repositories and worktrees

| Repository | Worktree | Branch |
| --- | --- | --- |
| companygraph/mcp-server | `~/git/companygraph/mcp-server-takes-meta-model-0-101-0` | `takes-meta-model-0-101-0`, Task 1 |
| companygraph/mcp-server | `~/git/companygraph/mcp-server-a-flow-is-drawn` | `a-flow-is-drawn`, Tasks 2 to 6, cut from `main` once Task 1 is merged |

Each worktree runs `sh conventions/conventions-sync sync`, `npm ci` and `npm run fixtures` once before its first test. The local clone's `node_modules` and `test/fixtures` are older than the pin and prove nothing.

---

### Task 1: The server takes meta-model 0.101.0

It is its own pull request and goes first, as the move to 0.100.0 did (#215). It needs 0.101.0 on npm: `npm view @companygraph/meta-model@0.101.0 version` answers `0.101.0`. Until it does, stop and say so; do not pin a git form.

**Files:** `package.json` (the pin, exact), `package-lock.json`, `docs/INTERFACE.md` only where `npm run interface` changes it.

- [ ] **Step 1:** Set `"@companygraph/meta-model": "0.101.0"`, run `npm install`, then `npm run fixtures` and `npm run interface`, as `pins.json` lists after a move of this pin.
- [ ] **Step 2:** `git diff --stat` shows the two package files and nothing of `lib/`. The example did not change between the two releases, so `docs/INTERFACE.md` should not move; if it does, read the diff and say why in the commit.
- [ ] **Step 3:** `node -e 'import("@companygraph/meta-model/flow").then((m) => console.log(Object.keys(m).sort().join(" ")))'` prints `FlowError flowFileOf flowGraphOf flowLayoutOf`, and `ls test/fixtures/meta-model/verify/fixtures/flows/` lists four files ending `.bpmn`.
- [ ] **Step 4:** The commands of the Global Constraints, and `sh conventions/conventions-sync check`. Commit, subject `Take meta-model 0.101.0 and its flow module`. Push, `gh pr create`, stop for the owner's word.

---

### Task 2: The shape, its flow, its picture and its refusals

**Files:**

- Modify: `lib/schemas.mjs` (`SHAPES` gains `"steps"` last; a node gains `lane: z.string().optional()`; `DETAILS.cannot_draw.reason` gains `"unreadable"` and `"unrealized"`)
- Modify: `lib/diagram.mjs` (the header's prose, `TAKES.id`, the request typedef, the dispatch, `cannot()`, the new builder)
- Modify, only so that the suite stays green: `test/diagram.test.mjs:257` (the list of shapes in the refusal), `test/consumer-types.test.mjs:34` (the literal union), `docs/INTERFACE.md` (the sentence `` `shape` is … `` that `test/interface.test.mjs` builds from `SHAPES`)
- Test: `test/steps.test.mjs`, new, over `exampleSnapshot()` as `test/diagram.test.mjs` is

**Interfaces:**

- Consumes: `flowGraphOf(graph: InstanceGraph, id: string): FlowGraph` and `FlowError` (`code`: `"not_a_flow" | "no_steps" | "unreadable"`) from `@companygraph/meta-model/flow`; `requireType`, `requireId`, `allEdges` from `./model.mjs`; `label`, `namer`, `cannot`, `byName`, `DIAGRAM_CAP` in `lib/diagram.mjs`.
- Produces: `stepsDiagram(s: Snapshot, id: string, file?: boolean)`, not exported, returning `Drawing` and, from Tasks 3 and 4, the further fields; and inside it `flowOf(s, id): { flow: Entity, graph: FlowGraph }`, which Tasks 3 and 4 read from.

**What the builder does, in this order:**

1. `requireType(s, "flow")`, so a model without the pack answers `unknown_type` naming `flow`.
2. `requireId(s, id)`. A `flow` is itself. A `phase` or a `process` is the flow with an edge `via: "Realizes.Entity"` to it, the first by `byName` where several have one; with none, `cannot("steps", "unrealized", 0)`. Any other type is `invalid_argument` with `{ argument: "id", reason: "not a flow, a phase or a process" }`.
3. `flowGraphOf` over an `InstanceGraph` built from the snapshot's own fields (`core` is the snapshot's core version; no cast to `any`), with the flow's id. A `FlowError` is caught here and nowhere else: `no_steps` becomes `cannot("steps", "empty", 0)`, `unreadable` becomes `cannot("steps", "unreadable", 0)` whose message carries the writer's sentence, with the page named as the server names pages elsewhere, without the snapshot's `sub` prefix; any other error is thrown on.
4. More than `DIAGRAM_CAP` entries in the graph's `nodes` is `cannot("steps", "too_large", n)`.

`cannot()`'s sentences for the two new reasons: `the steps diagram cannot follow the path: <the writer's sentence>` and `no flow realizes <name>, so the steps diagram has nothing to draw; the process diagram draws a process`. Its details keep their four keys, with `nodes: 0`.

**The picture.** `flowchart LR`, then, each on its own line:

- A frame for each run of neighbors in the graph's `nodes` that share a lane, in that order: `subgraph l0 ["<lane's name>"]`, its boxes indented two more spaces, `end`. Frames are `l0`, `l1` and on. A flow with no lanes has no frame and its boxes stand at the top level.
- A step is `n0`, `n1` and on from `namer()`, each entity once, in the graph's order: an event, an element ending in `-event`, as `n0(("<name>"))`; every other step as `n1("<name>")`.
- A gateway is `g0`, `g1` and on and no node: an exclusive one as `g0{"<its question>"}`, or `g0{"X"}` where it has none; a parallel one as `g1{"+"}`.
- After the frames, a box for each party in the graph's order: another flow through `namer()` as `n8["<name>"]`, so it is a node; an outside party as `p0["<its words>"]`, `p1` and on, and no node.
- Then the sequence flows in the graph's order, `  a --> b`, or `  a -->|"<name>"| b` where the flow has a name; then the messages in the graph's order, `  a -.-> b`, or `  a -.->|"<name>"| b`. A message with an end that is the flow itself is not drawn (Task 3 counts it).
- Every name goes through `label()`. No class and no data object is written.

**The answer.** `title` is the flow's name. `nodes` are `namer()`'s, a step with `lane`, the lane's name, where it has one. `links` hold every arrow drawn, in the order drawn, `label` the flow's or the message's name or `""`; an end at a gateway or an outside party is that box's name and no node's. `edges` is `links.length`. `omitted` is `0` until Task 3.

- [ ] **Step 1: Write the failing tests** in `test/steps.test.mjs`, with `diagram`, `exampleSnapshot`, `idAt` and a `refused` helper as `test/diagram.test.mjs` has them. Write each expected picture by hand from the example's pages and the rules above, never from the function's output.

```js
test("a flow is its steps in their lanes, its gateways as diamonds and its parties as boxes", () => {
  // the example's flow with a question, a path back and a message to another flow
  const d = diagram(s, { shape: "steps", id: F("build-a-change") });
  assert.deepEqual([d.shape, d.title, d.omitted], ["steps", /* its name */, 0]);
  assert.deepEqual(lines(d), [/* every line, by hand */]);
  assert.equal(d.edges, d.links.length);
  assert.ok(d.nodes.every((n) => n.type === "step" ? typeof n.lane === "string" : n.lane === undefined));
});
test("a flow with no question and no party is boxes and arrows in one walk", /* the example's shortest flow, whole */);
test("a phase and a process are drawn as the flow that realizes them", /* the phase's id gives the same answer as the flow's but for nothing */);
test("of two flows that realize one phase the first by name is drawn", /* a clone with a second flow realizing it */);
test("a lane the path comes back to is two frames with one label", /* l-ids differ, labels equal, no frame holds steps that are not neighbors */);
test("a flow with no lanes has no frame and its nodes no lane", /* a clone with every step's lane removed */);
test("a name with a quote, a hash, an angle or a bar is escaped in a circle, a diamond and an arrow's label", /* a clone; compare with label() */);
test("every end of a link is a box of the picture, and an end that is no node is a gateway or an outside party", /* over the three flows */);
test("steps refuses what it cannot draw", () => {
  // unknown_type naming flow on instanceSnapshot(); invalid_argument for a seat's id, reason "not a flow, a phase or a process";
  // cannot_draw unrealized for a phase no flow realizes; empty for a flow with no steps;
  // unreadable for a clone whose `## Leads to` names no step of the flow, the message naming the page with no `sub` prefix;
  // too_large for a clone with fifty-one steps in one line, details nodes 51 and limit 50
});
```

- [ ] **Step 2:** `node --test test/steps.test.mjs` fails, every test for the reason that `steps` is no shape.
- [ ] **Step 3:** Build it as above. `describe_errors` serves the two new reasons through `DETAILS` with no further change; `test/schemas.test.mjs` and `test/describe-errors.test.mjs` say whether a list there must grow.
- [ ] **Step 4:** `node --test test/steps.test.mjs` passes; then the commands of the Global Constraints after `npm run build`.
- [ ] **Step 5:** Commit, subject `A flow is drawn step by step`.

---

### Task 3: What a client words the picture from

**Files:** `lib/schemas.mjs`, `lib/diagram.mjs`, `test/steps.test.mjs`.

**Interfaces:**

- Consumes: `flowOf` and the flow graph of Task 2.
- Produces, declared in `OUTPUTS.diagram`, each `.optional()` and returned by `steps` alone, every id an entity's:

```js
path: z.array(z.strictObject({ from: z.string(), to: z.string(), when: z.string().nullable() })),
asks: z.array(z.strictObject({ step: z.string(), question: z.string() })),
splits: z.array(z.string()),
joins: z.array(z.string()),
messages: z.array(z.strictObject({
  from: z.strictObject({ id: z.string().nullable(), name: z.string() }),
  to: z.strictObject({ id: z.string().nullable(), name: z.string() }),
  name: z.string().nullable(),
})),
```

`path` has one entry for each `## Leads to` row of each step, in the graph's order of steps and the table's order of rows, `when` the row's `When` or `null`; a row that names no step of the flow never gets here, since the writer refused it. `asks` is each step with a `question`; `splits` and `joins` are the steps whose `split` or `join` is written. `messages` are the graph's, an end as `{ id, name }`: a step's or a flow's id and name, the flow's own where the end is the flow itself, and `id: null` with the words for an outside party. `omitted` becomes the number of messages not drawn.

- [ ] **Step 1: Failing tests.** `the path is every row of Leads to with its answer` (the example's flow with a question: the two rows that leave the asking step carry its two answers, every other `when` is `null`, and `path.length` is the sum of the rows); `a question, a split and a join are named by their steps` (a clone with `split` and `join` set); `a message has two ends, an entity's id or an outside party's words` (the example's message between its two flows, and a clone with `message-to`); `a message to the flow itself is in messages, counted in omitted and not drawn` (a clone whose step sends to its own flow: no dashed line for it, `omitted` 1, both ends named).
- [ ] **Step 2:** They fail on fields that are `undefined`.
- [ ] **Step 3:** Build it; the other shapes' answers do not gain the fields.
- [ ] **Step 4:** The focused test, then the commands of the Global Constraints after `npm run build`.
- [ ] **Step 5:** Commit, subject `A flow's picture comes with what it is worded from`.

---

### Task 4: The file and what its elements stand for

**Files:** `lib/schemas.mjs`, `lib/diagram.mjs`, `lib/tools.mjs` (the input), `package.json` and `package-lock.json` (`bpmn-moddle` under `devDependencies`), `test/steps.test.mjs`, and `AGENTS.md` and `README.md` where a sentence lists the development dependencies.

**Interfaces:**

- Consumes: `flowLayoutOf(flowGraph): FlowLayout` and `flowFileOf(flowGraph, layout): string` from `@companygraph/meta-model/flow`. Every id in the file is a key of the flow graph or the layout: the pool's is `layout.pool.key`, a step's its node's `key`, a lane's its `key`, a party's its `key`, and a data reference's the `key` of its entry in `layout.refs`, whose `use` names the entry of the graph's `uses` that names the data object.
- Produces: the input `file: z.boolean().optional()` with a description of one sentence; `TAKES.file = ["steps"]`, so every other shape refuses `file` as it refuses an argument it does not take, whatever its value; and in `OUTPUTS.diagram`:

```js
xml: z.string().optional(),
elements: z.array(z.strictObject({ element: z.string(), id: z.string() })).optional(),
```

With `file: true` and only then, `xml` is `flowFileOf`'s string unchanged and `elements` lists, in the order pool, lanes, steps, data references, parties, which is not the order the file writes them in: the pool with the flow's id, each lane whose name is a seat with the seat's id, each step, each data reference with its data object's id, and each party that is a flow. A gateway, a lane that is a name only and an outside party are no element here. Without `file`, or with `false`, neither field is in the answer and the layout is not run.

- [ ] **Step 1: Failing tests.** `the file is the meta-model's, byte for byte` (for the example's three flows, `xml` equals the kept file of the same name under `test/fixtures/meta-model/verify/fixtures/flows/`); `the reader the viewer is built on opens every flow of the example with no warning` (`new BpmnModdle().fromXML(xml)` gives `warnings` of length 0, for each flow); `every element is in the file and stands for the entity it names` (each `element` occurs as `id="<element>"` in `xml`; the pool's `id` is the flow's; a step's is its node's; the data references of one data object share its id); `an answer carries no file unless it is asked for` (`xml` and `elements` are `undefined` without `file` and with `file: false`); `file is steps' alone` (`diagram(s, { shape: "process", id, file: true })` is `invalid_argument` with `{ argument: "file", reason: "not taken by process" }`).
- [ ] **Step 2:** They fail on `undefined` fields, on an argument that is dropped, and on a module that is not installed.
- [ ] **Step 3:** `npm install --save-dev bpmn-moddle`; build the rest. Make the sentences that list the development dependencies true again.
- [ ] **Step 4:** The focused test, then the commands of the Global Constraints after `npm run build`.
- [ ] **Step 5:** Commit, subject `A flow's file is served where the call asks for it`.

---

### Task 5: The interface says it

**Files:** `lib/tools.mjs` (the description and `id`'s), `docs/INTERFACE.md`, `README.md:23`, `scripts/interface.mjs`, `deploy/test/tools.mjs`, `test/contract.test.mjs`, `test/interface.test.mjs`, `test/server.test.mjs`.

- The description, sixty words by the test's count: "Mermaid picture of the model; edge data: list_references. Input: `shape`; `id`, `domain`, `type`, `unit` narrow. aggregate, flow, lifecycle take a context's `id`; organization without `id` draws the company; system a landscape, holds its data; usecase, scenario a use case's; requirements a feature's, product's, use case's, requirement's; steps a flow's, `file` adds its file. Returns `mermaid`, `nodes`, `links`. Max 50 nodes." If the count or a test disagrees, change the fewest words and say which.
- `id`'s description gains a clause: for `steps` a flow's, or a phase's or a process's that a flow realizes.
- `docs/INTERFACE.md`: in the `diagram` paragraph one clause for `steps` in the form of the scenario's, saying what `id` is, that `flow` stays the software pack's picture of an aggregate's commands and events, each field of Tasks 2 to 4 with its meaning, what `file` does and why it is off unless asked for, and what the fifty count; the too-large sentence gains `steps`, the empty one too; the refusal table's `cannot_draw` row names the four reasons; a sentence says the two new reasons are additions to the values of `reason`, the keys unchanged. Two headings before `## Paging`: `` ### `diagram` of a flow's steps `` and `` ### `diagram` of a flow's steps with its file ``, each with one sentence and a fence `npm run interface` fills.
- `scripts/interface.mjs`: the two calls, over the example's flow that has a question and a message.
- `README.md:23`: the row gains "a flow step by step".
- `deploy/test/tools.mjs`: one test in the form of the bounded contexts': for every flow of the instance, `steps` answers a picture that begins `flowchart LR` or refuses with `cannot_draw`; with `file: true` the answer that draws has `xml` beginning `<?xml` and every `element` in it; skipped where the instance has no flow. It imports nothing the deployments do not install.
- `test/contract.test.mjs`: `steps` through a real client over the example, with and without `file`, held by `checkAnswer`; `unknown_type` on the reference instance. `test/interface.test.mjs`: the refusal sentences as changed. `test/server.test.mjs`: the description holds `steps`.

- [ ] **Step 1:** The tests first, failing on the sentences and the missing calls.
- [ ] **Step 2:** Write the texts, `npm run interface`, read the two new examples.
- [ ] **Step 3:** The commands of the Global Constraints after `npm run build`.
- [ ] **Step 4:** Commit, subject `The interface says how a flow is drawn`.

---

### Task 6: Hand-off

- [ ] Push `a-flow-is-drawn` and open its pull request. The description says what the shape answers, what was held and how, that the two new values of `reason` and the argument `file` are additions and nothing breaks, and that no host serves a flow yet since no instance of the family has taken the pack.
- [ ] Stop. The merge, the release and its number, and the hosts' move are the owner's. The design system's widget and the chat server are plans of their own and build on the released shape.

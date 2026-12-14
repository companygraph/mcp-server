# A flow shows its success path — the MCP server's part

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The server takes `@companygraph/meta-model` 0.104.0 and its diagram tool lets the `steps` answer's new `success` field through its strict answer schema.

**Architecture:** `steps` is drawn by the meta-model's `./diagram` module, which from 0.104.0 adds `success` to the answer. The server's answer for `diagram` is a strict object in `lib/schemas.mjs`, checked by `checkAnswer` in `lib/contract.mjs` and by the SDK, so it refuses any field it does not name: the schema names `success`, and the `file` argument's description says what the file adds to it.

**Tech Stack:** Node ESM, zod, `node:test`, the MCP SDK.

**Spec:** companygraph/meta-model `docs/superpowers/specs/2026-12-14-a-flow-shows-its-success-path-design.md` (on its main since #403). Its section “The answer” is this plan's contract.

## Global Constraints

- The pin is `"@companygraph/meta-model": "0.104.0"` in `package.json`, with `package-lock.json` resolved by `npm install`, never `--prefer-offline`.
- The answer's field, as meta-model 0.104.0 writes it: `success: { ways: { end: string, steps: string[] }[], elements?: string[] }`; `ways` is present on every `steps` answer, `elements` only with `file: true`.
- The schema stays strict: `success` and each object inside it are `z.strictObject`, so a field the meta-model has not promised is still refused.
- No tool description passes sixty words (`test/descriptions.test.mjs`); the `diagram` description is at its limit and is not lengthened.
- The mark stands in no identifier.
- Commits: `--author "Implementer <implementer@companygraph.io>"`, trailers `Process: Delivery`, `Phase: Implement`, `Track: Code`, then `Co-Authored-By`; messages in the git register of `conventions/WRITING.md`, ending `Verified: …`.

## Review Focus

- A `steps` answer for a flow with no marked end: `success.ways` is an empty list, and the answer passes the schema. Test in Task 1.
- A `steps` answer with `file: true`: `success.elements` passes, and each of its ids occurs in `xml`. Test in Task 1.
- A shape other than `steps`: its answer carries no `success`, and one that did would be refused by nothing but the schema's `.optional()`; the test asserts its absence. Test in Task 1.

---

### Task 1: The pin and the field

**Files:**

- Modify: `package.json:83`, `package-lock.json`
- Modify: `lib/schemas.mjs:117-128` (the `diagram` answer, after `elements`)
- Modify: `lib/tools.mjs:172` (the `file` argument's `.describe`)
- Test: `test/contract.test.mjs` (the steps case at line 281), `test/schemas.test.mjs`
- Possibly modify: test expectations that count the example's answer, where 0.104.0's example (three ends marked) changes them

**Interfaces:**

- Consumes: meta-model 0.104.0's `diagram()` answer for `steps`, with `success` as in Global Constraints.
- Produces: the server's `diagram` answer schema with `success: z.strictObject({ ways: z.array(z.strictObject({ end: z.string(), steps: z.array(z.string()) })), elements: z.array(z.string()).optional() }).optional()`; the chat server's plan relies on these names.

- [ ] **Step 1: Move the pin** to `0.104.0` with `npm install @companygraph/meta-model@0.104.0 --save-exact`, run `npm test` (its `pretest` fetches the fixtures at the new tag) — expected: the steps answers fail `checkAnswer` on the unknown `success` key; note every failure.
- [ ] **Step 2: Write the failing assertions** in the steps case of `test/contract.test.mjs`: for Build a change without `file`, `d.success` deep-equals `{ ways: [{ end: idAt(s, "flows/build-a-change/steps/change-handed-to-release"), steps: [...] }] }` with the seven steps of the way in walk order (start to end, Fix the findings not among them) and `!("elements" in d.success)`; with `file`, every id in `f.success.elements` occurs as `id="…"` in `f.xml`; the process answer has no `success`. In `test/schemas.test.mjs`, a `diagram` answer whose `success` carries an extra key, or whose way lacks `end`, is refused.
- [ ] **Step 3: Run** `node --test test/contract.test.mjs test/schemas.test.mjs` — expected: FAIL.
- [ ] **Step 4: Name the field** in the `diagram` answer schema as in Interfaces, and extend the `file` argument's description by one clause, verbatim: “For steps alone: true adds the flow's file as `xml`, with `elements` naming the entity each of its elements stands for, and `success.elements` the file's ids on the success path”.
- [ ] **Step 5: Run** `npm test` — expected: PASS; any expectation that counted the example's answer and moved with 0.104.0 is updated to the new count with a one-line reason in the commit body.
- [ ] **Step 6: Run** `sh conventions/conventions-check && sh conventions/conventions-format` — expected: clean.
- [ ] **Step 7: Commit** — subject `The diagram tool lets a flow's success path through`.

After Task 1 the branch is pushed, a pull request opened and the work stops for the owner's merge word; the release (a minor, its number the owner's) and the four deployments' moves follow on his word.

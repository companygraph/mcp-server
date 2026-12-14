// The checks an instance is held to, listed. A reviewer reading the schemas through this server
// could see that a rule is declared and could not see whether anything enforces it. The checker
// names every check and the rule it cites, so the list is read from it, never written here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ModelError, listChecks } from "../lib/model.mjs";
import { instanceChecks } from "@companygraph/meta-model/checks";
import { exampleSnapshot, COMMIT, EXAMPLE_CORE, PARSER } from "./helpers.mjs";

const s = exampleSnapshot();

test("list_checks names every check the checker runs, with the rule it cites and that rule's title", () => {
  const r = listChecks(s);
  assert.deepEqual(r.model, { commit: COMMIT, repo: "companygraph/meta-model", core: EXAMPLE_CORE, parser: PARSER });
  assert.ok(r.checks.length > 0);
  const resolve = r.checks.find((c) => c.name === "references resolve");
  assert.deepEqual(resolve, { name: "references resolve", rule: "R4", title: "An unresolvable reference is an error", reports: "failure", scope: "reference" });
  assert.ok(r.checks.some((c) => c.name === "a section holds the kind of list its schema declares" && c.rule === "R16"));
  for (const c of r.checks) assert.ok(c.name && /^R\d+$/.test(c.rule) && c.title, JSON.stringify(c));
});

// A check that notes fails nothing, and an agent reading the list has to know which those are:
// the checker flags them, and the list says so rather than letting every check read as one
// that fails.
test("a check that only notes is listed as reporting a note, and every other as reporting a failure", () => {
  const { checks } = listChecks(s);
  const flagged = instanceChecks({ files: new Map(), fail() {} }).filter((c) => c.notes).map((c) => c.name);
  assert.ok(flagged.length > 0);
  assert.deepEqual(checks.filter((c) => c.reports === "note").map((c) => c.name).sort(), flagged.sort());
  for (const c of checks) assert.ok(c.reports === "note" || c.reports === "failure", JSON.stringify(c));
});

// How far a failure reaches is the checker's to say, and a reader that loads pages in batches
// keys on it, so every check that reports a failure carries the scope the checker states, and
// a check that only notes carries none.
test("each check that reports a failure carries the scope the checker gives it, and a note none", () => {
  const { checks } = listChecks(s);
  const scopes = new Map(instanceChecks({ files: new Map(), fail() {} }).map((c) => [c.name, c.scope]));
  for (const c of checks) {
    if (c.reports === "note") assert.equal(c.scope, null, c.name);
    else {
      assert.ok(["page", "reference", "cross-page", "schema"].includes(/** @type {string} */ (c.scope)), JSON.stringify(c));
      assert.equal(c.scope, scopes.get(c.name), c.name);
    }
  }
  assert.ok(checks.some((c) => c.scope === "page") && checks.some((c) => c.scope === "cross-page"));
});

// A snapshot built with a checker before meta-model v0.105.0 carries no scope, and the list says
// null for it rather than a reach the checker never gave.
test("a snapshot whose checks carry no scope lists each with a null scope", () => {
  const old = { ...s, checks: s.checks.map(({ name, rule, notes }) => ({ name, rule, notes })) };
  for (const c of listChecks(/** @type {any} */ (old)).checks) assert.equal(c.scope, null, c.name);
});

// A snapshot built before the checker flagged any check carries no flag, and none of its checks
// notes, so each reads as one that fails.
test("a snapshot whose checks carry no flag lists every check as reporting a failure", () => {
  const old = { ...s, checks: s.checks.map(({ name, rule }) => ({ name, rule })) };
  for (const c of listChecks(/** @type {any} */ (old)).checks) assert.equal(c.reports, "failure", c.name);
});

test("the answer says who runs them, since this server does not", () => {
  assert.match(listChecks(s).ranBy, /instance/);
  assert.match(listChecks(s).ranBy, /not .*this server|never .*this server|this server .*not/);
});

test("it survives the snapshot being written out, and an older snapshot is refused by name", () => {
  assert.deepEqual(listChecks(JSON.parse(JSON.stringify(s))), listChecks(s));
  const { checks, ...old } = s;
  assert.throws(() => listChecks(old), (e) => e instanceof ModelError && /rebuil/.test(e.message));
});

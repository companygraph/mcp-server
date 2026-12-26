// Two lists a client browses by: the entities of a type, and the entities a query finds. Both
// are bounded, both filter by owner, and search tells an exact name from words in a text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ModelError, listEntities, search } from "../lib/model.mjs";
import { OUTPUTS } from "../lib/schemas.mjs";
import { buildSnapshot } from "../lib/snapshot.mjs";
import { exampleSnapshot, exampleFiles, withSharedName, withOwnedNameTwice, COMMIT, PARSER, idAt } from "./helpers.mjs";

const s = exampleSnapshot();
const MIRA = idAt(s, "profiles/mira-halvorsen");

test("list_entities pages, names each entry's type and keeps one owner's entities", () => {
  const all = listEntities(s, "skill");
  assert.deepEqual(Object.keys(all.entities[0]), ["id", "type", "name", "tagline", "owner", "created", "fields"]);
  assert.deepEqual([all.entities[0].type, all.entities[0].owner], ["skill", null]);
  assert.equal(all.page.total, s.entities.filter((e) => e.type === "skill").length);
  const first = listEntities(s, "skill", { limit: 1 });
  assert.deepEqual([first.entities.length, first.page.hasMore], [1, true]);
  assert.equal(listEntities(s, "skill", { limit: 1, cursor: first.page.nextCursor }).entities[0].id, all.entities[1].id);
  const hers = listEntities(s, "experience", { owner: MIRA });
  assert.ok(hers.entities.length >= 1 && hers.entities.every((e) => e.owner === MIRA));
  assert.ok(hers.page.total < listEntities(s, "experience").page.total);
  assert.throws(() => listEntities(s, "experience", { owner: "nothing/here" }), (e) => e instanceof ModelError && e.code === "unknown_entity");
});

test("matched says where a query hit, in one form", () => {
  const r = search(s, "BOUNDED CONTEXT");
  assert.equal(r.match, "text");
  const mira = r.results.find((x) => x.id === MIRA);
  assert.ok(mira.matched.some((m) => m.where === "table" && m.key === "Evidence"));
  assert.deepEqual([mira.title, mira.type, mira.owner], ["Mira Halvorsen", "profile", null]);
  const byName = search(s, "domain-driven").results.find((x) => x.id === idAt(s, "skills/domain-driven-design"));
  assert.deepEqual(byName.matched.find((m) => m.where === "name"), { where: "name", key: null });
  for (const x of r.results) for (const m of x.matched) {
    assert.ok(["name", "tagline", "field", "section", "table"].includes(m.where));
    assert.equal(m.key === null, m.where === "name" || m.where === "tagline");
  }
  assert.equal(r.total, undefined, "the count lives in page");
  assert.equal(r.page.total, r.results.length);
});

test("match name is the exact canonical name, case-insensitive, across types", () => {
  const shared = withSharedName();
  const r = search(shared, "beacon systems", { match: "name" });
  assert.deepEqual(r.results.map((x) => x.type), ["identity", "profile"]);
  assert.ok(r.results.every((x) => x.matched.length === 1 && x.matched[0].where === "name"));
  assert.equal(search(shared, "systems", { match: "name" }).page.total, 0, "a part of a name is no exact match");
  assert.deepEqual(search(shared, "Beacon Systems", { match: "name", type: "profile" }).results.map((x) => x.type), ["profile"]);
});

test("a title two owners hold is found under each, and owner keeps one", () => {
  const { snapshot, title, owners } = withOwnedNameTwice();
  const both = search(snapshot, title, { match: "name", type: "experience" });
  assert.deepEqual(both.results.map((x) => x.owner).sort(), [...owners].sort());
  const one = search(snapshot, title, { match: "name", owner: owners[0] });
  assert.deepEqual(one.results.map((x) => x.owner), [owners[0]]);
});

test("search pages in a fixed order, and nothing found is an empty page", () => {
  const all = search(s, "a", { limit: 200 });
  // Compared part by part: joined into one string, "Foo" and "Foo Bar" would sort by the comma.
  // A name that matched is the first part, since those entities stand first.
  const byParts = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return 0; };
  const keys = all.results.map((x) => [x.matched[0].where === "name" ? 0 : 1, x.type, x.title, x.id]);
  assert.deepEqual(keys, [...keys].sort(byParts));
  const first = search(s, "a", { limit: 5 });
  assert.deepEqual(first.page, { total: all.page.total, returned: 5, hasMore: true, nextCursor: first.page.nextCursor });
  assert.equal(search(s, "a", { limit: 5, cursor: first.page.nextCursor }).results[0].id, all.results[5].id);
  const none = search(s, "zzzz-nothing");
  assert.deepEqual([none.results, none.page], [[], { total: 0, returned: 0, hasMore: false, nextCursor: null }]);
});

test("what search cannot take is refused by code", () => {
  assert.throws(() => search(s, "x", { match: "fuzzy" }), (e) => e instanceof ModelError && e.code === "invalid_argument" && e.details.argument === "match");
  assert.throws(() => search(s, "x", { type: "person" }), (e) => e instanceof ModelError && e.code === "unknown_type");
  assert.throws(() => search(s, "x", { owner: "nothing/here" }), (e) => e instanceof ModelError && e.code === "unknown_entity");
});

// The two headlines the owner put to the chat, on a fixture built the way withSharedName builds
// its own, so the case waits on no re-pin of the reference instance. The example's words are
// counted: "open" falls short of half of its entities and is required, "in" stands in more than
// half and is common, so both experiences carry what is required, and only one carries "ideas".
function withHeadlines() {
  const { files, schemas } = exampleFiles();
  files.set("values/decide-well-over-build-fast.md", "---\nsource: Local\n---\n\n# Decide well over build fast\n\n> A choice made once beats a feature shipped twice.\n\n## In practice\n\nWe write the decision down before the code.\n");
  files.set("profiles/nils-aker/nils-aker.md", "---\nsource: Local\nnature: human\n---\n\n# Nils Aker\n\n> Deciding well is the whole job.\n\n## Summary\n\nOne person.\n");
  files.set("profiles/nils-aker/experiences/2024-open-review.md", "---\nsource: Local\nkind: Role\nstart: 2024-01\n---\n\n# The open review\n\n> A year of reviews held where anyone could read them.\n\n## Achievements\n\n### Decisions\n\n- Put the validation of every number in front of the customer.\n\n### Results\n\n- Held the review in the open, on the list.\n- Two ideas from the list shipped.\n");
  files.set("profiles/nils-aker/experiences/2025-closed-review.md", "---\nsource: Local\nkind: Role\nstart: 2025-01\n---\n\n# The closed review\n\n> A year of reviews held in one room.\n\n## Achievements\n\n### Decisions\n\n- Put the validation of every number in front of the customer.\n\n### Results\n\n- Held the review in the open, on the list.\n");
  return buildSnapshot({ files, schemas, sub: "example/model/", commit: COMMIT, repo: "companygraph/meta-model", parserTag: PARSER });
}

// The boundary of common: the example's entities plus two more than their number, every added
// one holding "florp" and all but one of them "glorp", so florp stands in more than half of the
// whole and glorp in exactly half.
function withBoundary() {
  const { files, schemas } = exampleFiles();
  const n = exampleSnapshot().entities.length;
  for (let i = 0; i < n + 2; i++)
    files.set(`skills/boundary-${i}.md`, `---\nsource: Local\n---\n\n# Boundary ${i}\n\n> florp${i < n + 1 ? " glorp" : ""}.\n\n## In practice\n\nNothing.\n`);
  return { snapshot: buildSnapshot({ files, schemas, sub: "example/model/", commit: COMMIT, repo: "companygraph/meta-model", parserTag: PARSER }), added: n + 2 };
}

test("Deciding well finds the value Decide well over build fast and the profile whose tagline says it", () => {
  const r = search(withHeadlines(), "Deciding well", { match: "words" });
  assert.equal(r.match, "words");
  assert.deepEqual(r.words, [{ word: "deciding", stem: "decid", common: false }, { word: "well", stem: "well", common: false }]);
  // withHeadlines() adds pages with no `id:`, so each one's id is its address.
  const value = r.results.find((x) => x.id === "values/decide-well-over-build-fast");
  const profile = r.results.find((x) => x.id === "profiles/nils-aker");
  assert.deepEqual(value.matched, [{ where: "name", key: null }]);
  assert.deepEqual(profile.matched, [{ where: "tagline", key: null }]);
  assert.equal(search(withHeadlines(), "Deciding well", { type: "value" }).fallback, true, "the substring finds no value, so the words were tried");
});

test("validated in the open finds the experience whose bullets hold validation, open and ideas, and not the one short of ideas", () => {
  const r = search(withHeadlines(), "validated in the open ideas", { match: "words" });
  assert.deepEqual(r.words.map((w) => [w.word, w.stem]), [["validated", "valid"], ["in", "in"], ["the", "the"], ["open", "open"], ["ideas", "idea"]]);
  // "in" was common while core 0.43.0's example entities held it past half of them; core 0.45.0's
  // question-kind and fourth question grow the example past that boundary again, and "in" falls
  // back to required; meta-model 0.65.0's example adds the entity-id format, whose tagline says
  // "written in", and "in" stands in more than half again; core 0.53.0's rule, risk and control
  // grow it past that boundary once more, and "in" is required; meta-model 0.88.0's group, jobs
  // and profiles take it to 53 of 104, past half, and "in" is common; 0.89.0's product kinds,
  // systems, data object and service grow it again (the pin is 0.90.0), "in" falls back to half
  // or fewer of the entities, and it is required; 0.94.0's use cases and requirement grow it once
  // more, "in" stands in more than half, and it is common; 0.100.0's flows, steps, flow data objects
  // and step kinds grow it again, "in" falls back to half or fewer, and it is required. "the" stays common. A common or required word is reported
  // the same way, so the results below are unmoved either way.
  assert.deepEqual(r.words.map((w) => w.common), [false, false, true, false, false]);
  // withHeadlines() adds pages with no `id:`, so each one's id is its address.
  assert.deepEqual(r.results.map((x) => x.id), ["profiles/nils-aker/experiences/2024-open-review"]);
  assert.deepEqual(r.results[0].matched, [{ where: "name", key: null }, { where: "section", key: "Achievements" }], "open in the name, the rest in the bullets");
});

test("a query whose stems occur nowhere is an empty page in words mode too", () => {
  const none = search(s, "zzzz qqqq", { match: "words" });
  assert.deepEqual([none.results, none.page], [[], { total: 0, returned: 0, hasMore: false, nextCursor: null }]);
  assert.deepEqual(none.words.map((w) => w.common), [false, false]);
});

test("a stem in more than half of the entities is common and not required; one in exactly half is required", () => {
  const { snapshot, added } = withBoundary();
  const both = search(snapshot, "florp glorp", { match: "words", limit: 200 });
  assert.deepEqual(both.words, [{ word: "florp", stem: "florp", common: true }, { word: "glorp", stem: "glorp", common: false }]);
  assert.equal(both.page.total, added - 1, "every entity holding glorp, whether or not it also holds florp");
  const common = search(snapshot, "florp", { match: "words", limit: 200 });
  assert.deepEqual(common.words, [{ word: "florp", stem: "florp", common: true }]);
  assert.equal(common.page.total, added, "all common: the entities holding every one of them");
  for (const x of common.results) assert.deepEqual(x.matched, [{ where: "tagline", key: null }]);
});

test("words is in the query's order, absent in text mode, and the schema ties it to the mode", () => {
  const r = search(s, "billing deciding", { match: "words" });
  assert.deepEqual(r.words.map((w) => w.word), ["billing", "deciding"]);
  assert.ok(OUTPUTS.search.safeParse(JSON.parse(JSON.stringify(r))).success);
  const t = search(s, "billing");
  assert.equal("words" in t, false);
  assert.ok(OUTPUTS.search.safeParse(JSON.parse(JSON.stringify(t))).success);
  assert.ok(!OUTPUTS.search.safeParse({ ...t, words: [] }).success, "words under match text is refused");
  const { words: _, ...bare } = r;
  assert.ok(!OUTPUTS.search.safeParse(bare).success, "a words answer without words is refused");
  assert.ok(!OUTPUTS.search.safeParse({ ...t, match: "fuzzy" }).success);
});

test("a query with no words is refused on query, and the stems are never written into the snapshot", () => {
  assert.throws(() => search(s, "… — ...", { match: "words" }), (e) => e instanceof ModelError && e.code === "invalid_argument" && e.details.argument === "query");
  const before = JSON.stringify(s);
  search(s, "billing", { match: "words" });
  assert.equal(JSON.stringify(s), before);
  assert.equal(Object.keys(s.entities[0]).includes("stems"), false);
});

test("a word asked twice is reported twice, and common is counted over the whole instance whatever the filter keeps", () => {
  assert.deepEqual(search(s, "deciding deciding", { match: "words" }).words.map((w) => w.word), ["deciding", "deciding"]);
  const { snapshot } = withBoundary();
  const values = search(snapshot, "florp glorp", { match: "words", type: "value" });
  assert.deepEqual(values.words.map((w) => w.common), [true, false], "florp is common in the instance though no value holds it");
  assert.equal(values.page.total, 0);
});

test("a possessive asks for its noun, so the apostrophe narrows nothing", () => {
  const owned = search(s, "the company's billing", { match: "words" });
  const plain = search(s, "the company billing", { match: "words" });
  assert.deepEqual(owned.words.map((w) => w.word), ["the", "company", "billing"]);
  assert.deepEqual(owned.results.map((x) => x.id), plain.results.map((x) => x.id));
  assert.ok(owned.page.total > 0);
});

// The question a visitor put to the chat on 2026-12-16, one word short of the title it asks for.
function withDiagramTitle() {
  const { files, schemas } = exampleFiles();
  files.set("profiles/nils-aker/nils-aker.md", "---\nsource: Local\nnature: human\n---\n\n# Nils Aker\n\n> One person.\n\n## Summary\n\nOne person.\n");
  files.set("profiles/nils-aker/experiences/2024-no-diagram.md", "---\nsource: Local\nkind: Role\nstart: 2024-01\n---\n\n# We never drew a single diagram\n\n> A year of plain pages.\n\n## Achievements\n\n### Results\n\n- Wrote it down.\n");
  return buildSnapshot({ files, schemas, sub: "example/model/", commit: COMMIT, repo: "companygraph/meta-model", parserTag: PARSER });
}
const DIAGRAM = "profiles/nils-aker/experiences/2024-no-diagram";
const NOTHING = { total: 0, returned: 0, hasMore: false, nextCursor: null };

test("a substring that is found is the whole answer, and the words are never tried", () => {
  const r = search(withDiagramTitle(), "drew a single diagram");
  assert.deepEqual(r.results.map((x) => x.id), [DIAGRAM]);
  assert.deepEqual([r.match, "words" in r, "fallback" in r], ["text", false, false]);
  // Where the words would find more than the substring, the substring's answer still stands alone.
  const { snapshot } = withBoundary();
  const one = search(snapshot, "boundary 7", { limit: 200 });
  assert.equal("fallback" in one, false);
  assert.ok(one.results.every((x) => x.title.toLowerCase().includes("boundary 7")));
});

test("a text search that finds no substring answers by words and says so, whether text is named or left out", () => {
  const d = withDiagramTitle();
  const q = "we never drew a diagram";
  const r = search(d, q);
  assert.deepEqual(r.results.map((x) => x.id), [DIAGRAM]);
  assert.deepEqual([r.query, r.match, r.fallback], [q, "words", true]);
  assert.deepEqual(search(d, q, { match: "text" }), r);
  const { fallback: _, ...rest } = r;
  assert.deepEqual(rest, search(d, q, { match: "words" }), "but for the field, it is the words answer");
  assert.ok(OUTPUTS.search.safeParse(JSON.parse(JSON.stringify(r))).success);
});

test("name and words never fall back, and words asked for carries no fallback", () => {
  const d = withDiagramTitle();
  const named = search(d, "we never drew a diagram", { match: "name" });
  assert.deepEqual([named.page, named.match, "fallback" in named], [NOTHING, "name", false]);
  assert.equal("fallback" in search(d, "we never drew a diagram", { match: "words" }), false);
});

test("words the model does not hold, and a query of punctuation alone, are the substring's empty page", () => {
  for (const q of ["zzzz qqqq", "we never drew a zzzz", "… — ..."]) {
    const r = search(withDiagramTitle(), q);
    assert.deepEqual([r.results, r.page, r.match, "words" in r, "fallback" in r], [[], NOTHING, "text", false, false], q);
  }
});

test("type and owner keep their filter through the fallback", () => {
  const d = withDiagramTitle();
  const q = "we never drew a diagram";
  assert.deepEqual(search(d, q, { type: "experience", owner: "profiles/nils-aker" }).results.map((x) => x.id), [DIAGRAM]);
  for (const filter of [{ type: "value" }, { owner: MIRA }]) {
    const r = search(d, q, filter);
    assert.deepEqual([r.page, r.match, "fallback" in r], [NOTHING, "text", false]);
  }
});

test("a walk over a fallback's pages is the whole list once", () => {
  const { snapshot, added } = withBoundary();
  const seen = [];
  let cursor, pages = 0;
  do {
    const r = search(snapshot, "glorp florp", { limit: 40, cursor });
    assert.equal(r.fallback, true);
    seen.push(...r.results.map((x) => x.id));
    cursor = r.page.nextCursor ?? undefined;
    pages++;
  } while (cursor);
  assert.ok(pages > 1);
  assert.equal(new Set(seen).size, seen.length);
  assert.equal(seen.length, added - 1);
});

test("an entity whose name matched stands first, before every entity that only mentions it, and the rest keep their order", () => {
  const REVIEWER = idAt(s, "seats/reviewer");
  for (const match of ["words", "text"]) {
    const r = search(s, "Reviewer", { match });
    // The name tier holds the seat alone in text mode; in words mode "Reviewer" asks for the stem
    // "review", which core 0.53.0's control and rule carry in their names too, and so does the example's
    // KPI Review Escapes since meta-model v0.72.0, and the flow pack's example (0.100.0) holds a step
    // Review the change and the flow data objects Review findings and Reviewed change.
    const tier = r.results.filter((x) => x.matched[0].where === "name");
    assert.deepEqual(tier.map((x) => x.type), match === "words" ? ["control", "flow-data-object", "flow-data-object", "kpi", "rule", "seat", "step"] : ["seat"], match);
    assert.ok(tier.some((x) => x.id === REVIEWER), match);
    assert.deepEqual(r.results.slice(0, tier.length), tier, `${match}: the name tier stands first`);
    const rest = r.results.slice(tier.length);
    assert.ok(rest.length > 1 && rest.every((x) => x.matched[0].where !== "name"), match);
    const order = (a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : a.title < b.title ? -1 : a.title > b.title ? 1 : a.id < b.id ? -1 : 1);
    assert.deepEqual(rest.map((x) => x.id), [...rest].sort(order).map((x) => x.id), `${match}: past the name tier, type then name then id`);
    // Without the tier the seat would stand among the seats, after the phases and the processes.
    assert.ok([...r.results].sort(order).findIndex((x) => x.id === REVIEWER) > 0);
  }
});

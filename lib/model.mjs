import { z } from "zod";
import { typeOfAddress } from "@companygraph/meta-model/instance";
import { ModelError, CODES, WHEN } from "./errors.mjs";
import { DETAILS, ErrorResult } from "./schemas.mjs";
import { paginate } from "./paging.mjs";
import { words, stems } from "./words.mjs";

/**
 * @import { Entity, Edge, Section, Constraints } from "@companygraph/meta-model/instance"
 * @import { Snapshot, SnapshotEntity } from "./snapshot.mjs"
 */

/**
 * An entity as an answer names it.
 * @typedef {{ id: string; type: string; name: string }} Ref
 */
/**
 * An edge as every answer serves it: both ends named, a qualifier that resolved as the entity it names.
 * @typedef {{ from: Ref; via: string; to: Ref; attrs: Record<string, string | Ref> }} ServedEdge
 */
/**
 * The two arguments every paged list takes.
 * @typedef {{ limit?: number | undefined; cursor?: string | undefined }} Paging
 */

// The queries over a snapshot. Pure: a snapshot in, a JSON-shaped answer out, and every
// answer carries where it came from. Types and their descriptions come from the parsed
// schemas, so nothing here enumerates the vocabulary; references come from the parser's edges,
// so nothing here decides what a field means. A name resolves within a type (R2); a name that
// resolves to nothing is an error (R4); a name two owners of one type each hold is refused with
// every candidate named, never given to the first match; and a bare name is answered by
// `search` with match "name", with every entity that carries it, under whichever type.

export { ModelError };

/** @param {Snapshot} s */
export const provenance = (s) => ({ commit: s.commit, repo: s.repo, core: s.core.version, parser: s.core.parser });

// A schema is addressed by the unit that declares it and its type, `core/<type>` for core's and
// `<pack>/<type>` for a pack's (meta-model 0.68.0), and the type is read off the address by the
// parser's own reader. Two units never declare one type (R20); were a snapshot to hold two
// anyway, core's is the one answered.
/** @param {Snapshot} s */
const declaredTypes = (s) => [...new Set(s.schemas.map((x) => typeOfAddress(x.address)))];
/**
 * @param {Snapshot} s
 * @param {string} type
 * @returns {Entity | undefined}
 */
export const schemaOf = (s, type) => {
  const found = s.schemas.filter((x) => typeOfAddress(x.address) === type);
  return found.find((x) => x.address === `core/${type}`) ?? found[0];
};
/**
 * @param {Snapshot} s
 * @param {string} type
 */
export const requireType = (s, type) => {
  const schema = schemaOf(s, type);
  if (!schema) throw new ModelError("unknown_type", `no schema declares "${type}"; the declared types are ${declaredTypes(s).join(", ")}`, { details: { type, declared: declaredTypes(s) } });
  return schema;
};
/**
 * @template {Entity} E
 * @param {{ entities: E[] }} s
 */
const index = (s) => new Map(s.entities.map((e) => [e.id, e]));
/**
 * @param {Snapshot} s
 * @param {{ path: string }} e
 */
const fileUrl = (s, e) => (s.repo && s.commit ? `https://github.com/${s.repo}/blob/${s.commit}/${e.path}` : null);
// A file of the core the instance vendors, at the served commit: a schema, or the conventions
// the rules are read from. It is the instance's own copy, since the server answers from that and
// not from the meta-model's. Null where the repository, the commit or the core's place is not
// known, which a snapshot written before the place was kept also is.
/**
 * @param {Snapshot} s
 * @param {string} file
 */
export const coreUrl = (s, file) => (s.repo && s.commit && typeof s.core.path === "string" ? `https://github.com/${s.repo}/blob/${s.commit}/${s.core.path}${file}` : null);
// A schema's file at the served commit. A core schema's path is relative to the core; a pack's is
// `<pack>/<type>-schema.md`, relative to the units the core sits in beside it (`meta/` for
// `meta/core/`), so it is linked there and never under the core. Null as coreUrl is, and where
// the core is not in a folder of its own named `core`, so no units folder can be read off it.
/**
 * @param {Snapshot} s
 * @param {Entity} schema
 */
export const schemaUrl = (s, schema) => {
  if (schema.address.startsWith("core/")) return coreUrl(s, schema.path);
  const units = typeof s.core.path === "string" && /(^|\/)core\/$/.test(s.core.path) ? s.core.path.slice(0, -"core/".length) : null;
  return s.repo && s.commit && units !== null ? `https://github.com/${s.repo}/blob/${s.commit}/${units}${schema.path}` : null;
};
/** @param {Ref} e */
const ref = (e) => ({ id: e.id, type: e.type, name: e.name });

// An entity as a candidate: what a caller needs to pick one of several holding a name.
/** @param {Ref & { owner: string | null }} e */
const candidate = (e) => ({ ...ref(e), owner: e.owner ?? null });

// A qualifier the parser resolved arrives as an id; the reader wants the name beside it.
/**
 * @param {Map<string, Ref>} byId
 * @param {Record<string, string>} attrs
 */
const resolveAttrs = (byId, attrs) =>
  Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k, byId.has(v) ? ref(/** @type {Ref} */ (byId.get(v))) : v]));

/**
 * @param {string} a
 * @param {string} b
 */
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Where an entity's page sits, which is what a list is ordered by. An id is minted, and ids minted
// together share their leading digits in no order a reader could follow, so a list in id order
// reads as shuffled; the address keeps the order a reader had before pages carried ids, and a
// snapshot from an older parser, whose id is the path, orders the same way.
/** @param {{ id: string; address?: string }} e */
export const place = (e) => e.address ?? e.id;

// The moment a UUID version 7 was made: its first 48 bits are milliseconds since 1970. Every id
// `companygraph id` makes is one, and `companygraph ids` gave each page written before ids existed
// one from its first commit, so the moment is when the entity came into the model. Any other id,
// including an address a snapshot from an older parser stands in for one, says no moment, and
// none is made up.
// A moment after the last millisecond of 9999 has no four-digit year, so the ISO time an answer is
// held to cannot carry it; such an id, which no tool makes, says none rather than break every
// answer that holds its entity. The variant is RFC 9562's, as every UUID version 7 carries it.
const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LAST_MOMENT = Date.UTC(9999, 11, 31, 23, 59, 59, 999);
/** @param {unknown} id */
export const createdOf = (id) => {
  if (typeof id !== "string" || !V7.test(id)) return null;
  const ms = Number.parseInt(id.slice(0, 8) + id.slice(9, 13), 16);
  return ms <= LAST_MOMENT ? new Date(ms).toISOString() : null;
};

// Every entity's moment, read once per snapshot and kept beside it, never in it: the id is
// already in the snapshot, and a second copy of what it says could only come to disagree with it.
/** @type {WeakMap<Snapshot, Map<string, string | null>>} */
const CREATED = new WeakMap();
/** @param {Snapshot} s */
const createdIn = (s) => {
  if (!CREATED.has(s)) CREATED.set(s, new Map(s.entities.map((e) => [e.id, createdOf(e.id)])));
  return /** @type {Map<string, string | null>} */ (CREATED.get(s));
};
// The field as an answer carries it: present with the moment, or absent, never null.
/**
 * @param {Snapshot} s
 * @param {{ id: string }} e
 */
const withCreated = (s, e) => {
  const at = createdIn(s).get(e.id);
  return at ? { created: at } : {};
};

// What each frontmatter field of a type is declared as, read once per snapshot from the
// schema's Frontmatter table, so a field core adds later is listed without a change here. The
// kind is what the column `Type` starts with: an array, a reference, or the word itself.
/** @typedef {"array" | "ref" | "date" | "enum" | "number" | "string" | "image"} FieldKind */
/** @type {WeakMap<Snapshot, Map<string, Map<string, FieldKind>>>} */
const FIELD_KINDS = new WeakMap();
/** @param {string} cell */
const kindOf = (cell) => {
  const t = cell.replace(/`/g, "").trim();
  if (t.startsWith("array")) return "array";
  if (t.startsWith("ref")) return "ref";
  return /** @type {FieldKind} */ (t.split(/\s/)[0]);
};
/**
 * @param {Snapshot} s
 * @param {string} type
 * @returns {Map<string, FieldKind>}
 */
const fieldKinds = (s, type) => {
  if (!FIELD_KINDS.has(s)) FIELD_KINDS.set(s, new Map());
  const byType = /** @type {Map<string, Map<string, FieldKind>>} */ (FIELD_KINDS.get(s));
  if (!byType.has(type)) {
    const table = schemaOf(s, type)?.sections.find((x) => x.heading === "Frontmatter")?.table;
    const f = table ? table.columns.indexOf("Field") : -1, k = table ? table.columns.indexOf("Type") : -1;
    byType.set(type, new Map(f < 0 || k < 0 || !table ? [] : table.rows.map((row) => [row[f].replace(/`/g, "").trim(), kindOf(row[k] ?? "")])));
  }
  return /** @type {Map<string, FieldKind>} */ (byType.get(type));
};
// What a listed entity carries of its frontmatter by default: every fact declared as one value,
// since R8 keeps frontmatter for short facts and the arrays are what make a page's facts long.
// The id is the entity's own key already, and where a page is mastered answers no question.
const BOOKKEEPING = new Set(["id", "source", "source-id"]);
/** @param {FieldKind | undefined} kind */
const single = (kind) => kind !== undefined && kind !== "array" && kind !== "image";
/**
 * @param {Snapshot} s
 * @param {Entity} e
 * @param {string[]} extra
 */
const listedFields = (s, e, extra) => {
  const kinds = fieldKinds(s, e.type), out = /** @type {Record<string, unknown>} */ ({});
  for (const [field, value] of Object.entries(e.fields ?? {}))
    if ((single(kinds.get(field)) && !BOOKKEEPING.has(field)) || extra.includes(field)) out[field] = value;
  return out;
};

// A date in one of R9's three forms stands for every day it covers, so it is read as its first
// and its last day; two dates compare as those strings do.
const DATE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;
/** @param {unknown} value @returns {[string, string] | null} */
const daysOf = (value) => {
  const m = typeof value === "string" ? value.match(DATE) : null;
  if (!m) return null;
  const [, y, mo, d] = m;
  if (d) return [m[0], m[0]];
  if (mo) return [`${y}-${mo}-01`, `${y}-${mo}-${String(new Date(Date.UTC(Number(y), Number(mo), 0)).getUTCDate()).padStart(2, "0")}`];
  return [`${y}-01-01`, `${y}-12-31`];
};
/** @param {string} argument @param {string} message @param {string} reason */
const refused = (argument, message, reason) => new ModelError("invalid_argument", message, { details: { argument, reason } });

// An edge as every answer serves it: both ends named, since a list of edges belongs to no single
// entity, and an entity's own answer uses the same shape so a client reads one thing.
/**
 * @param {Map<string, Ref>} byId
 * @param {Edge} x
 * @returns {ServedEdge}
 */
const edgeOf = (byId, x) => ({ from: ref(/** @type {Ref} */ (byId.get(x.from))), via: x.via, to: ref(/** @type {Ref} */ (byId.get(x.to))), attrs: resolveAttrs(byId, x.attrs) });

// Every edge of the instance in one fixed order, which is what lets a cursor be an offset. Who
// owns an entity is nesting on disk, so the parser records it as the entity's `owner` rather
// than as an edge; it is served as one, from the owned to its owner, under `nested-in`, a name
// of this package's own, because `owner` is also a field some schemas declare and a `via` names
// one thing. Edges are ordered by where their ends' pages sit, then `via`; the sort is stable,
// so two rows that draw the same edge keep the page's order.
/**
 * @template {Entity} E
 * @param {{ entities: E[]; edges: Edge[] }} s
 * @returns {ServedEdge[]}
 */
export const allEdges = (s) => {
  const byId = index(s);
  const nesting = s.entities.filter((e) => e.owner && byId.has(e.owner)).map((e) => ({ from: e.id, via: "nested-in", to: /** @type {string} */ (e.owner), attrs: {} }));
  /** @param {string} id */
  const at = (id) => place(/** @type {E} */ (byId.get(id)));
  return [...s.edges, ...nesting]
    .sort((a, b) => cmp(at(a.from), at(b.from)) || cmp(a.via, b.via) || cmp(at(a.to), at(b.to)))
    .map((x) => edgeOf(byId, x));
};

// An entity is taken by its id, which the parser reads off the page's `id:` and which moving
// the page leaves alone, or by its address, the folder and slug where the page sits now. The id
// is tried first, since it cannot change under a caller; an address reaches the same entity, and
// every caller goes on with the entity's id, which is what every answer gives.
/**
 * @template {Entity} E
 * @param {{ entities: E[] }} s
 * @param {string} id
 */
export const requireId = (s, id) => {
  const e = index(s).get(id) ?? s.entities.find((x) => x.address === id);
  if (!e) throw new ModelError("unknown_entity", `nothing has the id or the address "${id}"; search with match "name" finds an entity's id by its name`, { details: { id } });
  return e;
};

// The parser gives a section its first table twice, as `tables[0]` and as `table`, one object
// in memory and two copies once written out. An answer carries `tables` alone.
/** @param {Section[]} sections */
const serveSections = (sections) => sections.map(({ table, ...section }) => section);

// An entity as an answer serves it: the page's content as data and its edges both ways, in the
// shape and the order `list_references` gives them. An entity's own content is never cut. Its
// edges are, at a cap, because one profile of the reference instance draws several hundred and
// an answer is read whole; `referenceCounts` says how many exist, so a client sees when it holds
// a part and takes the rest where edges are paged.
export const REFERENCE_CAP = 50;

// The fields each type's schema declares `image` (core 0.38.0), read off the vocabulary the
// snapshot carries, so nothing here names profile. Empty for a core older than the type.
/** @param {Snapshot} s */
const imageFields = (s) => {
  /** @type {Map<string, string[]>} */
  const out = new Map();
  for (const schema of s.schemas ?? []) {
    const table = schema.sections?.find((x) => x.heading === "Frontmatter")?.tables?.[0];
    if (!table) continue;
    const field = table.columns.indexOf("Field"), type = table.columns.indexOf("Type");
    const names = table.rows.filter((r) => (r[type] ?? "").replace(/`/g, "").trim() === "image").map((r) => r[field].replace(/`/g, "").trim());
    if (names.length) out.set(typeOfAddress(schema.address), names);
  }
  return out;
};

// Where an entity's picture is served: the site the identity names, which is the site that
// publishes this model, at `images/<address>.<extension>`, the name the sites' build gives the
// copy. A snapshot from a parser older than addresses has the path as its id, which is the same.
// Null where the entity carries no picture, or the identity names no site to serve it from.
/**
 * @param {Snapshot} s
 * @param {Entity} e
 */
export const imageUrl = (s, e) => {
  const field = imageFields(s).get(e.type)?.find((f) => typeof e.fields?.[f] === "string" && e.fields[f]);
  const home = index(s).get(s.rootId)?.fields?.url;
  if (!field || typeof home !== "string") return null;
  return `${home.replace(/\/$/, "")}/images/${e.address ?? e.id}.${/** @type {string} */ (e.fields[field]).split(".").pop()}`;
};

/**
 * @param {Snapshot} s
 * @param {SnapshotEntity} e
 */
const serveEntity = (s, e) => {
  // An answer names an entity by its id alone; where its page sits is `path`, as it always was.
  const { markdown, sections, address, ...rest } = e;
  const edges = allEdges(s);
  const references = edges.filter((x) => x.from.id === e.id);
  const referencedBy = edges.filter((x) => x.to.id === e.id);
  const image = imageUrl(s, e);
  return { ...rest, owner: e.owner ?? null, ...withCreated(s, e), sections: serveSections(sections), url: fileUrl(s, e), ...(image ? { image_url: image } : {}),
    references: references.slice(0, REFERENCE_CAP), referencedBy: referencedBy.slice(0, REFERENCE_CAP),
    referenceCounts: { references: references.length, referencedBy: referencedBy.length } };
};

// A name resolves within its type, and since core 0.31.0 an owned type's names within their owner,
// so two owners may each hold one name. Handed the first, a caller would get another owner's
// entity without being told; two are refused with every id named, and an id reaches each.
/**
 * @param {Snapshot} s
 * @param {string} type
 * @param {string} name
 */
const resolveTyped = (s, type, name) => {
  requireType(s, type);
  const found = s.entities.filter((x) => x.type === type && x.name === name);
  if (found.length === 0) throw new ModelError("unknown_entity", `R4: "${name}" names no ${type}`, { rule: "R4", details: { type, name } });
  if (found.length > 1)
    throw new ModelError("ambiguous_name", `R2: "${name}" is the name of ${found.length} ${type} entities, one in each of their owners (${found.map((x) => x.id).join(", ")}); ask for the one meant by its id`,
      { rule: "R2", details: { type, name, candidates: found.map(candidate) } });
  return found[0];
};

/** @param {Snapshot} s */
export function listTypes(s) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const e of s.entities) counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
  const types = s.schemas.map((schema) => {
    const type = typeOfAddress(schema.address);
    const t = s.types.find((x) => x.type === type);
    return { type, name: schema.name, tagline: schema.tagline, owner: t?.owner ?? null, count: counts.get(type) ?? 0 };
  });
  return { types, model: provenance(s) };
}

// What the schemas declare about each other. The parser package reads all of it: the vocabulary
// as a graph, whose ownership edges say which type nests in which, and `constraintsOf`, which
// gives every declared reference with its form and how many of it a page may hold, the values
// every enum permits, the joins a schema declares between its tables, and the kind of list a
// section holds. Nothing here reads
// a cell or a Description, so nothing here decides what one means. A snapshot built before
// these were kept cannot answer, and says so: an empty list would read as a vocabulary in
// which nothing references anything and nothing is constrained.
//
// A schema edge's `from`/`to` carry the schema's own id (core 0.66.0: a UUID from the schema's
// frontmatter, or `<unit>/<type>` where a schema has none), never the type's name, so a type is
// read by looking the id up among `s.schemas` and taking that schema's `address`, not by
// slicing the edge's own id.
/**
 * @param {Snapshot} s
 * @param {string} id
 */
const typeOf = (s, id) => {
  const schema = s.schemas.find((x) => x.id === id);
  return typeOfAddress(schema ? schema.address : id);
};

/** @param {Snapshot} s */
export const relationsOf = (s) => {
  if (!Array.isArray(s.schemaEdges) || !s.constraints || Object.values(s.constraints).some((c) => !Array.isArray(c.enums)))
    throw new ModelError("unsupported_snapshot", "this snapshot was written before the schemas' declarations and constraints were kept in it; rebuild it with this release to ask what the types declare about each other", { details: { missing: "schemaEdges and constraints" } });
  const ownership = s.schemaEdges.filter((e) => e.attrs?.type === undefined).map((e) => ({ owner: typeOf(s, e.to), owned: typeOf(s, e.from) }));
  const /** @type {{ from: string; via: string; to: string | null; form: "ref" | "ref?" | "qualifier"; by: string | null; in: string | null; array: boolean; required: boolean; min: number; max: number | null }[]} */ relations = [],
    /** @type {({ type: string } & Constraints["enums"][number])[]} */ enums = [],
    /** @type {({ type: string } & Constraints["joins"][number])[]} */ joins = [],
    /** @type {({ type: string } & Constraints["lists"][number])[]} */ lists = [];
  for (const [type, c] of Object.entries(s.constraints)) {
    for (const { via, form, target, by, in: within, array, required, min, max } of c.references)
      relations.push({ from: type, via, to: target, form, by: by ?? null, in: within ?? null, array, required, min, max });
    for (const e of c.enums) enums.push({ type, ...e });
    for (const j of c.joins) joins.push({ type, ...j });
    for (const l of c.lists) lists.push({ type, ...l });
  }
  return { relations, ownership, enums, joins, lists };
};

// A relation with `to: null` reads its type from its own row (R9's `by`/`in` form), so it is
// declared to none in particular and to every type at once: it stands on the declared-to side of
// each of them, in `describeRelations` and in `describeSchema`'s `referencedBy` alike.
/** @param {{ to: string | null; by: string | null }} x */
const readsAny = (x) => x.to === null && x.by !== null;

// Said once, beside the data that uses them, in the words R9 and R16 give them.
const FORMS = {
  "ref": "A reference. The value is the canonical name of an entity of the named type, it must resolve, and it draws an edge.",
  "ref?": "A reference where it resolves. The value draws an edge when it names an entity of the named type and stays a plain fact when it names anything else.",
  "qualifier": "A qualifier. The value must resolve to an entity of the named type and draws no edge of its own: it is an attribute of the edge its row's reference drew.",
};

// How to read the numbers and the joins, in the words R9 and R16 give them.
const READING = {
  "required": "Of a frontmatter field, whether a page may leave it out. Of a column or a grouped heading, whether each row or heading must fill it.",
  "min and max": "How many of the reference one page may hold. A field holds one value or a list, and a required list carries at least one entry. A column and a heading are of a row, and nothing bounds how many rows a table has, so there min is 0 and max is open. A max of null is open.",
  "under": "A join: the section's table and the one it stands under reference the same entities, both ways, so nothing here stands under something the other never names and nothing named there is left without a row here.",
  "lists": "A join: the entity the column's cell names carries, in the named field, the entity the same row's `by` column names. A blank cell is held to nothing.",
  "as": "A join: where two rows of the section's table name the same entity in the `by` column, each carries a value in the named column and no two carry the same one, because that value is the only thing telling the two edges apart.",
  "enums": "The values a field or a column typed enum permits, named by `via` as a reference is. A value outside them is an error; `required` reads as it does for a reference.",
  "by and in": "A reference whose type is read from its row (R9) rather than declared by the schema: the row's `by` column names the type and, where that type is owned, its `in` column names the owner. `to` is null, because no one type is declared, and the relation is listed among what may reference every type.",
};

// The whole vocabulary, or the part one type stands in. `direction` says which side of a
// declaration the type is on, so it needs a type as an edge's direction needs an entity; `via`
// keeps one field or column, among the two lists that carry one. The explanations always arrive
// whole, since they explain the terms of whatever part is returned. Nothing here is paged: the
// vocabulary is the size of the core, which an instance does not grow.
const SIDES = ["declares", "declared-to", "both"];

/**
 * @param {Snapshot} s
 * @param {{ type?: string | undefined; direction?: "declares" | "declared-to" | "both" | undefined; via?: string | undefined }} [options]
 */
export function describeRelations(s, { type, direction, via } = {}) {
  if (direction !== undefined && !SIDES.includes(direction))
    throw new ModelError("invalid_argument", `direction is one of ${SIDES.join(", ")}`, { details: { argument: "direction", reason: `one of ${SIDES.join(", ")}` } });
  if (type === undefined && direction !== undefined)
    throw new ModelError("invalid_argument", "direction says which side of a declaration a type stands on; name one with `type`, or leave direction out", { details: { argument: "direction", reason: "needs type" } });
  if (type !== undefined) requireType(s, type);
  const all = relationsOf(s);
  const side = direction ?? "both";
  /** @param {{ via: string }} x */
  const named = (x) => via === undefined || x.via === via;
  /**
   * @template {{ type: string }} T
   * @param {T[]} list
   */
  const own = (list) => (type === undefined ? list : list.filter((x) => x.type === type));
  return {
    relations: all.relations.filter((x) => named(x) && (type === undefined || (side !== "declared-to" && x.from === type) || (side !== "declares" && (x.to === type || readsAny(x))))),
    ownership: type === undefined ? all.ownership : all.ownership.filter((x) => x.owner === type || x.owned === type),
    enums: own(all.enums).filter(named), joins: own(all.joins), lists: own(all.lists),
    forms: FORMS, reading: READING, model: provenance(s),
  };
}

/**
 * @param {Snapshot} s
 * @param {string} type
 */
export function describeSchema(s, type) {
  const schema = requireType(s, type);
  const { relations, ownership, enums, joins, lists } = relationsOf(s);
  const own = {
    owner: ownership.find((x) => x.owned === type)?.owner ?? null,
    owns: ownership.filter((x) => x.owner === type).map((x) => x.owned),
    references: relations.filter((x) => x.from === type).map(({ from, ...x }) => x),
    referencedBy: relations.filter((x) => x.to === type || readsAny(x)).map(({ to, ...x }) => x),
    enums: enums.filter((x) => x.type === type).map(({ type: _, ...x }) => x),
    joins: joins.filter((x) => x.type === type).map(({ type: _, ...x }) => x),
    lists: lists.filter((x) => x.type === type).map(({ type: _, ...x }) => x),
  };
  return { type, name: schema.name, tagline: schema.tagline, url: schemaUrl(s, schema), sections: serveSections(schema.sections), relations: own, model: provenance(s) };
}

// The rules the instance's core ships, from the CONVENTIONS.md it vendors. A core without the
// file is refused by name, since an empty list would say the instance is held to nothing.
/** @param {Snapshot} s */
const rulesOf = (s) => {
  if (!s.rules) throw new ModelError("unsupported_snapshot", "the core this instance vendors carries no CONVENTIONS.md, or the snapshot was written before its rules were kept; the rules cannot be reported", { details: { missing: "rules" } });
  return s.rules;
};

/** @param {Snapshot} s */
export function listRules(s) {
  const { tagline, rules } = rulesOf(s);
  return { tagline, url: coreUrl(s, "CONVENTIONS.md"), rules: rules.map(({ rule, title, part }) => ({ rule, title, part })), model: provenance(s) };
}

/**
 * @param {Snapshot} s
 * @param {string} rule
 */
export function describeRule(s, rule) {
  const { rules } = rulesOf(s);
  const wanted = String(rule ?? "").trim().toUpperCase();
  const found = rules.find((x) => x.rule === wanted);
  if (!found) throw new ModelError("unknown_rule", `"${rule}" names no rule; the rules are ${rules.map((x) => x.rule).join(", ")}`, { details: { rule: String(rule ?? ""), rules: rules.map((x) => x.rule) } });
  return { ...found, url: coreUrl(s, "CONVENTIONS.md"), model: provenance(s) };
}

// The orders a list of entities takes. Address is where the pages sit, the order every list had
// before this one could take another, and stays the default. Newest and oldest order by the
// moment each id was made, then by the id, so the order is fixed and a cursor stays an offset;
// newest is oldest reversed.
export const ORDERS = /** @type {const} */ (["address", "newest", "oldest"]);

// The entities of one type, or of every type where none is named, a page at a time. An owned
// type's entities are kept to one owner where one is named, which is how a client lists one
// profile's experiences. An entity whose id says no moment follows the ones that do, in address
// order, so a list by moment still holds every entity. A list where none says one is refused,
// because an answer that looks newest-first and is not is the failure that looks like success;
// a list its filters leave empty is an empty page in any order.
//
// A list may also be kept to the periods that hold a date (`on`), ordered by a date field (`by`,
// in the direction `order` names) and kept to values (`where`), so a question about what runs,
// what came last or what is of one kind is one call small enough to arrive whole. A period is a
// type that declares both `start` and `end`, which core gives `experience`; an absent `end` is
// still running. Every entity carries `fields`, its single-valued facts, and `fields` asks for
// more by name.
/**
 * @param {Snapshot} s
 * @param {string | undefined} type
 * @param {Paging & { owner?: string | undefined; order?: typeof ORDERS[number] | undefined; fields?: string[] | undefined; on?: string | undefined; by?: string | undefined; where?: Record<string, unknown> | undefined }} [options]
 */
export function listEntities(s, type, { owner, order = "address", fields: extra = [], on, by, where, limit, cursor } = {}) {
  if (type !== undefined) requireType(s, type);
  if (!ORDERS.includes(order)) throw new ModelError("invalid_argument", `order is one of ${ORDERS.join(", ")}`, { details: { argument: "order", reason: `one of ${ORDERS.join(", ")}` } });
  const held = owner === undefined ? undefined : requireId(s, owner).id;
  let chosen = s.entities.filter((e) => (type === undefined || e.type === type) && (held === undefined || e.owner === held))
    .sort((a, b) => cmp(place(a), place(b)));
  // The types a field name is checked against: the one named, or every type the list holds.
  const listed = type !== undefined ? [type] : [...new Set(chosen.map((e) => e.type))];
  const declares = (/** @type {string} */ field, /** @type {(k: FieldKind | undefined) => boolean} */ test) => listed.some((t) => test(fieldKinds(s, t).get(field)));
  for (const field of extra)
    if (!declares(field, (k) => k !== undefined)) throw refused("fields", `no listed type declares the field "${field}"`, "a field the listed types declare");
  if (on !== undefined) {
    const day = daysOf(on);
    if (!day) throw refused("on", "on is a date in one of the forms YYYY, YYYY-MM or YYYY-MM-DD", "a date");
    const period = (/** @type {string} */ t) => fieldKinds(s, t).get("start") === "date" && fieldKinds(s, t).get("end") === "date";
    if (type !== undefined && !period(type)) {
      const having = declaredTypes(s).filter(period);
      throw refused("on", `"${type}" declares no period; the types with start and end are ${having.join(", ")}`, "a type with start and end");
    }
    chosen = chosen.filter((e) => {
      if (!period(e.type)) return false;
      const start = daysOf(e.fields?.start), end = e.fields?.end === undefined ? null : daysOf(e.fields.end);
      return !!start && start[0] <= day[1] && (end === null || end[1] >= day[0]);
    });
  }
  if (where !== undefined) {
    for (const [field, value] of Object.entries(where)) {
      if (!declares(field, single)) throw refused("where", `"${field}" is not a single-valued field of the listed types`, "a single-valued field");
      if (typeof value !== "string") throw refused("where", `the value for "${field}" is not a string`, "a string value");
    }
    const wanted = Object.entries(where).map(([f, v]) => [f, String(v).toLowerCase()]);
    chosen = chosen.filter((e) => wanted.every(([f, v]) => e.fields?.[f] !== undefined && !Array.isArray(e.fields[f]) && String(e.fields[f]).toLowerCase() === v));
  }
  if (by !== undefined) {
    if (!declares(by, (k) => k === "date")) throw refused("by", `"${by}" is not a date field of the listed types`, "a date field");
    if (order === "address") throw refused("order", "by orders by a date and needs a direction: order newest or oldest", "newest or oldest beside by");
    const sign = order === "newest" ? -1 : 1;
    const first = (/** @type {Entity} */ e) => daysOf(e.fields?.[by])?.[0];
    const dated = chosen.filter((e) => first(e));
    dated.sort((a, b) => sign * (cmp(/** @type {string} */ (first(a)), /** @type {string} */ (first(b))) || cmp(a.id, b.id)));
    chosen = [...dated, ...chosen.filter((e) => !first(e))];
  } else if (order !== "address") {
    const at = createdIn(s);
    const timed = chosen.filter((e) => at.get(e.id));
    if (chosen.length && !timed.length)
      throw new ModelError("no_creation_time", `the ids in this list carry no time to order by; order "address" lists them`, { details: { order, type: type ?? null } });
    const sign = order === "newest" ? -1 : 1;
    timed.sort((a, b) => sign * (cmp(/** @type {string} */ (at.get(a.id)), /** @type {string} */ (at.get(b.id))) || cmp(a.id, b.id)));
    chosen = [...timed, ...chosen.filter((e) => !at.get(e.id))];
  }
  const all = chosen.map((e) => ({ id: e.id, type: e.type, name: e.name, tagline: e.tagline, owner: e.owner ?? null, ...withCreated(s, e), fields: listedFields(s, e, extra) }));
  const { items, page } = paginate(all, { limit, cursor }, s.commit);
  return { type: type ?? null, entities: items, page, model: provenance(s) };
}

// By type and name, by id, and the tool's own entry, which takes either. A name of an owned type
// may be held by two owners, and an id is what reaches one of them; given both, the id wins,
// since it cannot be ambiguous. The first keeps its arguments because a deployment's suite calls it.
/**
 * @param {Snapshot} s
 * @param {string} type
 * @param {string} name
 */
export function getEntity(s, type, name) {
  return { entity: serveEntity(s, resolveTyped(s, type, name)), model: provenance(s) };
}

/**
 * @param {Snapshot} s
 * @param {string} id
 */
export function getEntityById(s, id) {
  return { entity: serveEntity(s, requireId(s, id)), model: provenance(s) };
}

/**
 * @param {Snapshot} s
 * @param {{ id?: string | undefined; type?: string | undefined; name?: string | undefined }} [by]
 */
export function entityBy(s, { id, type, name } = {}) {
  if (id !== undefined) return getEntityById(s, id);
  if (type !== undefined && name !== undefined) return getEntity(s, type, name);
  // What is missing is what the caller left out: a name came without a type, a type came
  // without a name, or neither an id nor either of those came.
  const missing = name !== undefined ? "type" : type !== undefined ? "name" : "id";
  throw new ModelError("invalid_argument", "get_entity takes an id, or a type and a name", { details: { argument: missing, reason: "give an id, or a type and a name" } });
}

// The instance's edges, filtered and paged. Direction reads relative to an entity, so without
// one it has nothing to be relative to and is refused rather than ignored; `type` is the far
// end's type when an entity is given and either end's when none is.
const DIRECTIONS = ["out", "in", "both"];

/**
 * @param {Snapshot} s
 * @param {Paging & { entity?: string | undefined; direction?: "out" | "in" | "both" | undefined; via?: string | undefined; type?: string | undefined }} [options]
 */
export function listReferences(s, { entity, direction, via, type, limit, cursor } = {}) {
  if (direction !== undefined && !DIRECTIONS.includes(direction))
    throw new ModelError("invalid_argument", `direction is one of ${DIRECTIONS.join(", ")}`, { details: { argument: "direction", reason: `one of ${DIRECTIONS.join(", ")}` } });
  if (entity === undefined && direction !== undefined)
    throw new ModelError("invalid_argument", "direction reads relative to an entity; name one with `entity`, or leave direction out", { details: { argument: "direction", reason: "needs entity" } });
  const at = entity === undefined ? undefined : requireId(s, entity).id;
  if (type !== undefined) requireType(s, type);
  const dir = direction ?? "both";
  const kept = allEdges(s).filter((x) => {
    if (via !== undefined && x.via !== via) return false;
    if (entity === undefined) return type === undefined || x.from.type === type || x.to.type === type;
    const out = dir !== "in" && x.from.id === at;
    const into = dir !== "out" && x.to.id === at;
    if (!out && !into) return false;
    return type === undefined || (out && x.to.type === type) || (into && x.from.type === type);
  });
  const { items, page } = paginate(kept, { limit, cursor }, s.commit);
  return { edges: items, page, model: provenance(s) };
}

// Every edge into the skill, grouped by the type of the page that drew it. A profile's rows
// arrive with the columns its schema declares beside the reference, under their own names and
// verbatim — in core the Skills row's Level, and each Evidence row's What it shows and the
// Experience it came from — and `via` says which table drew each; an experience arrives with its
// stamp and owner. Nothing here names a column. The skill is named by id, by canonical name or by
// address, tried in that order.
//
// The edges come a page at a time like every other list of them, because nothing bounds how many
// pages of an instance may name one skill. The order is the drawing page's type and then the
// order every list of edges has, so a page holds whole groups until its last, and a group cut
// by the end of a page goes on at the top of the next under the same key.
/**
 * @param {Snapshot} s
 * @param {string} skill
 * @param {Paging} [options]
 */
export function findEvidence(s, skill, { limit, cursor } = {}) {
  const byId = index(s);
  const held = byId.get(skill);
  const named = s.entities.some((x) => x.type === "skill" && x.name === skill);
  const placed = s.entities.find((x) => x.type === "skill" && x.address === skill);
  const e = held?.type === "skill" ? held : !named && placed ? placed : resolveTyped(s, "skill", skill);
  const into = allEdges(s).filter((x) => x.to.id === e.id).sort((a, b) => cmp(a.from.type, b.from.type));
  const { items, page } = paginate(into, { limit, cursor }, s.commit);
  /** @type {Record<string, (ServedEdge & { owner: string | null; stamp?: Entity["stamp"] })[]>} */
  const evidence = {};
  for (const x of items) {
    const from = /** @type {SnapshotEntity} */ (byId.get(x.from.id));
    /** @type {ServedEdge & { owner: string | null; stamp?: Entity["stamp"] }} */
    const entry = { ...x, owner: from.owner ?? null };
    if (from.stamp) entry.stamp = from.stamp;
    (evidence[from.type] ??= []).push(entry);
  }
  return { skill: { ...ref(e), tagline: e.tagline }, evidence, page, model: provenance(s) };
}

// Three ways to find an entity. `text` is a substring over everything an entity says, reported by
// where it hit; `name` is the exact canonical name, which is how a caller holding a name reaches
// the ids of everything that carries it, under whichever type or owner; `words` cuts the query
// into words, reduces each to its stem, and keeps every entity that holds every required stem
// somewhere, the words neither together nor in one place, so a visitor's "deciding" meets the
// model's "decide". All three are case-insensitive and answer in one order: the entities whose
// name matched first, then type, name and address. Past that it is a listing, not a ranking. The one
// tier is there because a name that is also a common word, a seat that every decision's `by`
// names, otherwise stands last among what mentions it, past where a client that reads the first
// part of an answer stops.
// A `text` search that finds no entity is run again as `words` and says so with `fallback`, so an
// empty answer means the words are not in the model and not that they stand apart in it. `name`
// and `words` never fall back: a name's answer is that name's entities and no others.
const MATCHES = /** @type {const} */ (["text", "name", "words"]);

// Where an entity's words stand, in the order `matched` reports them: name, tagline, each field,
// then each section's text and its tables' cells.
/**
 * Where a query hit: the name, the tagline, a field, a section's text or its tables' cells.
 * @typedef {"name" | "tagline" | "field" | "section" | "table"} Where
 */

/**
 * @param {SnapshotEntity} e
 * @returns {{ where: Where; key: string | null; text: string }[]}
 */
const places = (e) => [
  { where: "name", key: null, text: e.name },
  { where: "tagline", key: null, text: e.tagline },
  ...Object.entries(e.fields).map(([k, v]) => ({ where: /** @type {const} */ ("field"), key: k, text: [v].flat().filter((x) => typeof x === "string").join(" ") })),
  ...e.sections.flatMap((sec) => [
    { where: /** @type {const} */ ("section"), key: sec.heading, text: sec.text },
    { where: /** @type {const} */ ("table"), key: sec.heading, text: sec.tables.flatMap((t) => t.rows.flat()).join(" ") },
  ]),
];

// The stems of every entity, derived once per snapshot the first time a search by words runs
// and kept in memory beside it, never in it: the snapshot's format is a contract of its own, and
// an index derived from the files belongs nowhere a second copy could disagree with the first.
// A stem held by more than half of the instance's entities is common. There is no stop list; the
// instance says which of its words carry no meaning, in whatever language it is written.
/**
 * @typedef {{ places: { where: Where; key: string | null; stems: Set<string> }[]; all: Set<string> }} Stemmed
 */
/**
 * @typedef {{ byId: Map<string, Stemmed>; common: Set<string> }} StemIndex
 */
/** @type {WeakMap<Snapshot, StemIndex>} */
const STEMMED = new WeakMap();

/** @param {Snapshot} s */
const stemmed = (s) => {
  if (STEMMED.has(s)) return /** @type {StemIndex} */ (STEMMED.get(s));
  const byId = new Map();
  const counts = new Map();
  for (const e of s.entities) {
    const held = places(e).map((p) => ({ where: p.where, key: p.key, stems: new Set(stems(p.text)) })).filter((p) => p.stems.size);
    const all = new Set(held.flatMap((p) => [...p.stems]));
    for (const x of all) counts.set(x, (counts.get(x) ?? 0) + 1);
    byId.set(e.id, { places: held, all });
  }
  const common = new Set([...counts].filter(([, n]) => n * 2 > s.entities.length).map(([x]) => x));
  const out = { byId, common };
  STEMMED.set(s, out);
  return out;
};

// Every entity one mode finds, in the order all three share, and in words mode what was asked.
/**
 * @param {Snapshot} s
 * @param {string} query
 * @param {typeof MATCHES[number]} match
 * @param {string | undefined} type
 * @param {string | undefined} within the owner's id
 */
function found(s, query, match, type, within) {
  const q = query.trim().toLowerCase();
  /** @param {unknown} text */
  const hit = (text) => typeof text === "string" && text.toLowerCase().includes(q);
  // In words mode a common stem is reported and not required; a query of common stems alone is
  // held to all of them, which is most of the instance, paged.
  let /** @type {{ word: string; stem: string; common: boolean }[] | null} */ asked = null, /** @type {Set<string> | null} */ needed = null, /** @type {StemIndex | null} */ held = null;
  if (match === "words") {
    const read = words(query);
    if (!read.length) throw new ModelError("invalid_argument", "search with match words needs a query with at least one word", { details: { argument: "query", reason: "no words" } });
    held = stemmed(s);
    asked = read.map((word) => { const stem = stems(word)[0]; return { word, stem, common: /** @type {StemIndex} */ (held).common.has(stem) }; });
    const required = new Set(asked.filter((w) => !w.common).map((w) => w.stem));
    needed = required.size ? required : new Set(asked.map((w) => w.stem));
  }
  /**
   * @param {SnapshotEntity} e
   * @returns {{ where: Where; key: string | null }[]}
   */
  const matchedIn = (e) => {
    if (match === "name") return e.name.toLowerCase() === q ? [{ where: "name", key: null }] : [];
    if (match === "words") {
      const own = /** @type {Stemmed} */ (/** @type {StemIndex} */ (held).byId.get(e.id));
      if (![.../** @type {Set<string>} */ (needed)].every((x) => own.all.has(x))) return [];
      return own.places.filter((p) => [.../** @type {Set<string>} */ (needed)].some((x) => p.stems.has(x))).map(({ where, key }) => ({ where, key }));
    }
    /** @type {{ where: Where; key: string | null }[]} */
    const matched = [];
    if (hit(e.name)) matched.push({ where: "name", key: null });
    if (hit(e.tagline)) matched.push({ where: "tagline", key: null });
    for (const [k, v] of Object.entries(e.fields)) if ([v].flat().some(hit)) matched.push({ where: "field", key: k });
    for (const sec of e.sections) {
      if (hit(sec.text)) matched.push({ where: "section", key: sec.heading });
      if (sec.tables.some((t) => t.rows.some((row) => row.some(hit)))) matched.push({ where: "table", key: sec.heading });
    }
    return matched;
  };
  /** @type {{ e?: SnapshotEntity; id: string; title: string; type: string; owner: string | null; tagline: string; created?: string; url: string | null; matched: { where: Where; key: string | null }[] }[]} */
  const results = [];
  for (const e of s.entities) {
    if ((type !== undefined && e.type !== type) || (within !== undefined && e.owner !== within)) continue;
    const matched = matchedIn(e);
    if (matched.length) results.push({ e, id: e.id, title: e.name, type: e.type, owner: e.owner ?? null, tagline: e.tagline, ...withCreated(s, e), url: fileUrl(s, e), matched });
  }
  /** @param {{ matched: { where: Where }[] }} r */
  const named = (r) => (r.matched[0]?.where === "name" ? 0 : 1);
  results.sort((a, b) => named(a) - named(b) || cmp(a.type, b.type) || cmp(a.title, b.title) || cmp(place(/** @type {SnapshotEntity} */ (a.e)), place(/** @type {SnapshotEntity} */ (b.e))));
  for (const r of results) delete r.e;
  return { asked, results };
}

/**
 * @param {Snapshot} s
 * @param {string} query
 * @param {Paging & { match?: typeof MATCHES[number] | undefined; type?: string | undefined; owner?: string | undefined }} [options]
 */
export function search(s, query, { match = "text", type, owner, limit, cursor } = {}) {
  const q = (query ?? "").trim().toLowerCase();
  if (!q) throw new ModelError("invalid_argument", "search needs a query", { details: { argument: "query", reason: "empty" } });
  if (!MATCHES.includes(match)) throw new ModelError("invalid_argument", `match is one of ${MATCHES.join(", ")}`, { details: { argument: "match", reason: `one of ${MATCHES.join(", ")}` } });
  if (type !== undefined) requireType(s, type);
  const within = owner === undefined ? undefined : requireId(s, owner).id;
  let { asked, results } = found(s, query, match, type, within);
  let answered = match;
  // Punctuation alone has no words to try, and is no refusal: the caller asked for a substring.
  if (match === "text" && !results.length && words(query).length) {
    const byWords = found(s, query, "words", type, within);
    if (byWords.results.length) {
      ({ asked, results } = byWords);
      answered = "words";
    }
  }
  const { items, page } = paginate(results, { limit, cursor }, s.commit);
  return { query, match: answered, ...(answered !== match ? { fallback: /** @type {const} */ (true) } : {}), ...(asked ? { words: asked } : {}), results: items, page, model: provenance(s) };
}

// The page as written, by id. It carries no structured copy: `get_entity` is the entity as data
// and this is its source, and an answer holding both left a caller nothing to choose by. A name
// is no id here. `search` with match "name" answers a name with every entity that carries it,
// where a fallback could only guess when one type held it and refuse when two did.
/**
 * @param {Snapshot} s
 * @param {string} id
 */
export function fetchEntity(s, id) {
  const e = requireId(s, id);
  return { id: e.id, title: e.name, type: e.type, url: fileUrl(s, e), text: e.markdown, model: provenance(s) };
}

// What a refusal looks like, for a client that is handed a schema for every answer and none for
// an error. Both parts are written from the one schema the suite holds every refusal to: each
// code with when it is raised and the schema of its details, for a reader choosing what to do
// about one, and the whole refusal as one JSON Schema, for a validator. Nothing here is the
// instance's; `model` stands beside it as it does beside every answer.
/**
 * @param {z.ZodType} schema
 * @returns {Record<string, unknown>}
 */
const jsonSchema = (schema) => {
  const { $schema, ...rest } = z.toJSONSchema(schema);
  return rest;
};
/** @type {{ code: import("./errors.mjs").RefusalKind; when: string; details: Record<string, unknown> }[]} */
const ERRORS = CODES.map((code) => ({ code, when: WHEN[code], details: jsonSchema(DETAILS[code]) }));
/** @type {Record<string, unknown>} */
const ERROR_SCHEMA = z.toJSONSchema(ErrorResult);

/** @param {Snapshot} s */
export function describeErrors(s) {
  return { errors: ERRORS, schema: ERROR_SCHEMA, model: provenance(s) };
}

// The checks an instance is held to, from the checker release this snapshot was built with,
// each with the rule it cites, that rule's title where the core ships its rules, and what it
// reports: a check that notes fails nothing, so an agent that took its note for a failure, or a
// passing run for one without findings, would read the list wrong. A check that reports a
// failure also says its `scope`, how far its verdict reaches, which is null for a note and for a
// snapshot built before the checker stated it. It is a list and no verdict: this package runs no
// check, and the answer says who does.
const RAN_BY = "The instance's own gate runs these on every change to it, with the checker release its manifest pins, and a commit reaches its main branch only when every check that reports a failure passes; a check that reports a note states a fact worth seeing and fails nothing. They are listed here and not run by this server.";

/** @param {Snapshot} s */
export function listChecks(s) {
  if (!Array.isArray(s.checks))
    throw new ModelError("unsupported_snapshot", "this snapshot was written before the checker's list of checks was kept in it; rebuild it with this release to ask what the instance is held to", { details: { missing: "checks" } });
  const titles = new Map((s.rules?.rules ?? []).map((r) => [r.rule, r.title]));
  return { checks: s.checks.map(({ notes, scope, ...c }) => ({ ...c, title: titles.get(c.rule) ?? null, reports: notes ? /** @type {const} */ ("note") : /** @type {const} */ ("failure"), scope: notes ? null : (scope ?? null) })), ranBy: RAN_BY, model: provenance(s) };
}


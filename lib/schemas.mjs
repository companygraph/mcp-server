// What every tool answers, as schemas: the one copy the server registers, the suite parses
// answers against and a client may import to validate what it received. A shape is strict where
// this package builds the object, so a field nobody declared fails the suite, and loose where
// the parser builds it — an entity, a section, a table, an enum, a join, a list kind, a check —
// so a parser release that adds a key cannot make every answer fail the SDK's own validation.
// Content that varies by schema stays open by design: an entity's fields, a row's attributes.
import { z } from "zod";
import { CODES } from "./errors.mjs";

const count = z.number().int().nonnegative();

// The diagrams the `diagram` tool draws, named once for its input, its answer and its refusal.
export const SHAPES = /** @type {const} */ (["concepts", "process", "neighborhood", "schema", "context", "aggregate", "flow", "lifecycle", "organization", "system", "holds", "usecase", "scenario", "requirements", "steps"]);

export const Model = z.strictObject({ commit: z.string().nullable(), repo: z.string().nullable(), core: z.string(), parser: z.string() });
export const EntityRef = z.strictObject({ id: z.string(), type: z.string(), name: z.string() });
// A row's other columns, verbatim; a qualifier the parser resolved arrives as the entity it names.
export const Attrs = z.record(z.string(), z.union([z.string(), EntityRef]));
export const Edge = z.strictObject({ from: EntityRef, via: z.string(), to: EntityRef, attrs: Attrs });
export const Page = z.strictObject({ total: count, returned: count, hasMore: z.boolean(), nextCursor: z.string().nullable() });
// The moment an entity's id was made, where its id is a UUID version 7; absent, never null, where not.
export const Created = z.iso.datetime().optional();
// A listed entity's frontmatter facts: one value each, or an array where `fields` asked for one.
const Fact = z.union([z.string(), z.number(), z.boolean()]);
export const ListedFields = z.record(z.string(), z.union([Fact, z.array(Fact)]));

export const Table = z.looseObject({ columns: z.array(z.string()), rows: z.array(z.array(z.string())) });
export const Section = z.looseObject({ heading: z.string(), text: z.string(), tables: z.array(Table) });
// The parser attaches a stamp when either `kind` or `start` is set, not only when both are, so
// an entity that carries one and not the other legitimately answers with null in the field it lacks.
export const Stamp = z.looseObject({ kind: z.string().nullable(), start: z.string().nullable(), end: z.string().nullable() });

export const Entity = z.looseObject({
  id: z.string(), type: z.string(), name: z.string(), tagline: z.string(), owner: z.string().nullable(), created: Created,
  path: z.string(), url: z.string().nullable(), image_url: z.string().optional(), fields: z.record(z.string(), z.unknown()), sections: z.array(Section),
  stamp: Stamp.optional(),
  references: z.array(Edge), referencedBy: z.array(Edge),
  referenceCounts: z.strictObject({ references: count, referencedBy: count }),
});

const form = z.enum(["ref", "ref?", "qualifier"]);
// `to` is null for a reference whose type is read from its own row rather than declared by the
// schema (R9's `ref → by <Column>`, and, where that type is owned, `ref → by <Column> in` a
// second column naming the owner); `by` and `in` then name the columns that carry it, and stay
// null for every ordinary form.
const Relation = z.strictObject({ from: z.string(), via: z.string(), to: z.string().nullable(), form, by: z.string().nullable(), in: z.string().nullable(), array: z.boolean(), required: z.boolean(), min: count, max: count.nullable() });
const Enum = z.looseObject({ via: z.string(), tokens: z.array(z.string()), required: z.boolean() });
const Join = z.looseObject({ kind: z.string(), section: z.string() });
const ListKind = z.looseObject({ section: z.string(), kind: z.string(), required: z.boolean(), min: count });
/**
 * @template {z.ZodObject} S
 * @param {S} shape
 */
const typed = (shape) => shape.extend({ type: z.string() });

// A JSON Schema, served as data by `describe_errors`. It is open because its keys are the
// vocabulary's and not this package's.
const JsonSchema = z.record(z.string(), z.unknown());

/**
 * @template {Record<string, z.ZodType>} S
 * @param {S} shape
 * @returns {z.ZodObject<S & { model: typeof Model }, z.core.$strict>}
 */
const answer = (shape) => z.strictObject({ ...shape, model: Model });

export const OUTPUTS = {
  list_types: answer({ types: z.array(z.strictObject({ type: z.string(), name: z.string(), tagline: z.string(), owner: z.string().nullable(), count })) }),
  describe_schema: answer({
    type: z.string(), name: z.string(), tagline: z.string(), url: z.string().nullable(), sections: z.array(Section),
    relations: z.strictObject({
      owner: z.string().nullable(), owns: z.array(z.string()),
      references: z.array(Relation.omit({ from: true })), referencedBy: z.array(Relation.omit({ to: true })),
      enums: z.array(Enum), joins: z.array(Join), lists: z.array(ListKind),
    }),
  }),
  describe_relations: answer({
    relations: z.array(Relation), ownership: z.array(z.strictObject({ owner: z.string(), owned: z.string() })),
    enums: z.array(typed(Enum)), joins: z.array(typed(Join)), lists: z.array(typed(ListKind)),
    forms: z.record(z.string(), z.string()), reading: z.record(z.string(), z.string()),
  }),
  list_rules: answer({ tagline: z.string(), url: z.string().nullable(), rules: z.array(z.strictObject({ rule: z.string(), title: z.string(), part: z.string().nullable() })) }),
  describe_rule: answer({ rule: z.string(), title: z.string(), part: z.string().nullable(), text: z.string(), url: z.string().nullable() }),
  describe_errors: answer({ errors: z.array(z.strictObject({ code: z.enum(CODES), when: z.string(), details: JsonSchema })), schema: JsonSchema }),
  list_checks: answer({ checks: z.array(z.looseObject({ name: z.string(), rule: z.string(), title: z.string().nullable(), reports: z.enum(["failure", "note"]), scope: z.enum(["page", "reference", "cross-page", "schema"]).nullable() })), ranBy: z.string() }),
  list_entities: answer({ type: z.string().nullable(), entities: z.array(EntityRef.extend({ tagline: z.string(), owner: z.string().nullable(), created: Created, fields: ListedFields })), page: Page }),
  get_entity: answer({ entity: Entity }),
  list_references: answer({ edges: z.array(Edge), page: Page }),
  find_evidence: answer({
    skill: EntityRef.extend({ tagline: z.string() }),
    evidence: z.record(z.string(), z.array(Edge.extend({ owner: z.string().nullable(), stamp: Stamp.optional() }))),
    page: Page,
  }),
  search: answer({
    // `match` is the mode that answered, which differs from the one asked for only beside
    // `fallback`: a text search found no substring, and the words answered in its place.
    query: z.string(), match: z.enum(["text", "name", "words"]), fallback: z.literal(true).optional(),
    // What the server read and what it searched for, in words mode alone: the field is about the
    // query, not the model, and its presence is tied to the mode so that it stays a decision.
    words: z.array(z.strictObject({ word: z.string(), stem: z.string(), common: z.boolean() })).optional(),
    results: z.array(z.strictObject({
      id: z.string(), title: z.string(), type: z.string(), owner: z.string().nullable(), tagline: z.string(), created: Created, url: z.string().nullable(),
      matched: z.array(z.strictObject({ where: z.enum(["name", "tagline", "field", "section", "table"]), key: z.string().nullable() })),
    })),
    page: Page,
  }).refine((a) => (a.match === "words") === (a.words !== undefined), { message: "`words` is present exactly when match is words", path: ["words"] })
    .refine((a) => a.fallback === undefined || a.match === "words", { message: "`fallback` is present only when match is words", path: ["fallback"] }),
  fetch: answer({ id: z.string(), title: z.string(), type: z.string(), url: z.string().nullable(), text: z.string() }),
  diagram: answer({
    shape: z.enum(SHAPES), title: z.string().nullable(), mermaid: z.string(),
    nodes: z.array(z.strictObject({ node: z.string(), id: z.string(), title: z.string(), type: z.string(), url: z.string().nullable().optional(), lane: z.string().optional() })),
    links: z.array(z.strictObject({ from: z.string(), to: z.string(), label: z.string() })),
    everyType: z.array(z.strictObject({ via: z.string(), to: z.string(), multiplicity: z.string() })).optional(),
    unit: z.string().optional(),
    units: z.array(z.strictObject({ unit: z.string(), types: count })).optional(),
    transitions: z.array(z.strictObject({ aggregate: z.string(), from: z.string().nullable(), to: z.string(), command: z.string().nullable() })).optional(),
    steps: z.array(z.strictObject({ step: z.string(), actor: z.string(), action: z.string() })).optional(),
    extensions: z.array(z.strictObject({ step: z.string(), condition: z.string(), handling: z.string() })).optional(),
    actor: z.string().optional(),
    path: z.array(z.strictObject({ from: z.string(), to: z.string(), when: z.string().nullable() })).optional(),
    asks: z.array(z.strictObject({ step: z.string(), question: z.string() })).optional(),
    splits: z.array(z.string()).optional(),
    joins: z.array(z.string()).optional(),
    messages: z.array(z.strictObject({
      from: z.strictObject({ id: z.string().nullable(), name: z.string() }),
      to: z.strictObject({ id: z.string().nullable(), name: z.string() }),
      name: z.string().nullable(),
    })).optional(),
    xml: z.string().optional(),
    elements: z.array(z.strictObject({ element: z.string(), id: z.string() })).optional(),
    success: z.strictObject({
      ways: z.array(z.strictObject({ end: z.string(), steps: z.array(z.string()) })),
      elements: z.array(z.string()).optional(),
    }).optional(),
    edges: count, omitted: count,
  }),
};

// A refusal. The SDK validates structured content on success and skips it on an error, and a
// tool declares one output schema, so this shape is registered with no tool: it is held by the
// suite and served as JSON Schema by `describe_errors`. Each code fixes its details.
/**
 * @template {import("./errors.mjs").RefusalKind} C
 * @template {z.ZodType} D
 * @param {C} code
 * @param {D} details
 */
const refusal = (code, details) => z.strictObject({ code: z.literal(code), message: z.string(), rule: z.string().nullable(), details });
const argument = z.strictObject({ argument: z.string(), reason: z.string() });

export const DETAILS = {
  unknown_type: z.strictObject({ type: z.string(), declared: z.array(z.string()) }),
  unknown_entity: z.union([z.strictObject({ id: z.string() }), z.strictObject({ type: z.string(), name: z.string() })]),
  ambiguous_name: z.strictObject({ type: z.string(), name: z.string(), candidates: z.array(EntityRef.extend({ owner: z.string().nullable() })).min(2) }),
  unknown_rule: z.strictObject({ rule: z.string(), rules: z.array(z.string()) }),
  invalid_argument: argument,
  invalid_cursor: z.strictObject({ reason: z.enum(["malformed", "other_commit"]) }),
  unsupported_snapshot: z.strictObject({ missing: z.string() }),
  cannot_draw: z.strictObject({ shape: z.enum(SHAPES), reason: z.enum(["too_large", "empty", "unreadable", "unrealized"]), nodes: count, limit: count }),
  no_creation_time: z.strictObject({ order: z.enum(["newest", "oldest"]), type: z.string().nullable() }),
};

/**
 * What a refusal carries, one shape per code. The union is built by walking the closed list of codes,
 * which a tuple type cannot say, so the compiler is told the one thing it cannot see.
 * @type {z.ZodType<{ code: import("./errors.mjs").RefusalKind; message: string; rule: string | null; details: unknown }>}
 */
export const ErrorBody = z.discriminatedUnion("code", /** @type {[any, ...any[]]} */ (CODES.map((code) => refusal(code, DETAILS[code]))));
export const ErrorResult = z.strictObject({ error: ErrorBody, model: Model });

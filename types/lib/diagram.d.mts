import { ModelError } from "./errors.mjs";
import { SHAPES } from "./schemas.mjs";
import { relationsOf } from "./model.mjs";
import type { Entity, Edge } from "@companygraph/meta-model/instance";
import type { Snapshot } from "./snapshot.mjs";
import type { OUTPUTS } from "./schemas.mjs";
import type { z } from "zod";
export type DiagramKind = typeof SHAPES[number];
export type Relation = ReturnType<typeof relationsOf>["relations"][number];
export type DiagramNode = {
    node: string;
    id: string;
    title: string;
    type: string;
    url?: string | null;
    lane?: string;
};
export type DiagramLink = {
    from: string;
    to: string;
    label: string;
};
export type Drawing = {
    title: string | null;
    mermaid: string;
    nodes: DiagramNode[];
    links: DiagramLink[];
    edges: number;
    omitted: number;
};
/**
 * @import { Entity, Edge, Table, InstanceGraph } from "@companygraph/meta-model/instance"
 * @import { FlowGraph } from "@companygraph/meta-model/flow"
 * @import { Snapshot } from "./snapshot.mjs"
 * @import { Ref, ServedEdge } from "./model.mjs"
 * @import { OUTPUTS } from "./schemas.mjs"
 * @import { z } from "zod"
 */
/**
 * @typedef {typeof SHAPES[number]} DiagramKind
 */
/**
 * @typedef {ReturnType<typeof relationsOf>["relations"][number]} Relation
 */
/**
 * A node of a picture: the name its source gives it, and what it stands for. For a type, `id` is the schema's own address and `url` its file; for a step of a flow with lanes, `lane` is its lane's name.
 * @typedef {{ node: string; id: string; title: string; type: string; url?: string | null; lane?: string }} DiagramNode
 */
/**
 * An arrow of a picture by the names its source gives its ends, its label unescaped.
 * @typedef {{ from: string; to: string; label: string }} DiagramLink
 */
/**
 * What one shape draws, before the tool adds the shape and where the model came from.
 * @typedef {{ title: string | null; mermaid: string; nodes: DiagramNode[]; links: DiagramLink[]; edges: number; omitted: number }} Drawing
 */
export declare const DIAGRAM_CAP = 50;
/** @param {unknown} v */
export declare const plain: (v: unknown) => string;
/** @param {unknown} text */
export declare const label: (text: unknown) => string;
/**
 * @param {DiagramKind} shape
 * @param {"empty" | "too_large" | "unreadable" | "unrealized"} reason
 * @param {number} nodes
 * @param {unknown} [narrowed]
 * @param {string} [said]
 */
export declare const cannot: (shape: DiagramKind, reason: "empty" | "too_large" | "unreadable" | "unrealized", nodes: number, narrowed?: unknown, said?: string) => ModelError;
/**
 * @param {{ entities: Entity[]; edges: Edge[] }} s
 * @param {string} id
 * @returns {Drawing}
 */
export declare function processDiagram(s: {
    entities: Entity[];
    edges: Edge[];
}, id: string): Drawing;
export type DiagramRequest = {
    shape: Exclude<DiagramKind, "concepts" | "schema" | "organization" | "steps">;
    id: string;
} | {
    shape: "steps";
    id: string;
    file?: boolean | undefined;
} | {
    shape: "organization";
    id?: string | undefined;
} | {
    shape: "concepts";
    domain?: string | undefined;
} | {
    shape: "schema";
    type?: string | undefined;
    unit?: string | undefined;
};
/**
 * @typedef {{ shape: Exclude<DiagramKind, "concepts" | "schema" | "organization" | "steps">; id: string }
 *   | { shape: "steps"; id: string; file?: boolean | undefined }
 *   | { shape: "organization"; id?: string | undefined }
 *   | { shape: "concepts"; domain?: string | undefined }
 *   | { shape: "schema"; type?: string | undefined; unit?: string | undefined }} DiagramRequest
 */
/**
 * @param {Snapshot} s
 * @param {DiagramRequest} request
 * @returns {z.infer<typeof OUTPUTS.diagram>}
 */
export declare function diagram(s: Snapshot, request: DiagramRequest): z.infer<typeof OUTPUTS.diagram>;

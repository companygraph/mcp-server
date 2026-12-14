import type { Snapshot } from "./snapshot.mjs";
import type { OUTPUTS } from "./schemas.mjs";
import type { z } from "zod";
export type DiagramRequest = import("@companygraph/meta-model/diagram").DiagramRequest;
export type DiagramKind = import("@companygraph/meta-model/diagram").DiagramKind;
export type DiagramNode = import("@companygraph/meta-model/diagram").DiagramNode;
export type DiagramLink = import("@companygraph/meta-model/diagram").DiagramLink;
export type Drawing = import("@companygraph/meta-model/diagram").Drawing;
/**
 * @param {Snapshot} s
 * @param {DiagramRequest} request
 * @returns {z.infer<typeof OUTPUTS.diagram>}
 */
export declare function diagram(s: Snapshot, request: DiagramRequest): z.infer<typeof OUTPUTS.diagram>;

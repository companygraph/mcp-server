// The `diagram` tool, over the meta-model's pictures. The shapes are drawn by
// `@companygraph/meta-model/diagram` (since meta-model 0.103.0), which reads the parser's graph, the
// vocabulary and the constraints under the names this server's snapshot gives them, so a snapshot
// is passed as it is. What stays here is what only a server knows: where a type's schema is
// published, which is a file on GitHub at the commit served; where the model came from, which
// every answer carries as `model`; and its own refusals, whose codes are the meta-model's and
// whose sentence for an unknown id points at the tool that finds one.
import { diagram as draw, processDiagram, DiagramError } from "@companygraph/meta-model/diagram";
import { ModelError } from "./errors.mjs";
import { provenance, schemaUrl } from "./model.mjs";

/**
 * @import { Snapshot } from "./snapshot.mjs"
 * @import { OUTPUTS } from "./schemas.mjs"
 * @import { z } from "zod"
 */

// The sites drew their processes with this server's `processDiagram` before it moved; it stays
// here, the meta-model's own, for one release, so a site builds while it moves its import. The
// types a consumer named from here stay for that release too.
export { processDiagram };
/** @typedef {import("@companygraph/meta-model/diagram").DiagramRequest} DiagramRequest */
/** @typedef {import("@companygraph/meta-model/diagram").DiagramKind} DiagramKind */
/** @typedef {import("@companygraph/meta-model/diagram").DiagramNode} DiagramNode */
/** @typedef {import("@companygraph/meta-model/diagram").DiagramLink} DiagramLink */
/** @typedef {import("@companygraph/meta-model/diagram").Drawing} Drawing */

// A meta-model refusal as this server's: the same code and details, and for an id that names
// nothing the way to find one, which only a server with a `search` tool can say.
/** @param {DiagramError} e */
const refusal = (e) => new ModelError(e.code,
  e.code === "unknown_entity" ? `${e.message}; search with match "name" finds an entity's id by its name` : e.message,
  { details: e.details });

/**
 * @param {Snapshot} s
 * @param {DiagramRequest} request
 * @returns {z.infer<typeof OUTPUTS.diagram>}
 */
export function diagram(s, request) {
  try {
    const drawn = draw(s, request, { schemaUrl: (schema) => schemaUrl(s, schema) });
    return /** @type {z.infer<typeof OUTPUTS.diagram>} */ ({ ...drawn, model: provenance(s) });
  } catch (e) {
    throw e instanceof DiagramError ? refusal(e) : e;
  }
}

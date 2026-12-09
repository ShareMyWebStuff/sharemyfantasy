type JsonObject = Record<string, unknown>;

function object(value: unknown): JsonObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as JsonObject : null;
}

function integerBetween(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= minimum && value <= maximum;
}

function ageConfig(value: unknown, challengeAge: number): boolean {
  const config = object(value);
  return config !== null &&
    integerBetween(config.minimum_age_threshold, 18, 100) &&
    config.enable_id_verification_fallback === true &&
    integerBetween(config.borderline_minimum_age_threshold, 1, 18) &&
    integerBetween(config.borderline_maximum_age_threshold, challengeAge, 100) &&
    ["PASSIVE", "FLASHING", "ACTIVE_3D"].includes(String(config.face_liveness_method));
}

/**
 * Recognize a supported age journey before creating a session. Published IDs,
 * versions and sandbox mode are checked by the provider. This is not a pass:
 * the provider must still verify the actual age, liveness and fallback results.
 *
 * Didit's graph format uses a node map, next and branches[].goto. Its native
 * adaptive fallback performs face matching without a separate FACE_MATCH node.
 * https://docs.didit.me/management-api/workflows/create#graph-shape
 * https://docs.didit.me/core-technology/age-estimation/overview#what-the-fallback-returns
 */
export function isSupportedAgeWorkflow(workflow: JsonObject, challengeAge: number): boolean {
  if (!integerBetween(challengeAge, 18, 100)) return false;

  // Existing native templates expose their configuration at workflow level.
  // Independent per-check evidence remains mandatory for their decisions too.
  if (workflow.is_simple_workflow === true) {
    return workflow.workflow_type === "adaptive_age_verification" &&
      (workflow.workflow_graph === null || workflow.workflow_graph === undefined);
  }

  if (workflow.is_simple_workflow !== false ||
    (workflow.workflow_type !== null && workflow.workflow_type !== "adaptive_age_verification")) return false;

  const graph = object(workflow.workflow_graph);
  const nodes = object(graph?.nodes);
  if (!graph || !nodes || typeof graph.start_node !== "string" ||
    Object.keys(nodes).length === 0 || Object.keys(nodes).length > 100) return false;
  const start = object(nodes[graph.start_node]);
  if (!Object.hasOwn(nodes, graph.start_node) || start?.node_type !== "feature") return false;

  let hasAge = false;
  let hasFallback = false;
  let hasSuccess = false;
  const visiting = new Set<string>();
  const checked = new Set<string>();

  function visit(id: string, ageSeen: boolean): boolean {
    if (!Object.hasOwn(nodes!, id)) return false;
    const node = object(nodes![id]);
    if (!node) return false;
    const state = `${id}:${ageSeen}`;
    if (visiting.has(id)) return false;
    if (checked.has(state)) return true;
    visiting.add(id);

    if (node.node_type === "feature") {
      if (node.feature === "AGE_ESTIMATION") {
        if (!ageConfig(node.config, challengeAge)) return false;
        ageSeen = true;
        hasAge = true;
      } else if (node.feature === "OCR") {
        // The app also checks the returned document age independently, even
        // when the provider's country age-restriction toggle is disabled.
        if (!ageSeen || !integerBetween(object(node.config)?.minimum_age, 18, 120)) return false;
        hasFallback = true;
      } else if (node.feature !== "LIVENESS" && node.feature !== "FACE_MATCH") {
        return false;
      }
    } else if (node.node_type === "status") {
      if (!["Approved", "Declined", "In Review", "Determine"].includes(String(node.session_status))) return false;
      if (node.next !== undefined && node.next !== null) return false;
      if (node.branches !== undefined && (!Array.isArray(node.branches) || node.branches.length > 0)) return false;
      if (node.session_status === "Approved" || node.session_status === "Determine") {
        if (!ageSeen) return false;
        hasSuccess = true;
      }
      visiting.delete(id);
      checked.add(state);
      return true;
    } else if (node.node_type !== "branch") {
      return false;
    }

    const targets: string[] = [];
    if (node.next !== undefined && node.next !== null) {
      if (typeof node.next !== "string" || !node.next) return false;
      targets.push(node.next);
    }
    if (node.branches !== undefined) {
      if (!Array.isArray(node.branches)) return false;
      for (const value of node.branches) {
        const branch = object(value);
        if (!branch || typeof branch.goto !== "string" || !branch.goto || !Array.isArray(branch.rules)) return false;
        targets.push(branch.goto);
      }
    }
    if (targets.length === 0 || !targets.every((target) => visit(target, ageSeen))) return false;
    visiting.delete(id);
    checked.add(state);
    return true;
  }

  return visit(graph.start_node, false) && hasAge && hasFallback && hasSuccess;
}

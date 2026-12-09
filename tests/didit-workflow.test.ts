import assert from "node:assert/strict";
import test from "node:test";
import { isSupportedAgeWorkflow } from "../lib/age-verification/workflow-policy";

function graphWorkflow() {
  return {
    workflow_type: null,
    is_simple_workflow: false,
    workflow_graph: {
      start_node: "age",
      nodes: {
        age: {
          node_type: "feature", feature: "AGE_ESTIMATION", next: "route",
          config: {
            face_liveness_method: "FLASHING", minimum_age_threshold: 18,
            enable_id_verification_fallback: true,
            borderline_minimum_age_threshold: 15, borderline_maximum_age_threshold: 25,
            face_liveness_score_decline_threshold: 30, face_liveness_score_review_threshold: 60,
          },
        },
        route: {
          node_type: "branch",
          branches: [
            { goto: "document", logic: "and", rules: [{ field: "liveness.age_estimation", operator: "less_than", value: 25 }] },
            { goto: "result", logic: "and", rules: [] },
          ],
        },
        document: {
          node_type: "feature", feature: "OCR", next: "result",
          config: { minimum_age: 18, minimum_age_action: "DECLINE", is_age_restrictions_enabled: false },
        },
        result: { node_type: "status", session_status: "Determine" },
      } as Record<string, Record<string, unknown>>,
    },
  };
}

test("supports a published graph age journey with native document/face-match fallback", () => {
  assert.equal(isSupportedAgeWorkflow(graphWorkflow(), 25), true);
});

test("preserves native simple adaptive templates and rejects unrelated templates", () => {
  const simple = { workflow_type: "adaptive_age_verification", is_simple_workflow: true, workflow_graph: null };
  assert.equal(isSupportedAgeWorkflow(simple, 25), true);
  assert.equal(isSupportedAgeWorkflow({ ...simple, workflow_type: "kyc" }, 25), false);
  assert.equal(isSupportedAgeWorkflow({ ...simple, workflow_graph: {} }, 25), false);
});

test("rejects graphs without an age check, usable fallback or the challenge age policy", () => {
  for (const change of [
    { minimum_age_threshold: 17 }, { enable_id_verification_fallback: false },
    { borderline_minimum_age_threshold: 19 }, { borderline_maximum_age_threshold: 24 },
    { face_liveness_method: "NONE" },
  ]) {
    const workflow = graphWorkflow();
    const age = workflow.workflow_graph.nodes.age;
    age.config = { ...age.config as Record<string, unknown>, ...change };
    assert.equal(isSupportedAgeWorkflow(workflow, 25), false);
  }
  const phone = graphWorkflow();
  phone.workflow_graph.nodes.age.feature = "PHONE_VERIFICATION";
  assert.equal(isSupportedAgeWorkflow(phone, 25), false);
  const noFallback = graphWorkflow();
  noFallback.workflow_graph.nodes.route.branches = [{ goto: "result", rules: [] }];
  assert.equal(isSupportedAgeWorkflow(noFallback, 25), false);
  const underageFallback = graphWorkflow();
  underageFallback.workflow_graph.nodes.document.config = { minimum_age: 17 };
  assert.equal(isSupportedAgeWorkflow(underageFallback, 25), false);
});

test("a detached age node cannot attest a path that directly approves", () => {
  const workflow = graphWorkflow();
  workflow.workflow_graph.nodes.entry = {
    node_type: "feature", feature: "LIVENESS", next: "bypass",
  };
  workflow.workflow_graph.nodes.bypass = {
    node_type: "branch", branches: [
      { goto: "age", rules: [{ field: "liveness.score", operator: "greater_than", value: 70 }] },
      { goto: "result", rules: [] },
    ],
  };
  workflow.workflow_graph.start_node = "entry";
  assert.equal(isSupportedAgeWorkflow(workflow, 25), false);
});

test("rejects missing graph targets, malformed branches, cycles and non-age side effects", () => {
  for (const mutate of [
    (workflow: ReturnType<typeof graphWorkflow>) => { workflow.workflow_graph.nodes.document.next = "missing"; },
    (workflow: ReturnType<typeof graphWorkflow>) => { workflow.workflow_graph.nodes.route.branches = [{ goto: "result" }]; },
    (workflow: ReturnType<typeof graphWorkflow>) => { workflow.workflow_graph.nodes.document.next = "age"; },
    (workflow: ReturnType<typeof graphWorkflow>) => { workflow.workflow_graph.nodes.route.node_type = "webhook"; },
    (workflow: ReturnType<typeof graphWorkflow>) => { workflow.workflow_graph.start_node = "route"; },
    (workflow: ReturnType<typeof graphWorkflow>) => { workflow.workflow_graph.nodes.result.session_status = "Unknown"; },
  ]) {
    const workflow = graphWorkflow();
    mutate(workflow);
    assert.equal(isSupportedAgeWorkflow(workflow, 25), false);
  }
});

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { MESSAGE_LIMIT, REPORT_EXPLANATION_LIMIT, REPORT_REASONS, normalizeMessageText, validMessageId, validateMessage, validateMessageReport } from "../lib/messages/validation";

test("messages validate text and send tokens without flattening line breaks or accepting identity fields", () => {
  const clientToken = randomUUID();
  assert.deepEqual(validateMessage({ body: "  Coffee first?\nA quiet place would be nice.  ", clientToken }), { ok: true, value: { body: "Coffee first?\nA quiet place would be nice.", clientToken } });
  assert.equal(validateMessage({ body: "x".repeat(MESSAGE_LIMIT), clientToken }).ok, true);
  assert.equal(validateMessage({ body: "😀".repeat(1000), clientToken }).ok, true);
  for (const body of ["", " \n\t", "x".repeat(MESSAGE_LIMIT + 1), "😀".repeat(1001), "bad\0text", null, undefined, {}, new File([], "message")]) assert.equal(validateMessage({ body, clientToken }).ok, false);
  for (const token of [undefined, null, {}, [clientToken], "", "not-a-uuid", "x".repeat(64)]) assert.equal(validateMessage({ body: "Hello", clientToken: token }).ok, false);
  const withIdentity = { body: "<script>plain text</script>", clientToken, senderId: "other", recipientId: "other", conversationId: "other" };
  assert.deepEqual(validateMessage(withIdentity), { ok: true, value: { body: withIdentity.body, clientToken } });
});

test("message reports accept only listed reasons and bounded optional plain explanations", () => {
  for (const { value } of REPORT_REASONS) assert.deepEqual(validateMessageReport({ reason: value, explanation: null }), { ok: true, value: { reason: value, explanation: "" } });
  assert.deepEqual(validateMessageReport({ reason: "other", explanation: "  Line one\nLine two  " }), { ok: true, value: { reason: "other", explanation: "Line one\nLine two" } });
  assert.equal(validateMessageReport({ reason: "other", explanation: "x".repeat(REPORT_EXPLANATION_LIMIT) }).ok, true);
  for (const explanation of ["x".repeat(REPORT_EXPLANATION_LIMIT + 1), {}, new File([], "reason"), "bad\0text"]) assert.equal(validateMessageReport({ reason: "other", explanation }).ok, false);
  for (const reason of ["public", "admin", "", null, undefined, {}, ["other"]]) assert.equal(validateMessageReport({ reason, explanation: "" }).ok, false);
});

test("untrusted message selectors cannot become missing or object-shaped database filters", () => {
  assert.equal(validMessageId(randomUUID()), true);
  for (const value of [undefined, null, {}, { not: "" }, [randomUUID()], "", " \t", "bad\0id", "x".repeat(129)]) assert.equal(validMessageId(value), false);
});

test("multipart textarea line endings preserve a successful multiline draft and the exact character boundary", async () => {
  const clientToken = randomUUID();
  const body = "a\n".repeat(999) + "bc";
  assert.equal(body.length, MESSAGE_LIMIT);
  const form = new FormData();
  form.set("body", body);
  form.set("clientToken", clientToken);
  const transported = await new Request("http://localhost/synthetic", { method: "POST", body: form }).formData();
  const submitted = transported.get("body");
  assert.equal(typeof submitted, "string");
  assert.ok((submitted as string).includes("\r\n"));
  const checked = validateMessage({ body: submitted, clientToken: transported.get("clientToken") });
  assert.deepEqual(checked, { ok: true, value: { body, clientToken } });
  assert.equal(normalizeMessageText(submitted as string), body, "the client must recognise and clear exactly the saved text");
  assert.equal(validateMessage({ body: `${submitted}x`, clientToken }).ok, false);
  assert.equal(normalizeMessageText(" One\rTwo\r\nThree\n "), "One\nTwo\nThree");
  const explanation = "a\r\n".repeat(249) + "bc";
  assert.equal(validateMessageReport({ reason: "other", explanation }).ok, true);
  assert.equal(validateMessageReport({ reason: "other", explanation: `${explanation}x` }).ok, false);
});

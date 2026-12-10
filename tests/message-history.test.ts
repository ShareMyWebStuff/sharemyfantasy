import assert from "node:assert/strict";
import test from "node:test";
import { mergeMessageHistory } from "../components/messages/message-history";

test("overlapping history pages and a confirmed send render each message once in chronological order", () => {
  const first = { id: "a", body: "Earlier\nmessage", mine: false, createdAt: new Date(1000) };
  const second = { id: "b", body: "Reply", mine: true, createdAt: new Date(2000) };
  const sent = { id: "c", body: "Confirmed send", mine: true, createdAt: new Date(3000) };
  assert.deepEqual(mergeMessageHistory([second, first], [second, sent], [sent]), [first, second, sent]);
  assert.equal(first.body, "Earlier\nmessage");
});

test("history timestamp ties have a deterministic ID order without changing input pages", () => {
  const latest = { id: "z", body: "One", mine: true, createdAt: new Date(1000) };
  const earlier = { id: "a", body: "Two", mine: false, createdAt: new Date(1000) };
  const page = [latest, earlier];
  assert.deepEqual(mergeMessageHistory(page).map((message) => message.id), ["a", "z"]);
  assert.deepEqual(page, [latest, earlier]);
});

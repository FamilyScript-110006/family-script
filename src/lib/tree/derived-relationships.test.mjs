import test from "node:test";
import assert from "node:assert/strict";
import { loadDerivedRelationships } from "./derived-relationships.ts";

test("reads viewer labels from the derived relationships API envelope", async t => {
  const relationships = [
    { nodeId: "a", label: "Mother", viaMarriage: false },
    { nodeId: "b", label: "Grandfather", viaMarriage: false },
    { nodeId: "c", label: "Sister-in-law", viaMarriage: true },
  ];
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url, "/api/trees/tree/nodes/me/derived-relationships");
    return Response.json({ success: true, data: { relationships } });
  });
  assert.deepEqual(await loadDerivedRelationships("tree", "me"), relationships);
});

test("distinguishes an empty family from a failed or malformed response", async t => {
  const responses = [
    Response.json({ data: { relationships: [] } }),
    Response.json({ data: {} }),
    Response.json({ message: "Unavailable" }, { status: 503 }),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift());
  const load = () => loadDerivedRelationships("tree", "me");
  assert.deepEqual(await load(), []);
  await assert.rejects(load, /invalid/);
  await assert.rejects(load, /Unavailable/);
});

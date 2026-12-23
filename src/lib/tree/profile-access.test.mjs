import test from "node:test";
import assert from "node:assert/strict";
import { resolveProfileAccess } from "./profile-access.ts";

test("local tree ownership is unaffected by a connected tree viewer role", () => {
  assert.deepEqual(
    resolveProfileAccess(true, { canReview: false, canSuggest: false }),
    { canReview: true, canSuggest: false },
  );
});

test("a viewer of a connected tree remains read-only", () => {
  assert.deepEqual(
    resolveProfileAccess(false, { canReview: false, canSuggest: false }),
    { canReview: false, canSuggest: false },
  );
});

test("contributors can suggest without reviewing", () => {
  assert.deepEqual(
    resolveProfileAccess(false, { canReview: false, canSuggest: true }),
    { canReview: false, canSuggest: true },
  );
});

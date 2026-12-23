import test from "node:test";
import assert from "node:assert/strict";

import {
  parseProfileSuggestionValue,
  profileSuggestionsBodySchema,
  readProfileSuggestionValue,
  storeProfileSuggestionValue,
} from "./profile-suggestions.ts";

test("profile suggestions validate dates and preserve explicit empty values", () => {
  assert.equal(
    parseProfileSuggestionValue("birthDate", "1940-05-04"),
    "1940-05-04T00:00:00.000Z",
  );
  assert.equal(parseProfileSuggestionValue("avatarUrl", null), null);
  assert.deepEqual(
    readProfileSuggestionValue(storeProfileSuggestionValue(null)),
    null,
  );
});

test("a suggestion submission cannot propose the same field twice", () => {
  const result = profileSuggestionsBodySchema.safeParse({
    suggestions: [
      { field: "birthPlace", value: "Pune" },
      { field: "birthPlace", value: "Mumbai" },
    ],
  });
  assert.equal(result.success, false);
});

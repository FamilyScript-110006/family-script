import test from "node:test";
import assert from "node:assert/strict";
import { findNameMatches } from "./name-matches.ts";

const tree = [
  { id: "1", firstName: "Arjun", lastName: "Mehta", nickname: "Aju" },
  { id: "2", firstName: "Arjun", lastName: "Mirza" },
  { id: "3", firstName: "Zoë", lastName: "D’Souza" },
  { id: "4", firstName: "आरव", lastName: "दास" },
];
const ids = (name) => findNameMatches(tree, name).map((p) => p.id);
test("finds all similar names and supports nicknames and partial typing", () => {
  assert.deepEqual(ids("ARJ"), ["1", "2"]);
  assert.deepEqual(ids("arjun   meh"), ["1"]);
  assert.deepEqual(ids("aju"), ["1"]);
  assert.deepEqual(ids("Zoe DSouza"), ["3"]);
  assert.deepEqual(ids("आरव"), ["4"]);
});
test("allows a spelling mistake but avoids empty or unrelated suggestions", () => {
  assert.deepEqual(ids("Arjnu"), ["1", "2"]);
  assert.deepEqual(ids("Arjun Meta"), ["1"]);
  for (const value of ["", "a", "Alison", "Arjun Sharma"])
    assert.deepEqual(ids(value), []);
});

test("suggests existing people after two letters", () => {
  assert.deepEqual(ids("Ar"), ["1", "2"]);
  assert.deepEqual(ids("Aj"), ["1"]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { journeys } from "./journeys.ts";

const move = (location, destination, ...ids) => ({
  location, destination, participants: ids.map(id => ({ id })),
});

test("adjacent duplicates collapse and return trips remain visible", () => {
  const moves = [move("Delhi", "Mumbai"), move(" mumbai ", "Delhi")];
  assert.deepEqual(journeys(moves, {
    id: "a", birth: "Delhi", current: "Pune", deceased: false,
  }), [{ places: ["Delhi", "Mumbai", "Delhi", "Pune"], current: true }]);
});

test("family routes share moves without joining unrelated legs", () => {
  const moves = [move("A", "B", "1", "2"), move("B", "C", "2"), move("D", "E", "3")];
  assert.deepEqual(journeys(moves, undefined, [{ id: "1", deceased: true }]), [
    { places: ["A", "B"], current: false },
    { places: ["A", "B", "C"], current: true },
    { places: ["D", "E"], current: true },
  ]);
});

test("empty and partial locations do not create blank markers", () => {
  assert.deepEqual(journeys([], {id:"a", deceased:false}), []);
  assert.deepEqual(journeys([move(null, "Goa", "a")]), [{places:["Goa"], current:true}]);
});

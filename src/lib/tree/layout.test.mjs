import test from "node:test";
import assert from "node:assert/strict";
import { buildTreeModel, COL_GAP, generationLabel } from "./layout.ts";

function family() {
  const nodes = [];
  const links = [];
  function person(id, gender = null) {
    nodes.push({
      id,
      firstName: id,
      lastName: "",
      gender,
      createdAt: id,
      linkedUserId: id,
    });
  }
  function link(sourceNodeId, targetNodeId, type = "PARENT", label = null) {
    links.push({
      id: String(links.length),
      type,
      label,
      sourceNodeId,
      targetNodeId,
    });
  }
  person("me");
  for (const role of ["Mother", "Father"]) {
    person(role);
    link(role, "me", "PARENT", role);
    person(role + "Grandmother", "FEMALE");
    person(role + "Grandfather", "MALE");
    link(role + "Grandmother", role);
    link(role + "Grandfather", role);
    person(role + "Aunt", "FEMALE");
    person(role + "Uncle", "MALE");
    link(role, role + "Aunt", "SIBLING");
    link(role, role + "Uncle", "SIBLING");
    person(role + "HalfSibling");
    link(role, role + "HalfSibling");
    link("me", role + "HalfSibling", "SIBLING", "Half-sibling");
  }
  link("Mother", "Father", "SPOUSE");
  return { nodes, links, person, link };
}

test("maternal and paternal branches mirror each other around the viewer", () => {
  const { nodes, links } = family();
  const { people } = buildTreeModel(nodes, links, "me");
  const x = Object.fromEntries(people.map((p) => [p.id, p.x]));
  assert.equal(x.me, 0);
  for (const [side, direction] of [
    ["Father", -1],
    ["Mother", 1],
  ]) {
    for (const p of people.filter((p) => p.id.startsWith(side))) {
      assert.equal(p.side, direction);
      assert.ok(direction * p.x > 0);
    }
    assert.ok(
      direction * x[side + "Grandmother"] > direction * x[side + "Grandfather"],
    );
    assert.ok(direction * x[side + "Aunt"] > direction * x[side + "Uncle"]);
  }
});

test("one large branch cannot push the other across the centre or collapse row spacing", () => {
  const { nodes, links, person, link } = family();
  for (let i = 0; i < 12; i++) {
    person("extra" + i, i % 2 ? "FEMALE" : "MALE");
    link("Mother", "extra" + i, "SIBLING");
  }
  const { people } = buildTreeModel(nodes, links, "me");
  for (const p of people) {
    if (p.side) assert.ok(p.x * p.side > 0);
    for (const other of people) {
      if (p !== other && p.gen === other.gen)
        assert.ok(Math.abs(p.x - other.x) >= COL_GAP);
    }
  }
  const reversed = buildTreeModel(nodes.reverse(), links.reverse(), "me");
  const positions = (list) => new Map(list.map((p) => [p.id, [p.x, p.y]]));
  assert.deepEqual(positions(people), positions(reversed.people));
});

for (const side of ["Mother", "Father"]) {
  test(
    "extra ancestry on " +
      side +
      " side keeps all grandparents two rows above me",
    () => {
      const { nodes, links, person, link } = family();
      person("greatGrandparent");
      link("greatGrandparent", side + "Grandmother");
      for (const order of [links, [...links].reverse()]) {
        const model = buildTreeModel(nodes, order, "me");
        const labels = new Map(
          model.people.map((p) => [p.id, generationLabel(p.gen - model.meGen)]),
        );
        for (const parent of ["Mother", "Father"]) {
          assert.equal(labels.get(parent), "PARENTS");
          assert.equal(labels.get(parent + "Grandmother"), "GRANDPARENTS");
          assert.equal(labels.get(parent + "Grandfather"), "GRANDPARENTS");
        }
        assert.equal(labels.get("greatGrandparent"), "GREAT-GRANDPARENTS");
      }
    },
  );
}

test("Mehta and Mirza couples stay on their own sides with multiple partners", () => {
  const { nodes, links, person, link } = family();
  person("Farah", "FEMALE");
  person("Ritu", "FEMALE");
  link("Father", "Farah", "SPOUSE");
  link("Father", "Ritu", "SPOUSE");
  link("Mother", "FatherUncle", "SPOUSE");
  link("FatherUncle", "MotherAunt", "SPOUSE");
  for (const r of links)
    if (
      r.type === "SPOUSE" &&
      r.sourceNodeId === "Mother" &&
      r.targetNodeId === "Father"
    )
      r.status = "ENDED";
  for (const order of [links, [...links].reverse()]) {
    const model = buildTreeModel(nodes, order, "me");
    const x = Object.fromEntries(model.people.map((p) => [p.id, p.x]));
    assert.equal(x.me, 0);
    assert.equal(x.Father, -x.Mother);
    for (const id of [
      "Father",
      "FatherUncle",
      "Farah",
      "Ritu",
      "FatherGrandfather",
      "FatherGrandmother",
    ])
      assert.ok(x[id] < 0, id);
    for (const id of [
      "Mother",
      "MotherAunt",
      "MotherGrandmother",
      "MotherGrandfather",
    ])
      assert.ok(x[id] > 0, id);
    for (const side of ["Father", "Mother"]) {
      assert.equal(
        Math.abs(x[side + "Grandmother"] - x[side + "Grandfather"]),
        COL_GAP,
      );
    }
    assert.equal(new Set(model.people.map((p) => p.id)).size, nodes.length);
    for (const a of model.people)
      for (const b of model.people) {
        if (a !== b && a.gen === b.gen)
          assert.ok(Math.abs(a.x - b.x) >= COL_GAP);
      }
  }
});

test("parents without role or gender get separate stable branches", () => {
  const { nodes, links } = family();
  for (const r of links) r.label = null;
  const model = buildTreeModel(nodes, links, "me");
  const x = Object.fromEntries(model.people.map((p) => [p.id, p.x]));
  assert.equal(model.motherId, null);
  assert.equal(model.fatherId, null);
  assert.ok(x.Mother * x.Father < 0);
  for (const p of ["Mother", "Father"]) {
    assert.ok(x[p] * x[p + "Grandmother"] > 0);
    assert.ok(x[p] * x[p + "Grandfather"] > 0);
  }
});

test("five generations with 52 distinct people preserve spacing and branch boundaries", () => {
  const { nodes, links, person, link } = family();
  for (const side of ["Father", "Mother"]) {
    for (const grand of ["Grandfather", "Grandmother"]) {
      for (const great of ["A", "B"]) {
        const name = side + grand + great;
        person(name);
        link(name, side + grand);
      }
    }
    for (const relative of ["Aunt", "Uncle"]) {
      const id = side + relative;
      person(id + "Partner");
      link(id, id + "Partner", "PARTNER");
      for (let i = 0; i < 3; i++) {
        const child = id + "Child" + i;
        person(child);
        link(id, child);
        link(id + "Partner", child);
        person(child + "Kid");
        link(child, child + "Kid");
      }
    }
  }
  person("mySpouse");
  link("me", "mySpouse", "SPOUSE");
  for (const child of ["myChild", "myOtherChild"]) {
    person(child);
    link("me", child);
    link("mySpouse", child);
  }
  const model = buildTreeModel(nodes, links, "me");
  assert.equal(new Set(model.people.map((p) => p.id)).size, 52);
  assert.equal(new Set(model.people.map((p) => p.gen)).size, 5);
  for (const p of model.people) {
    if (p.id.startsWith("Father")) assert.ok(p.x < 0);
    if (p.id.startsWith("Mother")) assert.ok(p.x > 0);
    for (const q of model.people) {
      if (p.id !== q.id && p.gen === q.gen)
        assert.ok(Math.abs(p.x - q.x) >= COL_GAP);
    }
  }
});

test("relationship line styles distinguish mixed parents and partnership status", () => {
  const { nodes } = family();
  const cases = [
    ["PARENT", "BIOLOGICAL", "ACTIVE", "parent"],
    ["PARENT", "ADOPTIVE", "ACTIVE", "adoptive"],
    ["PARENT", "STEP", "ACTIVE", "step"],
    ["PARENT", "FOSTER", "ACTIVE", "foster"],
    ["GUARDIAN", null, "ACTIVE", "guardian"],
    ["SPOUSE", null, "ACTIVE", "married"],
    ["SPOUSE", null, "ENDED", "former"],
    ["PARTNER", null, "ACTIVE", "partner"],
    ["PARTNER", null, "ENDED", "former"],
    ["OTHER", null, "ACTIVE", "other"],
  ];
  const links = cases.map(([type, parentKind, status, id], index) => ({
    id: id + index, type, parentKind, status, sourceNodeId: nodes[index+1].id, targetNodeId: "me",
  }));
  const { edges } = buildTreeModel(nodes, links, "me");
  assert.deepEqual(edges.map(edge => edge.line), cases.map(row => row[3]));
});

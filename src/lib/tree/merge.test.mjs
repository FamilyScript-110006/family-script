import test from "node:test";
import assert from "node:assert/strict";
import { mergeBranches } from "./merge.ts";
import { buildTreeModel } from "./layout.ts";

const person = id => ({id,firstName:id,lastName:"",createdAt:id,linkedUserId:id});
const local = [person("me")];
const branch = kind => ({
  link:{invitedTreeId:"family",localId:"me",remoteId:"guest",kind},
  nodes:[person("guest"),person("child")],
  rels:[{id:"birth",type:"PARENT",sourceNodeId:"guest",targetNodeId:"child"}]
});

test("same person unifies profiles and reroutes both ends without changing either source",()=>{
  const remote=branch("SAME");
  remote.nodes.push(person("parent"));
  remote.rels.push({id:"parent",type:"PARENT",sourceNodeId:"parent",targetNodeId:"guest"});
  const {nodes,rels,origins}=mergeBranches(local,[],[remote]);
  const model=buildTreeModel(nodes,rels,"me");
  assert.equal(model.people.length,3);
  assert.deepEqual(model.parentsOf.get("me"),["parent"]);
  assert.deepEqual(model.childrenOf.get("me"),["child"]);
  assert.equal(origins.get("child"),remote);
  assert.equal(origins.has("me"),false);
  assert.equal(remote.rels[0].sourceNodeId,"guest");
  assert.equal(local.length,1);
});

test("relationship is described from the invited person's perspective",()=>{
  for (const kind of ["PARENT","CHILD","PARTNER","SPOUSE","SIBLING"]){
    const {nodes,rels}=mergeBranches(local,[],[branch(kind)]);
    assert.equal(nodes.length,3);
    assert.equal(rels[1].type,kind==="CHILD"?"PARENT":kind);
    assert.equal(rels[1].sourceNodeId,kind==="PARENT"?"guest":"me");
    assert.equal(rels[1].targetNodeId,kind==="PARENT"?"me":"guest");
  }
});

test("duplicate relationships across trees are merged regardless of direction or metadata",()=>{
  const remote=branch("SAME");
  remote.nodes.push({...person("partner"),linkedUserId:"partner"});
  remote.rels.push({
    id:"remote-parent",type:"PARENT",sourceNodeId:"guest",targetNodeId:"child",
    parentKind:"ADOPTIVE",status:"ENDED",
  });
  remote.rels.push({
    id:"remote-spouse",type:"SPOUSE",sourceNodeId:"partner",targetNodeId:"guest",
    status:"ENDED",
  });
  const existing=[
    {id:"local-parent",type:"PARENT",sourceNodeId:"me",targetNodeId:"child",parentKind:"BIOLOGICAL",status:"ACTIVE"},
    {id:"local-spouse",type:"SPOUSE",sourceNodeId:"me",targetNodeId:"partner",status:"ACTIVE"},
  ];

  const {rels}=mergeBranches([person("me"),person("child"),person("partner")],existing,[remote]);

  assert.deepEqual(rels.map(({id})=>id),["local-parent","local-spouse"]);
});

test("name-based matches wait for confirmation before combining people and relationships",()=>{
  const localPerson={
    ...person("local-person"),
    firstName:"Asha",
    lastName:"Mehta",
    linkedUserId:null,
  };
  const remote=branch("SAME");
  remote.nodes[1]={
    ...person("remote-person"),
    firstName:"Asha",
    lastName:"Mehta",
    linkedUserId:null,
  };
  remote.rels[0].targetNodeId="remote-person";

  const candidates=mergeBranches([person("me"),localPerson],[],[remote]);
  assert.equal(candidates.nameMatches.length,1);
  assert.equal(candidates.nodes.some(({id})=>id==="remote-person"),true);

  const key=candidates.nameMatches[0].key;
  const declined=mergeBranches([person("me"),localPerson],[],[remote],{[key]:false});
  assert.equal(declined.nameMatches.length,0);
  assert.equal(declined.nodes.some(({id})=>id==="remote-person"),true);

  const confirmed=mergeBranches([person("me"),localPerson],[],[remote],{[key]:true});
  assert.equal(confirmed.nameMatches.length,0);
  assert.equal(confirmed.nodes.some(({id})=>id==="remote-person"),false);
  assert.equal(confirmed.rels[0].targetNodeId,"local-person");
});

test("confirmed name matches fill empty profile fields and keep local conflicts",()=>{
  const localPerson={
    ...person("local-person"),
    firstName:"Asha",
    lastName:"Mehta",
    linkedUserId:null,
    birthDate:"1980-04-12",
    avatarUrl:"local-photo.jpg",
    bio:"Local biography",
    middleName:"",
    birthPlace:null,
    isLiving:true,
  };
  const remote=branch("SAME");
  remote.nodes[1]={
    ...person("remote-person"),
    firstName:"Asha",
    lastName:"Mehta",
    linkedUserId:null,
    birthDate:"1981-05-13",
    avatarUrl:"remote-photo.jpg",
    bio:"Remote biography",
    middleName:"Kumari",
    birthPlace:"Mumbai",
    isLiving:false,
  };
  remote.rels[0].targetNodeId="remote-person";

  const pending=mergeBranches([person("me"),localPerson],[],[remote]);
  assert.equal(pending.nameMatches.length,1);
  const confirmed=mergeBranches(
    [person("me"),localPerson],
    [],
    [remote],
    {[pending.nameMatches[0].key]:true},
  );
  const merged=confirmed.nodes.find(({id})=>id==="local-person");

  assert.equal(merged.birthDate,"1980-04-12");
  assert.equal(merged.avatarUrl,"local-photo.jpg");
  assert.equal(merged.bio,"Local biography");
  assert.equal(merged.isLiving,true);
  assert.equal(merged.middleName,"Kumari");
  assert.equal(merged.birthPlace,"Mumbai");
});

test("missing endpoints and disconnected trees leave the original view intact",()=>{
  const remote=branch("PARENT");
  remote.nodes.shift();
  for (const branches of [[remote],[]]){
    const result=mergeBranches(local,[],branches);
    assert.deepEqual(result.nodes,local);
    assert.deepEqual(result.rels,[]);
  }
});

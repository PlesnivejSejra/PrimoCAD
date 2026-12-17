import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createKernel} from '../core.mjs';
import {featureEdges} from '../features.mjs';
const k=await createKernel();
const orders=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
function edge(s,along,back=p=>p){return featureEdges(k.meshData(s)).findIndex(e=>[e.a,e.b].every(p=>back(p).every((v,i)=>i===along||Math.abs(v)<1e-4))&&Math.hypot(...e.a.map((x,i)=>x-e.b[i]))>3);}
for(const angle of [0,37])for(const order of orders)test(`Three edges share a spherical corner, order ${order}, rotation ${angle}`,()=>{
  const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180),back=([x,y,z])=>[c*x+s*y,-s*x+c*y,z];
  let current=k.Manifold.cube([20,20,20]);
  for(let step=0;step<3;step++){
    // Rotate the established two-fillet input before testing the new third
    // edge operation, independently of how those original fillets were made.
    if(step===2&&angle){const rotated=current.rotate([0,0,angle]);current.delete();current=rotated;}
    const index=edge(current,order[step],step===2?back:p=>p);assert.ok(index>=0);
    const plan=k.filletPlan(current,index,1);
    if(step===2)assert.ok([plan.local?.startBlend,plan.local?.endBlend].some(e=>e?.triple),'Last edge must rebuild the shared corner');
    const next=k.fillet(current,index,1);assert.equal(next.status(),'NoError');current.delete();current=next;
  }
  const vertices=k.meshData(current).vertices.map(back).filter(p=>p.every(x=>x<1.0001));assert.ok(vertices.length>30);
  for(const p of vertices)assert.ok(Math.abs(Math.hypot(...p.map(x=>x-1))-1)<.003,'All three fillets must meet on one sphere');
  const creases=featureEdges(k.meshData(current)).filter(e=>[e.a,e.b].every(p=>back(p).every(x=>x>.01&&x<.99)));
  assert.ok(creases.reduce((n,e)=>n+Math.hypot(...e.a.map((x,i)=>x-e.b[i])),0)<.02,'No sharp internal seam across the sphere');
  assert.equal(current.genus(),0);current.delete();
});
const supplied=JSON.parse(await readFile(new URL('./fixtures/three-edge-corner.primocad.json',import.meta.url),'utf8'));
test('The supplied two-fillet corner accepts its third edge and a spherical patch',()=>{
  const original=k.restore(supplied.mesh),edges=featureEdges(k.meshData(original)),index=edges.findIndex(e=>[e.a,e.b].every(p=>Math.abs(p[1])<1e-5&&Math.abs(p[2]-22)<1e-5)&&Math.abs(e.a[0]-e.b[0])>30);
  const plan=k.filletPlan(original,index,1);assert.ok([plan.local.startBlend,plan.local.endBlend].some(e=>e?.triple));
  const result=k.fillet(original,index,1);assert.equal(result.status(),'NoError');
  const points=k.meshData(result).vertices.filter(p=>p[0]<-36.9999&&p[1]<1.0001&&p[2]>20.9999);assert.ok(points.length>30);
  for(const p of points)assert.ok(Math.abs(Math.hypot(p[0]+37,p[1]-1,p[2]-21)-1)<.005);
  const restored=k.restore(k.serialize(result));assert.ok(Math.abs(restored.volume()-result.volume())<.005);
  assert.equal(k.stl(result).byteLength,84+50*result.numTri());[original,result,restored].forEach(s=>s.delete());
});
test('A different third radius produces an editable spatial transition',()=>{
  let current=k.Manifold.cube([20,20,20]);for(const axis of [0,1]){const next=k.fillet(current,edge(current,axis),1);current.delete();current=next;}
  const result=k.fillet(current,edge(current,2),.5);assert.equal(result.status(),'NoError');assert.ok(result.volume()>0);result.delete();current.delete();
});

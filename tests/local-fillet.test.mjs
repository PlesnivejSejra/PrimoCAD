import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createKernel} from '../core.mjs';
import {featureEdges} from '../features.mjs';
const k=await createKernel();
const project=JSON.parse(await readFile(new URL('./fixtures/adjacent-corners.primocad.json',import.meta.url),'utf8'));
function edgeAt(s,x,y){return featureEdges(k.meshData(s)).findIndex(e=>[e.a,e.b].every(p=>Math.abs(p[0]-x)<1e-4&&Math.abs(p[1]-y)<1e-4)&&Math.abs(e.a[2]-e.b[2])>3);}
for(const radius of [1,.5])test(`Local adjacent corners on the supplied model, R ${radius}`,()=>{
  let current=k.restore(project.mesh);
  for(const [x,y,axes]of [[-38,27,['x','y']],[-24,37,['y','y']]]){
    const index=edgeAt(current,x,y);assert.ok(index>=0);
    const plan=k.filletPlan(current,index,radius);assert.ok(plan.local);
    assert.deepEqual([plan.local.startBlend.axis,plan.local.endBlend.axis].sort(),axes);
    const next=k.fillet(current,index,radius);assert.equal(next.status(),'NoError');
    assert.ok(next.volume()<current.volume());assert.ok(current.volume()-next.volume()<10);
    // Every removed point must stay near this one edge and its curved ends.
    const removed=current.subtract(next),raw=k.Manifold.cube([2.02,2.02,100]),region=raw.translate([x-1.01,y-1.01,-40]),outside=removed.subtract(region);
    // Coplanar boolean reconstruction of this old mesh leaves sub-micron
    // numerical slivers; compare their volume rather than their global bounds.
    assert.ok(Math.abs(outside.volume())<.002);
    const added=next.subtract(current);assert.ok(Math.abs(added.volume())<.002);
    [removed,raw,region,outside,added,current].forEach(s=>s.delete());current=next;
  }
  const restored=k.restore(k.serialize(current));assert.ok(Math.abs(restored.volume()-current.volume())<.01);
  const bytes=k.stl(current);assert.equal(bytes.byteLength,84+50*current.numTri());
  restored.delete();current.delete();
});
test('A radius greater than the neighboring fillet is allowed',()=>{
  const s=k.restore(project.mesh),result=k.fillet(s,edgeAt(s,-38,27),1.5);assert.equal(result.status(),'NoError');assert.ok(result.volume()<s.volume());s.delete();result.delete();
});

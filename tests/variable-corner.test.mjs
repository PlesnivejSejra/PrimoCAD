import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createKernel} from '../core.mjs';
import {featureEdges} from '../features.mjs';
import {cornerField} from '../variable-corner.mjs';
const k=await createKernel(),radii=[1,2,3];
function edge(s,axis){return featureEdges(k.meshData(s)).findIndex(e=>[e.a,e.b].every(p=>p.every((x,i)=>i===axis||Math.abs(x)<1e-4))&&Math.abs(e.a[axis]-e.b[axis])>5);}
for(const angle of [0,37])for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]])test(`Three different radii R1, R2, R3, order ${order}, rotation ${angle}`,()=>{
  const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180),back=([x,y,z])=>[c*x+s*y,-s*x+c*y,z];
  let current=k.Manifold.cube([40,40,40]);
  for(let step=0;step<3;step++){
    if(step===2&&angle){const rotated=current.rotate([0,0,angle]);current.delete();current=rotated;}
    const axis=order[step],index=step===2&&angle?featureEdges(k.meshData(current)).findIndex(e=>[e.a,e.b].every(p=>back(p).every((x,i)=>i===axis||Math.abs(x)<1e-4))&&Math.abs(back(e.a)[axis]-back(e.b)[axis])>5):edge(current,axis);assert.ok(index>=0);
    const plan=k.filletPlan(current,index,radii[axis]);
    if(step===2)assert.ok([plan.local?.startBlend,plan.local?.endBlend].some(b=>b?.variable),'Both old radii must be recovered');
    const next=k.fillet(current,index,radii[axis]);assert.equal(next.status(),'NoError');current.delete();current=next;
  }
  assert.ok(current.volume()>60000&&current.volume()<64000);
  const vertices=k.meshData(current).vertices.map(back),parts=current.decompose();assert.equal(parts.filter(p=>p.volume()>.01).length,1);parts.forEach(p=>p.delete());
  for(let axis=0;axis<3;axis++){
    const other=[0,1,2].filter(i=>i!==axis),r=radii[axis];
    const points=vertices.filter(p=>p[axis]>12&&p[axis]<30&&other.every(i=>p[i]<r+.001));
    // Meshes can span an entire cylinder without intermediate vertices. The
    // exact cylindrical section in the radius field is tested separately.
    for(const p of points)assert.ok(Math.abs(Math.hypot(...other.map(i=>p[i]-r))-r)<.02);
  }
  assert.ok(vertices.some(p=>p.every(x=>Math.abs(x-40)<1e-5)));
  const restored=k.restore(k.serialize(current));assert.ok(Math.abs(restored.volume()-current.volume())<.05);
  if(!angle&&order.join(',')==='0,1,2'){
    const data=k.meshData(restored),seed=data.triangles.findIndex((_,i)=>i%3===0&&data.triangles.slice(i,i+3).every(j=>Math.abs(data.vertices[j][2]-40)<1e-4))/3;
    const face=k.selectionSurface(restored,seed),edited=k.extrude(restored,face,[[[10,10],[15,10],[15,15],[10,15]]],1);
    assert.ok(Math.abs(edited.volume()-restored.volume()-25)<.01);edited.delete();
  }
  assert.equal(k.stl(current).byteLength,84+50*current.numTri());restored.delete();current.delete();
});
test('The variable radius field meets all three circular spans with continuous normals',()=>{
  const field=cornerField(radii,[7.5,7.5,7.5]),h=1e-4;
  const normal=p=>{const g=p.map((_,i)=>{const a=[...p],b=[...p];a[i]+=h;b[i]-=h;return (field(a)-field(b))/(2*h);});const d=Math.hypot(...g);return g.map(x=>x/d);};
  for(let axis=0;axis<3;axis++){
    const other=[0,1,2].filter(i=>i!==axis),r=radii[axis],p=[0,0,0];p[axis]=6;p[other[0]]=p[other[1]]=r*(1-1/Math.sqrt(2));
    assert.ok(Math.abs(field(p))<1e-10);
    const n=normal(p);assert.ok(Math.abs(n[axis])<1e-5);for(const i of other)assert.ok(Math.abs(n[i]-1/Math.sqrt(2))<1e-5);
  }
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createKernel} from '../core.mjs';
import {featureEdges} from '../features.mjs';
import {screenSegmentDistance} from '../fillet-loft.mjs';
const k=await createKernel();
const near=(a,b,t=.03)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
function vertical(s,x,y){return featureEdges(k.meshData(s)).findIndex(e=>Math.abs(e.a[0]-x)<1e-4&&Math.abs(e.b[0]-x)<1e-4&&Math.abs(e.a[1]-y)<1e-4&&Math.abs(e.b[1]-y)<1e-4);}
function topEdge(s,z){return featureEdges(k.meshData(s)).findIndex(e=>Math.abs(e.a[2]-z)<1e-4&&Math.abs(e.b[2]-z)<1e-4);}
function roundedPrism(){let s=k.Manifold.cube([50,35,12]);for(const [x,y]of [[0,0],[50,0],[50,35],[0,35]]){const next=k.fillet(s,vertical(s,x,y),3);s.delete();s=next;}return s;}

test('Screen edge distances work for short, diagonal, endpoint and foreshortened segments',()=>{
  near(screenSegmentDistance([11,12],[10,10],[10.1,10.1]).distance,Math.hypot(.9,1.9),1e-8);
  assert.equal(screenSegmentDistance([10,12],[10,10],[10,10]).distance,2);
  const diagonal=screenSegmentDistance([50,52],[0,0],[100,100]);near(diagonal.distance,Math.sqrt(2),1e-8);near(diagonal.t,.51,1e-8);
  assert.equal(screenSegmentDistance([-5,0],[0,0],[100,0]).t,0);
});
test('A narrow straight planar edge remains filletable after a neighboring tangent fillet',()=>{
  const box=k.Manifold.cube([1000,10,1]),first=k.fillet(box,vertical(box,0,0),.5),second=k.fillet(first,vertical(first,0,10),.5);
  assert.equal(second.status(),'NoError');assert.ok(second.volume()<first.volume());[box,first,second].forEach(s=>s.delete());
});
test('A straight span ending in a radius supports a local blend and an optional full rim',()=>{
  const box=k.Manifold.cube([50,35,12]),rounded=k.fillet(box,vertical(box,0,0),3),edge=topEdge(rounded,12),plan=k.filletPlan(rounded,edge,2);
  assert.ok(plan.roundedEnds);assert.ok(plan.local);const local=k.fillet(rounded,edge,2);assert.equal(local.status(),'NoError');assert.ok(local.volume()<rounded.volume());const localSlice=local.slice(5),oldSlice=rounded.slice(5);near(localSlice.area(),oldSlice.area(),.001);localSlice.delete();oldSlice.delete();local.delete();
  const result=k.fillet(rounded,edge,2,'rim');assert.equal(result.status(),'NoError');assert.ok(result.volume()<rounded.volume());[box,rounded,result].forEach(s=>s.delete());
});
test('A full rim flows through four existing corner radii at the same radius',()=>{
  const base=roundedPrism(),radius=3,result=k.fillet(base,topEdge(base,12),radius,'rim');
  assert.equal(result.status(),'NoError');assert.equal(result.genus(),0);const parts=result.decompose();assert.equal(parts.length,1);parts.forEach(s=>s.delete());
  const z=12-radius+radius/Math.sqrt(2),inset=radius*(1-1/Math.sqrt(2)),section=result.slice(z),expected=(50-2*inset)*(35-2*inset)-(4-Math.PI)*(3-inset)**2;
  near(section.area(),expected,.1);section.delete();
  const bottom=result.slice(2),original=base.slice(2);near(bottom.area(),original.area(),.001);bottom.delete();original.delete();
  const restored=k.restore(k.serialize(result));near(restored.volume(),result.volume(),.02);const bytes=k.stl(result);assert.equal(bytes.byteLength,84+50*result.numTri());[base,result,restored].forEach(s=>s.delete());
});
test('Circular end rims have a genuine circular normal section',()=>{
  const base=k.Manifold.cylinder(30,20,20,256),result=k.fillet(base,0,2,'rim');assert.equal(result.status(),'NoError');
  const removal=Math.PI*(20**2*2-((20-2)**2*2+Math.PI/2*(20-2)*2**2+2/3*2**3));near(base.volume()-result.volume(),removal,.5);
  [base,result].forEach(s=>s.delete());
});
test('Rim operation works on rotated geometry with already rounded ends',()=>{
  const base=roundedPrism(),edges=featureEdges(k.meshData(base)),index=topEdge(base,12),mid=edges[index].a.map((x,i)=>(x+edges[index].b[i])/2);
  const rotated=base.rotate([23,37,11]),rEdges=featureEdges(k.meshData(rotated));
  const [x,y,z]=[23,37,11].map(x=>x*Math.PI/180),normal=[Math.cos(z)*Math.sin(y)*Math.cos(x)+Math.sin(z)*Math.sin(x),Math.sin(z)*Math.sin(y)*Math.cos(x)-Math.cos(z)*Math.sin(x),Math.cos(y)*Math.cos(x)];
  // Topology order is not promised by transforms: identify the same adjacent
  // cap using its normal and its area rather than relying on an edge index.
  let result;
  for(let i=0;i<rEdges.length;i++){try{const face=k.rimFace(rotated,i);if(face.area<1500||face.n.reduce((s,v,j)=>s+v*normal[j],0)<.99)continue;result=k.fillet(rotated,i,2,'rim');break;}catch{}}
  assert.ok(result);assert.equal(result.status(),'NoError');const unrotated=k.fillet(base,index,2,'rim');
  // Float32 reconstruction in another basis: <0.002% volume difference.
  near(result.volume(),unrotated.volume(),.25);[base,rotated,result,unrotated].forEach(s=>s.delete());
});
test('Larger radii and changing sections are attempted; unsupported rim topology remains explicit',()=>{
  const rounded=roundedPrism(),larger=k.fillet(rounded,topEdge(rounded,12),3.2,'rim');assert.equal(larger.status(),'NoError');larger.delete();rounded.delete();
  const plane={origin:[0,0,0],u:[1,0,0],v:[0,1,0],n:[0,0,1]};
  const concave=k.extrude(null,plane,[[[0,0],[30,0],[30,10],[10,10],[10,30],[0,30]]],5);assert.throws(()=>k.fillet(concave,topEdge(concave,5),1,'rim'),/vypuklý/);concave.delete();
  const cone=k.Manifold.cylinder(20,20,10,128),tapered=k.fillet(cone,0,1,'rim');assert.equal(tapered.status(),'NoError');tapered.delete();cone.delete();
  const box=k.Manifold.cube([30,30,5]),cut=k.Manifold.cylinder(8,3,3,64),hole=cut.translate([15,15,-1]),pierced=box.subtract(hole);assert.throws(()=>k.fillet(pierced,topEdge(pierced,5),1,'rim'),/otvorů/);[box,cut,hole,pierced].forEach(s=>s.delete());
});
test('Other disconnected solids above the selected face are preserved',()=>{
  const box=k.Manifold.cube([50,35,12]),raw=k.Manifold.cube([3,3,3]),other=raw.translate([200,0,20]),joined=box.add(other),edge=topEdge(joined,12),result=k.fillet(joined,edge,2,'rim'),parts=result.decompose();
  assert.equal(parts.length,2);assert.ok(parts.some(p=>Math.abs(p.volume()-27)<.001));parts.forEach(s=>s.delete());[box,raw,other,joined,result].forEach(s=>s.delete());
});
test('A fillet across rounded ends has no false creases across its straight cylindrical span',()=>{
  let base=k.Manifold.cube([50,35,12]);for(const [x,y]of [[0,0],[50,0]]){const next=k.fillet(base,vertical(base,x,y),3);base.delete();base=next;}
  const result=k.fillet(base,topEdge(base,12),3,'rim'),creases=featureEdges(k.meshData(result)).filter(e=>{
    const middle=e.a.map((x,i)=>(x+e.b[i])/2);return middle[2]>9&&middle[1]<2.9&&middle[0]>4&&middle[0]<46;
  });assert.equal(creases.length,0,'Triangulation must not fold into visible diagonal ridges');[base,result].forEach(s=>s.delete());
});

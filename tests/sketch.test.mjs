import {test} from 'node:test';
import assert from 'node:assert/strict';
import {findRegions,inRegion,circlePoints,simplifyStroke} from '../sketch.mjs';
import {createKernel} from '../core.mjs';
import {surfaceData} from '../shading.mjs';
const k=await createKernel();
const rect=(x,y,w,h)=>({closed:true,points:[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]});
const line=points=>({closed:false,points});
const plane={origin:[0,0,0],u:[1,0,0],v:[0,1,0],n:[0,0,1]};
const near=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
const areas=paths=>findRegions(paths).map(r=>r.area).sort((a,b)=>a-b);

test('Individual line strokes close into one fill regardless of order or direction',()=>{
  const ps=[line([[10,0],[0,0]]),line([[10,10],[0,10]]),line([[10,10],[10,0]]),line([[0,0],[0,10]])];assert.deepEqual(areas(ps),[100]);
});
test('Open and gapped outlines are never silently filled',()=>{
  assert.deepEqual(findRegions([line([[0,0],[10,0],[10,10],[0,10]])]),[]);
  assert.deepEqual(findRegions([line([[0,0],[10,0],[10,10],[0,10],[0,.01]])]),[]);
});
test('A crossing divider splits a rectangle into independent regions',()=>{
  const ps=[rect(0,0,20,20),line([[-5,5],[25,5]])],regions=findRegions(ps);assert.deepEqual(areas(ps),[100,300]);
  assert.equal(regions.filter(r=>inRegion([5,2],r)).length,1);assert.equal(regions.filter(r=>inRegion([5,10],r)).length,1);
  for(const region of regions){const solid=k.extrude(null,plane,region.polygons,3);near(solid.volume(),region.area*3);solid.delete();}
});
test('Crossing dividers produce four cells and selecting adjacent cells removes the divider',()=>{
  const regions=findRegions([rect(0,0,20,20),line([[0,10],[20,10]]),line([[10,0],[10,20]])]);assert.equal(regions.length,4);assert.ok(regions.every(r=>r.area===100));
  const selected=regions.filter(r=>inRegion([5,5],r)||inRegion([15,5],r));const polygons=k.unionProfiles(selected.map(r=>r.polygons)),solid=k.extrude(null,plane,polygons,2);near(solid.volume(),400);assert.equal(polygons.length,1);solid.delete();
});
test('Nested loops offer both the inner disk and an independent surrounding ring',()=>{
  const regions=findRegions([rect(0,0,20,20),rect(5,5,10,10)]);assert.equal(regions.length,2);assert.deepEqual(regions.map(r=>r.area).sort((a,b)=>a-b),[100,300]);
  const ring=regions.find(r=>r.polygons.length===2);assert.ok(!inRegion([10,10],ring));assert.ok(inRegion([2,2],ring));const s=k.extrude(null,plane,ring.polygons,10);near(s.volume(),3000);s.delete();
});
test('Multiple nested holes partition the original area without overlaps',()=>{
  const ps=[rect(0,0,30,30),rect(2,2,10,10),rect(4,4,4,4),rect(18,18,8,8)];const regions=findRegions(ps);assert.equal(regions.length,4);near(regions.reduce((a,r)=>a+r.area,0),900);
  for(const p of [[1,1],[3,3],[5,5],[20,20]])assert.equal(regions.filter(r=>inRegion(p,r)).length,1);
});
test('Overlapping rectangles and circles produce separately selectable overlap areas',()=>{
  assert.deepEqual(areas([rect(0,0,10,10),rect(5,0,10,10)]),[50,50,50]);
  const regions=findRegions([{closed:true,points:circlePoints([0,0],10)},{closed:true,points:circlePoints([10,0],10)}]);assert.equal(regions.length,3);
  const lens=regions.find(r=>inRegion([5,0],r));assert.ok(lens);near(lens.area,2*100*Math.acos(.5)-5*Math.sqrt(300),.03);
});
test('Dangling strokes, duplicated edges, and bridge lines do not create false regions',()=>{
  assert.deepEqual(areas([rect(0,0,10,10),line([[0,5],[5,5]]),line([[0,0],[10,0]])]),[100]);
  assert.deepEqual(areas([rect(0,0,10,10),rect(20,0,10,10),line([[10,5],[20,5]])]),[100,100]);
});
test('A self-intersecting closed stroke fills both bounded lobes',()=>{
  assert.deepEqual(areas([{closed:true,points:[[0,0],[10,10],[0,10],[10,0]]}]),[25,25]);
});
test('An enclosed gap between overlapping outlines is selectable too',()=>{
  const ps=[[2,5,12,12],[14,17,4,15],[10,5,11,8],[18,9,2,15],[10,17,8,4]].map(([x,y,w,h])=>rect(x,y,w,h));
  const regions=findRegions(ps),gap=regions.find(r=>inRegion([16,15],r));assert.ok(gap);near(gap.area,16);
  for(let x=2.5;x<21;x++)for(let y=5.5;y<32;y++)assert.ok(regions.filter(r=>inRegion([x,y],r)).length<=1,'Faces must not overlap');
});
test('Fine circles respect their chord-error target within the segment cap',()=>{
  for(const radius of [1,10,50,500]){const points=circlePoints([0,0],radius,.001);assert.ok(points.length>=256&&points.length<=8192);assert.ok(radius*(1-Math.cos(Math.PI/points.length))<=.00100001);}
  assert.ok(circlePoints([0,0],50,.0001).length>circlePoints([0,0],50,.01).length);
});
test('Freehand simplification preserves corners and endpoints',()=>{
  assert.deepEqual(simplifyStroke([[0,0],[1,.001],[2,0],[2,1],[2,2]],.01),[[0,0],[2,0],[2,2]]);
});
test('Cylinder side is selected as a single patch and retains a sharp cap',()=>{
  const n=512,solid=k.extrude(null,plane,[circlePoints([0,0],10,.001)],10),data=k.meshData(solid);let side=-1,top=-1;
  for(let i=0;i<data.triangles.length/3;i++){const zs=data.triangles.slice(i*3,i*3+3).map(j=>data.vertices[j][2]);if(zs.every(z=>z===10))top=i;if(Math.min(...zs)===0&&Math.max(...zs)===10)side=i;}
  const patch=k.surfacePatch(solid,side),cap=k.surfacePatch(solid,top);assert.ok(patch.curved);assert.ok(!cap.curved);assert.equal(patch.indices.length,circlePoints([0,0],10,.001).length*2);
  const {positions,normals}=surfaceData(data);
  for(const tri of patch.indices)for(let corner=0;corner<3;corner++){const offset=(tri*3+corner)*3,x=positions[offset],y=positions[offset+1],length=Math.hypot(x,y);near(normals[offset],x/length,.001);near(normals[offset+1],y/length,.001);near(normals[offset+2],0,.001);}
  for(const tri of cap.indices)for(let corner=0;corner<3;corner++)near(normals[(tri*3+corner)*3+2],1);
  solid.delete();
});
test('Fine cylinder cut remains a valid closed solid and round-trips through project and STL',()=>{
  const solid=k.extrude(null,plane,[circlePoints([0,0],20)],30),top={...plane,origin:[0,0,30]};
  const cut=k.extrude(solid,top,[circlePoints([0,0],8)],-40);assert.equal(cut.status(),'NoError');near(cut.volume(),Math.PI*(400-64)*30,3);
  const restored=k.restore(JSON.parse(JSON.stringify(k.serialize(cut))));near(restored.volume(),cut.volume(),.01);assert.equal(k.stl(restored).byteLength,84+50*restored.numTri());[solid,cut,restored].forEach(s=>s.delete());
});

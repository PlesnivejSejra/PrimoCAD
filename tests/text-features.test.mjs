import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createKernel} from '../core.mjs';
import {parseFont,textContours,bundledFonts,containsInk} from '../text.mjs';
import {featureEdges,cylinderPlane,wrapPoint} from '../features.mjs';
const k=await createKernel(),plane={origin:[0,0,0],u:[1,0,0],v:[0,1,0],n:[0,0,1]};
const near=(a,b,tol=.01)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
async function font(name='DejaVuSans.ttf'){return parseFont(await readFile(new URL('../vendor/fonts/'+name,import.meta.url)));}
function cylinderSide(solid){for(let i=0;i<solid.numTri();i++){const p=k.surfacePatch(solid,i);if(p.curved)return p;}throw Error('No cylinder side');}

test('All bundled fonts create actual extrudable Czech text at the requested height',async()=>{
  for(const f of bundledFonts){const data=textContours(await font(f.file),'Žluťoučký kůň',{height:8,x:4,y:3}),polygons=k.normalizeProfiles(data.contours),points=polygons.flat();
    near(Math.min(...points.map(p=>p[1])),3,.001);near(Math.max(...points.map(p=>p[1])),11,.001);
    const solid=k.extrude(null,plane,polygons,1);assert.equal(solid.status(),'NoError');assert.ok(solid.volume()>10);solid.delete();}
});
test('Letter holes remain holes, font alignment works, and invalid characters fail clearly',async()=>{
  const f=await font(),data=textContours(f,'O',{height:10,align:'center'}),polygons=k.normalizeProfiles(data.contours);assert.equal(polygons.length,2);assert.ok(!containsInk([0,5],polygons));
  const solid=k.extrude(null,plane,polygons,2);assert.ok(solid.genus()>=1);solid.delete();
  const right=textContours(f,'ABC',{height:10,x:30,align:'right'}).contours.flat();near(Math.max(...right.map(p=>p[0])),30);
  assert.throws(()=>textContours(f,''));assert.throws(()=>textContours(f,'\u{10ffff}'),/font/);assert.throws(()=>textContours(f,'A',{height:0}));
});
test('Text is joined to a flat face as embossing and can also be engraved',async()=>{
  const base=k.Manifold.cube([80,30,10]),p={...plane,origin:[0,0,10]},text=textContours(await font(),'Test ě',{height:8,x:4,y:5}),polygons=k.normalizeProfiles(text.contours);
  const raised=k.extrude(base,p,polygons,2),cut=k.extrude(base,p,polygons,-2);assert.ok(raised.volume()>base.volume());assert.ok(cut.volume()<base.volume());const parts=raised.decompose();assert.equal(parts.length,1);parts.forEach(s=>s.delete());[base,raised,cut].forEach(s=>s.delete());
});
test('Cylinder detection and wrapping work on a rotated cylinder',()=>{
  const raw=k.Manifold.cylinder(30,20,20,256),rotated=raw.rotate([30,20,15]),solid=rotated.translate([12,-5,8]);raw.delete();rotated.delete();
  const c=k.detectCylinder(solid,cylinderSide(solid).indices);near(c.radius,20);near(c.height,30);
  const sample=wrapPoint({...c,n:c.u,u:c.v},[Math.PI*c.radius/2,10],2);const offset=sample.map((x,i)=>x-c.center[i]),axial=offset.reduce((s,x,i)=>s+x*c.axis[i],0),radial=Math.hypot(...offset.map((x,i)=>x-c.axis[i]*axial));near(axial,10);near(radial,22);solid.delete();
});
test('Wrapped letters follow cylinder radius, form a single raised body, and engrave valid geometry',async()=>{
  const base=k.Manifold.cylinder(30,20,20,512),c=k.detectCylinder(base,cylinderSide(base).indices),p=cylinderPlane(c,[20,0,15]);
  const text=textContours(await font(),'CAD',{height:8,x:0,y:10,align:'center'}),polygons=k.normalizeProfiles(text.contours);
  const wrapped=k.extrude(null,p,polygons,1.5),data=k.meshData(wrapped);
  for(const point of data.vertices){const radius=Math.hypot(point[0],point[1]);assert.ok(radius>=19.99&&radius<=21.51);}
  const raised=k.extrude(base,p,polygons,1.5),cut=k.extrude(base,p,polygons,-1.5);assert.ok(raised.volume()>base.volume());assert.ok(cut.volume()<base.volume());
  const parts=raised.decompose();assert.equal(parts.length,1,'Text must attach to the cylinder');parts.forEach(s=>s.delete());
  const restored=k.restore(k.serialize(raised));near(restored.volume(),raised.volume(),.02);assert.equal(k.stl(restored).byteLength,84+50*restored.numTri());[base,wrapped,raised,cut,restored].forEach(s=>s.delete());
});

test('Wrapped extrusion keeps add/cut independent from radial direction',()=>{
  const base=k.Manifold.cylinder(20,10,10,512),p=cylinderPlane(k.detectCylinder(base,cylinderSide(base).indices),[10,0,10]),profile=[[[0,5],[4,5],[4,10],[0,10]]];
  const outwardAdd=k.extrude(base,p,profile,2,'add'),outwardCut=k.extrude(base,p,profile,2,'cut'),inwardAdd=k.extrude(base,p,profile,-2,'add'),inwardCut=k.extrude(base,p,profile,-2,'cut');
  assert.ok(outwardAdd.volume()>base.volume()+35);assert.ok(inwardCut.volume()<base.volume()-30);
  near(outwardCut.volume(),base.volume(),.2);near(inwardAdd.volume(),base.volume(),.2);
  [base,outwardAdd,outwardCut,inwardAdd,inwardCut].forEach(s=>s.delete());
});
test('Wrapping rejects excessive width, end overhang, deep cuts and noncylindrical surfaces',()=>{
  const solid=k.Manifold.cylinder(20,10,10,128),p=cylinderPlane(k.detectCylinder(solid,cylinderSide(solid).indices),[10,0,5]);
  assert.throws(()=>k.extrude(solid,p,[[[0,0],[80,0],[80,5],[0,5]]],1),/obvodu/);
  assert.throws(()=>k.extrude(solid,p,[[[0,18],[5,18],[5,25],[0,25]]],1),/čelo/);
  assert.throws(()=>k.extrude(solid,p,[[[0,1],[5,1],[5,5],[0,5]]],-9),/80/);
  const cube=k.Manifold.cube([10,10,10]);assert.throws(()=>k.detectCylinder(cube,k.surfacePatch(cube,0).indices));solid.delete();cube.delete();
});
test('All 12 box edges accept a real radius with the expected removed volume',()=>{
  const box=k.Manifold.cube([20,30,10]),edges=featureEdges(k.meshData(box));assert.equal(edges.length,12);
  for(let i=0;i<edges.length;i++){const result=k.fillet(box,i,2),length=Math.hypot(...edges[i].a.map((x,j)=>x-edges[i].b[j])),expected=length*4*(1-Math.PI/4);near(box.volume()-result.volume(),expected,.1);assert.equal(result.status(),'NoError');const {min,max}=result.boundingBox();assert.deepEqual(min,[0,0,0]);assert.deepEqual(max,[20,30,10]);result.delete();}box.delete();
});
test('Fillets are orientation independent and invalid or circular edges are rejected',()=>{
  const raw=k.Manifold.cube([20,30,10]),box=raw.rotate([22,34,17]);raw.delete();const result=k.fillet(box,0,1);assert.ok(result.volume()<box.volume());result.delete();const oversized=k.fillet(box,0,100);assert.equal(oversized.status(),'NoError');oversized.delete();assert.throws(()=>k.fillet(box,0,-1));box.delete();
  const cylinder=k.Manifold.cylinder(20,10,10,128);assert.throws(()=>k.fillet(cylinder,0,1),/Obrys/);cylinder.delete();
});
test('Flat faces remain selectable for sketches after a tangent fillet',()=>{
  const box=k.Manifold.cube([50,35,12]),edges=featureEdges(k.meshData(box)),index=edges.findIndex(e=>e.a[2]===12&&e.b[2]===12&&e.a[1]===0&&e.b[1]===0),rounded=k.fillet(box,index,4),data=k.meshData(rounded);
  const top=data.triangles.findIndex((_,i)=>i%3===0&&data.triangles.slice(i,i+3).every(j=>Math.abs(data.vertices[j][2]-12)<1e-5))/3;
  const face=k.selectionSurface(rounded,top);assert.ok(!face.curved);assert.ok(face.polygons.length);const text=k.extrude(rounded,face,[[[10,10],[20,10],[20,20],[10,20]]],1);assert.ok(text.volume()>rounded.volume());[box,rounded,text].forEach(s=>s.delete());
});

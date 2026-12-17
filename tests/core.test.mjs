import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createKernel} from '../core.mjs';
const k=await createKernel();
const xy={origin:[0,0,0],u:[1,0,0],v:[0,1,0],n:[0,0,1]};
const rect=(x,y,w,h)=>[[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]];
const near=(a,b,tolerance=.01)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
function topFace(solid){const data=k.meshData(solid);for(let i=0;i<data.triangles.length/3;i++){const f=k.planarFace(solid,i);if(f.n[2]>.999)return f;}throw Error('Top face missing');}

test('Rectangle creates exact expected volume in all three work planes',()=>{
  const planes=[xy,{origin:[0,0,0],u:[1,0,0],v:[0,0,1],n:[0,-1,0]},{origin:[0,0,0],u:[0,1,0],v:[0,0,1],n:[1,0,0]}];
  for(const p of planes){const s=k.extrude(null,p,rect(2,3,40,30),10);near(s.volume(),12000);assert.equal(s.status(),'NoError');s.delete();}
});

test('Add/cut operation is independent of both extrusion directions',()=>{
  const box=k.Manifold.cube([10,10,10]),plane={...xy,origin:[0,0,5]},profile=rect(8,2,4,3);
  for(const distance of [3,-3])for(const operation of ['add','cut']){
    const result=k.extrude(box,plane,profile,distance,operation);
    near(result.volume(),operation==='add'?1018:982);assert.equal(result.status(),'NoError');result.delete();
  }
  const top={...xy,origin:[0,0,10]},outwardCut=k.extrude(box,top,rect(2,2,3,3),3,'cut'),inwardAdd=k.extrude(box,top,rect(2,2,3,3),-3,'add');
  near(outwardCut.volume(),1000);near(inwardAdd.volume(),1000);
  [box,outwardCut,inwardAdd].forEach(s=>s.delete());
});
test('All six planar faces pull and push with correct dimensions and volume',()=>{
  const s=k.Manifold.cube([40,30,10]);const normals=new Set();
  for(let i=0;i<s.numTri();i++){const f=k.planarFace(s,i),key=f.n.join(',');if(normals.has(key))continue;normals.add(key);assert.equal(f.indices.length,2);assert.equal(f.polygons.length,1);assert.equal(f.polygons[0].length,4);
    const axis=f.n.findIndex(x=>Math.abs(x)>.9), area=12000/[40,30,10][axis];
    for(const distance of [3,-3]){const r=k.extrude(s,f,f.polygons,distance);near(r.volume(),12000+area*distance);assert.equal(r.status(),'NoError');r.delete();}
  }assert.equal(normals.size,6);s.delete();
});
test('Sketch on a face adds a boss and subtracts a through hole',()=>{
  const s=k.Manifold.cube([40,30,10]);const face=topFace(s);
  const boss=k.extrude(s,face,rect(2,3,8,7),5);near(boss.volume(),12280);
  const circle=[Array.from({length:96},(_,i)=>[20+4*Math.cos(2*Math.PI*i/96),15+4*Math.sin(2*Math.PI*i/96)])];
  const hole=k.extrude(s,face,circle,-15);const area=96/2*16*Math.sin(2*Math.PI/96);near(hole.volume(),12000-area*10);
  const piercedTop=topFace(hole);assert.equal(piercedTop.polygons.length,2,'hole must be preserved as an inner boundary');
  const raised=k.extrude(hole,piercedTop,piercedTop.polygons,4);near(raised.volume(),(1200-area)*14,.05);
  [s,boss,hole,raised].forEach(s=>s.delete());
});
test('Arbitrary angled planar face uses an orthonormal frame',()=>{
  const cube=k.Manifold.cube([20,30,40]);const rotated=cube.rotate([23,41,17]);cube.delete();
  const face=k.planarFace(rotated,0),r=k.extrude(rotated,face,face.polygons,2);assert.ok(r.volume()>rotated.volume());assert.equal(r.status(),'NoError');rotated.delete();r.delete();
});
test('Project round trip preserves valid volume, bounds, and triangles',()=>{
  const s=k.Manifold.cube([40,30,10]);const restored=k.restore(JSON.parse(JSON.stringify(k.serialize(s))));near(restored.volume(),s.volume());assert.deepEqual(restored.boundingBox(),s.boundingBox());assert.equal(restored.numTri(),s.numTri());s.delete();restored.delete();
});
test('Binary STL contains a consistently oriented closed surface',()=>{
  const s=k.Manifold.cube([40,30,10]);const bytes=k.stl(s),view=new DataView(bytes),n=view.getUint32(80,true);assert.equal(bytes.byteLength,84+n*50);assert.equal(n,12);
  const edges=new Map();let volume=0;
  for(let i=0;i<n;i++){const pts=Array.from({length:3},(_,j)=>Array.from({length:3},(_,a)=>view.getFloat32(84+i*50+12+j*12+a*4,true)));for(let j=0;j<3;j++){const a=pts[j].join(','),b=pts[(j+1)%3].join(',');const key=[a,b].sort().join('|');edges.set(key,(edges.get(key)||0)+(a<b?1:-1));}const [a,b,c]=pts;volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;}
  assert.ok([...edges.values()].every(x=>x===0));near(volume,12000);s.delete();
});
test('Invalid input and removing the entire object are rejected',()=>{
  assert.throws(()=>k.restore({vertices:[[NaN,0,0]],triangles:[0,0,0]}));assert.throws(()=>k.restore({vertices:[[0,0,0]],triangles:[0,1,2]}));
  for(const distance of [0,NaN,Infinity,1e6])assert.throws(()=>k.extrude(null,xy,rect(0,0,10,10),distance));
  const s=k.Manifold.cube([10,10,10]),f=topFace(s);assert.throws(()=>k.extrude(s,f,f.polygons,-20));near(s.volume(),1000);s.delete();
});

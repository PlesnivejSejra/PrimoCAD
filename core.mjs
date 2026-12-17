import Module from './vendor/manifold.js';
import {featureEdges,straightFilletPlan,detectCylinder,wrapPoint} from './features.mjs';
import {loftConvexRings} from './fillet-loft.mjs';
import {localFilletPlan,localFilletCutter} from './local-fillet.mjs';
import {rebuildVariableCorner} from './variable-corner.mjs';

export async function createKernel() {
  const wasm = await Module();
  wasm.setup();
  const {Manifold, CrossSection, Mesh} = wasm;
  const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
  const sub = (a,b) => a.map((v,i)=>v-b[i]);
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit = a => {const l=Math.hypot(...a); return a.map(v=>v/l);};
  function meshData(solid) {
    const mesh=solid.getMesh();
    const vertices=[];
    for(let i=0;i<mesh.vertProperties.length;i+=mesh.numProp) vertices.push(Array.from(mesh.vertProperties.slice(i,i+3)));
    return {vertices, triangles:Array.from(mesh.triVerts)};
  }
  function surfacePatch(solid,seed){
    const {vertices:vs,triangles:ts}=meshData(solid),normals=[],adj=new Map();
    if(!Number.isInteger(seed)||seed<0||seed*3>=ts.length)throw Error('Neplatná plocha.');
    for(let i=0;i<ts.length/3;i++){
      const ids=ts.slice(i*3,i*3+3),[a,b,c]=ids.map(j=>vs[j]);normals.push(unit(cross(sub(b,a),sub(c,a))));
      for(let j=0;j<3;j++){const key=[ids[j],ids[(j+1)%3]].sort((a,b)=>a-b).join(',');if(!adj.has(key))adj.set(key,[]);adj.get(key).push(i);}
    }
    const indices=[seed],seen=new Set(indices),threshold=Math.cos(35*Math.PI/180);
    for(let k=0;k<indices.length;k++){const i=indices[k],ids=ts.slice(i*3,i*3+3);for(let j=0;j<3;j++)for(const other of adj.get([ids[j],ids[(j+1)%3]].sort((a,b)=>a-b).join(','))||[])if(!seen.has(other)&&dot(normals[i],normals[other])>threshold){seen.add(other);indices.push(other);}}
    const curved=indices.some(i=>dot(normals[seed],normals[i])<1-1e-8);
    return {indices,curved};
  }
  function planarFace(solid, seed) {
    const {vertices:vs,triangles:ts}=meshData(solid);
    if(!Number.isInteger(seed)||seed<0||seed*3>=ts.length) throw Error('Neplatná plocha.');
    const triangle=i=>[vs[ts[3*i]],vs[ts[3*i+1]],vs[ts[3*i+2]]];
    const normal=i=>{const [a,b,c]=triangle(i);return unit(cross(sub(b,a),sub(c,a)));};
    const n=normal(seed), d=dot(n,triangle(seed)[0]);
    const u=Math.abs(n[2])>.999 ? unit([1-n[0]*n[0],-n[0]*n[1],-n[0]*n[2]]) : unit(cross([0,0,1],n));
    const v=cross(n,u), origin=n.map(x=>x*d);
    const pointKey=p=>p.map(x=>Math.round(x*1e5)).join(',');
    const edgeKey=(a,b)=>[pointKey(a),pointKey(b)].sort().join('|');
    const eligible=[], adjacency=new Map();
    for(let i=0;i<ts.length/3;i++) {
      const t=triangle(i);
      if(dot(normal(i),n)<1-1e-8||t.some(p=>Math.abs(dot(p,n)-d)>1e-4))continue;
      eligible[i]=true;
      for(let j=0;j<3;j++){const k=edgeKey(t[j],t[(j+1)%3]);if(!adjacency.has(k))adjacency.set(k,[]);adjacency.get(k).push(i);}
    }
    const selected=new Set([seed]), queue=[seed];
    for(let k=0;k<queue.length;k++){const t=triangle(queue[k]);for(let j=0;j<3;j++)for(const i of adjacency.get(edgeKey(t[j],t[(j+1)%3]))||[])if(!selected.has(i)){selected.add(i);queue.push(i);}}
    const boundary=[];
    for(const i of selected){const t=triangle(i);for(let j=0;j<3;j++)if((adjacency.get(edgeKey(t[j],t[(j+1)%3]))||[]).filter(k=>selected.has(k)).length===1)boundary.push([t[j],t[(j+1)%3]]);}
    const outgoing=new Map(boundary.map((e,i)=>[pointKey(e[0]),i]));
    const used=new Set(), polygons=[];
    for(let start=0;start<boundary.length;start++)if(!used.has(start)){
      const loop=[];let i=start;
      while(!used.has(i)){used.add(i);const [a,b]=boundary[i];const p=sub(a,origin);loop.push([dot(p,u),dot(p,v)]);i=outgoing.get(pointKey(b));if(i===undefined)throw Error('Hranici plochy se nepodařilo spojit.');}
      if(i!==start)throw Error('Plocha nemá jednoduchou uzavřenou hranici.');
      polygons.push(loop);
    }
    return {origin,u,v,n,polygons,indices:[...selected]};
  }
  function selectionSurface(solid,seed){
    const patch=surfacePatch(solid,seed);if(!patch.curved)return planarFace(solid,seed);
    // A fillet is tangent to its neighboring flat faces. Smooth-region flood
    // filling must not make those broad planar faces unselectable for sketches.
    const flat=planarFace(solid,seed),data=meshData(solid);
    const area=indices=>indices.reduce((sum,i)=>{const [a,b,c]=data.triangles.slice(i*3,i*3+3).map(j=>data.vertices[j]);return sum+Math.hypot(...cross(sub(b,a),sub(c,a)))/2;},0);
    if(flat.indices.length>=2&&area(flat.indices)>=area(patch.indices)*.08)return flat;
    return patch;
  }
  function extrude(solid,plane,polygons,distance,operation=distance<0?'cut':'add') {
    if(!['add','cut'].includes(operation))throw Error('Vyberte přidání nebo ubrání materiálu.');
    if(!Number.isFinite(distance)||Math.abs(distance)<.001||Math.abs(distance)>100000)throw Error('Vzdálenost musí být 0,001 až 100 000 mm.');
    if(!polygons.length)throw Error('Nejprve nakreslete profil nebo vyberte plochu.');
    if(plane.cylinder)return wrappedExtrude(solid,plane,polygons,distance,operation);
    const cs=new CrossSection(polygons,'NonZero');
    if(cs.area()<1e-8){cs.delete();throw Error('Profil je příliš malý.');}
    // Manifold handles coincident boundaries. Artificial overlap would leave
    // a thin lip wherever a profile extends beyond the original body.
    const raw=cs.extrude(Math.abs(distance));cs.delete();
    // Right-handed local frame. A negative extrusion starts inside the body.
    const {u,v,n,origin}=plane;
    const offset=distance>0?0:distance;
    const t=origin.map((x,i)=>x+n[i]*offset);
    const transformed=raw.transform([u[0],u[1],u[2],0,v[0],v[1],v[2],0,n[0],n[1],n[2],0,t[0],t[1],t[2],1]);raw.delete();
    let result;
    try { result=solid?(operation==='add'?solid.add(transformed):solid.subtract(transformed)):transformed;
      if(result.status()!=='NoError'||result.isEmpty())throw Error('Operace by vytvořila prázdný nebo neplatný model.');
      result.volume();return result;
    }catch(e){if(result&&result!==transformed)result.delete();if(!solid)transformed.delete();throw e;}
    finally {if(solid)transformed.delete();}
  }
  function wrappedExtrude(solid,plane,polygons,distance,operation){
    const cylinder=plane.cylinder,points=polygons.flat(),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    if(Math.max(...xs)-Math.min(...xs)>Math.PI*1.8*cylinder.radius)throw Error('Text zabírá příliš velkou část obvodu. Zmenšete jej (nejvýše 324°).');
    if(Math.min(...ys)<-.01||Math.max(...ys)>cylinder.height+.01)throw Error('Profil přesahuje čelo válce. Upravte výšku nebo svislou polohu textu.');
    if(distance<=-cylinder.radius*.8)throw Error('Hloubka rytí musí být menší než 80 % poloměru válce.');
    const overlap=solid&&operation==='add'&&distance>0?Math.min(.02,cylinder.radius*.001,Math.abs(distance)/4):0;
    let section,raw,offset,refined,wrapped,result;
    try{
      section=new CrossSection(polygons,'NonZero');if(section.area()<1e-8)throw Error('Prázdný profil textu.');
      raw=section.extrude(Math.abs(distance)+overlap);
      offset=raw.translate([0,0,distance>0?-overlap:distance]);
      const step=Math.max(.15,Math.min(1,Math.sqrt(8*cylinder.radius*.005)));
      if(offset.numTri()>20000||offset.surfaceArea()/(step*step)>100000)throw Error('Text je pro obtočení příliš složitý. Zmenšete jej nebo zkraťte.');
      refined=offset.refineToLength(step);if(refined.numTri()>500000)throw Error('Obtočení by vytvořilo příliš velkou síť. Zkraťte text.');
      wrapped=refined.warp(p=>{const value=wrapPoint(cylinder,p,p[2]);p[0]=value[0];p[1]=value[1];p[2]=value[2];});
      result=solid?(operation==='add'?solid.add(wrapped):solid.subtract(wrapped)):wrapped;
      if(result.status()!=='NoError'||result.isEmpty())throw Error('Obtočený text vytvořil neplatný nebo prázdný model.');
      result.volume();return result;
    }catch(error){if(result){result.delete();if(result===wrapped)wrapped=null;result=null;}throw error;}
    finally{section?.delete();raw?.delete();offset?.delete();refined?.delete();if(wrapped&&wrapped!==result)wrapped.delete();}
  }
  function filletPlan(solid,index,radius){
    const data=meshData(solid),edges=featureEdges(data),edge=edges[index];if(!edge)throw Error('Nejprve vyberte hranu.');
    const plan=straightFilletPlan(data,edges,index,radius),direction=unit(sub(edge.b,edge.a));
    plan.roundedEnds=edges.some((e,i)=>!plan.indices.includes(i)&&[edge.a,edge.b].some(p=>[e.a,e.b].some(q=>Math.hypot(...sub(p,q))<1e-4))&&Math.abs(dot(direction,unit(sub(e.b,e.a))))>Math.cos(20*Math.PI/180));
    if(Math.abs(dot(...edge.normals))<.001){plan.local=localFilletPlan(data,edges,index,radius,plan);if(plan.local){plan.indices=plan.local.indices;plan.roundedEnds=true;}}
    if([plan.local?.startBlend,plan.local?.endBlend].some(b=>b?.triple))return plan;
    const axis=unit(sub(edge.b,edge.a));
    for(const seed of edge.faces){let surface;try{surface=selectionSurface(solid,seed);}catch(error){if(!/Hranici plochy|uzavřenou hranici/.test(error.message))throw error;continue;}if(surface.curved){
      const flat=planarFace(solid,seed),ids=new Set(flat.indices),hasOtherBoundary=edges.some(e=>e.faces.some(i=>ids.has(i))&&Math.abs(dot(axis,unit(sub(e.b,e.a))))<Math.cos(20*Math.PI/180));
      if(!hasOtherBoundary)throw Error('Pro kruhovou hranu nebo návaznost na oblouk zvolte režim Obrys plochy.');
    }}
    return plan;
  }
  function fillet(solid,index,radius,scope='edge',side=0){
    if(scope==='rim')return filletRim(solid,index,radius,side);
    const plan=filletPlan(solid,index,radius);let cutter,result,raw;
    try{if(plan.local){const data=localFilletCutter(plan.local),{origin,u,v,n}=plan.local.plane;raw=restore(data);cutter=raw.transform([u[0],u[1],u[2],0,v[0],v[1],v[2],0,n[0],n[1],n[2],0,origin[0],origin[1],origin[2],1]);}else cutter=extrude(null,plan.plane,plan.polygons,plan.length);result=solid.subtract(cutter);
      for(const blend of [plan.local?.startBlend,plan.local?.endBlend].filter(b=>b?.variable)){
        const next=rebuildVariableCorner(Manifold,result,plan.local,blend);result.delete();result=next;
      }
      if(result.status()!=='NoError'||result.isEmpty())throw Error('Výpočet zaoblení nevytvořil zobrazitelnou geometrii.');
      return result;
    }catch(error){result?.delete();throw error;}finally{cutter?.delete();raw?.delete();}
  }
  function rimFace(solid,index,side=0){
    const data=meshData(solid),edges=featureEdges(data),edge=edges[index];if(!edge)throw Error('Nejprve vyberte hranu.');
    const candidates=edge.faces.map(seed=>{const face=planarFace(solid,seed),poly=face.polygons[0];const turns=poly.reduce((sum,p,i)=>{const a=sub([...p,0],[...poly[(i+poly.length-1)%poly.length],0]),b=sub([...poly[(i+1)%poly.length],0],[...p,0]),angle=Math.acos(Math.max(-1,Math.min(1,dot(unit(a),unit(b)))));return sum+(angle>1e-4&&angle<Math.PI/6?1:0);},0);return {...face,seed,turns,area:face.indices.reduce((sum,i)=>{const [a,b,c]=data.triangles.slice(i*3,i*3+3).map(j=>data.vertices[j]);return sum+Math.hypot(...cross(sub(b,a),sub(c,a)))/2;},0)};}).sort((a,b)=>b.turns-a.turns||b.area-a.area);
    const face=candidates[side===1?1:0];if(face.polygons.length!==1)throw Error('Režim obrysu zatím podporuje jen vnější obrys plochy bez otvorů.');
    return {...face,edgeIndices:edges.map((e,i)=>({e,i})).filter(({e})=>e.faces.some(f=>face.indices.includes(f))).map(({i})=>i)};
  }
  function filletRim(solid,index,radius,side=0){
    if(!Number.isFinite(radius)||radius<=.001)throw Error('Poloměr musí být větší než 0,001 mm.');
    const face=rimFace(solid,index,side),{origin,u,v,n}=face,owned=[];let result;
    const keep=value=>{owned.push(value);return value;};
    try{
      const section=keep(new CrossSection(face.polygons,'NonZero')),hull=keep(section.hull());
      if(Math.abs(hull.area()-section.area())>Math.max(.0001,section.area()*1e-5))throw Error('Obrys musí být vypuklý. Pro členité nebo vnitřní obrysy zatím použijte jednotlivou přímou hranu.');
      const local=keep(solid.transform([u[0],v[0],n[0],0,u[1],v[1],n[1],0,u[2],v[2],n[2],0,-dot(origin,u),-dot(origin,v),-dot(origin,n),1]));
      const bounds=section.bounds(),pad=Math.max(.01,radius*.1),lo=bounds.min,hi=bounds.max,neighborhood=keep(new CrossSection([[[lo[0]-pad,lo[1]-pad],[hi[0]+pad,lo[1]-pad],[hi[0]+pad,hi[1]+pad],[lo[0]-pad,hi[1]+pad]]],'NonZero'));
      const overlap=Math.max(.0005,Math.min(.01,radius*.002));
      const steps=Math.min(128,Math.max(32,Math.ceil(Math.PI/2/Math.max(.01,2*Math.acos(Math.max(-1,1-.001/radius)))))),rings=[{points:section.toPolygons()[0],z:-radius-overlap*2}];
      for(let i=0;i<=steps;i++){
        const angle=Math.PI/2*i/steps,inset=radius*(1-Math.cos(angle));
        const ring=i===0?section:keep(section.offset(-inset,'Miter',2,64));const polygons=ring.toPolygons();
        if(polygons.length!==1||ring.area()<1e-6||polygons[0].length<3)throw Error('Poloměr je příliš velký pro tento obrys.');
        rings.push({points:polygons[0],z:-radius+radius*Math.sin(angle)});
      }
      const data=loftConvexRings(rings);if(data.vertices.length>300000)throw Error('Obrys je pro zaoblení příliš složitý.');
      // Clear a slightly expanded local band before adding the new cap. Exact
      // coincident boolean surfaces can otherwise leave micron-thin old walls
      // at polygonal arcs; those appeared as visible fins on the mesh.
      const tolerance=Math.min(.0001,radius*.0001),rawCap=keep(restore(data)),cap=keep(rawCap.simplify(tolerance)),expanded=keep(section.offset(overlap,'Miter',2,64)),rawBand=keep(expanded.extrude(radius+overlap*2)),band=keep(rawBand.translate([0,0,-radius-overlap])),outside=keep(local.subtract(band)),capInside=keep(cap.intersect(local)),joined=keep(outside.add(capInside)),clipped=keep(joined.simplify(tolerance));
      result=clipped.transform([u[0],u[1],u[2],0,v[0],v[1],v[2],0,n[0],n[1],n[2],0,origin[0],origin[1],origin[2],1]);
      if(result.status()!=='NoError'||result.isEmpty()||solid.volume()-result.volume()<1e-7)throw Error('Obrys se nepodařilo zaoblit. Zkuste menší poloměr.');
      return result;
    }catch(error){result?.delete();throw error;}finally{owned.reverse().forEach(value=>value.delete());}
  }
  function serialize(solid){if(!solid)return null;return meshData(solid);}
  function restore(data){
    if(!data||!Array.isArray(data.vertices)||!Array.isArray(data.triangles)||data.vertices.length>1000000||data.triangles.length>6000000)throw Error('Neplatný nebo příliš velký projekt.');
    if(data.triangles.length%3||data.vertices.some(p=>!Array.isArray(p)||p.length!==3||p.some(x=>!Number.isFinite(x)||Math.abs(x)>1e7))||data.triangles.some(i=>!Number.isInteger(i)||i<0||i>=data.vertices.length))throw Error('Neplatná geometrie projektu.');
    const solid=new Manifold(new Mesh({numProp:3,vertProperties:new Float32Array(data.vertices.flat()),triVerts:new Uint32Array(data.triangles)}));
    if(solid.status()!=='NoError'||solid.isEmpty()){solid.delete();throw Error('Projekt neobsahuje uzavřený model.');}return solid;
  }
  function stl(solid){
    const {vertices:vs,triangles:ts}=meshData(solid), count=ts.length/3;
    const buffer=new ArrayBuffer(84+count*50), view=new DataView(buffer);view.setUint32(80,count,true);
    for(let i=0;i<count;i++){const [a,b,c]=[vs[ts[3*i]],vs[ts[3*i+1]],vs[ts[3*i+2]]];const n=unit(cross(sub(b,a),sub(c,a)));let o=84+i*50;for(const val of [...n,...a,...b,...c]){view.setFloat32(o,val,true);o+=4;}}
    return buffer;
  }
  function unionProfiles(profiles){
    let merged=null;
    try{for(const polygons of profiles){const next=new CrossSection(polygons,'NonZero');if(!merged){merged=next;continue;}try{const result=merged.add(next);merged.delete();merged=result;}finally{next.delete();}}return merged?merged.toPolygons():[];}finally{merged?.delete();}
  }
  function normalizeProfiles(polygons){const section=new CrossSection(polygons,'NonZero');try{return section.toPolygons();}finally{section.delete();}}
  return {Manifold,meshData,planarFace,surfacePatch,selectionSurface,unionProfiles,normalizeProfiles,extrude,serialize,restore,stl,filletPlan,rimFace,fillet,detectCylinder:(solid,indices)=>detectCylinder(meshData(solid),indices)};
}

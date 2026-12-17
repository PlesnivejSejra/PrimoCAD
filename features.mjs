const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,s)=>a.map(x=>x*s);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const l=Math.hypot(...a);return a.map(x=>x/l);};
export function featureEdges(data){
  const {vertices:vs,triangles:ts}=data,normals=[],edges=new Map();
  for(let i=0;i<ts.length/3;i++){const ids=ts.slice(i*3,i*3+3),[a,b,c]=ids.map(j=>vs[j]);normals.push(unit(cross(sub(b,a),sub(c,a))));for(let j=0;j<3;j++){const ids2=[ids[j],ids[(j+1)%3]],key=[...ids2].sort((a,b)=>a-b).join(',');if(!edges.has(key))edges.set(key,{ids:ids2,faces:[]});edges.get(key).faces.push(i);}}
  return [...edges.values()].filter(e=>e.faces.length===2&&dot(normals[e.faces[0]],normals[e.faces[1]])<Math.cos(30*Math.PI/180)).map(e=>({...e,a:vs[e.ids[0]],b:vs[e.ids[1]],normals:e.faces.map(i=>normals[i])}));
}
export function detectCylinder(data,indices){
  const {vertices:vs,triangles:ts}=data,ns=[];const ids=new Set();
  for(const i of indices){const tri=ts.slice(i*3,i*3+3);tri.forEach(id=>ids.add(id));const [a,b,c]=tri.map(j=>vs[j]);ns.push(unit(cross(sub(b,a),sub(c,a))));}
  if(ns.length<8)throw Error('Vybraný povrch není pravidelný válec.');
  const second=ns.find(n=>Math.abs(dot(n,ns[0]))<.9);if(!second)throw Error('Vybraný povrch není válec.');
  let axis=unit(cross(ns[0],second));const major=axis.reduce((best,v,i)=>Math.abs(v)>Math.abs(axis[best])?i:best,0);if(axis[major]<0)axis=mul(axis,-1);
  if(ns.some(n=>Math.abs(dot(n,axis))>.02))throw Error('Obtočení podporuje pravidelný válcový bok, ne obecně zakřivenou plochu.');
  const u=unit(cross(Math.abs(axis[2])<.9?[0,0,1]:[0,1,0],axis)),v=cross(axis,u),points=[...ids].map(id=>vs[id]);
  const mean=points.reduce((a,p)=>add(a,mul(p,1/points.length)),[0,0,0]);
  const xy=points.map(p=>{const q=sub(p,mean);return [dot(q,u),dot(q,v)];}),matrix=Array.from({length:3},()=>[0,0,0,0]);
  for(const [x,y]of xy){const row=[2*x,2*y,1],rhs=x*x+y*y;for(let i=0;i<3;i++){for(let j=0;j<3;j++)matrix[i][j]+=row[i]*row[j];matrix[i][3]+=row[i]*rhs;}}
  for(let i=0;i<3;i++){let best=i;for(let j=i+1;j<3;j++)if(Math.abs(matrix[j][i])>Math.abs(matrix[best][i]))best=j;[matrix[i],matrix[best]]=[matrix[best],matrix[i]];const d=matrix[i][i];if(Math.abs(d)<1e-9)throw Error('Poloměr válce se nepodařilo určit.');for(let k=i;k<4;k++)matrix[i][k]/=d;for(let j=0;j<3;j++)if(j!==i){const f=matrix[j][i];for(let k=i;k<4;k++)matrix[j][k]-=f*matrix[i][k];}}
  const cx=matrix[0][3],cy=matrix[1][3],radius=Math.sqrt(matrix[2][3]+cx*cx+cy*cy),axisPoint=add(mean,add(mul(u,cx),mul(v,cy)));
  const zs=points.map(p=>dot(sub(p,axisPoint),axis)),min=Math.min(...zs),max=Math.max(...zs),center=add(axisPoint,mul(axis,min));
  if(!Number.isFinite(radius)||radius<.01||xy.some(([x,y])=>Math.abs(Math.hypot(x-cx,y-cy)-radius)>Math.max(.02,radius*.001)))throw Error('Povrch není dostatečně pravidelný válec.');
  for(let j=0;j<indices.length;j++){const p=vs[ts[indices[j]*3]],q=sub(p,center),radial=sub(q,mul(axis,dot(q,axis)));if(dot(radial,ns[j])<0)throw Error('Zatím je podporován pouze vnější bok válce.');}
  return {center,axis,u,v,radius,height:max-min};
}
export function cylinderPlane(cylinder,point){
  const q=sub(point,cylinder.center),n=unit(sub(q,mul(cylinder.axis,dot(q,cylinder.axis)))),u=cross(cylinder.axis,n),v=cylinder.axis;
  return {origin:add(cylinder.center,mul(n,cylinder.radius)),u,v,n,cylinder:{...cylinder,n,u}};
}
export function wrapPoint(cylinder,p,depth=0){const angle=p[0]/cylinder.radius,r=cylinder.radius+depth;return add(cylinder.center,add(mul(cylinder.axis,p[1]),add(mul(cylinder.n,r*Math.cos(angle)),mul(cylinder.u,r*Math.sin(angle)))));}
export function straightFilletPlan(data,edges,index,radius){
  const selected=edges[index];if(!selected)throw Error('Nejprve vyberte hranu.');
  if(!Number.isFinite(radius)||radius<=.001)throw Error('Poloměr musí být větší než 0,001 mm.');
  const {a,b,normals:[n1,n2]}=selected,axis=unit(sub(b,a)),cos=dot(n1,n2),angle=Math.acos(Math.max(-1,Math.min(1,cos))),sin=Math.sin(angle);
  if(sin<.01)throw Error('Tuto hranu nelze zaoblit.');
  const third=face=>data.triangles.slice(face*3,face*3+3).map(i=>data.vertices[i]).find(p=>Math.hypot(...cross(sub(p,a),axis))>1e-5);
  if(dot(n2,sub(third(selected.faces[0]),a))>1e-6||dot(n1,sub(third(selected.faces[1]),a))>1e-6)throw Error('Zatím lze zaoblit jen vnější vypuklé hrany.');
  const sameNormals=e=>e.normals.every(n=>[n1,n2].some(m=>dot(n,m)>1-1e-7));
  const matching=edges.map((e,i)=>({e,i})).filter(({e})=>sameNormals(e)&&Math.hypot(...cross(sub(e.a,a),axis))<1e-4&&Math.hypot(...cross(sub(e.b,a),axis))<1e-4);
  let min=0,max=Math.hypot(...sub(b,a));const used=new Set([index]);let grew=true;
  while(grew){grew=false;for(const {e,i}of matching)if(!used.has(i)){const values=[dot(sub(e.a,a),axis),dot(sub(e.b,a),axis)],lo=Math.min(...values),hi=Math.max(...values);if(lo<=max+1e-5&&hi>=min-1e-5){min=Math.min(min,lo);max=Math.max(max,hi);used.add(i);grew=true;}}}
  const q1=mul(sub(mul(n1,cos),n2),1/sin),q2=mul(sub(mul(n2,cos),n1),1/sin),setback=radius*Math.tan(angle/2);
  // Let the preview show overlaps and excessive radii rather than vetoing them.
  const origin=add(a,mul(axis,min)),u=q1,v=cross(axis,u),center=mul(unit(add(n1,n2)),-radius/Math.cos(angle/2)),t1=mul(q1,setback),t2=mul(q2,setback);
  const xy=p=>[dot(p,u),dot(p,v)],c=xy(center),p1=xy(t1),p2=xy(t2);let start=Math.atan2(p1[1]-c[1],p1[0]-c[0]),delta=Math.atan2(p2[1]-c[1],p2[0]-c[0])-start;
  while(delta>Math.PI)delta-=2*Math.PI;while(delta<-Math.PI)delta+=2*Math.PI;
  const segments=Math.min(256,Math.max(16,Math.ceil(Math.abs(delta)/Math.max(.01,2*Math.acos(Math.max(-1,1-.001/radius))))));
  const polygon=[[0,0],...Array.from({length:segments+1},(_,i)=>[c[0]+radius*Math.cos(start+delta*i/segments),c[1]+radius*Math.sin(start+delta*i/segments)])];
  return {plane:{origin,u,v,n:axis},polygons:[polygon],length:max-min,indices:[...used],radius};
}

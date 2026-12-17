// Angle-weighted corner normals, sharing only across shallow edges. Flat caps
// and cut edges stay sharp; a cylindrical side is shaded as one smooth surface.
export function surfaceData(data,creaseDegrees=35){
  const {vertices:vs,triangles:ts}=data,faces=[],incident=vs.map(()=>[]);
  const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  for(let i=0;i<ts.length;i+=3){const ids=ts.slice(i,i+3),p=ids.map(v=>vs[v]),a=sub(p[1],p[0]),b=sub(p[2],p[0]);let n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];const l=Math.hypot(...n);n=n.map(v=>v/(l||1));const f={n,weights:[]};faces.push(f);
    for(let j=0;j<3;j++){const u=sub(p[(j+1)%3],p[j]),v=sub(p[(j+2)%3],p[j]);const weight=Math.acos(Math.max(-1,Math.min(1,dot(u,v)/(Math.hypot(...u)*Math.hypot(...v)||1))));f.weights[j]=weight;incident[ids[j]].push({face:i/3,weight});}
  }
  const positions=new Float32Array(ts.length*3),normals=new Float32Array(ts.length*3),threshold=Math.cos(creaseDegrees*Math.PI/180);
  for(let i=0;i<ts.length;i++){const id=ts[i],face=faces[Math.floor(i/3)],n=[0,0,0];positions.set(vs[id],i*3);for(const other of incident[id])if(dot(face.n,faces[other.face].n)>=threshold)for(let j=0;j<3;j++)n[j]+=faces[other.face].n[j]*other.weight;const l=Math.hypot(...n)||1;normals.set(n.map(x=>x/l),i*3);}
  return {positions,normals};
}

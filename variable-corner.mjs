const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};

// A smooth radius field: constant on each remote cylindrical span and constant
// at the common corner. The collars interpolate those four values with zero
// first derivative at both ends. No equality or available-room preflight.
export function cornerField(radii,extents,profiles=[]){
  const middle=Math.cbrt(radii.reduce((p,r)=>p*r,1));
  return p=>{
    const weights=p.map((x,i)=>smooth((x-extents[i]*.4)/(extents[i]*.4)));
    let r=middle;
    for(let i=0;i<3;i++)r+=(radii[i]-middle)*weights[i]*weights.reduce((n,w,j)=>n*(i===j?1:1-w),1);
    let value=r-Math.hypot(...p.map(x=>Math.max(r-x,0)));
    for(let i=0;i<3;i++){
      const other=[0,1,2].filter(j=>j!==i),profile=profiles[i];
      if(!profile?.length||!other.every(j=>p[j]<radii[i]))continue;
      const xy=other.map(j=>p[j]),circle=radii[i]-Math.hypot(...xy.map(x=>radii[i]-x));
      const polygon=Math.min(...profile.map(plane=>plane.offset-plane.normal[0]*xy[0]-plane.normal[1]*xy[1]));
      value+=(polygon-circle)*weights[i]*weights.reduce((n,w,j)=>n*(i===j?1:1-w),1);
    }
    return value;
  };
}

export function rebuildVariableCorner(Manifold,solid,plan,blend){
  const {u,v}=plan.plane,w=blend.out.map(x=>-x),d=blend.radius;
  const origin=blend.point.map((x,i)=>x+blend.out[i]*d),radii=[...(blend.radii||[d,d]),plan.radius],largest=Math.max(...radii);
  const halfSpan=(plan.length+(plan.startBlend?.radius||0)+(plan.endBlend?.radius||0))/2;
  const extents=[largest*2.5,largest*2.5,Math.max(.01,Math.min(largest*2.5,halfSpan))];
  const third=[];const r=plan.radius,segments=Math.min(96,Math.max(32,Math.ceil(Math.PI/2/(2*Math.acos(Math.max(-1,1-.0005/r))))));
  for(let i=0;i<segments;i++){const a=-Math.PI/2-Math.PI/2*i/segments,b=-Math.PI/2-Math.PI/2*(i+.5)/segments,normal=[Math.cos(b),Math.sin(b)],p=[r+r*Math.cos(a),r+r*Math.sin(a)];third.push({normal,offset:dot(normal,p)});}
  const pad=Math.max(.001,largest*.002),field=cornerField(radii,extents,[...(blend.profiles||[[],[]]),third]),owned=[];
  const keep=x=>{owned.push(x);return x;};
  // One end has a left-handed frame. Reflect its first coordinate in the
  // transform, without changing the physical support axes or radius field.
  const determinant=u[0]*(v[1]*w[2]-v[2]*w[1])-u[1]*(v[0]*w[2]-v[2]*w[0])+u[2]*(v[0]*w[1]-v[1]*w[0]);
  const sign=determinant<0?-1:1,uu=u.map(x=>x*sign),transform=[...uu,0,...v,0,...w,0,...origin,1];
  const toPositive=p=>[p[0]*sign,p[1],p[2]],minimum=[sign<0?-extents[0]-pad:-pad,-pad,-pad],maximum=[sign<0?pad:extents[0]+pad,extents[1]+pad,extents[2]+pad];
  try{
    const mesh=keep(Manifold.levelSet(p=>{const q=toPositive(p);return Math.min(field(q),...q,...q.map((x,i)=>extents[i]+pad-x));},{min:minimum,max:maximum},largest/18,0,largest*.0001));
    const patch=keep(mesh.transform(transform));
    const box=keep(Manifold.cube(extents.map(x=>x+pad))),shifted=keep(box.translate([sign<0?-extents[0]:-pad,-pad,-pad])),region=keep(shifted.transform(transform));
    const outside=keep(solid.subtract(region));
    const joined=keep(outside.add(patch));
    // Remove sub-chord slivers where the implicit mesh meets an older,
    // differently tessellated cylinder. They otherwise draw false hard seams.
    return joined.simplify(largest*.001);
  }finally{owned.forEach(x=>x.delete());}
}

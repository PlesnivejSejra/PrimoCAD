const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,s)=>a.map(x=>x*s),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>mul(a,1/Math.hypot(...a));
const near=(a,b)=>Math.hypot(...sub(a,b))<1e-4;
function median(values){const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)];}

// The last sharp edge of a three-edge corner no longer ends in a quarter
// circle. Its two neighbors have consumed that circle. Recover the third
// support plane and require evidence of BOTH tangent cylinders instead.
function tripleEnd(data,point,out,u,v){
  const candidates=[];
  for(let i=0;i<data.triangles.length;i+=3){
    const [a,b,c]=data.triangles.slice(i,i+3).map(j=>data.vertices[j]),area=cross(sub(b,a),sub(c,a));
    if(Math.hypot(...area)<1e-6||dot(unit(area),out)<.9999999)continue;
    const distances=[a,b,c].map(p=>dot(sub(p,point),out));
    if(Math.max(...distances)-Math.min(...distances)>1e-4)continue;
    const distance=distances[0];
    if(distance>.005&&!candidates.some(r=>Math.abs(r-distance)<.001))candidates.push(distance);
  }
  for(const radius of candidates.sort((a,b)=>a-b)){
    const corner=add(point,mul(out,radius)),basis=[u,v,mul(out,-1)];
    const coordinates=data.vertices.map(p=>{const d=sub(p,corner);return basis.map(axis=>dot(d,axis));});
    const fitCylinder=along=>{
      const across=1-along,values=[];
      for(let i=0;i<data.triangles.length;i+=3){
        const ids=data.triangles.slice(i,i+3),[a,b,c]=ids.map(j=>data.vertices[j]),area=cross(sub(b,a),sub(c,a));
        if(Math.hypot(...area)<1e-8)continue;
        const n=unit(area),nx=dot(n,basis[across]),nz=dot(n,basis[2]);
        if(Math.abs(dot(n,basis[along]))>.002||nx>-.05||nz>-.05)continue;
        for(const id of ids){const p=coordinates[id],x=p[across],z=p[2];if(x<=0||z<=0)continue;
          const r=x+z+Math.sqrt(2*x*z),alignment=((x-r)*nx+(z-r)*nz)/(r*Math.hypot(nx,nz));
          if(r>.005&&alignment>.995&&p[along]>r*1.05&&x<r*.99&&z<r*.99)values.push({r,angle:Math.atan2(nz,nx),normal:[nx,nz],offset:nx*x+nz*z});
        }
      }
      let best=[];
      for(const item of values){const cluster=values.filter(other=>Math.abs(item.r-other.r)<Math.max(.003,item.r*.005));if(cluster.length>best.length)best=cluster;}
      if(best.length<4||Math.max(...best.map(p=>p.angle))-Math.min(...best.map(p=>p.angle))<.5)return null;
      const planes=[],seen=new Set();for(const p of best){const key=p.normal.map(x=>Math.round(x*1e5)).join(',');if(!seen.has(key)){seen.add(key);planes.push({normal:p.normal,offset:p.offset});}}
      return {radius:median(best.map(p=>p.r)),planes};
    };
    const cylinders=[fitCylinder(0),fitCylinder(1)];
    if(cylinders.every(r=>r!==null))return {point,out,axis:'both',radius,radii:cylinders.map(c=>c.radius),profiles:cylinders.map(c=>c.planes),curve:[{h:0,base:0},{h:radius,base:radius}],indices:[],triple:true};
  }
  return null;
}

function traceEnd(edges,straightIndices,point,out,u,v){
  const choices=edges.map((edge,index)=>({edge,index})).filter(({edge,index})=>!straightIndices.includes(index)&&[edge.a,edge.b].some(p=>near(p,point))).map(item=>({...item,next:near(item.edge.a,point)?item.edge.b:item.edge.a}));
  const first=choices.filter(({next})=>{const d=sub(next,point);return dot(d,out)>1e-5&&dot(d,u)>-1e-4&&dot(d,v)>-1e-4&&dot(unit(d),out)>Math.cos(25*Math.PI/180);}).sort((a,b)=>dot(unit(sub(b.next,point)),out)-dot(unit(sub(a.next,point)),out))[0];
  if(!first)return null;
  const visited=new Set(straightIndices),indices=[],samples=[{h:0,x:0,y:0}];let current=point,next=first.next,index=first.index,lastDirection=unit(sub(next,current));
  for(let step=0;step<150;step++){
    if(visited.has(index))break;visited.add(index);indices.push(index);const relative=sub(next,point),sample={h:dot(relative,out),x:dot(relative,u),y:dot(relative,v)};
    if(sample.h<=samples.at(-1).h+1e-7||sample.x<-.001||sample.y<-.001)break;samples.push(sample);
    const nextChoices=edges.map((edge,i)=>({edge,index:i})).filter(item=>!visited.has(item.index)&&[item.edge.a,item.edge.b].some(p=>near(p,next))).map(item=>({...item,next:near(item.edge.a,next)?item.edge.b:item.edge.a})).filter(item=>{
      const direction=sub(item.next,next),relative=sub(item.next,point);return dot(direction,out)>1e-7&&dot(relative,u)>-.001&&dot(relative,v)>-.001&&dot(unit(direction),lastDirection)>Math.cos(25*Math.PI/180);
    }).sort((a,b)=>dot(unit(sub(b.next,next)),lastDirection)-dot(unit(sub(a.next,next)),lastDirection));
    if(!nextChoices.length)break;
    current=next;next=nextChoices[0].next;index=nextChoices[0].index;lastDirection=unit(sub(next,current));
  }
  const maximum={x:Math.max(...samples.map(p=>p.x)),y:Math.max(...samples.map(p=>p.y))},active=['x','y'].filter(key=>maximum[key]>.002);
  if(!active.length||samples.length<4)throw Error('Navazující konec není dostatečně pravidelný oblouk.');
  const radii=active.map(key=>median(samples.filter(p=>p[key]>.001&&p.h>0).map(p=>(p.h*p.h+p[key]*p[key])/(2*p[key])))),radius=median(radii);
  if(!Number.isFinite(radius)||radius<=.001)return null;
  const good=samples.filter(p=>p.h<=radius*1.01&&active.every(key=>Math.abs(Math.hypot(p.h,p[key]-radius)-radius)<Math.max(.003,radius*.005)));
  if(good.length<4||Math.max(...good.map(p=>p.h))<radius*.95)throw Error('Na konci není celý podporovaný čtvrtkruhový přechod.');
  const curve=good.map(p=>({h:Math.max(0,Math.min(radius,p.h)),base:active.reduce((sum,key)=>sum+p[key],0)/active.length}));
  if(curve.at(-1).h<radius-1e-6)curve.push({h:radius,base:radius});else curve[curve.length-1]={h:radius,base:radius};
  return {point,out,axis:active.length===2?'both':active[0],radius,curve,indices};
}

export function localFilletPlan(data,edges,index,radius,straight){
  const selected=edges[index],[n1,n2]=selected.normals;
  if(Math.abs(dot(n1,n2))>.001)throw Error('Lokální rohový přechod zatím vyžaduje hranu mezi kolmými plochami.');
  const u=mul(n1,-1),v=mul(n2,-1),axis=unit(cross(u,v)),oldAxis=straight.plane.n,low=straight.plane.origin,high=add(low,mul(oldAxis,straight.length));
  const origin=dot(axis,oldAxis)>0?low:high,end=add(origin,mul(axis,straight.length));
  let approximate=false;
  const findEnd=(point,out)=>{const triple=tripleEnd(data,point,out,u,v);if(triple)return triple;try{return traceEnd(edges,straight.indices,point,out,u,v);}catch{approximate=true;return null;}};
  const startBlend=findEnd(origin,mul(axis,-1)),endBlend=findEnd(end,axis);
  if(!startBlend&&!endBlend)return null;
  for(const blend of [startBlend,endBlend].filter(Boolean))blend.variable=blend.triple&&(blend.radii||[blend.radius,blend.radius]).some(r=>Math.abs(r-radius)>Math.max(.005,r*.005));
  return {plane:{origin,u,v,n:axis},length:straight.length,startBlend,endBlend,approximate,indices:[...new Set([...straight.indices,...(startBlend?.indices||[]),...(endBlend?.indices||[])])],radius};
}

export function localFilletCutter(plan){
  const {radius:r,length,startBlend,endBlend}=plan,pad=Math.max(.0005,Math.min(.01,r*.002)),segments=Math.min(96,Math.max(32,Math.ceil(Math.PI/2/(2*Math.acos(Math.max(-1,1-.0005/r))))));
  const template=[[-pad,-pad],[r,-pad],...Array.from({length:segments+1},(_,i)=>{const angle=-Math.PI/2-Math.PI/2*i/segments;return [r+r*Math.cos(angle),r+r*Math.sin(angle)];}),[-pad,r]],rings=[];
  function at(blend,h){if(!blend)return null;if(blend.triple)return {axis:'both',base:0,alpha:Math.sqrt(Math.max(0,1-(h/blend.radius)**2))};let j=1;while(j<blend.curve.length&&blend.curve[j].h<h)j++;const a=blend.curve[Math.max(0,j-1)],b=blend.curve[Math.min(j,blend.curve.length-1)],t=b.h>a.h?(h-a.h)/(b.h-a.h):0,base=a.base+(b.base-a.base)*t;return {axis:blend.axis,base,alpha:Math.max(0,1-base/blend.radius)};}
  function ring(z,blend=null,h=0){const field=at(blend,h);rings.push({z,points:template.map(p=>{
    if(!field)return [...p];const q=[...p];
    if(field.axis==='both'){for(let i=0;i<2;i++)if(q[i]>=-1e-9)q[i]=r+(q[i]-r)*field.alpha;}
    else{const i=field.axis==='x'?0:1;if(q[i]>=-1e-9)q[i]=field.base+q[i]*field.alpha;}
    return q;
  })});}
  function stations(blend){const steps=Math.max(24,Math.min(96,Math.ceil(Math.PI/2/(2*Math.acos(Math.max(-1,1-.0005/blend.radius)))))),values=[...blend.curve.map(p=>p.h),...Array.from({length:steps+1},(_,i)=>blend.radius*Math.sin(Math.PI/2*i/steps))].sort((a,b)=>a-b),result=[];for(const value of values)if(!result.length||value-result.at(-1)>1e-6)result.push(value);return result;}
  if(startBlend){ring(-startBlend.radius-pad,startBlend,startBlend.radius);for(const h of stations(startBlend).reverse())ring(-h,startBlend,h);}else ring(-pad);
  ring(length);
  if(endBlend){for(const h of stations(endBlend).slice(1))ring(length+h,endBlend,h);ring(length+endBlend.radius+pad,endBlend,endBlend.radius);}else ring(length+pad);
  const vertices=[],triangles=[],count=template.length;
  for(const item of rings)for(const p of item.points)vertices.push([p[0],p[1],item.z]);
  for(let layer=0;layer<rings.length-1;layer++)for(let i=0;i<count;i++){const a=layer*count+i,b=layer*count+(i+1)%count,c=(layer+1)*count+i,d=(layer+1)*count+(i+1)%count;triangles.push(a,b,c,b,d,c);}
  for(const [layer,reverse]of [[0,true],[rings.length-1,false]])for(let i=1;i<count-1;i++){const a=layer*count,b=a+i,c=a+i+1;triangles.push(a,reverse?c:b,reverse?b:c);}
  // Spherical three-edge ends collapse several arc points to one. Weld only
  // coincident float32 coordinates and drop resulting zero-area triangles.
  const welded=[],map=[],lookup=new Map();
  for(const point of vertices){const p=point.map(Math.fround),key=p.join(',');if(!lookup.has(key)){lookup.set(key,welded.length);welded.push(p);}map.push(lookup.get(key));}
  const tris=[];for(let i=0;i<triangles.length;i+=3){const ids=triangles.slice(i,i+3).map(j=>map[j]);if(new Set(ids).size<3)continue;const [a,b,c]=ids.map(j=>welded[j]);if(Math.hypot(...cross(sub(b,a),sub(c,a)))<1e-12)continue;tris.push(...ids);}
  return {vertices:welded,triangles:tris};
}

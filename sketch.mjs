// Planar straight-line arrangement. Split intersections, remove bridges, then
// walk bounded faces. Each face is selectable independently, including holes.
const EPS=1e-6;
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
export const signedArea=p=>p.reduce((s,a,i)=>s+cross(a,p[(i+1)%p.length]),0)/2;
export function inPolygon(p,poly){let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;}
export function inRegion(p,region){return inPolygon(p,region.polygons[0])&&!region.polygons.slice(1).some(h=>inPolygon(p,h));}
export function interiorPoint(poly){
  const edges=poly.map((a,i)=>({a,b:poly[(i+1)%poly.length]})).sort((a,b)=>Math.hypot(...sub(b.b,b.a))-Math.hypot(...sub(a.b,a.a)));
  for(const {a,b} of edges){const d=sub(b,a),length=Math.hypot(...d);if(!length)continue;for(let offset=Math.min(.001,length/100);offset>1e-12;offset/=10){const p=[(a[0]+b[0])/2-d[1]/length*offset,(a[1]+b[1])/2+d[0]/length*offset];if(inPolygon(p,poly))return p;}}
  return poly[0];
}
export function circlePoints(center,radius,tolerance=.001){
  if(!Number.isFinite(radius)||radius<=0)throw Error('Poloměr musí být kladný.');
  const count=Math.min(8192,Math.max(256,Math.ceil(Math.PI/Math.acos(Math.max(-1,1-tolerance/radius))/4)*4));
  return Array.from({length:count},(_,i)=>[center[0]+radius*Math.cos(2*Math.PI*i/count),center[1]+radius*Math.sin(2*Math.PI*i/count)]);
}
export function simplifyStroke(points,tolerance){
  if(points.length<3)return points.map(p=>[...p]);
  const kept=new Set([0,points.length-1]),stack=[[0,points.length-1]];
  while(stack.length){const [a,b]=stack.pop(),v=sub(points[b],points[a]),l=dot(v,v);let max=tolerance*tolerance,index=-1;
    for(let i=a+1;i<b;i++){const w=sub(points[i],points[a]),t=l?Math.max(0,Math.min(1,dot(w,v)/l)):0;const d=(w[0]-t*v[0])**2+(w[1]-t*v[1])**2;if(d>max){max=d;index=i;}}
    if(index>=0){kept.add(index);stack.push([a,index],[index,b]);}
  }return [...kept].sort((a,b)=>a-b).map(i=>[...points[i]]);
}
export function findRegions(paths){
  const segments=[];
  for(const path of paths){for(let i=0;i<path.points.length-(path.closed?0:1);i++){const a=path.points[i],b=path.points[(i+1)%path.points.length];if(Math.hypot(...sub(b,a))<=EPS)continue;segments.push({a,b,ts:[0,1],minX:Math.min(a[0],b[0]),maxX:Math.max(a[0],b[0]),minY:Math.min(a[1],b[1]),maxY:Math.max(a[1],b[1])});}}
  if(segments.length>20000)throw Error('Skica má příliš mnoho úseček (limit 20 000).');
  segments.sort((a,b)=>a.minX-b.minX);
  for(let i=0;i<segments.length;i++){const a=segments[i],r=sub(a.b,a.a),rr=dot(r,r);
    for(let j=i+1;j<segments.length&&segments[j].minX<=a.maxX+EPS;j++){
      const b=segments[j];if(b.maxY<a.minY-EPS||b.minY>a.maxY+EPS)continue;
      const s=sub(b.b,b.a),q=sub(b.a,a.a),den=cross(r,s),ss=dot(s,s);
      if(Math.abs(den)>1e-12*Math.sqrt(rr*ss)){
        const t=cross(q,s)/den,u=cross(q,r)/den;
        if(t>=-EPS/Math.sqrt(rr)&&t<=1+EPS/Math.sqrt(rr)&&u>=-EPS/Math.sqrt(ss)&&u<=1+EPS/Math.sqrt(ss)){a.ts.push(Math.max(0,Math.min(1,t)));b.ts.push(Math.max(0,Math.min(1,u)));}
      }else if(Math.abs(cross(q,r))<=EPS*Math.sqrt(rr)){
        for(const p of [b.a,b.b]){const t=dot(sub(p,a.a),r)/rr;if(t>=0&&t<=1)a.ts.push(t);}
        for(const p of [a.a,a.b]){const t=dot(sub(p,b.a),s)/ss;if(t>=0&&t<=1)b.ts.push(t);}
      }
    }
  }
  const nodes=[],buckets=new Map(),edges=[],edgeSet=new Set();
  function node(p){const cell=p.map(v=>Math.floor(v/EPS));for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const i of buckets.get([cell[0]+dx,cell[1]+dy].join(','))||[])if(Math.hypot(...sub(nodes[i],p))<=EPS)return i;const i=nodes.length;nodes.push(p);const key=cell.join(',');if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(i);return i;}
  for(const s of segments){s.ts.sort((a,b)=>a-b);const r=sub(s.b,s.a);for(let i=1;i<s.ts.length;i++){const a=node(s.a.map((v,k)=>v+r[k]*s.ts[i-1])),b=node(s.a.map((v,k)=>v+r[k]*s.ts[i]));if(a===b)continue;const key=[a,b].sort((a,b)=>a-b).join(',');if(!edgeSet.has(key)){edgeSet.add(key);edges.push([a,b]);}}}
  const adj=nodes.map(()=>[]);edges.forEach(([a,b],i)=>{adj[a].push({to:b,edge:i});adj[b].push({to:a,edge:i});});
  // Iterative Tarjan traversal: open strokes and bridge edges cannot bound area.
  const tin=nodes.map(()=>-1),low=[],parent=[],parentEdge=[],bridge=new Set();let time=0;
  for(let root=0;root<nodes.length;root++)if(tin[root]<0){const stack=[{v:root,index:0}];tin[root]=low[root]=time++;parentEdge[root]=-1;
    while(stack.length){const f=stack[stack.length-1],v=f.v;if(f.index<adj[v].length){const e=adj[v][f.index++];if(e.edge===parentEdge[v])continue;if(tin[e.to]>=0)low[v]=Math.min(low[v],tin[e.to]);else{parent[e.to]=v;parentEdge[e.to]=e.edge;tin[e.to]=low[e.to]=time++;stack.push({v:e.to,index:0});}}
      else{stack.pop();if(parentEdge[v]>=0){const p=parent[v];low[p]=Math.min(low[p],low[v]);if(low[v]>tin[p])bridge.add(parentEdge[v]);}}}
  }
  const outgoing=adj.map((list,i)=>list.filter(e=>!bridge.has(e.edge)).sort((a,b)=>Math.atan2(nodes[a.to][1]-nodes[i][1],nodes[a.to][0]-nodes[i][0])-Math.atan2(nodes[b.to][1]-nodes[i][1],nodes[b.to][0]-nodes[i][0])));
  const used=new Set(),loops=[];
  for(let a=0;a<nodes.length;a++)for(const first of outgoing[a]){
    if(used.has(a+','+first.to))continue;let from=a,to=first.to;const ids=[];
    for(let guard=0;guard<=edges.length*2;guard++){
      const key=from+','+to;if(used.has(key))break;used.add(key);ids.push(from);
      const list=outgoing[to],reverse=list.findIndex(e=>e.to===from),next=list[(reverse+list.length-1)%list.length];from=to;to=next.to;
    }
    const points=ids.map(i=>nodes[i]),area=signedArea(points);if(area>EPS*EPS)loops.push({points,area});
  }
  // Disconnected nested boundaries become holes in the containing face.
  for(const loop of loops){const sample=interiorPoint(loop.points);let parent=null;for(const candidate of loops)if(candidate.area>loop.area+EPS*EPS&&(!parent||candidate.area<parent.area)&&inPolygon(sample,candidate.points))parent=candidate;loop.parent=parent;}
  return loops.map((loop,id)=>{const holes=loops.filter(l=>l.parent===loop);return {id,polygons:[loop.points,...holes.map(h=>[...h.points].reverse())],area:loop.area-holes.reduce((s,h)=>s+h.area,0)};}).filter(r=>r.area>EPS*EPS);
}

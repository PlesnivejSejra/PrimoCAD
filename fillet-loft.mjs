// A convex planar rim can be rounded as nested offsets of its section. The
// circular radius is in the normal section, including already rounded corners.
// Ring vertex counts may change when an existing corner collapses at the top.
export function loftConvexRings(rings){
  const last=rings.at(-1).points,center=last.reduce((c,p)=>[c[0]+p[0]/last.length,c[1]+p[1]/last.length],[0,0]);
  const vertices=[],triangles=[],ordered=rings.map(ring=>({...ring,points:ring.points.map(p=>({p,angle:(Math.atan2(p[1]-center[1],p[0]-center[0])+2*Math.PI)%(2*Math.PI)})).sort((a,b)=>a.angle-b.angle)}));
  // Match every section on the same rays. A simple angular zipper between
  // different rings can fold long triangles across a flat span at a corner.
  // Include every original vertex angle so no section loses its exact outline.
  const angles=[...ordered.flatMap(ring=>ring.points.map(p=>p.angle)),...Array.from({length:64},(_,i)=>2*Math.PI*i/64)].sort((a,b)=>a-b),stations=[];
  for(const angle of angles)if(!stations.length||angle-stations.at(-1)>1e-6)stations.push(angle);
  if(stations.length>1&&2*Math.PI-stations.at(-1)+stations[0]<1e-6)stations.pop();
  if(stations.length*rings.length>280000)throw Error('Obrys je pro návazné zaoblení příliš složitý.');
  for(const ring of ordered){let next=0;const count=ring.points.length;
    for(const angle of stations){while(next<count&&ring.points[next].angle<angle)next++;
      const a=ring.points[(next+count-1)%count].p,b=ring.points[next%count].p,edge=[b[0]-a[0],b[1]-a[1]],d=[Math.cos(angle),Math.sin(angle)],relative=[a[0]-center[0],a[1]-center[1]],den=d[0]*edge[1]-d[1]*edge[0],radius=(relative[0]*edge[1]-relative[1]*edge[0])/den;
      if(!Number.isFinite(radius)||radius<=0)throw Error('Obrys nelze spolehlivě propojit.');vertices.push([center[0]+d[0]*radius,center[1]+d[1]*radius,ring.z]);
    }
  }
  const count=stations.length;
  for(let layer=0;layer<rings.length-1;layer++)for(let i=0;i<count;i++){const a=layer*count+i,b=layer*count+(i+1)%count,c=(layer+1)*count+i,d=(layer+1)*count+(i+1)%count;triangles.push(a,b,c,b,d,c);}
  for(const [layer,reverse]of [[0,true],[rings.length-1,false]]){const ci=vertices.length;vertices.push([center[0],center[1],rings[layer].z]);for(let i=0;i<count;i++){const a=layer*count+i,b=layer*count+(i+1)%count;triangles.push(ci,reverse?b:a,reverse?a:b);}}
  return {vertices,triangles};
}

export function screenSegmentDistance(point,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;
  const t=length?Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dy)/length)):0;
  const closest=[a[0]+dx*t,a[1]+dy*t];return {distance:Math.hypot(point[0]-closest[0],point[1]-closest[1]),t,closest};
}

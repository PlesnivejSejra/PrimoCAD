import * as THREE from 'three';
import {OrbitControls} from './vendor/OrbitControls.js';
import {createKernel} from './core.mjs';
import {findRegions,inRegion,circlePoints,simplifyStroke,interiorPoint} from './sketch.mjs';
import {surfaceData} from './shading.mjs';
import {bundledFonts,parseFont,textContours,containsInk} from './text.mjs';
import {featureEdges,cylinderPlane,wrapPoint} from './features.mjs';
import {screenSegmentDistance} from './fillet-loft.mjs';

const $=id=>document.getElementById(id), viewport=$('viewport');
const scene=new THREE.Scene();
const camera=new THREE.OrthographicCamera(-90,90,70,-70,.01,200000);
camera.up.set(0,0,1);camera.position.set(100,-140,115);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));viewport.prepend(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement);
controls.enableDamping=true;controls.dampingFactor=.15;controls.target.set(0,0,0);
controls.zoomToCursor=true;controls.minZoom=.001;controls.maxZoom=10000;
controls.mouseButtons={LEFT:null,MIDDLE:THREE.MOUSE.PAN,RIGHT:THREE.MOUSE.ROTATE};
scene.add(new THREE.HemisphereLight(0xffffff,0x7c8b9c,2.6));
const light=new THREE.DirectionalLight(0xffffff,2.8);light.position.set(50,-80,130);scene.add(light);
const fill=new THREE.DirectionalLight(0xffffff,1.2);fill.position.set(-100,50,30);scene.add(fill);
const objects=new THREE.Group(), sketchGroup=new THREE.Group(), highlight=new THREE.Group(), preview=new THREE.Group(), gridGroup=new THREE.Group(),textPreview=new THREE.Group(),edgeHighlight=new THREE.Group();
scene.add(objects,sketchGroup,highlight,preview,gridGroup,textPreview,edgeHighlight);
const raycaster=new THREE.Raycaster(), mouse=new THREE.Vector2();
let kernel, solid=null, modelMesh=null, history=[], historyAt=0, mode='select', selectedFace=null;
const solidPool=new Set();
let edgeMesh=null,edgeItems=[],selectedEdgeIndex=null,textRevision=0,textDraft=null,customFont=null;
const fontCache=new Map();
let plane=basePlane('XY'), profile=null, sketchType='rect', drawing=null, dragging=null, down=null;
let paths=[],regions=[],regionSelection=new Set(),chain=[],stroke=null,draftProfile=null;
const sketchModes=['rect','circle','polyline','freehand','regions'];
let ready=false, dirty=false, previewScheduled=false, projectName='Nový model',pullOperation='add';
const v3=p=>new THREE.Vector3(...p);
function basePlane(name){return name==='XZ'?{origin:[0,0,0],u:[1,0,0],v:[0,0,1],n:[0,-1,0],name}:name==='YZ'?{origin:[0,0,0],u:[0,1,0],v:[0,0,1],n:[1,0,0],name}:{origin:[0,0,0],u:[1,0,0],v:[0,1,0],n:[0,0,1],name};}
function world(p,depth=0){if(plane.cylinder)return v3(wrapPoint(plane.cylinder,p,depth));return v3(plane.origin).addScaledVector(v3(plane.u),p[0]).addScaledVector(v3(plane.v),p[1]).addScaledVector(v3(plane.n),depth);}
function disposeGroup(group){for(const child of [...group.children]){child.traverse(o=>{o.geometry?.dispose();if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();});group.remove(child);}}
function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
function safe(fn){const failed=e=>{console.error(e);status(e.message||'Operace se nepodařila.',true);};return (...args)=>{if(!ready)return;try{const value=fn(...args);return value?.catch?value.catch(failed):value;}catch(e){failed(e);}};}
function geometry(data){const g=new THREE.BufferGeometry(),smooth=surfaceData(data);g.setAttribute('position',new THREE.BufferAttribute(smooth.positions,3));g.setAttribute('normal',new THREE.BufferAttribute(smooth.normals,3));return g;}
function meshFrom(s,material){return new THREE.Mesh(geometry(kernel.meshData(s)),material);}
function drawModel(){
  disposeGroup(objects);modelMesh=null;edgeMesh=null;edgeItems=[];objects.visible=true;
  if(solid){modelMesh=meshFrom(solid,new THREE.MeshStandardMaterial({color:0x9dbfc4,roughness:.52,metalness:.12}));objects.add(modelMesh);
    edgeItems=featureEdges(kernel.meshData(solid));edgeMesh=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(edgeItems.flatMap(e=>[v3(e.a),v3(e.b)])),new THREE.LineBasicMaterial({color:0x436772,transparent:true,opacity:.72}));objects.add(edgeMesh);
    const {min,max}=solid.boundingBox();$('bounds').textContent=max.map((x,i)=>fmt(x-min[i])).join(' × ')+' mm';$('volume').textContent=fmt(solid.volume())+' mm³';$('triangles').textContent=solid.numTri().toLocaleString('cs-CZ');
  }else{$('bounds').textContent='—';$('volume').textContent='—';$('triangles').textContent='0';}
  $('bodyItem').innerHTML=solid?'◆ <span>Těleso · 1 model</span>':'◇ <span>Prázdný model</span>';
  $('empty').hidden=!!solid||!!profile||mode!=='select';
  $('export').disabled=!solid;$('save').disabled=!solid&&!paths.length&&chain.length<2;updateHistoryButtons();
}
function fmt(n){return n.toLocaleString('cs-CZ',{maximumFractionDigits:2});}
function updateGrid(){
  disposeGroup(gridGroup);if(plane.cylinder){$('planeLabel').textContent='Válcový povrch · R '+fmt(plane.cylinder.radius)+' mm';return;}const step=Number($('gridStep').value);if(!Number.isFinite(step)||step<.01||step>100)return;
  const extent=Math.max(step*10,100), spacing=Math.max(step,extent/100);const points=[];
  for(let i=-Math.floor(extent/spacing);i<=Math.floor(extent/spacing);i++){const x=i*spacing;points.push(world([x,-extent]),world([x,extent]),world([-extent,x]),world([extent,x]));}
  const geo=new THREE.BufferGeometry().setFromPoints(points);gridGroup.add(new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:0x93a9b9,transparent:true,opacity:.16,depthWrite:false})));
  for(const [vec,color] of [[plane.u,0xc87d78],[plane.v,0x67a58d]])gridGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([v3(plane.origin).addScaledVector(v3(vec),-extent),v3(plane.origin).addScaledVector(v3(vec),extent)]),new THREE.LineBasicMaterial({color,transparent:true,opacity:.5})));
  $('planeLabel').textContent=plane.name?'Rovina '+plane.name:'Vybraná plocha';
  document.querySelectorAll('[data-plane]').forEach(b=>b.classList.toggle('active',b.dataset.plane===plane.name));
}
function outline(polygons,group,color=0x10866b,depth=.03){
  for(const poly of polygons){if(poly.length<2)continue;const points=[...poly,poly[0]].map(p=>world(p,depth));group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color,depthTest:!!plane.cylinder,transparent:true,opacity:1})));}
}
function fillRegion(region,selected){
  const loops=region.polygons.map(p=>p.map(v=>new THREE.Vector2(...v))),vertices=loops.flat();
  const triangles=THREE.ShapeUtils.triangulateShape(loops[0],loops.slice(1)),points=[];
  for(const tri of triangles)for(const i of tri)points.push(world(vertices[i].toArray(),.045));
  const g=new THREE.BufferGeometry().setFromPoints(points),m=new THREE.MeshBasicMaterial({color:selected?0x159b78:0x7897bc,transparent:true,opacity:selected?.33:.12,side:THREE.DoubleSide,depthTest:!!plane.cylinder,depthWrite:false});
  const mesh=new THREE.Mesh(g,m);mesh.renderOrder=2;sketchGroup.add(mesh);
}
function openLine(points,color=0x10866b){if(points.length<2)return;const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points.map(p=>world(p,.06))),new THREE.LineBasicMaterial({color,depthTest:false}));line.renderOrder=3;sketchGroup.add(line);}
function drawSketch(){
  disposeGroup(sketchGroup);
  for(const region of regions)fillRegion(region,regionSelection.has(region.id));
  for(const path of paths){if(path.closed)outline([path.points],sketchGroup,0x69869b,.055);else openLine(path.points,0x69869b);}
  if(draftProfile)outline(draftProfile,sketchGroup);if(chain.length)openLine(chain);if(stroke)openLine(stroke);
  if(chain.length){const g=new THREE.BufferGeometry().setFromPoints(chain.map(p=>world(p,.07)));sketchGroup.add(new THREE.Points(g,new THREE.PointsMaterial({color:0x14a47b,size:8,sizeAttenuation:false,depthTest:false})));}
  if(!paths.length&&profile)outline(profile,sketchGroup);
  $('empty').hidden=!!solid||!!paths.length||!!draftProfile||mode!=='select';
  $('save').disabled=!solid&&!paths.length&&chain.length<2;
  $('regionCount').textContent=regions.length+' oblastí · vybráno '+regionSelection.size;
  updateHistoryButtons();
  $('regionList').replaceChildren();
  for(const region of regions){const label=document.createElement('label');label.className='region-choice';const input=document.createElement('input');input.type='checkbox';input.checked=regionSelection.has(region.id);input.onchange=safe(()=>toggleRegion(region.id));label.append(input,document.createTextNode('Oblast '+(region.id+1)+' · '+fmt(region.area)+' mm²'));$('regionList').append(label);}
}
function selectedProfile(){profile=kernel.unionProfiles(regions.filter(r=>regionSelection.has(r.id)).map(r=>r.polygons));if(!profile.length)profile=null;}
function rebuildRegions(){regions=findRegions(chain.length>=2?[...paths,{points:chain,closed:false}]:paths);regionSelection=new Set(regions.length===1?[regions[0].id]:[]);selectedProfile();drawSketch();}
function toggleRegion(id){if(regionSelection.has(id))regionSelection.delete(id);else regionSelection.add(id);selectedProfile();drawSketch();if(mode==='pull')updatePreview();}
function addPath(points,closed,before=captureState(),selection=null){if(points.length<2)return;const next=[...paths,{points:points.map(p=>[...p]),closed}];findRegions(next);paths=next;draftProfile=null;rebuildRegions();if(selection){regionSelection=new Set(selection.filter(id=>regions.some(r=>r.id===id)));selectedProfile();drawSketch();}recordStep(closed?'Nakreslit uzavřený tvar':'Dokončit čáru',before);status(regions.length?regions.length+' uzavřených oblastí. Vyberte oblast a klikněte na Vytáhnout.':'Čára přidána. Otevřená hranice se nevyplňuje.');}
function finishDraft(){drawing=null;if(!draftProfile)return;const polygons=draftProfile;draftProfile=null;addPath(polygons[0],true);}
function finishChain(close=false){if(chain.length<2)return;if(close&&chain.length<3)throw Error('Uzavřený tvar potřebuje nejméně tři body.');const before=captureState(),points=chain;chain=[];addPath(points,close,before,close?null:before.selection);}
function finishDrawing(){
  if(drawing)finishDraft();
  if(chain.length>=2)finishChain(false);
  else if(chain.length){const before=captureState();chain=[];rebuildRegions();recordStep('Ukončit čáru',before);}
}
function showFace(){disposeGroup(highlight);if(!selectedFace||!solid)return;
  const data=kernel.meshData(solid), verts=[];for(const i of selectedFace.indices)for(let j=0;j<3;j++)verts.push(...data.vertices[data.triangles[i*3+j]]);
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  highlight.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0x23a98c,transparent:true,opacity:.25,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})));
  if(selectedFace.polygons)outline(selectedFace.polygons,highlight,0x13977a);
}
function clearTransient(){profile=null;drawing=null;dragging=null;selectedFace=null;paths=[];regions=[];regionSelection.clear();chain=[];stroke=null;draftProfile=null;selectedEdgeIndex=null;textDraft=null;textRevision++;objects.visible=true;disposeGroup(textPreview);disposeGroup(edgeHighlight);disposeGroup(sketchGroup);disposeGroup(highlight);disposeGroup(preview);drawSketch();}
function setMode(next,{finish=true,keepView=false}={}){
  if(next==='fillet'&&!solid){status('Nejprve vytvořte těleso.',true);return;}
  if(next==='text'&&selectedFace?.curved&&!plane.cylinder){const cylinder=kernel.detectCylinder(solid,selectedFace.indices);plane=cylinderPlane(cylinder,selectedFace.point);$('textY').value=Math.max(0,(cylinder.height-Number($('textHeight').value))/2).toFixed(2);$('textAlign').value='center';updateGrid();}
  if((selectedFace?.curved||plane.cylinder)&&sketchModes.includes(next)&&next!=='regions'){status('Na válcovém boku zatím podporujeme Text. Pro běžné kreslení vyberte rovné čelo nebo základní rovinu.',true);return;}
  if(finish&&next!==mode)finishDrawing();
  if(next==='pull'&&!profile&&(!selectedFace||paths.length)){
    if(regions.length){setMode('regions',{finish:false,keepView});status('Vyberte oblast kliknutím do výplně nebo v seznamu vpravo, potom zvolte Vytáhnout.');}
    else status('Nejprve nakreslete uzavřený profil nebo vyberte rovnou plochu.',true);
    return;
  }
  if(next==='pull'&&selectedFace?.curved&&!plane.cylinder){status('Pro tento zakřivený povrch není vysunutí dostupné.',true);return;}
  mode=next;objects.visible=true;disposeGroup(preview);disposeGroup(textPreview);disposeGroup(edgeHighlight);textRevision++;
  for(const id of ['select','rect','circle','polyline','freehand','text','fillet','regions','pull','orbit'])$(id).classList.toggle('active',id===mode);
  controls.mouseButtons.LEFT=mode==='orbit'?THREE.MOUSE.ROTATE:null;
  controls.enableRotate=!sketchModes.includes(mode);
  controls.mouseButtons.RIGHT=controls.enableRotate?THREE.MOUSE.ROTATE:THREE.MOUSE.PAN;
  $('sketchPanel').hidden=!['rect','circle'].includes(mode);$('pullPanel').hidden=mode!=='pull';$('manualPanel').hidden=!['polyline','freehand'].includes(mode);
  $('textPanel').hidden=mode!=='text';$('filletPanel').hidden=mode!=='fillet';
  const titles={select:'Vybrat plochu',rect:'Obdélník',circle:'Kruh',polyline:'Lomená čára',freehand:'Volná ruka',regions:'Vybrat oblasti',pull:'Vytáhnout',orbit:'Otáčet pohled'};
  const descriptions={select:'Klikněte na rovnou plochu objektu. Na ní můžete kreslit nebo ji přímo vytáhnout.',rect:'Kreslete přímo na pracovní rovinu nebo na vybranou plochu.',circle:'Klikněte na střed a určete poloměr tažením nebo druhým kliknutím.',pull:'Náhled ukazuje přidaný nebo odebraný materiál. Změnu dokončíte potvrzením.',orbit:'Táhněte levým tlačítkem a natočte si model. Kreslení zvolíte tlačítkem nahoře.'};
  Object.assign(descriptions,{polyline:'Klikáním kreslete navazující úsečky. Kliknutím na první bod nebo tlačítkem Uzavřít tvar vytvoříte uzavřenou hranici.',freehand:'Držte levé tlačítko a kreslete. Přibližte konec k začátku pro uzavření, nebo použijte Uzavřít poslední tah.',regions:'Všechny uzavřené oblasti jsou vyplněné. Kliknutím přepínáte výběr; zelené oblasti se vytáhnou. Modré zůstanou stranou.'});
  Object.assign(titles,{text:'Text',fillet:'Zaoblit hranu'});Object.assign(descriptions,{text:plane.cylinder?'Text se obtočí po skutečném obvodu válce. Vložte jej do skici, pak vytáhněte nebo vyryjte.':'Vektorový text vytvoří plochy písmen včetně otvorů. Kliknutím na rovinu nastavíte polohu.',fillet:'Vyberte hranu a poloměr. Rozpoznané pravouhlé konce se lokálně propojí se stávajícím zaoblením. Celý obrys plochy je volitelný samostatný rozsah.'});
  $('toolTitle').textContent=titles[mode];$('toolDescription').textContent=descriptions[mode];
  $('hint').textContent={select:'Vyberte plochu, nebo začněte kreslit na mřížku.',rect:'Táhněte mezi rohy obdélníku · přesné rozměry jsou vpravo',circle:'Táhněte od středu k obvodu · přesný průměr je vpravo',pull:'Táhněte pro změnu vysunutí · potvrďte zeleným tlačítkem',orbit:'Tažením levého tlačítka otáčejte modelem'}[mode];
  if(mode==='polyline')$('hint').textContent='Klikáním kreslete úsečky · začátek a konec se přichytávají';
  if(mode==='freehand')$('hint').textContent='Kreslete tažením · pro uzavření skončete u počátečního bodu';
  if(mode==='regions')$('hint').textContent='Klikněte do oblastí, které chcete vytáhnout · zelená = vybráno';
  if(mode==='text'){$('hint').textContent='Text → Vložit do skici → Vytáhnout · Ubrat = rytí';if(!keepView&&!plane.cylinder)orientNormal();refreshText().catch(e=>status(e.message,true));}
  if(mode==='fillet'){$('hint').textContent='Vyberte přímou vnější hranu · poloměr a potvrzení jsou vpravo';refreshFillet();}
  if(mode==='rect'||mode==='circle'){
    sketchType=mode;$('widthLabel').firstChild.textContent=mode==='circle'?'Průměr ':'Šířka ';$('heightLabel').hidden=mode==='circle';
    if(!keepView)orientNormal();
  }
  if(!keepView&&!plane.cylinder&&['polyline','freehand','regions'].includes(mode))orientNormal();
  if(mode==='pull'){
    if(!profile){profile=selectedFace.polygons.map(p=>p.map(q=>[...q]));drawSketch();}
    if(!keepView)viewDirection(v3(plane.n).multiplyScalar(1.7).addScaledVector(v3(plane.u),1).addScaledVector(v3(plane.v),-.8),world(profileCenter()));
    updatePreview();
  }
  $('empty').hidden=!!solid||!!profile||mode!=='select';
  renderer.domElement.style.cursor=sketchModes.includes(mode)?'crosshair':mode==='pull'?'ns-resize':mode==='orbit'?'grab':'default';
  status(titles[mode]+' · všechny rozměry v mm');
}
function profileCenter(){if(!profile)return [0,0];const ps=profile.flat();return [0,1].map(i=>ps.reduce((a,p)=>a+p[i],0)/ps.length);}
function orientNormal(){if(camera.getWorldDirection(new THREE.Vector3()).dot(v3(plane.n))<-1+1e-8)return;const center=profile?world(profileCenter()):selectedFace?.polygons?world(selectedFace.polygons[0].reduce((a,p)=>[a[0]+p[0]/selectedFace.polygons[0].length,a[1]+p[1]/selectedFace.polygons[0].length],[0,0])):v3(plane.origin);viewDirection(v3(plane.n),center,v3(plane.v));}
function viewDirection(direction,target=controls.target.clone(),up=new THREE.Vector3(0,0,1)){
  if(Math.abs(direction.clone().normalize().dot(up))>.999)up=new THREE.Vector3(0,1,0);
  camera.up.copy(up);controls.target.copy(target);camera.position.copy(target).add(direction.normalize().multiplyScalar(300));camera.lookAt(target);controls.update();
}
function fit(){if(!solid){camera.zoom=1;camera.updateProjectionMatrix();controls.target.set(0,0,0);return;}
  const box=new THREE.Box3().setFromObject(modelMesh),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
  const dir=camera.position.clone().sub(controls.target).normalize();controls.target.copy(center);camera.position.copy(center).addScaledVector(dir,Math.max(size.length()*3,100));camera.zoom=Math.min((camera.right-camera.left),(camera.top-camera.bottom))/Math.max(size.length()*1.3,1);camera.updateProjectionMatrix();controls.update();
}
function positionRay(event){const r=renderer.domElement.getBoundingClientRect();mouse.set((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1);raycaster.setFromCamera(mouse,camera);}
function snapTolerance(){return (camera.top-camera.bottom)/camera.zoom/viewport.clientHeight*9;}
function localPoint(event,snap=true){positionRay(event);const hit=new THREE.Vector3();if(!raycaster.ray.intersectPlane(new THREE.Plane(v3(plane.n),-v3(plane.n).dot(v3(plane.origin))),hit))return null;const p=hit.sub(v3(plane.origin));let xy=[p.dot(v3(plane.u)),p.dot(v3(plane.v))];if(!snap)return xy;
  if($('endpointSnap').checked){const tolerance=snapTolerance();let closest=null,best=tolerance;
    for(const point of [...paths.flatMap(p=>p.points),...chain,...(stroke?.length?[stroke[0]]:[])]){const distance=Math.hypot(point[0]-xy[0],point[1]-xy[1]);if(distance<best){best=distance;closest=point;}}
    if(closest)return [...closest];
    for(const path of paths)for(let i=0;i<path.points.length-(path.closed?0:1);i++){const a=path.points[i],b=path.points[(i+1)%path.points.length],dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;if(!length)continue;const t=Math.max(0,Math.min(1,((xy[0]-a[0])*dx+(xy[1]-a[1])*dy)/length)),point=[a[0]+t*dx,a[1]+t*dy],distance=Math.hypot(point[0]-xy[0],point[1]-xy[1]);if(distance<best){best=distance;closest=point;}}
    if(closest)return closest;
  }
  if($('snap').checked){const step=Number($('gridStep').value)||1;xy=xy.map(x=>Math.round(x/step)*step);}return xy;
}
function textPoint(event){
  if(!plane.cylinder)return localPoint(event);
  positionRay(event);const hit=modelMesh&&raycaster.intersectObject(modelMesh)[0];if(!hit)return null;
  const cylinder=plane.cylinder,q=hit.point.clone().sub(v3(cylinder.center)),height=q.dot(v3(cylinder.axis)),radial=q.clone().addScaledVector(v3(cylinder.axis),-height);
  if(Math.abs(radial.length()-cylinder.radius)>Math.max(.05,cylinder.radius*.002))return null;
  return [Math.atan2(radial.dot(v3(cylinder.u)),radial.dot(v3(cylinder.n)))*cylinder.radius,height];
}
function pickFeatureEdge(event){
  const bounds=renderer.domElement.getBoundingClientRect(),point=[event.clientX-bounds.left,event.clientY-bounds.top],candidates=[];
  const screen=p=>{const q=v3(p).project(camera);return [(q.x+1)*bounds.width/2,(1-q.y)*bounds.height/2,q.z];};
  for(let index=0;index<edgeItems.length;index++){const e=edgeItems[index],a=screen(e.a),b=screen(e.b);if(a[2]<-1&&b[2]<-1||a[2]>1&&b[2]>1)continue;
    const closest=screenSegmentDistance(point,a,b);if(closest.distance>10)continue;const world=v3(e.a).lerp(v3(e.b),closest.t);candidates.push({...closest,index,world,depth:world.clone().sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3()))});}
  candidates.sort((a,b)=>Math.abs(a.distance-b.distance)>.5?a.distance-b.distance:a.depth-b.depth);
  for(const candidate of candidates){positionRay({clientX:bounds.left+candidate.closest[0],clientY:bounds.top+candidate.closest[1]});const hit=raycaster.intersectObject(modelMesh)[0],depth=raycaster.ray.origin.distanceTo(candidate.world),tolerance=snapTolerance()/9;
    if(!hit||depth<=hit.distance+tolerance)return candidate.index;
  }return null;
}
function setProfile(a,b){
  if(sketchType==='circle'){const r=Math.hypot(b[0]-a[0],b[1]-a[1]);draftProfile=r>0?[circlePoints(a,r,Number($('curveTolerance').value))]:null;$('sx').value=a[0];$('sy').value=a[1];$('sw').value=(r*2).toFixed(3);}
  else{const x=Math.min(a[0],b[0]),y=Math.min(a[1],b[1]),w=Math.abs(a[0]-b[0]),h=Math.abs(a[1]-b[1]);draftProfile=w>0&&h>0?[[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]]:null;$('sx').value=x;$('sy').value=y;$('sw').value=w.toFixed(3);$('sh').value=h.toFixed(3);}
  drawSketch();
}
function numericProfile(){const [x,y,w,h]=['sx','sy','sw','sh'].map(id=>Number($(id).value));if(![x,y,w,h].every(Number.isFinite)||w<=0||(sketchType==='rect'&&h<=0)||Math.max(Math.abs(x),Math.abs(y),w,h)>100000)throw Error('Zadejte platnou polohu a kladné rozměry do 100 000 mm.');
  setProfile([x,y],sketchType==='circle'?[x+w/2,y]:[x+w,y+h]);drawing=null;finishDraft();
}
function updatePreview(){
  if(previewScheduled)return;previewScheduled=true;
  requestAnimationFrame(()=>{previewScheduled=false;disposeGroup(preview);if(mode!=='pull'||!profile)return;
    const distance=Number($('distance').value),adding=pullOperation==='add';$('add').classList.toggle('active',adding);$('cut').classList.toggle('active',!adding);
    let temp;try{temp=kernel.extrude(null,plane,profile,distance,'add');preview.add(meshFrom(temp,new THREE.MeshBasicMaterial({color:adding?0x17b791:0xe37457,transparent:true,opacity:.3,depthWrite:false,side:THREE.DoubleSide})));outline(profile,preview,adding?0x149b7f:0xd45b42,distance);
      const center=world(profileCenter()),arrow=new THREE.ArrowHelper(v3(plane.n).multiplyScalar(Math.sign(distance)),center,Math.max(Math.abs(distance),1),adding?0x149b7f:0xd45b42,Math.min(4,Math.abs(distance)/3),1.5);preview.add(arrow);
    }catch(e){status(e.message,true);}finally{temp?.delete();}
  });
}
async function currentFont(){
  const key=$('textFont').value;
  if(key==='custom'){if(!customFont)throw Error('Nejprve načtěte soubor fontu.');return customFont;}
  if(!bundledFonts.some(f=>f.file===key))throw Error('Vyberte platný font.');
  if(!fontCache.has(key))fontCache.set(key,fetch('./vendor/fonts/'+key).then(async r=>{if(!r.ok)throw Error('Font se nepodařilo načíst.');return parseFont(await r.arrayBuffer());}).catch(e=>{fontCache.delete(key);throw e;}));
  return fontCache.get(key);
}
async function buildText(){
  const font=await currentFont(),data=textContours(font,$('textValue').value,{height:Number($('textHeight').value),x:Number($('textX').value),y:Number($('textY').value),align:$('textAlign').value});
  let polygons=kernel.normalizeProfiles(data.contours);
  if(plane.cylinder){const step=Math.sqrt(8*plane.cylinder.radius*.002);polygons=polygons.map(poly=>poly.flatMap((p,i)=>{const q=poly[(i+1)%poly.length],count=Math.max(1,Math.ceil(Math.abs(q[0]-p[0])/step));return Array.from({length:count},(_,j)=>p.map((v,k)=>v+(q[k]-v)*j/count));}));}
  return {...data,polygons};
}
async function refreshText(){
  const revision=++textRevision;disposeGroup(textPreview);textDraft=null;
  if(mode!=='text')return;
  const data=await buildText();if(mode!=='text'||revision!==textRevision)return;
  let temp;try{temp=kernel.extrude(null,plane,data.polygons,.08);textPreview.add(meshFrom(temp,new THREE.MeshBasicMaterial({color:0x18a77c,transparent:true,opacity:.65,side:THREE.DoubleSide,depthTest:false,depthWrite:false})));textDraft=data;$('textInfo').textContent=fmt(data.width)+' × '+fmt(data.height)+' mm'+(plane.cylinder?' · obtočeno po válci':'');status('Náhled textu připraven. Klikněte na Vložit text do skici.');}finally{temp?.delete();}
}
async function insertText(){
  const targetPlane=plane,revision=textRevision,data=await buildText();
  if(mode!=='text'||plane!==targetPlane||revision!==textRevision){status('Vložení textu zrušeno, protože se mezitím změnila skica nebo nastavení.');return;}
  const before=captureState();
  const next=[...paths,...data.polygons.map(points=>({points,closed:true}))];
  if(next.length>1000)throw Error('Skica obsahuje příliš mnoho obrysů. Zkraťte text.');
  findRegions(next);paths=next;rebuildRegions();regionSelection=new Set(regions.filter(region=>containsInk(interiorPoint(region.polygons[0]),data.polygons)).map(region=>region.id));selectedProfile();drawSketch();
  setMode('regions',{keepView:true});recordStep('Vložit text',before);status('Text vložen. Vybrané plochy písmen můžete vytáhnout; pro rytí zvolte Ubrat a směr do materiálu.');
}
function refreshFillet(){
  disposeGroup(preview);disposeGroup(edgeHighlight);objects.visible=true;$('filletApply').disabled=true;
  if(mode!=='fillet'||selectedEdgeIndex===null){$('filletInfo').textContent='Vyberte přímou vnější hranu tělesa.';return;}
  const radius=Number($('filletRadius').value),scope=$('filletScope').value,side=Number($('filletSide').value)||0;let result;
  $('filletSideLabel').hidden=scope!=='rim';
  const edge=edgeItems[selectedEdgeIndex];if(edge)edgeHighlight.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([v3(edge.a),v3(edge.b)]),new THREE.LineBasicMaterial({color:0xeaac27,depthTest:false})));
  try{
    const plan=scope==='rim'?kernel.rimFace(solid,selectedEdgeIndex,side):kernel.filletPlan(solid,selectedEdgeIndex,radius),indices=scope==='rim'?plan.edgeIndices:plan.indices,points=indices.flatMap(i=>[v3(edgeItems[i].a),v3(edgeItems[i].b)]);
    disposeGroup(edgeHighlight);
    edgeHighlight.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:0xeaac27,depthTest:false})));
    result=kernel.fillet(solid,selectedEdgeIndex,radius,scope,side);preview.add(meshFrom(result,new THREE.MeshStandardMaterial({color:0x9dbfc4,roughness:.5,metalness:.1})));objects.visible=false;
    $('filletInfo').textContent='Náhled · '+(scope==='rim'?'celý obrys plochy · ':plan.local?[plan.local.startBlend,plan.local.endBlend].some(e=>e?.variable)?'prostorový přechod různých poloměrů · ':[plan.local.startBlend,plan.local.endBlend].some(e=>e?.triple)?'společný roh tří hran · ':'lokální rohový přechod · ':'')+'poloměr '+fmt(radius)+' mm';$('filletApply').disabled=false;
    status('Náhled zaoblení · R '+fmt(radius)+' mm. Potvrďte tlačítkem vpravo.');
  }catch(error){$('filletInfo').textContent=error.message;status(error.message,true);}finally{result?.delete();}
}
function captureState(){return {solid,plane:structuredClone(plane),paths:structuredClone(paths),chain:structuredClone(chain),selection:[...regionSelection],face:selectedFace?structuredClone(selectedFace):null,edgeIndex:selectedEdgeIndex,mode,sketchType,distance:$('distance').value,pullOperation};}
function updateHistoryButtons(){
  const back=historyAt>0,forward=historyAt<history.length-1;
  $('undo').disabled=!back;$('sketchUndo').disabled=!back;$('redo').disabled=!forward;
  $('undo').title=back?'Zpět: '+history[historyAt].label:'Zpět';
  $('redo').title=forward?'Vpřed: '+history[historyAt+1].label:'Vpřed';
}
function releaseUnusedSolids(){const used=new Set(history.map(state=>state.solid));used.add(solid);for(const s of solidPool)if(!used.has(s)){s.delete();solidPool.delete(s);}}
function recordStep(label,before){
  if(before)history[historyAt]={...before,label:history[historyAt]?.label};
  history.splice(historyAt+1);history.push({...captureState(),label});historyAt=history.length-1;
  if(solid)solidPool.add(solid);
  if(history.length>101){history.shift();historyAt--;}
  releaseUnusedSolids();dirty=true;updateHistoryButtons();persist();
}
function setHistoryBaseline(){history=[captureState()];historyAt=0;releaseUnusedSolids();updateHistoryButtons();}
function travelHistory(delta){
  if(delta<0&&(drawing||stroke)){drawing=null;stroke=null;draftProfile=null;drawSketch();status('Rozpracovaný tah zrušen.');return;}
  const at=historyAt+delta;if(at<0||at>=history.length)return;
  const label=delta<0?history[historyAt].label:history[at].label,state=history[at];historyAt=at;
  solid=state.solid;clearTransient();plane=structuredClone(state.plane);paths=structuredClone(state.paths);chain=structuredClone(state.chain);selectedFace=state.face?structuredClone(state.face):null;
  sketchType=state.sketchType;$('distance').value=state.distance;pullOperation=state.pullOperation||'add';
  rebuildRegions();regionSelection=new Set(state.selection.filter(id=>regions.some(r=>r.id===id)));selectedProfile();
  updateGrid();drawModel();selectedEdgeIndex=state.edgeIndex??null;showFace();drawSketch();
  let restoredMode=chain.length?'polyline':state.mode;
  if(restoredMode==='fillet')restoredMode='select';
  if(restoredMode==='pull'&&!profile&&!selectedFace)restoredMode=paths.length?'regions':'select';
  setMode(restoredMode,{finish:false,keepView:true});dirty=true;persist();updateHistoryButtons();status((delta<0?'Zpět: ':'Vpřed: ')+(label||'úprava'));
}
function commit(next,message,keepSketch=false){
  const before=captureState(),oldPaths=paths,oldPlane=plane;
  solidPool.add(next);
  solid=next;dirty=true;clearTransient();drawModel();setMode('select',{keepView:true});
  if(keepSketch&&oldPaths.length){paths=oldPaths;plane=oldPlane;rebuildRegions();regionSelection.clear();selectedProfile();drawSketch();setMode('regions',{keepView:true});}
  recordStep(message,before);status(message);
}
function projectData(){const savedPaths=chain.length>=2?[...paths,{points:chain,closed:false}]:paths;return {format:'primocad',version:1,name:projectName,units:'mm',mesh:kernel.serialize(solid),sketch:savedPaths.length?{plane:{origin:plane.origin,u:plane.u,v:plane.v,n:plane.n,name:plane.name,cylinder:plane.cylinder},paths:savedPaths}:null};}
function persist(){try{if(solid||paths.length||chain.length>=2)localStorage.setItem('primocad.autosave',JSON.stringify(projectData()));else localStorage.removeItem('primocad.autosave');}catch{status('Model je v paměti. Automatické uložení není dostupné; použijte Uložit projekt.',true);}}
function reset(next=null,name='Nový model'){for(const s of solidPool)if(s!==next)s.delete();solidPool.clear();if(next)solidPool.add(next);solid=next;projectName=name;pullOperation='add';$('docTitle').textContent=name;clearTransient();plane=basePlane('XY');updateGrid();setMode('select');setHistoryBaseline();drawModel();fit();}
function download(data,name,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function checkDiscard(){return !dirty||confirm('Zahodit neuložené změny aktuálního modelu?');}
function parseProject(text){
  const data=JSON.parse(text);if(data.format!=='primocad'||data.version!==1)throw Error('Tento soubor není projektem PřímoCAD verze 1.');
  let sketch=null;
  if(data.sketch){const {plane:p,paths:ps}=data.sketch;const finite=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e7);
    if(!p||!['origin','u','v','n'].every(key=>finite(p[key],3))||!Array.isArray(ps)||ps.length>1000||ps.reduce((n,path)=>n+(path.points?.length||0),0)>20000||ps.some(path=>!Array.isArray(path.points)||path.points.length<2||path.points.some(a=>!finite(a,2))))throw Error('Neplatná skica v projektu.');
    const u=v3(p.u),v=v3(p.v),n=v3(p.n);if([u,v,n].some(a=>Math.abs(a.length()-1)>1e-5)||u.clone().cross(v).distanceTo(n)>1e-5)throw Error('Neplatná pracovní rovina.');
    sketch={plane:{origin:p.origin,u:p.u,v:p.v,n:p.n,name:['XY','XZ','YZ'].includes(p.name)?p.name:undefined},paths:ps.map(path=>({points:path.points,closed:!!path.closed}))};findRegions(sketch.paths);
    if(p.cylinder){const c=p.cylinder;if(!['center','axis','u','v','n'].every(key=>finite(c[key],3))||!Number.isFinite(c.radius)||c.radius<=.01||c.radius>1e6||!Number.isFinite(c.height)||c.height<=0||c.height>1e7||v3(c.axis).distanceTo(v)>1e-5||v3(c.u).distanceTo(u)>1e-5||v3(c.n).distanceTo(n)>1e-5||v3(c.center).addScaledVector(n,c.radius).distanceTo(v3(p.origin))>.001)throw Error('Neplatná válcová skica v projektu.');sketch.plane.cylinder=structuredClone(c);}
  }
  if(!data.mesh&&!sketch?.paths.length)throw Error('Projekt neobsahuje model ani skicu.');
  return {solid:data.mesh?kernel.restore(data.mesh):null,sketch,name:typeof data.name==='string'?data.name.slice(0,100):'Otevřený model'};
}
function loadProject(p){reset(p.solid,p.name);if(p.sketch){plane=p.sketch.plane;paths=p.sketch.paths;updateGrid();rebuildRegions();setMode('regions');}setHistoryBaseline();}

renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());
renderer.domElement.addEventListener('pointerdown',safe(e=>{
  if(e.button!==0)return;down={x:e.clientX,y:e.clientY};
  if(mode==='rect'||mode==='circle'){const p=localPoint(e);if(!p)return;if(drawing){setProfile(drawing.start,p);finishDraft();}else drawing={start:p,x:e.clientX,y:e.clientY};}
  else if(mode==='polyline'){const p=localPoint(e);if(!p)return;if(chain.length>=3&&Math.hypot(p[0]-chain[0][0],p[1]-chain[0][1])<snapTolerance()){finishChain(true);}else if(!chain.length||Math.hypot(p[0]-chain.at(-1)[0],p[1]-chain.at(-1)[1])>1e-6){const before=captureState();chain.push(p);rebuildRegions();recordStep(chain.length===1?'Začít čáru':'Přidat úsečku',before);}}
  else if(mode==='freehand'){const p=localPoint(e);if(p)stroke=[p];}
  else if(mode==='pull'){const a=world(profileCenter()).project(camera),b=world(profileCenter(),10).project(camera);const rect=renderer.domElement.getBoundingClientRect();let dx=(b.x-a.x)*rect.width/20,dy=-(b.y-a.y)*rect.height/20;const length=Math.hypot(dx,dy);if(length<.1){dx=0;dy=-3;}dragging={x:e.clientX,y:e.clientY,dx,dy,start:Number($('distance').value)||0};}
  renderer.domElement.setPointerCapture(e.pointerId);
}));
renderer.domElement.addEventListener('pointermove',safe(e=>{
  if(drawing){const p=localPoint(e);if(p)setProfile(drawing.start,p);}
  if(stroke){const p=localPoint(e,false);if(p&&Math.hypot(p[0]-stroke.at(-1)[0],p[1]-stroke.at(-1)[1])>snapTolerance()/5){stroke.push(p);drawSketch();}}
  if(dragging){const d=dragging;let value=d.start+((e.clientX-d.x)*d.dx+(e.clientY-d.y)*d.dy)/(d.dx*d.dx+d.dy*d.dy);if($('snap').checked){const step=Number($('gridStep').value)||1;value=Math.round(value/step)*step;}$('distance').value=Math.max(-100000,Math.min(100000,value)).toFixed(3);updatePreview();}
}));
renderer.domElement.addEventListener('pointerup',safe(e=>{
  if(e.button!==0)return;
  if(drawing&&Math.hypot(e.clientX-drawing.x,e.clientY-drawing.y)>4){const p=localPoint(e);if(p)setProfile(drawing.start,p);finishDraft();drawing=null;}
  if(stroke){const end=localPoint(e);if(end)stroke.push(end);let points=simplifyStroke(stroke,snapTolerance()/4);const closed=points.length>=4&&Math.hypot(points.at(-1)[0]-points[0][0],points.at(-1)[1]-points[0][1])<=snapTolerance();if(closed)points.pop();stroke=null;if(points.length>=2)addPath(points,closed);}
  if((mode==='regions'||mode==='pull'&&paths.length)&&down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<5){const p=localPoint(e,false),region=p&&regions.find(r=>inRegion(p,r));if(region)toggleRegion(region.id);}
  if(mode==='select'&&down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<5&&modelMesh){positionRay(e);const hit=raycaster.intersectObject(modelMesh)[0];
    if(hit){const before=paths.length||chain.length?captureState():null,patch=kernel.selectionSurface(solid,hit.faceIndex);clearTransient();
      if(patch.curved){selectedFace={...patch,point:hit.point.toArray()};showFace();status('Zakřivený bok vybrán. Nástrojem Text můžete vložit nápis na pravidelný válec.');}
      else{const face=kernel.planarFace(solid,hit.faceIndex);selectedFace=face;plane=face;updateGrid();showFace();status('Plocha vybrána. Nakreslete profil nebo zvolte Vytáhnout.');}if(before)recordStep('Začít skicu na jiné ploše',before);}
  }
  if(mode==='text'&&down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<5){const p=textPoint(e);if(p){$('textX').value=p[0].toFixed(2);$('textY').value=p[1].toFixed(2);refreshText().catch(error=>status(error.message,true));}}
  if(mode==='fillet'&&down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<5&&edgeMesh){const index=pickFeatureEdge(e);if(index!==null){selectedEdgeIndex=index;refreshFillet();}else status('Klikněte blíže k viditelné hraně (dosah 10 obrazových bodů).',true);}
  dragging=null;down=null;if(renderer.domElement.hasPointerCapture(e.pointerId))renderer.domElement.releasePointerCapture(e.pointerId);
}));
renderer.domElement.addEventListener('pointercancel',()=>{drawing=null;dragging=null;down=null;stroke=null;draftProfile=null;drawSketch();});
for(const id of ['select','rect','circle','polyline','freehand','text','fillet','regions','pull','orbit'])$(id).onclick=safe(()=>setMode(id));
$('textInsert').onclick=safe(insertText);
for(const id of ['textValue','textFont','textHeight','textX','textY','textAlign'])$(id).oninput=safe(refreshText);
$('fontLoad').onclick=()=>$('fontInput').click();
$('fontInput').onchange=safe(async event=>{const file=event.target.files[0];if(!file)return;try{if(file.size>15*1024*1024)throw Error('Font je větší než 15 MB.');const font=parseFont(await file.arrayBuffer());customFont=font;let option=$('textFont').querySelector('option[value="custom"]');if(!option){option=document.createElement('option');option.value='custom';$('textFont').append(option);}option.textContent=file.name;$('textFont').value='custom';await refreshText();status('Font načten: '+file.name);}finally{event.target.value='';}});
$('filletRadius').oninput=safe(refreshFillet);
for(const id of ['filletScope','filletSide'])$(id).onchange=safe(refreshFillet);
$('filletApply').onclick=safe(()=>{if(selectedEdgeIndex===null)throw Error('Nejprve vyberte hranu.');const radius=Number($('filletRadius').value),scope=$('filletScope').value;commit(kernel.fillet(solid,selectedEdgeIndex,radius,scope,Number($('filletSide').value)||0),(scope==='rim'?'Obrys plochy zaoblen':'Hrana zaoblena')+' · R '+fmt(radius)+' mm',true);});
$('filletCancel').onclick=safe(()=>setMode('select',{keepView:true}));
$('start').onclick=safe(()=>setMode('rect'));$('toPull').onclick=safe(()=>{if(draftProfile)finishDraft();if(!paths.length&&!profile)numericProfile();setMode('pull');});
$('manualPull').onclick=safe(()=>setMode('pull'));
$('closeChain').onclick=safe(()=>finishChain(true));$('finishChain').onclick=safe(()=>finishChain(false));
$('closeStroke').onclick=safe(()=>{const last=paths.at(-1);if(!last||last.closed||last.points.length<3)throw Error('Není k dispozici otevřený tah se třemi body.');const before=captureState();paths=paths.slice(0,-1);addPath(last.points,true,before);});
$('sketchUndo').onclick=safe(()=>travelHistory(-1));
$('clearSketch').onclick=safe(()=>{const before=captureState(),keep=selectedFace;clearTransient();selectedFace=keep;showFace();setMode('select');recordStep('Vymazat skicu',before);});
$('allRegions').onclick=safe(()=>{finishDrawing();regionSelection=new Set(regions.map(r=>r.id));selectedProfile();drawSketch();if(mode==='pull')updatePreview();});
$('noRegions').onclick=safe(()=>{regionSelection.clear();selectedProfile();drawSketch();if(mode==='pull')updatePreview();});
$('setProfile').onclick=safe(numericProfile);$('distance').oninput=safe(updatePreview);
$('add').onclick=safe(()=>{pullOperation='add';updatePreview();});
$('cut').onclick=safe(()=>{pullOperation='cut';updatePreview();});
$('reversePull').onclick=safe(()=>{$('distance').value=-Number($('distance').value);updatePreview();});
$('apply').onclick=safe(()=>{const d=Number($('distance').value);if(!profile)throw Error('Vyberte alespoň jednu oblast.');if(!solid&&pullOperation==='cut')throw Error('Z prázdného modelu nelze odebrat materiál. Zvolte Přidat.');const next=kernel.extrude(solid,plane,profile,d,pullOperation);commit(next,(pullOperation==='add'?'Materiál přidán':'Materiál odebrán')+' · '+fmt(Math.abs(d))+' mm',true);});
$('cancel').onclick=safe(()=>{drawing=null;drawSketch();setMode(paths.length?'regions':'select');});
document.querySelectorAll('[data-plane]').forEach(b=>b.onclick=safe(()=>{const before=paths.length||chain.length?captureState():null;clearTransient();plane=basePlane(b.dataset.plane);document.querySelectorAll('[data-plane]').forEach(p=>p.classList.toggle('active',p===b));updateGrid();setMode('select');orientNormal();if(before)recordStep('Začít skicu na jiné rovině',before);}));
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=safe(()=>{const dirs={iso:[1,-1.4,1.1],top:[0,0,1],front:[0,-1,0],right:[1,0,0]};viewDirection(v3(dirs[b.dataset.view]));}));
$('normal').onclick=safe(orientNormal);$('fit').onclick=safe(fit);
$('zoomIn').onclick=safe(()=>{camera.zoom=Math.min(10000,camera.zoom*1.3);camera.updateProjectionMatrix();});$('zoomOut').onclick=safe(()=>{camera.zoom=Math.max(.001,camera.zoom/1.3);camera.updateProjectionMatrix();});
$('gridStep').onchange=safe(()=>{const s=Number($('gridStep').value);if(!Number.isFinite(s)||s<.01||s>100){$('gridStep').value=1;throw Error('Krok mřížky musí být 0,01 až 100 mm.');}updateGrid();});
for(const [id,delta] of [['undo',-1],['redo',1]])$(id).onclick=safe(()=>travelHistory(delta));
$('new').onclick=safe(()=>{if(!checkDiscard())return;reset();dirty=false;persist();});
$('demo').onclick=safe(()=>{if(!checkDiscard())return;reset(kernel.Manifold.cube([50,35,12],false),'Ukázkový model');viewDirection(v3([1,-1.4,1.1]));fit();dirty=true;persist();status('Klikněte na horní plochu, nakreslete kruh a zvolte Ubrat se směrem do materiálu pro otvor.');});
$('save').onclick=safe(()=>{finishDrawing();if(!solid&&!paths.length)return;download(JSON.stringify(projectData()),'model.primocad.json','application/json');dirty=false;status('Projekt stažen včetně skici. Historie operací se neukládá.');});
$('export').onclick=safe(()=>{if(solid){download(kernel.stl(solid),'model.stl','model/stl');status('STL exportováno v milimetrech · uzavřená trojúhelníková síť');}});
$('open').onclick=safe(()=>{if(checkDiscard())$('fileInput').click();});
$('fileInput').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>50*1024*1024)throw Error('Soubor je větší než 50 MB.');const p=parseProject(await file.text());loadProject(p);dirty=false;persist();status('Projekt načten.');}catch(err){status('Otevření selhalo: '+err.message,true);}finally{e.target.value='';}};
$('help').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=()=>$('helpDialog').close();
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
new ResizeObserver(()=>{const w=viewport.clientWidth,h=viewport.clientHeight;renderer.setSize(w,h);const aspect=w/h;camera.left=-70*aspect;camera.right=70*aspect;camera.top=70;camera.bottom=-70;camera.updateProjectionMatrix();}).observe(viewport);
function animate(){requestAnimationFrame(animate);controls.update();renderer.render(scene,camera);}animate();
try{
  kernel=await createKernel();ready=true;setHistoryBaseline();updateGrid();drawModel();setMode('select');
  const saved=localStorage.getItem('primocad.autosave');if(saved){try{const p=parseProject(saved);loadProject(p);status('Obnovena poslední automaticky uložená geometrie a skica.');}catch{status('Předchozí automatické uložení se nepodařilo načíst.',true);}}
}catch(e){console.error(e);$('hint').textContent='Aplikaci spusťte přes Spustit.cmd. Podrobnosti chyby jsou ve spodní liště.';status('Načtení selhalo: '+e.message,true);}

// Exercise the real application event handlers and Three.js geometries without
// requiring a GPU. Only the browser shell, renderer, and camera controls are stubbed.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from '../vendor/three.module.js';
import {createKernel} from '../core.mjs';
import {featureEdges} from '../features.mjs';

let setupNumber=0;
async function setup(){
  class Element{
    constructor(id=''){this.id=id;this.value='';this.checked=false;this.children=[];this.handlers={};this.style={};this.dataset={};this.classList={toggle(name,value){this[name]=value;}};this.firstChild={textContent:''};this.clientWidth=900;this.clientHeight=700;this.textContent='';}
    append(...items){this.children.push(...items);}prepend(item){this.children.unshift(item);}replaceChildren(...items){this.children=items;}
    querySelector(){return this.children.find(child=>child.value==='custom')||null;}
    addEventListener(type,fn){this.handlers[type]=fn;}getBoundingClientRect(){return {left:0,top:0,width:900,height:700};}
    setPointerCapture(){}hasPointerCapture(){return false;}releasePointerCapture(){}click(){this.onclick?.();}
  }
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8'),elements=new Map();
  for(const match of html.matchAll(/\bid="([^"]+)"/g))elements.set(match[1],new Element(match[1]));
  for(const match of html.matchAll(/<input\b[^>]*>/g)){const tag=match[0],id=/id="([^"]+)"/.exec(tag)?.[1];if(id){elements.get(id).value=/value="([^"]+)"/.exec(tag)?.[1]||'';elements.get(id).checked=/\bchecked\b/.test(tag);}}
  elements.get('curveTolerance').value='.001';
  elements.get('textFont').value='DejaVuSans.ttf';elements.get('textAlign').value='left';
  elements.get('filletScope').value='edge';elements.get('filletSide').value='0';
  globalThis.fetch=async url=>{const file=new URL('../'+String(url).replace(/^\.\//,''),import.meta.url);return new Response(await readFile(file));};
  const planeButtons=['XY','XZ','YZ'].map(value=>{const el=new Element();el.dataset.plane=value;return el;});
  const viewButtons=['iso','top','front','right'].map(value=>{const el=new Element();el.dataset.view=value;return el;});
  globalThis.document={getElementById:id=>{assert.ok(elements.has(id),'Missing HTML control: '+id);return elements.get(id);},createElement:()=>new Element(),createTextNode:text=>({textContent:text}),querySelectorAll:s=>s==='[data-plane]'?planeButtons:s==='[data-view]'?viewButtons:[]};
  const saved=new Map();globalThis.localStorage={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
  globalThis.window={addEventListener(){}};globalThis.devicePixelRatio=1;globalThis.confirm=()=>true;
  const frames=[];globalThis.requestAnimationFrame=fn=>frames.push(fn);
  globalThis.ResizeObserver=class{constructor(fn){this.fn=fn;}observe(){this.fn();}};
  let canvas,camera,controls,scene;
  globalThis.__testRenderer=class{constructor(){canvas=this.domElement=new Element();}setPixelRatio(){}setSize(){}render(value){scene=value;}};
  globalThis.__testControls=class{constructor(c){camera=c;controls=this;this.target=new THREE.Vector3();}update(){camera.lookAt(this.target);camera.updateMatrixWorld();}};
  const flush=()=>{for(let i=0;i<100&&frames.length;i++){const fn=frames.shift();if(fn.name!=='animate')fn();}};
  let source=await readFile(new URL('../app.mjs',import.meta.url),'utf8');
  source=source.replace("import * as THREE from 'three';",`import * as THREE from '${new URL('../vendor/three.module.js',import.meta.url).href}';`)
    .replace("import {OrbitControls} from './vendor/OrbitControls.js';",'const OrbitControls=globalThis.__testControls;')
    .replace('new THREE.WebGLRenderer({antialias:true,alpha:true})','new globalThis.__testRenderer()');
  source=source.replace(/from '(\.\/[^']+)'/g,(_,path)=>`from '${new URL('../'+path.slice(2),import.meta.url).href}'`);
  await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')+'#'+setupNumber++);flush();
  const el=id=>elements.get(id),click=id=>{el(id).onclick();flush();assert.ok(!el('status').classList.error,el('status').textContent);};
  const clickAsync=async id=>{await el(id).onclick();flush();assert.ok(!el('status').classList.error,el('status').textContent);};
  function point(x,y,z=0){const p=new THREE.Vector3(x,y,z).project(camera);return {button:0,pointerId:1,clientX:(p.x+1)*450,clientY:(1-p.y)*350};}
  const pointer=(type,x,y,z=0)=>{canvas.handlers[type](point(x,y,z));flush();};
  const tap=(x,y,z=0)=>{pointer('pointerdown',x,y,z);pointer('pointerup',x,y,z);};
  return {el,click,clickAsync,tap,pointer,saved,camera,controls,viewButtons,flush,scene};
}
test('Interface: draw, split, select individual regions, extrude, reuse sketch, undo, and draw freehand',async()=>{
  const {el,click,tap,pointer,saved,flush}=await setup();
  click('rect');el('sw').value='20';el('sh').value='20';click('setProfile');assert.match(el('regionCount').textContent,/1 oblastí/);
  click('polyline');tap(0,10);tap(20,10);click('finishChain');assert.match(el('regionCount').textContent,/2 oblastí · vybráno 0/);
  click('regions');tap(5,5);assert.match(el('regionCount').textContent,/vybráno 1/);
  click('pull');click('apply');let data=JSON.parse(saved.get('primocad.autosave'));assert.equal(data.sketch.paths.length,2);assert.equal(el('volume').textContent.replace(/\s/g,''),'2000mm³');
  assert.match(el('regionCount').textContent,/2 oblastí · vybráno 0/);
  tap(5,15);click('pull');el('distance').value='5';el('distance').oninput();flush();click('apply');assert.equal(el('volume').textContent.replace(/\s/g,''),'3000mm³');
  click('undo');assert.equal(el('volume').textContent.replace(/\s/g,''),'2000mm³');
  click('new');click('circle');el('sx').value='0';el('sy').value='0';el('sw').value='40';click('setProfile');data=JSON.parse(saved.get('primocad.autosave'));assert.ok(data.sketch.paths[0].points.length>300);
  click('pull');click('apply');assert.ok(Number(el('triangles').textContent.replace(/\D/g,''))>1000);
  click('new');click('freehand');pointer('pointerdown',0,0);for(const p of [[10,0],[20,0],[20,10],[20,20],[10,20],[0,20],[0,10],[0,0]])pointer('pointermove',...p);pointer('pointerup',0,0);
  assert.match(el('regionCount').textContent,/1 oblastí/);click('pull');click('apply');assert.equal(el('volume').textContent.replace(/\s/g,''),'2000mm³');
  click('new');click('polyline');tap(0,0);tap(20,0);tap(0,20);tap(0,0);assert.match(el('regionCount').textContent,/1 oblastí/);
});

test('Switching from an active polyline finalizes it and never locks the toolbar',async()=>{
  const {el,click,tap,saved}=await setup();
  click('rect');el('sw').value='20';el('sh').value='20';click('setProfile');
  click('polyline');tap(0,10);tap(20,10);assert.match(el('regionCount').textContent,/2 oblastí/);
  click('pull');assert.equal(el('toolTitle').textContent,'Vybrat oblasti');
  // The user does not need to find the explicit Finish line command.
  click('allRegions');click('pull');assert.equal(el('pullPanel').hidden,false);click('apply');assert.equal(el('volume').textContent.replace(/\s/g,''),'4000mm³');
  for(const id of ['rect','circle','freehand','orbit','select','regions']){click('polyline');tap(8,8);click(id);assert.equal(el('toolTitle').textContent,{rect:'Obdélník',circle:'Kruh',freehand:'Volná ruka',orbit:'Otáčet pohled',select:'Vybrat plochu',regions:'Vybrat oblasti'}[id]);}
  click('new');click('polyline');tap(0,0);tap(20,0);tap(20,20);tap(0,0);tap(8,8);click('pull');assert.equal(el('pullPanel').hidden,false);click('apply');assert.ok(JSON.parse(saved.get('primocad.autosave')).mesh);
  click('new');click('rect');el('sw').value='20';el('sh').value='20';click('setProfile');click('polyline');tap(0,10);tap(20,10);
  el('regionList').children[0].children[0].onchange();assert.match(el('regionCount').textContent,/vybráno 1/);click('pull');assert.equal(el('pullPanel').hidden,false);click('apply');assert.equal(el('volume').textContent.replace(/\s/g,''),'2000mm³');
});

test('Undo and redo restore individual points, closure, sketch shapes and extrusion without moving the view',async()=>{
  const {el,click,tap,saved,camera,controls}=await setup(),project=()=>JSON.parse(saved.get('primocad.autosave')||'null');
  click('polyline');tap(0,0);tap(20,0);tap(0,20);
  assert.equal(project().sketch.paths[0].points.length,3);click('undo');assert.equal(project().sketch.paths[0].points.length,2);click('redo');assert.equal(project().sketch.paths[0].points.length,3);
  click('closeChain');assert.equal(project().sketch.paths[0].closed,true);click('undo');assert.equal(project().sketch.paths[0].closed,false);click('redo');assert.equal(project().sketch.paths[0].closed,true);
  click('pull');click('apply');assert.ok(project().mesh);
  camera.zoom=2.5;camera.position.add(new THREE.Vector3(5,6,7));controls.target.add(new THREE.Vector3(5,6,7));camera.updateProjectionMatrix();controls.update();
  const position=camera.position.clone(),target=controls.target.clone();click('undo');assert.equal(project().mesh,null);assert.equal(project().sketch.paths[0].closed,true);assert.deepEqual(camera.position,position);assert.deepEqual(controls.target,target);assert.equal(camera.zoom,2.5);
  click('redo');assert.ok(project().mesh);assert.deepEqual(camera.position,position);assert.equal(camera.zoom,2.5);
  click('undo');click('circle');el('sx').value='40';el('sy').value='40';el('sw').value='10';click('setProfile');assert.equal(project().sketch.paths.length,2);assert.equal(el('redo').disabled,true);
  click('undo');assert.equal(project().sketch.paths.length,1);click('redo');assert.equal(project().sketch.paths.length,2);
  click('clearSketch');assert.equal(project(),null);click('undo');assert.equal(project().sketch.paths.length,2);click('redo');assert.equal(project(),null);
});

test('Confirming extrusion preserves camera position, orientation, zoom and pan while keeping the sketch usable',async()=>{
  const {el,click,camera,controls,saved}=await setup();
  click('rect');el('sw').value='20';el('sh').value='10';click('setProfile');click('pull');
  camera.zoom=3.2;camera.position.set(140,-110,170);camera.up.set(.1,.2,.97).normalize();controls.target.set(7,9,4);camera.updateProjectionMatrix();controls.update();
  const position=camera.position.clone(),quaternion=camera.quaternion.clone(),up=camera.up.clone(),target=controls.target.clone();
  click('apply');
  assert.deepEqual(camera.position,position);assert.deepEqual(camera.quaternion.toArray(),quaternion.toArray());assert.deepEqual(camera.up,up);assert.deepEqual(controls.target,target);assert.equal(camera.zoom,3.2);
  assert.equal(el('toolTitle').textContent,'Vybrat oblasti');assert.equal(JSON.parse(saved.get('primocad.autosave')).sketch.paths.length,1);
  click('allRegions');click('pull');assert.equal(el('pullPanel').hidden,false);
});

test('Text tool inserts a letter with its hole selected correctly, embosses, and supports a custom font',async()=>{
  const {el,click,clickAsync,tap,saved}=await setup();
  click('demo');tap(25,17,12);click('text');el('textValue').value='O';el('textHeight').value='6';el('textX').value='10';el('textY').value='10';
  await clickAsync('textInsert');assert.match(el('regionCount').textContent,/2 oblastí · vybráno 1/);click('pull');el('distance').value='1';click('apply');
  const data=JSON.parse(saved.get('primocad.autosave'));assert.ok(data.mesh.vertices.some(p=>p[2]>12.5));click('undo');assert.ok(!JSON.parse(saved.get('primocad.autosave')).mesh.vertices.some(p=>p[2]>12.01));
  click('text');const bytes=await readFile(new URL('../vendor/fonts/DejaVuSerif.ttf',import.meta.url));await el('fontInput').onchange({target:{files:[{size:bytes.length,name:'Vlastni.ttf',arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}],value:'file'}});assert.equal(el('textFont').value,'custom');
});

test('Selecting a cylinder enables wrapped text, and the cylinder sketch survives saving and loading',async()=>{
  const {el,click,clickAsync,tap,saved,viewButtons}=await setup();
  click('circle');el('sw').value='40';click('setProfile');click('pull');el('distance').value='30';click('apply');
  click('select');viewButtons.find(b=>b.dataset.view==='right').onclick();tap(20,0,15);click('text');el('textValue').value='CAD';el('textHeight').value='5';
  await clickAsync('textInsert');const before=JSON.parse(saved.get('primocad.autosave'));assert.ok(before.sketch.plane.cylinder);assert.ok(before.sketch.plane.cylinder.radius>19.9);
  click('pull');el('distance').value='1';click('apply');const data=JSON.parse(saved.get('primocad.autosave'));assert.ok(data.mesh.vertices.some(p=>Math.hypot(p[0],p[1])>20.5));
  await el('fileInput').onchange({target:{files:[{size:1000,text:async()=>JSON.stringify(data)}],value:'project'}});assert.ok(!el('status').classList.error,el('status').textContent);assert.ok(JSON.parse(saved.get('primocad.autosave')).sketch.plane.cylinder);
});

test('Fillet tool selects a real edge, previews the radius, applies and supports undo',async()=>{
  const {el,click,tap,saved}=await setup();click('demo');const base=JSON.parse(saved.get('primocad.autosave')).mesh;
  click('fillet');tap(25,0,12);assert.equal(el('filletApply').disabled,false,el('filletInfo').textContent);el('filletRadius').value='2';el('filletRadius').oninput();assert.equal(el('filletApply').disabled,false,el('filletInfo').textContent);
  click('filletApply');assert.ok(Number(el('volume').textContent.replace(/[^\d,]/g,'').replace(',','.'))<21000);click('undo');assert.deepEqual(JSON.parse(saved.get('primocad.autosave')).mesh,base);
});

test('Pull operation changes add/cut without changing the swept volume or direction; history restores it',async()=>{
  const {el,click,scene,saved,flush}=await setup();click('demo');click('rect');el('sx').value='5';el('sy').value='5';el('sw').value='10';el('sh').value='10';click('setProfile');click('pull');el('distance').value='5';el('distance').oninput();flush();
  const previewPoints=color=>{let points;scene.traverse(o=>{if(o.isMesh&&o.material?.color?.getHex()===color)points=Array.from(o.geometry.attributes.position.array);});assert.ok(points);return points;};
  const addedPreview=previewPoints(0x17b791);click('cut');assert.equal(el('distance').value,'5');assert.ok(el('cut').classList.active);assert.deepEqual(previewPoints(0xe37457),addedPreview);
  click('reversePull');assert.equal(Number(el('distance').value),-5);assert.ok(el('cut').classList.active);click('reversePull');assert.equal(Number(el('distance').value),5);
  click('apply');assert.equal(el('volume').textContent.replace(/\s/g,''),'20500mm³');const cut=JSON.parse(saved.get('primocad.autosave')).mesh;
  click('undo');assert.equal(el('volume').textContent.replace(/\s/g,''),'21000mm³');assert.ok(el('cut').classList.active);assert.equal(Number(el('distance').value),5);
  click('redo');assert.deepEqual(JSON.parse(saved.get('primocad.autosave')).mesh,cut);click('undo');click('add');click('reversePull');assert.ok(el('add').classList.active);assert.equal(Number(el('distance').value),-5);click('apply');assert.equal(el('volume').textContent.replace(/\s/g,''),'21500mm³');
  click('new');click('rect');click('setProfile');click('pull');click('apply');assert.ok(!el('status').classList.error);assert.ok(el('add').classList.active);
});

test('Edge selection remains visible for an invalid radius and rim mode continues through rounded endpoints',async()=>{
  const {el,click,tap,saved,scene,camera,controls}=await setup();click('demo');click('fillet');el('filletRadius').value='100';tap(25,0,12);
  assert.equal(el('filletApply').disabled,true);let highlighted=false;scene.traverse(object=>{if(object.material?.color?.getHex()===0xeaac27)highlighted=true;});assert.ok(highlighted,'Rejected geometry must still show the selected edge');
  el('filletRadius').value='2';el('filletRadius').oninput();assert.equal(el('filletApply').disabled,false,el('filletInfo').textContent);
  const kernel=await createKernel(),box=kernel.Manifold.cube([50,35,12]),edges=featureEdges(kernel.meshData(box)),index=edges.findIndex(e=>e.a[0]===0&&e.b[0]===0&&e.a[1]===0&&e.b[1]===0),rounded=kernel.fillet(box,index,3);
  const project={format:'primocad',version:1,name:'Rounded ends',mesh:kernel.serialize(rounded)};box.delete();rounded.delete();
  await el('fileInput').onchange({target:{files:[{size:1000,text:async()=>JSON.stringify(project)}],value:'file'}});
  const restoredBefore=JSON.parse(saved.get('primocad.autosave')).mesh;
  click('fillet');tap(25,0,12);assert.equal(el('filletApply').disabled,false,el('filletInfo').textContent);assert.match(el('filletInfo').textContent,/lokální/);
  el('filletScope').value='rim';el('filletScope').onchange();assert.equal(el('filletApply').disabled,false,el('filletInfo').textContent);assert.match(el('filletInfo').textContent,/celý obrys/);
  const position=camera.position.clone(),target=controls.target.clone();click('filletApply');assert.deepEqual(camera.position,position);assert.deepEqual(controls.target,target);const after=JSON.parse(saved.get('primocad.autosave')).mesh;assert.ok(after.triangles.length>project.mesh.triangles.length);
  click('undo');assert.deepEqual(JSON.parse(saved.get('primocad.autosave')).mesh,restoredBefore);click('redo');assert.deepEqual(JSON.parse(saved.get('primocad.autosave')).mesh,after);
});

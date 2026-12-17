import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from '../vendor/three.module.js';

test('Real OrbitControls keeps the cursor point anchored and zooming at different points pans the model',async()=>{
  globalThis.document={addEventListener(){},removeEventListener(){}};
  const handlers={},dom={style:{},clientWidth:900,clientHeight:700,addEventListener:(type,fn)=>handlers[type]=fn,removeEventListener(){},getBoundingClientRect:()=>({left:0,top:0,width:900,height:700})};
  let source=await readFile(new URL('../vendor/OrbitControls.js',import.meta.url),'utf8');source=source.replace("from 'three'",`from '${new URL('../vendor/three.module.js',import.meta.url).href}'`);
  const {OrbitControls}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const camera=new THREE.OrthographicCamera(-90,90,70,-70,.01,2000);camera.up.set(0,0,1);camera.position.set(100,-140,115);
  const controls=new OrbitControls(camera,dom);controls.zoomToCursor=true;controls.minZoom=.001;controls.maxZoom=10000;controls.update();
  const wheel=(x,y,d)=>handlers.wheel({clientX:x,clientY:y,deltaY:d,deltaMode:0,ctrlKey:false,preventDefault(){}});
  function anchor(x,y,d){const ndc=new THREE.Vector3(x/900*2-1,1-y/700*2,0),point=ndc.clone().unproject(camera);wheel(x,y,d);camera.updateMatrixWorld();const after=point.project(camera);assert.ok(Math.hypot(after.x-ndc.x,after.y-ndc.y)<1e-8,'Cursor anchor drifted');}
  const start=camera.position.clone(),target=controls.target.clone(),zoom=camera.zoom;
  anchor(180,220,100);anchor(720,480,-100);assert.ok(Math.abs(camera.zoom-zoom)<1e-10);assert.ok(camera.position.distanceTo(start)>1);assert.ok(controls.target.distanceTo(target)>1);
  anchor(740,100,-100);anchor(740,100,100);
  const app=await readFile(new URL('../app.mjs',import.meta.url),'utf8');assert.match(app,/controls\.zoomToCursor\s*=\s*true/);
  controls.dispose();
});

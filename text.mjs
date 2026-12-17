import {parse} from './vendor/opentype.module.js';

export const bundledFonts=[
  {name:'DejaVu Sans',file:'DejaVuSans.ttf'},
  {name:'DejaVu Sans Bold',file:'DejaVuSans-Bold.ttf'},
  {name:'DejaVu Serif',file:'DejaVuSerif.ttf'},
  {name:'DejaVu Sans Mono',file:'DejaVuSansMono.ttf'}
];
export function parseFont(bytes){return parse(bytes instanceof ArrayBuffer?bytes:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));}
const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
function lineDistance(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy);return l?Math.abs((p[0]-a[0])*dy-(p[1]-a[1])*dx)/l:Math.hypot(p[0]-a[0],p[1]-a[1]);}
export function textContours(font,text,{height=10,x=0,y=0,align='left',tolerance=.01}={}){
  text=String(text).normalize('NFC');
  if(!text.trim()||text.length>120||text.includes('\n'))throw Error('Zadejte jeden řádek textu (nejvýše 120 znaků).');
  if(![height,x,y,tolerance].every(Number.isFinite)||height<.1||height>1000||tolerance<=0)throw Error('Výška textu musí být 0,1 až 1 000 mm.');
  for(const ch of text)if(!/\s/.test(ch)&&font.charToGlyphIndex(ch)===0)throw Error('Vybraný font neobsahuje znak „'+ch+'“.');
  const path=font.getPath(text,0,0,100,{kerning:true}),box=path.getBoundingBox();
  const scale=height/(box.y2-box.y1),width=(box.x2-box.x1)*scale;
  if(!Number.isFinite(scale)||scale<=0||width>10000)throw Error('Text má neplatné nebo příliš velké rozměry.');
  const offset=align==='center'?-width/2:align==='right'?-width:0;
  const p=(a,b)=>[x+offset+(a-box.x1)*scale,y+(box.y2-b)*scale];
  const contours=[];let contour=[],current=[0,0];
  const emit=point=>{if(!contour.length||Math.hypot(point[0]-contour.at(-1)[0],point[1]-contour.at(-1)[1])>1e-7)contour.push(point);};
  function quadratic(a,b,c,depth=0){if(depth>16||lineDistance(b,a,c)<=tolerance){emit(c);return;}const ab=midpoint(a,b),bc=midpoint(b,c),m=midpoint(ab,bc);quadratic(a,ab,m,depth+1);quadratic(m,bc,c,depth+1);}
  function cubic(a,b,c,d,depth=0){if(depth>16||Math.max(lineDistance(b,a,d),lineDistance(c,a,d))<=tolerance){emit(d);return;}const ab=midpoint(a,b),bc=midpoint(b,c),cd=midpoint(c,d),abc=midpoint(ab,bc),bcd=midpoint(bc,cd),m=midpoint(abc,bcd);cubic(a,ab,abc,m,depth+1);cubic(m,bcd,cd,d,depth+1);}
  function finish(){if(contour.length>2){if(Math.hypot(contour[0][0]-contour.at(-1)[0],contour[0][1]-contour.at(-1)[1])<1e-7)contour.pop();contours.push(contour);}contour=[];}
  for(const c of path.commands){
    if(c.type==='M'){finish();current=p(c.x,c.y);emit(current);}
    else if(c.type==='L'){current=p(c.x,c.y);emit(current);}
    else if(c.type==='Q'){const end=p(c.x,c.y);quadratic(current,p(c.x1,c.y1),end);current=end;}
    else if(c.type==='C'){const end=p(c.x,c.y);cubic(current,p(c.x1,c.y1),p(c.x2,c.y2),end);current=end;}
    else if(c.type==='Z')finish();
  }finish();
  if(contours.reduce((s,p)=>s+p.length,0)>18000)throw Error('Text má příliš mnoho bodů. Zkraťte jej nebo použijte jednodušší font.');
  return {contours,width,height};
}
export function containsInk(p,contours){let winding=0;for(const poly of contours)for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],cross=(b[0]-a[0])*(p[1]-a[1])-(p[0]-a[0])*(b[1]-a[1]);if(a[1]<=p[1]&&b[1]>p[1]&&cross>0)winding++;else if(a[1]>p[1]&&b[1]<=p[1]&&cross<0)winding--;}return winding!==0;}

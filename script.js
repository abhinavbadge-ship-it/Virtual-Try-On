const $=id=>document.getElementById(id), cv=$('stage'), ctx=cv.getContext('2d');
const say=t=>$('msg').textContent=t;

// Simple garment shapes (SVG paths in a 200 x 200 box)
const shapes={
  "T-shirt":{d:"M60 15Q100 45 140 15L195 50L172 90L150 78V190H50V78L28 90L5 50Z",type:"top"},
  "Full sleeve":{d:"M60 15Q100 45 140 15L170 30L198 160L172 166L150 80V190H50V80L28 166L2 160L30 30Z",type:"top"},
  "Tank top":{d:"M55 10H75Q100 70 125 10H145Q142 65 155 80V190H45V80Q58 65 55 10Z",type:"top"},
  "Dress":{d:"M65 5H80Q100 35 120 5H135L130 75L185 195H15L70 75Z",type:"dress"},
  "Jeans":{d:"M55 5H145L165 195H118L100 65L82 195H35Z",type:"bottom"},
  "Skirt":{d:"M65 20H135L180 160H20Z",type:"bottom"}
};
const toURL=(d,c)=>'data:image/svg+xml,'+encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="400" height="400" preserveAspectRatio="none"><path d="${d}" fill="${c}" stroke="#222" stroke-width="2"/></svg>`);

let person=null, garment=new Image(), current="T-shirt", live=false;
const fit={x:240,y:290};

function draw(){
  ctx.clearRect(0,0,cv.width,cv.height);
  const src=live?$('video'):person;
  if(src){
    const sw=src.videoWidth||src.width, sh=src.videoHeight||src.height;
    const s=Math.min(cv.width/sw,cv.height/sh);
    ctx.drawImage(src,(cv.width-sw*s)/2,(cv.height-sh*s)/2,sw*s,sh*s);
  }else{
    ctx.fillStyle='#667';ctx.textAlign='center';ctx.font='18px sans-serif';
    ctx.fillText('Upload a front-facing photo to begin',240,60);
  }
  if(garment.complete&&garment.naturalWidth){
    const w=+$('w').value,h=+$('h').value;
    ctx.save();ctx.translate(fit.x,fit.y);ctx.rotate($('r').value*Math.PI/180);
    ctx.globalAlpha=$('a').value/100;
    ctx.drawImage(garment,-w/2,-h/2,w,h);ctx.restore();
  }
}
function wear(name){
  current=name;
  garment=new Image();garment.onload=draw;
  garment.src=toURL(shapes[name].d,$('color').value);
  document.querySelectorAll('#items button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.n===name));
}
for(const n in shapes){
  const b=document.createElement('button');
  b.dataset.n=n;b.innerHTML=`<img alt="" src="${toURL(shapes[n].d,'#8891c9')}">${n}`;
  b.onclick=()=>wear(n);$('items').appendChild(b);
}
$('color').oninput=()=>current&&wear(current);
['w','h','r','a'].forEach(i=>$(i).oninput=draw);

function load(file,done){
  if(!file)return;
  const img=new Image();
  img.onload=()=>done(img);
  img.onerror=()=>say('That file could not be opened. Try a JPG or PNG.');
  img.src=URL.createObjectURL(file);
}
function stopCam(){
  live=false;
  $('video').srcObject?.getTracks().forEach(t=>t.stop());
  $('cam').textContent='Start camera';
}
$('photo').onchange=e=>load(e.target.files[0],img=>{stopCam();person=img;draw();});
$('own').onchange=e=>load(e.target.files[0],img=>{
  current=null;garment=img;
  document.querySelectorAll('#items button').forEach(b=>b.setAttribute('aria-pressed',false));
  draw();
});
$('cam').onclick=async()=>{
  if(live){stopCam();draw();return;}
  try{
    $('video').srcObject=await navigator.mediaDevices.getUserMedia({video:true});
    await $('video').play();
    live=true;$('cam').textContent='Stop camera';
    (function loop(){if(live){draw();requestAnimationFrame(loop);}})();
  }catch{say('Camera is blocked or missing. Allow access, or upload a photo.');}
};

// Drag the garment
let drag=null;
const pos=e=>{const r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)*cv.width/r.width,y:(e.clientY-r.top)*cv.height/r.height}};
cv.onpointerdown=e=>{const p=pos(e);drag={x:p.x-fit.x,y:p.y-fit.y};cv.setPointerCapture(e.pointerId)};
cv.onpointermove=e=>{if(!drag)return;const p=pos(e);fit.x=p.x-drag.x;fit.y=p.y-drag.y;draw()};
cv.onpointerup=cv.onpointercancel=()=>drag=null;

// Auto fit using MediaPipe pose detection
let detector;
$('auto').onclick=async()=>{
  if(!person&&!live)return say('Upload a photo or start the camera first.');
  say('Finding your body…');
  try{
    if(!detector){
      const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
      const v=await import(base+'/vision_bundle.mjs');
      const files=await v.FilesetResolver.forVisionTasks(base+'/wasm');
      detector=await v.PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'},runningMode:'IMAGE'});
    }
    // Detect on the canvas without the garment, so positions match
    const keep=garment;garment=new Image();draw();
    const found=detector.detect(cv).landmarks[0];
    garment=keep;draw();
    if(!found)return say('No body found. Use a clear, front-facing photo.');
    const P=i=>({x:found[i].x*cv.width,y:found[i].y*cv.height});
    const [ls,rs,lh,rh,la]=[11,12,23,24,27].map(P);
    const type=shapes[current]?.type||'top';
    const sx=(ls.x+rs.x)/2, sy=(ls.y+rs.y)/2, hy=(lh.y+rh.y)/2;
    const shoulder=Math.hypot(ls.x-rs.x,ls.y-rs.y), torso=hy-sy;
    let w=shoulder*1.7,h=torso*1.25,top=sy-torso*.18;
    if(type==='dress'){h=torso*2.1;w=shoulder*1.8;}
    if(type==='bottom'){w=Math.abs(lh.x-rh.x)*2.3;h=current==='Skirt'?torso*1.2:(la.y-hy)*1.1;top=hy-h*.08;}
    $('w').value=w;$('h').value=h;
    $('r').value=Math.atan2(ls.y-rs.y,ls.x-rs.x)*180/Math.PI;
    fit.x=type==='bottom'?(lh.x+rh.x)/2:sx;
    fit.y=top+(+$('h').value)/2;
    draw();say('Fitted. Drag or use the sliders to adjust.');
  }catch(err){console.error(err);say('Auto fit could not load. Check your internet, or fit by hand.');}
};

$('save').onclick=()=>{
  const a=document.createElement('a');
  a.download='my-look.png';a.href=cv.toDataURL('image/png');a.click();
};
wear(current);

// Colour swatches
['#c2334d','#1f2a44','#0f8b8d','#f2a900','#6b4ca5','#2e7d32','#f4f4f4','#222222'].forEach(c=>{
  const b=document.createElement('button');
  b.style.background=c; b.setAttribute('aria-label','Colour '+c);
  b.onclick=()=>{ $('color').value=c; if(current) wear(current); else say('Colours work on the built-in clothes.'); };
  $('swatches').appendChild(b);
});

// Reset position and sliders
$('reset').onclick=()=>{
  Object.assign(fit,{x:240,y:290});
  $('w').value=260; $('h').value=260; $('r').value=0; $('a').value=100;
  draw();
};

// Drag and drop a photo onto the preview
cv.ondragover=e=>{e.preventDefault();cv.classList.add('over')};
cv.ondragleave=()=>cv.classList.remove('over');
cv.ondrop=e=>{
  e.preventDefault(); cv.classList.remove('over');
  load(e.dataTransfer.files[0],img=>{stopCam();person=img;draw();});
};

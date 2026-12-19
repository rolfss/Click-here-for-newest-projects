import * as T from './vendor/three.module.js';
import {carveRoadClearance,groundHeight} from './terrain.js?v=3.3.0';
import {buildLivingWorld,createMascot} from './living-world.js';
import {mascotNames} from './encounters.js';
import {buildFinishVenue} from './finish.js';
import {buildRoadsideDetails} from './roadside-details.js';
import {addRoadsideCabins} from './roadside-architecture.js';
import {RaceEffects} from './race-effects.js';
const clamp=T.MathUtils.clamp,up=new T.Vector3(0,1,0);
function rand(seed){return()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};}
const material=(c,options={})=>new T.MeshStandardMaterial({color:c,roughness:.86,...options});
function box(group,w,h,d,mat,x=0,y=0,z=0){let m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;group.add(m);return m;}
function textTexture(text,bg='#10202e',fg='#e9fff9',w=1024,h=128){let c=document.createElement('canvas');c.width=w;c.height=h;let ctx=c.getContext('2d');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);ctx.fillStyle=fg;ctx.font=`800 ${h*.58}px Bahnschrift,Arial,sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,w/2,h*.55);let tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;return tex;}
export class World{
 constructor(canvas,track,quality='high'){
  this.renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=T.PCFSoftShadowMap;
  this.renderer.outputColorSpace=T.SRGBColorSpace;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.08;
  this.camera=new T.PerspectiveCamera(62,innerWidth/innerHeight,.3,14000);
  this.track=null;this.camTarget=new T.Vector3();this.totalTime=0;this.quality=quality;this.envRT=null;
  this.build(track);this.setQuality(quality);window.addEventListener('resize',()=>this.resize());
 }
 resize(){this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();this.renderer.setSize(innerWidth,innerHeight);}
 setQuality(q){
  this.quality=q;
  const maxDpr=q==='ultra'?2:q==='low'?1:1.75;
  this.renderer.setPixelRatio(Math.min(devicePixelRatio,maxDpr));
  this.renderer.setSize(innerWidth,innerHeight);
  this.renderer.shadowMap.enabled=q!=='low';
  if(this.sun){
   const size=q==='ultra'?4096:q==='low'?1024:2048;
   if(this.sun.shadow.mapSize.x!==size){this.sun.shadow.mapSize.set(size,size);this.sun.shadow.map?.dispose();this.sun.shadow.map=null;}
  }
  if(this.roadMat?.map){
   const maxAniso=this.renderer.capabilities.getMaxAnisotropy?.()||1;
   this.roadMat.map.anisotropy=q==='ultra'?Math.min(16,maxAniso):q==='low'?1:Math.min(8,maxAniso);
   this.roadMat.map.needsUpdate=true;
  }
 }
 makeRoadMaterial(){
  const isNight=this.track.config.id==='aurora';
  const cw=256,ch=512;
  const c=document.createElement('canvas');c.width=cw;c.height=ch;
  const ctx=c.getContext('2d');
  ctx.fillStyle=isNight?'#1e2d38':'#253742';ctx.fillRect(0,0,cw,ch);
  // Subtle wheel wear tracks & wet sheen bands
  const gL=ctx.createLinearGradient(0,0,cw,0);
  gL.addColorStop(0,'#1b2a33');gL.addColorStop(0.22,'#2d424e');gL.addColorStop(0.5,'#20313b');gL.addColorStop(0.78,'#2d424e');gL.addColorStop(1,'#1b2a33');
  ctx.fillStyle=gL;ctx.fillRect(0,0,cw,ch);
  const rng=rand(90210);
  for(let i=0;i<5200;i++){
   const x=rng()*cw,y=rng()*ch,v=rng();
   ctx.fillStyle=v>0.55?`rgba(210,232,235,${0.03+rng()*0.055})`:`rgba(8,14,18,${0.06+rng()*0.08})`;
   ctx.fillRect(x,y,2,2);
  }
  // Faint longitudinal brushed asphalt streaks for a crisp sense of speed
  ctx.fillStyle=isNight?'rgba(140,190,220,0.035)':'rgba(220,240,244,0.04)';
  for(let i=0;i<36;i++){ctx.fillRect(rng()*cw,rng()*ch,1.5,18+rng()*46);}
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;map.wrapS=T.RepeatWrapping;map.wrapT=T.RepeatWrapping;map.repeat.set(1,1);
  const rc=document.createElement('canvas');rc.width=128;rc.height=256;
  const rctx=rc.getContext('2d');rctx.fillStyle='#9e9e9e';rctx.fillRect(0,0,128,256);
  // Darker (smoother/wetter) tire tracks catch sunlight and sky reflections
  rctx.fillStyle='#666666';rctx.fillRect(20,0,26,256);rctx.fillRect(82,0,26,256);
  for(let i=0;i<600;i++){rctx.fillStyle=`rgba(255,255,255,${rng()*0.18})`;rctx.fillRect(rng()*128,rng()*256,2,8+rng()*14);}
  const rmap=new T.CanvasTexture(rc);rmap.wrapS=T.RepeatWrapping;rmap.wrapT=T.RepeatWrapping;
  this.roadMat=new T.MeshStandardMaterial({map,roughnessMap:rmap,roughness:0.68,metalness:0.12,envMapIntensity:isNight?0.85:1.15});
  return this.roadMat;
 }
 buildEnvironment(){
  if(this.envRT){this.envRT.dispose();this.envRT=null;}
  const pmrem=new T.PMREMGenerator(this.renderer);
  const envScene=new T.Scene();
  const isNight=this.track.config.id==='aurora';
  const top=new T.Color(isNight?0x11223d:0x3f7fa8);
  const horizon=new T.Color(this.track.config.sky);
  const ground=new T.Color(isNight?0x1e2c33:0x4a5f58);
  const dome=new T.Mesh(new T.SphereGeometry(50,16,12),new T.ShaderMaterial({side:T.BackSide,uniforms:{top:{value:top},horizon:{value:horizon},ground:{value:ground}},vertexShader:'varying vec3 vDir;void main(){vDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'uniform vec3 top,horizon,ground;varying vec3 vDir;void main(){float y=vDir.y;vec3 c=y>=0.0?mix(horizon,top,pow(y,0.55)):mix(horizon,ground,pow(-y,0.65));gl_FragColor=vec4(c,1.0);}'}));
  envScene.add(dome);
  const sunDisc=new T.Mesh(new T.SphereGeometry(3.2,8,8),new T.MeshBasicMaterial({color:isNight?0xcad8ff:0xfff1d6}));
  sunDisc.position.set(-22,19,-36);envScene.add(sunDisc);
  this.envRT=pmrem.fromScene(envScene,0.04);
  this.scene.environment=this.envRT.texture;
  dome.geometry.dispose();dome.material.dispose();sunDisc.geometry.dispose();sunDisc.material.dispose();pmrem.dispose();
 }
 disposeScene(){if(!this.scene)return;const geometries=new Set(),materials=new Set(),textures=new Set();this.scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m){materials.add(m);if(m.map)textures.add(m.map);}});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());}
 build(track){
  this.sun?.shadow?.map?.dispose();this.disposeScene();this.track=track;this.scene=new T.Scene();this.scene.background=new T.Color(track.config.sky);this.scene.fog=new T.FogExp2(track.config.fog,.00038);this.random=rand(138+track.config.id.length*17);this.markers=[];
  const hemi=new T.HemisphereLight(0xc9e5ff,0x465144,2.1);this.scene.add(hemi);this.sun=new T.DirectionalLight(track.config.sun,3.3);this.sun.position.set(-300,700,-600);this.sun.castShadow=true;const smSize=this.quality==='ultra'?4096:this.quality==='low'?1024:2048;this.sun.shadow.mapSize.set(smSize,smSize);Object.assign(this.sun.shadow.camera,{left:-125,right:125,top:125,bottom:-125,near:1,far:1600});this.sun.shadow.bias=-.0008;this.sun.shadow.normalBias=.035;this.scene.add(this.sun,this.sun.target);
  this.buildEnvironment();
  this.addSky();this.addTerrain();this.addRoad();this.finishVenue=buildFinishVenue({scene:this.scene,track});this.addScenery();this.living=buildLivingWorld({scene:this.scene,track,terrainGeometry:this.terrainGeometry,seed:830});this.details=buildRoadsideDetails({scene:this.scene,track,terrainGeometry:this.terrainGeometry,seed:1221});this.addMascots();this.car=this.makeCar(false);this.scene.add(this.car);this.ghost=this.makeCar(true);this.ghost.visible=false;this.scene.add(this.ghost);
  const shadowMat=new T.MeshBasicMaterial({color:0x091b22,transparent:true,opacity:.24,depthWrite:false});this.carShadow=new T.Mesh(new T.CircleGeometry(2.4,20),shadowMat);this.carShadow.rotation.x=-Math.PI/2;this.scene.add(this.carShadow);
  this.raceEffects=new RaceEffects(this.scene,this.car,this.renderer.domElement);
  this.skidTransform=new T.Object3D();this.skidTransform.scale.setScalar(0);this.skidTransform.updateMatrix();
  this.skids=new T.InstancedMesh(new T.PlaneGeometry(.29,1.6),new T.MeshBasicMaterial({color:0x101c23,transparent:true,opacity:.5,depthWrite:false,side:T.DoubleSide}),180);this.skids.frustumCulled=false;this.scene.add(this.skids);this.skidCursor=0;this.skidDistance=null;for(let i=0;i<180;i++)this.skids.setMatrixAt(i,this.skidTransform.matrix);
  this.lightOffset=new T.Vector3(-220,500,-180);const lightZ=this.lightOffset.clone().normalize();this.lightRight=new T.Vector3().crossVectors(up,lightZ).normalize();this.lightUp=new T.Vector3().crossVectors(lightZ,this.lightRight);this.lightAnchor=new T.Vector3();
  this.cameraInitialized=false;
 }
 addSky(){
  const isNight=this.track.config.id==='aurora';
  const sunDir=new T.Vector3(-0.38,0.34,-0.86).normalize();
  const dome=new T.Mesh(new T.SphereGeometry(12000,32,20),new T.ShaderMaterial({
   side:T.BackSide,depthWrite:false,
   uniforms:{
    top:{value:new T.Color(isNight?0x0f1f38:0x3f7fa8)},
    bottom:{value:new T.Color(this.track.config.sky)},
    sunColor:{value:new T.Color(isNight?0xdce6ff:0xffe4b3)},
    sunDir:{value:sunDir},
    time:{value:0},
   },
   vertexShader:'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'uniform vec3 top,bottom,sunColor,sunDir;uniform float time;varying vec3 v;void main(){vec3 d=normalize(v);float h=clamp(d.y*1.45,0.,1.);vec3 sky=mix(bottom,top,pow(h,0.72));float horizonGlow=pow(1.0-clamp(abs(d.y),0.,1.),5.5);sky=mix(sky,sunColor,horizonGlow*0.28);float sunAmt=max(dot(d,sunDir),0.);sky+=sunColor*(pow(sunAmt,8.)*0.28+pow(sunAmt,42.)*0.32+pow(sunAmt,220.)*1.05);if(d.y>0.025){vec2 cuv=d.xz/(d.y+0.16)*1.25+vec2(time*0.009,time*0.0035);float c1=sin(cuv.x*2.1)*0.48+sin(cuv.y*2.8+cuv.x*0.9)*0.32+sin(cuv.x*5.1-cuv.y*4.2)*0.2;float c2=sin(cuv.x*4.7+cuv.y*1.8-time*0.014)*0.35+cos(cuv.y*6.3-cuv.x*3.1)*0.25;float cl=smoothstep(0.32,0.88,c1+c2*0.45);float rim=smoothstep(0.2,0.65,sunAmt)*0.45+0.55;vec3 cloudCol=mix(vec3(0.86,0.92,0.97),sunColor,rim*0.48);sky=mix(sky,cloudCol,cl*smoothstep(0.025,0.22,d.y)*0.34);}gl_FragColor=vec4(sky,1.);}'
  }));
  dome.position.set(0,0,-2200);this.skyDome=dome;this.scene.add(dome);
  let sun=new T.Mesh(new T.SphereGeometry(95,24,16),new T.MeshBasicMaterial({color:isNight?0xe5e5ff:0xfff1d4,fog:false}));sun.position.set(-3400,2950,-7400);this.scene.add(sun);
  if(isNight){
   const pos=[],cols=[];for(let i=0;i<900;i++){const x=(this.random()-.5)*12000,y=1800+this.random()*3800,z=-3500-this.random()*5500;pos.push(x,y,z);const c=.5+this.random()*.5;cols.push(c,c,c);}let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(cols,3));this.scene.add(new T.Points(g,new T.PointsMaterial({size:4.5,vertexColors:true,fog:false})));
   const ag=new T.PlaneGeometry(9800,720,120,12);let a=ag.attributes.position;for(let i=0;i<a.count;i++){let x=a.getX(i),y=a.getY(i);a.setZ(i,Math.sin(x*.0015)*460);a.setY(i,y+Math.sin(x*.0011)*380);}const am=new T.ShaderMaterial({transparent:true,side:T.DoubleSide,depthWrite:false,uniforms:{time:{value:0}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 v;uniform float time;void main(){float a=sin(v.y*3.14159)*(.20+.16*sin(v.x*42.+time*.22));gl_FragColor=vec4(mix(vec3(.08,.92,.68),vec3(.52,.28,.92),v.y),a);}'});this.aurora=new T.Mesh(ag,am);this.aurora.position.set(0,1700,-6800);this.scene.add(this.aurora);
  }else this.aurora=null;
 }
 terrainHeight(x,z){
  let nearest=Infinity,roadY=80,rx=0,roadIndex=0;const samples=this.track.roadSamples||this.track.samples;for(let i=0;i<samples.length;i+=10){let p=samples[i].p,d=(p.x-x)**2+(p.z-z)**2;if(d<nearest){nearest=d;roadY=p.y;rx=p.x;roadIndex=i;}}
  const d=Math.sqrt(nearest),wave=Math.sin(x*.004+z*.0018)*75+Math.cos(z*.003-x*.002)*60+Math.sin(x*.019+z*.007)*15;
  let base=roadY-15+wave+Math.max(0,x-rx)*.25-Math.max(0,rx-x)*.38;
  if(x<rx-500)base=-35+wave*.12;
  const finish=roadIndex>this.track.count-45;const f=clamp((d-(finish?75:18))/(finish?170:105),0,1),sm=f*f*(3-2*f);return (roadY-2)*(1-sm)+base*sm;
 }
 addTerrain(){
  const len=-Math.min(...this.track.config.points.map(p=>p[2]))+1600;
  const geo=new T.PlaneGeometry(6000,len,170,Math.round(len/32));geo.rotateX(-Math.PI/2);geo.translate(100,0,-len/2+650);const a=geo.attributes.position,colors=[],base=new T.Color(this.track.config.ground),rock=new T.Color(0x727e80),snow=new T.Color(0xe2ecec);
  for(let i=0;i<a.count;i++){const x=a.getX(i),z=a.getZ(i),y=this.terrainHeight(x,z);a.setY(i,y);let c=base.clone();if(y>230)c.lerp(rock,clamp((y-230)/95,0,.82));if(y>310)c.lerp(snow,clamp((y-310)/105,0,1));c.multiplyScalar(.86+this.random()*.22);colors.push(c.r,c.g,c.b);}carveRoadClearance(geo,this.track);this.terrainGeometry=geo;geo.computeVertexNormals();geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));const terrain=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:1}));terrain.receiveShadow=true;this.scene.add(terrain);
  const isNight=this.track.config.id==='aurora';
  const waterGeo=new T.PlaneGeometry(20000,20000,1,1);waterGeo.rotateX(-Math.PI/2);
  const waterMat=new T.ShaderMaterial({
   transparent:true,
   uniforms:{
    time:{value:0},
    deepColor:{value:new T.Color(isNight?0x0d2840:0x1b526d)},
    shallowColor:{value:new T.Color(isNight?0x225a7a:0x3f8fa6)},
    sunColor:{value:new T.Color(isNight?0xcad8ff:0xffe9c2)},
    sunDir:{value:new T.Vector3(-0.38,0.34,-0.86).normalize()},
   },
   vertexShader:'varying vec3 vWorld;void main(){vec4 wp=modelMatrix*vec4(position,1.);vWorld=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}',
   fragmentShader:'uniform float time;uniform vec3 deepColor,shallowColor,sunColor,sunDir;varying vec3 vWorld;void main(){vec3 V=normalize(cameraPosition-vWorld);float w1=sin(vWorld.x*0.038+time*1.05+vWorld.z*0.024);float w2=cos(vWorld.z*0.052-time*0.82+vWorld.x*0.019);float w3=sin((vWorld.x+vWorld.z)*0.095-time*1.45)*0.5;vec3 N=normalize(vec3((w1+w3*0.4)*0.058,1.0,(w2-w3*0.35)*0.058));float fres=pow(1.0-max(dot(N,V),0.0),3.4);float depth=0.38+0.28*sin(vWorld.x*0.008+vWorld.z*0.011)+0.12*w3;vec3 col=mix(deepColor,shallowColor,clamp(depth,0.0,1.0));vec3 skyTint=mix(shallowColor*1.35,sunColor*0.92,0.45);col=mix(col,skyTint,fres*0.58);vec3 H=normalize(sunDir+V);float spec=pow(max(dot(N,H),0.0),110.0)*0.95+pow(max(dot(N,H),0.0),28.0)*0.18;col+=sunColor*spec;gl_FragColor=vec4(col,0.94);}'
  });
  this.water=new T.Mesh(waterGeo,waterMat);this.water.position.set(-1400,-3,-2900);this.scene.add(this.water);
  // A separate western wall makes the water read as a fjord rather than an open ocean.
  for(let i=0;i<50;i++){const x=i<25?-2200-this.random()*1400:1350+this.random()*2200,z=900-this.random()*(len+2200),h=420+this.random()*1250;const radius=380+this.random()*780;if(this.track.distanceToRoad(x,z)>radius+h*.10+110)this.mountain(x,z,h,radius);}
 }
 mountain(x,z,h,r){
  const geometry=new T.ConeGeometry(r,h,7,6);
  const positions=geometry.attributes.position,colors=[];
  const night=this.track.config.id==='aurora';
  const stone=new T.Color(night?0x617082:0x79928e),snow=new T.Color(night?0xc9d8e6:0xe2eeec),shade=new T.Color();
  for(let i=0;i<positions.count;i++){
   const px=positions.getX(i),py=positions.getY(i),pz=positions.getZ(i);
   positions.setX(i,px+Math.sin(py*.015)*h*.06);
   positions.setZ(i,pz+Math.cos(py*.011)*h*.04);
   const localHeight=py/h+.5;
   const vein=Math.sin(px*.018+pz*.011)*.06+Math.sin(pz*.027)*.03;
   const snowline=(night?.48:.56)+vein;
   shade.copy(stone).multiplyScalar(.92+vein).lerp(snow,T.MathUtils.smoothstep(localHeight,snowline,snowline+.16));
   colors.push(shade.r,shade.g,shade.b);
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const mountain=new T.Mesh(geometry,material(0xffffff,{vertexColors:true,flatShading:true}));
  mountain.position.set(x,h/2-20,z);
  mountain.rotation.y=this.random()*6;
  this.scene.add(mountain);
 }
 roadStrip(left,right,height,mat){const positions=[],uvs=[],indices=[];for(let i=0;i<this.track.roadSamples.length;i++){let {p,r}=this.track.roadSamples[i];positions.push(p.x+r.x*left,p.y+height,p.z+r.z*left,p.x+r.x*right,p.y+height,p.z+r.z*right);uvs.push(0,i/3,1,i/3);if(i<this.track.roadSamples.length-1){let a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));g.setIndex(indices);g.computeVertexNormals();let mesh=new T.Mesh(g,mat);mesh.receiveShadow=true;this.scene.add(mesh);return mesh;}
 addRoad(){
  const w=this.track.config.width/2;
  this.roadStrip(-w-1.3,w+1.3,-.22,material(0x455863));this.roadStrip(-w,w,0,this.makeRoadMaterial());this.roadStrip(-w+.7,-w+1,.025,material(0xebf2e9));this.roadStrip(w-1,w-.7,.025,material(0xebf2e9));
  const n=Math.ceil(this.track.roadLength/7),red=material(0xea7258),white=material(0xe7e9dc),steel=material(0x769298,{metalness:.6,roughness:.4});
  let posts=new T.InstancedMesh(new T.BoxGeometry(.4,1.8,.45),steel,n*2),rails=new T.InstancedMesh(new T.BoxGeometry(.4,.35,7.3),steel,n*2),curbs=[new T.InstancedMesh(new T.BoxGeometry(1.05,.18,7.1),red,n+2),new T.InstancedMesh(new T.BoxGeometry(1.05,.18,7.1),white,n+2)];let dummy=new T.Object3D();
  for(let i=0;i<n;i++){let f=this.track.at(i*7),yaw=-f.yaw;for(let side of [-1,1]){dummy.position.copy(f.p).addScaledVector(f.r,side*(w+.2));dummy.position.y+=.8;dummy.rotation.set(0,yaw,0);dummy.updateMatrix();posts.setMatrixAt(i*2+(side+1)/2,dummy.matrix);dummy.position.y+=.45;dummy.rotation.x=Math.asin(f.t.y);dummy.updateMatrix();rails.setMatrixAt(i*2+(side+1)/2,dummy.matrix);dummy.position.copy(f.p).addScaledVector(f.r,side*(w-.4));dummy.position.y+=.08;dummy.updateMatrix();curbs[i%2].setMatrixAt(Math.floor(i/2)*2+(side+1)/2,dummy.matrix);}}
  curbs[0].count=Math.ceil(n/2)*2;curbs[1].count=Math.floor(n/2)*2;
  for(let obj of [posts,rails,...curbs]){obj.receiveShadow=true;this.scene.add(obj);}
  const lineMat=material(0x879b9e);let marks=new T.InstancedMesh(new T.BoxGeometry(.18,.04,4),lineMat,Math.ceil(this.track.roadLength/15));for(let i=0;i<marks.count;i++){let f=this.track.at(i*15);dummy.position.copy(f.p);dummy.position.y+=.025;dummy.rotation.set(Math.asin(f.t.y),-f.yaw,0);dummy.updateMatrix();marks.setMatrixAt(i,dummy.matrix);}this.scene.add(marks);
  this.arch(8,'OUS · FJORDSPRINT',0x6ec1e4);for(let i=0;i<this.track.checkpoints.length;i++)this.arch(this.track.checkpoints[i],`OUS PORT 0${i+1}`,0x6ec1e4);this.arch(this.track.length,'OUS · MÅL / FINISH',0xffc375);this.sign(this.track.length-300,'MÅL 300 M',0xffc375);this.sign(this.track.length-100,'MÅL 100 M',0xffc375);
  for(let s of this.track.pads){let f=this.track.at(s),g=new T.Group();g.position.copy(f.p);g.rotation.y=-f.yaw;g.rotation.x=Math.asin(f.t.y);box(g,9,.035,16,material(0x68eed2,{emissive:0x29c5a0,emissiveIntensity:.55}),0,.035,0);for(let i=-5;i<=5;i+=4){let a=box(g,4.5,.05,.35,material(0xeaffdc),-1.45,.09,i);a.rotation.y=-.55;let b=box(g,4.5,.05,.35,material(0xeaffdc),1.45,.09,i);b.rotation.y=.55;}this.scene.add(g);}
  for(let s of this.track.jumps){this.sign(s-65,'HOPP',0xffc475);const positions=[],indices=[],colors=[];for(let i=0;i<=14;i++){const rs=s-28+i*2-.01,f=this.track.at(rs),height=this.track.rampHeight(rs)+.06;for(let side of [-1,1]){positions.push(f.p.x+f.r.x*w*.9*side,f.p.y+height,f.p.z+f.r.z*w*.9*side);const c=new T.Color(i%4===0?0x38434b:0xf3bf79);colors.push(c.r,c.g,c.b);}if(i<14){let k=i*2;indices.push(k,k+1,k+2,k+1,k+3,k+2);}}let geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.setIndex(indices);geometry.computeVertexNormals();let mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.6}));mesh.castShadow=true;mesh.receiveShadow=true;this.scene.add(mesh);}
  for(let s=120;s<this.track.length-60;s+=110){let c=this.track.curvature(s+25);if(Math.abs(c)>.0022)this.sign(s, c>0?'› › ›':'‹ ‹ ‹',0xf9dc92,Math.sign(c));}
 }
 arch(s,label,color){const f=this.track.at(s),g=new T.Group(),w=this.track.config.width+3,mat=material(0x15313e),trim=material(color,{emissive:color,emissiveIntensity:.22});box(g,1.1,9,1.6,mat,-w/2,4.1,0);box(g,1.1,9,1.6,mat,w/2,4.1,0);box(g,w+1.1,2,1.6,mat,0,8.6,0);box(g,w, .18,1.8,trim,0,7.55,0);for(let x of [-w/2,w/2])box(g,.18,6.9,1.65,trim,x,3.6,.02);let banner=new T.Mesh(new T.PlaneGeometry(w-2,1.7),new T.MeshBasicMaterial({map:textTexture(label),side:T.DoubleSide}));banner.position.set(0,8.55,.82);g.add(banner);g.position.copy(f.p);g.rotation.y=-f.yaw;this.scene.add(g);this.markers.push(g);}
 sign(s,text,color,side=1){const f=this.track.at(s),g=new T.Group(),w=this.track.config.width/2;box(g,.25,5,.25,material(0x576c71),0,2.2,0);let sign=new T.Mesh(new T.PlaneGeometry(7,2),new T.MeshBasicMaterial({map:textTexture(text,'#172e3b','#ffdc91',512,128),side:T.DoubleSide}));sign.position.y=4.6;g.add(sign);g.position.copy(f.p).addScaledVector(f.r,(w+3.8)*side);g.rotation.y=-f.yaw;this.scene.add(g);}
 addScenery(){
  let treeG=new T.ConeGeometry(1,1,6),treeM=material(this.track.config.id==='aurora'?0x214a4e:0x234e44,{flatShading:true}),trunkM=material(0x5c5443);const n=650,trees=new T.InstancedMesh(treeG,treeM,n*2),trunks=new T.InstancedMesh(new T.CylinderGeometry(.35,.5,1,5),trunkM,n),dummy=new T.Object3D();
  for(let i=0;i<n;i++){let s=this.random()*this.track.length,f=this.track.at(s),offset=(35+this.random()*330)*(this.random()<.45?-1:1),x=f.p.x+f.r.x*offset,z=f.p.z+f.r.z*offset,y=groundHeight(this.terrainGeometry,x,z),h=7+this.random()*17;if(y<2||y>350||this.track.distanceToRoad(x,z)<this.track.config.width/2+8)h=0;dummy.rotation.set(0,this.random()*6,0);dummy.position.set(x,y+h*.38,z);dummy.scale.set(h*.30,h,h*.30);dummy.updateMatrix();trees.setMatrixAt(i*2,dummy.matrix);dummy.position.y=y+h*.72;dummy.scale.set(h*.23,h*.74,h*.23);dummy.updateMatrix();trees.setMatrixAt(i*2+1,dummy.matrix);dummy.position.y=y+h*.12;dummy.scale.set(1,h*.35,1);dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);}trees.castShadow=true;trees.receiveShadow=true;this.scene.add(trees,trunks);
  const rockG=new T.IcosahedronGeometry(1,0),rockM=material(0x84948f,{flatShading:true});let rocks=new T.InstancedMesh(rockG,rockM,180);for(let i=0;i<180;i++){const s=this.random()*this.track.length,f=this.track.at(s),off=(28+this.random()*110)*(this.random()>.5?1:-1),p=f.p.clone().addScaledVector(f.r,off),size=this.track.distanceToRoad(p.x,p.z)<this.track.config.width/2+12?0:2+this.random()*8;dummy.position.set(p.x,groundHeight(this.terrainGeometry,p.x,p.z),p.z);dummy.scale.set(size,size*.8,size*.7);dummy.rotation.set(this.random(),this.random()*6,0);dummy.updateMatrix();rocks.setMatrixAt(i,dummy.matrix);}this.scene.add(rocks);
  this.cabins=addRoadsideCabins(this.scene,this.track,this.terrainGeometry);
  // Support piers emphasize the engineered road along the steep mountain wall.
  let pierMat=material(0x78898b);for(let s=70;s<this.track.length;s+=80){let f=this.track.at(s);for(let side of [-1,1]){let p=f.p.clone().addScaledVector(f.r,side*(this.track.config.width/2-2));box(this.scene,2.2,30,2.2,pierMat,p.x,p.y-16,p.z);}}
  // A tall waterfall on the western cliffs, visible on the climbing leg.
  const wf=this.track.at(this.track.length*.40),wp=wf.p.clone().addScaledVector(wf.r,-115);let fall=new T.Mesh(new T.PlaneGeometry(10,105),new T.MeshStandardMaterial({color:0xd5eeea,transparent:true,opacity:.63,roughness:.18,side:T.DoubleSide}));fall.position.set(wp.x,Math.max(55,wp.y-35),wp.z);fall.rotation.y=-wf.yaw;this.scene.add(fall);
 }
 makeCar(ghost){let g=new T.Group();const teal=ghost?material(0xb3cbff,{metalness:.36,roughness:.3,transparent:true,opacity:.30}):new T.MeshPhysicalMaterial({color:0x82eee0,metalness:.38,roughness:.22,clearcoat:1.0,clearcoatRoughness:.09,envMapIntensity:1.15}),dark=material(0x152934,{metalness:.62,roughness:.22,transparent:ghost,opacity:ghost?.20:1}),glass=material(0x1e4c62,{metalness:.88,roughness:.08,transparent:ghost,opacity:ghost?.2:1}),red=material(0xff7055,{emissive:0xff3421,emissiveIntensity:.6,transparent:ghost,opacity:ghost?.3:1});
  g.userData.paint=teal;g.userData.rearLight=red;box(g,2.8,.7,4.7,teal,0,.8,0);box(g,2.5,.2,5,dark,0,.47,0);box(g,2.3,.52,1.8,glass,0,1.38,-.15);box(g,2.4,.12,1.6,teal,0,1.69,0);box(g,.42,.045,4.72,dark,0,1.17,0);box(g,3.2,.16,.75,dark,0,1.55,2.05);for(let x of [-1,1])box(g,.15,.75,.18,dark,x,1.18,2.05);
  const tire=material(0x111d25,{roughness:.88,transparent:ghost,opacity:ghost?.22:1}),hub=material(0xb9d3cf,{metalness:.8,roughness:.3,transparent:ghost,opacity:ghost?.22:1});g.userData.wheels=[];for(let x of [-1.45,1.45])for(let z of [-1.48,1.55]){let w=new T.Group(),mesh=new T.Mesh(new T.CylinderGeometry(.58,.58,.44,16),tire);mesh.rotation.z=Math.PI/2;w.add(mesh);let h=new T.Mesh(new T.CylinderGeometry(.31,.31,.455,8),hub);h.rotation.z=Math.PI/2;w.add(h);w.position.set(x,.58,z);g.add(w);g.userData.wheels.push(w);}
  const light=material(0xfaffde,{emissive:0xf1ffd9,emissiveIntensity:1.5,transparent:ghost,opacity:ghost?.2:1});for(let x of [-.95,.95]){box(g,.65,.17,.08,light,x,.9,-2.39);box(g,.55,.12,.08,red,x,.93,2.38);}let badge=new T.Mesh(new T.PlaneGeometry(.78,.62),new T.MeshBasicMaterial({map:textTexture('07','#153441','#ddfff1',128,128),transparent:ghost,opacity:ghost?.25:1}));badge.rotation.x=-Math.PI/2;badge.position.set(0,1.18,-1.6);g.add(badge);if(ghost)g.traverse(o=>{if(o.isMesh){o.castShadow=false;o.material.depthWrite=false;}});return g;
 }
 placeCar(obj,state){const f=this.track.at(state.s);obj.position.copy(f.p).addScaledVector(f.r,state.x);obj.position.y+=.13+(state.rideHeight??(state.air+this.track.rampHeight(state.s)));obj.rotation.set((Math.asin(f.t.y)+(state.rampPitch??(this.track.rampHeight(state.s)>0?.114:0)))*Math.cos(state.heading),-f.yaw-state.heading,-state.steer*.05+(state.stagger>0?Math.sin(state.time*25)*.09*Math.min(1,state.stagger):0));for(let w of obj.userData.wheels||[]){w.rotation.x=-state.s*.8;if(w.position.z<0)w.rotation.y=-state.steer*.25;}if(obj.userData.rearLight)obj.userData.rearLight.emissiveIntensity=state.braking?2.2:.6;return f;}
 updateSkids(state,mode){
  if(mode!=='race'||state.drift<.35||state.air>.1||state.speed<16){this.skidDistance=null;return;}
  const start=this.skidDistance??state.s;
  const distance=state.s-start;
  if(distance<0||distance>12){this.skidDistance=state.s;return;}
  if(this.skidDistance===null)this.skidDistance=state.s;
  if(distance<1.35)return;
  const d=this.skidTransform;
  d.scale.setScalar(1);
  for(let at=start+1.35;at<=state.s;at+=1.35){
   const f=this.track.at(at-1.5);
   for(const side of [-1,1]){
    d.position.copy(f.p).addScaledVector(f.r,state.x+side*1.42);
    d.position.y+=.045;
    d.rotation.set(-Math.PI/2,0,-f.yaw-(state.travelHeading??state.heading));
    d.updateMatrix();this.skids.setMatrixAt(this.skidCursor++%180,d.matrix);
   }
   this.skidDistance=at;
  }
  this.skids.instanceMatrix.needsUpdate=true;
 }
 render(state,dt,mode,options={}){
  this.totalTime+=dt;this.living.update(this.totalTime,state.s);this.details.update(this.totalTime,state.s);this.updateMascots(state,mode,options.encounters||[]);const menu=mode==='menu',f=this.placeCar(this.car,options.motion===false?{...state,stagger:0}:state),speed=state.speed||0;this.carShadow.position.copy(this.car.position);this.carShadow.position.y=f.p.y+.05;this.carShadow.material.opacity=.24/(1+state.air*.3);
  this.raceEffects.update(state,dt,mode,options.motion!==false,f);this.updateSkids(state,mode);
  let desired,target;
  if(menu){const angle=.30+Math.sin(this.totalTime*.13)*.10;desired=f.p.clone().addScaledVector(f.t,-19).addScaledVector(f.r,10+(options.motion===false?0:Math.sin(this.totalTime*.12)*3));desired.y+=9;target=f.p.clone().addScaledVector(f.t,23);target.y+=2;}
  else if(options.camera==='hood'){desired=this.car.position.clone().addScaledVector(f.t,1.3);desired.y+=1.35;target=this.track.position(Math.min(state.s+60,this.track.roadLength),state.x*.5,2);}
  else{desired=this.car.position.clone().addScaledVector(f.t,-12-speed*.055).addScaledVector(f.r,-state.heading*3);desired.y+=6+speed*.018;target=this.track.position(Math.min(state.s+23+speed*.18,this.track.roadLength),state.x*.6,2.0);}
  if(!this.cameraInitialized){this.camera.position.copy(desired);this.camTarget.copy(target);this.cameraInitialized=true;}else{const smooth=1-Math.exp(-dt*(menu?2:9));this.camera.position.lerp(desired,smooth);this.camTarget.lerp(target,1-Math.exp(-dt*12));}
  this.camera.lookAt(this.camTarget);const fov=options.motion===false?62:62+speed*.1+(state.boosting?5:0);this.camera.fov+=(fov-this.camera.fov)*Math.min(1,dt*4);this.camera.updateProjectionMatrix();
  const texel=180/this.sun.shadow.mapSize.x;this.lightAnchor.copy(this.car.position);const rx=this.lightAnchor.dot(this.lightRight),uy=this.lightAnchor.dot(this.lightUp);this.lightAnchor.addScaledVector(this.lightRight,Math.round(rx/texel)*texel-rx).addScaledVector(this.lightUp,Math.round(uy/texel)*texel-uy);this.sun.position.copy(this.lightAnchor).add(this.lightOffset);this.sun.target.position.copy(this.lightAnchor);if(this.aurora)this.aurora.material.uniforms.time.value=this.totalTime;this.renderer.render(this.scene,this.camera);
 }
 addMascots(){
  this.mascots={};
  for(const kind of ['riks','arkiv']){
   const mascot=createMascot(kind);mascot.scale.setScalar(2.2);this.scene.add(mascot);
   const label=new T.Sprite(new T.SpriteMaterial({map:textTexture(mascotNames[kind],'#102b3dee',kind==='riks'?'#ffe2a3':'#a4ffea',1024,128),depthTest:false}));label.scale.set(17,2.1,1);this.scene.add(label);
   const color=kind==='riks'?0xffd278:0x7dffda;
   const ring=new T.Mesh(new T.RingGeometry(3.6,4.3,40),new T.MeshBasicMaterial({color,transparent:true,opacity:.8,side:T.DoubleSide,depthWrite:false}));ring.rotation.x=-Math.PI/2;this.scene.add(ring);
   const parcel=new T.Group();box(parcel,3.8,1.6,2.8,material(color,{emissive:color,emissiveIntensity:.3}),0,.8,0);const mark=new T.Sprite(new T.SpriteMaterial({map:textTexture('?','#163444','#fff4ce',128,128)}));mark.position.y=2.4;mark.scale.set(2,2,1);parcel.add(mark);this.scene.add(parcel);
   this.mascots[kind]={mascot,label,ring,parcel};
  }
 }
 updateMascots(state,mode,encounters){
  for(const [kind,v] of Object.entries(this.mascots)){
   const e=encounters.find(e=>e.kind===kind&&e.phase==='warning'),ambient=mode==='menu';
   v.mascot.visible=v.label.visible=!!e||ambient;v.ring.visible=v.parcel.visible=!!e;if(!e&&!ambient)continue;
   const s=e?e.s:state.s+55+(kind==='arkiv'?25:0),x=e?e.x:(kind==='arkiv'?14:-14),f=this.track.at(s),age=e?e.age:this.totalTime;
   v.mascot.position.copy(f.p).addScaledVector(f.r,x+Math.sin(age*1.8)*2.4);v.mascot.position.y+=16+Math.sin(age*2)*1.2;v.mascot.rotation.set(.07*Math.sin(age*2),Math.PI-f.yaw,.1*Math.sin(age*2));
   v.mascot.userData.wings?.forEach((w,i)=>w.rotation.z=Math.sin(age*7)*(i?-.45:.45));v.label.position.copy(v.mascot.position);v.label.position.y+=5.5;
   if(e){v.ring.position.copy(f.p).addScaledVector(f.r,x);v.ring.position.y+=.14;v.ring.material.opacity=.55+Math.sin(age*9)*.2;v.parcel.position.copy(v.ring.position);v.parcel.position.y+=Math.max(0,14-12*Math.max(0,age-.45)**2);v.parcel.rotation.y=-f.yaw+Math.sin(age*3)*.12;}
  }
 }
 setGhost(state){this.ghost.visible=!!state;if(state)this.placeCar(this.ghost,{...state,steer:0});}
}


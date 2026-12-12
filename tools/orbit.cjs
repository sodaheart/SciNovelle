// Offline procedural key art. Deterministic sphere lighting, dust disk and stellar field.
// node tools/orbit.cjs (Chrome, playwright). Only the resulting WebP is needed at runtime.
const {chromium}=require("playwright"),fs=require("node:fs");
(async()=>{
 const b=await chromium.launch({channel:"chrome"});
 try{
 const p=await b.newPage();
 const art=await p.evaluate(()=>{
  const c=document.createElement("canvas"),g=c.getContext("2d");
  c.width=3200;c.height=2000;
  let seed=1217;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  const table=Float32Array.from({length:262144},rnd);
  const {cos,sin,abs,exp,sqrt,max,min,pow,atan2,PI}=Math;
  const smooth=t=>t*t*(3-2*t);
  const sat=t=>min(1,max(0,t));
  function noise(x,y) {
   const a=Math.floor(x),d=Math.floor(y),u=smooth(x-a),v=smooth(y-d);
   const i=(d&511)<<9,j=((d+1)&511)<<9,k=a&511,l=(a+1)&511;
   return (table[i+k]*(1-u)+table[i+l]*u)*(1-v)+(table[j+k]*(1-u)+table[j+l]*u)*v;
  }
  function cloud(x,y,n=6){
   let v=0,a=.54;
   while(n--){v+=a*noise(x,y);a*=.48;const h=x;x=x*1.72-y*1.26+6;y=h*1.26+y*1.72;}
   return v;
  }
  const im=g.createImageData(c.width,c.height),data=im.data,tilt=.405,C=cos(tilt),S=sin(tilt);
  let i=0;
  for(let j=0;j<c.height;j++)for(let k=0;k<c.width;k++){
   let x=(k-1600)/534,y=(j-1000)/534;
   const X=x*C-y*S,Y=x*S+y*C;
   const r=sqrt(x*x+y*y),d=r-1,rd=sqrt(X*X+Y*Y/.049),z=sqrt(max(0,1-r*r));
   const v=noise(k*12.67,j*61.31),grain=rnd();
   const fade=1-smooth(sat((r-1.22)/1.86));
   const f=cloud(X*2+4,Y*3+7),dust=cloud(X*3+f*4,Y*6+f*6,7);
   const neb=pow(sat(dust*1.26),4)*exp(-abs(Y)*2.35)*fade;
   let R=.016+.19*neb,G=.021+.21*neb,B=.057+.66*neb;
   let a=sat(-.58*x-.83*y+.22),glow=(.08+.92*a)*fade;
   let violet=sat(.4+X*.5);
   R+=glow*(.075+.31*violet)*exp(-abs(d)*3.1);
   G+=glow*.24*exp(-abs(d)*4);
   B+=glow*.66*exp(-abs(d)*3);
   if(r<=1){
    // Curved atmospheric bands projected onto a rotating sphere.
    const u=atan2(X,z)*.74, h=Y*.958+z*.28;
    const swirl=cloud(4*u+7,h*10,8);
    const t=h+.115*(swirl-.51)+.013*sin(14*u+12*h);
    const w=cloud(6*u+swirl*4,t*45+3*swirl,7);
    let surface=.39+.30*sin(20*t+sin(5*u)*.32)+.15*sin(72*t)+.08*sin(183*t+w*2.5)+.1*sin(600*t)+.47*(w-.4);
    let light=pow(sat(-x*.71-y*.68-z*.34+.07),.9),glint=pow(1-z,3);
    const eclipse=1-.55*exp(-abs(h-.52)*29);
    const lit=(.44+surface*.74)*light*eclipse*(.67+.53*w),lava=pow(sat(f*1.7-.4),4);
    const blue=sat(-Y+.4),reflection=pow(1-z,2)*(.15+.85*sat(.7*x+y*.2));
    R=.014+(.14+.11*lava)*lit+.12*reflection+.016*surface;
    G=.014+(.25+.11*lava)*lit+.075*reflection+.013*surface;
    B=.047+(.62+.19*lava)*lit+.30*reflection+.048*surface;
    const amber=exp(-abs(t+.34)*9)*light*(w+.12);
    R+=amber*.65;G+=amber*.21;B+=amber*.07;
    R+=glint*.28*a;G+=glint*.48*a;B+=glint*.59*a;
   }
   const rim=(.04+a)*(.45*exp(-abs(d)*49)+1.26*exp(-abs(d)*270)+.23*exp(-abs(d)*11));
   R+=rim*.46;G+=rim*.74;B+=rim*1.25;
   if(rd>1.235&&rd<3.1&&(r>=1||Y>0)){
    const structure=.5*noise(rd*88,11)+.29*noise(rd*412,71)+.21*noise(rd*937,23);
    const phi=atan2(Y*4.517,X);
    let rad=exp(-abs(rd-1.52)*5)*.28 + .53*exp(-abs(rd-1.364)*100)+.44*exp(-abs(rd-1.43)*48)+.36*exp(-abs(rd-1.704)*23)+.48*exp(-abs(rd-1.90)*100)+.33*exp(-abs(rd-2.24)*210)+.027;
    rad+=rd>1.47&&rd<1.64?.44:0;
    rad+=rd>1.81&&rd<1.99?.14:0;
    rad*=1-.90*exp(-abs(rd-1.571)*195);
    let j=(.27+1.62*structure)*(.79+.45*grain)*rad;
    const q=.28+.59*abs(cos(phi))+.15*noise(rd*23,phi*34);
    j*=(q+.8*exp(-abs(phi-2.25)*1.45))*(1-smooth(sat(rd-2.07)));
    const hot=sat(.31-.65*X);
    R+=j*(.44+.54*hot);G+=j*(.38+.29*hot);B+=j*(1.22-.49*hot);
   }
   let haze=exp(-abs(rd-1.53)*3.3)*.27;
   if(r<1&&Y<0)haze=0;
   R+=haze*.8;G+=haze*.45;B+=haze*1.15;
   const fx=x+.707, fy=y+.707,dist=sqrt(fx*fx+fy*fy);
   const burst=.52*exp(-dist*5)+.85*exp(-dist*15)+2*exp(-dist*68)+exp(-abs(fy)*290-abs(fx)*5)*.85;
   R+=burst*.75;G+=burst;B+=burst*1.33;
   const fx2=X+1.2,fy2=Y-.21;
   const flare=.67*exp(-sqrt(fx2*fx2+fy2*fy2)*7);
   R+=flare;G+=flare*.42;B+=flare*.17;
   const gr=(v+grain-1)*(.019+.025*G);
   data[i++]=255*(R+gr);data[i++]=255*(G+gr);data[i++]=255*(B+gr);data[i++]=255;
  }
  g.putImageData(im,0,0);g.globalCompositeOperation="lighter";
  for(let i=0;i<39000;i++){
   const x=rnd()*3200,y=rnd()*2000;
   const u=(x-1600)/534,v=(y-1000)/534,Y=S*u+C*v,X=C*u-S*v;
   if(u*u+v*v<1.001)continue;
   const field=exp(-abs(Y)*3);
   if(rnd()>.10+field*.84)continue;
   const radius=.24+pow(rnd(),8)*1.76;
   g.fillStyle=i%3?"#aacdff":"#ffb584";g.globalAlpha=(.08+rnd()*.74);
   g.beginPath();g.arc(x,y,radius,0,7);g.fill();
   if(radius>1.72){
    const grad=g.createRadialGradient(x,y,0,x,y,12);grad.addColorStop(0,"#777fffaa");grad.addColorStop(1,"#4444ff00");
    g.fillStyle=grad;g.fillRect(x-12,y-12,24,24);
   }
  }
  return c.toDataURL("image/webp",.96).split(",")[1];
 });
 fs.writeFileSync("static/orbit.webp",Buffer.from(art,"base64"));console.log(art.length)
 }finally{await b.close()}
})()

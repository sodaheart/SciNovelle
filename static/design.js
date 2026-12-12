// One geometry path for the editor, local preview, visual review and PowerPoint.
// The chapter name is metadata. All factual content remains in editable blocks.
const frames={
 classic:"经典图文",portrait:"左图右文",feature:"图鉴特写",horizon:"横幅聚焦",
 atlas:"画册跨页",encore:"收束提问",landscape:"流域插画",botanic:"植物插画",
 prism:"光谱插画",circuit:"电路插画",sequence:"行星次序",
 trail:"横向推演",duel:"双向对照",wheel:"循环机制",constellation:"并列图谱",
 manifesto:"概念海报",ledger:"逐项讲解"
};
function scene(c,d,i,pack=false){
  const s=d.slides[i];
  if (s.composition && (!Object.hasOwn(frames,s.composition) ||
      (s.composition==="sequence" && (d.mode!=="本地示例" || d.topic!=="探索太阳系")) ||
      (s.composition==="duel" && s.diagram?.labels?.length!==2))) {
    const copy={...d,slides:d.slides.slice()};copy.slides[i]={...s,composition:"classic"};
    return classicScene(c,copy,i,pack);
  }
  return classicScene(c,d,i,pack);
}
function compose({c,g,d,s,i,block,art,astro,blocks}){
 const [,dark,mid,accent,light,pale]=palettes[d.theme],white="#ffffff",ink="#111a2d";
 const frame=s.composition,labels=s.diagram?.labels||[],kind=s.diagram?.kind;
 const paper=["portrait","atlas","ledger","duel","sequence"].includes(frame) ||
   (s.layout==="story" && ["trail","wheel","constellation"].includes(frame));
 const text=paper?dark:white,muted=paper?"#39465d":"#e2e6fa",key=paper?mid:light;
 const pi=Math.PI, sin=Math.sin,cos=Math.cos;
 function grad(x,y,X,Y,a,b){const l=g.createLinearGradient(x,y,X,Y);l.addColorStop(0,a);l.addColorStop(1,b);return l;}
 function rect(x,y,w,h,f,r=0){g.fillStyle=f;g.beginPath();g.roundRect(x,y,w,h,r);g.fill();}
 function circle(x,y,r,f){g.fillStyle=f;g.beginPath();g.arc(x,y,r,0,pi*2);g.fill();}
 function line(x,y,X,Y,f,w=2){g.lineWidth=w;g.strokeStyle=f;g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke();}
 function arrow(x,y,X,Y,f){const a=Math.atan2(Y-y,X-x);line(x,y,X,Y,f,4);for(let delta of [-.58,.58])line(X,Y,X-20*cos(a+delta),Y-20*sin(a+delta),f,4);}
 function ring(x,y,r,f,w=2){g.strokeStyle=f;g.lineWidth=w;g.beginPath();g.arc(x,y,r,0,pi*2);g.stroke();}
 function halo(x,y,r,f){const l=g.createRadialGradient(x,y,0,x,y,r);l.addColorStop(0,f);l.addColorStop(1,f.slice(0,7)+"00");circle(x,y,r,l);}
 function title(x,y,w,h,sz,center=false,col=text){block(s.title,x,y,w,h,sz,col,true,"title",center);}
 function body(x,y,w,h,sz,center=false,col=muted){block(s.body,x,y,w,h,sz,col,false,"body",center);}
 function tag(x=88,y=62,col=key,w=630){
  rect(x,y+15,45,4,col);
  block(String(i+1).padStart(2,"0")+"   /   "+d.topic,x+62,y,w-62,65,24,col,true);
 }
 function photo(x,y,w,h,scale=1){
   if(!art)return;
   g.save();g.beginPath();g.rect(x,y,w,h);g.clip();
   const ratio=Math.min(w/art.width,h/art.height)*(astro?scale:1);
   const W=art.width*ratio,H=art.height*ratio;
   g.translate(x+w/2,y+h/2);
   if(astro){
     g.globalCompositeOperation="screen";
     if(s.image==="saturn")g.rotate(-.37);
     const r=({neptune:.276,mars:.367,jupiter:.369,sun:.399})[s.image];
     if(r){
       g.beginPath();g.arc(0,0,W*r,0,pi*2);g.clip();
       g.globalCompositeOperation="source-over";
     }else if(s.image==="saturn"){
       g.globalCompositeOperation="source-over";
       circle(-.006*W,0,.203*W,dark);
       g.globalCompositeOperation="screen";
     }
   }
   g.drawImage(art,-W/2,-H/2,W,H);g.restore();
 }
 function rays(x,y,r){
   for(let n=0;n<31;n++){
    g.beginPath();g.ellipse(x,y,r,r*(.47+n*.009),n*.042-.8,0,pi*2);
    g.strokeStyle=key+"2b";g.lineWidth=1.6;g.stroke();
   }
 }
 function ordinal(n,x,y,col=key){block(String(n+1).padStart(2,"0"),x,y,90,46,26,col,true);}
 function atom(x,y,r,col){
   halo(x-r*.2,y-r*.1,1.75*r,col+"48");
   const shade=g.createRadialGradient(x-r*.43,y-r*.51,0,x,y,r);
   shade.addColorStop(0,"#f8faff");shade.addColorStop(.27,col);shade.addColorStop(.81,mid);shade.addColorStop(1,dark);
   circle(x,y,r,shade);ring(x,y,r,col+"96",1.8);
 }
 rect(0,0,1600,900,paper?grad(0,0,1200,920,"#ffffff",pale):grad(0,80,1450,980,dark,mid));
 if(!paper){
   if(astro) g.drawImage(sky(d.theme),0,0);
   else{halo(1250,780,800,accent+"38");halo(70,-75,660,light+"13");}
 }
 if(frame==="portrait"){
   rect(0,0,735,900,dark);g.drawImage(sky(d.theme),0,0,735,900,0,0,735,900);
   for(let r of [282,333,391])ring(362,450,r,light+"52");
   photo(25,50,680,800,s.image==="neptune"?1.72:1.15);
   tag(830,81);title(830,223,687,238,71);body(833,475,660,330,37);tighten();
 }else if(frame==="horizon"){
   // Keep a user's image fully visible. Only astronomical artwork can bleed.
   if(astro){
    photo(0,290,1600,1110,s.image==="neptune"?2.3:1.48);
    rect(0,0,1600,525,grad(0,323,0,526,dark,dark+"00"));
   }else{photo(210,415,1180,440);}
   title(100,66,1400,149,78,true);body(140,236,1320,171,36,true);
 }else if(frame==="atlas"){
   rect(0,0,1600,545,dark);g.drawImage(sky(d.theme),0,0,1600,545,0,0,1600,545);
   if(astro)photo(0,0,1600,545,s.image==="saturn"?1.97:1.24);
   else photo(55,26,1490,485);
   tag(85,597);title(83,675,638,174,59);
   line(770,619,770,830,mid+"55");
   body(823,595,692,266,35);
 }else if(frame==="feature"){
   tag();title(89,187,698,269,77);body(92,477,642,349,37);
   if(astro)rays(1290,452,508);
   photo(805,0,875,900,astro?(s.image==="neptune"?1.75:1.21):1);
   tighten();
 }else if(frame==="sequence"){
   tag();title(84,130,1450,143,70);
   line(90,436,1510,436,mid+"44");
   ["水星","金星","地球","火星","木星","土星","天王星","海王星"].forEach((v,k)=>{
     const X=163+k*181,r=[22,41,44,29,77,65,53,50][k];
     atom(X,436,r,["#c8bcb6","#ffb95b","#58c6ff","#ff8558","#f0c391","#dec99d","#68f0ff","#3384ff"][k]);
     if(k===5){g.beginPath();g.ellipse(X,436,97,24,-.4,0,2*pi);g.strokeStyle="#cf9f6a";g.lineWidth=6;g.stroke();}
     block(v,X-85,553,170,55,31,text,true,"",true);
   });
   body(100,678,1400,119,37,true);
   block("按离太阳的远近排列，大小与间距非等比例",120,810,1360,52,25,key,false,"",true);
 }else if(frame==="encore"){
   if(art) photo(510,455,580,406,astro?1.04:1);
   else rays(800,750,470);
   title(92,110,1416,150,86,true);body(171,287,1258,161,35,true);
   if(!art) diagramBand(638);
 }else if(["landscape","botanic","prism","circuit"].includes(frame)){
   illustration();
   rect(0,0,1600,900,grad(0,0,1120,0,dark,dark+"00"));
   tag(87,80);title(85,185,754,282,84);
   body(90,504,692,295,39);
   tighten();
   if(labels.length) labelRow();
 }else if(frame==="wheel"){
   tag();title(83,183,603,250,70);body(88,469,585,348,36);
   const x=1120,y=456,r=281;
   halo(x,y,420,accent+"44");
   ring(x,y,202,key+"26",1.4);ring(x,y,189,key+"35",1.5);
   atom(x,y,108,light);
   labels.forEach((label,j)=>{
     const step=2*pi/labels.length,a=j*step-pi/2;
     const end=a+step-.51;
     g.strokeStyle=key;g.lineWidth=4;g.beginPath();g.arc(x,y,r,a+.51,end);g.stroke();
     arrow(x+cos(end-.065)*r,y+sin(end-.065)*r,x+cos(end)*r,y+sin(end)*r,key);
     const X=x+r*cos(a),Y=y+r*sin(a);
     rect(X-122,Y-44,244,88,paper?mid:light,45);
     block(label,X-113,Y-25,226,56,35,paper?white:dark,true,"",true);
   });
   tighten();
 }else if(frame==="duel"){
   tag();title(86,127,1430,128,67);
   for(let j=0;j<2;j++){
     let X=86+j*729;
     g.save();g.beginPath();g.roundRect(X,283,697,264,23);g.clip();
     rect(X,283,697,264,j?light:mid);
     for(let a=0;a<17;a++)ring(X+650,493,42+a*9,j?dark+"24":light+"4a",2);
     ordinal(j,X+42,317,j?dark:light);
     block(labels[j],X+40,388,460,122,53,j?dark:white,true);g.restore();
   }
   body(92,611,1400,211,42);
 }else if(frame==="ledger"){
   rect(0,0,675,900,dark);
   halo(150,40,550,accent+"44");
   tag(77,76,light,530);
   title(75,166,529,250,59,false,white);body(77,453,524,372,34,false,"#e5ebff");
   const pitch=Math.min(163,712/labels.length),top=(900-pitch*labels.length)/2;
   labels.forEach((label,j)=>{
     const y=top+j*pitch;
     line(773,y,1516,y,mid+"36");ordinal(j,781,y+pitch*.5-14,mid);
     block(label,895,y+pitch*.5-34,600,84,46,dark,true);
     if(kind==="flow" && j<labels.length-1)arrow(804,y+pitch-24,804,y+pitch+11,mid);
   });
   line(773,900-top,1516,900-top,mid+"36");
 }else if(frame==="constellation"){
   title(83,70,1434,145,72,true);body(135,239,1330,174,37,true);
   diagramBand(638);
 }else if(frame==="trail"){
   tag();title(85,130,1428,140,71);
   const gap=1424/labels.length;
   labels.forEach((label,j)=>{
     const x=88+(j+.5)*gap;
     if(j<labels.length-1)arrow(x+61,402,x+gap-64,402,key);
     circle(x,402,46,paper?mid:light);
     block(String(j+1),x-43,379,86,60,34,paper?white:dark,true,"",true);
     block(label,x-gap*.48,497,gap*.96,112,38,text,true,"",true);
   });
   line(88,637,1512,637,key+"58");
   body(88,680,1424,172,38);
 }else{
   rays(1350,280,525);halo(1400,241,470,accent+"50");
   tag();title(86,166,1290,258,101);
   body(93,464,1140,249,40);
   if(labels.length) labelRow();
 }
 function tighten(){
   const h=blocks.find(b=>b.field==="title"),p=blocks.find(b=>b.field==="body");
   const spare=Math.max(0,p.y-h.y-h.lines.length*h.lh-48);
   h.y+=Math.round(spare*.43);p.y-=Math.floor(spare*.57);
   h.h=h.lines.length*h.lh;
 }
 function labelRow(){
    const w=1400/labels.length;
   rect(0,760,1600,140,grad(0,760,0,890,dark+"00",dark+"fb"));
   rect(0,802,1600,98,dark+"b0");
    line(92,803,1506,803,light+"60");
    labels.forEach((l,j)=>{
      const x=95+j*w;
      block(l,x,819,w-(kind==="flow"?77:44),58,30,light,true);
      if(kind==="flow"&&j<labels.length-1)arrow(x+w-65,840,x+w-23,840,light);
    });
 }
 function diagramBand(y){
   const gap=1410/Math.max(labels.length,1);
   labels.forEach((label,j)=>{
     const x=95+(j+.5)*gap;
     const r=Math.min(96,gap*.29);
     if(kind==="flow" && j<labels.length-1)arrow(x+r+24,y-55,x+gap-r-22,y-55,key);
     atom(x,y-55,r,j%2?accent:light);
     g.strokeStyle=key+"88";g.lineWidth=1.8;g.beginPath();g.ellipse(x,y-55,r*1.4,r*.44,j%2?.4:-.4,0,pi*2);g.stroke();
     block(label,x-gap*.48,y+74,gap*.96,103,37,text,true,"",true);
   });
 }


 function illustration(){
   let seed=56;const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
   function poly(coords,fill){g.fillStyle=fill;g.beginPath();coords.forEach(([x,y])=>g.lineTo(x,y));g.closePath();g.fill();}
   if(frame==="landscape"){
     rect(0,0,1600,900,grad(0,0,0,760,"#2b78a8","#ffdca6"));
     halo(1260,260,360,"#ffdd9d");circle(1260,260,108,"#fff4d1");
     for(let k=0;k<17;k++){
       let x=rnd()*1700,y=72+rnd()*260;
       g.fillStyle="#fff6e450";g.beginPath();g.ellipse(x,y,60+rnd()*180,4+rnd()*8,0,0,2*pi);g.fill();
     }
     for(let j=0;j<4;j++){
       const coords=[[0,900]];
       for(let n=0;n<=90;n++){
         const X=n*18;coords.push([X,424+68*j+cos(n*.16+j)*44+sin(n*.42-j)*26+rnd()*16]);
       }
       coords.push([1640,900]);poly(coords,["#77a1b3","#487c92","#246680","#12536a"][j]);
     }
     rect(0,612,1600,288,grad(0,610,0,896,"#8fd6d7","#206289"));
     for(let k=0;k<400;k++){
       const x=1210+(rnd()-.5)*420,y=614+rnd()*248;
       line(x,y,x+12+rnd()*58,y,"#f9e8ac77",rnd()*4);
     }
     for(const sign of [1,-1]){
       const rim=[];
       for(let n=0;n<=120;n++){
         const X=sign===1?1600-n*4:710+n*3.6,Y=778-n*1.2+sin(n*.033)*25;
         rim.push([X,Y]);
         const h=(.19+rnd()*.81)*(122-n)*2.1;
         for(let j=0;j<3;j++){
           const y=Y-h*j*.23,w=h*.18-j*h*.025;
           poly([[X-w,y],[X+w,y],[X,y-.61*h]],"#0b3848");
         }
       }
       poly(rim.concat([[sign===1?1600:710,820]]),"#0b3848");
     }
   } else if(frame==="botanic"){
     rect(0,0,1600,900,grad(0,0,1400,860,"#062837","#194a38"));
     halo(1230,224,580,"#b4ef9399");
     for(let j=0;j<92;j++)circle(820+rnd()*780,rnd()*900,2+rnd()*28,"#e9ffa216");
     for(const [x,y,a,size] of [[1020,890,-.42,.78],[1140,870,.85,.78],[1023,843,.41,1.08]]){
       g.save();g.translate(x,y);g.rotate(a);g.scale(size,size);
       g.beginPath();g.moveTo(0,0);
       g.bezierCurveTo(-318,-270,-215,-456,0,-726);g.bezierCurveTo(248,-451,269,-191,0,0);
       g.fillStyle=grad(-168,-350,190,-350,"#acd862","#066350");g.fill();g.clip();
       for(let k=0;k<57;k++){
         const v=-11*k;
         for(let dir of [-1,1]){
          g.beginPath();g.moveTo(0,v);g.quadraticCurveTo(dir*90,v-41,dir*222,v-250);
          g.strokeStyle=k%5?"#dbff973b":"#def696bf";g.lineWidth=k%5?1:3;g.stroke();
         }
       }
       line(0,5,0,-718,"#d5e790",6);
       for(let j=0;j<28;j++){
         const x=(rnd()-.5)*286,y=-rnd()*516-92,r=4+rnd()**3*26;
         circle(x,y,r,grad(x,y-r,x,y+r,"#114033aa","#cfff88"));
         circle(x-r*.28,y-r*.51,r*.22,"#ffffffc9");
       }
       g.restore();
     }
   } else if(frame==="prism"){
     halo(1100,460,600,"#4253b58c");
     for(let j=0;j<180;j++){
       const rgb="hsla("+Math.floor(270*j/180)+",100%,65%,.52)";
       line(1216,466+j*.21,1700,323+j*2.26,rgb,4);
     }
     line(680,541,1004,462,"#e4faff",6);
     poly([[870,682],[1120,233],[1380,682]],grad(886,570,1330,292,"#bbffff88","#995fff41"));
     for(const [x,y,X,Y] of [[870,682,1120,233],[1120,233,1380,682],[1380,682,870,682],[1000,462,1235,479]])line(x,y,X,Y,"#e1f6ffc9",5);
   } else {
     for(let j=0;j<21;j++) for(let sign of [-1,1]){
       let x=1176+sign*194,y=244+j*19;
       const x2=x+sign*(36+rnd()*72),y2=y+(j-10)*13;
       line(x,y,x2,y,light+"87",2);line(x2,y,x2+sign*91,y2,light+"87",2);
       circle(x2+sign*91,y2,5,light);
     }
     halo(1176,434,380,accent+"ba");
     for(let j=0;j<7;j++)rect(960+j*11,218+j*11,432-j*22,432-j*22,j%2?dark:mid,25);
     for(let j=0;j<13;j++)for(let k=0;k<13;k++){
        rect(1040+j*21,295+k*21,15,15,rnd()<.35?accent:light+"45",2);
     }
   }
 }
}


"use strict";
const q=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const motion=matchMedia("(prefers-reduced-motion: reduce)");
const compact=matchMedia("(max-width:760px),(max-aspect-ratio:4/5)");
const clamp=(x,min=0,max=1)=>Math.max(min,Math.min(max,x));
const hero=q("#universe"),planet=q("#world"),dust=q("#dust"),ctx=dust.getContext("2d");
lucide.createIcons();
let active=-1,tx=0,ty=0,mx=0,my=0,width,height,px,stars=[],prevTime=-1;
const trail=[];
function resize(){
 const w=hero.clientWidth,h=hero.clientHeight;
 if(width===w&&height===h)return;
 width=w;height=h;px=Math.min(1.65,devicePixelRatio);
 dust.width=width*px;dust.height=height*px;ctx.setTransform(px,0,0,px,0,0);
 let seed=58;const rand=()=>((seed=seed*16807%2147483647)/2147483647);
 stars=Array.from({length:Math.floor(width*height/3400)},()=>[rand()*width,rand()*height,rand()**3,rand()*6.28]);
}
hero.addEventListener("pointermove",e=>{
 tx=e.clientX/width-.5;ty=e.clientY/height-.5;
 if(motion.matches||e.pointerType!=="mouse")return;
 const prev=trail.at(-1);
 if(!prev||Math.hypot(prev.x-e.clientX,prev.y-e.pageY)>6){
   trail.push({x:e.clientX,y:e.pageY,time:performance.now()});
   if(trail.length>40)trail.shift();
 }
});
hero.onpointerleave=()=>{tx=ty=0};
function paintSky(now){
  if(!motion.matches)requestAnimationFrame(paintSky);
  if(now-prevTime<24||window.scrollY>height||document.hidden||q("#cinema").open)return;
  prevTime=now;
  const t=motion.matches?0:now*.00024;
  mx+=(tx-mx)*.046;my+=(ty-my)*.046;
  const dx=motion.matches?0:mx*37+Math.sin(t)*6,dy=motion.matches?0:my*28+Math.cos(t)*7+scrollY*.24;
  const r=planet.offsetWidth/3200*534, cx=planet.offsetLeft+dx,cy=planet.offsetTop+dy;
  planet.style.transform="translate3d("+dx+"px,"+dy+"px,0)";
  ctx.clearRect(0,0,width,height);
  ctx.fillStyle="#e4efff";
  for(const [x,y,z,s] of stars){
    const X=x+(mx*56+Math.sin(t+s)*9)*z,Y=y+(my*49+Math.cos(t+s)*11)*z;
    if((X-cx)**2+(Y-cy)**2<r*r)continue;
    ctx.globalAlpha=(.16+.26*z)*(.9+.7*Math.sin(t*3+s));
    ctx.beginPath();ctx.arc(X,Y,.5+z*1.12,0,Math.PI*2);ctx.fill();
  }
  ctx.save();ctx.translate(cx,cy);ctx.rotate(-.405);
  ctx.globalCompositeOperation="lighter";
  for(let n=0;n<4;n++){
    const rx=r*(n===0?2.43:1.565+n*.14),ry=rx*.221;
    if(n===0){
      ctx.strokeStyle="#aaaafe42";ctx.lineWidth=.85;ctx.globalAlpha=.73;
      ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,-1.14,4.28);ctx.stroke();
    }
    for(let i=0;i<90;i++){
      const a=t*(.37+n*.095)+i*2.399+n,xx=rx*Math.cos(a),yy=ry*Math.sin(a);
      if(yy<0&&xx*xx+yy*yy<r*r)continue;
      const bright=i%43===0;
      ctx.globalAlpha=bright?.86:.24;
      if(bright){ctx.shadowColor="#9ab5ff";ctx.shadowBlur=13;}
      ctx.beginPath();ctx.arc(xx,yy,bright?(n?1.7:3):.92,0,2*Math.PI);ctx.fill();
      ctx.shadowBlur=0;
    }
  }
  ctx.restore();ctx.globalAlpha=1;
  while(trail.length&&now-trail[0].time>650)trail.shift();
  ctx.save();ctx.globalCompositeOperation="lighter";
  for(let j=0;j<trail.length;j++){
    const {x,y,time}=trail[j],age=clamp((now-time)/650);
    ctx.globalAlpha=(1-age)**2*.85;
    ctx.fillStyle=j%4?"#a9c5ff":"#ffe5ff";
    ctx.shadowColor="#967eff";ctx.shadowBlur=9;
    ctx.beginPath();ctx.arc(x+age*Math.cos(time)*14,y+age*Math.sin(time)*22,1.7-age,0,Math.PI*2);ctx.fill();
  }
  ctx.restore();
}
function startSky(){resize();prevTime=-100;paintSky(performance.now());}
let audio,volume;
q("#sound").onclick=async e=>{
 const b=e.currentTarget;
 if(!audio){
   audio=new AudioContext();volume=audio.createGain();volume.gain.value=0;volume.connect(audio.destination);
   for(const [i,f] of [110,164.81,220.28,277.18,329.63,440.42].entries()){
     const osc=audio.createOscillator(),amp=audio.createGain(),lfo=audio.createOscillator(),depth=audio.createGain();
     osc.frequency.value=f; amp.gain.value=.11/(i+1);lfo.frequency.value=.065+i*.027;depth.gain.value=.08/(i+1);
     lfo.connect(depth).connect(amp.gain);osc.connect(amp).connect(volume);osc.start();lfo.start();
   }
 }
 await audio.resume();
 const active=b.getAttribute("aria-pressed")!=="true";
 volume.gain.setTargetAtTime(active?.39:0,audio.currentTime,.24);
 b.setAttribute("aria-pressed",active);b.setAttribute("aria-label",b.title=active?"关闭环境音":"开启环境音");
};
all(".spectrum button").forEach(b=>b.onclick=()=>{
 all(".spectrum button").forEach(el=>el.setAttribute("aria-pressed",el===b));
 q("#toneName").textContent=b.getAttribute("aria-label");
 document.documentElement.style.setProperty("--hue",b.dataset.hue+"deg");
});
const solar=sample();
function illustration(topic,theme,rows){
 return {topic,theme,mode:"示意",profile:{field:"自然科学",education:"初中"},nodes:[],slides:rows.map(([title,body,composition,kind,labels],i)=>({
 title,body,layout:i===0?"cover":i%2?"story":"focus",refs:[],image:null,composition,diagram:{kind,labels},notes:""
 }))};
}
const water=illustration("一滴水的旅程","teal",[
 ["雨从哪里来？","沿着山谷里的河流，追踪一滴水的旅行路线。","landscape","list",["河流","云","雨"]],
 ["湿衣服上的水去哪了？","阳光下，衣服慢慢变干。水从液态变成水蒸气，进入空气。","trail","flow",["液态水","蒸发","水蒸气"]],
 ["杯子漏水了吗？","冰水杯外壁的小水滴，来自空气中遇冷凝结的水蒸气。","duel","compare",["杯内的冰水","杯外的小水滴"]],
 ["回到大海","海水蒸发，水汽凝结。雨落到地面，部分雨水又沿着河流回到海洋。这只是水循环中的一条路径。","wheel","cycle",["海水蒸发","水汽凝结","降雨","河水入海"]],
 ["雨停后，水去了哪里？","从校园出发，找一找水流过的痕迹，再试着解释它的去向。","encore","list",["地表径流","入渗","蒸发"]]
]);
const nature=illustration("微观与日常","ink",[
 ["一片叶子的秘密","阳光穿过树冠，照在叶片上。仔细观察，你能找到哪些细节？","botanic","list",["叶片","叶脉","露珠"]],
 ["白光里藏着什么？","一束白光穿过三棱镜后，展开成一条彩色光带。","prism","flow",["白光","三棱镜","可见光谱"]],
 ["芯片里的世界","封装外的引脚把芯片与外部电路连接起来。","circuit","list",["芯片","引脚","电路"]],
]);
const decks=[solar,water,nature],names=["探索太阳系","水循环","科学插画"];
const storyline=[
 ["把素材串成知识图谱","导入文档、图片和笔记。智能体提取知识点，梳理先后关系，保留每条内容的原文出处。"],
 ["根据听众换一种讲法","同一份水循环材料，给孩子从晾衣服讲起，给大学生则从水的去向与证据边界切入。"],
 ["写完之后，再审一遍","逐页改写正文和讲稿，复核事实与画面。发现问题就返修，整套通过后才能导出 PowerPoint。"]
];
function graphShot(){
 const c=document.createElement("canvas");c.width=1600;c.height=900;const g=c.getContext("2d");
 const bg=g.createLinearGradient(0,0,1600,900);bg.addColorStop(0,"#231c47");bg.addColorStop(1,"#0f1021");g.fillStyle=bg;g.fillRect(0,0,1600,900);
 for(let i=0;i<45;i++)for(let j=0;j<25;j++){g.fillStyle="#aba4ec40";g.fillRect(i*37+15,j*37+15,2,2);}
 function text(s,x,y,size,col="#ffffff",bold=false){
   g.fillStyle=col;g.font=(bold?"bold ":"")+size+"px Microsoft YaHei";g.fillText(s,x,y);
 }
 text("从原文到知识点",83,119,58,"#eeeaff",true);
 text("水循环   /   素材关联示例",85,180,28,"#acadd3");
 const quotes=[["观察记录.txt","湿衣服在阳光下慢慢变干。","蒸发"],["课堂笔记.md","冰水杯外壁形成小水滴。","凝结"],["水的路径.pdf","一部分雨水沿地表流入河流。","地表径流"]];
 quotes.forEach(([file,quote,concept],i)=>{
  const y=275+184*i;
  g.beginPath();g.moveTo(586,y+65);g.bezierCurveTo(790,y+65,760,y+65,898,y+65);g.moveTo(1218,y+65);g.bezierCurveTo(1330,y+65,1240,524,1380,524);
  g.strokeStyle=["#7fbcff","#a59bff","#69decd"][i];g.lineWidth=3;g.stroke();
  for(let [x,w,fill] of [[82,504,"#2a2949"],[898,320,"#3c3365"]]){
   g.fillStyle=fill;g.beginPath();g.roundRect(x,y,w,130,24);g.fill();g.stroke();
  }
  text(file,112,y+48,25,"#bfbdff");text(quote,112,y+94,29);
  g.textAlign="center";text(concept,1058,y+78,39,"white",true);g.textAlign="left";
 });
 g.beginPath();g.arc(1410,524,129,0,7);g.fillStyle="#9077ff";g.fill();g.textAlign="center";text("水循环",1410,542,47,"white",true);
 return c;
}
function panelShot(index,alt=false){
 if(index===0)return graphShot();
 if(index===1&&!alt)return renderShot(1,1);
 if(index===1){
   const doc=illustration("水循环 · 地理学","teal",[["观测能告诉我们什么？","一次降雨后，地表径流可直接观察。估算入渗量还需要哪些测量？","ledger","list",["降雨量","地表径流","入渗量"]]]);
   const c=document.createElement("canvas");scene(c,doc,0);return c;
 }
 return renderShot(1,3);
}
function renderShot(deck,i,c=document.createElement("canvas")){scene(c,decks[deck],i);return c;}
let chapter=-1,alternate=false;
storyline.forEach(([title,p],i)=>{
 const b=document.createElement("button");b.innerHTML="<b><em>0"+(i+1)+"</em>"+title+"</b><span>"+p+"</span>";
 q("#chapters").append(b);
 b.onclick=()=>{
   if(compact.matches){setChapter(i);return;}
   const el=q("#process");scrollTo({top:el.offsetTop+(el.offsetHeight-innerHeight)*([.07,.5,.94][i]),behavior:motion.matches?"instant":"smooth"});
 };
});
function setChapter(n){
 if(chapter===n)return;
 chapter=n;
 all("#chapters button").forEach((el,i)=>{el.classList.toggle("active",i===n);el.setAttribute("aria-expanded",i===n)});
 q("#layers").replaceChildren(panelShot(n));q("#chapterNo").textContent="0"+(n+1);q(".rail i").style.width=(n+1)*100/3+"%";
}
setInterval(()=>{
 if(chapter===1&&!document.hidden&&!motion.matches&&q("#process").getBoundingClientRect().bottom>0&&scrollY>height*.6){
  alternate=!alternate;q("#layers").replaceChildren(panelShot(1,alternate));
 }
},4200);
function onScroll(){
 const y=scrollY, el=q("#process"),p=clamp((y-el.offsetTop)/Math.max(1,el.offsetHeight-innerHeight));
 q(".nav").classList.toggle("scrolled",y>45);
 const idx=y<height*.73?0:y<q("#gallery").offsetTop-innerHeight*.32?1:2;
 if(idx!==active){active=idx;all("nav a").forEach((el,i)=>el.classList.toggle("active",idx===i));}
 if(!compact.matches)setChapter(Math.min(2,Math.floor(p*3)));
 if(!motion.matches){
   q(".message").style.transform="translateY("+Math.min(y,height)*.17+"px)";
   q(".message").style.opacity=1-clamp(y/height*1.55);
   q("#layers").style.transform="perspective(1300px) rotateY("+(-6+p*9)+"deg) rotateX("+(3-5*p)+"deg)";
 }
}
const film=q("#cinema"),seek=q(".filmbar input");
const gallery=q("#gallery"),deck=q("#deck");
const cards=all("#deck button"),exitCard=q(".exitCard");
const pages=decks.flatMap((d,topic)=>d.slides.map((s,slide)=>({topic,slide,title:s.title})));
const wrap=n=>(n+pages.length)%pages.length;
const slideCache=new Map();
let topic=0,slide=0,cursor=0,ready=false,visible=false,entered=false;
let hovered=false,touching=false,clock=null;
const delay=4600;
function frame(n){
 const i=wrap(n);
 if(!slideCache.has(i))slideCache.set(i,renderShot(pages[i].topic,pages[i].slide));
 return slideCache.get(i);
}
function schedule(){
 const canPlay=ready && visible && !motion.matches && !document.hidden && !film.open &&
               !hovered && !touching && !gallery.querySelector("button:focus-visible");
 if(!canPlay){
  clearTimeout(clock);
  clock=null;
 }else if(clock===null){
  clock=setTimeout(()=>drawDeck(1),delay);
 }
}
function resetClock(){
 clearTimeout(clock);
 clock=null;
 schedule();
}
motion.addEventListener("change",()=>{
 if(motion.matches)stopTravel();
 resetClock();
});
function stopTravel(){
 for(const el of [...cards,exitCard])el.getAnimations().forEach(a=>a.cancel());
 exitCard.replaceChildren();
 deck.classList.remove("sweep","reverse");
}
function travel(delta){
 if(motion.matches||!visible||film.open)return;
 const side=["var(--left)","var(--focus)","var(--right)"];
 const alpha=[.48,1,.48], duration=compact.matches?790:1030;
 const animate=(el,from,to,ms=duration,wait=0)=>el.animate([from,to],{
  duration:ms,delay:wait,fill:"backwards",easing:"cubic-bezier(.21,.76,.22,1)"
 });
 const far=dir=>"translateX("+(dir*155)+"%) perspective(1700px) rotateY("+(-dir*38)+"deg) scale(.62)";
 const at=i=>i<0||i>2?{transform:far(i-1),opacity:0}:{transform:side[i],opacity:alpha[i]};
 if(delta){
  // The outgoing canvas and incoming canvas move in the same coordinate system.
  cards.forEach((el,i)=>animate(el,at(i+delta),at(i)));
  const out=animate(exitCard,at(1-delta),at(1-2*delta));
  out.onfinish=()=>exitCard.replaceChildren();
 }else{
  cards.forEach((el,i)=>animate(el,{
   transform:"translateY(15%) perspective(1300px) rotateX(19deg) rotateZ("+((i-1)*6)+"deg) scale(.68)",
   opacity:0
  },at(i),duration,i===1?0:130));
 }
 // Restart the highlight even when several manual actions arrive in succession.
 void deck.offsetWidth;
 deck.classList.toggle("reverse",delta<0);
 deck.classList.add("sweep");
 q("#caption").animate([{opacity:0,transform:"translateY(9px)"},{opacity:1,transform:"none"}],
  {duration:480,delay:145,fill:"backwards"});
}
function drawDeck(delta=0){
 stopTravel();
 if(delta&&ready&&!motion.matches&&visible&&!film.open)
  exitCard.append(cards[delta>0?0:2].firstElementChild);
 cursor=wrap(cursor+delta);
 ({topic,slide}=pages[cursor]);
 gallery.dataset.case=topic;
 if(ready){
  cards.forEach((card,i)=>card.replaceChildren(frame(cursor+i-1)));
  for(const i of slideCache.keys())if(![wrap(cursor-1),cursor,wrap(cursor+1)].includes(i))slideCache.delete(i);
 }
 q("#caption").textContent="设计示例　·　"+pages[cursor].title;
 cards[1].setAttribute("aria-label","放大预览 "+pages[cursor].title);
 all("#cases button").forEach((b,i)=>{b.classList.toggle("active",i===topic);b.setAttribute("aria-pressed",i===topic);});
 if(ready&&visible){entered=true;travel(delta)}
 resetClock();
}
names.forEach((name,i)=>{
 const b=document.createElement("button");b.textContent=name;
 b.onclick=()=>{cursor=pages.findIndex(p=>p.topic===i);drawDeck()};
 q("#cases").append(b);
});
q(".after").onclick=()=>drawDeck(1);
q(".before").onclick=()=>drawDeck(-1);
new IntersectionObserver(([entry])=>{
 visible=entry.intersectionRatio>=.35;
 if(ready&&visible&&!entered){entered=true;travel(0)}
 if(!visible){hovered=false;touching=false}
 schedule();
},{threshold:[0,.35]}).observe(deck);
deck.addEventListener("pointermove",e=>{
 if(e.pointerType==="mouse"&&!hovered){hovered=true;schedule()}
});
deck.addEventListener("pointerleave",()=>{hovered=false;schedule()});
gallery.addEventListener("focusin",schedule);
gallery.addEventListener("focusout",()=>queueMicrotask(schedule));
document.addEventListener("visibilitychange",schedule);

const reel=[["梳理素材与知识点",()=>graphShot()],["小学 · 从现象出发",()=>panelShot(1)],["本科 · 从证据出发",()=>panelShot(1,true)],["图解 · 讲清循环关系",()=>panelShot(2)],["构图 · 从局部到全景",()=>renderShot(0,2)],["终页 · 带着问题离开",()=>renderShot(0,7)]];
let timer=null,track=0,playing=false,shot=-1;
function displayFilm(){
 const n=Math.min(reel.length-1,Math.floor(track*reel.length/100));
 if(shot!==n){shot=n;q("#screen").replaceChildren(reel[n][1]());q("#sub").textContent=reel[n][0];}
 seek.value=track;
}
function play(value){
 clearInterval(timer);playing=value;
 q("#toggle").innerHTML='<i data-lucide="'+(playing?"pause":"play")+'"></i>';lucide.createIcons({root:q("#toggle")});
 if(playing){
   if(track>=100)track=0;
   timer=setInterval(()=>{if(!document.hidden)track=Math.min(100,track+.5);displayFilm();if(track>=100)play(false)},100);
 }
}
function showReel(){
 film.showModal();schedule();q(".filmbar").hidden=false;q(".filmbar").style.display="flex";
 track=0;shot=-1;displayFilm();play(true);
}
q("#toggle").onclick=()=>play(!playing);
q("#demo").onclick=showReel;
q(".front").onclick=()=>{film.showModal();schedule();q(".filmbar").style.display="none";q("#screen").replaceChildren(renderShot(topic,slide));};
film.onclose=()=>{play(false);schedule()};
q(".close").onclick=()=>film.close();
film.onclick=e=>{if(e.target===film)film.close()};
seek.oninput=()=>{track=Number(seek.value);displayFilm()};
document.addEventListener("keydown",e=>{
 if(e.target.tagName==="INPUT")return;
 const zoomed=film.open&&q(".filmbar").style.display==="none";
 if(!zoomed&&(film.open||active!==2))return;
 if(["ArrowRight","ArrowLeft"].includes(e.key)){
  drawDeck(e.key==="ArrowRight"?1:-1);if(zoomed)q("#screen").replaceChildren(renderShot(topic,slide));
 }
});
let swipe;
deck.addEventListener("touchstart",e=>{
 touching=true;schedule();
 swipe=e.touches.length===1?e.touches[0]:null;
},{passive:true});
deck.addEventListener("touchend",e=>{
 if(swipe){
  const dx=e.changedTouches[0].clientX-swipe.clientX,dy=e.changedTouches[0].clientY-swipe.clientY;
  if(Math.abs(dx)>42&&Math.abs(dx)>Math.abs(dy)*1.3)drawDeck(dx<0?1:-1);
 }
 swipe=null;touching=e.touches.length>0;schedule();
},{passive:true});
deck.addEventListener("touchcancel",()=>{swipe=null;touching=false;schedule()});
startSky();setChapter(0);onScroll();
loadArt(solar).then(()=>{ready=true;drawDeck()});
addEventListener("scroll",onScroll,{passive:true});addEventListener("resize",()=>{resize();onScroll();if(motion.matches)startSky()});
motion.addEventListener("change",startSky);


// The link is still a native navigation target for keyboard and new tabs.
all('a[href="/studio"]').forEach(link=>link.addEventListener("click",e=>{
 if(motion.matches||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||e.button!==0)return;
 e.preventDefault();
 if(document.body.classList.contains("depart"))return;
 document.body.classList.add("depart");
 if(film.open)film.close();
 const wash=document.createElement("div");
 wash.className="warp";
 wash.style.setProperty("--x",e.detail?e.clientX+"px":"50%");
 wash.style.setProperty("--y",e.detail?e.clientY+"px":"50%");
 document.body.append(wash);
 setTimeout(()=>location.assign(link.href),470);
}));
addEventListener("pageshow",()=>{
 document.body.classList.remove("depart");
 q(".warp")?.remove();
});


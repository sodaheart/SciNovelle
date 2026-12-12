// Visual interactions only. All edits still flow through the document history.
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let orbFrame = 0;
function updateOrb() {
  cancelAnimationFrame(orbFrame);
  const canvas = $("#orb");
  if (!canvas) return;
  const ctx = canvas.getContext("2d"), tau = 2*Math.PI;
  ctx.translate(200,200);
  const spectrum = ctx.createLinearGradient(-120, -132, 110, 146);
  [[0,"#8cecff"],[.24,"#579eff"],[.51,"#9164ff"],[.78,"#e389ff"],[1,"#785bff"]]
    .forEach(([p,color]) => spectrum.addColorStop(p,color));
  const halo = ctx.createRadialGradient(0,0,22,0,0,198);
  halo.addColorStop(0,"#4e3dfa00");
  halo.addColorStop(.58,"#543bff45");
  halo.addColorStop(1,"#4643ff00");
  let then = -100;
  function draw(now) {
    if (!canvas.isConnected) return;
    if (!reducedMotion.matches) orbFrame=requestAnimationFrame(draw);
    if (then >= 0 && (now-then < 48 || !canvas.clientWidth || document.hidden || document.querySelector("dialog[open]") || !$("#show").hidden)) return;
    then = now;
    const t = reducedMotion.matches ? 0 : now*.00033;
    ctx.clearRect(-200,-200,400,400);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = halo;
    ctx.fillRect(-200,-200,400,400);
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = spectrum;
    // A twisted bundle of tilted hoops, projected in depth.
    for (let j=0; j<50; j++) {
      const b=tau*j/50;
      const r = 107 + 30*Math.cos(b), p = Math.sin(b);
      ctx.lineWidth = j%7===0 ? 1.9 : 1.22;
      ctx.globalAlpha = .36+.18*Math.cos(b+t);
      ctx.beginPath();
      for (let i=0; i<=104; i++) {
        const a=tau*i/104, k=a*3+t;
        const radius = r + (17+10*p)*Math.cos(k+b) + 10*Math.sin(2*a-t);
        const z = 52*Math.sin(k+b)+40*p;
        const x = radius*Math.cos(a), y = radius*Math.sin(a)*.83-z*.54;
        ctx.lineTo(x*.89+y*.45, y*.89-x*.45);
      }
      ctx.stroke();
    }
    ctx.fillStyle="#fff";
    for(let j=0;j<60;j++){
      const a=j*2.4+t*.24, r=112+(j*89%83);
      ctx.beginPath();
      ctx.globalAlpha=.53+.36*Math.sin(j+t*3);
      ctx.arc(Math.cos(a)*r,Math.sin(a)*r, j%11 ? 1.18 : 2.85,0,tau);
      ctx.fill();
    }
  }
  draw(performance.now());
}
function enterSlide(forward) {
  if (reducedMotion.matches || !$("#show").hidden) return;
  $("#slide").animate([
    {opacity:.6, transform:"translateX("+(forward?10:-10)+"px) scale(.995)"},
    {opacity:1, transform:"none"}
  ],{duration:245,easing:"cubic-bezier(.2,.8,.25,1)"});
}
function noteMeta() {
  const size = $("#notes").value.replace(/\s/g,"").length;
  $("#noteMeta").textContent = size ? size+" 字" : "";
}
function toggleFocus() {
  document.body.classList.toggle("focus");
  paint();
  icons();
  requestAnimationFrame(() => {fit();if(!document.body.classList.contains("focus")) reveal();});
}
function miniPreview(target, project, i, buffer) {
  scene(buffer,project,i);
  target.width=576; target.height=324;
  const ctx=target.getContext("2d");
  ctx.imageSmoothingQuality="high";
  ctx.drawImage(buffer,0,0,target.width,target.height);
}
function overview(){
  modal("全部幻灯片",
    '<div class="finder">'+icon("search")+'<input type="search" id="findPage" placeholder="搜索标题、正文或页码" aria-label="搜索页面"></div>'+
    '<div class="tiles deckTiles">'+doc.slides.map((s,i)=>
      btn("jump:"+i,"",'<canvas></canvas><span><em>'+String(i+1).padStart(2,"0")+'</em>'+esc(s.title)+'</span>',i===idx?"active":"",s.title)
    ).join("")+'</div><p id="nothing" hidden>没有匹配的页面</p>',"",true);
  const rows=$$(".deckTiles button"), input=$("#findPage");
  const buffer=document.createElement("canvas");
  rows.forEach((b,i)=> miniPreview(b.querySelector("canvas"),doc,i,buffer));
  input.oninput=()=>{
    const q=input.value.toLowerCase().trim();
    rows.forEach((b,i)=>{
      const s=doc.slides[i];
      b.hidden = !!q && +q!==i+1 && !(s.title+" "+s.body).toLowerCase().includes(q);
    });
    $("#nothing").hidden=rows.some(b=>!b.hidden);
  };
  input.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing)rows.find(b=>!b.hidden)?.click();};
  input.focus();
}
function previewOptions(type) {
  const theme=type==="theme", active=theme ? doc.theme : page().layout;
  const variants=Object.entries(theme?palettes:layouts);
  modal(theme?"更换全篇主题":"当前页版式",'<div class="tiles">'+variants.map(([k,v])=>{
    const label=theme?v[0]:v;
    return btn((theme?"setTheme:":"setLayout:")+k,"",'<canvas></canvas><span>'+esc(label)+
       (active===k?icon("check"):"")+'</span>',active===k?"active":"",label);
  }).join("")+"</div>","",true);
  const buffer=document.createElement("canvas");
  $$(".tiles canvas").forEach((canvas,i)=>{
    const k=variants[i][0], project={...doc,slides:doc.slides.slice()};
    if(theme) project.theme=k;
    else project.slides[idx]={...page(),layout:k,composition:"classic"};
    miniPreview(canvas,project,idx,buffer);
  });
  if(theme)return;
  const s=page(), kind=s.diagram?.kind;
  const choices=s.image!=null&&s.layout!=="map"?["feature","portrait","atlas","horizon","encore"]:
      ({list:["ledger","constellation","manifesto","encore"],flow:["trail","ledger","constellation"],cycle:["wheel"],compare:["duel","ledger"]})[kind]||[];
  if(!choices.length)return;
  if(["landscape","botanic","prism","circuit"].includes(s.composition))choices.unshift(s.composition);
  const box=document.createElement("div");
  box.className="tiles moreFrames";
  box.innerHTML=choices.map(k=>btn("setComposition:"+k,"",'<canvas></canvas><span>'+frames[k]+
       (s.composition===k?icon("check"):"")+'</span>',s.composition===k?"active":"",frames[k])).join("");
  $("#modal .dialogBody").append(box);
  box.querySelectorAll("canvas").forEach((c,j)=>{
    const project={...doc,slides:doc.slides.slice()};
    project.slides[idx]={...s,composition:choices[j]};
    miniPreview(c,project,idx,buffer);
  });
  icons();
}
function pictureOptions() {
  $$('#modal [data-a^="setPic:"]').forEach(b=>{
    const id=b.dataset.a.split(":")[1];
    const image=images.get(srcOf({image:/^\d+$/.test(id)?Number(id):id},doc));
    if (!image) return;
    const img=image.cloneNode();
    img.alt="";img.className="artOption";
    b.querySelector("svg")?.replaceWith(img);
  });
}
function progressRoute(events) {
  const groups=[["证据","证据整理"],["规划","教学规划"],["撰写","分镜写作"],["精修","逐页精修","定向返修","视觉策划"],["审校","科学审校","独立终审","视觉终审","画面预检","审稿反馈"],["交付","交付复验"]];
  const currentStage=events.at(-1)?.stage;
  const seen=new Set(events.map(x=>x.stage));
  set("#route",groups.filter((g,i)=>![1,2].includes(i)||seen.has("教学规划")).map(g=>
    '<span class="'+(g.includes(currentStage)?"now":g.some(v=>seen.has(v))?"past":"")+'">'+g[0]+"</span>"
  ).join(""));
}
function initStudio(){
  const container=$(".aurora");
  for(let i=0;i<43;i++){
    const dot=document.createElement("i");
    dot.style.cssText="left:"+(i*31.414%100)+"%;top:"+(i*i*5.416%100)+"%;animation-delay:-"+(i%9)+"s;animation-duration:"+(7+i%6)+"s";
    container.append(dot);
  }
  $("#slide").addEventListener("pointermove",e=>{
    if (e.pointerType==="touch") return;
    const r=e.target.getBoundingClientRect();
    const x=1600*(e.clientX-r.left)/r.width, y=900*(e.clientY-r.top)/r.height;
    const b=current.blocks.find(b=>b.field&&x>=b.x&&x<b.x+b.w&&y>=b.y&&y<=b.y+b.h);
    const hit=$("#hit");
    hit.hidden=!b;
    if(b) Object.assign(hit.style,{left:b.x/16+"%",top:b.y/9+"%",width:b.w/16+"%",height:b.h/9+"%"});
    e.target.style.cursor=!b&&(x>823||page().composition)?"pointer":"text";
  });
  $("#slide").onpointerleave=()=>$("#hit").hidden=true;
  $("#pages").addEventListener("dragover",e=>{
    const el=e.target.closest(".thumb");
    for(const t of $$(".thumb")) t.classList.toggle("dropTarget",t===el&&drag>=0&&$$(".thumb")[drag]!==t);
  });
  $("#pages").addEventListener("dragend",()=>$$(".dropTarget").forEach(t=>t.classList.remove("dropTarget")));
  reducedMotion.addEventListener("change",updateOrb);
  document.addEventListener("visibilitychange",()=>{ if(!document.hidden) updateOrb(); });
  document.body.classList.add("loaded");
  setTimeout(()=>document.body.classList.remove("loaded"),950);
}


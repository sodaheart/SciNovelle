// Real motion, including autoplay and interaction while navigating SciNovelle.
const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("node:fs");
const {pathToFileURL}=require("node:url");
(async()=>{
 const b=await chromium.launch({channel:"chrome"});
 fs.mkdirSync(".work/gallery",{recursive:true});
 try {
 for (const mobile of [false,true]) {
  const p=await b.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},
    isMobile:mobile,hasTouch:mobile,reducedMotion:"no-preference"});
  const errors=[];
  p.on("pageerror",e=>{console.error(e);errors.push(e.message)});
  p.setDefaultTimeout(12000);
  const url=mobile?pathToFileURL("SciNovelle-产品首页.html").href:"http://127.0.0.1:"+(process.env.PORT||52188)+"/";
  const snap=key=>p.screenshot({path:".work/gallery/"+(mobile?"phone":"desktop")+"-"+key+".png"});
  await p.goto(url);
  await p.waitForFunction(()=>document.querySelector(".front canvas")?.width===1600);
  assert.equal(await p.locator("#gallery .control,#autoDeck,#position,#back,#next").count(),0);
  const pos=()=>p.innerText("#caption");
  const running=()=>p.evaluate(()=>clock!==null);
  const waitPage=text=>p.waitForFunction(t=>document.querySelector("#caption").textContent.includes(t),text);
  assert.equal(await running(),false);
  await p.evaluate(()=>document.querySelector("#gallery").scrollIntoView({behavior:"instant"}));
  await p.waitForFunction(()=>clock!==null);
  await p.waitForTimeout(1550);
  assert.equal(await p.locator("footer").evaluate(el=>getComputedStyle(el).display),"flex");
  assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth+1));
  await snap("ready");assert.match(await pos(),/探索太阳系/);
  await waitPage("太阳系里住着谁");
  const slideProgress=await p.evaluate(()=>{
   const front=document.querySelector(".front");
   return [front.getAnimations().length,document.querySelector(".exitCard")?.childElementCount];
  });
  assert.ok(slideProgress[0]>0);
  assert.equal(slideProgress[1],1);
  await p.waitForTimeout(145);await snap("moving");
  await p.waitForTimeout(1100);
  assert.equal(await p.locator("#deck canvas").count(),3);
  if(mobile){
    const block=await p.locator(".front").boundingBox();
    const session=await p.context().newCDPSession(p);
    const y=block.y+block.height*.5;
    const finger=(type,x)=>session.send("Input.dispatchTouchEvent",{type,touchPoints:x?[{x,y}]:[]});
    await finger("touchStart",295);
    assert.ok(!await running());
    await finger("touchMove",216);await finger("touchMove",92);await finger("touchEnd");
    await waitPage("太阳，家族的中心");
    assert.ok(!await p.locator("#cinema").evaluate(el=>el.open));
  }else{
    await p.hover(".front");assert.ok(!await running());
    await p.mouse.move(5,5);assert.ok(await running());
    await p.click(".front");assert.ok(!await running());
    await p.keyboard.press("Escape");await p.mouse.move(8,8);
    await p.waitForFunction(()=>!document.querySelector("#cinema").open);
  }
  await p.click("#cases button:last-child");
  await waitPage("一片叶子的秘密");
  await p.keyboard.press("ArrowLeft");await waitPage("雨停后");
  await p.keyboard.press("ArrowRight");await waitPage("一片叶子的秘密");
  await p.keyboard.press("ArrowRight");await p.keyboard.press("ArrowRight");await waitPage("芯片里的世界");
  await p.locator("#cases button:last-child").blur();
  await p.waitForTimeout(1250);assert.ok(await running());
  await waitPage("探索太阳系");
  await p.evaluate(()=>scrollTo({top:0,behavior:"instant"}));await p.waitForTimeout(350);
  assert.ok(!await running());
  assert.deepEqual(errors,[]);
  console.log("Autoplay, pause, wrap and slide controls passed:",mobile?"offline mobile":"desktop");
  await p.close();
 }
 } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});


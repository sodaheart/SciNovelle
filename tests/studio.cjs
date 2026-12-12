// Interaction checks independent of API credentials. Run after build_preview.py.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const fs=require("node:fs");
(async()=>{
  fs.mkdirSync(".work/studio",{recursive:true});
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{
    for(const local of [true,false]){
      const p=await browser.newPage({reducedMotion:"reduce",viewport:{width:1366,height:768}});
      const bugs=[], external=[];
      p.setDefaultTimeout(7000);
      p.on("pageerror",e=>{console.error(e.message);bugs.push(e.message)});
      p.on("request",r=>{if(/^https?:/.test(r.url())) external.push(r.url())});
      const click=a=>p.locator('[data-a="'+a+'"]').first().click();
      const shot=async name=>{if(!local)await p.screenshot({path:".work/studio/"+name+".png"})};
      await p.goto(local?pathToFileURL("SciNovelle-离线工作台.html").href:"http://127.0.0.1:"+(process.env.PORT||52188)+"/studio");
      await p.waitForSelector(".thumb");
      assert.equal(await p.evaluate(()=>images.size),5);
      await p.keyboard.press("Control+k");
      await shot("overview");
      await p.fill("#findPage","02"); await p.press("#findPage","Enter");
      assert.equal(await p.innerText(".selected .num"),"02");
      await click("theme");
      await shot("themes");
      assert.equal(await p.locator(".tiles canvas").count(),6);
      await click("setTheme:ember");
      await click("layout"); await click("setLayout:map");
      await click("undo");await click("undo");
      await click("picture");assert.equal(await p.locator(".artOption").count(),5);
      await click("close");await click("tab:1");await shot("graph");await click("tab:2");
      await click("tab:0");await p.keyboard.press("f");
      assert.ok(await p.isHidden(".side"));
      await p.keyboard.press("Escape");
      await click("edit");await p.fill("#title","预览新的标题");await click("savePage");
      await click("outline"); assert.match(await p.innerText(".selected"),/预览新的标题/);
      await click("thumb");await click("undo");
      await click("create");await shot("create");await click("close");
      for(const width of [320,390,740,768,960,980,1100,1250,1440,1920]){
        await p.setViewportSize({width,height:width>1550?1080:800});
        await p.waitForTimeout(100);
        const issues=await p.evaluate(()=>["body","#tools","#bar","header","#panel"].filter(s=>{
          const e=document.querySelector(s);return e.scrollWidth>e.clientWidth+1;
        }));
        assert.deepEqual(issues,[],width+"px "+issues.join());
      }
      await p.setViewportSize({width:390,height:844}); await shot("mobile"); await click("theme");await shot("mobile-theme");await click("close");
      await click("export");
      await p.waitForSelector(local?"#modal[open]":"#connection[open]");
      if(local) assert.deepEqual(external,[]);
      assert.deepEqual(bugs,[]);
      console.log(local?"Offline studio passed":"Local server studio passed");
      await p.close();
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});


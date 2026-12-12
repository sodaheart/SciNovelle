const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("node:fs");
const {pathToFileURL}=require("node:url");
(async()=>{
fs.mkdirSync(".work/home",{recursive:true});
const b=await chromium.launch({channel:"chrome"});
try{
for(const offline of [true,false]){
const p=await b.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce"});
const errors=[],network=[];
p.on("pageerror",err=>{errors.push(err.message);console.log(err.message)});
p.on("request",r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
p.setDefaultTimeout(10000);
const url=offline?pathToFileURL("SciNovelle-产品首页.html").href:"http://127.0.0.1:"+(process.env.PORT||52188)+"/";
await p.goto(url);
await p.waitForFunction(()=>document.querySelector(".front canvas").width===1600);
const snap=async name=>{if(!offline)await p.screenshot({path:".work/home/"+name+".png"})};
assert.equal(await p.locator('.brand').textContent(),'SciNovelle');
assert.equal(await p.locator('h1').textContent(),'One Science. A Thousand Stories.');
await snap('wide');
await p.locator(".spectrum button").nth(1).click();
assert.equal(await p.innerText("#toneName"),"冰川蓝");
await p.click("#demo"); await p.waitForSelector("#screen canvas");await p.click("#toggle");
await p.click(".close");
await p.click('nav a[href="#process"]');await p.locator("#chapters button").nth(2).click();
await p.waitForSelector("#chapters button:nth-child(3).active");
await snap("process");
await p.click('nav a[href="#gallery"]');
await p.locator("#cases button").nth(1).click();await p.keyboard.press("ArrowRight");
assert.match(await p.innerText("#caption"),/湿衣服/);
await p.click(".front");await p.keyboard.press('ArrowRight');await p.keyboard.press('Escape');await p.waitForSelector("#cinema",{state:'hidden'});
assert.match(await p.innerText("#caption"),/杯子漏水/);
await snap("gallery");await p.click(".brand");
for(const [width,height] of [[1920,1080],[1280,720],[1024,768],[820,1180],[390,844],[320,680]]){
 await p.setViewportSize({width,height});await p.waitForTimeout(140);
 assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth+1),"overflow "+width);
 if(width===390||width===1280)await snap("view"+width);
}
await p.click(".actions .cta");await p.waitForSelector(".thumb");
assert.equal(await p.locator(".thumb").count(),8);
assert.match(await p.locator(".brand").textContent(),/SciNovelle/);
await p.click('[data-a="goto:1"]');await p.click('[data-a="layout"]');await p.click('[data-a="setComposition:feature"]');
assert.equal(await p.evaluate(()=>current.composition),"feature");
if(offline)assert.deepEqual(network,[]);
assert.deepEqual(errors,[]);
console.log(offline?"Standalone page passed":"Live homepage passed");
await p.close();
}
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

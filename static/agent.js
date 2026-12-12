// Credentials live only in this tab. Random recovery tickets stay outside projects.
let connection = null,
  activeResult = null,
  pendingResult = null;
const settingsDialog = document.querySelector("#connection");
const progressDialog = document.querySelector("#progress");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function approved() {
  return activeResult && JSON.stringify(doc) === activeResult.snapshot;
}
function agentPanel() {
  const ready = approved(), linked = !!config.model;
  const state = ready ? "已通过终审" : linked ? "已连接" : "未连接";
  const action = ready ? "report" : linked ? "finalize" : "settings";
  return '<section class="orbitCard" data-state="' + (ready ? "ready" : linked ? "linked" : "idle") + '">' +
    '<canvas id="orb" width="400" height="400" aria-hidden="true"></canvas>' +
    '<div class="orbitTitle">SciNovelle 智能体</div>' +
    '<button class="modelStatus" data-a="settings" title="配置模型"><i></i>' + state +
    (linked ? '<span>' + esc(config.model.replace(/^deepseek-v4-pro$/, "DeepSeek Pro")) + '</span>' : '') + icon("chevron-right") + '</button>' +
    '<div class="orbitInfo">' + (ready ? doc.slides.length + ' 页已审改 · ' + activeResult.report.rounds.length + ' 轮复核' :
      '逐页精修 · 全篇审校') + '</div>' +
    btn(action, ready ? "clipboard-check" : linked ? "sparkles" : "plug-zap",
        ready ? "查看审改报告" : linked ? "开始全篇审改" : "连接模型", "orbitAction") +
    '</section><div class="libraryLinks">' +
    btn("tab:2", "files", '<strong>' + doc.sources.length + '</strong> 份素材' + icon("arrow-up-right")) +
    vr + btn("tab:1", "network", '<strong>' + doc.nodes.length + '</strong> 个知识点' + icon("arrow-up-right")) +
    '</div>';
}
function showSettings() {
  if (location.protocol === "file:") {
    if (M.open) return notify("离线模式保留当前表单。请启动 start.bat，在本地工作台使用智能生成。");
    modal("离线工作台", "<p>你可以预览、修改课件，或用「另存项目」保存到本机。使用模型和导出 PPTX 需要启动项目中的 start.bat，再在本地工作台打开项目。</p><a target='_blank' rel='noopener' href='http://127.0.0.1:52188/'>打开已启动的工作台 ↗</a>");
    return;
  }
  const s = connection || {
    base: "https://api.deepseek.com",
    model: "deepseek-v4-pro",
    critic: "deepseek-flash",
    vision: true,
  };
  settingsDialog.innerHTML =
    "<h2>模型连接" +
    gap +
    btn("closeSettings", "x", "", "", "关闭") +
    '</h2><div class="dialogBody">' +
    '<div class="deepPreset"><b>DeepSeek · 质量优先</b>' +
    gap +
    btn("dsPreset", "wand-sparkles", "填入推荐值", "soft") +
    '</div><p id="routeHint"></p>' +
    (config.model
      ? '<div class="log">当前使用 ' +
        esc(config.model) +
        " · " +
        (connection ? "本标签页连接" : "服务端环境变量") +
        "</div>"
      : "") +
    field("base", "API 基地址", s.base || "", 240).replace(
      "<input",
      '<input placeholder="https://服务商域名/v1"',
    ) +
    '<label>API Key<input id="secret" type="password" autocomplete="off" placeholder="' +
    (connection ? "留空沿用本次密钥" : "仅本次使用，不写入项目") +
    '"></label>' +
    '<div class="duo">' +
    field("writer", "主模型 ID", s.model || "", 120) +
    field("critic", "终审模型 ID（可选）", s.critic || "", 120) +
    "</div>" +
    '<label><input type="checkbox" id="vision" ' +
    (s.vision ? "checked" : "") +
    "> 发送逐页预览与全篇缩略总览给视觉终审模型</label>" +
    '<p>密钥仅在本标签页和本机服务内存中使用。测试会向所填地址发送文本，勾选识图时还会发送测试色块，可能计费。请核对域名。刷新后需重新填写密钥。</p><div class="error" id="connectError"></div></div>' +
    '<div class="foot">' +
    (connection ? btn("clearConfig", "unplug", "断开本次连接") : "") +
    gap +
    btn("closeSettings", "", "取消", "border") +
    ok("connect", "测试并使用") +
    "</div>";
  for (const key of ["base", "writer", "critic", "vision"])
    $("#" + key).oninput = updateRoute;
  updateRoute();
  settingsDialog.showModal();
  icons();
}
function isDual(cfg) {
  return (
    cfg.model === "deepseek-v4-pro" &&
    cfg.critic === "deepseek-flash" &&
    cfg.vision
  );
}
function deepBase(base) {
  try {
    return new URL(base).hostname === "api.deepseek.com";
  } catch {
    return false;
  }
}
function updateRoute() {
  const ds = deepBase(val("base"));
  const model = val("writer"),
    vision = $("#vision").checked;
  const critic = val("critic") || (ds && vision ? "deepseek-flash" : model);
  const invalid = vision && critic === "deepseek-v4-pro";
  $("#routeHint").textContent = invalid
    ? "Pro 不支持图片。请把终审模型改为 deepseek-flash，或关闭视觉终审。"
    : isDual({ model, vision, critic })
      ? "Pro 规划和逐页改写，再独立核对全篇科学依据。Flash 查看实际画面，检查图文、字号和遮挡。"
      : "主模型负责规划和改写。" +
        (vision
          ? "终审模型需支持图片输入。"
          : "关闭图片后，只审查文本和排版指标。");
  $("#routeHint").className = invalid ? "error" : "";
}
function useDeepSeek() {
  if (!deepBase(val("base")) && val("secret")) $("#secret").value = "";
  $("#base").value = "https://api.deepseek.com";
  $("#writer").value = "deepseek-v4-pro";
  $("#critic").value = "deepseek-flash";
  $("#vision").checked = true;
  $("#connectError").textContent = "";
  updateRoute();
}
settingsDialog.onclose = () => settingsDialog.replaceChildren();
async function connect() {
  const button = $('[data-a="connect"]');
  const base = val("base"),
    model = val("writer"),
    critic =
      val("critic") ||
      (deepBase(base) && $("#vision").checked ? "deepseek-flash" : model),
    vision = $("#vision").checked;
  const key =
    val("secret") || (connection?.base === base ? connection.key : "");
  if (!key || !base || !model)
    throw Error("请填写地址、模型 ID 及密钥。更换地址需重新填写密钥。");
  if (vision && (critic || model) === "deepseek-v4-pro")
    throw Error("Pro 不支持看图，请改用 deepseek-flash 终审。");
  const options = { base, model, critic, vision, key };
  button.disabled = true;
  button.textContent = "正在测试…";
  const secretField = $("#secret");
  try {
    await api("probe", { connection: options });
    if (!settingsDialog.open || secretField !== $("#secret")) return;
    connection = options;
    config = { ...config, model, critic: critic || model, vision };
    settingsDialog.close();
    side();
    if ($("#inputs")) refreshInputs();
    if ($("#estimate")) estimateJob();
    if ($("#modeLabel")) $("#modeLabel").textContent = model;
    if (!M.open)
      notify(vision ? "文本与测试图识别均已通过" : "模型文本连接已验证");
  } finally {
    button.disabled = false;
    button.textContent = "测试并使用";
  }
}
function reviewCalls(pages){
  return Math.ceil(pages/(config.model==="deepseek-v4-pro"?8:4))+Math.ceil(pages/4)+(isDual(config)?1:0);
}
function estimateJob(){
  const pages=Number(val("count"));
  const calls=1+Math.ceil(pages/4)+reviewCalls(pages);
  $("#estimate").textContent=config.model?
    "按 "+pages+" 页预计 "+calls+" 次请求，分组并行，不含补正和重试。":"连接模型后显示预计请求次数。";
}
function readableIssue(text) {
  const labels = {
    notes: "演讲稿", checks: "审稿记录", pages: "页面记录", refs: "知识点引用",
    anchor: "原文摘录", page: "页码", title: "标题", body: "正文", goal: "教学目标",
    layout: "版式", reason: "设计理由", image: "配图", diagram: "图解", labels: "标签",
    issues: "修改意见", verdict: "审核依据", visual: "画面", evidence: "证据",
    logic: "逻辑", audience: "受众", theme: "配色主题", nodes: "知识点", outline: "大纲",
  };
  return text
    .replace(/缺少 checks 中的有效记录，page 应为 \d+/g, "缺少本页的审稿记录")
    .replace(/缺少 pages 中的有效记录，page 应为 \d+/g, "未返回对应页的内容")
    .replace(/缺少字段 (\w+)/g, (_, k) => "缺少" + (Object.hasOwn(labels,k) ? labels[k] : k))
    .replace(/\b[a-z]+\b/g, k => Object.hasOwn(labels,k) ? labels[k] : k);
}
function timeline(events) {
  return events
    .map(
      (e) =>
        '<div class="step ' +
        e.kind +
        '"><b>' +
        esc(e.stage) +
        "</b><span>" +
        esc(e.kind === "retry" ? readableIssue(e.detail) : e.detail) +
        "</span><small>" +
        e.seconds +
        " s</small></div>",
    )
    .join("");
}
async function execute(task, data, instruction = "") {
  if (config.version < 9 && !([7,8].includes(config.version) && ["track","resume"].includes(task)))
    throw Error("这是旧版服务。请先另存项目，在 52188 新版工作台操作。");
  if (progressDialog.open) throw Error("已有任务正在处理。");
  const opening = task === "generate";
  const start = Date.now();
  let cancel = false, background = false,
    token = null;
  progressDialog.innerHTML =
    "<h2>" +
    icon("sparkles") +
    (opening ? "创建科普课件" : task==="resume" || task==="track" ? "继续上次任务" : "审改当前课件") +
    gap +
    '<small id="elapsed">0 s</small></h2><div class="dialogBody"><p id="stage">正在提交任务…</p><div id="usage" class="hint"></div><div id="route"></div><div id="steps"></div></div><div class="foot"><span class="hint">进度自动保存到「任务记录」。停止后已发出的请求仍可能计费。</span>' +
    gap +
    '<button class="border" id="stopTask">停止后续调用</button><button class="soft" disabled id="leaveTask">后台继续</button></div>';
  progressDialog.showModal();
  icons();
  const stop = () => {
    cancel = true;
    $("#stopTask").disabled = true;
  };
  $("#stopTask").onclick = stop;
  $("#leaveTask").onclick = () => {
    background=true;
    $("#stopTask").disabled=true;
  };
  progressDialog.oncancel = (e) => {
    e.preventDefault();
    if(!$("#leaveTask").disabled) $("#leaveTask").click();
  };
  const timer = setInterval(
    () =>
      ($("#elapsed").textContent =
        Math.round((Date.now() - start) / 1000) + " s"),
    1000,
  );
  try {
    if (task === "track") token = data.ticket;
    else {
      const request=await api(task, task==="resume" ? {ticket:data.ticket,connection} : {
        doc: data, instruction, connection,
      });
      token=request.ticket;
      if(request.attached) $("#stage").textContent="已接回相同的运行中任务，不会重复计费提交";
      trackJob(token,data.topic || data.doc.topic);
    }
    $("#leaveTask").disabled=storageWarning;
    let count = -1, interruptions = 0;
    while (!cancel && !background) {
      let state;
      try {
        state = await api("poll", { ticket: token });
        interruptions = 0;
      } catch (e) {
        if (!(e instanceof TypeError || e instanceof SyntaxError) || ++interruptions > 3) throw e;
        $("#stage").textContent = "正在恢复进度连接，不会重复提交生成任务";
        count = -1;
        await sleep(500 * 2 ** interruptions);
        continue;
      }
      if (cancel || background) break;
      $("#usage").textContent = usageText(state) + (state.warning ? " · "+state.warning : "") +
        (storageWarning ? " · 记录不可用，请勿刷新" : "");
      if (count !== state.events.length) {
        count = state.events.length;
        set("#steps", timeline(state.events));
        const body = $("#steps");
        body.scrollTop = body.scrollHeight;
        progressRoute(state.events);
        const last = state.events.at(-1);
        $("#stage").textContent = last
          ? last.stage + (last.kind === "retry" ? " · 正在自动处理" : "")
          : "正在准备材料";
      }
      if (["failed","cancelled","draft"].includes(state.status)) {
        if (!state.doc || (!state.saved && task==="generate"))
          throw Error(readableIssue(state.error || "生成暂停，可从任务记录继续。"));
        showSaved({...state,ticket:token});
        return null;
      }
      if (state.status === "ready") {
        valid(state.doc);
        await loadArt(state.doc);
        if (cancel) break;
        return { ...state, ticket: token, snapshot: JSON.stringify(state.doc) };
      }
      await sleep(650);
    }
    if(background && !cancel){
      M.close();
      notify("任务在后台继续，保持本机服务开启。可在「任务记录」查看。");
      return null;
    }
    await api("cancel", { ticket: token });
    throw Error("已请求停止。当前请求返回后保存有效内容，请到「任务记录」查看。");
  } catch (e) {
    if (token && !cancel) throw Error(e.message+" 请先查看「任务记录」，不用重复提交。");
    throw e;
  } finally {
    clearInterval(timer);
    progressDialog.close();
    progressDialog.replaceChildren();
  }
}
const dimensions = {
  evidence: "证据",
  audience: "受众",
  logic: "逻辑",
  visual: "视觉",
};
let reviewDocument;
document.addEventListener(
  "toggle",
  (e) => {
    const el = e.target;
    if (!el.matches?.("details.review") || !el.open || !el.isConnected) return;
    const canvas = el.querySelector("canvas");
    if (canvas && reviewDocument)
      scene(canvas, reviewDocument, Number(canvas.dataset.preview));
  },
  true,
);
function reportView(result, firstOpen = false) {
  const approvedCopy = result.status==="ready";
  reviewDocument = result.doc;
  const r = result.report,
    checks = r.rounds.at(-1),
    d = result.doc;
  const corrections = result.events.filter(e => e.kind === "retry" && e.detail.includes("补正")).length;
  const stats = Object.entries(dimensions)
    .map(
      ([k, t]) =>
        "<span>" +
        t +
        " <b>" +
        (
          checks.reduce((sum, c) => sum + c.scores[k], 0) / checks.length
        ).toFixed(1) +
        "</b> / 5</span>",
    )
    .join("");
  return (
    '<div class="quality"><div class="topline">' +
    (approvedCopy ? icon("badge-check")+"通过终审" : icon("clipboard-list")+"审阅稿 · 待修改") +
    gap +
    "<small>" +
    r.rounds.length +
    " 轮 · " +
    r.calls +
    " 次请求</small></div><p>" +
    esc(r.strategy) +
    '</p><div class="grade">' +
    stats +
    "</div></div>" +
    "<p>主模型 " +
    esc(r.model) +
    "　终审 " +
    esc(r.critic) +
    "　" +
    (r.vision ? "含画面识别" : "版式指标检查") +
    "<br>评分为模型自评均值，仍需人工核对。" +
    (r.reported
      ? "服务商报告 " +
        r.tokens +
        " tokens" +
        (r.reported < r.calls ? "（部分请求）" : "")
      : "") +
    "</p>" +
    traceView(r) +
    '<details class="log"><summary>查看执行记录' +
    (corrections ? " · 含 " + corrections + " 轮自动补正" : "") +
    "</summary>" +
    timeline(result.events) +
    "</details>" +
    d.slides
      .map((s, i) => {
        const before = r.before[i],
          check = checks[i];
        const fixes = r.rounds.slice(0, -1).flatMap((round) => round[i].issues);
        return (
          '<details class="review" ' +
          (firstOpen && i === 0 ? "open" : "") +
          "><summary>" +
          (i + 1) +
          ". " +
          esc(s.title) +
          (s.composition ? "　·　" + esc(frames[s.composition]) : "") +
          (fixes.length ? "　已返修" : "") +
          '</summary><canvas class="reviewArt" data-preview="' +
          i +
          '"></canvas>' +
          '<div class="diff"><section><b>初稿</b><p>' +
          esc(before.title) +
          "</p><p>" +
          esc(before.body) +
          "</p><small>" +
          esc(before.notes) +
          "</small></section><section><b>"+(approvedCopy?"定稿":"审阅稿")+"</b><p>" +
          esc(s.title) +
          "</p><p>" +
          esc(s.body) +
          "</p><small>" +
          esc(s.notes) +
          "</small></section></div>" +
          (check.issues.length ? "<p class='objection'>待修　"+esc(check.issues.join("；"))+"</p>" : "") +
          "<p>修改依据　" +
          esc(s.reason) +
          "</p>" +
          (fixes.length
            ? "<p>此前问题　" + esc(fixes.join("；")) + "</p>"
            : "") +
          (check.anchor
            ? "<p>Pro 核对的原文　「" + esc(check.anchor) + "」</p>"
            : "") +
          (check.visualVerdict
            ? "<p>Flash 画面检查　" + esc(check.visualVerdict) + "</p>"
            : "") +
          (check.anchor ? "<p>Pro 科学审校　" : "<p>终审意见　") +
          esc(check.verdict) +
          '</p><div class="hint">' +
          Object.entries(dimensions)
            .map(([k, t]) => t + " " + check.scores[k])
            .join("　") +
          "</div>" +
          '<div class="evidence">' +
          s.refs.map((k) => "原文　" + esc(d.nodes[k].quote)).join("<br>") +
          "</div></details>"
        );
      })
      .join("")
  );
}
function showReport() {
  if (!approved()) return requestFinal();
  modal(
    "智能体审改报告",
    reportView(activeResult, true),
    btn("saveReport", "file-down", "保存报告", "border") +
      ok("export", "下载 PPTX"),
    true,
  );
}
function requestFinal() {
  if (!config.model) return showSettings();
  modal(
    "全篇审改与导出",
    "<p>本次处理 " +
      doc.slides.length +
      " 页。总编会根据现有知识点改写每一页，独立终审将检查事实、受众、逻辑与画面。有问题先交审阅稿。返修需要单独确认。进度与素材在本机保存 7 天。完成后可对照原稿再决定是否应用。</p>" +
      field("directive", "本轮修改重点（可选）", "", 600, 3).replace(
        "<textarea",
        '<textarea placeholder="例如，保留我的标题。先从学生熟悉的现象切入，讲稿补充追问和答案。"',
      ) +
      '<div class="log">主模型　' +
      esc(config.model) +
      "<br>终审模型　" +
      esc(config.critic || config.model) +
      "<br>将发送课件文案、画像与引用证据" +
      (config.vision ? "，包括各页渲染图" : "") +
      "。预计至少 " +
      (reviewCalls(doc.slides.length)) +
      " 次请求，重试与返修会额外计费。</div>",
    ok("reviewNow", "开始审改"),
  );
}
async function finishReview() {
  pendingResult = await execute("finalize", doc, val("directive"));
  if (!pendingResult) return;
  pending = pendingResult.doc;
  modal(
    "核对逐页修改",
    reportView(pendingResult, true),
    btn("applyDoc", "", "仅应用", "border") +
      ok("acceptDownload", "应用并导出 PPTX"),
    true,
  );
}
function acceptResult() {
  activeResult = pendingResult;
  replaceDoc(pending);
}
async function output() {
  if (!approved()) return requestFinal();
  try {
    const blob = await api(
      "export",
      { ticket: activeResult.ticket, doc },
      true,
    );
    download(blob, doc.topic + ".pptx");
    M.close();
    notify("已下载通过终审的 PPTX，资料依据见演讲备注。");
  } catch (e) {
    activeResult = null;
    side();
    M.close();
    notify(e.message);
  }
}

// When an older server is still open, resolve its existing per-origin record index.
function storageNamespace(){
  if(config.version===7 || config.version===8){
    const suffix=".tasks."+config.version;
    const existing=Object.keys(localStorage).find(k=>k.endsWith(suffix));
    if(existing)return existing.slice(0,-suffix.length);
  }
  return "scinovelle";
}
const recordsKey = () => storageNamespace()+".tasks."+(config.version||9);
let storageWarning=false, localJobs=[], listed=[], savedResult;
const phases={plan:"教学规划",write:"分镜写作",revise:"逐页精修",arrange:"视觉编排",review:"全篇终审",reviewed:"审阅稿",repair:"定向返修",package:"本机打包"};
function usageText(r){
  const u=r.usage||{};
  const ongoing=(u.trace||[]).filter(t=>t.ms===null).length;
  return [r.expected ? "已保留 "+r.saved+"/"+r.expected+" 页" : "准备素材",
    (u.calls||0)+" 次请求"+(ongoing>1?"（"+ongoing+" 路并行）":""),u.reported ? u.tokens.toLocaleString()+" tokens"+(u.reported<u.calls?"（部分）":"") : "用量待返回"].join(" · ");
}
function readJobs(){
  try {
    if(!storageWarning) localJobs=JSON.parse(localStorage.getItem(recordsKey())||"[]");
  } catch {storageWarning=true;}
  return localJobs.filter(x=>Date.now()-x.time<7*86400000);
}
function writeJobs(items){
  localJobs=items;
  try{localStorage.setItem(recordsKey(),JSON.stringify(items));}
  catch{storageWarning=true;}
}
function trackJob(ticket,topic){
  writeJobs([{ticket,topic,time:Date.now()},...readJobs().filter(x=>x.ticket!==ticket)]);
}
function historyPanel(){
  listed=readJobs();
  modal("任务记录",
    "<p>本机保留 7 天，含素材、讲稿和审稿意见。打开记录和下载文件不调用模型。请用同一个浏览器和地址访问。</p>"+
    (listed.map((x,i)=>'<div class="taskRow">'+
      choice("record:"+i,"history",x.topic,new Date(x.time).toLocaleString()+" · 查看进度或取回文件")+
      btn("forget:"+i,"trash-2","","","删除本机记录")+"</div>").join("")||'<p class="log">还没有任务记录。新建课件或开始审改后，进度会自动出现在这里。</p>'));
}
async function deleteRecord(i){
  const x=listed[i];
  if(!confirm("删除「"+x.topic+"」这次任务的本机备份及下载凭据？删除后无法从这里恢复。"))return;
  await api("forget",{ticket:x.ticket});
  writeJobs(readJobs().filter(r=>r.ticket!==x.ticket));
  if(activeResult?.ticket===x.ticket){activeResult=null;side();}
  historyPanel();
}
async function openRecord(i){
  const {ticket}=listed[i];
  let r={...await api("poll",{ticket}),ticket};
  if(r.status==="running") r=await execute("track",r);
  if(r) await displayRecord(r);
}
async function displayRecord(r){
  if(!r.doc)throw Error(r.error || "还没有可恢复的内容。");
  if(r.status!=="ready")return showSaved(r);
  valid(r.doc);
  await loadArt(r.doc);
  pendingResult={...r,snapshot:JSON.stringify(r.doc)};
  pending=r.doc;
  modal("已通过终审 · "+r.saved+" 页",
    (r.warning?"<p class='objection'>"+esc(r.warning)+"</p>":"")+reportView(r,true),
    btn("applyDoc","","应用定稿","border")+ok("acceptDownload","应用并导出 PPTX"),true);
}
function showSaved(r){
  savedResult=r;
  const reviewed=r.phase==="reviewed", checks=reviewed?r.report.rounds.at(-1):[];
  const bad=checks.filter(c=>c.issues.length);
  const num=bad.length, cost=Math.ceil(num/4)+Math.ceil(r.expected/4)+(r.usage.dual?1:0);
  const title=reviewed ? r.saved+" 页已保留 · "+num+" 页待修改" : "已保存进度 · "+(phases[r.phase]||"任务暂停");
  const action=reviewed?"仅修 "+num+" 页并复审":r.phase==="package"?"重新打包":"从断点继续";
  const reason=reviewed?"已完成逐页精修与终审。审阅稿可编辑，演讲备注中附有待修意见。":readableIssue(r.error||"本次处理已暂停。");
  const extra=reviewed?"只改第 "+bad.map(c=>c.page).join("、")+" 页，再复审全篇。预计至少 "+cost+" 次请求。":
    r.phase==="package"?"已通过终审，重新打包不调用模型。":"从「"+phases[r.phase]+"」继续，保留已通过校验的内容。";
  modal(title,
    '<section class="retain"><b>'+esc(r.doc.topic)+'</b><p>'+esc(reason)+'</p>'+
    '<small>'+esc(usageText(r))+' · 本机保存 7 天</small>'+
    (r.warning||storageWarning?'<p class="objection">备份可能不完整，请先下载项目。</p>':'')+
    '<div class="fileActions">'+
    (reviewed?btn("copyReview","download","下载审阅稿 PPTX","primary"):"")+
    btn("keepProject","save",r.saved?"保存项目":"保存素材与大纲","border")+
    btn("keepFeedback","clipboard-list","保存记录","border")+
    btn("loadDraft","pencil",r.saved?"打开编辑":"恢复表单","border")+'</div></section>'+
    '<div class="taskRow"><p>'+esc(extra)+(r.phase==="package"?"":" 模型调用及补正可能产生费用。")+'</p>'+
    btn("resumeJob","sparkles",action,"soft")+'</div>'+
    (reviewed?"":traceView(r.report))+
    (reviewed?bad.map(c=>'<div class="issueLine"><b>第 '+c.page+' 页　'+esc(r.doc.slides[c.page-1].title)+'</b><p>'+
      esc(c.issues.join("；"))+'</p></div>').join("")+reportView(r):timeline(r.events)),
    btn("history","history","任务记录","border"),true);
  if(reviewed)loadArt(r.doc).catch(()=>notify("图片预览不可用，仍可保存项目。"));
}
async function copyReview(){
  const r=savedResult;
  download(await api("review-copy",{ticket:r.ticket},true),r.doc.topic+"-审阅稿-未通过终审.pptx");
}
function keepProject(){
  const {doc:d,saved,report}=savedResult;
  download(new Blob([JSON.stringify(saved?d:{...d,outline:report.outline},null,2)],{type:"application/json"}),
    d.topic+(saved?"-工作稿":"-素材与大纲")+".json");
}
function keepFeedback(){
  const {report,events,phase,status,error,doc:d}=savedResult;
  download(new Blob([JSON.stringify({topic:d.topic,status,phase,error,report,events},null,2)],{type:"application/json"}),d.topic+"-任务记录.json");
}
async function editDraft(){
  const r=savedResult;
  if(!r.saved)return create("create",structuredClone(r.doc));
  valid(r.doc);
  await loadArt(r.doc);
  activeResult=null;
  replaceDoc(structuredClone(r.doc));
  notify("已打开工作稿。编辑后请重新审改，任务记录仍保留原版本。");
}
async function continueJob(){
  const r=savedResult;
  if(!config.model && r.phase!=="package")return showSettings();
  const next=await execute("resume",r);
  if(next)await displayRecord(next);
}


function traceView(report){
  const rows=report.trace||[];
  if(!rows.length)return "";
  const fmt=n=>Number.isFinite(n)?n.toLocaleString():"—";
  const total=key=>rows.some(x=>Number.isFinite(x[key])) ? fmt(rows.reduce((sum,x)=>sum+(x[key]||0),0)):"—";
  const stats=[["input","输入"],["hit","其中缓存命中"],["output","输出"],["reasoning","其中推理"]];
  const items=rows.map(t=>{
    const pageTag=t.pages.length?" · 第 "+t.pages.join("、")+" 页":"";
    return '<div class="requestItem"><div><b>'+esc(t.stage+pageTag)+'</b><small>'+esc(t.model)+
      (t.images?" · "+t.images+" 张图":"")+'</small></div><span>'+
      (t.ms==null?"未完成":(t.ms/1000).toFixed(1)+" s")+
      '</span><span>'+fmt(t.tokens)+' tokens</span></div>';
  }).join("");
  return '<details class="log requestDetails"><summary>请求耗时与用量 · '+rows.length+' 次</summary>'+
    '<div class="grade">'+stats.map(([k,t])=>'<span>'+t+' <b>'+total(k)+'</b></span>').join("")+'</div>'+
    '<p>仅汇总服务商返回的 token 数，缺失项显示「—」。并发请求时间有重叠，费用以服务商账单为准。</p>'+items+'</details>';
}


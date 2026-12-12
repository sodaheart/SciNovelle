const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icon = (k) => (k ? '<i data-lucide="' + k + '"></i>' : ""),
  icons = () => lucide.createIcons();
const btn = (a, k, t = "", cl = "", title = "", disabled = false) =>
  '<button data-a="' +
  a +
  '" class="' +
  cl +
  '" ' +
  (title ? 'aria-label="' + esc(title) + '" ' : '') +
  'title="' +
  esc(title || String(t).replace(/<[^>]*>/g, '')) +
  '" ' +
  (disabled ? "disabled" : "") +
  ">" +
  icon(k) +
  t +
  "</button>";
const gap = '<div class="spacer"></div>',
  vr = '<i class="vr"></i>';
const set = (id, v) => ($(id).innerHTML = v),
  page = () => doc.slides[idx];
const layouts = {
  cover: "封面",
  story: "浅色图文",
  focus: "深色聚焦",
  map: "概念图解",
};
let doc = sample(),
  idx = 0,
  panel = 0,
  left = 0,
  zoom = 100,
  current,
  selectedNode = -1,
  config = {},
  db,
  historyBack = [],
  forward = [],
  draft,
  proposal,
  pending,
  toastTimer,
  log = [],
  command = "",
  dirty = 0;
const M = $("#modal");
function notify(t) {
  if (M.open) {
    $("#err").textContent = t;
    return;
  }
  const n = $("#toast");
  n.textContent = t;
  n.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (n.hidden = true), 4200);
}
function modal(title, body, buttons = "", wide = false) {
  M.style.width = wide ? "min(720px,94vw)" : "";
  M.innerHTML =
    "<h2>" +
    title +
    gap +
    btn("close", "x", "", "", "关闭") +
    '</h2><div class="dialogBody">' +
    body +
    '</div><div class="foot"><span id="err" class="error"></span>' +
    gap +
    btn("close", "", "取消", "border") +
    buttons +
    "</div>";
  if (!M.open) M.showModal();
  icons();
}
async function api(op, data, binary = false) {
  if (location.protocol === "file:") throw Error("此文件可离线浏览与编辑。上传解析、模型审改与导出请运行 start.bat，打开本地工作台。");
  if (["caption", "edit"].includes(op)) data.connection = connection;
  const res = await fetch("/api/" + op, {
    method: "POST",
    body: data instanceof File ? data : JSON.stringify(data),
  });
  if (!res.ok) throw Error((await res.json()).error);
  return binary ? res.blob() : res.json();
}
async function busy(msg, fn) {
  const b = $("#busy");
  if (!b.hidden) return;
  if (M.open) M.append(b);
  b.hidden = false;
  b.querySelector("span").textContent = msg;
  try {
    await fn();
  } finally {
    b.hidden = true;
    document.body.append(b);
  }
}
M.addEventListener("cancel", (e) => {
  if (!$("#busy")?.hidden) e.preventDefault();
});
function save() {
  const status = (t) => {
    set("#saved", icon("check-check") + t);
    lucide.createIcons({ root: $("#saved") });
  };
  if (!db) {
    status("请另存项目");
    return;
  }
  const id = ++dirty;
  const tr = db.transaction("project", "readwrite");
  tr.objectStore("project").put(doc, "current");
  tr.oncomplete = () => {
    if (id === dirty) status("已自动保存");
  };
  tr.onabort = () => status("保存失败，请另存");
}
function snapshot() {
  return { doc: structuredClone(doc), idx };
}
function mark() {
  historyBack.push(snapshot());
  if (historyBack.length > 20) historyBack.shift();
  forward = [];
}
function change(fn) {
  mark();
  fn();
  selectedNode = -1;
  save();
  render();
}
async function restore(from, to) {
  if (!from.length) return;
  to.push(snapshot());
  ({ doc, idx } = from.pop());
  await loadArt(doc);
  log = [];
  selectedNode = -1;
  save();
  render();
}
function render() {
  set("#name", "<span>" + esc(doc.topic) + "</span>" + icon("pencil"));
  drawList();
  tools();
  paint();
  side();
  icons();
}
function tools() {
  set(
    "#tools",
    btn("undo", "undo-2", "", "", "撤销", !historyBack.length) +
      btn("redo", "redo-2", "", "", "重做", !forward.length) +
      vr +
      btn("edit", "type", "编辑文字") +
      btn("layout", "panels-top-left", "版式") +
      btn("theme", "palette", "主题") +
      btn("picture", "image", "配图") +
      vr +
      btn("manage", "ellipsis", "", "", "页面操作"),
  );
}
function drawList() {
  set(
    "#lefttabs",
    btn("thumb", "gallery-vertical-end", "幻灯片", left ? "" : "active") +
      btn("outline", "list", "大纲", left ? "active" : ""),
  );
  const old = $("#pages").scrollTop;
  const oldX = $("#pages").scrollLeft;
  set(
    "#pages",
    doc.slides
      .map(
        (s, i) =>
          '<div draggable="true" role="button" tabindex="0" class="thumb ' +
          (left ? "outline " : "") +
          (idx === i ? "selected" : "") +
          '" data-a="goto:' +
          i +
          '"><span class="num">' +
          String(i + 1).padStart(2, '0') +
          '</span><div class="mini">' +
          (left
            ? "<b>" +
              esc(s.title) +
              "</b><small>" +
              esc(s.body.slice(0, 35)) +
              "</small>"
            : "<canvas></canvas>") +
          btn("manage:" + i, "ellipsis", "", "more", "页面操作") +
          "</div></div>",
      )
      .join(""),
  );
  $$("#pages canvas").forEach((c, i) => {
    const tmp = document.createElement("canvas");
    scene(tmp, doc, i);
    c.width = 384;
    c.height = 216;
    c.getContext("2d").drawImage(tmp, 0, 0, 384, 216);
  });
  $("#pages").scrollTop = old;
  $("#pages").scrollLeft = oldX;
  $$(".thumb").forEach((el,i) => {
    el.setAttribute("aria-label", "第" + (i+1) + "页 " + doc.slides[i].title);
    el.setAttribute("aria-current", i === idx);
    el.style.setProperty("--order", Math.min(i,7));
  });
  reveal();
}
function reveal() {
  const box = $("#pages"),
    el = $(".selected");
  if (!el) return;
  const b = box.getBoundingClientRect(),
    r = el.getBoundingClientRect();
  if (
    r.top < b.top ||
    r.bottom > b.bottom ||
    r.left < b.left ||
    r.right > b.right
  )
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
}
function fit() {
  const box = $(".desk"),
    cs = getComputedStyle(box);
  const w =
    box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const h =
    box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  $("#frame").style.width =
    Math.floor((Math.min(w, (h * 16) / 9) * zoom) / 100) + "px";
}
new ResizeObserver(fit).observe($(".desk"));
function paint() {
  $("#hit").hidden = true;
  current = scene($("#slide"), doc, idx);
  $("#notes").value = page().notes;
  noteMeta();
  set(
    "#bar",
    btn("overview", "layout-grid", "", "overviewBtn", "全部幻灯片 · Ctrl+K") + vr +
      btn("prev", "chevron-left", "", "", "上一页", idx === 0) +
      '<button data-a="overview" class="counter" aria-label="浏览全部幻灯片"><b>' +
      String(idx + 1).padStart(2,"0") +
      "</b> / " +
      String(doc.slides.length).padStart(2,"0") +
      "</button>" +
      btn(
        "next",
        "chevron-right",
        "",
        "",
        "下一页",
        idx === doc.slides.length - 1,
      ) +
      gap +
      btn("minus", "minus", "", "", "缩小") +
      '<input aria-label="缩放" id="zoom" type="range" min="50" max="160" value="' +
      zoom +
      '">' +
      btn("plus", "plus", "", "", "放大") +
      '<button class="percentage" data-a="fit">' +
      zoom +
      "%</button>" +
      vr +
      btn("fit","scan", "", "", "适应窗口") +
      btn("focus", document.body.classList.contains("focus") ? "minimize" : "maximize", "", "focusBtn", "切换专注编辑 · F"),
  );
  $("#zoom").oninput = (e) => scale(+e.target.value);
  if (!$("#show").hidden) {
    scene($("#show canvas"), doc, idx);
    set(
      "#controls",
      btn("prev", "chevron-left", "", "", "上一页") +
        (idx + 1) +
        " / " +
        doc.slides.length +
        btn("next", "chevron-right", "", "", "下一页") +
        btn("exit", "x", "", "", "退出放映"),
    );
  }
  fit();
}
function scale(v) {
  zoom = Math.max(50, Math.min(160, v));
  $("#zoom").value = zoom;
  $(".percentage").textContent = zoom + "%";
  fit();
}
function go(i) {
  if (i < 0 || i >= doc.slides.length) return;
  if (idx !== i) enterSlide(i > idx);
  idx = i;
  selectedNode = -1;
  $$(".thumb").forEach((x, j) => { x.classList.toggle("selected", i === j); x.setAttribute("aria-current", i === j); });
  reveal();
  paint();
  side();
  icons();
}
function side() {
  set(
    "#tabs",
    ["创作助手", "知识图谱", "素材库"]
      .map((t, i) =>
        btn(
          "tab:" + i,
          ["sparkles", "network", "folder-closed"][i],
          t,
          i === panel ? "active" : "",
        ),
      )
      .join(""),
  );
  const p = doc.profile;
  set("#chat", "");
  if (panel === 0) {
    set(
      "#panel",
      agentPanel() +
      '<div class="profile"><div class="topline">' +
        icon("users-round") +
        "受众画像" +
        gap +
        btn("profile", "sliders-horizontal", "调整") +
        '</div><div class="tags">' +
        [p.education, p.age, p.field]
          .map((x) => "<span>" + esc(x) + "</span>")
          .join("") +
        "</div></div>" +
        '<div class="mini-title">'+ icon("zap") + '快捷操作</div><div class="suggest">' +
        [
          ["wand-sparkles", "精简本页内容"],
          ["messages-square", "改成互动提问"],
          ["notebook-pen", "生成演讲稿"],
        ]
          .map(([k, t], i) =>
            btn("quick:" + i, k, t + gap + icon("chevron-right")),
          )
          .join("") +
        "</div>" +
        log
          .slice(-2)
          .map((v) => '<div class="log">' + esc(v) + "</div>")
          .join(""),
    );
    set(
      "#chat",
      '<div class="composer"><textarea id="prompt" aria-label="向 SciNovelle 提出修改要求" maxlength="600" placeholder="告诉 SciNovelle，想怎样修改这一页…">' +
        esc(command) +
        '</textarea><div class="row">' +
        icon("layers") +
        "当前页 · 第 " +
        (idx + 1) +
        " 页" +
        gap +
        btn("send", "arrow-up", "", "primary", "发送") +
        "</div></div>",
    );
    $("#prompt").oninput = (e) => (command = e.target.value);
    $("#prompt").onkeydown = (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        run("send");
      }
    };
    updateOrb();
  } else if (panel === 1) graph();
  else
    set(
      "#panel",
      '<div class="topline">关联素材 (' +
        doc.sources.length +
        ")" +
        gap +
        btn("materials", "plus", "管理", "soft") +
        '</div><p class="hint">点击展开提取的原文。紫色标记表示当前页引用的材料。</p>' +
        sourcesView(doc.sources, false) +
        btn("audit", "list-checks", "检查全部页面", "border"),
    );
  icons();
}
function graph() {
  const nodes = doc.nodes,
    refs = page().refs,
    n = selectedNode < 0 ? refs[0] : selectedNode;
  const depth = [],
    x = [],
    y = [];
  nodes.forEach((v, i) => {
    depth[i] = v.parent < 0 ? 0 : depth[v.parent] + 1;
    x[i] = 26 + Math.min(4, depth[i]) * 15;
    y[i] = 73 + i * 46;
  });
  let svg =
    '<svg class="graph" viewBox="0 0 270 ' +
    (67 + 46 * nodes.length) +
    '"><rect x="3" y="2" width="264" height="34" rx="8" fill="#694aed"/><text x="135" y="24" font-size="13" text-anchor="middle" fill="white">' +
    esc(doc.topic.slice(0, 17)) +
    "</text>";
  nodes.forEach(({ parent: j, relation }, i) => {
    let a = j < 0 ? 10 : x[j] + 1,
      b = j < 0 ? 36 : y[j] + 15;
    svg +=
      '<path d="M' +
      a +
      " " +
      b +
      " V" +
      y[i] +
      " H" +
      (x[i] + 9) +
      '" fill="none" stroke="#c1b8ed" stroke-width="1.6"/>';
  });
  nodes.forEach((v, i) => {
    svg +=
      '<g data-a="node:' +
      i +
      '"><rect x="' +
      x[i] +
      '" y="' +
      (y[i] - 17) +
      '" width="' +
      (266 - x[i]) +
      '" height="34" rx="7" fill="' +
      (refs.includes(i) ? "#eeebff" : "#f8f9fc") +
      '" stroke="' +
      (i === n ? "#7857fb" : "#e5e7f0") +
      '"/><text x="' +
      (x[i] + 9) +
      '" y="' +
      (y[i] + 4) +
      '" fill="#8064df" font-size="11">' +
      esc(v.relation.slice(0, 3)) +
      '</text><text x="' +
      (x[i] + 49) +
      '" y="' +
      (y[i] + 4) +
      '" fill="#292e49" font-size="12">' +
      esc(v.name.slice(0, 10)) +
      "</text></g>";
  });
  const v = nodes[n];
  set(
    "#panel",
    '<div class="topline">知识点关系' +
      gap +
      btn("audit", "list-checks", "核查", "soft") +
      '</div><p class="hint">高亮表示本页引用。点击节点追溯原文。</p>' +
      svg +
      "</svg>" +
      (v
        ? '<div class="node active"><b>' +
          esc(v.name) +
          '</b><div class="evidence">' +
          esc(v.quote) +
          "</div><small>" +
          esc(doc.sources[v.source].name) +
          " · 提取文本第 " +
          v.line +
          " 行</small>" +
          btn("relation:" + n, "pencil", "编辑关系", "link") +
          '</div>关联页面 <div class="tags">' +
          doc.slides
            .map((s, i) =>
              s.refs.includes(n)
                ? btn("goto:" + i, "", "第 " + (i + 1) + " 页", "soft")
                : "",
            )
            .join("") +
          "</div>"
        : "<p>本页尚未关联知识点。</p>"),
  );
}
function sourcesView(arr, editable) {
  return arr
    .map(
      (s, i) =>
        '<div class="source"><div class="row">' +
        icon(s.image ? "image" : "file-text") +
        "<strong>" +
        esc(s.name) +
        "</strong>" +
        (!editable && page().refs.some((r) => doc.nodes[r].source === i)
          ? '<span class="pill">本页</span>'
          : "") +
        (editable
          ? btn("remove:" + i, "trash-2", "", "", "移除")
          : btn("source:" + i, "chevron-down", "", "", "展开")) +
        "</div>" +
        (s.image ? '<img src="' + esc(s.image) + '" alt="图片素材">' : "") +
        (editable && s.image
          ? '<input data-caption="' +
            i +
            '" value="' +
            esc(s.text) +
            '" placeholder="填写图中事实，参与知识提取">' +
            (config.model
              ? btn("caption:" + i, "scan-text", "发送此图至模型识图", "link")
              : "")
          : "") +
        '<small id="source' +
        i +
        '" ' +
        (editable ? "" : "hidden") +
        ">" +
        esc(editable ? s.text.slice(0, 80) : s.text) +
        (s.url && s.url.startsWith("https://science.nasa.gov/")
          ? '<br><a href="' +
            esc(s.url) +
            '" target="_blank" rel="noreferrer">NASA 原始资料</a>'
          : "") +
        "</small></div>",
    )
    .join("");
}
function options(arr, v) {
  return arr
    .map(
      (t) =>
        "<option " + (v === t ? "selected" : "") + ">" + esc(t) + "</option>",
    )
    .join("");
}
function field(id, t, v, max = 80, multi = 0) {
  return (
    "<label>" +
    t +
    (multi
      ? '<textarea rows="' +
        multi +
        '" maxlength="' +
        max +
        '" id="' +
        id +
        '">' +
        esc(v) +
        "</textarea>"
      : '<input maxlength="' +
        max +
        '" id="' +
        id +
        '" value="' +
        esc(v) +
        '">') +
    "</label>"
  );
}
function select(id, t, arr, v) {
  return (
    "<label>" +
    t +
    '<select id="' +
    id +
    '">' +
    options(arr, v) +
    "</select></label>"
  );
}
function val(id) {
  return $("#" + id).value.trim();
}
function choice(a, k, t, h = "", active = false) {
  return btn(
    a,
    k,
    "<div>" +
      esc(t) +
      (h ? "<small>" + esc(h) + "</small>" : "") +
      "</div>" +
      gap +
      icon(active ? "check" : "chevron-right"),
    "choice " + (active ? "active" : ""),
    t,
  );
}
function ok(a, t = "应用") {
  return btn(a, "", t, "primary");
}
function replaceDoc(d) {
  change(() => {
    doc = d;
    idx = 0;
    log = [];
    command = "";
    panel = 0;
    zoom = 100;
  });
  M.close();
  if (d.warning) notify(d.warning);
}
function create(kind, recovered) {
  const fresh = kind === "create";
  draft = recovered || (fresh
    ? {
        topic: "",
        need: "",
        sources: [],
        profile: { ...doc.profile },
      }
    : structuredClone(doc));
  const d = draft,
    p = d.profile;
  const portrait =
    '<div class="duo">' +
    select(
      "age",
      "年龄段",
      ["6–11 岁", "12–15 岁", "16–18 岁", "19–35 岁", "36–59 岁", "60 岁以上"],
      p.age,
    ) +
    select(
      "edu",
      "教育程度",
      ["小学", "初中", "高中", "专科", "本科", "研究生及以上"],
      p.education,
    ) +
    '<label>专业领域<input id="field" list="fields" maxlength="24" value="' +
    esc(p.field) +
    '"><datalist id="fields">' +
    options([
      "通识教育",
      "物理学",
      "生物学",
      "地理学",
      "计算机科学",
      "天文学",
    ]) +
    "</datalist></label>" +
    select("tone", "表达风格", ["生动有趣", "严谨简洁", "启发探究"], p.tone) +
    select(
      "count",
      "目标页数（含首尾页）",
      Array.from({ length: 14 }, (_, i) => i + 3),
      p.count,
    ) +
    '<label>生成模型<button id="modeLabel" class="choice" data-a="settings">' +
    esc(config.model || "配置 API") +
    "</button></label></div>";
  const materials =
    '<label class="drop" id="drop">' +
    icon("cloud-upload") +
    ' 点击或拖入素材文件<input id="upload" hidden multiple type="file" accept=".pdf,.txt,.md,.docx,.pptx,.csv,.jpg,.jpeg,.png,.webp"><small>PDF、Word、PPTX、TXT、MD、CSV 或图片，每份 ≤ 12 MB</small></label><div id="inputs"></div>' +
    field("paste", "粘贴素材（也可与文件一起使用）", "", 30000, 4);
  modal(
    fresh
      ? "新建科普课件"
      : kind === "profile"
        ? "调整受众画像"
        : "管理素材与生成需求",
    '<div class="brief"><section><div class="sectionTitle">'+icon("notebook-pen")+'主题与素材</div>' +
      field("topic", "科普主题", d.topic, 32) +
      field("need", "讲解需求（可选）", d.need, 800, 2) +
      materials + '</section><section><div class="sectionTitle">'+icon("users-round")+'受众与生成设置</div>' +
      portrait + '<div class="briefInfo">' + icon("sparkles") +
      '<div><b>智能体工作流</b><p>知识提取 → 大纲规划 → 逐页精修 → 全篇终审</p></div></div>' +
      '<p class="privacy">模型将接收画像、需求、候选证据和文案。' +
      (config.vision ? "视觉终审会发送预览图。" : "图片需填写图注。") +
      '<span id="estimate"></span>低分先交审阅稿，返修需确认。素材与进度在本机保留 7 天。</p></section></div>',
    ok("generate", "智能生成并审改"),
    true,
  );
  M.style.width="min(930px,95vw)";
  $("#count").onchange=estimateJob;
  estimateJob();
  $("#topic").placeholder="例如，水为什么会在天空中旅行？";
  $("#need").placeholder="讲给谁听？希望他们理解什么？可以指定开场、举例和互动方式。";
  $("#paste").placeholder="直接粘贴原文、课堂笔记或观察记录…";
  $("#age").closest("section").classList.toggle("first",kind==="profile");
  refreshInputs();
  if (fresh) $("#topic").focus({preventScroll:true});
  $("#upload").onchange = (e) =>
    ingest(e.target.files).catch((e) => notify(e.message));
  $("#drop").ondragover = (e) => {
    e.preventDefault();
    $("#drop").classList.add("over");
  };
  $("#drop").ondragleave = () => $("#drop").classList.remove("over");
  $("#drop").ondrop = (e) => {
    e.preventDefault();
    $("#drop").classList.remove("over");
    ingest(e.dataTransfer.files).catch((e) => notify(e.message));
  };
}
function refreshInputs() {
  set("#inputs", sourcesView(draft.sources, true));
  icons();
  $$("[data-caption]").forEach(
    (el) =>
      (el.oninput = () => (draft.sources[+el.dataset.caption].text = el.value)),
  );
}
async function ingest(files) {
  await busy("正在解析素材…", async () => {
    for (const f of files) {
      if (draft.sources.length >= 15) throw Error("最多 15 份素材");
      draft.sources.push(
        await api("parse?name=" + encodeURIComponent(f.name), f),
      );
      refreshInputs();
    }
  });
}
async function generate() {
  const d = structuredClone(draft);
  d.topic = val("topic");
  d.need = val("need");
  if (!config.model) return showSettings();
  if (!d.topic) throw Error("请填写主题");
  if (val("paste")) d.sources.push({ name: "粘贴文本", text: val("paste") });
  if (!d.sources.length) throw Error("请添加素材或粘贴文字");
  d.profile = {
    age: val("age"),
    education: val("edu"),
    field: val("field") || "通识教育",
    tone: val("tone"),
    count: +val("count"),
  };
  pendingResult = await execute("generate", {
    topic: d.topic,
    need: d.need,
    profile: d.profile,
    sources: d.sources,
  });
  if (!pendingResult) return;
  pending = pendingResult.doc;
  const review =
    doc.topic === pending.topic &&
    JSON.stringify(doc.sources) === JSON.stringify(pending.sources);
  const comparison = review
    ? '<div class="duo">' +
      [doc, pending]
        .map((d, j) => {
          const first = d.slides[1] || d.slides[0];
          return (
            '<div class="source"><b>' +
            (j ? "新方案" : "当前方案") +
            " · " +
            esc(d.profile.education) +
            "</b><small>" +
            esc(d.profile.age + " / " + d.profile.field) +
            '</small><div class="mini-title">首个讲解页</div>' +
            esc(first.title) +
            "<small>" +
            esc(first.notes) +
            '</small><div class="mini-title">回顾任务</div>' +
            esc(d.slides.at(-1).body) +
            "</div>"
          );
        })
        .join("") +
      "</div>"
    : "";
  modal(
    review ? "对照受众方案" : "确认生成方案",
    comparison +
      reportView(pendingResult) +
      "<p>应用后替换当前课件，可用撤销恢复。原有课件如需长期保留，请先另存项目。</p>",
    ok("applyDoc", "应用 " + pending.slides.length + " 页"),
    true,
  );
}

function editor() {
  const s = page();
  modal(
    "编辑第 " + (idx + 1) + " 页",
    field("title", "标题", s.title, 32) +
      field("body", "正文 / 副标题", s.body, 115, 4) +
      field("script", "演讲备注", s.notes, 3000, 4) +
      field(
        "tags",
        "图解标签（→ 顺序，↔ 对比，↻ 循环，、 并列）",
        s.diagram?.labels?.join(
          { flow: "→", compare: "↔", cycle: "↻" }[s.diagram.kind] || "、",
        ) || "",
        55,
      ) +
      '<div class="mini-title">关联知识点</div>' +
      doc.nodes
        .map(
          (n, i) =>
            '<label><input type="checkbox" class="ref" value="' +
            i +
            '" ' +
            (s.refs.includes(i) ? "checked" : "") +
            "> " +
            esc(n.name) +
            "</label>",
        )
        .join(""),
    ok("savePage", "保存修改"),
  );
}
function audit() {
  const issues = [];
  doc.slides.forEach((s, i) => {
    const q = s.refs.map((r) => doc.nodes[r].quote).join(" ");
    if (!q) issues.push("第 " + (i + 1) + " 页未关联原文");
    const nums = [...new Set((s.title + s.body).match(/\d+(?:\.\d+)?/g) || [])];
    const missing = nums.filter(
      (n) => !(q.match(/\d+(?:\.\d+)?/g) || []).includes(n),
    );
    if (missing.length)
      issues.push(
        "第 " + (i + 1) + " 页数字未在引用中找到：" + missing.join("、"),
      );
    if (s.body.includes("…"))
      issues.push("第 " + (i + 1) + " 页有省略，请核对讲稿和原文。");
  });
  const count = doc.slides.filter((s) => s.refs.length).length;
  modal(
    "课件核查",
    "<p>" +
      count +
      " / " +
      doc.slides.length +
      " 页已关联证据。自动检查仅覆盖引用、阿拉伯数字与正文省略，科学结论仍需人工复核。</p>" +
      (issues.length
        ? issues.map((x) => '<div class="source">' + esc(x) + "</div>").join("")
        : '<div class="source">上述检查未发现异常。</div>'),
  );
}
async function assist(cmd) {
  if (!config.model) return showSettings();
  if (!cmd.trim()) return notify("请先输入修改要求");
  await busy("正在改写当前页…", async () => {
    proposal = await api("edit", {
      slide: page(),
      nodes: doc.nodes,
      profile: doc.profile,
      command: cmd,
      neighbors: doc.slides
        .slice(Math.max(0, idx - 1), idx + 2)
        .map((x) => x.title),
    });
  });
  const diff = ["title", "body", "notes"]
    .map((k, j) =>
      proposal[k] !== page()[k]
        ? '<div class="mini-title">' +
          ["标题", "正文", "演讲备注"][j] +
          '</div><div class="source"><small>原文　' +
          esc(page()[k]) +
          '</small><div class="evidence">' +
          esc(proposal[k]) +
          "</div></div>"
        : "",
    )
    .join("");
  if (!diff) return notify("文案已满足该要求，可尝试其他修改。");
  proposal.command = cmd;
  modal(
    "预览助手修改",
    "<b>" + esc(cmd) + "</b>" + diff,
    ok("applyEdit", "应用修改"),
  );
}
function download(blob, file) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = file.replace(/[\\/:*?"<>|]/g, "_");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function valid(d) {
  const str = (v) => typeof v === "string";
  if (
    !str(d.topic) ||
    !Object.hasOwn(palettes, d.theme) ||
    !str(d.profile.education) ||
    !str(d.profile.age) ||
    !str(d.profile.field) ||
    !Array.isArray(d.slides) ||
    !d.slides.length ||
    d.slides.length > 32 ||
    !Array.isArray(d.nodes) ||
    d.nodes.length > 24 ||
    !d.sources.every(
      (s) =>
        str(s.name) &&
        str(s.text) &&
        (!s.image ||
          /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(
            s.image,
          )) &&
        (!s.url || str(s.url)),
    ) ||
    !d.nodes.every(
      (n, i) =>
        str(n.name) &&
        str(n.quote) &&
        str(n.relation) &&
        Number.isInteger(n.source) &&
        d.sources[n.source] &&
        Number.isInteger(n.line) &&
        Number.isInteger(n.parent) &&
        n.parent >= -1 &&
        n.parent < i,
    ) ||
    !d.slides.every(
      (s) =>
        Object.hasOwn(layouts, s.layout) &&
        str(s.title) &&
        s.title.length <= 32 &&
        str(s.body) &&
        s.body.length <= 115 &&
        str(s.notes) &&
        (!s.diagram ||
          (Array.isArray(s.diagram.labels) &&
            s.diagram.labels.length <= 5 &&
            s.diagram.labels.every((t) => str(t) && t.length <= 9))) &&
        Array.isArray(s.refs) &&
        s.refs.every((r) => Number.isInteger(r) && d.nodes[r]) &&
        (s.image == null ||
          (Number.isInteger(s.image) && d.sources[s.image]) ||
          ["saturn", "jupiter", "neptune", "sun", "mars"].includes(s.image)),
    )
  )
    throw Error("项目结构不完整或版本不兼容");
  return d;
}
async function run(action) {
  const [a, v] = action.split(":"),
    n = Number(v),
    s = page();
  try {
    switch (a) {
      case "overview":
        overview();
        break;
      case "jump":
        M.close();
        go(n);
        break;
      case "focus":
        toggleFocus();
        break;
      case "close":
        M.close();
        break;
      case "history":
        historyPanel(); break;
      case "record":
        await openRecord(n); break;
      case "forget":
        await deleteRecord(n); break;
      case "copyReview":
        await copyReview(); break;
      case "keepProject":
        keepProject(); break;
      case "keepFeedback":
        keepFeedback(); break;
      case "loadDraft":
        await editDraft(); break;
      case "resumeJob":
        await continueJob(); break;
      case "files":
        modal(
          "项目管理",
          (location.protocol === "file:" ? "" : choice("history","history","任务记录","恢复生成进度、审阅稿和定稿")) +
          choice(
            "backup",
            "save",
            "另存项目",
            "保存可重新打开的 JSON 文件，含素材与讲稿",
          ) +
            choice("open", "folder-open", "打开项目", "从本机恢复课件") +
            '<input id="openFile" type="file" hidden accept=".json">' +
            choice(
              "sample",
              "orbit",
              "载入太阳系示例",
              "恢复示例课件，可撤销",
            ) +
            choice("audit", "list-checks", "核查当前课件") +
            "<p>当前课件自动保存在此浏览器中。更换浏览器或清理网站数据前，请另存项目。</p>",
        );
        $("#openFile").onchange = async (e) => {
          try {
            const f = e.target.files[0];
            if (f.size > 60000000) throw Error("项目过大");
            const d = valid(JSON.parse(await f.text()));
            activeResult = null;
            await loadArt(d);
            replaceDoc(d);
          } catch (err) {
            notify(err.message);
          }
        };
        break;
      case "backup":
        download(
          new Blob([JSON.stringify(doc, null, 2)], {
            type: "application/json",
          }),
          doc.topic + ".json",
        );
        M.close();
        break;
      case "open":
        $("#openFile").click();
        break;
      case "sample":
        activeResult = null;
        replaceDoc(sample());
        break;
      case "settings":
        showSettings();
        break;
      case "closeSettings":
        settingsDialog.close();
        break;
      case "dsPreset":
        useDeepSeek();
        break;
      case "connect":
        await connect();
        break;
      case "clearConfig":
        connection = null;
        if (location.protocol !== "file:") config = await (await fetch("/api/status")).json();
        settingsDialog.close();
        side();
        if ($("#modeLabel"))
          $("#modeLabel").textContent = config.model || "配置 API";
        if ($("#inputs")) refreshInputs();
        break;
      case "finalize":
        requestFinal();
        break;
      case "reviewNow":
        await finishReview();
        break;
      case "report":
        showReport();
        break;
      case "saveReport":
        download(
          new Blob(
            [
              JSON.stringify(
                {
                  report: activeResult.report,
                  events: activeResult.events,
                  final: doc.slides,
                },
                null,
                2,
              ),
            ],
            { type: "application/json" },
          ),
          doc.topic + "-审改报告.json",
        );
        break;
      case "acceptDownload":
        acceptResult();
        await output();
        break;
      case "name":
        modal(
          "修改课件名称",
          field("newName", "名称", doc.topic, 32),
          ok("rename"),
        );
        break;
      case "rename": {
        const t = val("newName");
        if (!t) throw Error("名称不能为空");
        change(() => {
          if (doc.slides[0].title === doc.topic) doc.slides[0].title = t;
          doc.topic = t;
        });
        M.close();
        break;
      }
      case "tab":
        panel = n;
        side();
        $("#panel").scrollTop = 0;
        break;
      case "node":
        selectedNode = n;
        graph();
        icons();
        break;
      case "relation": {
        const node = doc.nodes[n];
        modal(
          "编辑知识点关系",
          field("concept", "知识点名称", node.name, 16) +
            '<label>前置节点<select id="parent">' +
            [doc.topic, ...doc.nodes.slice(0, n).map((x) => x.name)]
              .map(
                (name, i) =>
                  '<option value="' +
                  (i - 1) +
                  '" ' +
                  (node.parent === i - 1 ? "selected" : "") +
                  ">" +
                  esc(name) +
                  "</option>",
              )
              .join("") +
            "</select></label>" +
            field("rel", "关系名称", node.relation, 6) +
            "<p>只允许连接到主题或更早的知识点，以避免循环依赖。修改图谱不会覆盖已编辑的正文。</p>",
          ok("setRel:" + n),
        );
        break;
      }
      case "setRel":
        if (!val("concept") || !val("rel")) throw Error("请补全节点和关系");
        change(() =>
          Object.assign(doc.nodes[n], {
            name: val("concept"),
            relation: val("rel"),
            parent: +val("parent"),
          }),
        );
        M.close();
        break;
      case "source":
        $("#source" + n).hidden = !$("#source" + n).hidden;
        break;
      case "materials":
      case "create":
      case "profile":
        create(a);
        break;
      case "caption":
        await busy("正在识别图片…", async () => {
          let o = draft.sources[n];
          o.text = (await api("caption", { image: o.image })).caption;
          refreshInputs();
        });
        break;
      case "remove":
        draft.sources.splice(n, 1);
        refreshInputs();
        break;
      case "generate":
        await generate();
        break;
      case "applyDoc":
        acceptResult();
        break;
      case "undo":
        await restore(historyBack, forward);
        break;
      case "redo":
        await restore(forward, historyBack);
        break;
      case "thumb":
      case "outline":
        left = +(a === "outline");
        drawList();
        icons();
        break;
      case "goto":
        go(n);
        break;
      case "next":
      case "prev":
        go(idx + (a === "next" ? 1 : -1));
        break;
      case "minus":
      case "plus":
      case "fit":
        scale(a === "fit" ? 100 : zoom + (a === "plus" ? 10 : -10));
        break;
      case "collapse":
        $(".notes").classList.toggle("hide");
        break;
      case "edit":
        editor();
        break;
      case "savePage":
        if (!val("title")) throw Error("标题不能为空");
        {
          const text = val("tags"),
            labels = text.split(/[→、↔↻]/).map((t) => t.trim());
          if (
            text.includes("↻") &&
            (![3, 4].includes(labels.length) ||
              labels.some((t) => t.length > 6))
          )
            throw Error("循环图使用3或4个标签，每项最多6字");
          if (
            text &&
            ((text.includes("↔") && labels.length !== 2) ||
              labels.length < 2 ||
              labels.length > 5 ||
              labels.some((t) => !t || t.length > 9))
          )
            throw Error("请填写 2 至 5 个标签，每项不超过 9 字");
          const diagram = text
            ? {
                kind: text.includes("↻")
                  ? "cycle"
                  : text.includes("→")
                    ? "flow"
                    : text.includes("↔")
                      ? "compare"
                      : "list",
                labels,
              }
            : null;
          const override =
            diagram &&
            text !==
              s.diagram?.labels?.join(
                s.diagram?.kind === "cycle"
                  ? "↻"
                  : s.diagram?.kind === "flow"
                    ? "→"
                    : s.diagram?.kind === "compare"
                      ? "↔"
                      : "、",
              );
          change(() =>
            Object.assign(s, {
              diagram,
              ...(override ? {composition:"classic",image:null} : {}),
              layout: override ? "map" : s.layout,
              title: val("title"),
              body: val("body"),
              notes: val("script"),
              refs: $$(".ref:checked").map((el) => +el.value),
            }),
          );
          M.close();
          break;
        }
      case "theme":
      case "layout":
        previewOptions(a);
        break;
      case "setTheme":
      case "setLayout":
        change(() => {
          if(a === "setTheme") doc.theme=v;
          else { s.layout=v; delete s.composition; }
        });
        M.close();
        break;
      case "setComposition":
        change(()=>{s.composition=v;});
        M.close();
        break;
      case "picture":
        modal(
          "修改当前页配图",
          '<label class="drop">从本地选择图片<input type="file" hidden accept="image/jpeg,image/png,image/webp" id="photo"></label>' +
            choice("setPic:none", "network", "使用知识点图解") +
            doc.sources
              .map((o, i) =>
                o.image ? choice("setPic:" + i, "image", o.name) : "",
              )
              .join("") +
            Object.entries({
              saturn: "土星",
              mars: "火星",
              jupiter: "木星",
              neptune: "海王星",
              sun: "太阳",
            })
              .map(([k, t]) =>
                choice(
                  "setPic:" + k,
                  "orbit",
                  "NASA · " + t,
                  "",
                  s.image === k,
                ),
              )
              .join(""),
        );
        pictureOptions();
        $("#photo").onchange = async (e) => {
          try {
            let f = e.target.files[0],
              o = await api("parse?name=" + encodeURIComponent(f.name), f);
            if (!o.image) throw Error("请选择图片");
            await loadArt({ sources: [o] });
            change(() => {
              delete s.composition;
              s.image = doc.sources.length;
              doc.sources.push(o);
              if (s.layout === "map") s.layout = "story";
            });
            M.close();
          } catch (e) {
            notify(e.message);
          }
        };
        break;
      case "setPic":
        change(() => {
          delete s.composition;
          s.image = v === "none" ? null : Number.isNaN(n) ? v : n;
          if (s.image !== null && s.layout === "map") s.layout = "story";
        });
        M.close();
        break;
      case "manage":
        if (v) go(n);
        modal(
          "第 " + (idx + 1) + " 页操作",
          choice("copy", "copy", "复制此页") +
            choice("up", "arrow-up", "向前移动") +
            choice("down", "arrow-down", "向后移动") +
            choice("delete", "trash-2", "删除此页"),
        );
        break;
      case "copy":
      case "add":
        if (doc.slides.length >= 32) throw Error("最多 32 页");
        M.close();
        change(() =>
          doc.slides.splice(
            ++idx,
            0,
            a === "copy"
              ? structuredClone(s)
              : {
                  title: "新知识点",
                  body: "点击此处编辑正文",
                  notes: "",
                  refs: [],
                  layout: "story",
                  image: null,
                },
          ),
        );
        if (a === "add") editor();
        break;
      case "delete":
        if (doc.slides.length === 1) throw Error("至少保留一页");
        change(() => {
          doc.slides.splice(idx, 1);
          idx = Math.min(idx, doc.slides.length - 1);
        });
        M.close();
        break;
      case "up":
      case "down":
        move(idx, idx + (a === "up" ? -1 : 1));
        M.close();
        break;
      case "audit":
        audit();
        break;
      case "send":
        await assist(command);
        break;
      case "notegen":
      case "quick":
        await assist(
          ["精简本页内容", "改成互动提问", "生成演讲稿"][
            a === "notegen" ? 2 : n
          ],
        );
        break;
      case "applyEdit": {
        const { command: cmd, ...edits } = proposal;
        change(() => {
          Object.assign(s, edits);
          log.push("第 " + (idx + 1) + " 页已修改 · " + cmd);
          command = "";
        });
        M.close();
        break;
      }
      case "export":
        await output();
        break;
      case "play":
        $("#show").hidden = false;
        paint();
        icons();
        $("#show")
          .requestFullscreen?.()
          .catch(() => {});
        break;
      case "exit":
        $("#show").hidden = true;
        if (document.fullscreenElement) await document.exitFullscreen();
        break;
    }
  } catch (e) {
    if (settingsDialog.open) $("#connectError").textContent = e.message;
    else notify(e.message || "操作未完成");
  }
}
function move(f, t) {
  if (t < 0 || t >= doc.slides.length) throw Error("已到边界");
  change(() => {
    doc.slides.splice(t, 0, doc.slides.splice(f, 1)[0]);
    idx = t;
  });
}
let drag = -1;
$("#pages").ondragstart = (e) => {
  drag = $$(".thumb").indexOf(e.target.closest(".thumb"));
  e.dataTransfer.setData("text/plain", String(drag));
};
$("#pages").ondragover = (e) => e.preventDefault();
$("#pages").ondrop = (e) => {
  e.preventDefault();
  const j = $$(".thumb").indexOf(e.target.closest(".thumb"));
  if (drag >= 0 && j >= 0 && j !== drag) move(drag, j);
  drag = -1;
};
$("#pages").ondragend = () => (drag = -1);
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-a]");
  if (el) run(el.dataset.a);
});
$("#slide").onclick = (e) => {
  const r = e.target.getBoundingClientRect(),
    x = ((e.clientX - r.x) * 1600) / r.width,
    y = ((e.clientY - r.y) * 900) / r.height;
  const b = current.blocks.find((o) => o.field && x>=o.x && x<=o.x+o.w && y>=o.y && y<=o.y+o.h);
  if (!b && (x>823 || page().composition)) {
    run("picture");
    return;
  }
  editor();

  $("#" + (b?.field || "title")).focus();
};
let startNote;
$("#notes").onfocus = () => (startNote = snapshot());
$("#notes").oninput = (e) => {
  if (startNote) {
    historyBack.push(startNote);
    if (historyBack.length > 20) historyBack.shift();
    forward = [];
    startNote = null;
    tools();
    icons();
  }
  const wasReady = approved();
  page().notes = e.target.value;
  noteMeta();
  if (wasReady) side();
  save();
};
document.onfullscreenchange = () => {
  if (!document.fullscreenElement) $("#show").hidden = true;
};
$("#show canvas").onclick = () => run("next");
document.onkeydown = (e) => {
  if (
    M.open ||
    settingsDialog.open ||
    progressDialog.open ||
    !$("#busy").hidden ||
    /TEXTAREA|INPUT|SELECT/.test(e.target.tagName)
  )
    return;
  if (e.key === "Escape") {
    if ($("#show").hidden && document.body.classList.contains("focus")) return toggleFocus();
    return run("exit");
  }
  if ($("#show").hidden) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault(); return overview();
    }
    if (e.key.toLowerCase() === "f" && !e.altKey && !e.ctrlKey && !e.metaKey) return toggleFocus();
    if (e.key === "Enter" && e.target.matches(".thumb")) return e.target.click();
    if (e.key === " " && e.target.closest("button,.thumb")) {
      if (e.target.matches(".thumb")) { e.preventDefault(); e.target.click(); }
      return;
    }
  }
  if ((e.ctrlKey || e.metaKey) && ["z", "y", "s"].includes(e.key)) {
    e.preventDefault();
    return run(
      e.key === "s" ? "backup" : e.key === "y" || e.shiftKey ? "redo" : "undo",
    );
  }
  if (["ArrowDown", "ArrowRight", "PageDown", " "].includes(e.key)) {
    e.preventDefault();
    run("next");
  }
  if (["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key)) {
    e.preventDefault();
    run("prev");
  }
};
(async () => {
  try {
    if (location.protocol !== "file:") config = await (await fetch("/api/status")).json();
    if (config.version < 9) {
      const info = document.createElement("div");
      info.className = "log";
      info.innerHTML = '此窗口仍在用旧版服务。可先另存项目，再<a href="http://127.0.0.1:52188/" target="_blank" rel="noopener">打开 SciNovelle</a>。';
      document.body.prepend(info);
    }
    if (location.protocol !== "file:" && ![3,4,5,6,7,8,9].includes(config.version)) {
      document.body.innerHTML =
        '<div class="log">此地址运行的是旧版服务。请打开 <a href="http://127.0.0.1:52188/">SciNovelle 工作台</a>。</div>';
      return;
    }
  } catch {}
  try {
    const stored = await new Promise((res, rej) => {
      const r = indexedDB.open(storageNamespace(), 1);
      r.onupgradeneeded = () => r.result.createObjectStore("project");
      r.onerror = rej;
      r.onsuccess = () => {
        db = r.result;
        const q = db
          .transaction("project")
          .objectStore("project")
          .get("current");
        q.onsuccess = () => res(q.result);
        q.onerror = rej;
      };
    });
    if (stored) doc = valid(stored);
  } catch {
    notify("无法读取本地项目，已载入示例");
  }
  await loadArt(doc);
  render();
  save();
  initStudio();
})();

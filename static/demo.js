const facts = [
  [
    "太阳系的成员",
    "太阳系拥有一颗恒星和八颗行星，还有卫星、矮行星、小行星和彗星。",
    0,
    -1,
    "组成",
    "jupiter",
    "太阳系里住着谁？",
    "八颗行星围绕太阳运行。这个大家庭里还有卫星、矮行星、小行星和彗星。",
    "如果把太阳系看成一座城市，太阳就在城市中心。图中是木星。你能说出几位居民的名字？想想月球属于哪一类。",
  ],
  [
    "太阳的引力",
    "太阳的引力使行星等天体沿各自的轨道绕太阳运行。太阳为地球提供光和热。",
    1,
    0,
    "解释",
    "sun",
    "太阳，家族的中心",
    "太阳是一颗恒星。它带来光和热，也靠引力让行星沿着各自的轨道运行。",
    "把视线移向太阳。这幅图记录了太阳的活动。假如没有太阳的引力，行星还能保持原来的轨道吗？",
  ],
  [
    "岩石行星",
    "水星、金星、地球和火星是靠近太阳的四颗行星。它们都有坚硬的岩石表面。",
    2,
    0,
    "分类",
    "mars",
    "岩石行星的世界",
    "水星、金星、地球和火星，\n是最靠近太阳的四颗行星。\n它们都有坚硬的岩石表面。",
    "图中是火星。让大家想一想，如果判断一种行星能否让探测车着陆，我们需要先了解什么？",
  ],
  [
    "巨行星",
    "木星和土星是气态巨行星，天王星和海王星是冰巨行星。它们都没有类似地球的坚硬表面。",
    2,
    2,
    "对比",
    "neptune",
    "更远处的巨行星",
    "木星和土星是气态巨行星。\n天王星和海王星是冰巨行星。\n图中是海王星。",
    "请看看图中的海王星。冰巨行星的名字容易让人联想到可以滑冰的冰面，实际上它没有类似地球的坚硬表面。",
  ],
  [
    "土星环",
    "土星环由大量独立绕土星运行的冰和岩石碎块组成，颗粒大小不一。",
    3,
    3,
    "举例",
    "saturn",
    "土星的光环是实心的吗？",
    "远看像一张圆盘，近看却是无数大小不一的冰和岩石碎块。每一块都在绕土星运行。",
    "这张照片来自卡西尼号。请用手指沿着光环画一圈。看似连续的光环，实际由许许多多的碎块组成。",
  ],
  [
    "行星的顺序",
    "从太阳向外，八颗行星依次为水星、金星、地球、火星、木星、土星、天王星和海王星。",
    2,
    0,
    "排序",
    null,
    "从太阳出发，依次经过谁？",
    "水星、金星、地球、火星、\n木星、土星、天王星、海王星。",
    "示意图未按真实大小和距离绘制。先遮住文字，请同学按离太阳的远近为八颗行星排序。试着在岩石行星和巨行星之间画一条分界线。",
  ],
];
function sample() {
  const sources = [
    "太阳系概览",
    "认识太阳",
    "行星分类与次序",
    "土星与光环",
  ].map((s, i) => ({
    name: "NASA · " + s,
    url:
      "https://science.nasa.gov/" +
      [
        "solar-system/solar-system-facts/",
        "sun/facts/",
        "solar-system/planets/",
        "saturn/facts/",
      ][i],
    text: facts
      .filter((f) => f[2] === i)
      .map((f) => f[1])
      .join("\n"),
  }));
  const nodes = facts.map(([name, quote, source, parent, relation]) => ({
    name,
    quote,
    source,
    parent,
    relation,
    line: sources[source].text.split("\n").indexOf(quote) + 1,
  }));
  const slides = facts.map((f, i) => ({
    title: f[6],
    body: f[7],
    notes: f[8],
    refs: [i],
    image: f[5],
    layout: i === 5 ? "map" : i % 2 ? "focus" : "story",
  }));
  slides.unshift({
    title: "探索太阳系",
    body: "一场跨越八大行星的奇妙旅程",
    notes:
      "同学们，抬头仰望夜空时，你有没有想过，那些闪烁的星星离我们有多远？今天，让我们一起登上想象中的飞船，去探索太阳系，认识地球的七位行星邻居。",
    layout: "cover",
    refs: [0, 5],
    image: "saturn",
  });
  slides.push({
    title: "下一站，你想去哪颗行星？",
    body: "选一颗行星，介绍它的位置和特点。再想一想，你能在它的表面着陆吗？",
    notes: "请两位同学介绍自己的目的地，其他同学根据刚才的知识来判断能否着陆。",
    refs: [2, 3, 5],
    image: "jupiter",
    layout: "cover",
  });
  ["classic","portrait","horizon","feature","portrait","atlas","sequence","encore"]
    .forEach((composition,i)=>slides[i].composition=composition);
  return {
    topic: "探索太阳系",
    profile: {
      age: "12–15 岁",
      education: "初中",
      field: "通识教育",
      tone: "生动有趣",
      count: 8,
    },
    need: "沿着离太阳由近到远的顺序，了解行星的分类和区别。",
    sources,
    nodes,
    slides,
    theme: "iris",
    mode: "本地示例",

  };
}

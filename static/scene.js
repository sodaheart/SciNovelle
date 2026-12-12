// The browser and PowerPoint serializer share one typeset scene in 1600 × 900 units.
const palettes = {
  iris: ["星际紫", "#080d23", "#31356f", "#8684ff", "#b9caff", "#f0f1ff"],
  teal: ["深海青", "#04232c", "#056277", "#25bba8", "#8cffe7", "#e8f8f4"],
  ember: ["日落橙", "#231724", "#743347", "#f37e4c", "#ffd5a4", "#fff3eb"],
  ink: ["石墨灰", "#14191f", "#394b59", "#60778b", "#e1ecfa", "#f0f3f6"],
  grove: ["雨林绿", "#072b25", "#15563f", "#18825f", "#c3f390", "#edf6e5"],
  cobalt: ["钴蓝", "#071b46", "#173f9a", "#346aed", "#9beaff", "#e6f1ff"],
};
const images = new Map();
async function loadArt(project) {
  const srcs = ["saturn", "jupiter", "mars", "sun", "neptune"]
    .map((k) => "/static/assets/" + k + ".jpg")
    .concat(project.sources.map((s) => s.image).filter(Boolean));
  await Promise.all(
    srcs.map(async (url) => {
      if (images.has(url)) return;
      const el = new Image();
      el.src = url;
      try {
        await el.decode();
        images.set(url, el);
      } catch {}
    }),
  );
}
function srcOf(s, d) {
  if (typeof s.image === "number") return d.sources[s.image]?.image;
  return s.image ? "/static/assets/" + s.image + ".jpg" : null;
}
const skyCache = {};
function sky(theme) {
  if (skyCache[theme]) return skyCache[theme];
  const [, dark, mid, accent, light] = palettes[theme];
  const c = document.createElement("canvas");
  c.width = 1600;
  c.height = 900;
  const g = c.getContext("2d");
  let seed = 2539;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  function glow(x, y, r, color, op) {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, "transparent");
    g.globalAlpha = op;
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
    g.globalAlpha = 1;
  }
  g.fillStyle = dark;
  g.fillRect(0, 0, 1600, 900);
  glow(1200, 880, 1150, mid, 0.95);
  glow(150, 0, 820, mid, 0.56);
  g.globalCompositeOperation = "screen";
  for (let i = 0; i < 800; i++) {
    let x = rand() * 1900 - 100,
      y = 1100 - x * 0.63 + (rand() + rand() - 1) * 500;
    glow(x, y, rand() * 130 + 12, i % 3 ? mid : accent, 0.012 + rand() * 0.05);
  }
  for (let i = 0; i < 4400; i++) {
    const x = 1600 * rand(),
      y = 900 * rand(),
      r = 0.32 + Math.pow(rand(), 8) * 1.5;
    g.fillStyle = rand() > 0.47 ? "white" : light;
    g.globalAlpha = rand() * 0.82 + 0.12;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
    if (i % 113 === 0) {
      glow(x, y, 13, accent, 0.58);
      g.fillStyle = "white";
      g.fillRect(x - 5, y - 0.5, 10, 1);
      g.fillRect(x - 0.5, y - 5, 1, 10);
    }
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  return (skyCache[theme] = c);
}
function font(size, bold) {
  return (
    (bold ? "bold " : "normal ") + size + 'px "Microsoft YaHei", sans-serif'
  );
}
function classicScene(c, d, i, pack = false) {
  const s = d.slides[i],
    g = c.getContext("2d"),
    blocks = [];
  c.width = 1600;
  c.height = 900;
  const [, dark, mid, accent, light, pale] = palettes[d.theme],
    paper = s.layout === "story",
    hero = s.layout === "cover";
  const art = images.get(srcOf(s, d)),
    astro = typeof s.image === "string";
  const color = paper ? dark : "#ffffff",
    muted = paper ? "#47536b" : "#e4e9ff",
    key = paper ? mid : light;
  function block(
    text,
    x,
    y,
    w,
    h,
    size,
    fill,
    bold = false,
    field = "",
    center = false,
  ) {
    let lines = [],
      lh;
    for (; size >= 14; size--) {
      lines = [];
      g.font = font(size, bold);
      lh = Math.ceil(size * 1.38);
      for (const part of String(text).split("\n")) {
        let line = "";
        const count = Math.max(
          1,
          Math.ceil(g.measureText(part).width / (w * 0.97)),
        );
        const target = Math.min(
          w * 0.97,
          Math.max(size * 3, Math.ceil(part.length / count) * size + 0.5),
        );
        for (const ch of part) {
          if (line && g.measureText(line + ch).width > target) {
            let cut = line.length;
            if (
              "，。、；！？：）》」…".includes(ch) ||
              "（《「".includes(line.at(-1))
            )
              cut--;
            if (cut > 0) {
              lines.push(line.slice(0, cut));
              line = line.slice(cut);
            }
          }
          line += ch;
        }
        lines.push(line);
      }
      if (
        lines.length * lh <= h &&
        lines.every((t) => g.measureText(t).width <= w)
      ) {
        if (
          lines.length === 2 &&
          lines[1].length <= 1 &&
          size > 25 &&
          text.length < 22
        )
          continue;
        break;
      }
    }
    blocks.push({
      lines,
      x,
      y,
      w,
      h,
      size,
      color: fill,
      lh,
      bold,
      field,
      center,
    });
  }
  function circle(x, y, r, f) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = f;
    g.fill();
  }
  function path(x, y, X, Y, f, w = 2) {
    g.strokeStyle = f;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(X, Y);
    g.stroke();
  }
  function orbit(x, y, rx, ry, rot, alpha = 0.35) {
    g.strokeStyle = light;
    g.globalAlpha = alpha;
    g.lineWidth = 1.4;
    g.beginPath();
    g.ellipse(x, y, rx, ry, rot, 0, 7);
    g.stroke();
    g.globalAlpha = 1;
  }
  if (s.composition && s.composition !== "classic") {
    compose({c,g,d,s,i,block,art,astro,blocks});
    return finish();
  }
  if (paper) {
    g.fillStyle = "#fafbff";
    g.fillRect(0, 0, 1600, 900);
  } else if (astro || d.theme === "iris") {
    g.drawImage(sky(d.theme), 0, 0);
  } else {
    const shade = g.createLinearGradient(300, 0, 1500, 800);
    shade.addColorStop(0, dark);
    shade.addColorStop(1, mid);
    g.fillStyle = shade;
    g.fillRect(0, 0, 1600, 900);
    g.save();
    g.lineWidth = 1.25;
    g.strokeStyle = light;
    if (d.theme === "teal") {
      for (let j = 0; j < 40; j++) {
        g.globalAlpha = 0.09 + j * 0.003;
        g.beginPath();
        g.moveTo(-20, 856 + j * 6);
        g.bezierCurveTo(
          670,
          1100 - j * 7,
          1130,
          460 + j * 14,
          1650,
          740 + j * 3,
        );
        g.stroke();
      }
    } else {
      for (let j = 0; j < 20; j++) {
        g.globalAlpha = 0.13;
        g.beginPath();
        if (d.theme === "ember") g.arc(1390, 795, 210 + j * 19, 0, Math.PI * 2);
        else {
          g.moveTo(742 + j * 55, 900);
          g.lineTo(1215 + j * 55, 0);
        }
        g.stroke();
      }
    }
    g.restore();
  }
  const noArt = !art || s.layout === "map";
  if (!noArt) {
    if (astro) {
      if (paper) {
        circle(1190, 450, 445, pale);
        circle(1190, 450, 361, dark);
      }
      g.save();
      g.translate(hero ? 1225 : 1190, hero ? 440 : 450);
      if (paper) {
        g.beginPath();
        g.arc(0, 0, 361, 0, Math.PI * 2);
        g.clip();
      }
      if (s.image === "saturn") g.rotate(-0.47);
      const width =
        s.image === "saturn"
          ? hero
            ? 1380
            : 870
          : s.image === "neptune"
            ? 1010
            : hero
              ? 816
              : 650;
      const height = (width * art.height) / art.width;
      if (s.image === "saturn") {
        g.beginPath();
        g.ellipse(0, 0, width * 0.49, height * 0.413, 0, 0, Math.PI * 2);
        g.clip();
        circle(-width * 0.006, 0, width * 0.202, dark);
      } else {
        const radius =
          width *
          ({ sun: 0.396, neptune: 0.275, jupiter: 0.37, mars: 0.368 }[
            s.image
          ] || 0.36);
        if (s.image === "mars" || s.image === "neptune") {
          g.beginPath();
          g.arc(0, 0, radius, 0, Math.PI * 2);
          g.clip();
        }
        circle(0, 0, radius, dark);
      }
      g.globalCompositeOperation = "screen";
      g.drawImage(art, -width / 2, -height / 2, width, height);
      g.restore();
      if (hero) {
        orbit(1190, 435, 929, 372, -0.48, 0.32);
        orbit(1190, 435, 1020, 415, -0.48, 0.21);
        circle(578, 969, 6, light);
        circle(1061, 98, 7, "#ffffff");
      }
    } else {
      const scale = Math.min(658 / art.width, 668 / art.height),
        w = art.width * scale,
        h = art.height * scale;
      g.drawImage(art, 1180 - w / 2, 450 - h / 2, w, h);
    }
  } else {
    const x = 1195,
      y = 450;
    if (s.diagram?.labels?.length) {
      const tags = s.diagram.labels;
      if (s.diagram.kind === "cycle" && [3, 4].includes(tags.length)) {
        const r = 224,
          step = (Math.PI * 2) / tags.length;
        const point = (a, delta = 0) => [
          x + (r + delta) * Math.cos(a),
          y + (r + delta) * Math.sin(a),
        ];
        // Stop each arc just outside the label, including the arrowhead.
        const clearance = (angle, direction) => {
          const [cx, cy] = point(angle);
          for (let gap = 0.2; gap < step; gap += 0.01) {
            const [px, py] = point(angle + direction * gap);
            if (Math.abs(px - cx) > 139 || Math.abs(py - cy) > 62) return gap;
          }
          return step / 3;
        };
        circle(x, y, 145, paper ? pale : mid);
        block("循环", x - 98, y - 31, 196, 68, 42, color, true, "", true);
        tags.forEach((tag, k) => {
          const a = -Math.PI / 2 + step * k,
            end = a + step - clearance(a + step, -1);
          g.lineWidth = 6;
          g.strokeStyle = key;
          g.beginPath();
          g.arc(x, y, r, a + clearance(a, 1), end);
          g.stroke();
          const [ax, ay] = point(end);
          for (const sign of [-1, 1]) {
            const [ex, ey] = point(end - 0.094, sign * 12);
            path(ax, ay, ex, ey, key, 6);
          }
          const [cx, cy] = point(a);
          g.beginPath();
          g.roundRect(cx - 124, cy - 47, 248, 94, 24);
          g.fillStyle = paper ? mid : light;
          g.fill();
          block(
            tag,
            cx - 114,
            cy - 24,
            228,
            56,
            33,
            paper ? "#ffffff" : dark,
            true,
            "",
            true,
          );
        });
      } else if (s.diagram.kind === "compare" && tags.length === 2) {
        tags.forEach((tag, k) => {
          const Y = 225 + k * 242;
          g.fillStyle = k ? (paper ? pale : mid) : accent;
          g.beginPath();
          g.roundRect(885, Y, 614, 196, 32);
          g.fill();
          block(
            k ? "B" : "A",
            925,
            Y + 60,
            95,
            82,
            54,
            k ? key : "#ffffff",
            true,
          );
          path(1026, Y + 42, 1026, Y + 154, k ? key : "#ffffff", 2);
          block(tag, 1062, Y + 68, 405, 82, 43, k ? color : "#ffffff", true);
        });
      } else
        tags.forEach((n, j) => {
          const Y = y + (j - (tags.length - 1) / 2) * 144;
          if (j && s.diagram.kind === "flow") {
            path(x, Y - 96, x, Y - 51, key, 4);
            path(x - 10, Y - 65, x, Y - 51, key, 4);
            path(x + 10, Y - 65, x, Y - 51, key, 4);
          }
          g.fillStyle = paper ? pale : mid;
          g.beginPath();
          g.roundRect(x - 281, Y - 47, 562, 94, 18);
          g.fill();
          circle(x - 222, Y, 29, accent);
          block(
            String(j + 1),
            x - 250,
            Y - 22,
            56,
            48,
            30,
            "#ffffff",
            true,
            "",
            true,
          );
          block(n, x - 159, Y - 26, 413, 65, 36, color, true);
        });
    } else if (
      s.layout === "map" &&
      s.image === null &&
      d.mode === "本地示例" &&
      s.refs[0] === 5
    ) {
      [
        "水星",
        "金星",
        "地球",
        "火星",
        "木星",
        "土星",
        "天王星",
        "海王星",
      ].forEach((n, k) => {
        const X = 954 + (k % 4) * 155,
          Y = 340 + Math.floor(k / 4) * 238;
        circle(
          X,
          Y,
          [15, 26, 28, 20, 55, 46, 36, 34][k],
          [
            "#9c9391",
            "#ffbf68",
            "#388cff",
            "#ea7551",
            "#e0a784",
            "#eac794",
            "#86e3fd",
            "#547afa",
          ][k],
        );
        block(n, X - 70, Y + 72, 140, 55, 29, color, false, "", true);
      });
    } else {
      const names = (
        s.layout === "map"
          ? s.refs.slice(0, 4).map((r) => d.nodes[r].name)
          : [d.topic, ...s.refs.slice(0, 2).map((r) => d.nodes[r].name)]
      ).filter((n, i, a) => a.indexOf(n) === i);
      orbit(x, y, 344, 315, -0.58, 0.65);
      orbit(x, y, 325, 365, 0.34, 0.42);
      circle(x + 340, y, 8, accent);
      circle(x - 300, y + 180, 12, key);
      const list = names.length ? names : [s.title];
      list.forEach((n, j) => {
        const Y = y + (j - (list.length - 1) / 2) * 148;
        if (j) path(x, Y - 94, x, Y - 54, key, 4);
        g.beginPath();
        g.roundRect(x - 237, Y - 55, 474, 110, 55);
        g.fillStyle = j ? (paper ? pale : mid) : accent;
        g.fill();
        block(
          n,
          x - 211,
          Y - 26,
          422,
          67,
          35,
          j ? color : "#ffffff",
          true,
          "",
          true,
        );
      });
    }
  }
  const label = hero
    ? astro && d.topic.includes("太阳系")
      ? "SOLAR SYSTEM"
      : "SCIENCE"
    : "0".repeat(i + 1 < 10 ? 1 : 0) + (i + 1) + "    /    " + d.topic;
  const top = hero ? 225 : 105;
  path(116, top + 23, 184, top + 23, hero ? "#f6cf96" : accent, 5);
  block(
    hero ? label.split("").join(" ") : label,
    207,
    top,
    hero ? 590 : 566,
    65,
    hero ? 29 : 28,
    hero ? "#ffdfb0" : key,
    true,
  );
  const titleSize = hero ? 119 : 76;
  const two = s.title.length > (hero ? 5 : 8);
  block(
    s.title.replace(/\s+/g, " "),
    109,
    hero ? (two ? 300 : 322) : two ? 221 : 278,
    hero ? 696 : 673,
    hero ? 262 : 231,
    titleSize,
    color,
    true,
    "title",
  );
  block(
    s.body.split(/\r?\n/).length <= 4 ? s.body : s.body.replace(/\s+/g, " "),
    117,
    hero ? (two ? 584 : 535) : two ? 482 : 443,
    645,
    hero ? 166 : 290,
    hero ? 40 : 39,
    muted,
    false,
    "body",
  );
  if (hero) {
    const X = 119,
      Y = 778;
    orbit(X + 20, Y + 14, 27, 9, -0.51, 0.95);
    circle(X + 20, Y + 14, 13, light);
    block(
      (astro && d.topic.includes("太阳系") ? "天文科普" : d.profile.field) +
        "    /    " +
        d.profile.education +
        (d.profile.education.endsWith("学") ||
        d.profile.education.endsWith("中")
          ? "生"
          : ""),
      X + 65,
      Y - 6,
      555,
      64,
      27,
      light,
    );
  } else {
    path(118, 790, 710, 790, paper ? "#d3d7e1" : "#566289");
    block(
      d.profile.field + "    /    " + d.profile.education,
      118,
      812,
      570,
      52,
      24,
      key,
    );
  }
  return finish();
  function finish(){
  const bg = pack ? c.toDataURL("image/jpeg", 0.94) : null;
  for (const b of blocks) {
    g.font = font(b.size, b.bold);
    g.fillStyle = b.color;
    g.textBaseline = "middle";
    g.textAlign = b.center ? "center" : "left";
    b.lines.forEach((line, j) =>
      g.fillText(line, b.x + (b.center ? b.w / 2 : 0), b.y + b.lh * (j + 0.5)),
    );
  }
  return { bg, blocks, notes: s.notes, composition:s.composition||"classic" };
  }
}

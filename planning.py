"""Plan recovery. Only the model may assign a concept to a teaching objective."""
from copy import deepcopy
from provider import AgentError
from resilience import diagnose, integer, references

RULES = """
先确定总页数 P（含首尾），正文可用 P-2 页。选出能讲清的核心概念，通常每张正文主讲 1 至 2 个。
知识点总数不能超过 min(14, 4×(P-2))。有必要时增设正文页，不能超出 profile.count。
先分配正文，再让首尾复用正文讲过的概念。首尾也必须各有 1 至 4 个引用，不能留空或罗列全篇。
区分三种编号。nodes[].index 是 fragments 中的证据编号。refs 和 parent 指向 nodes 的数组位置，从 0 起。
页面从 1 开始计数。例：三个知识点，四页的 refs 可依次为 [0]、[0,1]、[2]、[1,2]。
发送前检查正文各 refs 的并集恰好是从 0 到知识点总数减 1。goal 要体现每个引用的教学用途。
不要硬凑引用。材料不足时明确指出缺口。不要把示例编号照抄到自己的大纲里。
"""
PATCH = """
修复教学路径中出错的引用或学习目标，保留原来的知识图谱、页数、主题和教学策略。
concepts 中的 id 是唯一允许写进 refs 的编号。outline 仅供对照，diagnostics 是待解决的问题。
优先选择目标相关的正文页承接遗漏概念。必要时重分配到其他相关正文页，同时改写这些页的 goal。
首尾都要有引用，但首尾不计入正文覆盖。每页用 1 至 4 个不同的 id。不能丢失原有覆盖。
只返回发生变化的页面，用 page 指定原页码，每项都写完整的 goal 与 refs。只输出以下结构的 JSON。
{"changes":[{"page":2,"goal":"具体的讲解目标","refs":[0,1]}]}
"""


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def string(value, limit, label):
    require(isinstance(value,str) and 0 < len(value.strip()) <= limit, f"{label}应为1至{limit}字")
    return value.strip()


def refs_of(refs, count):
    require(isinstance(refs,list) and 1<=len(refs)<=4 and
            all(type(r) is int and 0<=r<count for r in refs), "每页须有1至4个有效知识点引用")
    return list(dict.fromkeys(refs))


def normalize(plan):
    plan = deepcopy(plan)
    if isinstance(plan.get("theme"), str):
        plan["theme"] = plan["theme"].strip().lower()
    for row in plan.get("nodes") if isinstance(plan.get("nodes"), list) else []:
        if isinstance(row, dict):
            for key in ("index", "parent"):
                if key in row:
                    row[key] = integer(row[key])
    if isinstance(plan.get("outline"), list):
        for row in plan["outline"]:
            if isinstance(row, dict) and "refs" in row:
                row["refs"] = references(row["refs"])
    return plan


def evaluate(plan, candidates, count):
    raw = plan.get("nodes")
    require(isinstance(raw, list) and 1 <= len(raw) <= 14, "nodes 须包含 1 至 14 个知识点")
    nodes = []
    for i, node in enumerate(raw):
        require(isinstance(node, dict), f"nodes[{i}] 须为对象")
        k, p = node.get("index"), node.get("parent")
        require(type(k) is int and 0 <= k < len(candidates),
                f"nodes[{i}].index 只能用证据编号 0 至 {len(candidates)-1}")
        require(type(p) is int and -1 <= p < i, f"nodes[{i}].parent 只能为 -1 或比 {i} 小的非负整数")
        nodes.append({**candidates[k], "name":string(node.get("name"),16,f"nodes[{i}].name"),
                      "parent":p, "relation":string(node.get("relation"),6,f"nodes[{i}].relation")})
    raw_outline = plan.get("outline")
    require(isinstance(raw_outline, list) and 3 <= len(raw_outline) <= count, f"outline 须包含首尾，共 3 至 {count} 页")
    size = len(raw_outline)
    maximum = 4 * (size - 2)
    require(len(nodes) <= maximum,
            f"现有 {size-2} 页正文最多覆盖 {maximum} 个知识点，现有 {len(nodes)} 个。请重新组织概念或在 {count} 页内增加正文")
    require(plan.get("theme") in ("iris","teal","ember","ink","grove","cobalt"),"theme 只能为 iris、teal、ember、ink、grove 或 cobalt")
    strategy = string(plan.get("strategy"),400,"strategy 教学策略")
    outline, issues, covered = [], [], set()
    for page, row in enumerate(raw_outline, 1):
        row = row if isinstance(row, dict) else {}
        goal = row.get("goal")
        refs = row.get("refs")
        try:
            goal = string(goal,120,"goal")
        except ValueError as exc:
            issues.append(f"第{page}页 {exc}")
            goal = ""
        try:
            refs = refs_of(refs, len(nodes))
        except ValueError:
            reason = "缺少引用" if refs is None or refs == [] else "引用需为整数数组"
            if isinstance(refs, list) and refs:
                bad = [v for v in refs if type(v) is int and not 0 <= v < len(nodes)]
                if bad:
                    reason = "编号越界 " + str(bad[:4])[:48]
                if len(refs) > 4:
                    reason = f"有 {len(refs)} 个引用，超过 4 个"
            issues.append(f"第{page}页{reason}，refs 须选 1 至 4 个编号，范围 0 至 {len(nodes)-1}")
            refs = []
        if 1 < page < size:
            covered.update(refs)
        outline.append({"goal":goal, "refs":refs})
    missing = [f"{i}（{node['name']}）" for i,node in enumerate(nodes) if i not in covered]
    if missing:
        issues.append("正文第2至" + str(size-1) + "页缺少知识点 " + "、".join(missing))
    return (nodes, outline, strategy, plan["theme"]), issues


def parse_plan(obj, candidates, count):
    result, issues = evaluate(normalize(obj), candidates, count)
    require(not issues, "。".join(issues))
    return result


def merge_changes(base, response):
    """Only use numbered edits, never a model-supplied replacement graph."""
    if "nodes" in response and response["nodes"] != base["nodes"]:
        raise ValueError("修补时不能替换知识图谱，请遵循原 concepts 编号")
    size = len(base["outline"])
    changes = response.get("changes")
    if changes is None and isinstance(response.get("outline"), list) and len(response["outline"]) == size:
        changes = [dict(item, page=item.get("page", i)) if isinstance(item, dict) else item
                   for i, item in enumerate(response["outline"], 1)]
    require(isinstance(changes, list) and 1 <= len(changes) <= size, "changes 必须列出需要修改的原页码和引用")
    result = deepcopy(base)
    seen = set()
    for row in changes:
        require(isinstance(row, dict), "changes 的每一项须为对象")
        n = integer(row.get("page"))
        require(type(n) is int and 1 <= n <= size and n not in seen, f"changes.page 在 1 至 {size} 之间，不能重复")
        seen.add(n)
        before = result["outline"][n-1]
        before = before if isinstance(before, dict) else {}
        result["outline"][n-1] = {k:row.get(k, before.get(k)) for k in ("goal","refs")}
    return result


def create_plan(client, emit, role, base, candidates):
    count = base["profile"]["count"]
    limits = dict(max_pages=count, max_nodes=min(14, 4*(count-2)), refs_per_page=[1,4],
                  body_pages="第2页至倒数第2页，合计覆盖全部知识点")
    data = dict(base, limits=limits, fragments=[dict(index=i, **x) for i,x in enumerate(candidates)])
    frozen = None
    issues = []
    for attempt in range(4):
        if frozen is not None:
            payload = dict(base, diagnostics=issues, strategy=frozen["strategy"],
                           concepts=[dict(id=i,name=n["name"],quote=n["quote"]) for i,n in enumerate(result[0])],
                           outline=[dict(page=i, goal=r["goal"], refs=r["refs"]) for i,r in enumerate(result[1],1)])
            prompt = PATCH
        else:
            payload = dict(data, diagnostics=issues)
            prompt = role + RULES
            if issues:
                prompt += "\n请根据 diagnostics 重新规划，先验证编号与覆盖再输出。"
        try:
            reply = client.complete("教学规划", prompt, payload, lambda x:x, emit, managed=True)
            raw = merge_changes(frozen, reply) if frozen is not None else reply
            plan = normalize(raw)
            if plan != raw:
                emit("教学规划","已在本机规范编号、引用格式或去除重复引用")
            result, issues = evaluate(plan, candidates, count)
            if not issues:
                if attempt:
                    emit("教学规划",f"补正通过。正文已覆盖全部 {len(result[0])} 个知识点")
                return result
            frozen = plan
        except (ValueError, TypeError, AttributeError, KeyError, IndexError) as exc:
            error = diagnose(exc)
            issues = [error] + (issues[:40] if frozen else [])
        if attempt == 3:
            break
        if attempt == 2:
            # An invalid topology or repeated patch failure needs a fresh, bounded plan.
            frozen = None
        action = "保留知识图谱，正在补正大纲" if frozen else "正在补正教学规划"
        emit("教学规划",f"{action}（{attempt+1}/3）。"+"。".join(issues)[:280],"retry")
    raise AgentError("教学规划经三次补正仍未通过。"+"。".join(issues)[:280]+"。未生成定稿。")


"""Evidence planner → writer → mandatory editor → render → critic ↔ focused repair."""
import copy
import re
import unicodedata
from difflib import SequenceMatcher

from engine import DEFAULT, LAYOUTS, fragments, rank
from provider import AgentError, PRO
from planning import create_plan, parse_plan, refs_of, require, string
from pipeline import BatchGroup, compact_targets, accepted
import rendering
import pedagogy
import art_direction as direction

BATCH = 4


PLAN = """负责受众分析、知识图谱和教学路径。先判断素材能否支持主题。识别已有经验、核心疑问和容易误解的条件。
以一个可检验的问题串起开场、观察、机制、迁移与回顾，避免概念堆砌。年龄决定句长与互动，学历决定术语和推理层数，专业决定例子。对相互矛盾的材料保留分歧或要求补充。
返回 {"strategy":"具体教学策略","theme":"teal","nodes":[{"name":"概念名","index":0,"parent":-1,"relation":"包含"}],"outline":[{"goal":"本页让受众学会什么","refs":[0]}]}。
nodes 按先修顺序，最多14个，index 是候选片段编号，从0起，parent 是前置节点的数组下标或-1，必须指向更早节点。relation 不超过6字，可为解释、前提、比较、举例等。
outline 含首尾，尽量满足目标页数，证据不足宁可减少，至少3页，不能超目标。每页1至4个 refs，指向 nodes 从0起的下标，正文页合计必须覆盖全部节点。开场引出具体问题，收尾用新情境检验理解。"""

FORMAT = """返回 {"pages":[{"page":1,"title":"标题","body":"屏幕正文","notes":"口语讲稿","layout":"cover","image":null,"diagram":{"kind":"list","labels":["概念甲","概念乙"]},"reason":"具体设计或修改理由"}]}。
样例仅示字段，遵循实际页码与主题。仅按输入 targets 的页码顺序输出，一页一项，page 从1起。引用由系统固定。标题建议16字内，最多24字。正文尽量在60字内，最多86字，封面尽量在22字内，最多32字，讲稿每页40至260字，讲稿解释证据、串联上下页，不能照读屏幕。
版式 cover 仅用于第一页，story 浅色图文，focus 深色聚焦，map 概念图解。选择切题配图 image（素材图片的整数编号或内置图片ID），或 diagram 图解，map 必须用图解，二者互斥，另一项填 null。没有合适配图时用图解，图解 kind 为 flow 有方向步骤、list 并列要点、compare 两项对比、cycle 真实闭环。labels 每项1至9字，共2至5项，compare 恰好2项，cycle 只用3或4项、每项不超过6字。仅证据支持的顺序可用 flow。不要用图解重复整段正文，不用无关图片。"""
WRITE = """作为科普讲师兼视觉设计师，结合受众策略、全篇大纲、前页衔接和目标页证据写初稿。
标题要传递发现或引发观察。一页只解答一个问题。重要术语首次出现要解释。小学用短句、具体生活现象和可回答的问题，说明类比的边界。中学说清条件与机制。大学或专业受众强调证据如何支持结论及其局限。对老年受众保留尊重与短句，勿用儿童称谓。末页讲稿给出回顾题的答案或判据。不得把教学目标抄成正文。"""
REVISE = """担任总编。对每个目标页执行实质性改写，包含封面与尾页。保留用户意图、科学含义、原有正确数字、专名与重要限定。逐项对照该页证据，删去无依据事实，降低不必要的术语密度，补足从观察到结论的推理，改善问题和过渡。至少实质改进正文、讲稿之一，不能只换标点或只换标题。讲得准确时优先改善讲稿。尊重合适的手工版式、图片和标题。理由指出具体改动。"""
REPAIR = """只修复 targets 中列出的问题页。逐条响应 issues，检索本页证据，必要时删去结论或改为可回答的问题。已通过的页面只作上下文。禁止添加出处外的新数据或只改变标点。"""
CRITIC = """你是独立终审，按证据逐页核实标题、正文、讲稿和图解，再看全篇次序、重复、转场与末页能否检验开场问题。
返回 {"checks":[{"page":1,"evidence":5,"audience":5,"logic":5,"visual":5,"issues":[],"verdict":"具体核验依据"}]}，只按 targets 顺序覆盖每个目标页，不要漏页。
每维整数1至5分。3为有实质问题，4为可投影讲解，5为优秀。未获所引证据支持、单位或条件错误、错误因果、图文相悖时 evidence 必须低于4。受众听不懂或明显低幼时 audience 低于4。重复、跳步、无意义提问时 logic 低于4。图示干扰、字太密、流程方向不成立时 visual 低于4。收到图像时按页码顺序检查实际渲染的遮挡、换行和标签。没有图像时仅评版式指标、图注和图解语义。任何需要修复的问题写入 issues 字符串数组，给出可执行的修改指令。通过的页 issues 必须为空。不要迁就前序作者。"""


def substantive(a,b):
    def norm(t):
        return re.sub(r"[\W_]+","",unicodedata.normalize("NFKC",t).casefold())
    a,b=norm(a),norm(b)
    return a!=b and SequenceMatcher(None,a,b,autojunk=False).ratio()<.97


def page_text(s):
    return {k:s.get(k) for k in ("title","body","notes","layout","image","diagram","refs","composition")}


def validate_pages(obj, targets, images, must_edit):
    pages=obj["pages"]
    require(len(pages)==len(targets), "返回页数与指定页数不符")
    result=[]
    for s,t in zip(pages,targets):
        num=t["page"]
        require(type(s["page"]) is int and s["page"]==num,"必须按指定页码逐页返回")
        layout=s["layout"]
        require(layout in LAYOUTS and (layout=="cover")== (num==1),f"第{num}页版式不合要求，仅首页使用cover")
        title=string(s["title"],24,"标题")
        body=string(s["body"],32 if num==1 else 86,"正文")
        notes=string(s["notes"],320,"讲稿")
        require(len(notes)>=32, f"第{num}页讲稿过短，请补充讲解")
        image,diagram=s.get("image"),s.get("diagram")
        require((image is None)!=(diagram is None),"必须选择一张有效图片或一组图解")
        if image is not None:
            require(type(image) in (int,str) and image in images and layout!="map","图片编号无效，map版式须用图解")
        else:
            kind,tags=diagram["kind"],diagram["labels"]
            require(kind in ("list","flow","compare","cycle") and isinstance(tags,list) and 2<=len(tags)<=5
                    and (kind!="compare" or len(tags)==2),"图解类型或标签数量不正确")
            if kind=="cycle":
                require(len(tags) in (3,4) and all(len(x)<=6 for x in tags),"循环须有3至4个短标签，每项最多6字")
            require(len(set(tags))==len(tags),"图解标签不能重复")
            diagram=dict(kind=kind, labels=[string(x,9,"图解标签") for x in tags])
        if must_edit:
            before=t["draft"]
            require(substantive(before["body"],body) or substantive(before["notes"],notes),
                    f"第{num}页正文与讲稿没有实质改写，请重新组织讲稿")
        result.append(dict(title=title,body=body,notes=notes,layout=layout,refs=t["refs"],image=image,
                           diagram=diagram,composition=s.get("composition") if isinstance(s.get("composition"),str) else None,reason=string(s["reason"],200,"设计理由")))
    return result


DIMENSIONS={"evidence":"证据","audience":"受众","logic":"逻辑","visual":"视觉"}


def judgments(obj, ids, dimensions=DIMENSIONS):
    rows=obj["checks"]
    require(len(rows)==len(ids),"审稿结果缺页")
    result=[]
    for row,num in zip(rows,ids):
        require(type(row["page"]) is int and row["page"]==num,"审稿编号不连续")
        issues=row["issues"]
        require(isinstance(issues,list) and all(isinstance(x,str) and x.strip() for x in issues),"issues 必须为字符串数组")
        notes=list(issues)
        scores={}
        for key,name in dimensions.items():
            score=row[key]
            require(type(score) is int and 1<=score<=5,key+" 评分必须是1到5的整数")
            scores[key]=score
            if score<4:
                notes.append(name+"未达4分，请按审稿意见返修")
        result.append(dict(page=num,scores=scores,issues=notes,verdict=string(row["verdict"],300,"审稿依据")))
    return result


def merge_edit(draft,row,revision):
    """Only unchanged fields may be omitted. Never synthesize the model's edits."""
    if revision and "notes" not in row and row.get("body",draft["body"])==draft["body"]:
        raise ValueError("缺少字段 notes，须实质改写讲稿或正文")
    patch=dict(row)
    if patch.get("diagram") is not None and "image" not in patch:
        patch["image"]=None
    if patch.get("image") is not None and "diagram" not in patch:
        patch["diagram"]=None
    updated={**draft,**patch}
    if not revision:
        require(any(updated.get(k)!=draft.get(k) for k in draft if k!="refs"),
                "返修没有实际更改页面，请落实本页意见")
    return updated


def batches(ids,width=BATCH):
    for start in range(0,len(ids),width):
        yield ids[start:start+width]


def prepare(data,generate):
    sources=data["sources"]
    require(isinstance(sources,list) and 1<=len(sources)<=15,"请保留1至15份素材")
    for src in sources:
        string(src["name"],160,"素材名")
        require(isinstance(src["text"],str) and len(src["text"])<=80000,"素材过长")
        if src.get("image"):
            require(re.fullmatch(r"data:image/(?:jpeg|png|webp);base64,[0-9a-zA-Z+/=]+",src["image"]),"图片格式无效")
    p={k:data["profile"].get(k,v) for k,v in DEFAULT.items()}
    for k in ("field","education","age","tone"):
        string(p[k],40,"受众信息")
    require(type(p["count"]) is int and 3<=p["count"]<=16,"目标页数须在3至16之间")
    doc=dict(topic=string(data["topic"],32,"主题"),need=str(data.get("need",""))[:800],profile=p,sources=sources)
    if generate:
        return doc
    require(data["theme"] in ("iris","teal","ember","ink","grove","cobalt"),"未知主题")
    nodes=data["nodes"]
    require(0<len(nodes)<=24,"当前课件缺少可用知识点")
    for i,n in enumerate(nodes):
        k,line=n["source"],n["line"]
        require(type(k) is int and 0<=k<len(sources),"知识点来源不存在")
        lines=sources[k]["text"].splitlines()
        require(type(line) is int and 1<=line<=len(lines) and string(n["quote"],800,"原文") in lines[line-1],
                f"第{i+1}个知识点与原文行不符，请从素材重新生成")
        require(type(n["parent"]) is int and -1<=n["parent"]<i,"前置关系错误")
        string(n["name"],16,"知识点")
    require(1<=len(data["slides"])<=32,"当前课件需1至32页")
    slides=[]
    for num,s in enumerate(data["slides"],1):
        try:
            refs=refs_of(s["refs"],len(nodes))
        except ValueError:
            raise AgentError(f"请先在第 {num} 页的「编辑文字」中关联 1 至 4 个知识点。") from None
        slide=page_text(s)
        require(all(isinstance(slide[k],str) and len(slide[k])<=limit for k,limit in
                    [("body",115),("title",32),("notes",3000)]),"页面字段超出限制")
        slides.append({**slide,"refs":refs})
    return dict(**doc,nodes=nodes,theme=data["theme"],slides=slides)


def fact_checks(obj,doc,ids=None):
    if ids is None:
        ids=range(1,len(doc["slides"])+1)
    slides=[doc["slides"][i-1] for i in ids]
    rows=judgments(obj,ids,{k:v for k,v in DIMENSIONS.items() if k!="visual"})
    for item,row,s in zip(obj["checks"],rows,slides):
        anchor=string(item["anchor"],80,"证据摘录")
        require(len(anchor)>=4 and any(anchor in doc["nodes"][r]["quote"] for r in s["refs"]),
                f"第{row['page']}页的anchor必须逐字摘录本页引用中的连续原文，不能改写")
        row["anchor"]=anchor
    return rows


class Studio:
    def __init__(self, client, emit, save):
        self.client=client
        self.emit=emit
        self.save=save

    def mark(self, **values):
        self.state.update(values)
        self.save(self.state)

    def create(self, data, generate, instruction="", state=None):
        self.emit("证据整理","检查来源与受众信息")
        if state is None:
            doc=prepare(data,generate)
            state=dict(doc=doc,phase="plan",generate=generate,instruction=str(instruction)[:600],
                       rounds=[],cache={},checks=[],facts=[])
        self.state=state
        self.doc=doc=state["doc"]
        self.reviews=state["rounds"]
        self.mark()
        self.images=[dict(id=k,caption=v) for k,v in
                     dict(saturn="土星与光环",sun="太阳活动",mars="火星",neptune="海王星",jupiter="木星").items()]
        for i,src in enumerate(doc["sources"]):
            if src.get("image"):
                self.images.append(dict(id=i,caption=src["text"][:220] or "未标注图片，不推测其内容"))
        self.base={k:doc[k] for k in ("topic","need","profile")}
        self.base["audience_guidance"]=pedagogy.audience(doc["profile"])
        self.base["editor_request"]=state["instruction"]
        if state["phase"]!="plan":
            self.outline,self.strategy=state["outline"],state["strategy"]
            self.emit("恢复任务","沿用已保存的知识点、大纲和有效页面")
        elif state["generate"]:
            candidates=rank(fragments(doc["sources"]),doc["topic"],doc["need"],doc["profile"],40)
            if not candidates:
                raise AgentError("素材中未发现文字证据，请粘贴原文或补充图注。")
            self.emit("证据整理",f"从 {len(doc['sources'])} 份素材选出 {len(candidates)} 条候选证据")
            result=create_plan(self.client,self.emit,PLAN+pedagogy.PLANNING,self.base,candidates)
            doc["nodes"],self.outline,self.strategy,doc["theme"]=result
            doc["slides"]=[]
            self.emit("教学规划",self.strategy)
        else:
            self.outline=[dict(goal=s["title"],refs=s["refs"]) for s in doc["slides"]]
            self.strategy="保留现有讲解顺序和用户的正确内容，按画像改善叙事、过渡、互动和投影可读性。"
            self.emit("证据整理",f"已回查 {len(doc['nodes'])} 个知识点的来源行")
        self.base.update(outline=self.outline,strategy=self.strategy,images=self.images,
                         concepts=[dict(id=i,name=n["name"],parent=n["parent"],relation=n["relation"])
                                   for i,n in enumerate(doc["nodes"])])
        self.base["palette"]=doc["theme"]
        doc["mode"]=self.client.model
        ids=list(range(1,len(self.outline)+1))
        self.directions=[direction.brief(doc["topic"],self.target(n),len(ids)) for n in ids]
        self.emit("视觉策划",f"已为 {len(ids)} 页分配观察重点、图解和可用插画")
        if state["phase"]=="plan":
            self.mark(phase="write" if state["generate"] else "revise",todo=ids,
                      outline=self.outline,strategy=self.strategy,before=copy.deepcopy(doc["slides"]))
        if state["phase"]=="write":
            self.write(state["todo"],"分镜写作",WRITE)
            self.mark(phase="revise",todo=ids,before=copy.deepcopy(doc["slides"]))
        if state["phase"]=="revise":
            self.write(state["todo"],"逐页精修",REVISE,original=state["before"])
            self.mark(phase="arrange")
        if state["phase"] in ("reviewed","repair"):
            failures={r["page"]:r["issues"]+[r["verdict"]] for r in self.reviews[-1] if r["issues"]}
            if state["phase"]=="reviewed":
                self.mark(phase="repair",todo=list(failures))
            self.write(state["todo"],"定向返修",REPAIR,failures,state["before"])
            self.mark(phase="arrange")
        if state["phase"]=="arrange":
            variety=direction.arrange(doc["slides"],doc["topic"],[self.target(n) for n in ids])
            self.emit("视觉策划",f"全篇采用 {variety} 种构图，已检查邻页重复与图文适配")
            self.mark(phase="review",facts=[],checks=[],cache={},science={})
        self.emit("画面预检",f"渲染 {len(ids)} 页并检查字号与边界")
        rendered=rendering.render(doc,self.client.vision)
        if state["phase"]=="review":
            checks=self.review(ids,rendered)
            require([r["page"] for r in checks]==ids,"审稿结果缺页")
            self.reviews.append(checks)
            failed=[str(r["page"]) for r in checks if r["issues"]]
            self.mark(phase="reviewed" if failed else "package",facts=[],checks=[],cache={},science={})
            if failed:
                self.emit("审稿反馈","已保留全部页面。第 "+"、".join(failed)+" 页待修改，已暂停付费调用。","retry")
                try:
                    return rendering.package(doc,rendered,checks)
                except Exception:
                    self.emit("审阅稿","已保存项目与完整审稿意见。点击下载可在本机重新打包。","retry")
                    return None
        require(state["phase"]=="package" and self.reviews and
                [r["page"] for r in self.reviews[-1] if not r["issues"]]==ids,"终审尚未通过")
        self.emit("交付复验","复读 PowerPoint 文本框与演讲备注")
        blob=rendering.package(doc,rendered)
        self.emit("交付复验",f"{len(ids)} 页通过，定稿已生成")
        return blob

    def target(self,n):
        slide=self.outline[n-1]
        evidence=[dict(id=r,**self.doc["nodes"][r]) for r in slide["refs"]]
        return {"page":n,**slide,"evidence":evidence}

    def write(self,ids,stage,role,issues=None,original=None):
        slides=self.doc["slides"]
        images=[x["id"] for x in self.images]
        group=BatchGroup(self)
        # Draft teams share an outline. The editor then sees both sides of each seam.
        width=8 if role==REVISE and self.client.model==PRO else BATCH
        context=[dict(page=i,**{k:s.get(k) for k in ("title","body","layout","composition","diagram","image")})
                 for i,s in enumerate(slides,1)]
        extra=pedagogy.WRITING+({REVISE:pedagogy.EDITING,REPAIR:pedagogy.FIX}.get(role,""))
        prompt=role+extra+FORMAT+direction.WRITING+pedagogy.SHARED
        if original is not None:
            prompt=role+extra+pedagogy.DELTA+pedagogy.EDIT_FORMAT+direction.WRITING+pedagogy.SHARED
        else:
            prompt+=pedagogy.PARALLEL
        for nums in batches(ids,width):
            targets=[]
            for i in nums:
                t=self.target(i)
                t["art_direction"]=self.directions[i-1]
                if original is not None:
                    t["draft"]=page_text(slides[i-1])
                if issues:
                    t["issues"]=list(dict.fromkeys(issues[i]))
                targets.append(t)
            page_targets={t["page"]:t for t in targets}
            def check(row,n,by_page=page_targets):
                if original is not None:
                    row=merge_edit(by_page[n]["draft"],row,role==REVISE)
                page=validate_pages({"pages":[row]},[by_page[n]],images,role==REVISE)[0]
                if original is not None:
                    require(any(substantive(original[n-1][k],page[k]) for k in ("notes","body")),
                            f"第{n}页须保留相对初稿的实质改写")
                return page
            payload={**self.base,"context":[s for s in context if s["page"] not in nums],
                     **compact_targets(targets)}
            group.add(stage,nums,prompt,payload,check,"pages",images=images)
        group.finish(2)
        pages=accepted(self.state)
        require(sorted(pages)==sorted(ids),"仍有页面未完成，已保留有效内容。")
        for i in ids:
            if original is None:
                slides.append(pages[i])
            else:
                slides[i-1]=pages[i]
        self.mark(todo=[],cache={})

    def review(self,ids,rendered):
        slides=self.doc["slides"]
        group=BatchGroup(self)
        if self.client.dual_review:
            # The two critics cannot see one another's decisions.
            cited=sorted({r for s in slides for r in s["refs"]})
            corpus=[dict(id=r,quote=self.doc["nodes"][r]["quote"]) for r in cited]
            material={**self.base,"evidence":corpus,
                      "pages":[dict(page=i,**page_text(s)) for i,s in enumerate(slides,1)]}
            group.add("科学审校",ids,pedagogy.SCIENCE,material,
                      lambda row,n:fact_checks({"checks":[row]},self.doc,[n])[0],"checks",bucket="science")
        else:
            context=[dict(page=i,**{k:s.get(k) for k in ("title","body","layout","composition","diagram","image")})
                     for i,s in enumerate(slides,1)]
        board=direction.board(slides)
        for nums in batches(ids):
            targets=[]
            for n in nums:
                spec=rendered[n-1]
                targets.append({**self.target(n),"slide":page_text(slides[n-1]),
                    "fonts":[[b["field"],b["size"],len(b["lines"])] for b in spec["blocks"]]})
            previews={n:rendered[n-1]["preview"] for n in nums} if self.client.vision else {}
            packet=compact_targets(targets)
            if self.client.dual_review:
                group.add("视觉终审",nums,pedagogy.VISUAL+direction.REVIEW+pedagogy.SHARED,
                    dict(topic=self.doc["topic"],profile=self.doc["profile"],deck_design=board,**packet),
                    lambda row,n:judgments({"checks":[row]},[n],{"visual":"视觉"})[0],
                    "checks",previews=previews,review=True,overview=rendered[0].get("overview"))
            else:
                group.add("独立终审",nums,CRITIC+direction.REVIEW+pedagogy.SHARED,
                        {**self.base,"context":[s for s in context if s["page"] not in nums],
                         **packet,"deck_design":board},
                        lambda row,n:judgments({"checks":[row]},[n])[0],
                        "checks",previews=previews,review=True)
        group.finish(3)
        visuals=accepted(self.state)
        facts=accepted(self.state,"science")
        require(sorted(visuals)==ids and (not self.client.dual_review or sorted(facts)==ids),
                "终审记录不完整，已保留完成的审核。")
        final=[]
        for n in ids:
            v=visuals[n]
            if self.client.dual_review:
                r=copy.deepcopy(facts[n])
                r["scores"].update(v["scores"])
                r["issues"].extend("画面："+q for q in v["issues"])
                r["visualVerdict"]=v["verdict"]
                if v["issues"]:
                    r["issues"].append(v["verdict"])
            else:
                r=copy.deepcopy(v)
            s=slides[n-1]
            r["issues"].extend(rendering.layout_issues(rendered[n-1]["blocks"]))
            quotes=" ".join(self.doc["nodes"][k]["quote"] for k in s["refs"])
            texts=" ".join([s["title"],s["body"],s["notes"]]+(s.get("diagram") or {}).get("labels",[]))
            def numbers(t):
                return set(re.findall(r"[-+]?\d+(?:\.\d+)?%?",unicodedata.normalize("NFKC",t)))
            missing=numbers(texts)-numbers(quotes)
            if missing:
                r["issues"].append("原文未出现数字 "+",".join(sorted(missing))+"，请删除无依据数据或编号")
            if any(x["title"]==s["title"] or x["body"]==s["body"] for x in slides[:n-1]):
                r["issues"].append("与前页标题或正文完全重复，请改写")
            require(set(r["scores"])==set(DIMENSIONS),"终审评分缺少维度")
            final.append(r)
        return final



def caption(client,data):
    uri=data["image"]
    require(re.fullmatch(r"data:image/jpeg;base64,[0-9a-zA-Z+/=]+",uri),"图片格式错误")
    return client.complete("识图","仅描述图中可辨认的科学信息和文字，说明不确定处。返回 {\"caption\":\"图注\"}。",
        {},lambda x:dict(caption=string(x["caption"],600,"图注")),lambda *_:None,[uri],review=True)


def edit(client,data):
    s=data["slide"]
    evidence=[data["nodes"][r] for r in s["refs"]]
    require(evidence,"请先关联知识点")
    def check(obj):
        return {**s,**{k:string(obj[k],limit,k) for k,limit in [("title",32),("body",115),("notes",1500)]}}
    return client.complete("单页编辑",pedagogy.audience(data["profile"])+"按用户指令编辑单页，结合前后页衔接，保持未要求修改的内容。输出 {\"title\":\"标题\",\"body\":\"正文\",\"notes\":\"演讲稿\"}，标题不超过24字，正文不超过86字。",
        dict(request=data["command"],profile=data["profile"],page=page_text(s),evidence=evidence,
             neighbors=data.get("neighbors",[])),check,lambda *_:None)


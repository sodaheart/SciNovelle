"""Per-deck visual direction and content-preserving composition choices."""
import re
from collections import Counter

MOTIFS = {
    "landscape": ("山林与河流插画", r"水循环|蒸发|凝结|河流|山川|湖泊|降水|径流|入渗|气候|海洋|地貌|水汽"),
    "botanic": ("叶片与露珠插画", r"叶片|树叶|植物|光合作用|蒸腾|叶绿|森林|露珠"),
    "prism": ("三棱镜色散示意", r"棱镜|色散|光谱|彩虹|白光"),
    "circuit": ("芯片电路插画", r"芯片|电路|处理器|人工智能|计算机|半导体|集成电路|算力"),
}
PICTURE = ("classic","portrait","feature","atlas","horizon")
DIAGRAM = {
    "flow": ("trail","ledger","constellation","classic"),
    "compare": ("duel","ledger","classic"),
    "cycle": ("wheel","classic"),
    "list": ("constellation","ledger","manifesto","classic"),
}
WRITING = """
先明确观众要看清的细节，再选图与构图。初稿每页用 composition 指定构图 ID，精修或返修时未变的字段可省略。结合 art_direction 和全篇大纲安排节奏，避免复制前页的图和构图。
有出处明确且相关的配图时优先用上传图，写出应该观察什么，不得臆造细节。照片可用 portrait 左图右文、feature 大特写、atlas 上图下文、horizon 横幅大图、classic 右图左文。末页可以用 encore 留出讨论空间。资料图和标注图应保留整体。不要拿无关天体配其他主题。
没有合适照片时用 diagram。对照类优先 duel，流程类 trail，循环类 wheel，独立分项可用 ledger、constellation 或 manifesto。仅在 art_direction 中明确允许时可用相应的科学插画搭配 list 或 flow，标签严格来自材料。插画是情境引导，不能当成观测证据。
compare 和 duel 只渲染两条文字标签，不自动生成结构、照片或三维视角。要比较时直接写出可核对的差异或不变量。没有适用图片就改为文字推理、预测或讲者演示任务，不能要求观众观察屏幕上不存在的图。比如分子旋转，若没有成对模型图，就请讲者转动手中模型并询问哪些连接保持不变，避免写“看右侧两张图”。返修时也遵照此限制。
重点写进一句清晰标题，正文尽量控制在 36–56 字。画面已经讲清的内容不要再抄一遍，举例、条件和过渡放进讲稿。reason 应能解释此构图为什么有助于理解。不得以丰富视觉为由虚构数值、顺序或因果。
"""
REVIEW = """
deck_design 是本轮全篇已渲染的构图记录。结合 actual 图像，检查邻页是否机械重复、强行放大的图是否截掉关键特征、文字是否压住图解、插画是否暗示了材料没有的因果。配图和概念无关、图解方向错误、看不清关键内容都必须给出具体问题及可用的替代构图。刻意重复的连续对照可保留。不要机械要求每页更换风格。只将本页确实存在的问题列入本页 issues。总览中的问题不可复制给无关页。正文或讲稿明确要求观察屏幕上缺失的结构时必须指出，并建议改用能独立成立的文字推理或实物演示。若本页教学任务已完整，单纯希望增加立体渲染、动画等润色建议放入 verdict，不作为硬伤。
"""


def allowed_art(topic, target):
    content = " ".join([topic if target["page"]==1 else "", target["goal"]]+[
        n["name"]+" "+n["quote"] for n in target["evidence"]])
    return [k for k,(_,pattern) in MOTIFS.items() if re.search(pattern,content)]


def brief(topic, target, total):
    n=target["page"]
    aim = ("开场现象，单一视觉焦点" if n==1 else "迁移提问，给听众留白" if n==total
           else ("观察细节与证据","机制与关系","对照辨析","回扣问题")[n%4])
    return dict(focus=aim,optional_illustration={k:MOTIFS[k][0] for k in allowed_art(topic,target)})


def arrange(slides, topic, targets):
    """Resolve visual hints without changing words, relations, references or photos."""
    counts = Counter()
    history = []
    for index,(slide,t) in enumerate(zip(slides,targets)):
        hint = slide.get("composition")
        kind = (slide.get("diagram") or {}).get("kind")
        photo = slide.get("image") is not None
        choices = list(PICTURE if photo else DIAGRAM.get(kind,("classic",)))
        if index==0:
            choices = ["classic","feature","horizon"] if photo else [choices[0],"classic"]
            if kind=="list": choices.insert(0,"manifesto")
        if index==len(slides)-1 and (photo or kind in ("list","flow")):
            choices.insert(0,"encore")
        motifs = allowed_art(topic,t) if not photo and kind in ("flow","list") else []
        for k in motifs:
            if counts[k]==0: choices.insert(0,k)
        if photo and type(slide["image"]) is int and index==0:
            choices=["feature","classic","horizon"]
        if hint in choices and hint not in history[-1:] and counts[hint] <= min(counts[k] for k in choices)+1:
            selected=hint
        else:
            selected=min(choices,key=lambda k:(k in history[-1:],counts[k],k in history[-2:]))
        counts[selected]+=1
        slide["composition"]=selected
        history.append(selected)
    return len(counts)


def board(slides):
    return [dict(page=i,composition=s.get("composition","classic"),layout=s["layout"],
                 image=s.get("image"),diagram=(s.get("diagram") or {}).get("kind"),title=s["title"])
            for i,s in enumerate(slides,1)]


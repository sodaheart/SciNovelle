"""Deterministic responses for protocol tests only. Not imported by the application."""
import json


def response(system,data):
    if "连通性测试" in system:
        return {"ok":True}
    if "单页" in system:
        return {**data["page"],"body":"你能用自己的话解释这一页吗？"}
    if "教学路径" in system:
        return {"strategy":"测试用例，先观察现象，再比较证据。","theme":"teal",
                "nodes":[dict(name="蒸发",index=0,parent=-1,relation="包含"),
                         dict(name="径流",index=1,parent=0,relation="比较")],
                "outline":[dict(goal=g,refs=[r]) for g,r in zip(["导入","蒸发","径流","复习"],[0,0,1,1])]}
    if "独立的科学编辑" in system:
        quotes={k["id"]:k["quote"] for k in data["evidence"]}
        return {"checks":[dict(page=t["page"],evidence=5,audience=4,logic=4,issues=[],
                          anchor=quotes[t["refs"][0]][:12],verdict="测试审校") for t in data["pages"]]}
    if "视觉终审" in system:
        rows=[]
        for t in data["targets"]:
            retry=t["page"]==2 and "返修" not in t["slide"]["notes"]
            rows.append(dict(page=t["page"],visual=3 if retry else 5,issues=["改善标注"] if retry else [],verdict="测试图文对照"))
        return {"checks":rows}
    if "独立终审" in system:
        checks=[]
        for t in data["targets"]:
            fail=t["page"]==2 and "返修" not in t["slide"]["notes"]
            checks.append(dict(page=t["page"],evidence=5,audience=3 if fail else 5,logic=4,visual=4,
                verdict="补充具体观察" if fail else "测试核验",issues=["需要观察场景"] if fail else []))
        return {"checks":checks}
    rows=[]
    for t in data["targets"]:
        i=t["page"]
        name=t["evidence"][0]["name"]
        s=t.get("draft")
        title=(s["title"] if s else ["水循环","水去了哪里","沿着水流观察","画出水的路线"][i-1])
        body=s["body"] if s else ["一滴水的旅行","湿衣服慢慢变干，水去了哪里？","地面上的水沿着地表流动。","说说你观察到的现象。"][i-1]
        notes=("请从身边的事物出发，用材料中的一句话说明观察到了什么，再与同伴讨论观察到的现象。" if not s
               else "先回到原文，看看哪句话能回答开场的问题。请分享你的观察，再说说能从这条记录推断出什么。"+(s["notes"][:80]))
        if t.get("issues"):
            notes="返修示例。想想刚晾好的湿衣服。"+notes
        rows.append(dict(page=i,title=title,body=body,notes=notes,layout="cover" if i==1 else "story" if i%2 else "focus",
                    image=None,diagram={"kind":"compare" if i==3 else "list","labels":[name,"观察记录"]},reason="测试修改理由"))
    return {"pages":rows}


def completion(payload, exercise_repairs=False):
    messages=payload["messages"]
    user=messages[1]["content"]
    system=messages[0]["content"]
    if "识别所附纯色图片" in system:
        from PIL import Image
        import base64,io
        rgb=Image.open(io.BytesIO(base64.b64decode(user[1]["image_url"]["url"].split(",")[1]))).getpixel((0,0))
        color={(255,0,0):"red",(0,255,0):"green",(0,0,255):"blue",(255,255,0):"yellow"}[rgb]
        return {"choices":[{"message":{"content":json.dumps({"color":color})}}]}
    if isinstance(user,list):
        assert all(x["image_url"]["url"].startswith("data:image/") for x in user[1:])
        user=user[0]["text"]
    data=json.loads(user.split("\n上轮结构错误")[0])
    obj=response(system,data)
    if exercise_repairs:
        if "fragments" in data:
            obj["outline"][2]["refs"] = [0]
        elif "diagnostics" in data:
            bad="超过 4" not in str(data["diagnostics"])
            obj={"changes":[dict(page=3,refs=[0,1,2,3,4] if bad else ["1","1"])]}
        elif "担任总编" in system and "correction" not in data:
            obj["pages"][1].pop("notes")
        elif "视觉终审" in system and "correction" not in data:
            obj["checks"].pop()
    return {"choices":[{"message":{"content":json.dumps(obj,ensure_ascii=False)}}],"usage":{"total_tokens":100}}


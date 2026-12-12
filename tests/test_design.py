"""Projection, visual planning and actual PowerPoint structure, without a provider."""
import base64
import io
import unittest

from PIL import Image
from pptx import Presentation

import art_direction as art
import rendering
from resilience import collect_rows


def target(i,name):
    return {"goal":name, "page":i, "evidence":[{"name":name,"quote":name}]}


class DesignTest(unittest.TestCase):
    def test_variety_is_evidence_aware(self):
        slides=[dict(image=None,composition="landscape",diagram=dict(kind="list",labels=["甲","乙"])) for _ in range(7)]
        n=art.arrange(slides,"城市交通",[target(i+1,"道路规划") for i in range(len(slides))])
        self.assertGreaterEqual(n,4)
        self.assertFalse(any(s["composition"] in art.MOTIFS for s in slides))
        self.assertTrue(all(a["composition"]!=b["composition"] for a,b in zip(slides,slides[1:])))

    def test_diagram_roles_are_not_interchangeable(self):
        slides=[dict(image=None,composition="duel",diagram=dict(kind=k)) for k in ("list","cycle","flow","compare")]
        art.arrange(slides,"科学",[target(i+1,"观察") for i in range(4)])
        self.assertEqual([x["composition"] for x in slides][1:],["wheel","trail","duel"])

    def test_photo_and_evidence_ids_never_change(self):
        slides=[dict(image=0,refs=[1],composition="wheel") for _ in range(6)]
        n=art.arrange(slides,"图鉴",[target(i,"观察") for i in range(1,7)])
        self.assertGreaterEqual(n,4)
        for slide in slides:
            self.assertEqual((slide["image"],slide["refs"]),(0,[1]))
            self.assertNotEqual(slide["composition"],"wheel")

    def test_only_explicit_topics_receive_motifs(self):
        self.assertIn("botanic",art.allowed_art("观察叶片",target(1,"叶脉")))
        self.assertNotIn("botanic",art.allowed_art("观察叶片",target(2,"统计方法")))

    def test_overview_comes_after_scored_targets(self):
        requests=[]
        class Client:
            def complete(self,stage,role,data,check,emit,images,review,managed):
                requests.append((data,images))
                return dict(checks=[dict(page=n,issues=[]) for n in data["requested_pages"]])
        collect_rows(Client(),lambda *_:None,"视觉终审","",{"targets":[dict(page=2),dict(page=5)]},
             lambda r,n:{"scores":{},"issues":[]},[2,5],"checks",previews={2:"p2",5:"p5"},overview="all")
        self.assertEqual(requests[0][1],["p2","p5","all"])
        self.assertIn("overview_image",requests[0][0])

    def test_all_compositions_reopen_as_editable_text(self):
        doc=dict(theme="grove",topic="叶片上的露珠",profile=dict(field="通识教育",education="小学"),
                 sources=[dict(name="记录",text="叶片上形成了露珠。")],nodes=[dict(name="观察",source=0,line=1,quote="叶片上形成了露珠。")],slides=[])
        def add(comp,kind="list",photo=None):
            doc["slides"].append(dict(title="露珠是从哪里来的？",body="观察叶片和露珠，再试着提出一个可以检验的问题。",
                   notes="测试用例",refs=[0],image=photo,layout="focus",composition=comp,
                   diagram=None if photo else dict(kind=kind,labels=["甲","乙"] if kind=="compare" else ["甲","乙","丙"])))
        for f in art.PICTURE:add(f,photo="mars")
        for f in art.MOTIFS:add(f)
        for f,k in (("wheel","cycle"),("duel","compare"),("ledger","list"),("trail","flow"),
                    ("manifesto","list"),("constellation","list"),("encore","list")):add(f,k)
        specs=rendering.render(doc,True)
        thumb=Image.open(io.BytesIO(base64.b64decode(specs[0]["overview"].split(",")[1])))
        self.assertEqual(thumb.size,(1440,912))
        for spec in specs:
            self.assertEqual(rendering.layout_issues(spec["blocks"]),[],spec["composition"])
        blob=rendering.package(doc,specs)
        deck=Presentation(io.BytesIO(blob))
        self.assertEqual(len(deck.slides),16)
        for s in deck.slides:
            self.assertIn("露珠是从哪里来的？","".join(k.text for k in s.shapes if k.has_text_frame).replace("\n",""))
            self.assertIn("资料依据",s.notes_slide.notes_text_frame.text)


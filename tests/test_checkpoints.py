"""Paid-work preservation, using simulated replies, real Chromium and PPTX readback."""
import io
import json
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
from pptx import Presentation
from fixture import response
import jobs
import vault
from provider import AgentError,Client,PRO,DEEPSEEK


class SavedWork(unittest.TestCase):
    def setUp(self):
        directory=tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.config=dict(base=DEEPSEEK,model=PRO,vision=True,key="not-a-real-credential")
        self.doc=dict(topic="水循环",profile={"count":8},sources=[dict(name="观察记录",
            text="衣服上的水蒸发，衣服慢慢变干。\n雨水沿着地表形成径流，汇入河道。\n水蒸气遇冷可形成水滴。")])
        self.requests=[]
        self.block=None
        self.bad=[1,2,3,4,5,7]
        for p in (patch.object(vault,"ROOT",Path(directory.name)),patch.object(jobs,"tasks",{}),
                  patch("provider.build_opener")):
            obj=p.start()
            self.addCleanup(p.stop)
        obj.return_value.open.side_effect=self.reply

    def reply(self,req,**kw):
        payload=json.loads(req.data)
        role,q=[x["content"] for x in payload["messages"]]
        q=json.loads(q[0]["text"] if isinstance(q,list) else q)
        ids=q.get("requested_pages")
        self.requests.append(ids)
        if self.block and self.block(role,ids):
            raise AgentError("模拟断线")
        if "教学路径" in role:
            obj=response(role,q)
            obj["outline"]*=2
        elif "视觉终审" in role:
            obj=dict(checks=[dict(page=n,visual=3 if n in self.bad else 5,
                issues=["图示需要调整"] if n in self.bad else [],verdict="对应本页画面") for n in ids])
        elif "科普讲师兼视觉设计师" in role:
            obj=dict(pages=[dict(page=n,title="观察"+"甲乙丙丁戊己庚辛"[n-1],body="观察记录"+"甲乙丙丁戊己庚辛"[n-1],
                notes="请从身边的事物出发，用材料中的一句话说明观察到了什么，再与同伴讨论观察到的现象。",
                image=None,layout="cover" if n==1 else "story",reason="用记录引入",
                diagram={"kind":"list","labels":["蒸发","径流"]}) for n in ids])
            if self.block and self.block(role,[2]) and ids==[1,2,3,4]:
                obj["pages"].pop(1)
        else:
            obj=response(role,q)
        return io.BytesIO(json.dumps(dict(choices=[dict(message=dict(content=json.dumps(obj)))],
                    usage=dict(total_tokens=100))).encode())

    def run_job(self,parent=None):
        req=jobs.resume(self.config,parent["ticket"]) if parent else jobs.start(Client.connect(self.config),self.doc,True,"")
        t=jobs.tasks[req["ticket"]]
        deadline=time.monotonic()+60
        while not t.finished:
            self.assertLess(time.monotonic(),deadline)
            time.sleep(.03)
        with jobs.lock:
            jobs.tasks.clear()  # force cold start and signature verification
        view=jobs.access("poll",req)
        self.assertNotIn(self.config["key"],vault.path(req["ticket"]).read_text(encoding="utf8",errors="ignore"))
        return req,view

    def test_eight_pages_six_objections(self):
        req,v=self.run_job()
        self.assertEqual(v["status"],"draft",v["error"])
        self.assertEqual((v["saved"],v["usage"]["calls"],len(self.requests)),(8,7,7))
        self.assertEqual([r["page"] for r in v["report"]["rounds"][-1] if r["issues"]],self.bad)
        with self.assertRaises(AgentError):
            jobs.access("export",{**req,"doc":v["doc"]})
        blob=jobs.access("review-copy",req)
        slides=Presentation(io.BytesIO(blob)).slides
        self.assertEqual(len(slides),8)
        for n,s in enumerate(slides,1):
            self.assertIn("审阅稿",s.shapes[-1].text)
            self.assertIn(v["doc"]["slides"][n-1]["title"],[t.text for t in s.shapes if t.has_text_frame])
            self.assertEqual("图示需要调整" in s.notes_slide.notes_text_frame.text,n in self.bad)
        self.assertEqual(len(self.requests),7)
        self.bad=[]
        req2,v2=self.run_job(req)
        self.assertEqual(v2["status"],"ready",v2["error"])
        self.assertCountEqual(self.requests[7:9],[[1,2,3,4],[5,7]])
        self.assertCountEqual(self.requests[9:],[list(range(1,9)),[1,2,3,4],[5,6,7,8]])
        self.assertEqual(v2["usage"]["tokens"],1200)
        self.assertEqual(jobs.access("review-copy",req),blob)
        ready=jobs.access("export",{**req2,"doc":v2["doc"]})
        self.assertNotEqual(ready,blob)
        self.assertEqual(len(Presentation(io.BytesIO(ready)).slides),8)
        jobs.access("forget",req)
        with self.assertRaises(AgentError):
            jobs.access("poll",req)

    def test_partial_batch_keeps_noncontiguous_pages(self):
        self.block=lambda role,ids: ids==[2]
        req,v=self.run_job()
        self.assertEqual((v["status"],v["saved"],v["phase"]),("failed",7,"write"))
        with self.assertRaises(AgentError):
            jobs.access("review-copy",req)
        self.block=None
        self.bad=[]
        _,v=self.run_job(req)
        self.assertEqual(self.requests[4],[2])
        self.assertEqual(v["status"],"ready",v["error"])
        self.assertEqual([p["title"][-1] for p in v["doc"]["slides"]],list("甲乙丙丁戊己庚辛"))

    def test_review_interruption_reuses_science_and_first_visual_batch(self):
        self.block=lambda role,ids: "视觉终审" in role and ids==[5,6,7,8]
        req,v=self.run_job()
        self.assertEqual((v["status"],v["saved"],len(v["report"]["checks"])),("failed",8,4))
        self.block=None
        _,v=self.run_job(req)
        self.assertEqual(v["status"],"draft",v["error"])
        self.assertEqual(self.requests[7:],[[5,6,7,8]])

    def test_tampered_backup_rejected(self):
        self.block=lambda role,ids: True
        req,_=self.run_job()
        path=vault.path(req["ticket"])
        path.write_bytes(path.read_bytes()+b" ")
        with self.assertRaises(AgentError):
            jobs.access("poll",req)



import copy
import io
import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image
from docx import Document
from pptx import Presentation
from pypdf import PdfWriter
from fixture import completion
import agents
import engine
import jobs
import provider
import rendering
import server


class SystemTest(unittest.TestCase):
    def setUp(self):
        self.src=[server.parse(p.name,p.read_bytes()) for p in sorted(Path("examples").glob("水循环-*"))]
        self.data=dict(topic="水循环",profile=dict(education="小学",age="6–11 岁"),sources=self.src)
        self.client=provider.Client("https://example.invalid/v1/chat/completions","writer","critic",True,"dummy")
        self.emit=lambda *_:None

    def test_raw_export_closed(self):
        for bad in [[],[{"bg":"anything"}],{"ticket":"fake","doc":self.data}]:
            with self.assertRaises(provider.AgentError):
                jobs.access("export",bad)

    def test_missing_credentials(self):
        with patch.dict(os.environ,{},clear=True),self.assertRaises(provider.AgentError):
            provider.Client.connect()

    def test_never_forward_env_key(self):
        with patch.dict(os.environ,{"LLM_API_KEY":"dummy"}),self.assertRaises(provider.AgentError):
            provider.Client.connect(dict(base="https://example.invalid",model="test"))

    def test_restrict_url(self):
        for base in ["http://example.org","https://x.test/?key=dummy","https://u:p@example.org"]:
            with self.assertRaises(provider.AgentError):
                provider.endpoint(base)

    def test_dedupe(self):
        self.assertEqual(len(engine.fragments([{"text":"冰水杯外壁形成小水滴。"}]*2)),1)

    def test_invalid_documents(self):
        with self.assertRaises(ValueError):
            server.parse("test.exe",b"123")
        f=io.BytesIO()
        writer=PdfWriter()
        writer.add_blank_page(width=600,height=700)
        writer.write(f)
        with self.assertRaises(ValueError):
            server.parse("scan.pdf",f.getvalue())

    def test_docx_table_and_picture(self):
        f=io.BytesIO()
        doc=Document()
        doc.add_table(1,1).cell(0,0).text="蒸发和凝结"
        doc.save(f)
        self.assertIn("蒸发",server.parse("x.docx",f.getvalue())["text"])
        f=io.BytesIO()
        Image.new("RGB",(600,300)).save(f,"PNG")
        self.assertTrue(server.parse("x.png",f.getvalue())["image"].startswith("data:image/jpeg;"))

    def test_forged_quote(self):
        d=json.loads(Path("examples/本科-水循环.json").read_text(encoding="utf-8"))
        d["nodes"][0]["quote"]="材料里没有的文字"
        with self.assertRaises(ValueError):
            agents.prepare(d,False)

    def test_invalid_node(self):
        n=dict(index=0,name="观察",relation="包含",parent=0)
        with self.assertRaises(ValueError):
            agents.parse_plan({"nodes":[n]},[dict(quote="蒸发")],4)

    def test_cosmetic_change(self):
        self.assertFalse(agents.substantive("太阳是恒星。","太阳，是 恒星！"))

    def test_no_score_bypass(self):
        with self.assertRaises(ValueError):
            agents.judgments({"checks":[]},[1])
        row=dict(page=1,logic=5,audience=5,visual=5,evidence=3,issues=[],verdict="证据不足")
        self.assertTrue(agents.judgments({"checks":[row]},[1])[0]["issues"])

    @patch("provider.build_opener")
    def test_invalid_model_never_local(self,opener):
        opener.return_value.open.side_effect=lambda *a,**kw:io.BytesIO(b"{}")
        t=jobs.Task()
        t.work(self.client,self.data,True,"")
        self.assertEqual((t.status,t.blob,self.client.calls),("failed",None,2))

    @patch("provider.build_opener")
    def test_retry_visual_review_and_fingerprint(self,opener):
        requests=[]
        def fake(req,**kw):
            payload=json.loads(req.data)
            requests.append(payload)
            return io.BytesIO(json.dumps(completion(payload)).encode())
        opener.return_value.open.side_effect=fake
        t=jobs.Task()
        t.work(self.client,self.data,True,"")
        self.assertEqual(t.status,"draft",t.error)
        t=jobs.Task(state=t.state)
        t.work(self.client,None,False,"")
        self.assertEqual(t.status,"ready",t.error)
        self.assertEqual(t.report["calls"],6)
        self.assertEqual(len(t.report["rounds"]),2)
        self.assertEqual([p["model"] for p in requests],["writer","writer","writer","critic","writer","critic"])
        self.assertEqual(len(requests[-1]["messages"][1]["content"]),5)
        targets=json.loads(requests[-2]["messages"][1]["content"])["targets"]
        self.assertEqual([x["page"] for x in targets],[2])
        self.assertTrue(all(agents.substantive(a["notes"],b["notes"]) for a,b in zip(t.doc["slides"],t.report["before"])))
        with patch.dict(jobs.tasks,{"t":t}):
            blob=jobs.access("export",{"ticket":"t","doc":t.doc})
            deck=Presentation(io.BytesIO(blob))
            self.assertIn("返修",deck.slides[1].notes_slide.notes_text_frame.text)
            self.assertIn("水循环",server.parse("x.pptx",blob)["text"])
            for field in ["notes","body","layout","image"]:
                d=copy.deepcopy(t.doc)
                d["slides"][0][field]="修改"
                with self.assertRaises(provider.AgentError):
                    jobs.access("export",{"ticket":"t","doc":d})

    @patch("provider.build_opener")
    def test_fail_closed_after_repairs(self,opener):
        def fake(req,**kw):
            payload=json.loads(req.data)
            result=completion(payload)
            row=result["choices"][0]["message"]
            obj=json.loads(row["content"])
            if "checks" in obj:
                obj["checks"][0]["logic"]=2
                row["content"]=json.dumps(obj)
            return io.BytesIO(json.dumps(result).encode())
        opener.return_value.open.side_effect=fake
        t=jobs.Task()
        self.client.vision=False
        dummy=[dict(blocks=[]) for _ in range(4)]
        with patch("rendering.render",return_value=dummy):
            t.work(self.client,self.data,True,"")
            for _ in range(2):
                self.assertEqual(t.status,"draft",t.error)
                t=jobs.Task(state=t.state)
                t.work(self.client,None,False,"")
        self.assertEqual(t.status,"draft")
        self.assertEqual(len(t.report["rounds"]),3)
        self.assertEqual(len(t.doc["slides"]),4)
        with patch.dict(jobs.tasks,{"t":t}),self.assertRaises(provider.AgentError):
            jobs.access("export",{"ticket":"t","doc":t.doc})

    def test_cancelled(self):
        t=jobs.Task(status="cancelled")
        with self.assertRaises(provider.AgentError):
            t.emit("测试","取消")


    def test_deepseek_reject_pro_vision(self):
        with self.assertRaises(provider.AgentError):
            provider.Client.connect(dict(base=provider.DEEPSEEK,model=provider.PRO,critic=provider.PRO,vision=True,key="dummy"))

    def test_deepseek_defaults(self):
        with patch.dict(os.environ,{"DEEPSEEK_API_KEY":"dummy"},clear=True):
            c=provider.Client.connect()
            self.assertTrue(c.dual_review)
            self.assertEqual(c.url,"https://api.deepseek.com/chat/completions")

    @patch("provider.build_opener")
    def test_deepseek_probe(self,mock):
        messages=[]
        def respond(req,**kwargs):
            data=json.loads(req.data)
            messages.append(data)
            return io.BytesIO(json.dumps(completion(data)).encode())
        mock.return_value.open.side_effect=respond
        c=provider.Client.connect(dict(base=provider.DEEPSEEK,model=provider.PRO,vision=True,key="dummy"))
        server.probe(c)
        self.assertEqual([x["model"] for x in messages],[provider.PRO,provider.FLASH])
        self.assertEqual(messages[0]["response_format"],{"type":"json_object"})
        self.assertEqual(messages[1]["thinking"]["type"],"disabled")
        self.assertTrue(messages[1]["messages"][1]["content"][1]["image_url"]["url"].startswith("data:image/png"))

    @patch("provider.build_opener")
    def test_dual_role_review(self,mock):
        calls=[]
        def respond(req,**kwargs):
            data=json.loads(req.data)
            calls.append(data)
            return io.BytesIO(json.dumps(completion(data)).encode())
        mock.return_value.open.side_effect=respond
        c=provider.Client.connect(dict(base=provider.DEEPSEEK,model=provider.PRO,vision=True,key="dummy"))
        task=jobs.Task()
        task.work(c,self.data,True,"")
        self.assertEqual(task.status,"draft",task.error)
        task=jobs.Task(state=task.state)
        task.work(c,None,False,"")
        self.assertEqual(task.status,"ready",task.error)
        self.assertEqual(len(calls),8)
        self.assertEqual(calls[0]["reasoning_effort"],"max")
        self.assertEqual(calls[1]["reasoning_effort"],"high")
        for j in (3,6):
            pair={v["model"]:v for v in calls[j:j+2]}
            self.assertEqual(pair[provider.PRO]["reasoning_effort"],"max")
            self.assertIsInstance(pair[provider.PRO]["messages"][1]["content"],str)
            self.assertEqual(pair[provider.FLASH]["reasoning_effort"],"high")
            self.assertIsInstance(pair[provider.FLASH]["messages"][1]["content"],list)
        self.assertTrue(task.report["rounds"][0][1]["issues"])
        self.assertEqual(task.report["rounds"][-1][1]["issues"],[])
        self.assertTrue(task.report["rounds"][-1][1]["anchor"])

    def test_fabricated_anchor(self):
        row=dict(page=1,logic=5,evidence=5,audience=5,issues=[],anchor="不存在的证据",verdict="测试")
        with self.assertRaises(ValueError):
            agents.fact_checks({"checks":[row]},{"nodes":[{"quote":"雨水落在地上"}],"slides":[{"refs":[0]}]})

    @patch("provider.build_opener")
    def test_json_blank_retry(self,mock):
        c=provider.Client.connect(dict(base=provider.DEEPSEEK,model=provider.PRO,vision=False,key="dummy"))
        mock.return_value.open.side_effect=[io.BytesIO(b'{"choices":[{"message":{"content":"  "}}]}'),
            io.BytesIO(json.dumps({"choices":[{"message":{"content":json.dumps({"ok":True})}}]}).encode())]
        server.probe(c)
        self.assertEqual(c.calls,2)


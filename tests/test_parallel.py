"""No-network tests of overlap, indivisible editorial gates and usage accounting."""
import io
import json
from threading import Barrier,Event,Lock
import time
import unittest
from unittest.mock import patch
import agents
import jobs
import provider
import test_checkpoints as cases


class ParallelTest(unittest.TestCase):
    def setUp(self):
        self.fixture=cases.SavedWork()
        self.fixture.block=None
        self.fixture.bad=[]
        self.fixture.requests=[]
        self.data=dict(topic="水循环",profile={"count":8},sources=[dict(name="观察记录",
            text="衣服上的水蒸发，衣服慢慢变干。\n雨水沿着地表形成径流，汇入河道。\n水蒸气遇冷可形成水滴。")])
        self.client=provider.Client.connect(dict(base=provider.DEEPSEEK,model=provider.PRO,
                                                   key="offline",vision=True))
        self.sent=[]
        self.guard=Lock()

    def execute(self,change):
        t=jobs.Task()
        def reply(req,**kw):
            payload=json.loads(req.data)
            role,q=[x["content"] for x in payload["messages"]]
            q=json.loads(q[0]["text"] if isinstance(q,list) else q)
            obj=json.load(self.fixture.reply(req))
            message=obj["choices"][0]["message"]
            data=json.loads(message["content"])
            with self.guard:
                self.sent.append((role,q))
            change(role,q,data,obj)
            message["content"]=json.dumps(data)
            obj["usage"]=dict(total_tokens=53,prompt_tokens=41,completion_tokens=12,
                    prompt_cache_hit_tokens=7,completion_tokens_details=dict(reasoning_tokens=3))
            return io.BytesIO(json.dumps(obj).encode())
        with patch("provider.build_opener") as mock,patch("rendering.render",return_value=[
                dict(blocks=[],preview="mock",overview="overview") for _ in range(8)]),patch("rendering.package",return_value=b"mock"):
            mock.return_value.open.side_effect=reply
            t.work(self.client,self.data,True,"")
        return t

    def test_overlap_and_merged_edits(self):
        draft=Barrier(2,timeout=5)
        reviews=Barrier(3,timeout=5)
        def change(role,q,data,obj):
            if "科普讲师兼视觉设计师" in role:
                draft.wait()
                if q["requested_pages"][0]==1:
                    time.sleep(.05)
            if "担任总编" in role:
                for p in data["pages"]:
                    for key in list(p):
                        if key not in ("page","reason","notes"):
                            del p[key]
            if "视觉终审" in role or "独立的科学编辑" in role:
                reviews.wait()
        t=self.execute(change)
        self.assertEqual(t.status,"ready",t.error)
        self.assertEqual(t.usage["calls"],7)
        self.assertEqual(t.usage["tokens"],7*53)
        self.assertEqual(len(t.usage["trace"]),7)
        self.assertTrue(all(s["reasoning"]==3 and s["hit"]==7 and s["ms"] is not None for s in t.usage["trace"]))
        self.assertEqual(sum(s["images"] for s in t.usage["trace"]),10)
        editor=[q for role,q in self.sent if "担任总编" in role]
        self.assertEqual(len(editor),1)
        self.assertEqual(editor[0]["requested_pages"],list(range(1,9)))
        self.assertEqual(len(editor[0]["evidence"]),2)
        self.assertEqual(editor[0]["context"],[])
        self.assertTrue(all(p["title"]==s["title"] and p["diagram"]==s["diagram"] and
                            agents.substantive(s["notes"],p["notes"]) for p,s in zip(t.doc["slides"],t.report["before"])))

    def test_no_op_delta_cannot_skip_revision(self):
        def change(role,q,data,obj):
            if "担任总编" in role:
                for i,p in enumerate(data["pages"]):
                    if p["page"]==6:
                        data["pages"][i]={"page":6,"reason":"不改动"}
        t=self.execute(change)
        self.assertEqual(t.status,"failed")
        self.assertEqual(len(t.doc["slides"]),8)
        self.assertEqual(self.sent[-1][1]["requested_pages"],[6])
        self.assertFalse(t.report["rounds"])
        self.assertIsNone(t.blob)

    def test_truncated_global_edit_retries_smaller_groups(self):
        def change(role,q,data,obj):
            if "担任总编" in role and len(q["targets"])>4:
                obj["choices"][0]["finish_reason"]="length"
        t=self.execute(change)
        self.assertEqual(t.status,"ready",t.error)
        self.assertEqual([q["requested_pages"] for role,q in self.sent if "担任总编" in role],
                         [list(range(1,9)),[1,2,3,4],[5,6,7,8]])

    def test_timeout_does_not_repeat_paid_request(self):
        def change(role,q,data,obj):
            if "独立的科学编辑" in role:
                raise TimeoutError()
        t=self.execute(change)
        self.assertEqual(t.status,"failed")
        self.assertEqual(sum("独立的科学编辑" in role for role,q in self.sent),1)
        self.assertIn("超时",t.error)
        self.assertEqual(len(t.doc["slides"]),8)
        self.assertIsNone(t.blob)

    def test_active_duplicate_joins_one_request(self):
        event=Event()
        with patch.dict(jobs.tasks,{},clear=True),patch.object(jobs.Task,"work",side_effect=lambda *a:event.wait(5)),patch("vault.prune"):
            try:
                request=jobs.start(self.client,self.data,True,"")
                other=jobs.start(self.client,self.data,True,"")
                self.assertTrue(other["attached"])
                self.assertEqual(request["ticket"],other["ticket"])
                self.assertNotEqual(jobs.start(self.client,self.data,True,"改讲稿")["ticket"],request["ticket"])
            finally:
                event.set()


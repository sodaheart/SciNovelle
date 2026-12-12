"""Fault injection with deterministic responses, no network or API key."""
import io
import json
import unittest
from unittest.mock import patch

import agents
from fixture import response
import jobs
import planning
import provider
from resilience import decode_reply, OutputError, references


def plan():
    return response("教学路径", {})


class RecoveryTest(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.client = provider.Client.connect(dict(base=provider.DEEPSEEK,model=provider.PRO,vision=True,key="dummy"))
        self.doc = dict(topic="水循环",profile={"count":4},sources=[
            dict(name="记录",text="湿衣服上的水蒸发，衣服慢慢变干。\n雨水沿着地表流入河道形成径流。\n气温降低时水蒸气可以凝结。")])

    def run_case(self, transform):
        def answer(req, **kwargs):
            payload = json.loads(req.data)
            system, user = [m["content"] for m in payload["messages"]]
            pics = []
            if isinstance(user, list):
                pics = [p["image_url"]["url"] for p in user[1:]]
                user = user[0]["text"]
            data = json.loads(user)
            self.calls.append((system, data, pics))
            result = transform(system, data, pics)
            if result is None:
                result = response(system, data)
            content = result if isinstance(result,str) else json.dumps(result, ensure_ascii=False)
            return io.BytesIO(json.dumps(dict(choices=[dict(message=dict(content=content))])).encode())
        task = jobs.Task()
        with patch("provider.build_opener") as mock, patch("rendering.render",return_value=[
                dict(blocks=[],preview="image"+str(i)) for i in range(1,5)]), patch("rendering.package",return_value=b"mock") as export:
            mock.return_value.open.side_effect = answer
            task.work(self.client, self.doc, True, "")
            copies=0
            if task.status=="draft":
                copies=1
                task=jobs.Task(state=task.state)
                task.work(self.client,None,False,"")
            self.assertEqual(export.call_count,copies+int(task.status=="ready"))
        return task

    def test_same_two_consecutive_failures(self):
        def transform(system, data, pics):
            if "fragments" in data:
                obj = plan()
                obj["outline"][2]["refs"] = [0]
                return obj
            if "diagnostics" in data:
                self.assertEqual([n["id"] for n in data["concepts"]],[0,1])
                if len(self.calls)==2:
                    self.assertIn("径流",str(data["diagnostics"]))
                    return {"changes":[dict(page=3,refs=[0,1,2,3,4])]}
                self.assertIn("第3页",str(data["diagnostics"]))
                self.assertIn("超过 4",str(data["diagnostics"]))
                return {"changes":[dict(page="3",refs=["1","1"])]}
        task = self.run_case(transform)
        self.assertEqual(task.status, "ready", task.error)
        self.assertEqual(task.report["outline"][2]["refs"], [1])
        self.assertEqual(len(task.report["rounds"]), 2)
        self.assertTrue(all(agents.substantive(before["notes"],after["notes"])
                            for before,after in zip(task.report["before"],task.doc["slides"])))

    def test_envelope_cleanup_and_quoted_commas(self):
        text = '\x60\x60\x60json\n{"pages":[{"body":"标点,} 和 ,] 不能删","page":1,},],}\n\x60\x60\x60'
        obj, fixed = decode_reply(text,"分镜写作")
        self.assertTrue(fixed)
        self.assertEqual(obj["pages"][0]["body"], "标点,} 和 ,] 不能删")
        self.assertEqual(decode_reply('[{"page":3}]',"科学审校")[0]["checks"][0]["page"],3)

    def test_ambiguous_json(self):
        for raw in ('{"checks":[],"checks":[{}]}','{"a":1}{"a":2}','{"a":{"b":1}', '','{"a":NaN}', '{"a":"\\ud800"}'):
            with self.assertRaises(OutputError):
                decode_reply(raw, "科学审校")

    def test_ref_coercion_is_lossless(self):
        for value in ("[0，1、1]",["0",1.0],["0",1,0,1,0]):
            self.assertEqual(references(value),[0,1])
        for value in ([True],[2],[-1],[1.3],[],"0-1",["0", None]):
            with self.assertRaises(ValueError):
                planning.refs_of(references(value),2)

    def test_plan_no_silent_reassignment(self):
        obj = plan()
        for bad in ([],[0,1,2,3,4],[False],[9]):
            obj["outline"][2]["refs"] = bad
            with self.assertRaisesRegex(ValueError,"第3页"):
                planning.parse_plan(obj,[{},{}],4)
        with self.assertRaises(ValueError):
            planning.merge_changes(obj,{"changes":[{"page":2},{"page":2}]})

    def test_capacity(self):
        obj=plan()
        obj["outline"].pop()
        obj["nodes"] += [dict(index=0,parent=0,relation="比较",name="其他") for _ in range(3)]
        with self.assertRaisesRegex(ValueError,"最多覆盖 4"):
            planning.parse_plan(obj,[{},{}],3)

    def test_persistently_bad_plan(self):
        def bad(system,data,pics):
            obj=plan()
            obj["outline"][0]["refs"]=[]
            return obj
        task=self.run_case(bad)
        self.assertEqual((task.status,task.blob,len(self.calls)),("failed",None,4))
        self.assertIn("第1页",task.error)

    def test_frozen_good_pages_reordered_and_partial(self):
        def transform(system, data, pics):
            if "科普讲师兼视觉设计师" in system:
                obj=response(system,data)
                if "correction" not in data:
                    obj["pages"][1].pop("notes")
                    obj["pages"][2]["page"]="3"
                    return obj["pages"][::-1]
                self.assertEqual([t["page"] for t in data["targets"]],[2])
                self.assertIn("notes",data["correction"][0]["problem"])
                self.assertEqual(len(data["accepted_context"]),3)
                return obj["pages"][0]
        task=self.run_case(transform)
        self.assertEqual(task.status,"ready",task.error)
        self.assertEqual(self.client.calls,9)
        self.assertEqual(task.doc["slides"][2]["title"],"沿着水流观察")

    def test_unedited_page_cannot_pass(self):
        def transform(system, data, pics):
            if "担任总编" in system:
                obj=response(system,data)
                for t,s in zip(data["targets"],obj["pages"]):
                    if t["page"]==2:
                        s.update(t["draft"])
                        s["notes"]+="！"
                return obj
        task=self.run_case(transform)
        self.assertEqual(task.status,"failed")
        self.assertIn("没有实质改写",task.error)
        self.assertEqual(self.calls[-1][1]["requested_pages"],[2])

    def test_missing_visual_check(self):
        def transform(system, data, pics):
            if "视觉终审" in system:
                obj=response(system,data)
                if "返修" not in str(data["targets"]):
                    if "correction" not in data:
                        obj["checks"].pop(2)
                    else:
                        self.assertEqual(pics,["image3"])
                        self.assertEqual(data["requested_pages"],[3])
                return obj
        task=self.run_case(transform)
        self.assertEqual(task.status,"ready",task.error)
        self.assertEqual(task.report["rounds"][0][1]["scores"]["visual"],3)
        self.assertEqual(len(task.report["rounds"]),2)

    def test_invalid_review_does_not_erase_low_score(self):
        def transform(system,data,pics):
            if "独立的科学编辑" in system:
                obj=response(system,data)
                if "correction" in data:
                    self.assertEqual(len(data["pages"]),4)
                    self.assertEqual(data["requested_pages"],[2])
                elif "返修" not in data["pages"][1]["notes"]:
                    obj["checks"][1].update(anchor="错误摘录",logic="2",issues=["过渡不清"])
                return obj
        task=self.run_case(transform)
        self.assertEqual(task.status,"ready",task.error)
        self.assertIn("过渡不清",task.report["rounds"][0][1]["issues"])
        self.assertEqual(task.report["rounds"][0][1]["scores"]["logic"],2)
        self.assertEqual(task.report["rounds"][-1][1]["scores"]["logic"],4)

    def test_bad_anchor_exhaustion(self):
        def transform(system,data,pics):
            if "独立的科学编辑" in system:
                obj=response(system,data)
                obj["checks"][0]["anchor"]="捏造的出处"
                return obj
        task=self.run_case(transform)
        self.assertEqual(task.status,"failed")
        self.assertIn("anchor",task.error)
        self.assertIsNone(task.blob)

    def test_invalid_visual_never_accepted(self):
        def transform(system,data,pics):
            if "视觉终审" in system:
                obj=response(system,data)
                obj["checks"][0]["visual"]=True
                return obj
        task=self.run_case(transform)
        self.assertEqual(task.status,"failed")
        self.assertIn("visual",task.error)

    def test_blocked_is_final(self):
        task=self.run_case(lambda *_:{"blocked":"材料不足"})
        self.assertEqual(task.status,"failed")
        self.assertIn("材料不足",task.error)
        self.assertEqual(len(self.calls),1)

    def test_unparseable_batch_splits_into_original_page_ids(self):
        def transform(system, data, pics):
            if "科普讲师兼视觉设计师" in system and len(data["requested_pages"])>1:
                return '{"pages":['
        task=self.run_case(transform)
        self.assertEqual(task.status,"ready",task.error)
        self.assertEqual([c[1]["requested_pages"] for c in self.calls[3:7]],[[1],[2],[3],[4]])


    def test_fullwidth_and_empty_slots(self):
        obj,changed = decode_reply('{"checks"：[{"page"：1，"verdict":"说明，保留：原文"}]}',"科学审校")
        self.assertTrue(changed)
        self.assertEqual(obj["checks"][0]["verdict"],"说明，保留：原文")
        for raw in ('{"issues":[,]}','{"refs":[0,,]}'):
            with self.assertRaises(OutputError):
                decode_reply(raw,"科学审校")

    def test_wrong_page_and_duplicate_cannot_overwrite(self):
        def transform(system,data,pics):
            if "科普讲师兼视觉设计师" in system:
                obj=response(system,data)
                if "correction" not in data:
                    obj["pages"].append(dict(obj["pages"][1],body="重复记录"))
                else:
                    self.assertEqual(data["requested_pages"],[2])
                    obj["pages"].append(dict(obj["pages"][0],page=1,title="试图覆盖"))
                return obj
        task=self.run_case(transform)
        self.assertEqual(task.status,"ready",task.error)
        self.assertEqual(task.doc["slides"][0]["title"],"水循环")
        self.assertNotIn("重复记录",str(task.doc["slides"]))


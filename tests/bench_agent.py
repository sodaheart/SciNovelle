"""Offline scheduling comparison against an unpacked earlier release.

Run: python tests/bench_agent.py [path/to/earlier/SciNovelle]
No remote calls, keys, synthetic pricing or slide rendering. Compares identical
content under fixed per-request latency. Measures characters, not billed tokens.
"""
import hashlib
import io
import json
import sys
import threading
import time
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(sys.argv[1] if len(sys.argv)>1 else Path(__file__).resolve().parents[1]).resolve()))
from test_checkpoints import SavedWork
from provider import Client,DEEPSEEK,PRO
import jobs


def measure(delay=.25):
    fixture=SavedWork()
    fixture.block=None
    fixture.requests=[]
    fixture.bad=[]
    task=jobs.Task()
    mutex=threading.Lock()
    counts=dict(peak=0,calls=0,inputs=0,outputs=0,images=0)
    active=0
    def respond(req,**kwargs):
        nonlocal active
        msgs=json.loads(req.data)["messages"]
        role,q=[x["content"] for x in msgs]
        content=q if isinstance(q,str) else q[0]["text"]
        with mutex:
            counts["calls"]+=1
            counts["images"]+=0 if isinstance(q,str) else len(q)-1
            counts["inputs"]+=len(role)+len(content)
            active+=1
            counts["peak"]=max(counts["peak"],active)
        time.sleep(delay)
        answer=json.loads(fixture.reply(req).getvalue())
        reply=json.loads(answer["choices"][0]["message"]["content"])
        if "增量编辑" in role:
            before={item["page"]:item["draft"] for item in json.loads(content)["targets"]}
            for row in reply["pages"]:
                for name in list(row):
                    if name in before[row["page"]] and row[name]==before[row["page"]][name]:
                        del row[name]
        with mutex:
            active-=1
            counts["outputs"]+=len(json.dumps(reply,ensure_ascii=False,separators=(",",":")))
        answer["choices"][0]["message"]["content"]=json.dumps(reply)
        return io.BytesIO(json.dumps(answer).encode())
    c=Client.connect(dict(base=DEEPSEEK,model=PRO,key="offline",vision=True))
    data=dict(topic="水循环",profile={"count":8},sources=[dict(name="观察记录",
        text="衣服上的水蒸发，衣服慢慢变干。\n雨水沿着地表形成径流，汇入河道。\n水蒸气遇冷可形成水滴。")])
    slides=[dict(blocks=[],preview="mock",overview="mock") for _ in range(8)]
    with patch("provider.build_opener") as mock,patch("rendering.render",return_value=slides),patch("rendering.package",return_value=b"ok"):
        mock.return_value.open.side_effect=respond
        t=time.monotonic()
        task.work(c,data,True,"")
        counts["seconds"]=round(time.monotonic()-t,3)
    assert task.status=="ready",task.error
    counts["slide_hash"]=hashlib.sha256(json.dumps(task.doc["slides"],sort_keys=True).encode()).hexdigest()[:16]
    return counts


if __name__=="__main__":
    print(json.dumps(measure()))


"""Resumable jobs. Only a verified server-owned final can be exported without a label."""
import copy
import hashlib
import json
import secrets
import threading
import time
from dataclasses import dataclass, field
from agents import Studio
from provider import AgentError, Client
import art_direction
import rendering
from pipeline import accepted
import vault

TTL=1800
lock=threading.RLock()
tasks={}
_salt=secrets.token_bytes(32)


def digest(doc):
    raw=json.dumps(doc,sort_keys=True,ensure_ascii=False,separators=(",",":"))
    return hashlib.sha256(raw.encode()).digest()


@dataclass
class Task:
    status: str="running"
    started: float=field(default_factory=time.monotonic)
    events: list=field(default_factory=list)
    error: str=""
    token: str=""
    state: dict=None
    blob: bytes=None
    finished: float=0
    warning: str=""
    usage: dict=field(default_factory=dict)
    previous: dict=field(default_factory=dict)
    parent: str=""
    stopping: bool=False
    live: object=field(default=None,repr=False)
    active_id: bytes=field(default=None,repr=False)

    @property
    def doc(self):
        if not self.state:
            return None
        d=self.state["doc"]
        # An interrupted batch may have non-contiguous, individually validated pages.
        accepted=self.state["cache"].get("accepted",{})
        if not accepted or self.state["phase"] not in ("write","revise","repair"):
            return d
        slides=d["slides"][:]
        for n,page in sorted(accepted.items(),key=lambda x:int(x[0])):
            if self.state["phase"]=="write":
                slides.append(page)
            else:
                slides[int(n)-1]=page
        return dict(d,slides=slides)

    @property
    def report(self):
        r=self.state
        return dict(**self.usage,strategy=r.get("strategy",""),rounds=r["rounds"],
                    outline=r.get("outline",[]),before=r.get("before",[]),
                    design=art_direction.board(self.doc.get("slides",[])),
                    checks=sorted(accepted(r).values(),key=lambda x:x["page"]) if r["phase"]=="review" else [],
                    facts=sorted(accepted(r,"science").values(),key=lambda x:x["page"]))

    def emit(self,stage,detail,kind="done"):
        with lock:
            if self.status!="running" or self.stopping:
                raise AgentError("已取消")
            self.events.append(dict(stage=stage,detail=detail,kind=kind,
                                    seconds=round(time.monotonic()-self.started,1)))

    def persist(self):
        if not self.token or not self.state:
            return
        try:
            file_hash=""
            if self.blob:
                vault.atomic(vault.path(self.token,".pptx"),self.blob)
                file_hash=hashlib.sha256(self.blob).hexdigest()
            vault.save(self.token,dict(status=self.status,error=self.error,events=self.events,
                                       state=self.state,usage=self.usage,file_hash=file_hash))
            self.warning=""
        except (OSError,ValueError):
            self.warning="写入本机备份失败，请立即下载项目。"

    def work(self,client,data,generate,instruction):
        def update_usage():
            self.usage=client.stats()
            for key in ("calls","reported","tokens"):
                self.usage[key]+=self.previous.get(key,0)
            self.usage["trace"]=self.previous.get("trace",[])+self.usage["trace"]
        def save(state):
            with lock:
                update_usage()
                self.state=copy.deepcopy(state)
                self.persist()
                if self.stopping:
                    raise AgentError("已取消")
        try:
            with lock:
                self.live=update_usage
                update_usage()
            blob=Studio(client,self.emit,save).create(data,generate,instruction,copy.deepcopy(self.state))
            with lock:
                self.blob=blob
                self.status="draft" if self.state["phase"]=="reviewed" else "ready"
        except Exception as exc:
            with lock:
                self.status="cancelled" if self.stopping else "failed"
                self.error=str(exc)[:380] if isinstance(exc,AgentError) or type(exc) is ValueError else "处理暂停，请检查素材、项目结构或渲染环境。"
        finally:
            with lock:
                update_usage()
                self.live=None
                self.active_id=None
                self.finished=time.monotonic()
                self.persist()

    def view(self):
        if self.live:
            self.live()
        result=dict(status=self.status,events=self.events[:],error=self.error,warning=self.warning,
                    usage=self.usage,stopping=self.stopping)
        if self.state:
            result.update(phase=self.state["phase"],saved=len(self.doc.get("slides",[])),
                          expected=len(self.state.get("outline",[])),todo=self.state.get("todo",[]))
            if self.status!="running":
                result.update(doc=self.doc,report=self.report)
        return result


def expire():
    with lock:
        for key,t in list(tasks.items()):
            if t.finished and time.monotonic()-t.finished>TTL:
                del tasks[key]


def lookup(token):
    expire()
    if isinstance(token,str) and token in tasks:
        return tasks[token]
    record=vault.load(token)
    checksum=record.pop("file_hash")
    task=Task(token=token,**record)
    if task.status=="running":
        task.status="failed"
        task.error="上次服务中断，已读取最后一次本机备份。"
    if task.status in ("ready","draft"):
        try:
            blob=vault.path(token,".pptx").read_bytes()
            if checksum and hashlib.sha256(blob).hexdigest()==checksum:
                task.blob=blob
        except OSError:
            pass
        if task.status=="ready" and not task.blob:
            task.status="failed"
            task.error="定稿文件不可用，可从终审记录重新打包。"
    return task


def resume(connection,token):
    with lock:
        saved=lookup(token)
        if not saved.state or saved.status in ("running","ready"):
            raise AgentError("此任务无需续做，请打开任务记录。")
        if any(t.parent==token and t.status=="running" for t in tasks.values()):
            raise AgentError("已在续做，请打开任务记录查看进度。")
        if saved.state["phase"]=="package":
            u=saved.usage
            client=Client("",u["model"],u["critic"],u["vision"],"")
        else:
            client=Client.connect(connection)
        if saved.state["phase"] not in ("plan","package"):
            for key in ("model","critic","vision"):
                if saved.usage[key]!=client.stats()[key]:
                    raise AgentError("续做需沿用原主模型、终审模型和识图选项，请先调整模型设置。")
        return start(client,None,False,"",saved)


def start(client,data,generate,instruction,saved=None):
    ident=hashlib.blake2b(digest([client.url,client.model,client.critic,client.vision,
                                 client.key,generate,data,instruction,saved.token if saved else ""]),
                          key=_salt).digest()
    with lock:
        expire()
        for key,t in tasks.items():
            if t.status=="running" and not t.stopping and t.active_id==ident:
                return {"ticket":key,"attached":True}
        if sum(t.status=="running" for t in tasks.values())>=2:
            raise AgentError("已有两项任务运行中，请稍后再试。")
        while len(tasks)>=6:
            oldest=next(k for k,t in tasks.items() if t.status!="running" and t.finished)
            del tasks[oldest]
        token=secrets.token_urlsafe(32)
        task=tasks[token]=Task(token=token,active_id=ident)
        if saved:
            task.parent=saved.token
            task.state=copy.deepcopy(saved.state)
            task.events=saved.events[:]
            task.previous=saved.usage.copy()
        try:
            vault.prune()
        except OSError:
            pass
        threading.Thread(target=task.work,args=(client,data,generate,instruction),daemon=True).start()
        return {"ticket":token}


def access(op,data):
    token=data.get("ticket") if isinstance(data,dict) else None
    with lock:
        if op=="forget":
            if isinstance(token,str) and token in tasks and tasks[token].status=="running":
                raise AgentError("请先停止正在运行的任务。")
            vault.forget(token)
            tasks.pop(token,None)
            return {"ok":True}
        task=lookup(token)
        if op=="cancel":
            if task.status=="running":
                task.stopping=True
                task.persist()
            return {"status":task.status}
        if op=="poll":
            return task.view()
        if op=="export" and task.status=="ready" and task.blob:
            if digest(data.get("doc"))!=digest(task.doc):
                raise AgentError("当前课件与审定版本不一致，请重新审改。")
            return task.blob
        if op!="review-copy" or task.status not in ("draft","cancelled","failed") or not task.state or task.state["phase"]!="reviewed":
            raise AgentError("尚未通过最终审核，无法导出定稿。")
        if task.blob:
            return task.blob
        doc,checks=task.doc,task.state["rounds"][-1]
    return rendering.review_copy(doc,checks)


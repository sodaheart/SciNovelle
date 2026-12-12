"""Local task storage. A browser keeps the random capability, never the model key."""
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import tempfile
import time

from provider import AgentError

ROOT = Path(os.getenv("LOCALAPPDATA") or Path.home()) / "SciNovelle" / "tasks-v9"
LIFETIME = 7 * 86400


def path(token, ext=".json"):
    if not isinstance(token,str) or not re.fullmatch(r"[a-zA-Z0-9_-]{43}",token):
        raise AgentError("任务编号无效。")
    return ROOT / (hashlib.sha256(token.encode()).hexdigest()+ext)


def atomic(target, data):
    ROOT.mkdir(mode=0o700,parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=ROOT,suffix=".tmp",delete=False) as f:
        temp=Path(f.name)
        try:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        finally:
            f.close()
    try:
        temp.replace(target)
    finally:
        temp.unlink(missing_ok=True)


def save(token, record):
    raw=json.dumps(record,ensure_ascii=False,separators=(",",":")).encode()
    atomic(path(token),hmac.digest(token.encode(),raw,"sha256")+raw)


def load(token):
    try:
        target=path(token)
        if time.time()-target.stat().st_mtime>LIFETIME:
            raise AgentError("此任务的本机备份已过期。")
        data=target.read_bytes()
        if not hmac.compare_digest(data[:32],hmac.digest(token.encode(),data[32:],"sha256")):
            raise AgentError("本机备份校验失败。")
        return json.loads(data[32:])
    except OSError:
        raise AgentError("未找到此任务的本机备份。") from None


def forget(token):
    for ext in (".json",".pptx"):
        path(token,ext).unlink(missing_ok=True)


def prune():
    if ROOT.is_dir():
        for f in ROOT.iterdir():
            if f.suffix in (".json",".pptx",".tmp") and time.time()-f.stat().st_mtime>LIFETIME:
                f.unlink(missing_ok=True)


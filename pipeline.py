"""Bounded fan-out for independent calls. Only the coordinator commits deck edits."""
import copy
import threading
from concurrent.futures import ThreadPoolExecutor, wait, FIRST_EXCEPTION
from resilience import collect_rows


class BatchGroup:
    def __init__(self, studio):
        self.studio = studio
        self.lock = threading.Lock()
        self.work = []

    def add(self, stage, ids, role, payload, validate, key, *, bucket="cache", **options):
        """Each worker owns its retry state. Original page IDs are stable across restarts."""
        shared = self.studio.state.setdefault(bucket, {})
        # JSON object keys become strings after a restart. Normalize before merging.
        for name in ("accepted","objections"):
            shared[name]={int(n):row for n,row in shared.get(name,{}).items()}
        local = {name: {int(n): copy.deepcopy(row) for n, row in shared.get(name, {}).items()
                        if int(n) in ids} for name in ("accepted", "objections")}
        if all(n in local["accepted"] for n in ids):
            return

        def checkpoint():
            with self.lock:
                for name in ("accepted", "objections"):
                    shared.setdefault(name, {}).update(copy.deepcopy(local[name]))
                self.studio.mark()

        def run():
            self.studio.emit(stage, "处理第 " + "、".join(map(str,ids)) + " 页", "active")
            collect_rows(self.studio.client, self.studio.emit, stage, role, payload, validate,
                         ids, key, cache=local, checkpoint=checkpoint, **options)
            self.studio.emit(stage, "完成第 " + "、".join(map(str,ids)) + " 页")

        self.work.append(run)

    def finish(self, limit):
        if not self.work:
            return
        if len(self.work)==1:
            self.work[0]()
            return
        count = min(limit, len(self.work))
        self.studio.emit("并行处理", f"共 {len(self.work)} 组，最多同时处理 {count} 组，按原页码合并")
        # Do not abandon already billed responses. Cancel unsent work on a hard failure.
        with ThreadPoolExecutor(max_workers=count, thread_name_prefix="scinovelle") as pool:
            futures = [pool.submit(job) for job in self.work]
            done, pending = wait(futures, return_when=FIRST_EXCEPTION)
            for future in pending:
                future.cancel()
            for future in futures:
                if future in done:
                    future.result()


def accepted(state, name="cache"):
    return {int(n):v for n,v in state.get(name,{}).get("accepted",{}).items()}


def compact_targets(targets):
    """Preserve full quotes once per distinct ID. Keep per-page evidence associations."""
    quotes = {}
    for target in targets:
        refs = []
        for item in target.pop("evidence"):
            k = item["id"]
            quotes[k] = dict(id=k,name=item["name"],quote=item["quote"])
            refs.append(dict(id=k,name=item["name"]))
        target["evidence"] = refs
    return dict(evidence=list(quotes.values()),targets=targets)


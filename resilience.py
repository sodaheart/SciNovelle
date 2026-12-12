"""Lossless model-output cleanup and bounded, page-scoped retries."""
import json
import re
from collections import defaultdict
from math import isfinite


class OutputError(ValueError):
    """Unusable model output, as opposed to transport or evidence failure."""


def _object(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise OutputError("同一个 JSON 对象出现重复字段，请每个字段只写一次")
        obj[key] = value
    return obj


def _reject_constant(_):
    raise OutputError("JSON 不能包含非有限数值")


def decode_reply(raw, stage):
    if not isinstance(raw, str) or not raw.strip():
        raise OutputError("空响应，请直接输出完整 JSON")
    raw = raw.strip().lstrip("\ufeff").strip()
    # Never extract an apparently valid inner object from a truncated outer one.
    pos = re.search(r"[\[{]", raw)
    if not pos:
        raise OutputError("没有找到 JSON 对象")
    text = raw[pos.start():]
    decoder = json.JSONDecoder(object_pairs_hook=_object, parse_constant=_reject_constant)
    changed = bool(pos.start())
    try:
        try:
            obj, end = decoder.raw_decode(text)
        except json.JSONDecodeError:
            # Handle separators only outside quoted strings. Reject empty slots, even
            # inside issues, so a missing objection cannot turn into a clean review.
            token = r'"(?:[^"\\]|\\.)*"'
            text = re.sub(token + r'|[，：]', lambda m: {"，":",","：":":"}.get(m[0],m[0]), text)
            if re.search(r"[\[{,]\s*,", re.sub(token, '""', text)):
                raise OutputError("JSON 含空项，请补全记录后返回")
            text = re.sub(token + r'|,(?=\s*[}\]])', lambda m: "" if m[0] == "," else m[0], text)
            changed = True
            obj, end = decoder.raw_decode(text)
        suffix = text[end:].strip()
        if re.search(r"[\[\]{}]", suffix):
            raise OutputError("响应包含多份 JSON 或括号不配对，请只返回一个完整对象")
        changed |= bool(suffix)
        if isinstance(obj, list):
            if stage in ("分镜写作", "逐页精修", "定向返修"):
                obj = {"pages": obj}
            elif stage in ("科学审校", "独立终审", "视觉终审"):
                obj = {"checks": obj}
            changed = True
        if not isinstance(obj, dict):
            raise OutputError("最外层须是一个 JSON 对象")
        # Reject escaped unpaired surrogates before later rendering or serialization.
        json.dumps(obj, ensure_ascii=False, allow_nan=False).encode()
        return obj, changed
    except OutputError:
        raise
    except (ValueError, RecursionError, OverflowError):
        raise OutputError("JSON 不完整或无法解析，请检查双引号与括号并重新输出") from None


def integer(x):
    if isinstance(x, str) and re.fullmatch(r"-?\d{1,8}", x.strip()):
        return int(x.strip())
    if type(x) is float and isfinite(x) and x.is_integer() and abs(x) < 10**8:
        return int(x)
    return x


def references(value):
    # Keep invalid entries for the validator. Never guess a missing link or clip a list.
    if isinstance(value, str):
        value = value.strip()
        if value.startswith("[") and value.endswith("]"):
            value = value[1:-1].strip()
        if re.fullmatch(r"\d+(?:\s*[,，、]\s*\d+)*", value):
            value = re.split(r"[,，、]", value)
    if type(integer(value)) is int:
        value = [value]
    if not isinstance(value, list):
        return value
    ids = [integer(v) for v in value]
    if not all(type(v) is int for v in ids):
        return ids
    return list(dict.fromkeys(ids))


def normalize_row(row, key, images):
    row = dict(row)
    fields = ("page", "evidence", "audience", "logic", "visual") if key == "checks" else ("page",)
    for k in fields:
        if k in row:
            row[k] = integer(row[k])
    if key == "checks":
        if isinstance(row.get("issues"), str) and row["issues"].strip():
            row["issues"] = [row["issues"]]
        return row
    if isinstance(row.get("layout"), str):
        row["layout"] = row["layout"].strip().lower()
    image = row.get("image")
    if isinstance(image, str) and type(integer(image)) is int and integer(image) in images:
        row["image"] = integer(image)
    if isinstance(row.get("diagram"), dict):
        d = dict(row["diagram"])
        if isinstance(d.get("kind"), str):
            d["kind"] = d["kind"].strip().lower()
        if isinstance(d.get("labels"), list):
            d["labels"] = [s.strip() if isinstance(s, str) else s for s in d["labels"]]
        row["diagram"] = d
    return row


def diagnose(exc):
    if type(exc) is KeyError:
        # Only expose schema fields, never arbitrary output from the provider.
        key = str(exc.args[0])
        if re.fullmatch("[A-Za-z_]{1,32}", key):
            return "缺少字段 " + key
    if type(exc) in (ValueError, OutputError):
        return str(exc)[:300]
    return "字段类型有误，请按示例输出完整对象"


ROW_RULES = """
任务页码由 requested_pages 指定。只交付这些页，每个原页码恰好一次，不从 1 重新编号。
如果有 correction，按对应页的问题重新生成该页的完整记录，不能省略字段或把错误说明抄入正文。
correction 中的 previous 是上次未通过的草稿，仅作修改参考，不是事实依据。目标页的证据与总编要求始终优先。
所有编号、评分都用 JSON 整数。没有问题的 issues 写 []。不得为满足格式而编造内容或提高分数。
"""


def keep_objections(row, objections):
    """An incomplete review cannot erase a criticism by omitting another field."""
    for name in ("evidence", "audience", "logic", "visual"):
        score = row.get(name)
        if type(score) is int and 1 <= score < 4:
            objections["scores"][name] = min(score, objections["scores"].get(name, 4))
    if isinstance(row.get("issues"), list):
        for issue in row["issues"]:
            if isinstance(issue, str) and issue.strip() and issue not in objections["issues"]:
                objections["issues"].append(issue)


def collect_rows(client, emit, stage, role, payload, validate, ids, key, images=(),
                 previews=None, review=False, overview=None, cache=None, checkpoint=None):
    """Freeze passing rows within this call. Each new review starts with no saved verdicts."""
    from provider import AgentError
    accepted, errors, previous = {}, {}, {}
    objections = defaultdict(lambda: {"scores": {}, "issues": []})
    if cache is not None:
        accepted.update({int(n):v for n,v in cache.get("accepted",{}).items()})
        objections.update({int(n):v for n,v in cache.get("objections",{}).items()})
    targets = {t["page"]: t for t in payload.get("targets", [])}
    ids = list(ids)
    for attempt in range(3):
        pending = [n for n in ids if n not in accepted]
        if not pending:
            break
        # Last resort, isolate malformed items. Bound the number of calls for long decks.
        size = len(pending) if attempt < 2 else max(1, (len(pending) + 3) // 4)
        if attempt and stage=="逐页精修":
            size=min(size,4)
        for start in range(0, len(pending), size):
            wanted = pending[start:start+size]
            data = dict(payload, requested_pages=wanted)
            if targets:
                data["targets"] = [targets[n] for n in wanted]
                if "evidence" in data:
                    refs={r for t in data["targets"] for r in t["refs"]}
                    data["evidence"]=[item for item in data["evidence"] if item["id"] in refs]
            if attempt:
                data["correction"] = [dict(page=n, problem=errors[n], **previous.get(n, {})) for n in wanted]
                if key == "pages":
                    data["accepted_context"] = [dict(page=n, title=v["title"], body=v["body"])
                                                for n,v in accepted.items()]
            pics = [previews[n] for n in wanted] if previews else []
            if overview and pics:
                pics.append(overview)
                data["overview_image"] = "最后一张是全篇缩略总览，按从左到右、从上到下的顺序排列。用它比较相邻构图与全篇节奏，无须为总览打分。"
            try:
                obj = client.complete(stage, role + ROW_RULES, data, lambda v: v, emit,
                                      images=pics, review=review, managed=True)
            except OutputError as exc:
                errors.update({n: diagnose(exc) for n in wanted})
                continue
            rows = obj.get(key)
            if rows is None and "page" in obj:
                rows = [obj]
            if isinstance(rows, dict) and "page" in rows:
                rows = [rows]
            grouped = defaultdict(list)
            cleaned = []
            for row in rows if isinstance(rows, list) else []:
                if not isinstance(row, dict):
                    continue
                item = normalize_row(row, key, images)
                n = item.get("page")
                if type(n) is int and n in wanted:
                    grouped[n].append(item)
                    if key == "checks":
                        keep_objections(item, objections[n])
                    if row != item:
                        cleaned.append(n)
            for n in wanted:
                if len(grouped[n]) != 1:
                    errors[n] = "页码重复，须只返回一项" if grouped[n] else f"缺少 {key} 中的有效记录，page 应为 {n}"
                    continue
                try:
                    row = grouped[n][0]
                    result = validate(row, n)
                    if key == "checks":
                        for field, score in objections[n]["scores"].items():
                            if field in result["scores"] and score < result["scores"][field]:
                                result["scores"][field] = score
                                result["issues"].append(f"此前审稿 {field} 仅 {score} 分，须核查并返修")
                        result["issues"].extend(x for x in objections[n]["issues"] if x not in result["issues"])
                    accepted[n] = result
                except (KeyError, IndexError, AttributeError, TypeError, ValueError) as exc:
                    errors[n] = diagnose(exc)
                    if key == "pages" and len(json.dumps(row, ensure_ascii=False)) <= 2400:
                        previous[n] = {"previous":row}
            if cache is not None:
                cache.update(accepted=accepted,objections=dict(objections))
                checkpoint()
            if cleaned:
                emit(stage, "已规范第 " + "、".join(map(str, sorted(set(cleaned)))) + " 页的字段格式")
        outstanding = [n for n in ids if n not in accepted]
        if not outstanding:
            break
        info = "。".join(f"第{n}页 {errors[n]}" for n in outstanding)[:300]
        if attempt == 2:
            raise AgentError(f"{stage}经两轮补正仍未通过。{info}。未生成定稿。")
        emit(stage, f"保留本批 {len(accepted)} 页，仅补正未通过的记录。{info}", "retry")
    return [accepted[n] for n in ids]


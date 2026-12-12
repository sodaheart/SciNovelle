"""Prepare a blinded, text-only comparison from an exported revision report."""
import argparse
import csv
import json
import secrets
from pathlib import Path

FIELDS = ["页码","版本","标题","投影文字","讲稿","事实错误数","术语适配(1-5)","举例贴近度(1-5)","讲解顺序(1-5)","评语"]


def safe(text):
    # Imported reports can contain spreadsheet formula syntax.
    return "'" + text if text.lstrip().startswith(("=","+","-","@")) else text


def prepare(source):
    data=json.loads(source.read_text(encoding="utf-8-sig"))
    before,after=data["report"]["before"],data["final"]
    if not before or len(before)!=len(after):
        raise ValueError("请选择完整的智能体审改报告")
    out=source.parent/(source.stem+"-盲评-"+secrets.token_hex(3))
    out.mkdir()
    with (out/"评审表.csv").open("w",encoding="utf-8-sig",newline="") as f, \
         (out/"解盲表-仅组织者.csv").open("w",encoding="utf-8-sig",newline="") as key:
        writer,answer=csv.writer(f),csv.writer(key)
        writer.writerow(FIELDS)
        answer.writerow(["页码","定稿对应版本"])
        for i,pair in enumerate(zip(before,after),1):
            flip=secrets.randbelow(2)
            answer.writerow([i,"A" if flip else "B"])
            for label,s in zip(("A","B"),pair[::-1] if flip else pair):
                writer.writerow([i,label,*[safe(s[x]) for x in ("title","body","notes")],"","","","",""])
    return out


if __name__=="__main__":
    parser=argparse.ArgumentParser(description="将智能体报告整理为匿名文案盲评表，解盲表仅供组织者使用。")
    parser.add_argument("report",type=Path,help="审改报告 JSON 文件")
    print(prepare(parser.parse_args().report))


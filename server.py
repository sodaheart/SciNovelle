"""Single-user local service. Run with python server.py."""
import base64
import io
import json
import os
import re
import zipfile
from pathlib import Path
from urllib.parse import urlparse


from PIL import Image, ImageOps
from pptx import Presentation
from docx import Document
from pypdf import PdfReader
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

import jobs
from provider import Client, AgentError, defaults, environment_key
from agents import caption, edit

ROOT = Path(__file__).parent / "static"
Image.MAX_IMAGE_PIXELS = 24000000


def photo(raw):
    with Image.open(io.BytesIO(raw)) as img:
        if img.width * img.height > 24000000:
            raise ValueError("图片像素过高")
        img.thumbnail((1600, 1600))
        im = ImageOps.exif_transpose(img).convert("RGBA")
        out = io.BytesIO()
        back = Image.new("RGB", im.size, "white")
        back.paste(im, mask=im.getchannel("A"))
        back.save(out, "JPEG", quality=88)
    return "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode()


def parse(name, raw):
    if not raw or len(raw) > 12 * 1024**2:
        raise ValueError("请上传非空文件，单份不超过 12 MB")
    ext = Path(name).suffix.lower()
    if ext in [".pptx", ".docx"]:
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            if sum(f.file_size for f in archive.infolist()) > 64000000:
                raise ValueError("压缩文档展开后过大")
    f = io.BytesIO(raw)
    img = None
    if ext == ".pdf":
        pdf = PdfReader(f)
        if len(pdf.pages) > 100:
            raise ValueError("请将 PDF 拆为 100 页以内")
        lines = [f"第{i}页：{v}" for i,page in enumerate(pdf.pages,1)
                 for v in (page.extract_text() or "").splitlines() if v.strip() and not v.strip().isdigit()]
    elif ext == ".docx":
        doc = Document(f)
        lines = [p.text for p in doc.paragraphs]
        lines += ["，".join(c.text for c in row.cells) for t in doc.tables for row in t.rows]
    elif ext == ".pptx":
        lines = [f"第{i}页：{sh.text}" for i,slide in enumerate(Presentation(f).slides,1)
                 for sh in slide.shapes if sh.has_text_frame and sh.text.strip()]
    elif ext in [".png",".jpeg",".jpg",".webp"]:
        img = photo(raw)
        lines = []
    elif ext in [".txt",".md",".csv"]:
        try:
            lines = raw.decode("utf-8-sig").splitlines()
        except UnicodeDecodeError:
            lines = raw.decode("gb18030").splitlines()
    else:
        raise ValueError("不支持的格式")
    text = "\n".join(x.strip() for x in lines if x.strip())
    if not text and not img:
        raise ValueError("未提取到文字，扫描文档请先进行文字识别")
    if len(text)>80000:
        raise ValueError("文字超过 8 万字，请拆分素材")
    return dict(name=name[:128], text=text, image=img)




def probe(client):
    def check(obj):
        if obj.get("ok") is not True:
            raise ValueError("未按要求返回测试 JSON")
    for review in ([False,True] if client.critic!=client.model and not client.vision else [False]):
        client.complete("连接测试",'这是连通性测试，只返回 {"ok":true}。',{"test":True},
                        check,lambda *_:None,review=review)
    if client.vision:
        # Synthetic color challenge. Never send a user's material during the probe.
        import secrets
        colors={"red":"#ff0000","green":"#00ff00","blue":"#0000ff","yellow":"#ffff00"}
        name=secrets.choice(list(colors))
        buf=io.BytesIO()
        Image.new("RGB",(256,256),colors[name]).save(buf,"PNG")
        uri="data:image/png;base64,"+base64.b64encode(buf.getvalue()).decode()
        def verify(obj):
            if obj.get("color")!=name:
                raise ValueError("测试图识别错误，请核对终审模型的视觉能力")
        client.complete("视觉测试",'识别所附纯色图片的主色，从 red、green、blue、yellow 中选一，返回 JSON，例如 {"color":"red"}。',
                        {"test":True},verify,lambda *_:None,images=[uri],review=True)
    return client.stats()


async def api(request: Request):
    origin=request.headers.get("origin")
    if origin and urlparse(origin).netloc!=request.headers["host"]:
        return JSONResponse({"error":"仅接受同源操作"},403)
    op=request.path_params["op"]
    try:
        body=bytearray()
        async for b in request.stream():
            body.extend(b)
            if len(body)>60000000:
                raise ValueError("项目数据过大，请减少素材或页面")
        if op=="parse":
            result=await run_in_threadpool(parse,request.query_params["name"],bytes(body))
        elif op in ("poll","cancel","export","review-copy","forget"):
            result=await run_in_threadpool(jobs.access,op,json.loads(body))
            if op in ("export","review-copy"):
                return Response(result,headers={"Cache-Control":"no-store"},
                    media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation")
        elif op in ("generate","finalize","resume","edit","caption","probe"):
            data=json.loads(body)
            if op=="resume":
                result=await run_in_threadpool(jobs.resume,data.get("connection"),data["ticket"])
                return JSONResponse(result,headers={"Cache-Control":"no-store"})
            client=Client.connect(data.pop("connection",None))
            if op in ("generate","finalize"):
                result=jobs.start(client,data["doc"],op=="generate",data.get("instruction",""))
            elif op=="probe":
                result=await run_in_threadpool(probe,client)
            else:
                result=await run_in_threadpool(edit if op=="edit" else caption,client,data)
        else:
            return JSONResponse({"error":"未知操作"},404)
        return JSONResponse(result,headers={"Cache-Control":"no-store"})
    except AgentError as e:
        return JSONResponse({"error":str(e)},409 if op=="export" else 422)
    except ValueError as e:
        return JSONResponse({"error":str(e)[:180]},400)
    except Exception:
        return JSONResponse({"error":"处理失败，请检查上传文件、接口配置或项目结构。"},400)


async def home(request):
    return FileResponse(ROOT / ("index.html" if request.url.path=="/studio" else "home.html"),headers={"Cache-Control":"no-cache"})


async def status(request):
    cfg=defaults()
    if not environment_key():
        cfg["model"]=""
    return JSONResponse({"version":9,"product":"SciNovelle","model":cfg["model"],"critic":cfg["critic"] or cfg["model"],
                         "vision":cfg["vision"]},headers={"Cache-Control":"no-store"})


app=Starlette(routes=[Route("/",home),Route("/studio",home),Route("/api/status",status),Route("/api/{op}",api,methods=["POST"]),
                      Mount("/static",StaticFiles(directory=ROOT))])
app.add_middleware(TrustedHostMiddleware,allowed_hosts=["localhost","127.0.0.1","testserver"])

if __name__=="__main__":
    import uvicorn
    uvicorn.run(app,host="127.0.0.1",port=int(os.getenv("PORT","52188")))


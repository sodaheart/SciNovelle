"""Render the server-held document with the same Canvas code as the editor."""
import base64
import io
import re
import os
import shutil
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright, Error as BrowserError
from provider import AgentError
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
from pptx.dml.color import RGBColor
from pptx.oxml.xmlchemy import OxmlElement
def clean(v):
    return re.sub(r"[\x00-\x08\x0b-\x1f]", "", str(v))


def export(pages):
    if not 1 <= len(pages) <= 32:
        raise ValueError("请保留 1 至 32 页")
    ppt = Presentation()
    ppt.slide_width, ppt.slide_height = Inches(40/3), Inches(7.5)
    # Canvas unit = 1/120 inch. Text lines share the same coordinates as the editor.
    for p in pages:
        slide = ppt.slides.add_slide(ppt.slide_layouts[6])
        bg = base64.b64decode(p["bg"].split(",", 1)[1], validate=True)
        with Image.open(io.BytesIO(bg)) as im:
            if im.size != (1600,900):
                raise ValueError("背景尺寸错误")
        slide.shapes.add_picture(io.BytesIO(bg),0,0,ppt.slide_width,ppt.slide_height)
        for block in p["blocks"][:25]:
            x,y,w,h = (float(block[k]) for k in ("x","y","w","h"))
            box = slide.shapes.add_textbox(*(Inches(t/120) for t in [x,y,w,h]))
            tf = box.text_frame
            tf.auto_size = MSO_AUTO_SIZE.NONE
            tf.word_wrap = False
            tf.vertical_anchor = MSO_ANCHOR.TOP
            tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
            for i, line in enumerate(block["lines"]):
                para = tf.add_paragraph() if i else tf.paragraphs[0]
                para.space_before = para.space_after = Pt(0)
                para.line_spacing = Pt(block["lh"]*.6)
                para.alignment = PP_ALIGN.CENTER if block.get("center") else PP_ALIGN.LEFT
                r = para.add_run()
                r.text = clean(line)
                font = r.font
                font.name = "Microsoft YaHei"
                font.size = Pt(block["size"]*.6)
                font.bold = bool(block.get("bold"))
                font.color.rgb = RGBColor.from_string(block["color"][1:])
                ea = OxmlElement("a:ea")
                ea.set("typeface","微软雅黑")
                r._r.get_or_add_rPr().append(ea)
        if p.get("review"):
            ppt.core_properties.title="审阅稿 · 未通过终审"
            tag=slide.shapes.add_textbox(Inches(5.47),0,Inches(2.39),Inches(.265))
            tag.fill.solid()
            tag.fill.fore_color.rgb=RGBColor.from_string("982E28")
            tf=tag.text_frame
            tf.margin_top=tf.margin_bottom=0
            tf.vertical_anchor=MSO_ANCHOR.MIDDLE
            para=tf.paragraphs[0]
            para.alignment=PP_ALIGN.CENTER
            para.text=p["review"]
            para.font.size=Pt(11)
            para.font.bold=True
            para.font.color.rgb=RGBColor.from_string("FFFFFF")
        slide.notes_slide.notes_text_frame.text = clean(p["notes"])[:15000]
    out = io.BytesIO()
    ppt.save(out)
    return out.getvalue()



ROOT = Path(__file__).parent / "static"
CREDITS = {
    "saturn":"NASA/JPL-Caltech/SSI，卡西尼号，画面旋转裁切",
    "sun":"NASA Goddard，GSFC_20171208_Archive_e001435",
    "mars":"NASA/JPL-Caltech，PIA04304",
    "neptune":"NASA/JPL，PIA01492",
    "jupiter":"Jupiter Marble，Kevin M. Gill 增强处理 (CC BY)，NASA/JPL-Caltech/SwRI/MSSS。缩放与背景合成。https://science.nasa.gov/photojournal/jupiter-marble/"
}


def browser_path():
    roots = [Path(os.environ.get(key,".")) for key in ("PROGRAMFILES","PROGRAMFILES(X86)","LOCALAPPDATA")]
    paths = [os.getenv("BROWSER_PATH"),shutil.which("google-chrome"),shutil.which("chromium"),
             "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
    for root in roots:
        paths.extend([root/"Google/Chrome/Application/chrome.exe",root/"Microsoft/Edge/Application/msedge.exe"])
    return next((str(p) for p in paths if p and Path(p).is_file()), None)


def notes(doc, slide):
    out = [slide["notes"],"\n【资料依据】"]
    for r in slide["refs"]:
        node = doc["nodes"][r]
        src = doc["sources"][node["source"]]
        out.append(f"{node['name']} — {src['name']}，提取文本第 {node['line']} 行\n{node['quote']}")
        if src.get("url"):
            out.append(src["url"])
    image = slide.get("image")
    if image is not None and slide["layout"]!="map":
        out.append("配图："+(doc["sources"][image]["name"] if isinstance(image,int) else CREDITS[image]))
    return "\n".join(out)


def render(doc, vision):
    """Untrusted projects cannot provide HTML, javascript, arbitrary files or remote URLs."""
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=browser_path(), headless=True)
            try:
                page = browser.new_page()
                page.route("**/*", lambda route: route.abort())
                page.set_content('<meta charset="utf-8"><canvas></canvas>')
                page.add_script_tag(path=str(ROOT/"scene.js"))
                page.add_script_tag(path=str(ROOT/"design.js"))
                assets = {"/static/assets/"+k+".jpg":"data:image/jpeg;base64,"+
                          base64.b64encode((ROOT/"assets"/(k+".jpg")).read_bytes()).decode()
                          for k in CREDITS}
                return page.evaluate("""async ({doc,assets,vision})=>{
                    for (const [k,v] of Object.entries(assets)){
                        const el=new Image();el.src=v;await el.decode();images.set(k,el)
                    }
                    await loadArt(doc);
                    const canvas=document.querySelector('canvas');
                    const thumb=document.createElement('canvas');
                    thumb.width=1280;thumb.height=720;
                    const sheet=vision && doc.slides.length>4 ? document.createElement('canvas') : null;
                    if(sheet){
                        sheet.width=1440;sheet.height=228*Math.ceil(doc.slides.length/4);
                        const g=sheet.getContext("2d");
                        g.fillStyle="#121422";g.fillRect(0,0,sheet.width,sheet.height);
                        g.font="16px Arial";g.fillStyle="#ffffff";
                    }
                    const pages=doc.slides.map((s,i)=>{
                        if(s.image!=null && !images.has(srcOf(s,doc)))throw Error("Invalid image");
                        const result=scene(canvas,doc,i,true);
                        if(vision){
                            thumb.getContext('2d').drawImage(canvas,0,0,1280,720);
                            result.preview=thumb.toDataURL('image/jpeg',0.87);
                            if(sheet){
                                const g=sheet.getContext("2d"), x=i%4*360+4,y=Math.floor(i/4)*228+4;
                                g.drawImage(canvas,x,y,352,198);g.fillText(String(i+1),x+2,y+216);
                            }
                        }
                        return result;
                    });
                    if(sheet)pages[0].overview=sheet.toDataURL("image/jpeg",0.84);
                    return pages;
                }""",dict(doc=doc,assets=assets,vision=vision))
            finally:
                browser.close()
    except BrowserError:
        raise AgentError("服务端画面渲染失败。请检查本机 Chrome / Edge、BROWSER_PATH 或配图格式。") from None


def layout_issues(blocks):
    problems = []
    for b in blocks:
        if b["size"] < {"title":40,"body":28}.get(b["field"],16):
            problems.append("字号太小，请缩短"+(b["field"] or "图解或辅助文字"))
        if (b["lh"]*len(b["lines"])>b["h"] or b["x"]<0 or b["y"]<0 or
                b["x"]+b["w"]>1600 or b["y"]+len(b["lines"])*b["lh"]>900):
            problems.append("文字超出区域，请缩短文案或图解")
    return problems


def package(doc, rendered, checks=None):
    for i,(page, slide) in enumerate(zip(rendered,doc["slides"])):
        page["notes"]=notes(doc,slide)
        if checks:
            issues=checks[i]["issues"]
            page["review"]="审阅稿 · "+("本页待修改" if issues else "全稿未通过")
            page["notes"]="【"+page["review"]+"】\n"+("\n".join(issues)[:3000])+"\n"+page["notes"]
    blob=export(rendered)
    check=Presentation(io.BytesIO(blob))
    if len(check.slides)!=len(doc["slides"]):
        raise AgentError("PPTX 页数复验失败。")
    for slide,spec in zip(check.slides,rendered):
        texts = [sh.text for sh in slide.shapes if sh.has_text_frame]
        expected=[clean("\n".join(b["lines"])) for b in spec["blocks"]]
        if checks:
            expected.append(spec["review"])
        if texts != expected or slide.notes_slide.notes_text_frame.text != clean(spec["notes"]):
            raise AgentError("PPTX 文字或备注复验失败，请检查特殊字符。")
    return blob


def review_copy(doc,checks):
    return package(doc,render(doc,False),checks)


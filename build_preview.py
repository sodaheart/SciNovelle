"""Build the offline studio with bundled icons and demo artwork. No user data is read."""
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "static"
NAME = "SciNovelle-离线工作台.html"


def uri(path, mime):
    return "data:"+mime+";base64,"+base64.b64encode(path.read_bytes()).decode("ascii")


def build():
    html = (WEB / "index.html").read_text(encoding="utf-8")
    logo = uri(WEB / "logo.svg","image/svg+xml")
    html = html.replace("/static/logo.svg",logo)
    html = html.replace('class="brand" href="/"','class="brand" href="SciNovelle-产品首页.html"')
    html = html.replace("</body>", """<script>
      if(location.protocol==='blob:')document.querySelector('.brand').onclick=e=>{e.preventDefault();history.back()};
    </script></body>""")
    art = {"/static/assets/"+name+".jpg":uri(WEB / "assets" / (name+".jpg"), "image/jpeg")
           for name in ("saturn","jupiter","mars","sun","neptune")}
    css = (WEB / "style.css").read_text(encoding="utf-8")
    html = re.sub(r'<link rel="stylesheet"[^>]+>', lambda _: "<style>"+css+"</style>",html)
    def embed(match):
        name = match[1]
        js = (WEB/name).read_text(encoding="utf-8")
        if name=="scene.js":
            assert "el.src = url;" in js
            js = ("const localArt="+json.dumps(art)+";\n"+
                  js.replace("el.src = url;", "el.src = localArt[url] || url;"))
        if name=="app.js":
            js = js.replace('location.protocol !== "file:"','false').replace('location.protocol === "file:"','true')
        if name=="agent.js":
            js = js.replace('location.protocol === "file:"','true')
        return "<script>\n"+js.replace("</script",r"<\/script")+"\n</script>"
    html = re.sub(r'<script src="/static/([a-z]+\.js)(?:\?v=\d+)?"></script>',embed,html)
    assert '<script src=' not in html and 'href="/static/' not in html
    credits = (WEB/"LUCIDE-LICENSE").read_text(encoding="utf-8")+"\n"+(WEB/"assets"/"sources.json").read_text(encoding="utf-8")
    html = html.replace("</body>","<!--\n"+credits.replace("--","- -")+"\n-->\n</body>")
    (ROOT / NAME).write_text(html,encoding="utf-8")
    # Bundle the standalone editor, not a shortcut to a running development server.
    landing = (WEB/"home.html").read_text(encoding="utf-8").replace("/static/logo.svg",logo)
    planet = uri(WEB/"orbit.webp","image/webp")
    landing = re.sub(r'<link rel="preload"[^>]+>', '',landing)
    landing = re.sub(r'<link rel="stylesheet"[^>]+>',
                     lambda _:"<style>"+(WEB/"home.css").read_text(encoding="utf-8")+"</style>",landing)
    landing = re.sub(r'<script src="/static/([a-z]+\.js)(?:\?v=\d+)?"></script>',embed,landing)
    landing = landing.replace("/static/orbit.webp",planet)
    encoded = base64.b64encode(html.encode("utf-8")).decode("ascii")
    opener = """<script>
      const offlineDoc=Uint8Array.from(atob('""" + encoded + """'),ch=>ch.charCodeAt(0));
      const offlineUrl=URL.createObjectURL(new Blob([offlineDoc],{type:'text/html;charset=utf-8'}));
      document.querySelectorAll('a[href="/studio"]').forEach(link=>link.href=offlineUrl);
    </script>"""
    landing = landing.replace("</body>",opener+"<!--\n"+credits.replace("--","- -")+"\n--></body>")
    (ROOT/"SciNovelle-产品首页.html").write_text(landing,encoding="utf-8")


if __name__ == "__main__":
    build()


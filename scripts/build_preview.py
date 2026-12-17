#!/usr/bin/env python3
"""docs/ 의 화면과 최신 데이터를 파일 하나(preview.html)로 묶는다. 서버 없이 열어 보는 용도."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "docs")
html = open(os.path.join(D, "index.html"), encoding="utf-8").read()
css = open(os.path.join(D, "style.css"), encoding="utf-8").read()
js = open(os.path.join(D, "app.js"), encoding="utf-8").read()
data = json.load(open(os.path.join(D, "data", "latest.json"), encoding="utf-8"))
blob = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
html = html.replace('<link rel="stylesheet" href="style.css">', "<style>\n" + css + "\n</style>")
html = html.replace('<script src="app.js"></script>',
                    "<script>window.__DASH_DATA__ = " + blob + ";</script>\n<script>\n" + js + "\n</script>")
out = os.path.join(ROOT, "preview.html")
open(out, "w", encoding="utf-8").write(html)
print("[ok]", out, os.path.getsize(out), "bytes")

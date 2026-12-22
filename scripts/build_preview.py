#!/usr/bin/env python3
"""docs/ 의 화면·글꼴·최신 데이터를 파일 하나(preview.html)로 묶는다. 서버 없이 열어 보는 용도."""
import base64, json, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "docs")


def text(*p):
    return open(os.path.join(D, *p), encoding="utf-8").read()


def embed(*p, mime):
    return f"data:{mime};base64," + base64.b64encode(open(os.path.join(D, *p), "rb").read()).decode()


def swap(html, pattern, new):
    out, n = re.subn(pattern, lambda _: new, html)
    if n != 1:
        raise SystemExit(f"index.html 에서 {pattern} 을 {n}번 찾음 (1번이어야 함)")
    return out


data = json.dumps(json.loads(text("data", "latest.json")), ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
font = re.sub(r"url\(([\w.-]+\.woff2)\)", lambda m: f"url({embed('fonts', m[1], mime='font/woff2')})", text("fonts", "font.css"))
html = text("index.html")
html = swap(html, r'<link rel="stylesheet" href="fonts/font\.css[^"]*">', "<style>\n" + font + "</style>")
html = swap(html, r'<link rel="stylesheet" href="style\.css[^"]*">', "<style>\n" + text("style.css") + "</style>")
html = swap(html, r'<link rel="icon" href="icon\.svg"[^>]*>', f'<link rel="icon" href="{embed("icon.svg", mime="image/svg+xml")}">')
html = swap(html, r'<link rel="apple-touch-icon"[^>]*>', "")
html = swap(html, r'<script src="app\.js[^"]*"></script>',
            "<script>window.__DASH_DATA__ = " + data + ";</script>\n<script>\n" + text("app.js") + "\n</script>")
out = os.path.join(ROOT, "preview.html")
open(out, "w", encoding="utf-8").write(html)
print("[ok]", out, os.path.getsize(out), "bytes")

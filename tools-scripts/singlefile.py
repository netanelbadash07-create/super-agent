# Turn the Expo web export into one self-contained HTML file (scripts, icon font and images inlined).
import sys, os, re, base64
src, out = sys.argv[1], sys.argv[2]
html = open(os.path.join(src, 'index.html'), encoding='utf8').read()
def inline_assets(js):
    def rep(m):
        rel = m.group(1)
        path = os.path.join(src, rel.lstrip('/'))
        if not os.path.exists(path):
            return m.group(0)
        if rel.endswith('.ttf') and 'Ionicons' not in rel:
            return m.group(0)
        mime = 'font/ttf' if rel.endswith('.ttf') else 'image/png'
        return '"data:%s;base64,%s"' % (mime, base64.b64encode(open(path, 'rb').read()).decode())
    return re.sub(r'"(/assets/[^"]+\.(?:png|ttf))"', rep, js)
def script(m):
    p = os.path.join(src, m.group(1).lstrip('/'))
    js = inline_assets(open(p, encoding='utf8').read()).replace('</script', '<\\/script')
    return '<script>' + js + '</script>'
html = re.sub(r'<script src="([^"]+)"[^>]*></script>', script, html)
html = re.sub(r'<link rel="icon"[^>]*>', '', html)
boot = "<script>try{if(location.pathname!=='/')history.replaceState(null,'','/'+location.hash)}catch(e){}</script>"
meta = '<meta name="claude:search" content="SUPER AGENT: אפליקציית סוכן AI אישי בעברית עם צ׳אט, סטודיו לבניית אפליקציות, מרכז בקרה והגדרות. גרסת תצוגה של אפליקציית הטלפון, בעיצוב כהה עם ירוק.">'
html = html.replace('<head>', '<head>' + boot, 1)
html = re.sub(r'(<title>[^<]*</title>)', r'\1' + meta, html, count=1)
if '<!DOCTYPE html>' not in html[:30] and '<!doctype html>' not in html[:30].lower():
    html = '<!DOCTYPE html>' + html
os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, 'w', encoding='utf8').write(html)
print(out, round(len(html) / 1e6, 2), 'MB')

# Builds the Mac-app (Claude artifact) version of Desk Hub into /home/claude/artifact
import os,shutil,re
src='/home/claude/desk-hub/';out='/home/claude/artifact/'
shutil.rmtree(out,ignore_errors=True);os.makedirs(out)
s=open(src+'index.html').read()
manifest='<script type="application/json" id="claude-artifacts-manifest">{"permissions":["full-access","notifications","shortcuts","menu-bar"]}</script>\n'
desk=open('/home/claude/tools/desktop.js').read()
m=re.search(r'<meta charset[^>]*>',s,re.I)
i=m.end() if m else s.index('<head>')+6
s=s[:i]+'\n'+manifest+desk+s[i:]
s=s.replace('<link rel="manifest" href="manifest.webmanifest">','').replace('<link rel="apple-touch-icon" href="icon.png">','')
# libraries and fonts from the hosts the artifact CSP allows (no third-party files bundled)
T='https://cdn.jsdelivr.net/npm/three@0.170.0/'
s=s.replace('{"imports":{"three":"./vendor/three.module.min.js"}}','{"imports":{"three":"'+T+'build/three.module.min.js","three/addons/":"'+T+'examples/jsm/"}}')
s=s.replace('<link href="nd/fonts.css" rel="stylesheet">','<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Doto:wght@400..900&family=Fraunces:opsz,wght@9..144,300;9..144,400&family=Inter:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@400;500&family=Urbanist:wght@300;400;500;600;700&display=swap" rel="stylesheet">')
assert 'fonts.googleapis.com/css2' in s and T in s
tt=open(src+'turntable3d.js').read().replace("'./vendor/RoomEnvironment.js'","'three/addons/environments/RoomEnvironment.js'").replace("'./vendor/RoundedBoxGeometry.js'","'three/addons/geometries/RoundedBoxGeometry.js'")
assert 'three/addons/environments' in tt
open(out+'turntable3d.js','w').write(tt)
open(out+'index.html','w').write(s)

print('\n'.join(sorted(os.path.relpath(os.path.join(r,f),out) for r,_,fs in os.walk(out) for f in fs)))

# Re-stamps ?v=<hash> on every css/ and js/ reference in SoCloudyBro.html. Run from the repo root: python3 scripts/stamp-assets.py
import re,hashlib
h=open('SoCloudyBro.html',newline='').read()
def st(m):
    p=m.group(2); d=open(p,'rb').read().replace(b'\r',b'')
    return m.group(1)+p+'?v='+hashlib.sha256(d).hexdigest()[:10]
open('SoCloudyBro.html','w',newline='').write(re.sub(r'((?:href|src)=["\']?/?)((?:css|js)/[^"\'?\s>]+)\?v=[0-9a-f]+',st,h))

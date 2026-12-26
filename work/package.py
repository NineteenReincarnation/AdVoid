from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
import sys
p=Path(sys.argv[1])/'AdVoid-1.3.7.zip'
files=[*Path('extension').glob('*'),Path('README.md'),Path('README.en.md'),Path('LICENSE'),Path('GUIDE.md'),Path('FEATURES.md'),*[Path('work',f) for f in ['test.cjs','coverage.cjs','youtube.cjs','extras.cjs','icons.py','package.json','package-lock.json']]]
with ZipFile(p,'w',ZIP_DEFLATED) as z:
 for f in files:z.write(f)
with ZipFile(p) as z:
 assert z.testzip() is None
 z.extractall(p.parent/'verify-1.3.7')
 print(p,p.stat().st_size,len(files))


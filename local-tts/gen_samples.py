"""批量生成音色试听样本，便于人工挑选。用法：python gen_samples.py [音色数量]"""
import os, sys
os.environ['HF_HUB_OFFLINE']='1'
import numpy as np, soundfile as sf
from pathlib import Path
from kokoro import KModel, KPipeline

LIMIT = int(sys.argv[1]) if len(sys.argv)>1 else 24
TEXT = '您好，我想看看这款车，续航到底怎么样？我一天大概骑二十公里。'

km = KModel(config='models/kokoro/config.json', model='models/kokoro/kokoro-v1_1-zh.pth')
p = KPipeline(lang_code='z', model=km)
out = Path('samples'); out.mkdir(exist_ok=True)

vs = sorted(x.stem for x in Path('models/kokoro/voices').glob('*.pt'))
zf = [v for v in vs if v.startswith('zf')]
zm = [v for v in vs if v.startswith('zm')]
# 均匀抽样，覆盖不同音区
pick = []
for grp, n in ((zf, LIMIT//2), (zm, LIMIT//2)):
    step = max(1, len(grp)//n)
    pick += grp[::step][:n]

for v in pick:
    chunks=[]
    for gs,ps,a in p(TEXT, voice=f'models/kokoro/voices/{v}.pt'):
        chunks.append(a.numpy() if hasattr(a,'numpy') else np.asarray(a))
    a=np.concatenate(chunks)
    sf.write(out/f'{v}.wav', a, 24000)
    print(v, '%.2fs'%(len(a)/24000))
print('生成', len(pick), '个样本 → samples/')

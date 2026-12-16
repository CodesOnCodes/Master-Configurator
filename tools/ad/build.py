# frames + times.json -> concat list at film time (real / K), then encode 30 fps with the music
import json, os, subprocess, sys
d = json.load(open('times.json')); t = d['times']; K = d['K']
fr = sorted(os.listdir('frames'))
t0 = t[0]; ft = [(x - t0) / K for x in t]
end = d['mark'][-1][1]
with open('list.txt', 'w') as f:
    for i, name in enumerate(fr):
        nxt = ft[i + 1] if i + 1 < len(ft) else end
        f.write(f"file 'frames/{name}'\nduration {max(nxt - ft[i], 0.001):.5f}\n")
    f.write(f"file 'frames/{fr[-1]}'\n")
print('film length', round(end, 2), 'frames', len(fr), 'avg fps', round(len(fr) / end, 1))
open('dur.txt', 'w').write(str(end))

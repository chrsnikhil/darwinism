# Lists any part the phone app animates that is missing from the exported characters.
import os
from pxr import Usd
WANT = ['body', 'face', 'top', 'hipL', 'kneeR', 'ankleL', 'shoulderL', 'elbowR', 'handL', 'upperL', 'foreR',
        'eyeL', 'pupilR', 'lidL', 'lidR', 'browL', 'mouth', 'eyeGlyphs', 'badgeFace', 'prop_phone', 'phoneScreen']
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'AgentBotsAR', 'Sources', 'AgentBotsAR', 'Bots')
for f in ['watcher', 'newsreader', 'swapper']:
    stage = Usd.Stage.Open(os.path.join(here, f + '.usdz'))
    names = {p.GetName() for p in stage.Traverse()}
    props = sorted(n for n in names if n.startswith('prop_'))
    print(f, 'missing:', [w for w in WANT if w not in names] or 'none', 'props:', props)

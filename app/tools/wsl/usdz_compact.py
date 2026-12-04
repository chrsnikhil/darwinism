# Flatten a three.js-exported USDZ (ASCII .usda + one file per geometry) into a single
# binary .usdc with its textures, and repackage it. Same prims, names and materials,
# about a tenth of the size.
import os, sys, tempfile, zipfile
from pxr import Sdf, Tf, Usd, UsdUtils

Tf.Debug.SetDebugSymbolsByName("", False)

for src in sys.argv[1:]:
    name = os.path.splitext(os.path.basename(src))[0]
    flat = Usd.Stage.Open(Usd.Stage.Open(src).Flatten())
    # Flatten anchors texture paths inside the old package ("pkg.usdz[textures/x.png]"); make them local again
    for prim in flat.Traverse():
        for attr in prim.GetAttributes():
            v = attr.Get()
            if isinstance(v, Sdf.AssetPath) and "[" in v.path:
                attr.Set(Sdf.AssetPath(v.path.split("[", 1)[1].rstrip("]")))
    with tempfile.TemporaryDirectory() as tmp:
        with zipfile.ZipFile(src) as z:
            for n in z.namelist():
                if n.startswith("textures/"):
                    z.extract(n, tmp)
        flat.GetRootLayer().Export(os.path.join(tmp, f"{name}.usdc"))
        out = os.path.abspath(src.replace(".usdz", ".tmp.usdz"))
        cwd = os.getcwd()
        os.chdir(tmp)
        ok = UsdUtils.CreateNewUsdzPackage(f"{name}.usdc", out)
        os.chdir(cwd)
    if not ok:
        sys.exit(f"packaging failed for {src}")
    before, after = os.path.getsize(src), os.path.getsize(out)
    os.replace(out, src)
    check = Usd.Stage.Open(src)
    names = {p.GetName() for p in check.Traverse()}
    missing = [j for j in ("body", "face", "top", "hipL", "kneeR", "ankleL", "shoulderL", "elbowR", "handL", "upperL", "foreR", "eyeL", "pupilR", "lidL", "lidR", "browL", "mouth", "eyeGlyphs", "badgeFace", "prop_phone", "phoneScreen") if j not in names]
    with zipfile.ZipFile(src) as z:
        files = z.namelist()
    print(f"{name}: {before // 1024} KB -> {after // 1024} KB, {len(files)} files, missing joints: {missing or 'none'}")

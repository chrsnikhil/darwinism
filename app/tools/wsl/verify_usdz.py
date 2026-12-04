import sys
from pxr import Sdf, Usd, UsdShade
for src in sys.argv[1:]:
    s = Usd.Stage.Open(src)
    assets = [(a.Get().path, bool(a.Get().resolvedPath)) for p in s.Traverse() for a in p.GetAttributes() if isinstance(a.Get(), Sdf.AssetPath)]
    mats = [p for p in s.Traverse() if p.IsA(UsdShade.Material)]
    meshes = [p for p in s.Traverse() if p.GetTypeName() == "Mesh"]
    unbound = [m.GetPath() for m in meshes if not UsdShade.MaterialBindingAPI(m).ComputeBoundMaterial()[0]]
    print(src.split("/")[-1], "assets", len(assets), "all resolve:", all(r for _, r in assets), "| materials", len(mats), "| meshes", len(meshes), "| unbound", len(unbound), "| up", s.GetMetadata("upAxis"), "mpu", s.GetMetadata("metersPerUnit"), "| default prim", s.GetDefaultPrim().GetPath())

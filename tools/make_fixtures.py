"""시험용 STEP 파일과 expected.json을 만든다 (개발용).

실행: python3 tools/make_fixtures.py   (stp-viewer/ 에서, cadquery 필요)
치수는 원점 기준, 단위 mm.
"""

import json
import math
import os

import cadquery as cq
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "fixtures")


def block():
    # 120 x 80 x 25, 세로(Z) 모서리 4개 R5
    b = cq.Workplane("XY").box(120, 80, 25, centered=False)
    b = b.edges("|Z").fillet(5)
    # 관통 구멍 Ø8 두 개 (30,40), (90,40)
    through = (
        cq.Workplane("XY")
        .pushPoints([(30, 40), (90, 40)])
        .circle(4)
        .extrude(25)
    )
    b = b.cut(through)
    # 윗면에서 막힌 구멍 Ø12 깊이 10, 중심 (60,20)
    blind = (
        cq.Workplane("XY", origin=(0, 0, 15))
        .center(60, 20)
        .circle(6)
        .extrude(10)
    )
    return b.cut(blind).val()


def wedge():
    h = 50 * math.tan(math.radians(30))
    return (
        cq.Workplane("XY")
        .polyline([(0, 0), (50, 0), (0, h)])
        .close()
        .extrude(20)
        .val()
    )


def tube():
    return (
        cq.Workplane("XY").circle(20).circle(15).extrude(100).val()
    )


def assembly():
    box = cq.Workplane("XY").box(10, 10, 10, centered=False)
    cyl = cq.Workplane("XY").circle(5).extrude(20)
    asm = cq.Assembly(name="assembly")
    asm.add(box, name="box")
    asm.add(
        cyl,
        name="cylinder",
        loc=cq.Location(cq.Vector(100, 0, 0), cq.Vector(0, 1, 0), 90),
    )
    return asm


def surface():
    return cq.Face.makeFromWires(
        cq.Wire.makePolygon(
            [cq.Vector(0, 0, 0), cq.Vector(50, 0, 0), cq.Vector(50, 50, 0), cq.Vector(0, 50, 0)],
            close=True,
        )
    )


def bbox_size(shape):
    box = Bnd_Box()
    box.SetGap(0.0)
    BRepBndLib.AddOptimal_s(shape.wrapped, box, False, False)
    x0, y0, z0, x1, y1, z1 = box.Get()
    return [round(x1 - x0, 6), round(y1 - y0, 6), round(z1 - z0, 6)]


def props(shape):
    return {
        "volume": round(shape.Volume(), 6),
        "area": round(shape.Area(), 6),
        "bbox": bbox_size(shape),
    }


def main():
    os.makedirs(OUT, exist_ok=True)
    expected = {}

    shapes = {"block": block(), "wedge": wedge(), "tube": tube(), "surface": surface()}
    for name, shape in shapes.items():
        cq.exporters.export(shape, os.path.join(OUT, f"{name}.step"))
        expected[name] = props(shape)
    # 면만 있는 파일은 부피가 없다 (Face.Volume()은 의미 없는 값을 준다)
    expected["surface"]["volume"] = 0.0

    asm = assembly()
    asm.export(os.path.join(OUT, "assembly.step"))
    expected["assembly"] = props(asm.toCompound())

    # block_m: 같은 숫자를 미터 단위로
    with open(os.path.join(OUT, "block.step"), encoding="utf-8") as f:
        text = f.read()
    assert "SI_UNIT(.MILLI.,.METRE.)" in text
    with open(os.path.join(OUT, "block_m.step"), "w", encoding="utf-8") as f:
        f.write(text.replace("SI_UNIT(.MILLI.,.METRE.)", "SI_UNIT($,.METRE.)"))
    b = expected["block"]
    expected["block_m"] = {
        "volume": b["volume"] * 1e9,
        "area": b["area"] * 1e6,
        "bbox": [v * 1000 for v in b["bbox"]],
    }

    with open(os.path.join(OUT, "expected.json"), "w", encoding="utf-8") as f:
        json.dump(expected, f, indent=2)
        f.write("\n")
    print(json.dumps(expected, indent=2))


if __name__ == "__main__":
    main()

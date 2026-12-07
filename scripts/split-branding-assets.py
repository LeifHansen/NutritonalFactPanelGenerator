"""Split approved 1536x1024 concept sheet into individual assets. pip install Pillow."""
from pathlib import Path
from PIL import Image
import sys

BOXES = {
  "primary-logo": [
    52,
    16,
    804,
    297
  ],
  "hero-beverages": [
    818,
    14,
    1530,
    500
  ],
  "horizontal-logo": [
    20,
    317,
    337,
    462
  ],
  "app-icon": [
    362,
    327,
    489,
    458
  ],
  "favicon": [
    529,
    344,
    653,
    439
  ],
  "brand-mark": [
    663,
    329,
    797,
    454
  ],
  "palette": [
    22,
    545,
    517,
    609
  ],
  "batch-input": [
    46,
    650,
    148,
    750
  ],
  "ingredient-analysis": [
    184,
    648,
    287,
    750
  ],
  "auto-calculation": [
    317,
    653,
    411,
    751
  ],
  "nutrition-panel": [
    443,
    652,
    559,
    753
  ],
  "state-compliance": [
    585,
    652,
    670,
    750
  ],
  "export": [
    692,
    656,
    790,
    751
  ],
  "terpene-limonene": [
    853,
    592,
    942,
    709
  ],
  "terpene-myrcene": [
    956,
    603,
    1094,
    710
  ],
  "terpene-pinene": [
    1106,
    591,
    1200,
    709
  ],
  "terpene-linalool": [
    1212,
    602,
    1334,
    708
  ],
  "hemp-flower": [
    1362,
    578,
    1532,
    764
  ],
  "citrus-can": [
    10,
    819,
    259,
    1016
  ],
  "berry-cluster": [
    268,
    819,
    510,
    1016
  ],
  "hemp-leaf-oil": [
    520,
    819,
    760,
    1016
  ],
  "botanical-flask": [
    773,
    819,
    1014,
    1016
  ],
  "hops": [
    1026,
    819,
    1270,
    1016
  ],
  "grapefruit": [
    1277,
    819,
    1534,
    1016
  ]
}
source = Path(sys.argv[1])
out = Path(__file__).resolve().parents[1] / "public/design/branding"
out.mkdir(parents=True, exist_ok=True)
with Image.open(source) as im:
    if im.size != (1536, 1024):
        raise ValueError("Expected original 1536x1024 concept sheet")
    im.save(out / "concept-sheet.png")
    for name, box in BOXES.items():
        im.crop(tuple(box)).save(out / (name + ".png"))
print(f"Wrote {len(BOXES)} assets to {out}")

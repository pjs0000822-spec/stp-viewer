# 단순한 기하 도형 아이콘 생성: python3 tools/make-icons.py
from PIL import Image, ImageDraw
for n in (192, 512):
    im = Image.new('RGB', (n, n), '#1f6feb')
    d = ImageDraw.Draw(im)
    s = n / 192
    w = max(2, round(6 * s))
    # 등각 상자(큐브) 윤곽
    c = (96 * s, 96 * s)
    pts = [(96, 40), (144, 68), (144, 124), (96, 152), (48, 124), (48, 68)]
    pts = [(x * s, y * s) for x, y in pts]
    d.polygon(pts, outline='white', width=w)
    d.line([c, pts[1]], fill='white', width=w)
    d.line([c, pts[3]], fill='white', width=w)
    d.line([c, pts[5]], fill='white', width=w)
    im.save(f'public/icon-{n}.png')

"""参数化占位小人：从 Casting 表与已改造立绘的调色板生成 64×64 四帧待机图集。

规格出处：anime-production-committee-角色美术规格.md §三（画布/占高/头身比/描边/帧数/帧率）
        与 §四 Casting 表（外套主/暗、发色、发长/性别、领带）。
占位性质：这是"色块剪影"，不是成品美术；正式素材到位后按同名文件替换，代码不动。
"""
import importlib.util
import json
import os
import sys

spec = importlib.util.spec_from_file_location('pp', 'scripts/art/pixel_pipeline.py')
pp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pp)

CANVAS = 64
FRAMES = 4
FPS = 6
# §3.1 在 32 画布上的数：站/走占高 30（y=2..31）、头 13。64 画布一律 ×2。
BODY_TOP = 4
FOOT_Y = 63
HEAD_H = 25
# 呼吸 1px：脚不动，上半身抬起两帧再落下（6fps 下约 667ms 一个循环）。
BREATH = [0, -1, -1, 0]

OUTLINE = pp.OUTLINE
SKIN = pp.FIXED['skin']
SKIN_LO = pp.FIXED['skin_lo']
SHIRT = pp.FIXED['shirt']
SHIRT_LO = pp.FIXED['shirt_lo']
PANTS = pp.FIXED['pants']
SHOES = pp.FIXED['shoes']


def put(px, w, x, y, color):
    if 0 <= x < w and 0 <= y < CANVAS:
        o = (y * w + x) * 4
        px[o:o + 3] = bytes(color)
        px[o + 3] = 255


def rect(px, w, x0, x1, y0, y1, color):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(px, w, x, y, color)


def draw_figure(px, w, ox, lift, coat, coat_lo, hair, hair_len, tie):
    """一帧：ox 是该帧在图集里的水平偏移，lift 是上半身的呼吸位移。"""
    top = BODY_TOP

    def R(x0, x1, y0, y1, color):
        # 46 行以上是上半身（跟着呼吸），以下是腿与鞋（脚必须踩住基线）。
        shift = lift if y1 <= 46 else 0
        rect(px, w, ox + x0, ox + x1, y0 + shift, y1 + shift, color)

    # 腿与鞋：脚永远踩基线，不参与呼吸
    R(23, 29, 47, 58, PANTS)
    R(34, 40, 47, 58, PANTS)
    R(22, 29, 59, FOOT_Y, SHOES)
    R(34, 41, 59, FOOT_Y, SHOES)
    # 躯干与手臂
    R(19, 44, 31, 46, coat)
    R(17, 18, 31, 43, coat)
    R(45, 46, 31, 43, coat)
    R(17, 18, 44, 46, SKIN)
    R(45, 46, 44, 46, SKIN)
    R(19, 44, 46, 46, coat_lo)
    # 领口与领带
    R(28, 35, 31, 35, SHIRT)
    R(28, 35, 36, 36, SHIRT_LO)
    if tie:
        R(30, 33, 32, 42, tie)
    # 颈与头
    R(28, 35, 29, 30, SKIN)
    R(20, 43, top, top + HEAD_H - 1, SKIN)
    R(20, 21, top, top + HEAD_H - 1, SKIN_LO)
    # 头发：短发只盖头顶与两侧到耳；长发再加两束垂到肩
    R(19, 44, top - 1, top + 6, hair)
    R(19, 21, top - 1, top + 12, hair)
    R(42, 44, top - 1, top + 12, hair)
    R(22, 40, top + 1, top + 1, hair)
    R(22, 40, top + 2, top + 2, hair)
    if hair_len == 'long':
        R(17, 21, top + 13, 34, hair)
        R(42, 46, top + 13, 34, hair)
        R(18, 20, 35, 40, coat_lo)
        R(43, 45, 35, 40, coat_lo)
    # 眼睛：两格深色，占位在 64 画布上读得出视线方向
    R(26, 28, top + 13, top + 15, OUTLINE)
    R(35, 37, top + 13, top + 15, OUTLINE)


def generate_role(role, out_dir):
    coat, coat_lo, hair, hair_len = pp.CASTING[role]
    tie = pp.TIE if role == 'producer' else None
    w = CANVAS * FRAMES
    px = bytearray(w * CANVAS * 4)
    for frame in range(FRAMES):
        draw_figure(px, w, frame * CANVAS, BREATH[frame], coat, coat_lo, hair, hair_len, tie)
    outlined = pp.add_outline(w, CANVAS, px)
    path = os.path.join(out_dir, f'staff_{role}_{hair_len}_stand.png')
    pp.write_png_rgba(path, w, CANVAS, px)
    return path, outlined


if __name__ == '__main__':
    out_dir = sys.argv[1] if len(sys.argv) > 1 else 'apps/web/public/assets/pixel/cast/placeholder'
    os.makedirs(out_dir, exist_ok=True)
    manifest = {}
    for role in pp.CASTING:
        path, outlined = generate_role(role, out_dir)
        manifest[role] = {
            'file': os.path.basename(path),
            'hairLen': pp.CASTING[role][3],
            'states': ['stand'],
            'canvas': CANVAS,
            'frames': FRAMES,
            'fps': FPS,
            'colors': [pp.hex(pp.CASTING[role][0]), pp.hex(pp.CASTING[role][1]), pp.hex(pp.CASTING[role][2])],
        }
        print(f'{role:10s} {pp.CASTING[role][3]:5s} 描边 {outlined:4d}px -> {os.path.basename(path)}')
    with open(os.path.join(out_dir, 'manifest.json'), 'w', encoding='utf-8') as handle:
        json.dump({'canvas': CANVAS, 'frames': FRAMES, 'fps': FPS, 'roles': manifest}, handle, indent=1, ensure_ascii=False)
    print('manifest.json 写出')

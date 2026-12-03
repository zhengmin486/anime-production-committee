"""像素素材管线（纯标准库，无第三方依赖）。

用法见文件末尾的 docstring；产物目录 `build/art/` 不入库，素材输出路径由调用方给。

子命令：
  portrait <in.png> <out.png>   半身立绘改造：抠底 → 构图留边 → 吸附 Casting 调色板 → 1px 描边
  probe <in.png>                只读，打印尺寸/色数/alpha/包围盒

规格出处：anime-production-committee-角色美术规格.md §二 风格锚点、§五 详情页轨、§四 Casting 表。
"""
import json, os, zlib, struct, sys
from collections import deque

# ---- 目标调色板：Casting 表主/暗 + 固定色 + 描边。立绘与小人共用这一份，才会同族。 ----
OUTLINE = (0x22, 0x1E, 0x24)
FIXED = {
    'pants': (0x30, 0x34, 0x3C), 'shoes': (0x34, 0x2A, 0x24),
    'skin': (0xF7, 0xD0, 0xAA), 'skin_lo': (0xD9, 0xAE, 0x88),
    'shirt': (0xF6, 0xF3, 0xEB), 'shirt_lo': (0xD6, 0xD0, 0xC0),
    'outline': OUTLINE,
}
CASTING = {
    'director': ((0x3A, 0x4A, 0x66), (0x2A, 0x36, 0x50), (0x5C, 0x60, 0x68), 'short'),
    'episode': ((0x3E, 0x5A, 0x4E), (0x2C, 0x44, 0x3A), (0x2C, 0x22, 0x20), 'short'),
    'script': ((0x5E, 0x4A, 0x38), (0x46, 0x36, 0x2A), (0x6A, 0x46, 0x2C), 'short'),
    'animation': ((0x80, 0x76, 0x66), (0x64, 0x5C, 0x4E), (0x68, 0x46, 0x2C), 'short'),
    'photo': ((0x2F, 0x4E, 0x5A), (0x20, 0x3A, 0x44), (0x2C, 0x26, 0x24), 'short'),
    'music': ((0x6A, 0x3A, 0x3E), (0x4E, 0x2A, 0x2E), (0x7C, 0x4C, 0x38), 'long'),
    'voice': ((0x4C, 0x3C, 0x4A), (0x36, 0x2A, 0x34), (0x24, 0x1E, 0x22), 'long'),
    'art': ((0x6E, 0x5C, 0x46), (0x54, 0x44, 0x34), (0x8A, 0x5A, 0x3A), 'long'),
    'producer': ((0x44, 0x4E, 0x5E), (0x31, 0x3A, 0x48), (0x34, 0x2A, 0x30), 'short'),
}
TIE = (0xB0, 0x42, 0x36)
PALETTE = sorted(set(list(FIXED.values()) + [c for v in CASTING.values() for c in v[:3]] + [TIE]))


def decode_png(path):
    d = open(path, 'rb').read()
    pos, idat = 8, b''
    while pos < len(d):
        ln = struct.unpack('>I', d[pos:pos + 4])[0]
        typ = d[pos + 4:pos + 8]
        data = d[pos + 8:pos + 8 + ln]
        pos += 12 + ln
        if typ == b'IHDR':
            w, h, bit, color = struct.unpack('>IIBB', data[:10])
        elif typ == b'IDAT':
            idat += data
        elif typ == b'IEND':
            break
    raw = zlib.decompress(idat)
    ch = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[color]
    stride = w * ch
    out = bytearray(h * stride)
    prev = bytearray(stride)
    p = 0
    for y in range(h):
        f = raw[p]; p += 1
        line = bytearray(raw[p:p + stride]); p += stride
        if f == 1:
            for i in range(ch, stride):
                line[i] = (line[i] + line[i - ch]) & 0xFF
        elif f == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 0xFF
        elif f == 3:
            for i in range(stride):
                a = line[i - ch] if i >= ch else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 0xFF
        elif f == 4:
            for i in range(stride):
                a = line[i - ch] if i >= ch else 0
                b, c = prev[i], (prev[i - ch] if i >= ch else 0)
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 0xFF
        out[y * stride:(y + 1) * stride] = line
        prev = line
    rgba = bytearray(w * h * 4)
    for i in range(w * h):
        o, s = i * 4, i * ch
        rgba[o:o + 3] = out[s:s + 3] if ch >= 3 else bytes([out[s]] * 3)
        rgba[o + 3] = out[s + 3] if ch == 4 else (255 if ch != 2 else 255)
    return w, h, rgba


def write_png_rgba(path, w, h, px):
    raw = b''
    for y in range(h):
        raw += b'\x00' + bytes(px[y * w * 4:(y + 1) * w * 4])

    def chunk(t, d):
        c = t + d
        return struct.pack('>I', len(d)) + c + struct.pack('>I', zlib.crc32(c) & 0xFFFFFFFF)
    body = b'\x89PNG\r\n\x1a\n'
    body += chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
    body += chunk(b'IDAT', zlib.compress(raw, 9))
    body += chunk(b'IEND', b'')
    open(path, 'wb').write(body)


def hex(color):
    return '#%02X%02X%02X' % tuple(color)


def role_palette(role):
    """一个角色的立绘调色板：外套主/暗 + 该角色发色 + 固定色 + 描边（+ 制作人的领带）。"""
    coat, coat_lo, hair, _ = CASTING[role]
    colors = [coat, coat_lo, hair] + list(FIXED.values())
    if role == 'producer':
        colors.append(TIE)
    return sorted(set(colors))


def nearest_in(color, palette):
    """返回（最近色, 欧氏距离）。距离一律开方，才和 keep_tolerance 这种肉眼阈值同一量纲。"""
    best, bd = palette[0], None
    for c in palette:
        d = sum((a - b) ** 2 for a, b in zip(color, c)) ** 0.5
        if bd is None or d < bd:
            bd, best = d, c
    return best, bd


NEUTRAL = [FIXED['skin'], FIXED['skin_lo'], FIXED['shirt'], FIXED['shirt_lo'], OUTLINE]
PALETTE_LOG = 'build/art/cast-palette.json'


def record_role_palette(role, palette):
    """把立绘最终学到的调色板记下来，占位小人与正式素材都从这份取色，不再各写一套 HEX。"""
    os.makedirs('.tmp/out', exist_ok=True)
    data = {}
    if os.path.exists(PALETTE_LOG):
        data = json.load(open(PALETTE_LOG, encoding='utf-8'))
    data[role] = {'coat': list(CASTING[role][0]), 'hair_len': CASTING[role][3],
                  'palette': [[int(v) for v in c] for c in palette]}
    json.dump(data, open(PALETTE_LOG, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)


def rank_roles(w, h, px):
    """按外套主色给九个职业排序。发长不自动判：深色西装的暗部与深色头发在 RGB 里
    本来就挨着，机器分不开——立绘配到哪个职业由人看图定，命令行传进来。"""
    counts = {}
    for i in range(w * h):
        o = i * 4
        if px[o + 3] == 0:
            continue
        c = tuple(px[o:o + 3])
        counts[c] = counts.get(c, 0) + 1
    body = sorted(counts.items(), key=lambda kv: -kv[1])[:4]
    ranked = []
    for role, (coat, _lo, _hair, hair_len) in CASTING.items():
        d = min(sum((a - b) ** 2 for a, b in zip(color, coat)) ** 0.5 for color in [c for c, _ in body])
        ranked.append((d, role, hair_len))
    ranked.sort()
    return ranked, [c for c, _ in body]


def metrics(w, h, px):
    counts, xs, ys, opaque = {}, [], [], 0
    for i in range(w * h):
        o = i * 4
        if px[o + 3] == 0:
            continue
        opaque += 1
        x, y = i % w, i // w
        xs.append(x); ys.append(y)
        c = tuple(px[o:o + 3])
        counts[c] = counts.get(c, 0) + 1
    return {'colors': len(counts), 'opaque': opaque,
            'bbox': (min(xs), min(ys), max(xs), max(ys)) if xs else None,
            'top': sorted(counts.items(), key=lambda kv: -kv[1])[:6]}


def print_metrics(tag, m):
    box = m['bbox']
    print(f'{tag}: 唯一色 {m["colors"]} | 不透明 {m["opaque"]} | 包围盒 x{box[0]}-{box[2]} y{box[1]}-{box[3]}（高 {box[3]-box[1]+1}）')
    print('   前六色：' + ' '.join(f'#{c[0]:02X}{c[1]:02X}{c[2]:02X}' for c, _ in m['top']))


def drop_background(w, h, px, tolerance=14):
    """四角种子 flood-fill：把与角落同色（容差内）的连通区改成透明。
    只按连通性抠，不按全局色值抠，避免把外套浅色块一起挖穿。"""
    seed_colors = []
    for x, y in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        o = (y * w + x) * 4
        seed_colors.append(tuple(px[o:o + 3]))
    seen = [False] * (w * h)
    queue = deque()
    for x, y in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (0, h // 2), (w - 1, h // 2)):
        queue.append((y * w + x))
    removed = 0
    while queue:
        i = queue.popleft()
        if seen[i]:
            continue
        seen[i] = True
        o = i * 4
        c = tuple(px[o:o + 3])
        if px[o + 3] == 0:
            continue
        if not any(sum((a - b) ** 2 for a, b in zip(c, s)) <= tolerance ** 2 * 3 for s in seed_colors):
            continue
        px[o + 3] = 0
        removed += 1
        x, y = i % w, i // w
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx]:
                queue.append(ny * w + nx)
    return removed


def snap_to_palette(w, h, px, palette, keep_tolerance=35.0):
    """先按角色调色板吸附；吸不上（色差过大）的色按面积依次加进该角色的调色板，
    上限 16 色。这样皮肤/衬衫/裤/鞋这类共用色会被锁进固定色，
    而角色自己的外套色不会被拽成别的职业的色相。"""
    palette = list(palette)
    counts = {}
    for i in range(w * h):
        o = i * 4
        if px[o + 3] == 0:
            continue
        c = tuple(px[o:o + 3])
        counts[c] = counts.get(c, 0) + 1
    lut, drift = {}, []
    for c, _n in sorted(counts.items(), key=lambda kv: -kv[1]):
        best, dist = nearest_in(c, palette)
        if dist > keep_tolerance and len(palette) < 16:
            palette.append(c)
            best, dist = c, 0.0
        lut[c] = best
        if best != c:
            drift.append((c, best, dist))
    for i in range(w * h):
        o = i * 4
        if px[o + 3] == 0:
            continue
        px[o:o + 3] = bytes(lut[tuple(px[o:o + 3])])
    return drift, palette


def add_outline(w, h, px):
    """外轮廓 1px：透明像素若邻接不透明，就涂成描边色。
    只加在外缘，不侵蚀内部明暗块，符合 §二「thick 1-pixel dark outline」。"""
    added = 0
    target = []
    for i in range(w * h):
        o = i * 4
        if px[o + 3] != 0:
            continue
        x, y = i % w, i // w
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h and px[(ny * w + nx) * 4 + 3] > 0:
                target.append(i)
                added += 1
                break
    for i in target:
        o = i * 4
        px[o:o + 3] = bytes(OUTLINE)
        px[o + 3] = 255
    return added


def refit(w, h, px, target_h):
    """按 §5.1 重排构图：内容等比最近邻缩到 target_h，头顶留 margin_top，水平居中，底对齐。"""
    xs, ys = [], []
    for i in range(w * h):
        if px[i * 4 + 3]:
            xs.append(i % w); ys.append(i // w)
    if not xs:
        return w, h, px
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    cw, chh = x1 - x0 + 1, y1 - y0 + 1
    scale = target_h / chh
    nw, nh = max(1, round(cw * scale)), target_h
    crop = bytearray(cw * chh * 4)
    for y in range(chh):
        src = ((y0 + y) * w + x0) * 4
        crop[y * cw * 4:(y + 1) * cw * 4] = px[src:src + cw * 4]
    out = bytearray(w * h * 4)
    # §5.1：头顶留 10% 边距，半身像下缘贴画布底（腰处裁断），水平居中。
    ox, oy = (w - nw) // 2, max(0, h - nh)
    for ty in range(nh):
        sy = min(chh - 1, int(ty / scale))
        for tx in range(nw):
            sx = min(cw - 1, int(tx / scale))
            s = (sy * cw + sx) * 4
            d = ((oy + ty) * w + (ox + tx)) * 4
            out[d:d + 4] = crop[s:s + 4]
    return out


def cmd_portrait(src, dst, role=None):
    w, h, px = decode_png(src)
    print(f'输入 {src} {w}x{h}')
    print_metrics('  原图', metrics(w, h, px))
    removed = drop_background(w, h, px)
    print(f'  抠底移除 {removed} px（{removed / (w * h):.0%}）')
    ranked, body = rank_roles(w, h, px)
    if role is None:
        role = ranked[0][1]
        print('  未指定职业，按外套主色取最近：' + ' '.join(f'{r}({d:.0f}/{hl})' for d, r, hl in ranked[:4]))
    coat = CASTING[role][0]
    print(f'  绑定职业 {role}（发长 {CASTING[role][3]}，外套主色 #{coat[0]:02X}{coat[1]:02X}{coat[2]:02X}）'
          f'主体色 ' + ' '.join(f'#{c[0]:02X}{c[1]:02X}{c[2]:02X}' for c in body))
    px = refit(w, h, px, target_h=int(h * 0.90))
    drift, final_palette = snap_to_palette(w, h, px, role_palette(role))
    outlined = add_outline(w, h, px)
    print(f'  吸附调色板：{len(drift)} 种源色被改，最大色差 {max((d for _, _, d in drift), default=0):.1f}，'
          f'该角色最终 {len(final_palette)} 色')
    record_role_palette(role, final_palette)
    print(f'  补描边 {outlined} px')
    print_metrics('  成品', metrics(w, h, px))
    write_png_rgba(dst, w, h, px)
    print(f'写出 {dst}')


def cmd_probe(src):
    w, h, px = decode_png(src)
    print_metrics(src, metrics(w, h, px))


if __name__ == '__main__':
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    if sys.argv[1] == 'portrait':
        cmd_portrait(sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else None)
    elif sys.argv[1] == 'probe':
        cmd_probe(sys.argv[2])
    else:
        print('未知子命令', sys.argv[1])
        sys.exit(1)

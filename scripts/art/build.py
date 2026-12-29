"""Шаг 2: собирает растровые текстуры и коллажи из фотографий, газетной полосы и шума.

Запуск: python scripts/art/build.py <папка заготовок> <папка фото> <папка результата>
Нужны numpy, scipy, opencv-python-headless, pillow. Источники фото — в README.md рядом.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

RAW, PHOTOS, OUT = map(Path, sys.argv[1:4])
OUT.mkdir(parents=True, exist_ok=True)
rgb = lambda h: np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], float) / 255
PAPER, NEWS, WHITE = rgb("#efe5d0"), rgb("#e6d9bf"), rgb("#fbf7ee")
INK, RED, COFFEE = rgb("#21160e"), rgb("#a92d1b"), rgb("#6b3f1f")


def noise(h, w, power, seed, low=0.0):
    """Бесшовный шум со спектром 1/f^power, нормированный к нулевому среднему и единичному разбросу."""
    rng = np.random.default_rng(seed)
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.fftfreq(w)[None]
    f = np.hypot(fy, fx)
    f[0, 0] = 1
    amp = f ** (-power / 2) * (f >= low)
    amp[0, 0] = 0
    n = np.fft.ifft2(np.fft.fft2(rng.normal(size=(h, w))) * amp).real
    return n / n.std()


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def paper(h, w, color, seed, strength=1.0):
    """Бумага: крупные пятна, мелкое зерно, отдельные волокна."""
    rng = np.random.default_rng(seed)
    v = 0.012 * noise(h, w, 2.2, seed, 2 / max(h, w)) + 0.014 * noise(h, w, 0.6, seed + 1)
    fibers = np.zeros((h, w), np.float32)
    for _ in range(h * w // 2600):
        x, y, a, l = rng.integers(w), rng.integers(h), rng.uniform(0, np.pi), rng.uniform(4, 16)
        tone = float(rng.choice([-1, 1], p=[0.65, 0.35]))
        p, q = (int(x), int(y)), (int(x + l * np.cos(a)), int(y + l * np.sin(a)))
        for dx in (-w, 0, w):  # волокно на краю продолжается с другой стороны плитки
            for dy in (-h, 0, h):
                cv2.line(fibers, (p[0] + dx, p[1] + dy), (q[0] + dx, q[1] + dy), tone, 1, cv2.LINE_AA)
    v += 0.05 * gaussian_filter(fibers, 0.6, mode="wrap")
    return np.clip(color + (v * strength)[..., None] * np.array([1, 0.98, 0.9]), 0, 1)


def ink(gray, seed, wear=0.09):
    """Печать: краска чуть расплывается и местами не пропечатывается."""
    h, w = gray.shape
    g = gaussian_filter(gray, 0.7) + wear * 0.5 * noise(h, w, 1.0, seed)
    return smooth(0.62 - g, 0, 0.22) * (0.93 - wear * np.clip(noise(h, w, 1.6, seed + 7), 0, 3) * 0.6)


def halftone(gray, cell, angle):
    h, w = gray.shape
    y, x = np.mgrid[:h, :w]
    a = np.deg2rad(angle)
    u, v = (x * np.cos(a) + y * np.sin(a)) / cell, (-x * np.sin(a) + y * np.cos(a)) / cell
    screen = 0.5 + 0.25 * (np.cos(2 * np.pi * u) + np.cos(2 * np.pi * v))
    return smooth(screen - gray, -0.07, 0.07)


def levels(gray, low=2, high=98, gamma=1.0):
    a, b = np.percentile(gray, [low, high])
    return np.clip((gray - a) / (b - a), 0, 1) ** gamma


def over(base, color, alpha):
    return base * (1 - alpha[..., None]) + color * alpha[..., None]


def tear(h, w, margin, seed, rough=1.0, sides="tblr"):
    """Рваный край: (маска листа, маска печатного слоя). Между ними видна белая сердцевина бумаги."""
    y, x = np.mgrid[:h, :w].astype(float)
    d = np.full((h, w), 1e9)
    for side, dist in dict(t=y, b=h - 1 - y, l=x, r=w - 1 - x).items():
        if side in sides:
            d = np.minimum(d, dist)
    edge = d + rough * (margin * 0.28 * noise(h, w, 2.6, seed, 3 / max(h, w)) + 1.1 * noise(h, w, 1.2, seed + 1, 0.02))
    core = 2.5 + rough * margin * 0.22 * np.clip(noise(h, w, 2.4, seed + 2, 3 / max(h, w)) + 0.6, 0, 3)
    return smooth(edge, margin - 0.8, margin + 0.8), smooth(edge - core, margin - 1, margin + 1)


def cut(points, h, w):
    """Вырезано ножницами: ровный многоугольник без сердцевины."""
    m = np.zeros((h * 4, w * 4), np.uint8)
    cv2.fillPoly(m, [np.int32(np.array(points) * 4)], 255)
    return cv2.resize(m, (w, h), interpolation=cv2.INTER_AREA) / 255


def sheet(content, mask, printed=None):
    body = content if printed is None else WHITE * (1 - printed[..., None]) + content * printed[..., None]
    return np.dstack([body, mask])


def paste(canvas, item, cx, cy, angle=0.0, scale=1.0, shadow=0.42):
    """Кладёт вырезку на холст RGBA с мягкой тенью."""
    H, W = canvas.shape[:2]
    h, w = item.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, scale)
    m[:, 2] += [cx - w / 2, cy - h / 2]
    pre = np.dstack([item[..., :3] * item[..., 3:], item[..., 3]]).astype(np.float32)
    # При уменьшении сглаживаем заранее: иначе растр превращается в муар.
    if scale < 0.9:
        pre = cv2.GaussianBlur(pre, (0, 0), 0.45 / scale)
    warped = cv2.warpAffine(pre, m, (W, H), flags=cv2.INTER_CUBIC)
    a = np.clip(warped[..., 3], 0, 1)
    # Сдвиг вниз и вправо; то, что ушло за край, не должно вернуться с другой стороны.
    drop = lambda blur, dy, dx: np.pad(gaussian_filter(a, blur), ((dy, 0), (dx, 0)))[:H, :W]
    s = drop(9, 9, 4) * shadow + drop(2, 2, 1) * shadow * 0.6
    s = np.clip(s, 0, 0.75)
    base, alpha = canvas[..., :3] * canvas[..., 3:], canvas[..., 3]
    base, alpha = base * (1 - s[..., None]) + rgb("#160d06") * s[..., None], alpha + s * (1 - alpha)
    base = base * (1 - a[..., None]) + np.clip(warped[..., :3], 0, 1)
    alpha = alpha * (1 - a) + a
    return np.dstack([base / np.maximum(alpha, 1e-4)[..., None], alpha])


def ring(size, seed, radius=0.4, gap=True):
    """След от чашки: тёмная высохшая кромка, бледная середина, неровная толщина. Возвращает прозрачность."""
    y, x = np.mgrid[:size, :size] / size - 0.5
    angle, r = np.arctan2(y, x), np.hypot(x, y)
    wobble = 0.006 * noise(size, size, 4.2, seed, 2 / size)
    rng = np.random.default_rng(seed)
    p = rng.uniform(0, 6.28, 3)
    thick = 0.012 + 0.009 * np.sin(angle + p[0]) + 0.006 * np.sin(2 * angle + p[1])
    thick = np.clip(thick, 0.003, 1)
    d = r - radius + wobble
    band = smooth(thick - np.abs(d), -0.004, 0.004)
    rims = np.exp(-(((np.abs(d) - thick) / 0.0035) ** 2))
    fade = np.clip(0.75 + 0.45 * np.sin(angle + p[2]), 0.12 if gap else 0.4, 1)
    inner = 0.10 * smooth(-d, 0, 0.01) * np.clip(0.6 + 0.4 * noise(size, size, 3, seed + 3, 2 / size), 0, 1)
    a = (0.42 * band + 0.5 * rims) * fade * np.clip(1 + 0.25 * noise(size, size, 1.6, seed + 4), 0.4, 1.5) + inner
    for _ in range(14):  # брызги
        t, q, s = rng.uniform(0, 6.28), radius + abs(rng.normal(0, 0.05)) + 0.02, rng.uniform(0.002, 0.009)
        e = np.hypot(x - q * np.cos(t), y - q * np.sin(t)) + 0.002 * wobble / 0.006
        a += 0.35 * smooth(s - e, -0.002, 0.002) + 0.3 * np.exp(-(((e - s) / 0.002) ** 2))
    return np.clip(a, 0, 0.85) * smooth(0.5 - r, 0, 0.02)


def spill(size, seed):
    """Маленькую чашку поставили дважды и пролили: два сцепленных разорванных следа, лужица и дорожка капель."""
    rng = np.random.default_rng(seed)
    out = np.zeros((size, size))
    for k, top, left, s, r in ((0.60, 0.03, 0.05, 41, 0.42), (0.56, 0.30, 0.25, 58, 0.43)):
        a, y, x = ring(int(size * k), s, r), int(size * top), int(size * left)
        spot = out[y : y + a.shape[0], x : x + a.shape[1]]
        spot[:] = 1 - (1 - spot) * (1 - a)
    y, x = np.mgrid[:size, :size] / size
    rough = 0.004 * noise(size, size, 4, seed + 1, 2 / size)
    blot = np.clip(1 + 0.35 * noise(size, size, 3, seed + 2, 2 / size), 0.2, 1.8)

    def puddle(cy, cx, radius, stretch=1.0, turn=0.0):
        """Высохшая капля: тёмный край, светлая середина, неровный контур."""
        nonlocal out
        u = (x - cx) * np.cos(turn) + (y - cy) * np.sin(turn)
        v = -(x - cx) * np.sin(turn) + (y - cy) * np.cos(turn)
        t, p = np.arctan2(v, u), rng.uniform(0, 6.28, 2)
        edge = radius * (1 + 0.07 * np.sin(2 * t + p[0]) + 0.05 * np.sin(3 * t + p[1]))
        d = np.hypot(u / stretch, v) - edge + rough * min(1, radius / 0.04)
        a = (0.11 + 0.10 * np.exp(-np.abs(d) / 0.02)) * smooth(-d, -0.002, 0.004) * blot + 0.42 * np.exp(-((d / 0.003) ** 2))
        out = 1 - (1 - out) * (1 - a)

    puddle(0.80, 0.30, 0.062, 1.35, -0.5)
    for i in range(9):  # брызги летят от лужицы вверх и вправо, мельчая
        k = (i + 1) / 9
        puddle(0.80 - 0.02 * i + rng.normal(0, 0.018), 0.44 + 0.055 * i, 0.017 * (1.15 - k), 1.5, -0.35)
    for _ in range(12):
        puddle(rng.uniform(0.06, 0.94), rng.uniform(0.06, 0.94), rng.uniform(0.0015, 0.005))
    return np.clip(out, 0, 0.85)


def save(name, arr, quality=82, **options):
    data = (np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
    image = Image.fromarray(data)
    if options.get("width"):
        w = options["width"]
        image = image.resize((w, round(image.height * w / image.width)), Image.LANCZOS)
    path = OUT / name
    image.save(path, **({"quality": quality, "method": 6} if path.suffix == ".webp" else {"optimize": True}))
    print(f"{name:22} {image.size} {path.stat().st_size // 1024} КБ")


def load(path, scale=1.0):
    im = cv2.imread(str(path), cv2.IMREAD_COLOR)[..., ::-1]
    if scale != 1:
        im = cv2.resize(im, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    return np.clip(im / 255, 0, 1)


def luma(im):
    return im @ np.array([0.3, 0.59, 0.11])


# --- Бумага ------------------------------------------------------------------
save("paper.webp", paper(512, 512, PAPER, 1), 90)
save("paper-dark.webp", paper(512, 512, rgb("#1d140d"), 5, 0.75), 90)

# --- Вырезки -----------------------------------------------------------------
news_gray = luma(load(RAW / "news.png"))
nh, nw = news_gray.shape
yy, xx = np.mgrid[:nh, :nw].astype(float)
# Лист чуть повело: строки не идеально ровные.
warp = 4.0 * gaussian_filter(noise(nh, nw, 4.5, 11), 40, mode="wrap")
news_gray = map_coordinates(news_gray, [yy + warp, xx + warp[::-1]], order=1, mode="nearest")
news = over(paper(nh, nw, NEWS, 12, 1.5), INK, ink(news_gray, 13))
fold = np.exp(-(((yy - nh * 0.52) / 5) ** 2)) * 0.10 - np.exp(-(((yy - nh * 0.52 - 9) / 6) ** 2)) * 0.06
news = np.clip(news - fold[..., None], 0, 1)


def scrap(y0, y1, x0, x1, seed, margin=16):
    part = news[y0:y1, x0:x1]
    return sheet(part, *tear(*part.shape[:2], margin, seed))


def cutout(gray, points, cell, angle, seed, spots=(), border=7):
    """Фотография, отпечатанная в газете и вырезанная ножницами с белым кантом."""
    h, w = gray.shape
    base = paper(h, w, NEWS, seed, 1.4)
    for spot, color in spots:  # вторая краска легла со сдвигом, как в дешёвой печати
        base = over(base, color, np.roll(spot, (3, -4), (0, 1)) * 0.92)
    base = over(base, INK, halftone(gray, cell, angle) * 0.95)
    shape = cut(points, h, w)
    grown = smooth(gaussian_filter(cv2.dilate(shape, np.ones((border * 2 + 1,) * 2)), 1.2), 0.35, 0.65)
    return np.dstack([WHITE * (1 - shape[..., None]) + base * shape[..., None], grown])


K = 2.0
im = load(PHOTOS / "coffee.png", K)
g = levels(luma(im), 1, 99, 0.85)
red = np.clip((im[..., 0] - im[..., 1:].max(-1)) * 1.9, 0, 1)
t = np.linspace(0, 2 * np.pi, 40, endpoint=False)
saucer = np.c_[279 + 203 * np.cos(t), 204 + 184 * np.sin(t)]
handle = np.array([[370, 92], [396, 60], [416, 60], [432, 74], [424, 104], [404, 160]])
rim = np.c_[291 + 121 * np.cos(t), 112 + 97 * np.sin(t)]
hull = cv2.convexHull(np.float32(np.r_[saucer, handle, rim]))[:, 0]
glaze = smooth(red, 0.25, 0.5) * smooth(0.42 - im[..., 1], 0, 0.12)  # глазурь красная, а сам кофе — нет
gy, gx = np.mgrid[: g.shape[0], : g.shape[1]] / K
glaze *= np.hypot((gx - 291) / 104, (gy - 114) / 82) > 1
crema = smooth(red, 0.12, 0.3) * (1 - glaze)
cup = cutout(np.clip(g + glaze * 0.32, 0, 1), hull * K, 7.5, 45, 21, spots=[(crema, rgb("#b5773a")), (glaze, RED)])

im = load(PHOTOS / "cat.jpg", 1.15)
# Голова целиком: по кончикам ушей, щекам и подбородку.
cat_points = np.array([
    [206, 86], [246, 100], [292, 150], [336, 208], [360, 238], [410, 230], [480, 238], [560, 238], [604, 234],
    [650, 174], [698, 133], [738, 117], [768, 130], [787, 185], [790, 250], [783, 330], [773, 400], [770, 450],
    [752, 530], [736, 600], [713, 680], [678, 750], [630, 813], [566, 864], [500, 892], [440, 900], [380, 888],
    [312, 850], [252, 795], [208, 725], [184, 650], [176, 580], [171, 500], [164, 410], [163, 340], [157, 290],
    [160, 215], [166, 150], [182, 106],
]) * 1.15
gy, gx = np.mgrid[: im.shape[0], : im.shape[1]] / 1.15
eyes = np.maximum(*(1 - np.hypot((gx - x) / 46, (gy - y) / 32) for x, y in [(335, 558), (577, 572)]))
iris = smooth(eyes, 0.05, 0.3) * smooth(im[..., 1] - im[..., 2], 0.06, 0.16) * smooth(luma(im), 0.2, 0.35)
cat = cutout(levels(luma(im), 1, 99, 0.95), cat_points, 7.5, 45, 31, spots=[(iris, rgb("#c98a2b"))])
cat = cat[int(76 * 1.15) : int(912 * 1.15), int(145 * 1.15) : int(802 * 1.15)]

# Второй кот спит дугой, как месяц. Рыжее брюхо — второй краской.
im = load(PHOTOS / "cat-asleep.jpg", 1.5)
asleep_points = np.array([
    [177, 130], [178, 151], [198, 174], [196, 195], [177, 226], [142, 250], [195, 257], [208, 270], [209, 281],
    [226, 292], [286, 295], [290, 311], [234, 366], [220, 386], [198, 405], [166, 427], [161, 441], [163, 455],
    [176, 464], [206, 461], [229, 435], [241, 435], [256, 446], [281, 439], [287, 434], [294, 396], [318, 365],
    [366, 363], [377, 355], [400, 351], [420, 358], [459, 360], [488, 373], [504, 374], [521, 397], [540, 398],
    [558, 414], [589, 420], [616, 442], [631, 445], [657, 475], [685, 491], [697, 507], [715, 532], [712, 546],
    [700, 558], [674, 609], [672, 628], [678, 642], [694, 646], [714, 641], [718, 618], [743, 589], [801, 596],
    [843, 578], [849, 583], [853, 687], [872, 695], [898, 690], [902, 681], [899, 597], [886, 516], [882, 383],
    [847, 304], [789, 271], [757, 234], [708, 208], [671, 178], [638, 158], [563, 138], [368, 135], [241, 145],
    [205, 132],
]) * 1.5
ginger = smooth(im[..., 0] - im[..., 2], 0.24, 0.5) * smooth(luma(im), 0.22, 0.45) * 0.8
asleep = cutout(levels(luma(im), 1, 97, 0.8), asleep_points, 7.5, 45, 33, spots=[(ginger, rgb("#d08a4a"))])

im = load(PHOTOS / "rocket.jpg", K)[: 820]
rocket_points = np.array([[312, 128], [321, 122], [331, 128], [338, 175], [340, 290], [344, 340], [360, 352], [362, 408], [284, 408], [284, 356], [302, 340], [304, 180]])
rocket_gray = np.clip(levels(luma(im), 5, 99.7, 0.55), 0, 1)
rocket = cutout(rocket_gray, rocket_points * K, 6, 45, 41)
r = rocket[200:, 520:780]

# Круглый «иллюминатор» с далёкими галактиками на месте луны.
im = luma(load(PHOTOS / "hubble_deep_field.jpg", 1.0))[:860, 70:930]
side = im.shape[0]
stars = np.clip(levels(im, 4, 99.2, 0.6) * 1.15 + 0.06, 0, 1)
moon = cutout(stars, np.c_[0.5 + 0.44 * np.cos(t), 0.5 + 0.44 * np.sin(t)] * side, 7.5, 45, 51)

lying = paste(np.zeros((1300, 1700, 4)), asleep, 850, 650, 17, 1.0, 0)
ys, xs = np.where(lying[..., 3] > 0.05)
save("cat.webp", lying[ys.min() : ys.max(), xs.min() : xs.max()], 80, width=640)

stain_a, stain_b, stain_c = ring(1000, 3, 0.37), ring(1000, 8, 0.34), ring(1000, 15, 0.40, gap=False)
stain = lambda a: np.dstack([np.broadcast_to(COFFEE, (*a.shape, 3)), a])
save("ring.webp", stain(stain_a), 70, width=640)
save("spill.webp", stain(spill(1000, 27)), 70, width=640)


def block(h, w, color, seed, margin=14):
    return sheet(paper(h, w, color, seed, 1.6), *tear(h, w, margin, seed))


# --- Коллажи -----------------------------------------------------------------
def collage(h, w):
    return np.zeros((h, w, 4))


# Главный: шапка «Главной» и пустые состояния. Прозрачный фон — ложится на любую тему.
c = collage(1000, 1500)
c = paste(c, scrap(0, 780, 0, 1500, 61), 830, 375, -4, 0.82)
c = paste(c, block(420, 620, RED, 62), 1130, 560, 7)
c = paste(c, moon, 1130, 330, 12, 0.56)
c = paste(c, scrap(1060, 1660, 20, 780, 63), 470, 640, 5, 0.86)
c = paste(c, r, 860, 500, -13, 1.02)
c = paste(c, cat, 325, 375, 6, 0.68)
c = paste(c, cup, 930, 700, -4, 0.66)
c = paste(c, stain(stain_a), 560, 760, 0, 0.42, 0)
c = paste(c, block(66, 300, rgb("#cbb78e"), 64, 6), 1230, 860, -8)
save("collage.webp", c, 80)

# Вертикальный: вход и регистрация.
c = np.dstack([paper(1500, 1100, rgb("#8d6a45"), 71, 1.8), np.ones((1500, 1100))])
c = paste(c, scrap(0, 1500, 0, 1100, 72, 22), 520, 520, 6, 1.0)
c = paste(c, scrap(800, 1660, 0, 1300, 73, 20), 720, 1180, -7, 0.95)
c = paste(c, block(560, 760, RED, 74), 700, 760, 5)
c = paste(c, moon, 830, 420, 0, 0.72)
c = paste(c, r, 640, 590, 9, 1.35)
c = paste(c, cat, 345, 790, -7, 0.78)
c = paste(c, cup, 745, 1190, 6, 0.86)
c = paste(c, stain(stain_b), 250, 260, 0, 0.62, 0)
c = paste(c, stain(stain_c), 1010, 1000, 0, 0.5, 0)
save("poster.webp", c[..., :3], 76)

# --- Логотип: буквы из разных газет -------------------------------------------
STYLES = [  # фон, краска, наклон, сдвиг по высоте, масштаб
    (NEWS, INK, -4, 0, 1.1), (RED, WHITE, 5, 30, 0.79), (INK, WHITE, 3, -6, 1.1), (WHITE, INK, -6, 32, 0.79),
    (rgb("#c9ad7c"), INK, 4, 22, 0.84), (NEWS, RED, -3, 10, 0.93), (INK, NEWS, 7, 36, 0.74),
]
tiles, rng = [], np.random.default_rng(81)
for i, (ground, color, tilt, dy, scale) in enumerate(STYLES):
    gray = luma(load(RAW / f"letter-{i}.png"))
    ys, xs = np.where(gray < 0.5)
    pad = 34
    gray = np.pad(gray, 60, constant_values=1.0)[ys.min() + 60 - pad : ys.max() + 60 + pad, xs.min() + 60 - pad : xs.max() + 60 + pad]
    h, w = gray.shape
    face = over(paper(h, w, ground, 90 + i, 1.6), color, ink(gray, 100 + i, 0.05))
    if i % 2:  # половина букв вырезана, половина вырвана
        j = lambda: rng.uniform(2, 13)
        mask = cut([[j(), j()], [w - j(), j()], [w - j(), h - j()], [j(), h - j()]], h, w)
        tiles.append((np.dstack([face, mask]), tilt, dy, scale))
    else:
        tiles.append((sheet(face, *tear(h, w, 8, 110 + i, 0.8)), tilt, dy, scale))
width = round(sum(t[0].shape[1] * t[3] for t in tiles) * 0.93) + 60
c, x = collage(500, width), 26.0
for item, tilt, dy, scale in tiles:
    half = item.shape[1] * scale / 2
    c = paste(c, item, x + half, 245 + dy, tilt, scale, 0.36)
    x += half * 2 * 0.93
ys, xs = np.where(c[..., 3] > 0.05)
logo = c[ys.min() : ys.max(), xs.min() : xs.max()]
save("logo.webp", logo, 86, width=720)
# Иконка вкладки: те же «M» и «e» крупно, внахлёст, чтобы читались и в 16 px.
big, small = tiles[0][0], tiles[1][0]
icon = paste(collage(400, 400), big, 150, 180, -4, 312 / big.shape[0], 0.3)
icon = paste(icon, small, 276, 262, 5, 236 / small.shape[0], 0.4)
save("../../../public/favicon.png", icon, width=128)


# Иконки приложения. Обычная — вырезка без фона; остальные — на листе крафта во весь кадр:
# iPhone и Android сами скругляют края, поэтому буквы держатся в середине.
def me(size, ground=None, zoom=1.0):
    k = size / 400 * zoom
    at = lambda x, y: (size / 2 + (x - 204) * k, size / 2 + (y - 199) * k)
    c = collage(size, size) if ground is None else np.dstack([paper(size, size, ground, 191, 1.4), np.ones((size, size))])
    c = paste(c, big, *at(150, 180), -4, 312 / big.shape[0] * k, 0.4)
    return paste(c, small, *at(276, 262), 5, 236 / small.shape[0] * k, 0.45)


save("../../../public/icon-512.png", me(512, None, 0.96), width=512)
save("../../../public/icon-192.png", me(512, None, 0.96), width=192)
save("../../../public/icon-maskable.png", me(512, rgb("#c9ad7c"), 0.62), width=512)
save("../../../public/apple-touch-icon.png", me(512, rgb("#c9ad7c"), 0.84)[..., :3], width=180)

# --- Детали интерфейса --------------------------------------------------------
# Рамка-вырезка для border-image: лист 480×480, край 24 px.
for name, color, seed in [("scrap.webp", rgb("#f8f1e1"), 121), ("scrap-dark.webp", rgb("#2c2016"), 122)]:
    lh = lw = 480
    mask, printed = tear(lh, lw, 9, seed, 0.75)
    face = paper(lh, lw, color, seed, 1.0 if name == "scrap.webp" else 0.7)
    fiber = WHITE if name == "scrap.webp" else rgb("#6a5440")
    save(name, np.dstack([np.broadcast_to(fiber, face.shape) * (1 - printed[..., None]) + face * printed[..., None], mask]), 80)

# Бланки для border-image: клочок бумаги с типографской рамкой. Поле 44 px = 88 px картинки, край 24 px.
# field — поля ввода, tag — списки и переключатели, tag-on — выбранное и ошибка,
# field-on — бланк в работе: рамку обвели красным карандашом.
def slip(face_color, line_color, seed, wear=0.5, width=1.5, sway=0.9, inset=9):
    h, w = 88, 640
    y, x = np.mgrid[:h, :w].astype(float)
    mask, printed = tear(h, w, 4, seed, 0.6)
    face = paper(h, w, face_color, seed, 1.1)
    # Линейки набора: чуть кривые, разной толщины, на углах не сходятся, краска местами легла бледнее.
    line = np.zeros((h, w))
    rng = np.random.default_rng(seed)
    for along, across, size, length in [(x, y, h, w), (x, h - 1 - y, h, w), (y, x, w, h), (y, w - 1 - x, w, h)]:
        bend = sway * noise(1, length, 3.0, int(rng.integers(1 << 30)))[0][along.astype(int)]
        thick = width + 0.35 * noise(1, length, 1.6, int(rng.integers(1 << 30)))[0][along.astype(int)]
        inside = smooth(along, 5, 7) * smooth(length - 1 - along, 5, 7)
        line = np.maximum(line, smooth(thick - np.abs(across - inset - bend), -0.7, 0.7) * inside)
    line *= np.clip(1 - 0.2 * wear * np.clip(noise(h, w, 1.5, seed + 5), 0, 3), 0.45, 1)
    face = over(face, line_color, line)
    edge = WHITE if face_color.mean() > 0.5 else np.clip(face_color * 1.9 + 0.08, 0, 1)
    return np.dstack([np.broadcast_to(edge, face.shape) * (1 - printed[..., None]) + face * printed[..., None], mask])


for name, face, line, seed in [
    ("field.webp", "#fbf5e7", "#4a3524", 171), ("field-dark.webp", "#2c2016", "#c6b193", 171),
    ("tag.webp", "#e0cca4", "#4a3524", 172), ("tag-dark.webp", "#463424", "#c6b193", 172),
    ("tag-on.webp", "#f3d6c3", "#a12a18", 173), ("tag-on-dark.webp", "#4d271b", "#f0896b", 173),
]:
    save(name, slip(rgb(face), rgb(line), seed), 84)
for name, face, line in [("field-on.webp", "#fffaf0", "#a12a18"), ("field-on-dark.webp", "#35271b", "#f0896b")]:
    save(name, slip(rgb(face), rgb(line), 174, 1.6, 3.1, 1.5, 11), 84)

# Купон «вырезать здесь» для border-image: пунктир по 40 px, углы 40 px, стороны повторяются.
def coupon(line_color, seed):
    n, dash, inset = 240, 40, 14
    y, x = np.mgrid[:n, :n].astype(float)
    out = np.zeros((n, n))
    for along, across in [(x, y), (x, n - 1 - y), (y, x), (y, n - 1 - x)]:
        phase = np.abs((along - dash / 2) % dash - dash / 2)  # 0 — середина просвета
        ink = smooth(phase, 7, 9) * smooth(along, inset - 2, inset) * smooth(n - 1 - along, inset - 2, inset)
        out = np.maximum(out, smooth(2.6 + 0.5 * noise(n, n, 1.6, seed) - np.abs(across - inset), -0.7, 0.7) * ink)
    out *= np.clip(1 - 0.18 * np.clip(noise(n, n, 1.4, seed + 1), 0, 3), 0.45, 1)
    return np.dstack([np.broadcast_to(line_color, (n, n, 3)), out])


save("coupon.webp", coupon(rgb("#4a3524"), 181), 84)
save("coupon-dark.webp", coupon(rgb("#c6b193"), 181), 84)

# Маска рваной полосы (низ шапки, край кнопок): белое — видно.
h, w = 64, 1600
edge = 30 + 7 * noise(1, w, 2.4, 131)[0] + 1.6 * noise(1, w, 0.9, 132)[0]
y = np.mgrid[:h, :w][0]
mask = smooth(edge[None] - y, -0.8, 0.8)
save("torn-edge.webp", np.dstack([np.ones((h, w, 3)), mask]), 90)
# Полоска под кнопкой: рваные концы и середина, которая повторяется. Ширина у кнопок любая,
# поэтому картинка не тянется, а собирается из трёх кусков в родном размере (44 px высоты = 88 px).
h, w, end = 88, 640, 32
body = tear(h, w, 4, 141, 0.6, "tb")[0]  # шум периодический, стык не виден
ends = tear(h, w, 9, 142, 0.9, "lr")[0]
for name, mask in [
    ("strip.webp", body),
    ("strip-left.webp", body[:, -end:] * ends[:, :end]),
    ("strip-right.webp", body[:, :end] * ends[:, -end:]),
]:
    save(name, np.dstack([np.ones((*mask.shape, 3)), mask]), 90)
# Клочок для квадратных и высоких кнопок: полоску на них растянуло бы по вертикали.
h = w = 320
mask = tear(h, w, 9, 143, 0.75)[0]
save("chip.webp", np.dstack([np.ones((h, w, 3)), mask]), 90)
# Лист альбома под снимками коллекции: сразу в пропорции карточки 5:2, чтобы клочок не тянуть.
h, w = 384, 960
mask = tear(h, w, 10, 144, 0.85)[0]
save("sheet.webp", np.dstack([np.ones((h, w, 3)), mask]), 90)
# Черта карандашом на полях: два прохода, нажим гуляет, грифель крошится о бумагу.
h, w = 560, 48
y, x = np.mgrid[:h, :w].astype(float)
stroke = np.zeros((h, w))
for x0, top, end, half, seed in [(19, 6, h - 34, 5.0, 181), (28, 30, h - 6, 4.2, 182)]:
    way = x0 + 3.6 * noise(1, h, 3.2, seed)[0] + np.linspace(3, -3, h)
    press = half + 1.1 * noise(1, h, 1.8, seed + 5)[0]
    ends = smooth(y, top, top + 14) * smooth(end - y, 0, 14)
    stroke = np.maximum(stroke, smooth(press[:, None] * ends - np.abs(x - way[:, None]), -1.2, 1.2) * smooth(ends, 0, 0.2))
stroke *= np.clip(0.95 - 0.34 * np.clip(noise(h, w, 0.5, 183), 0, 3), 0.2, 1)
save("stroke.webp", np.dstack([np.ones((h, w, 3)), stroke]), 90)
# Полоса для столбцов графика и линеек: краска легла неровно.
h, w = 256, 256
save("ink.webp", np.dstack([np.ones((h, w, 3)), np.clip(0.95 - 0.10 * np.clip(noise(h, w, 1.5, 151), -0.5, 3) - 0.10 * np.clip(noise(h, w, 0.4, 152) - 1.2, 0, 3), 0.45, 1)]), 80)

# --- Иконки: оттиск резинового штампа -----------------------------------------
gray = luma(load(RAW / "icons.png"))
h, w = gray.shape
body = gaussian_filter(gray, 1.6) + 0.10 * noise(h, w, 1.7, 161, 0.004)
alpha = smooth(0.58 - body, 0, 0.16) * np.clip(1 - 0.16 * np.clip(noise(h, w, 1.4, 162) - 0.6, 0, 3), 0.55, 1)
names = json.loads((Path(__file__).parent / "icons.json").read_text())
save("icons.webp", np.dstack([np.ones((h, w, 3)), alpha]), 88, width=96 * len(names))

# --- Значки-вырезки: предметы из фотографий, контуры в objects.json -----------
OBJECTS = json.loads((Path(__file__).parent / "objects.json").read_text())
SAFFRON, SIDE = rgb("#d99a3d"), 380


def thing(name, color=RED, gamma=1.0, low=0.18, screen=None, lift=0.4, warm=False):
    """Предмет, пропечатанный точками; цветные места — второй краской. screen(gray, spot) рисует поверх снимка."""
    pts = np.array(OBJECTS[name]["points"], float)
    (x0, y0), (x1, y1) = pts.min(0) - 30, pts.max(0) + 30
    k = SIDE / max(x1 - x0, y1 - y0)
    im = np.pad(load(PHOTOS / "icons" / f"{name}.jpg"), ((60, 60), (60, 60), (0, 0)), mode="edge")
    im = im[int(y0) + 60 : int(y1) + 60, int(x0) + 60 : int(x1) + 60]
    im = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    gray = levels(luma(im), 1, 99, gamma)
    # warm: снимок сам желтоват, красное ищем по разнице красного и зелёного.
    vivid = im[..., 0] - im[..., 1] if warm else im.max(-1) - im.min(-1)
    spot = smooth(vivid, low, low + 0.2) * smooth(luma(im), 0.1, 0.25)
    gray = gray + (1 - gray) * lift * spot  # иначе чёрная краска забивает цветную
    if screen:
        gray, spot = screen(gray, spot, lambda p: (np.array(p, float) - [x0, y0]) * k)
    return cutout(gray, (pts - [x0, y0]) * k, 7, 45, 200 + len(name), spots=[(spot, color)], border=8)


def static(gray, spot, at):
    inside = cut(at([[131, 128], [901, 111], [889, 704], [123, 691]]), *gray.shape)
    return gray * (1 - inside) + (0.72 + 0.25 * noise(*gray.shape, 0.3, 211)).clip(0, 1) * inside, spot * (1 - inside)


def cartoon(gray, spot, at):
    """Тот же телевизор, а в нём панда на красном фоне."""
    quad = at([[131, 128], [901, 111], [889, 704], [123, 691]])
    inside = cut(quad, *gray.shape)
    im = load(PHOTOS / "icons" / "panda.jpg")
    face = cut(OBJECTS["panda"]["points"], *im.shape[:2])
    size = int(np.ptp(quad[:, 0]) * 0.98)
    px, py = int(quad[:, 0].mean() - size / 2), int(quad[:, 1].min()) + 6
    head = lambda a: cv2.resize(a[20:640, 215:835].astype(np.float32), (size, size), interpolation=cv2.INTER_AREA)
    tone, mask = np.ones(gray.shape), np.zeros(gray.shape)
    end = min(gray.shape[0], py + size)
    tone[py:end, px : px + size] = head(levels(luma(im), 1, 99, 0.9))[: end - py]
    mask[py:end, px : px + size] = head(face)[: end - py]
    tone = tone * mask + 0.97 * (1 - mask)
    return gray * (1 - inside) + tone * inside, spot * (1 - inside) + (1 - mask) * inside


def brass(gray, spot, at):
    """Чёрный ролик красим под латунь, стальную втулку оставляем бумажной: издали она читается как отверстие."""
    (cx, cy), (edge, _) = at([[713, 256], [801, 256]])
    y, x = np.mgrid[: gray.shape[0], : gray.shape[1]]
    body = smooth(np.hypot(x - cx, y - cy), edge - cx - 3, edge - cx + 3)
    return np.clip(gray + 0.42 * body, 0, 1), body


def manga():
    """Разворот манги: косые кадры из наших же снимков и линии скорости."""
    h, w = 300, SIDE
    y, x = np.mgrid[:h, :w].astype(float)
    tone, spot = np.ones((h, w)), np.zeros((h, w))
    cat_eye = levels(luma(load(PHOTOS / "cat.jpg")), 1, 99, 0.9)[470:690, 210:700]
    stars = levels(luma(load(PHOTOS / "hubble_deep_field.jpg")), 2, 99.5, 0.8)[100:500, 100:500]
    burst = 0.5 + 0.5 * np.sign(np.sin(np.arctan2(y - 215, x - 90) * 26 + 1.5 * noise(h, w, 2.5, 221)))
    burst = np.maximum(burst, smooth(48 - np.hypot(x - 90, (y - 215) * 1.2), -3, 3))
    fit = lambda a, bw, bh: cv2.resize(a.astype(np.float32), (bw, bh), interpolation=cv2.INTER_AREA)
    for quad, art, red in [
        ([[22, 24], [178, 24], [178, 108], [22, 142]], fit(cat_eye, 160, 122), 0),
        ([[22, 156], [178, 122], [178, 276], [22, 276]], burst[120:280, 20:182], 1),
        ([[202, 24], [358, 24], [358, 170], [202, 128]], fit(stars, 160, 150), 0),
        ([[202, 142], [358, 184], [358, 276], [202, 276]], np.full((140, 160), 0.93), 1),
    ]:
        x0, y0 = np.min(quad, 0)
        layer = np.ones((h, w))
        ah, aw = min(art.shape[0], h - y0), min(art.shape[1], w - x0)
        layer[y0 : y0 + ah, x0 : x0 + aw] = art[:ah, :aw]
        area, frame = cut(np.array(quad, float), h, w), cut(np.array(quad, float) + [[-4, -4], [4, -4], [4, 4], [-4, 4]], h, w)
        tone = tone * (1 - frame) + layer * area
        spot = np.maximum(spot, red * area)
    tone *= 1 - 0.75 * np.exp(-np.abs(x - w / 2) / 5)
    page = [[8, 14], [90, 6], [w / 2, 16], [w - 90, 6], [w - 8, 14], [w - 8, h - 10], [w - 90, h - 18], [w / 2, h - 6], [90, h - 18], [8, h - 10]]
    pad = lambda a, v: np.pad(a, 14, constant_values=v)
    return cutout(pad(tone, 1.0), np.array(page, float) + 14, 6, 45, 231, spots=[(pad(spot, 0.0), RED)], border=8)


def group(*items):
    c = collage(560, 640)
    for item, x, y, tilt, scale in items:
        c = paste(c, item, x, y, tilt, scale, 0.4)
    return c


ICONS = {
    "popcorn": thing("popcorn", RED, 0.45, 0.3, lift=0.75, warm=True),
    "tv": thing("tv", screen=static, gamma=0.8),
    "lantern": thing("lantern", RED, 0.8, 0.3, lift=0.5),
    "panda": thing("panda", RED, 0.7, 0.3, lift=0.6),
    "panda-tv": thing("tv", RED, 0.8, screen=cartoon),
    "gamepad": thing("gamepad", RED, 0.6, 0.12),
    "tome": thing("tome", RED, 0.7, 0.2, lift=0.6),
    "manga": manga(),
    "house": thing("house", SAFFRON, 0.75, 0.2),
    "books": group(
        (thing("book-c", SAFFRON, 0.6, 0.06, lift=0.6), 235, 300, 11, 1.0),
        (thing("book-a", INK, 0.7, 2.0), 385, 305, -12, 1.0),
        (thing("book-b", RED, 0.55, 0.05, lift=0.6), 305, 285, 2, 1.12),
    ),
    "suitcase": thing("suitcase", RED, 0.7, 0.14, lift=0.6),
    "scale": thing("scale", RED, 0.85, 0.3),
    # Контур крупнее настоящего: восемь зубьев вырезаны ножницами внутри снимка, мелкие в 32 px сливались.
    "gear": thing("gear", SAFFRON, 0.6, screen=brass),
    # «Любая категория»: всё сразу, одной кучкой.
    "heap": group(
        (thing("popcorn", RED, 0.45, 0.3, lift=0.75, warm=True), 215, 215, -10, 0.86),
        (thing("tome", RED, 0.7, 0.2, lift=0.6), 425, 270, 14, 0.8),
        (thing("gamepad", RED, 0.6, 0.12), 320, 420, -6, 0.86),
    ),
}
CELL = 200
strip = np.zeros((CELL, CELL * len(ICONS), 4))
for i, item in enumerate(ICONS.values()):
    ys, xs = np.where(item[..., 3] > 0.05)
    item = item[ys.min() : ys.max(), xs.min() : xs.max()]
    k = (CELL - 12) / max(item.shape[:2])
    strip[:, i * CELL : (i + 1) * CELL] = paste(collage(CELL, CELL), item, CELL / 2, CELL / 2, 0, k, 0.0)
save("cutouts.webp", strip, 86)
(Path(__file__).parent / "cutouts.json").write_text(json.dumps(list(ICONS), indent=2) + "\n")

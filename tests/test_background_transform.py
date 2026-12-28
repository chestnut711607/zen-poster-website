from pathlib import Path
from background_mask import template_background

def window_for(cfg):
    return template_background(cfg, Path(__file__).resolve().parents[1])[1]

import io

from PIL import Image

from poster import render_background


def source():
    image = Image.new('RGB', (100, 100), 'red')
    image.paste('blue', (50, 0, 100, 100))
    buffer = io.BytesIO()
    image.save(buffer, 'PNG')
    return buffer


def test_background_pan_and_default_reset():
    image = source()
    default = render_background(image, size=(100, 100))
    moved = render_background(image, {'x': 25}, size=(100, 100))
    assert default.getpixel((60, 50)) == (0, 0, 255, 255)
    assert moved.getpixel((60, 50)) == (255, 0, 0, 255)
    assert moved.getpixel((0, 50)) == (255, 255, 255, 255)
    assert render_background(image, size=(100, 100)).tobytes() == default.tobytes()


def test_background_scales_about_center_without_changing_export_size():
    small = render_background(source(), {'scale': .5}, size=(100, 100))
    assert small.size == (100, 100)
    assert small.getpixel((10, 50)) == (255, 255, 255, 255)
    assert small.getpixel((30, 50)) == (255, 0, 0, 255)
    assert small.getpixel((60, 50)) == (0, 0, 255, 255)


def test_photo_windows_cover_visible_area_at_extreme_zoom_and_pan():
    from config import TEMPLATE_MASTER_CONFIG
    from poster import constrain_background
    for number in (5, 7, 8, 9):
        window = window_for(TEMPLATE_MASTER_CONFIG[f'文案主导型B{number}'])
        for image_size in ((100, 300), (300, 100), (100, 100)):
            for x, y in ((-10000, -10000), (10000, 10000)):
                t = constrain_background({'scale': .01, 'x': x, 'y': y}, image_size, window)
                base = max(1080 / image_size[0], 1920 / image_size[1])
                w, h = (v * base * t['scale'] for v in image_size)
                left, top = (1080 - w) / 2 + t['x'], (1920 - h) / 2 + t['y']
                assert left <= window['x'] + 1e-6
                assert top <= window['y'] + 1e-6
                assert left + w >= window['x'] + window['width'] - 1e-6
                assert top + h >= window['y'] + window['height'] - 1e-6
                assert t['scale'] >= 1 if number == 5 else t['scale'] <= 1
                assert constrain_background(t, image_size, window) == t


def test_first_window_allows_upward_pan_and_others_allow_smaller_images():
    from config import TEMPLATE_MASTER_CONFIG
    from poster import constrain_background
    window = window_for(TEMPLATE_MASTER_CONFIG['文案主导型B5'])
    t = constrain_background({'scale': 1, 'y': -10000}, (1080, 1920), window)
    assert t == {'scale': 1, 'x': 0, 'y': -563}


def test_former_fixed_text_defaults_and_position_are_preserved():
    from config import TEMPLATE_MASTER_CONFIG, DEFAULT_COPY_DATA
    from poster import paint_poster, get_font_cache
    from PIL import ImageChops
    from pathlib import Path
    root = str(Path(__file__).resolve().parents[1])
    fonts = get_font_cache(root)
    for name in ('文案主导型B1', '文案主导型B5'):
        cfg = TEMPLATE_MASTER_CONFIG[name]
        items = cfg.get('fixed_text1', []) + cfg.get('fixed_text2', [])
        default = paint_poster(name, cfg, None, None, None, DEFAULT_COPY_DATA, fonts, root)
        data = {**DEFAULT_COPY_DATA, **cfg['field_defaults']}
        same = paint_poster(name, cfg, None, None, None, data, fonts, root)
        assert default.tobytes() == same.tobytes()
        for item in items:
            assert item['key'] in cfg['include']
            changed = paint_poster(name, cfg, None, None, None, {**data, item['key']: ''}, fonts, root)
            box = ImageChops.difference(default.convert('RGB'), changed.convert('RGB')).getbbox()
            assert box is not None
            assert box[0] >= item['pos'][0] - 2
            assert box[1] >= item['pos'][1]


def test_window_preview_composition_matches_export():
    from config import TEMPLATE_MASTER_CONFIG, DEFAULT_COPY_DATA
    from poster import paint_poster, get_font_cache, constrain_background
    from pathlib import Path
    fonts = get_font_cache(str(Path(__file__).resolve().parents[1]))
    for number in (5, 7, 8, 9):
        name = f'文案主导型B{number}'
        cfg = TEMPLATE_MASTER_CONFIG[name]
        t = constrain_background({'scale': .01, 'x': 9000, 'y': -9000}, (100, 100), window_for(cfg))
        data = {**DEFAULT_COPY_DATA, **cfg['field_defaults'], 'fixed_text2_tip_0': '欢迎参加'}
        preview = render_background(source(), t)
        overlay = paint_poster(name, cfg, None, None, None, data, fonts, transparent_background=True)
        preview.alpha_composite(overlay)
        exported = paint_poster(name, cfg, source(), None, None, data, fonts, bg_transform=t)
        assert preview.tobytes() == exported.tobytes()
        assert exported.getpixel((0, 1919))[3] == 255


def test_alpha_window_preserves_gradient_and_releases_opaque_bottom():
    from config import TEMPLATE_MASTER_CONFIG
    from poster import constrain_background
    # B3 has a fading photograph above an opaque footer; B4's footer is translucent.
    window = window_for(TEMPLATE_MASTER_CONFIG['文案主导型B3'])
    assert window['height'] == 1354
    moved = constrain_background({'scale': 1, 'y': -10000}, (1080, 1920), window)
    assert moved['y'] == -566
    mask, _ = template_background(TEMPLATE_MASTER_CONFIG['文案主导型B3'], Path(__file__).resolve().parents[1])
    assert mask.getpixel((540, 1340))[3] < 255
    assert mask.getchannel('A').crop((0, 1354, 1080, 1920)).getextrema() == (255, 255)
    assert window_for(TEMPLATE_MASTER_CONFIG['文案主导型B4'])['height'] == 1920

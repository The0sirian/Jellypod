"""Makes every app icon from the drawings in assets/icon-designs/.

A drawing is <Design><Light|Dark>.icon (Icon Composer). For every colour in colours.json this writes
assets/icons/<Design><Variant><Colour>.icon (the drawing with that background), a preview PNG in
assets/icon-previews/, and src/core/iconCatalog.ts. Previews are drawn with Edge (no Liquid Glass shine).

Run from the project folder:  python scripts/make-icons.py
"""
import base64, glob, json, os, re, shutil, subprocess, tempfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DESIGNS = ROOT / 'assets/icon-designs'
ICONS = ROOT / 'assets/icons'
PREVIEWS = ROOT / 'assets/icon-previews'
DEFAULT = 'WheelLightSilver'  # written to assets/jellypod.icon, the app's own icon
EDGE = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
CELL, COLS = 256, 8


def css(colour):
    space, values = colour.split(':')
    r, g, b, a = (float(v) for v in values.split(','))
    name = 'color(display-p3 %f %f %f / %f)' if 'p3' in space else 'color(srgb %f %f %f / %f)'
    return name % (r, g, b, a)


def background(fill):
    if 'linear-gradient' in fill:
        return 'linear-gradient(%s)' % ', '.join(css(c) for c in fill['linear-gradient'])
    return css(fill.get('solid') or fill['automatic-gradient'])


def cell(design, fill):
    spec = json.loads((design / 'icon.json').read_text(encoding='utf-8'))
    k = CELL / 1024
    layers = []
    # The first group and layer are the top ones: draw from the back.
    for group in reversed([g for g in spec['groups'] if not g.get('hidden')]):
        for layer in reversed(group['layers']):
            if layer.get('hidden'):
                continue
            position = layer.get('position', {})
            size = 4096 * position.get('scale', 1) * k
            x, y = (v * k for v in position.get('translation-in-points', [0, 0]))
            data = base64.b64encode((design / 'Assets' / layer['image-name']).read_bytes()).decode()
            url = "url('data:image/svg+xml;base64,%s')" % data
            colour = css(layer['fill']['solid']) if 'solid' in layer.get('fill', {}) else None
            paint = ('background:%s;-webkit-mask:%s center/100%% 100%% no-repeat' % (colour, url)
                     if colour else 'background:%s center/100%% 100%% no-repeat' % url)
            glass = 'filter:drop-shadow(0 %dpx %dpx rgba(0,0,0,.25))' % (6 * k, 18 * k) if layer.get('glass') else ''
            layers.append('<div style="position:absolute;left:%fpx;top:%fpx;width:%fpx;height:%fpx;%s">'
                          '<div style="width:100%%;height:100%%;%s"></div></div>'
                          % ((CELL - size) / 2 + x, (CELL - size) / 2 + y, size, size, glass, paint))
    return '<div style="position:relative;width:%dpx;height:%dpx;overflow:hidden;background:%s">%s</div>' % (
        CELL, CELL, background(fill), ''.join(layers))


def main():
    colours = json.loads((DESIGNS / 'colours.json').read_text(encoding='utf-8'))
    drawings = sorted(DESIGNS.glob('*.icon'))
    for old in ICONS.glob('*.icon'):
        shutil.rmtree(old)
    ICONS.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(PREVIEWS, ignore_errors=True)
    PREVIEWS.mkdir(parents=True)
    names, cells = [], []
    for design in drawings:
        for colour, fill in colours.items():
            name = design.stem + colour
            names.append(name)
            cells.append(cell(design, fill))
            # The default is the app's own icon; every other combination is an alternate one.
            target = ROOT / 'assets/jellypod.icon' if name == DEFAULT else ICONS / (name + '.icon')
            shutil.rmtree(target, ignore_errors=True)
            shutil.copytree(design, target)
            spec = json.loads((target / 'icon.json').read_text(encoding='utf-8'))
            spec['fill'] = fill
            spec.pop('fill-specializations', None)
            (target / 'icon.json').write_text(json.dumps(spec, indent=2), encoding='utf-8')
    rows = (len(cells) + COLS - 1) // COLS
    with tempfile.TemporaryDirectory() as tmp:
        page, shot = Path(tmp) / 'p.html', Path(tmp) / 'p.png'
        page.write_text('<body style="margin:0;display:grid;grid-template-columns:repeat(%d,%dpx)">%s' % (COLS, CELL, ''.join(cells)), encoding='utf-8')
        subprocess.run([EDGE, '--headless', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
                        '--user-data-dir=%s' % (Path(tmp) / 'profile'), '--screenshot=%s' % shot,
                        '--window-size=%d,%d' % (COLS * CELL, rows * CELL), page.as_uri()], check=True, capture_output=True, timeout=120)
        sheet = Image.open(shot).convert('RGB')
        for i, name in enumerate(names):
            x, y = (i % COLS) * CELL, (i // COLS) * CELL
            sheet.crop((x, y, x + CELL, y + CELL)).save(PREVIEWS / (name + '.png'), optimize=True)
        sheet.save(Path(tempfile.gettempdir()) / 'icon-sheet.png')

    lines = ['// Written by scripts/make-icons.py. Do not edit.', '',
             'export const ICON_DEFAULT = %r;' % DEFAULT,
             'export const ICON_DESIGNS = %s as const;' % json.dumps(sorted({re.sub('(Light|Dark)$', '', d.stem) for d in drawings}, reverse=True)).replace('"', "'"),
             '', '/** The background colour of each colour choice, for the swatches. */',
             'export const ICON_COLOURS: Record<string, string> = {']
    for colour, fill in colours.items():
        first = (fill.get('linear-gradient') or [fill.get('solid') or fill.get('automatic-gradient')])[0]
        r, g, b = (round(float(v) * 255) for v in first.split(':')[1].split(',')[:3])
        lines.append("  %s: '#%02x%02x%02x'," % (colour, r, g, b))
    lines += ['};', '', 'export const ICON_PREVIEWS: Record<string, number> = {']
    lines += ["  %s: require('../../assets/icon-previews/%s.png')," % (n, n) for n in names]
    (ROOT / 'src/core/iconCatalog.ts').write_text('\n'.join(lines + ['};', '']), encoding='utf-8')
    print(len(names), 'icons')


main()

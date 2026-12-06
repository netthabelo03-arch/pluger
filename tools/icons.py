import sys
from playwright.sync_api import sync_playwright
G='#C9A227'; K='#0D0D0D'
# Art is drawn in A (main) and B (detail): black on the gold tile.
A=K; B=G
RUN = f'<rect x="192" y="26" width="38" height="109" rx="13" fill="{A}"/><rect x="282" y="26" width="38" height="109" rx="13" fill="{A}"/><path d="M256 486 L134 320 A147 147 0 1 1 378 320 Z" fill="{A}"/><polyline points="128,250 160,250 179,198 205,301 224,250 270,250" fill="none" stroke="{B}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/><circle cx="320" cy="214" r="48" fill="{B}"/><circle cx="320" cy="214" r="16" fill="{A}"/><rect x="262" y="166" width="32" height="147" rx="10" fill="{B}"/>'
SHOP = f'<path d="M186 204 V176 a70 70 0 0 1 140 0 V204" fill="none" stroke="{A}" stroke-width="18" stroke-linecap="round"/><path d="M152 204 H360 L388 412 H124 Z" fill="{A}" stroke="{A}" stroke-width="36" stroke-linejoin="round"/><circle cx="275" cy="290" r="48" fill="{B}"/><circle cx="275" cy="290" r="16" fill="{A}"/><rect x="211" y="242" width="35" height="150" rx="10" fill="{B}"/>'
def svg(art, scale, rx, cy=256):
    # Gold tile, black picture. The picture is scaled about its own middle (256, cy) and centred on the tile.
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="{rx}" fill="{G}"/><g transform="translate({256 - scale * 256:g},{256 - scale * cy:g}) scale({scale:g})">{art}</g></svg>\n'
out = sys.argv[1]
SHOP_Y = 264
open(f'{out}/icon.svg','w').write(svg(SHOP, 1.3, 112, SHOP_Y))
open(f'{out}/run.svg','w').write(svg(RUN, 1.04, 112))
# iPhone (180) and the plain icons fill the tile; Android's maskable icon keeps the picture inside its safe circle.
jobs = [('run-192', svg(RUN,1.04,112), 192, True), ('run-512', svg(RUN,1.04,112), 512, True), ('run-180', svg(RUN,1.04,0), 180, False), ('run-maskable-512', svg(RUN,.8,0), 512, False),
        ('shop-192', svg(SHOP,1.3,112,SHOP_Y), 192, True), ('shop-512', svg(SHOP,1.3,112,SHOP_Y), 512, True), ('shop-180', svg(SHOP,1.3,0,SHOP_Y), 180, False), ('shop-maskable-512', svg(SHOP,.95,0,SHOP_Y), 512, False)]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for name, s, size, clear in jobs:
        pg = b.new_page(viewport={'width': size, 'height': size})
        pg.set_content(f'<body style="margin:0;background:transparent">{s.replace("<svg ", f"<svg width={size} height={size} style=display:block ")}</body>')
        pg.screenshot(path=f'{out}/{name}.png', omit_background=clear); pg.close()
    pg = b.new_page(viewport={'width': 760, 'height': 300})
    pg.set_content('<body style="margin:20px;background:#eee;display:flex;gap:20px;align-items:end">' + ''.join(f'<img src="file://{out}/{n}" width={w}>' for n, w in [('icon.svg',220),('shop-180.png',60),('shop-maskable-512.png',40),('run.svg',220),('run-180.png',60),('run-maskable-512.png',40)]) + '</body>')
    pg.wait_for_timeout(400); pg.screenshot(path='/tmp/ic/sheet0.png'); b.close()

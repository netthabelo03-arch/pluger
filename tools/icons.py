import sys
from playwright.sync_api import sync_playwright
G='#C9A227'; K='#0D0D0D'
RUN = f'<rect x="198" y="51" width="35" height="102" rx="13" fill="{G}"/><rect x="278" y="51" width="35" height="102" rx="13" fill="{G}"/><path d="M256 467 L154 307 A121 121 0 1 1 358 307 Z" fill="{G}"/><circle cx="275" cy="224" r="45" fill="#000"/><circle cx="275" cy="224" r="16" fill="{G}"/><rect x="214" y="179" width="32" height="134" rx="10" fill="#000"/>'
SHOP = f'<path d="M256 168 V146 a38 38 0 1 0 -38 -38" fill="none" stroke="{G}" stroke-width="26" stroke-linecap="round"/><path d="M256 168 L398 262 H114 Z" fill="none" stroke="{G}" stroke-width="26" stroke-linejoin="round"/><rect x="112" y="250" width="288" height="204" rx="40" fill="{G}"/><circle cx="276" cy="326" r="48" fill="#000"/><circle cx="276" cy="326" r="18" fill="{G}"/><rect x="212" y="284" width="34" height="138" rx="9" fill="#000"/>'
def svg(art, scale, rx):
    o = 256 * (1 - scale)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="{rx}" fill="{K}"/><g transform="translate({o:g},{o:g}) scale({scale:g})">{art}</g></svg>\n'
out = sys.argv[1]
open(f'{out}/icon.svg','w').write(svg(SHOP, 0.9, 112))
open(f'{out}/run.svg','w').write(svg(RUN, 0.9, 112))
jobs = [('run-192', svg(RUN,.9,112), 192, True), ('run-512', svg(RUN,.9,112), 512, True), ('run-180', svg(RUN,.86,0), 180, False), ('run-maskable-512', svg(RUN,.7,0), 512, False),
        ('shop-192', svg(SHOP,.9,112), 192, True), ('shop-512', svg(SHOP,.9,112), 512, True), ('shop-180', svg(SHOP,.86,0), 180, False), ('shop-maskable-512', svg(SHOP,.7,0), 512, False)]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for name, s, size, clear in jobs:
        pg = b.new_page(viewport={'width': size, 'height': size})
        pg.set_content(f'<body style="margin:0;background:transparent">{s.replace("<svg ", f"<svg width={size} height={size} style=display:block ")}</body>')
        pg.screenshot(path=f'{out}/{name}.png', omit_background=clear); pg.close()
    pg = b.new_page(viewport={'width': 760, 'height': 300})
    pg.set_content('<body style="margin:20px;background:#eee;display:flex;gap:20px;align-items:end">' + ''.join(f'<img src="file://{out}/{n}" width={w}>' for n, w in [('icon.svg',220),('shop-180.png',60),('shop-maskable-512.png',40),('run.svg',220),('run-180.png',60),('run-maskable-512.png',40)]) + '</body>')
    pg.wait_for_timeout(400); pg.screenshot(path='/tmp/ic/sheet.png'); b.close()

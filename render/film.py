"""Film a scene. Needs `npx vite --host 127.0.0.1 --port 4400` running.

  uv run -q --no-project --with playwright render/film.py stills NAME WxH OUT_DIR [u,u,u]   pictures, for checking
  uv run -q --no-project --with playwright render/film.py seam NAME                          does the loop close?
  uv run -q --no-project --with playwright render/film.py stats NAME WxH                     framing and brightness, as numbers
  uv run -q --no-project --with playwright render/film.py film NAME WxH                      public/loops/NAME.{mp4,webm,webp}
  uv run -q --no-project --with playwright render/film.py draft NAME WxH [AS]                quick rough mp4 and poster
"""
import base64, os, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

os.environ['SVT_LOG'] = '1'; mode, name = sys.argv[1:3]; W, H = map(int, (sys.argv[3] if len(sys.argv) > 3 else '720x720').split('x')); FPS = 24
with sync_playwright() as p:
    page = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist']).new_page(viewport={'width': 800, 'height': 600})
    errors = []; page.on('pageerror', lambda e: errors.append(str(e))); page.on('console', lambda m: errors.append(m.text) if m.type in ('error', 'warning') and 'GPU stall' not in m.text else None)
    page.route('**/@vite/client', lambda r: r.fulfill(body='export const createHotContext = () => ({ accept() {}, dispose() {}, prune() {} }); export const updateStyle = () => {}; export const removeStyle = () => {}; export const injectQuery = (u, q) => u + (u.includes("?") ? "&" : "?") + q;', content_type='text/javascript'))  # no live reload while filming
    page.goto(f'http://127.0.0.1:4400/render/index.html?scene={name}&w={W}&h={H}')
    for _ in range(300):
        if page.title() == 'ready' or errors: break
        time.sleep(.1)
    if errors: print('\n'.join(dict.fromkeys(errors))[:3000])
    if page.title() != 'ready': sys.exit(1)
    grab = lambda u, t='image/jpeg': base64.b64decode(page.evaluate('([u, t]) => shot(u, t)', [u, t]).split(',')[1])
    if mode == 'seam': print(name, page.evaluate('seam()'))
    if mode == 'stats':
        for u in (0, .2, .4, .6, .8): print(name, u, page.evaluate('u => stats(u)', u))
    if mode == 'stills':
        for u in map(float, (sys.argv[5] if len(sys.argv) > 5 else '0.05,0.3,0.55,0.8').split(',')):
            f = Path(sys.argv[4]) / f'{name}-{u:.2f}.png'; f.parent.mkdir(parents=True, exist_ok=True); f.write_bytes(grab(u, 'image/png')); print(f)
    if mode == 'frames':  # lossless-ish intermediate, for trying encoder settings
        n = round(page.evaluate('seconds') * FPS); enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'image2pipe', '-framerate', str(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'copy', sys.argv[4]], stdin=subprocess.PIPE)
        for i in range(n): enc.stdin.write(grab(i / n))
        enc.stdin.close(); enc.wait()
    if mode == 'draft':
        out = Path(__file__).resolve().parents[1] / 'public/loops'; out.mkdir(parents=True, exist_ok=True); to = sys.argv[4] if len(sys.argv) > 4 else name; n = round(page.evaluate('seconds') * 20)
        enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'image2pipe', '-framerate', '20', '-c:v', 'mjpeg', '-i', '-', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '24', '-preset', 'veryfast', '-movflags', '+faststart', f'{out}/{to}.part.mp4'], stdin=subprocess.PIPE)
        for i in range(n): enc.stdin.write(grab(i / n))
        enc.stdin.close(); enc.wait(); (out / f'{to}.part.mp4').rename(out / f'{to}.mp4'); (out / f'{to}.webm').unlink(missing_ok=True)
        (out / f'{to}.png').write_bytes(grab(0, 'image/png')); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', out / f'{to}.png', '-c:v', 'libwebp', '-quality', '70', out / f'{to}.webp']); (out / f'{to}.png').unlink(); print('draft', to, n, 'frames')
    if mode == 'film':
        out = Path(__file__).resolve().parents[1] / 'public/loops'; out.mkdir(parents=True, exist_ok=True); n = round(page.evaluate('seconds') * FPS); t = time.time()
        enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'image2pipe', '-framerate', str(FPS), '-c:v', 'mjpeg', '-i', '-', '-filter_complex', '[0]scale=in_range=full:out_range=tv,format=yuv420p,split[a][b]',
            '-map', '[a]', '-c:v', 'libx264', '-crf', '30', '-preset', 'slow', '-movflags', '+faststart', f'{out}/{name}.mp4',
            '-map', '[b]', '-c:v', 'libsvtav1', '-crf', '50', '-preset', '5', f'{out}/{name}.webm'], stdin=subprocess.PIPE)
        for i in range(n): enc.stdin.write(grab(i / n))
        enc.stdin.close(); enc.wait(); poster = out / f'{name}.png'; poster.write_bytes(grab(0, 'image/png'))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', poster, '-c:v', 'libwebp', '-quality', '72', out / f'{name}.webp']); poster.unlink()
        print(name, n, 'frames in', round(time.time() - t), 's;', ', '.join(f'{f.suffix[1:]} {f.stat().st_size // 1024} KB' for f in sorted(out.glob(name + '.*'))))
    if errors: print('\n'.join(dict.fromkeys(errors))[:2000])

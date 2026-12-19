"""Real Chromium/WebGL smoke tests for SOLSPRINT (desktop & mobile)."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(ROOT / 'dist')))
Thread(target=server.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{server.server_port}/'

try:
    with sync_playwright() as p:
        launch = {
            'headless': True,
            'args': [
                '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
                '--enable-unsafe-swiftshader', '--disable-dev-shm-usage',
            ],
        }
        if os.environ.get('CHROMIUM_EXECUTABLE'):
            launch['executable_path'] = os.environ['CHROMIUM_EXECUTABLE']
        browser = p.chromium.launch(**launch)

        for label, w, h, touch in [('desktop', 1366, 820, False), ('mobile', 390, 844, True)]:
            ctx = browser.new_context(viewport={'width': w, 'height': h}, has_touch=touch, device_scale_factor=1)
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.goto(url, wait_until='networkidle')
            page.wait_for_selector('#menu:not(.hidden)', timeout=45000)

            # Verify sector switching & codex modal
            page.click('[data-sec="1"]')
            assert 'Gasskjempene' in page.locator('#sector-title').inner_text()
            page.click('#codex-btn')
            assert page.locator('.codex-card').count() >= 11
            page.click('#close-modal')

            # Start autodemo flight & verify countdown -> race -> quiz -> HUD progression
            page.click('[data-sec="0"]')
            page.click('#demo-btn')
            page.wait_for_selector('#hud:not(.hidden)', timeout=30000)
            page.wait_for_function("document.querySelector('#countdown').textContent === ''", timeout=15000)
            page.wait_for_timeout(1200)
            assert int(page.locator('#hud-speed').inner_text() or '0') > 100

            assert not errors, f'{label} page errors: {errors}'
            ctx.close()
        browser.close()
    print('SOLSPRINT Chromium/WebGL smoke tests passed on desktop and mobile.')
finally:
    server.shutdown()

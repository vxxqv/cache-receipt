"""Optional local smoke test. Install playwright and its Chromium browser first."""
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


def main():
    web = Path(__file__).resolve().parents[1] / "web"
    handler = partial(SimpleHTTPRequestHandler, directory=str(web))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch()
        for width in (360, 1366):
            page = browser.new_page(viewport={"width": width, "height": 900})
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.add_init_script("Object.defineProperty(navigator,'clipboard',{value: undefined});")
            page.goto(f"http://127.0.0.1:{server.server_port}/")
            page.locator("#pin").click()
            assert page.locator("#copy-receipt").is_disabled()
            page.locator('[data-sample="miss"]').click()
            assert "Previous restore" in page.locator("#comparison-status").inner_text()
            page.locator("#copy-receipt").click()
            data = page.locator("#copy-fallback").input_value()
            assert "npm-linux" not in data and json.loads(data)["change"] == "restore_lost"
            page.locator("#log-excerpt").fill("Cache restored successfully")
            assert page.locator("#copy-receipt").is_disabled()
            page.locator('[type="submit"]').click()
            assert "Both runs" in page.locator("#comparison-status").inner_text()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.locator("#unpin").click()
            assert page.locator("#copy-receipt").inner_text() == "Copy JSON"
            assert not errors, errors
            page.close()
            print(f"Comparison passed at {width}px")
        browser.close()
        server.shutdown()


if __name__ == "__main__":
    main()

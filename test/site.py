"""Exercise the complete static project under a GitHub Pages-style subpath."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check_widths(page):
    page.evaluate("document.fonts.ready")
    for width in (320, 390, 720, 731, 768, 841, 1024, 1121, 1280):
        page.set_viewport_size({"width": width, "height": 920})
        assert page.evaluate("document.documentElement.scrollWidth") == width, (page.url, width)
        assert page.evaluate("document.querySelector('.head').scrollWidth <= document.querySelector('.head').clientWidth + 1"), (page.url, width)


def check_request(row):
    for key in (".badge", ".description"):
        expect(row.locator(key)).to_have_css("color", "rgb(0, 0, 170)")
        expect(row.locator(key)).to_have_css("background-color", "rgb(255, 255, 85)")
    for key in ("span:first-child", ".syncstate", "span:last-child"):
        expect(row.locator(key)).not_to_have_css("background-color", "rgb(255, 255, 85)")


def exercise(browser, url):
    context = browser.new_context()
    errors = []
    requests = []
    context.on("request", lambda r: requests.append(r.url))
    context.on("response", lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None)
    context.on("page", lambda page: page.on("pageerror", lambda err: errors.append(str(err))))
    page = context.new_page()
    page.goto(url)
    expect(page.locator("#result h3")).to_have_text("Maze", timeout=15000)
    expect(page.locator("#count")).to_contain_text("18 scanned · 1 found")
    assert len(page.workers) == 1 and page.workers[0].url == url+"database/worker.js"
    check_widths(page)
    for name in ("runner", "prompt", "templedb", "maze"):
        page.locator(f'[data-name="{name}"]').click()
        page.wait_for_function("name => document.querySelector('#preview').src.endsWith(name+'.png') && document.querySelector('#preview').naturalWidth > 0", arg=name)
    # Open a trace after a newer request so that the deep link has to select the right one.
    link = page.locator("#trace").get_attribute("href")
    ticket = link.split("#")[1]
    page.locator("#term").fill("Varoom")
    page.locator("#lookup button").click()
    expect(page.locator("#result h3")).to_have_text("Varoom")
    monitor = context.new_page()
    monitor.goto(url + link[2:])
    expect(monitor.locator("#raw")).to_contain_text(ticket + " op=0 scanned=18 return=1")
    expect(monitor.locator("#raw")).to_contain_text("ids=000001")
    expect(monitor.locator("#ack")).to_have_text("Trace verified")
    expect(monitor.locator("#matches")).to_have_text("Maze")
    check_request(monitor.locator('.event[aria-pressed="true"]'))
    check_request(monitor.locator('.event[aria-pressed="false"]').first)
    expect(monitor.locator("#code")).to_contain_text('FileWrite("T:/Home/Linux/Trace.TXT"')
    for key in ("#code", "#scan", "#affected", "#matches", ".raw", "#raw"):
        expect(monitor.locator(key)).to_have_css("color", "rgb(0, 0, 170)")
        expect(monitor.locator(key)).to_have_css("background-color", "rgb(255, 255, 85)")
    monitor.locator("#full").click()
    expect(monitor.locator("#source")).to_contain_text("I64 DbRun()")
    expect(monitor.locator("#source")).to_have_css("color", "rgb(0, 0, 170)")
    monitor.keyboard.press("Escape")
    monitor.locator("#follow").click()
    expect(monitor.locator("#matches")).to_have_text("Varoom")
    monitor.locator("#term").fill("missing title")
    monitor.locator("#run button").click()
    expect(monitor.locator("#matches")).to_have_text("No matches")
    expect(monitor.locator("#raw")).to_contain_text("scanned=18 return=0")
    check_widths(monitor)
    print("PASS landing, program previews, selected trace, palette and live queries", flush=True)

    page.bring_to_front()
    page.locator("a.new").click()
    expect(page.locator("#count")).to_contain_text("18 entries", timeout=15000)
    expect(page.locator("a.monitor")).to_have_attribute("href", "./live.html")
    check_widths(page)
    page.get_by_role("button", name="Maze", exact=True).click()
    page.get_by_role("button", name="Edit entry").click()
    page.locator("input[name=title]").fill("Maze 2")
    page.get_by_role("button", name="Save changes").click()
    expect(page.get_by_role("button", name="Maze 2", exact=True)).to_be_visible()
    monitor.bring_to_front()
    expect(monitor.locator("#latest")).to_contain_text("Maze → Maze 2")
    monitor.locator(".event").filter(has_text="UPDATE").first.click()
    expect(monitor.locator("#ack")).to_have_text("Saved in browser")
    check_request(monitor.locator('.event[aria-pressed="true"]'))
    expect(monitor.locator("#raw")).to_contain_text("op=2 scanned=18 return=1")
    expect(monitor.locator("#code")).to_contain_text('FileWrite("T:/Home/Linux/TempleDB.TXT"')
    monitor.locator("#sync").click()
    expect(monitor.locator("#empty")).to_be_visible()
    monitor.reload()
    expect(monitor.locator("#empty")).to_be_visible()
    monitor.locator("#run button").click()
    expect(monitor.locator("#matches")).to_have_text("Maze 2", timeout=15000)
    expect(monitor.locator(".event")).to_have_count(1)
    page.locator("a.logo").click()
    expect(page.locator("#result h3")).to_have_text("Maze 2", timeout=15000)
    assert not errors, errors
    assert all(r.startswith(url) and "/api/" not in r for r in requests), requests
    print("PASS library edits, cross-tab monitoring, clear history, persistence, no external API calls, 320–1280px")
    context.close()


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    subprocess.run(["node", str(root / "build-site.cjs"), str(Path(tmp) / "TempleOS-Node")], check=True)
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=tmp))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        browser = p.chromium.launch(executable_path=shutil.which("chromium"), args=["--no-sandbox", "--disable-dev-shm-usage"])
        exercise(browser, f"http://127.0.0.1:{server.server_port}/TempleOS-Node/")
        browser.close()
    finally:
        server.shutdown()
        server.server_close()

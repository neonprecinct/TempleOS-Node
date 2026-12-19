"""Optional. Run from the source directory with Playwright and Chromium installed."""
import os,shutil,subprocess,tempfile,threading
from functools import partial
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parent.parent
tmp=tempfile.TemporaryDirectory()
subprocess.run(['node',str(root/'build-pages.cjs'),str(Path(tmp.name)/'TempleDB')],check=True)
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=tmp.name))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}/TempleDB/'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
 context=b.new_context(viewport={'width':1440,'height':960})
 errors=[]
 def openpage(ctx):
  page=ctx.new_page()
  page.on('pageerror',lambda e: errors.append(str(e)))
  page.on('console',lambda m:print(m.type,m.text[:170],flush=True) if m.type in ('error','warning') else None)
  page.on('response',lambda r: print(r.status,r.url[:110]) if r.status>=400 else None)
  page.goto(base)
  page.set_default_timeout(6500)
  try:page.wait_for_selector('article.card',timeout=10000)
  except:
   print(page.locator('body').inner_text()[:900],errors)
   raise
  assert len(page.workers)==1
  print('PASS web worker running at',page.workers[0].url,flush=True)
  return page
 pg=openpage(context)
 def button(s):return pg.get_by_role('button',name=s,exact=True)
 def click(s):button(s).click()
 def check(s):expect(pg.get_by_text(s,exact=True).first).to_be_visible()
 check('18 entries')
 click('Games');check('4 entries')
 pg.locator('#query').fill('maze');check('1 entry found');click("Maze");click('View source')
 expect(pg.locator('pre')).to_contain_text('#define ATTR');click('Close')
 click('Add entry')
 pg.locator('input[name=title]').fill('Persistent in this browser')
 pg.locator('textarea').fill('Hello, TempleOS!')
 pg.locator('dialog button.primary').click()
 check('Persistent in this browser')
 click('Save Persistent in this browser');expect(button('Unsave Persistent in this browser')).to_be_visible()
 pg.close()
 pg=openpage(context)
 check('19 entries')
 pg.get_by_role('link',name="Saved").click()
 check('Persistent in this browser')
 click('Persistent in this browser');click('Edit entry')
 pg.locator('input[name=title]').fill('A real edit')
 click('Save changes');check('A real edit')
 print('PASS browser persistence, filtering, read source, add, save and edit',flush=True)
 pg.get_by_role('link',name='Database').click()
 check('Raw file');click('Raw file');expect(pg.locator('pre')).to_contain_text('A real edit')
 click('Query log');check('UPDATE')
 click('HolyC source');expect(pg.locator('pre')).to_contain_text('DbRun()')
 pg.close()
 profile=b.new_context(viewport={'width':390,'height':844})
 pg=openpage(profile)
 check('18 entries')
 pg.get_by_role('link',name='Saved').click();check('No bookmarks yet')
 pg.close();profile.close()
 pg=openpage(context)
 check('19 entries')
 pg.get_by_role('link',name="Saved").click()
 click('A real edit');click('Edit entry');click('Delete');click('Delete entry')
 check('No bookmarks yet')
 print('PASS separate profile, query log, raw file, HolyC source, delete',flush=True)
 assert not errors,errors
 b.close()
server.shutdown()

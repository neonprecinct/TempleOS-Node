"""Run from the source directory with Python Playwright and Chromium installed."""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import os,tempfile,subprocess,shutil
folder=os.environ.get('TEMPLE_SCREENSHOTS')
temp=tempfile.TemporaryDirectory()
node=shutil.which('node')
proc=subprocess.Popen([node,"server.cjs","--trace"],env=dict(os.environ,HOME=temp.name,PORT='0'),stdout=subprocess.PIPE,text=True)
try:
 url=next(line.split()[-1] for line in proc.stdout if line.startswith("TempleDB ready at "))
 assert url.startswith("http://127.0.0.1:"),url
 file=Path(temp.name)/"TempleOS"/"TempleDB.TXT"
 errors=[]
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
  ctx=b.new_context(viewport={'width':1440,'height':945})
  def get(sub):
   pg=ctx.new_page()
   pg.set_default_timeout(5000)
   pg.on('pageerror',lambda e:errors.append(str(e)))
   pg.goto(url+sub)
   return pg
  live=get('/live')
  expect(live.locator('#ack')).to_contain_text("Created on Linux")
  live.locator('#run button').click()
  expect(live.locator('#matches')).to_have_text('Maze')
  expect(live.locator('#message')).to_contain_text("ACK 1")
  def shot(name):
   live.wait_for_timeout(220)
   if folder:live.screenshot(path=Path(folder)/(name+'.png'))
  shot('select')
  file.write_text(file.read_text().replace('Maze\t','From Linux\t'))
  live.locator('#sync').click()
  expect(live.locator('#message')).to_contain_text('ACK 2')
  expect(live.locator('#code')).to_contain_text('FileRead("L:/TempleDB.TXT"')
  shot('import')
  app=get('/')
  def click(name):app.get_by_role('button',name=name,exact=True).click()
  click("From Linux");click("Edit entry")
  app.locator('input[name=title]').fill("Maze 2")
  click('Save changes')
  expect(app.get_by_role('button',name='Maze 2',exact=True)).to_be_visible()
  assert 'Maze 2\t' in file.read_text()
  live.bring_to_front()
  expect(live.locator('#latest')).to_contain_text("Saved to Linux")
  live.locator('.event').filter(has_text='UPDATE').first.click()
  expect(live.locator('#message')).to_contain_text('ACK 4')
  for op in ("SYNC","SELECT","UPDATE"):
   row=live.locator('.event').filter(has_text=op).first
   for key in ('.badge','.description','.syncstate'):
    expect(row.locator(key)).to_have_css("color","rgb(0, 0, 170)")
    expect(row.locator(key)).to_have_css("background-color","rgb(255, 255, 85)")
  expect(live.locator('#code')).to_contain_text('FileWrite("L:/TempleDB.TXT"')
  live.evaluate('window.scrollTo(0,0)')
  shot('write')
  for w in [320,390,768,980,1280]:
   live.set_viewport_size({'width':w,'height':900})
   live.wait_for_timeout(70)
   assert live.evaluate('document.documentElement.scrollWidth')==w,w
   if w==390:shot('mobile')
  live.set_viewport_size({'width':1440,'height':945})
  live.locator('#follow').click()
  file.chmod(0o400)
  r=app.request.get(url+'/api/entries/1').json()
  result=app.request.delete(url+'/api/entries/1',headers={'If-Match':r['version']})
  assert result.status==503,result.status
  expect(live.locator('#ack')).to_contain_text('Sync failed')
  expect(live.locator('#message')).to_contain_text('No acknowledgment')
  expect(live.locator('.event[data-failed] .badge').first).to_have_css("color","rgb(148, 35, 50)")
  assert 'Maze 2\t' in file.read_text()
  live.evaluate('window.scrollTo(0,0)')
  shot("failed")
  file.chmod(0o600)
  live.locator('#sync').click()
  expect(live.locator('#ack')).to_contain_text("Up to date")
  assert not errors,errors
  print("PASS live UI boot, search, import, rename, denied save and recovery, 320–1440 px")
  b.close()
finally:
 proc.terminate();proc.wait(timeout=6)
 print(proc.stdout.read()[-850:])

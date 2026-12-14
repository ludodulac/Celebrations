"""Offline DOM/toolbar regression test using the real compiled formatting code."""
import os
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
src = root / 'migration/cloudflare/editor-demo-client-source.js'
source = src.read_text()
toolbar = source[source.index('const richEditor=createRichTextEditor'):source.index('// Bounded local editor history.')]
model = subprocess.check_output(['node', '--input-type=module', '-e',
    "import { createRichTextEditor } from './migration/cloudflare/app/admin/editor-rich-text.mjs'; process.stdout.write(createRichTextEditor.toString())"], cwd=root, text=True)
visitor = subprocess.check_output(['node', '--input-type=module', '-e',
    "import { formattedText,readRichDeclarations } from './migration/cloudflare/app/domain/public-rich-text.mjs'; process.stdout.write(readRichDeclarations.toString()+'\\n'+formattedText.toString())"], cwd=root, text=True)
css = source.split("modalStyle.textContent=M012B.css+'", 1)[1].split("';", 1)[0]
fixture = '<meta name="viewport" content="width=device-width,initial-scale=1"><div class="canvas"></div>'
fixture += '<div id="a" class="ed" contenteditable="true">Alpha beta gamma</div><div id="b" class="ed" contenteditable="true"><span style="font-size:28px;color:#cfbbc0">Voisin</span></div>'
base = """
const n=(tag,cls='',label='')=>{const el=document.createElement(tag);el.className=cls;el.textContent=label;return el};
const BLOCK_SIZES=[14,16,18,20,24,28,32,40], ALIGNMENTS=['left','center','right'];
const saveRich=(x,z)=>{x.rich=richEditor.html(z.innerHTML);x.text=z.innerText};
window.record={a:{kind:'text'},b:{kind:'text'}};
for(const id of ['a','b'])editorFormatToolbar(record[id],document.getElementById(id));
window.reselect=(id,start,end)=>{
 const host=document.getElementById(id);
 host.focus();
 const range=document.createRange(), walker=document.createTreeWalker(host,4);
 let run,i=0;
 while((run=walker.nextNode())){
  const done=i+run.length;
  if(start>=i&&start<done)range.setStart(run,start-i);
  if(end>i&&end<=done){range.setEnd(run,end-i);break}
  i=done;
 }
 const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);
};
window.reloadFormatting=()=>richEditor.load(document.querySelector('#a'),record.a.rich);
"""
def run(browser, width, touch):
    ctx = browser.new_context(viewport={'width': width,'height': 820}, has_touch=touch)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    script=model+'\n'+visitor+'\n'+base[:base.index('window.record')]+toolbar+'\n'+base[base.index('window.record'):]
    content=fixture+'<style nonce="fixture">'+css+'</style><script nonce="fixture">'+script+'</script>'
    page.route('https://rich-text.test/',lambda route:route.fulfill(content_type='text/html; charset=utf-8',body=content,headers={
        'Content-Security-Policy':"default-src 'none'; script-src 'nonce-fixture'; style-src 'nonce-fixture'"}))
    page.goto('https://rich-text.test/')
    assert not errors,errors
    bar=page.get_by_role('toolbar', name='Mise en forme du texte')
    normal=bar.get_by_role('button', name='Style du paragraphe')
    sizes=bar.get_by_role('button', name='Taille du texte')
    align=bar.get_by_role('button', name='Alignement')
    bold=bar.get_by_role('button',name='Gras (sélection ou bloc)')
    it=bar.get_by_role('button',name='Italique (sélection ou bloc)')
    under=bar.get_by_role('button', name='Souligner la sélection')
    def select(id='a',a=0,b=5):
        page.evaluate('args=>reselect(...args)',[id,a,b])
        bar.wait_for()
    def choose(control,value):
        control.click()
        page.get_by_role('button',name=value,exact=True).click()
    def actual(selector,prop):
        return page.eval_on_selector(selector, '(e,p)=>getComputedStyle(e)[p]',prop)
    select()
    for tag,label,pixels in [('h1','Titre 1 (H1)',32),('h2','Titre 2 (H2)',24),
                             ('h3','Titre 3 (H3)',20),('p','Texte normal',16)]:
        choose(normal,label)
        assert page.locator('#a > '+tag).count()==1
        assert actual('#a > '+tag,'fontSize')==f'{pixels}px'
        assert normal.inner_text()==label
        assert page.locator('#a').inner_text()=='Alpha beta gamma'
    for k in [32,16,24]:
        choose(sizes,f'{k} px')
        assert sizes.inner_text()==f'{k} px'
        assert page.locator('#a span[style*="font-size"]').count()==1
    for toggle,tag in [(bold,'strong'),(it,'em'),(under,'u')]:
        toggle.click()
        assert toggle.get_attribute('aria-pressed')=='true'
        assert page.locator('#a '+tag).inner_text()=='Alpha'
        toggle.click()
        assert toggle.get_attribute('aria-pressed')=='false'
        assert page.locator('#a '+tag).count()==0
        toggle.click()
    for label,next_value in [('Centré','center'),('Droite','right')]:
        choose(align,label)
        assert actual('#a > p','textAlign')==next_value
        assert page.locator('#a strong em u').inner_text()=='Alpha'
    color=bar.get_by_label('Couleur du texte')
    color.evaluate("(el)=>{el.focus(); for(const value of ['#ad2930','#1b6d59']){el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}))}el.dispatchEvent(new Event('change',{bubbles:true}))}")
    assert page.locator('#a span[style*="color"]').count()==1
    assert actual('#a span','color')=='rgb(27, 109, 89)'
    select('a',0,10)
    assert sizes.inner_text()=='Mixte'
    assert bold.get_attribute('aria-pressed')=='mixed'
    assert 'mixte' in bar.inner_text()
    select('b',0,6)
    assert sizes.inner_text()=='28 px' and normal.inner_text()=='Texte normal'
    assert bar.get_by_label('Couleur du texte').input_value()=='#cfbbc0'
    assert bold.get_attribute('aria-pressed')=='false'
    page.evaluate('reloadFormatting()')
    select()
    assert sizes.inner_text()=='24 px' and align.inner_text()=='Droite'
    assert bold.get_attribute('aria-pressed')=='true'
    assert page.locator('#a').inner_text()=='Alpha beta gamma'
    page.evaluate('''() => {
      const pub=document.createElement('article');
      pub.id='visitor';
      pub.style.whiteSpace='pre-wrap';
      pub.style.fontSize='16px';
      document.body.append(pub);
      formattedText(pub,record.a);
    }''')
    for selector in ('p','p span','p strong','p em','p u'):
        for prop in ('fontSize','fontWeight','fontStyle','textAlign','textDecorationLine'):
            assert actual('#a '+selector, prop)==actual('#visitor '+selector, prop), (width, selector, prop)
    assert actual('#a p span','color')==actual('#visitor p span','color')
    assert page.locator('#visitor').inner_text()=='Alpha beta gamma'
    # Two real line breaks and deliberate spaces remain unchanged through both sanitizers.
    page.evaluate('''() => {
      const b=document.querySelector('#b'), raw='<p>Deux  espaces<br><br>Une autre ligne</p>';
      richEditor.load(b,raw);
      b.style.whiteSpace='pre-wrap';
      document.querySelector('#visitor').replaceChildren();
      formattedText(document.querySelector('#visitor'),{rich:richEditor.html(b.innerHTML)});
    }''')
    assert page.locator('#visitor').inner_text()==page.locator('#b').inner_text()=='Deux  espaces\n\nUne autre ligne'
    assert not errors,errors
    print(f'{width}px {"touch" if touch else "desktop"}: headings, computed styles, independent marks, selection, mixed, reload')
    ctx.close()

with sync_playwright() as pw:
    engine=os.getenv('BROWSER_ENGINE','chromium')
    binary=os.getenv('BROWSER_BIN') or os.getenv('CHROMIUM_BIN')
    browser=getattr(pw,engine).launch(executable_path=binary,**({'args':['--no-sandbox']} if engine=='chromium' else {}))
    print(f'{engine} {browser.version} (nonce-only CSP)')
    for width,touch in [(1280,False),(768,True),(360,True)]:
        run(browser,width,touch)
    browser.close()

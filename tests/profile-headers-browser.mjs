import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { UserMultipleIcon } from '@hugeicons/core-free-icons';
const base=process.env.BASE_URL??'http://localhost:3000';
const browser=await (process.env.BROWSER==='webkit'?webkit:chromium).launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});
const errors=[];
async function bare(button){
  const style=await button.evaluate(el=>{const s=getComputedStyle(el);return {border:s.borderTopWidth,padding:s.padding,width:el.getBoundingClientRect().width,background:s.backgroundColor};});
  assert.equal(style.border,'0px');assert.equal(style.padding,'0px');assert.equal(style.background,'rgba(0, 0, 0, 0)');assert.ok(style.width<=25);
}
try {
  for(const width of [320,390,768,1440])for(const theme of ['dark','light']){
    const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});page.on('pageerror',e=>errors.push(e.message));
    // Keep external error-reporting traffic out of these UI checks.
    await page.route(url=>url.href.includes('.sentry.io/'),route=>route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:'{}'}));
    await page.goto(base+'/films/dahomey');await page.locator('.film-profile-head').waitFor();
    await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);
    assert.equal(await page.locator('h1').count(),1);assert.equal(await page.locator('.fhero').count(),0);
    const poster=await page.locator('.film-profile-head > .poster').boundingBox();
    const text=await page.locator('.film-profile-head .person-text').boundingBox();
    assert.ok(poster.x+poster.width<text.x,'poster must be left of title and director');assert.ok(Math.abs(poster.height/poster.width-1.5)<.01,'poster must keep its complete 2:3 frame');
    assert.match(await page.locator('.film-profile-head .person-roles').textContent(),/Directed by Mati Diop/);
    assert.match(await page.locator('.film-profile-head .person-roles a').getAttribute('href'),/^\/directors\/mati-diop$/);
    const trailer=page.locator('.film-profile-actions [data-action="trailer"]');assert.match(await trailer.textContent(),/Trailer/);
    await page.locator('.film-profile-actions [data-action="watchlist"]').waitFor();const {a,w}=await page.locator('.film-profile-actions').evaluate(e=>({a:e.querySelector('[data-action="trailer"]').getBoundingClientRect().toJSON(),w:e.querySelector('[data-action="watchlist"]').getBoundingClientRect().toJSON()}));assert.ok(Math.abs(a.width-w.width)<1&&Math.abs(a.height-w.height)<1,'Trailer and Watchlist must share dimensions');
    const watchlist=page.locator('#film-profile-actions [data-action="watchlist"]');
    // WebKit can report empty styles while the button is re-rendered as the page becomes interactive; read once they're in.
    let outline;for(let t=0;t<30;t++){outline=await watchlist.evaluate(el=>{const s=getComputedStyle(el);return {blur:s.backdropFilter||s.webkitBackdropFilter||'none',shadow:s.boxShadow,border:s.borderBottomWidth};});if(outline.shadow&&outline.border)break;await page.waitForTimeout(100);}
    assert.equal(outline.blur,'none','film watchlist must not inherit the glass compositor');
    assert.match(outline.shadow,/inset/,'watchlist must have a complete inset outline');
    assert.equal(outline.border,'0px','native border must not compete with the inset outline');
    assert.ok(Math.abs((await page.locator('.film-profile-actions .more-button').boundingBox()).height-w.height)<1,'More and Watchlist must share height');
    assert.equal(await page.locator('.film-profile-actions .more-panel').evaluate(e=>getComputedStyle(e).opacity),'0','closed menu must not paint over the buttons');
    const more=page.getByRole('button',{name:'More for Dahomey',exact:true});assert.equal(await more.evaluate(e=>getComputedStyle(e).borderTopWidth),'1px');await more.click();await page.locator('.film-actions .more-panel[data-open]').waitFor();assert.equal(await more.evaluate(e=>getComputedStyle(e).borderTopWidth),'1px');await page.keyboard.press('Escape');assert.equal(await more.getAttribute('aria-expanded'),'false');
    await page.locator('.film-profile-head h1').evaluate(el=>el.textContent='A Very Long Film Title With Many Words And AnUnbrokenWordThatMustWrapInsideItsColumn');
    await page.locator('.film-profile-head .person-roles').evaluate(el=>el.textContent='Directed by a director with a very long name, and another director');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'long film title overflows');
    await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));await page.locator('.film-floating').waitFor();assert.equal(await page.locator('.film-floating .back-to-top').count(),1);
    await page.goto(base+'/directors/ousmane-sembene');await page.locator('header.person-head').waitFor();await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    const portrait=await page.locator('header.person-head > .portrait').boundingBox();assert.equal(portrait.width,poster.width);assert.equal(portrait.height,poster.height);
    const directorMenu=page.getByRole('button',{name:'Actions for Ousmane Sembène',exact:true});await bare(directorMenu);await directorMenu.click();await page.locator('header.person-head .more-panel[data-open]').waitFor();await bare(directorMenu);await page.keyboard.press('Escape');assert.equal(await directorMenu.getAttribute('aria-expanded'),'false');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'director header overflows');
    if(width===390&&theme==='dark'){
      await page.getByRole('button',{name:'Open menu',exact:true}).click();
      const shapes=await page.locator('.menu-sections a[href="/directors"] svg').evaluate(svg=>Array.from(svg.children).map(el=>({tag:el.tagName.toLowerCase(),d:el.getAttribute('d')})));
      assert.deepEqual(shapes,UserMultipleIcon.map(([tag,attrs])=>({tag,d:attrs.d??null})));await page.getByRole('button',{name:'Close menu',exact:true}).last().click();
    }
    await page.close();
  }
  // WebKit reports blocked Sentry uploads as page errors; they are not the page's own.
  assert.deepEqual(errors.filter(e=>!/access control checks/.test(e)),[]);console.log('PASS: film/profile header columns, matching image sizes, 2:3 posters, long names, director links, bare interactive menus, floating film actions and UserMultipleIcon at 320/390/768/1440px in both themes.');
}finally{await browser.close();}

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';
import { chromium, webkit } from 'playwright-core';

// Exercise the actual controls with enough items to paginate, including an empty final page.
const bundle = await build({
  stdin: { contents: `import React from 'react';import {createRoot} from 'react-dom/client';import BackToTop from './components/BackToTop';import Paged from './components/Paged';import FilmActionBar from './components/FilmActionBar';
  createRoot(document.getElementById('root')).render(<><main id="main" tabIndex={-1}>
    {window.testPath.startsWith('/films/') ? <><div className="film-actions"><button data-action="trailer">Trailer</button></div><div style={{height:2200}}/><button id="last-content">Last action</button><FilmActionBar title="Test film"/></> : window.testPath==='/explore' ? <><div style={{height:2200}}/><button id="last-content">Last action</button></> : <Paged className="test-items">{Array.from({length:49},(_,i)=><li key={i} style={{height:90}}>Item {i+1}</li>)}</Paged>}
  </main><BackToTop/></>);`, resolveDir: process.cwd(), loader: 'tsx' },
  bundle:true,write:false,format:'iife',platform:'browser',define:{'process.env':'{}'},
  plugins:[{name:'route',setup(b){b.onResolve({filter:/^next\/navigation$/},()=>({path:'route',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const usePathname=()=>window.testPath;'}));}}],
});
const browser = await (process.env.BROWSER==='webkit'?webkit:chromium).launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{});
try {
  for (const width of [320,390,768,1440]) {
    for (const path of ['/films','/directors','/watchlists','/explore','/films/test-film']) {
      const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.setContent('<html data-chrome="app"><body><div id="root"></div></body></html>');
      await page.addStyleTag({content:fs.readFileSync('app/globals.css','utf8')+'main {margin:0;padding-inline:var(--gutter)} .test-items {list-style:none;margin:0;padding:0}'});
      await page.evaluate(path=>window.testPath=path,path);
      await page.addScriptTag({content:bundle.outputFiles[0].text});
      await page.locator('#main').waitFor();
      await page.evaluate(()=>window.scrollTo(0,500));
      await page.locator('.floating-controls').waitFor();
      const floatingTop=await page.locator('.floating-controls > .back-to-top').boundingBox();
      assert.ok(floatingTop.x>width/2,`${path}: floating top must be on the right`);
      await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
      if (await page.locator('.page-pagination').count()) {
        await page.waitForFunction(()=>!document.querySelector('.floating-controls'));
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const more=page.getByRole('button',{name:'Load more',exact:true});
        const top=page.getByRole('button',{name:'Back to top',exact:true});
        assert.equal(await top.count(),1,`${path}: duplicate top control`);
        const a=await more.boundingBox(),b=await top.boundingBox();
        assert.ok(Math.abs(b.x-a.x-a.width-10)<1,`${path} at ${width}: expected 10px gap`);
        assert.ok(Math.abs(a.y-b.y)<1&&Math.abs(a.height-b.height)<1,`${path} at ${width}: controls must share a row and height ${JSON.stringify({a,b})}`);
        assert.ok(b.y+b.height<=844,`${path}: footer control clipped`);
        assert.ok(Math.abs(b.x-floatingTop.x)<1,`${path}: footer must align with floating top`);
        await top.click();await page.waitForFunction(()=>window.scrollY===0);
        assert.equal(await page.evaluate(()=>document.activeElement.id),'main');
        await more.click();assert.equal(await page.locator('.test-items > li').count(),48);
        await more.click();assert.equal(await page.locator('.test-items > li').count(),49);
        assert.equal(await more.count(),0);
        await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
        await page.locator('.floating-controls').waitFor();
        assert.equal(await top.count(),1,`${path}: final page must retain top control`);
      } else {
        await page.locator('.floating-controls').waitFor();
        const last=await page.locator('#last-content').boundingBox();
        const top=await page.locator('.floating-controls').boundingBox();
        assert.ok(last.y+last.height<=top.y-9,`${path} at ${width}: final content overlaps controls`);
        if (path.startsWith('/films/')) {
          assert.equal(await page.getByRole('button',{name:'Back to top',exact:true}).count(),1);
          const actions=await page.locator('.film-bar > button').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().toJSON()));
          assert.ok(actions.every(rect=>rect.x>=0&&rect.right<=width),`film actions leave viewport at ${width}`);
          assert.ok(actions[2].right<=floatingTop.x-9,'film share overlaps top control');
        }
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${path}: horizontal overflow at ${width}`);
      assert.deepEqual(errors.filter(e=>!/access control checks/.test(e)),[]); // WebKit reports blocked Sentry uploads as page errors
      if(width===390&&(path==='/films'||path==='/films/test-film'))await page.screenshot({path:'/tmp/bottom-controls-'+(path==='/films'?'list':'film')+'.png'});
      await page.close();
    }
  }
  console.log('PASS: one right-hand top control, 10px pagination gap, Load more, final-page handoff and film/explore bottom clearance at 320/390/768/1440px.');
} finally {await browser.close();}

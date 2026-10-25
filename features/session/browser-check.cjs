const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');const {load}=require('../../plugins/index.cjs');
const root=path.resolve(__dirname,'../..'),s=JSON.parse(fs.readFileSync(path.join(root,'local/session.json')));
(async()=>{const browser=await load('playwright').chromium.launch({channel:'chrome',headless:true});const errors=[];try{
  const host=await browser.newPage({viewport:{width:1100,height:1100}});const guest=await browser.newPage({viewport:{width:1100,height:1100}});
  for(const p of [host,guest])p.on('pageerror',e=>errors.push(e.message));
  await host.goto(s.hostUrl);await host.waitForFunction(()=>document.querySelector('#screen').naturalWidth>0);
  assert.match(await host.locator('#role').innerText(),/Sen Ateşsin/);assert.equal(await host.locator('#invite').getAttribute('href'),s.guestUrl);
  await guest.goto(s.guestUrl,{timeout:45000});await guest.waitForFunction(()=>document.querySelector('#screen').naturalWidth>0);
  assert.match(await guest.locator('#role').innerText(),/Sen Susun/);assert.equal(await guest.locator('#tools').isVisible(),false);
  await host.keyboard.down('ArrowLeft');await host.waitForTimeout(100);await host.keyboard.up('ArrowLeft');
  await guest.keyboard.down('KeyD');await guest.waitForTimeout(100);await guest.keyboard.up('KeyD');
  await guest.waitForTimeout(1200);await host.screenshot({path:path.join(root,'local/host-ui.png')});await guest.screenshot({path:path.join(root,'local/guest-ui.png')});
  assert.deepEqual(errors,[]);console.log('RESULT: PASS - host and public guest browser UI, live images, role labels, invitation, keyboard controls; no page errors');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});

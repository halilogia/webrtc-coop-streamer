const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');const {load}=require('../../plugins/index.cjs');
const health=async()=>(await fetch('http://127.0.0.1:4183/health')).json();
const waitHealth=async(ok,limit=3000)=>{const t=Date.now();for(;;){const h=await health();if(ok(h))return Date.now()-t;if(Date.now()-t>limit)throw new Error('server state never matched: '+JSON.stringify(h));await new Promise(r=>setTimeout(r,25))}};
// A scripted gamepad: the page reads navigator.getGamepads() exactly as it would with a real controller.
const fakePad=()=>{window.__pads=[null];navigator.getGamepads=()=>window.__pads;window.__setPad=({axes=[0,0],pressed=[]})=>{window.__pads[0]={id:'Xbox 360 Controller (XInput STANDARD GAMEPAD)',connected:true,mapping:'standard',index:0,axes,buttons:Array.from({length:17},(_,i)=>({pressed:pressed.includes(i),value:pressed.includes(i)?1:0}))}}};
const root=path.resolve(__dirname,'../..'),s=JSON.parse(fs.readFileSync(path.join(root,'local/session.json')));
(async()=>{const browser=await load('playwright').chromium.launch({channel:'chrome',headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});const errors=[];try{
  const host=await browser.newPage({viewport:{width:1100,height:1100}});const guest=await browser.newPage({viewport:{width:1100,height:1100}});
  for(const p of [host,guest])p.on('pageerror',e=>errors.push(e.message));
  await host.addInitScript(fakePad);
  await host.goto(s.hostUrl);await host.waitForFunction(()=>document.querySelector('#screen').naturalWidth>0||document.querySelector('#liveVideo').videoWidth>0,{timeout:30000});
  assert.match(await host.locator('#role').innerText(),/Sen Ateşsin/);assert.equal(await host.locator('#invite').getAttribute('href'),s.guestUrl);
  assert.ok(await host.locator('#qualitySelect').count()>0,'Host has quality select');
  await guest.goto(s.guestUrl,{timeout:45000});await guest.waitForFunction(()=>document.querySelector('#screen').naturalWidth>0||document.querySelector('#liveVideo').videoWidth>0,{timeout:45000});
  assert.match(await guest.locator('#role').innerText(),/Sen Susun/);assert.equal(await guest.locator('#tools').isVisible(),false);
  assert.ok(await guest.locator('#qualitySelect').count()>0,'Guest has quality select');
  await host.waitForFunction(()=>/Bağlandı.*Su/.test(document.querySelector('#presenceText').textContent),null,{timeout:10000});
  assert.ok(await host.locator('#presence.on').count(),'host sees green presence badge');
  assert.match(await guest.locator('#presenceText').innerText(),/Bağlandı.*Ateş/);
  assert.match(await host.locator('#chatLog').innerText(),/odaya bağlandı/);
  await host.fill('#chatInput','merhaba su');await host.press('#chatInput','Enter');
  await guest.fill('#chatInput','selam ates');await guest.press('#chatInput','Enter');
  for(const p of [host,guest]){await p.waitForFunction(()=>/merhaba su/.test(document.querySelector('#chatLog').innerText)&&/selam ates/.test(document.querySelector('#chatLog').innerText),null,{timeout:5000})}
  assert.equal(await guest.locator('.msg.host').count(),1);assert.equal(await guest.locator('.msg.guest.me').count(),1);
  assert.equal(await host.evaluate(()=>[...held].length),0,'typing in chat sends no game keys');
  await host.waitForFunction(()=>document.querySelector('#hudTransport').textContent!=='--'&&document.querySelector('#hudFps').textContent!=='--',null,{timeout:15000});
  const before=(await health()).clicks;await guest.mouse.click(300,400);await guest.waitForTimeout(400);
  assert.equal((await health()).clicks,before+1,'guest mouse click reaches the game');
  assert.equal(typeof (await health()).adsBlocked,'number');
  await host.keyboard.down('ArrowLeft');await host.waitForTimeout(100);await host.keyboard.up('ArrowLeft');
  await guest.keyboard.down('KeyD');await guest.waitForTimeout(100);await guest.keyboard.up('KeyD');
  await guest.waitForTimeout(1200);await host.screenshot({path:path.join(root,'local/host-ui.png')});await guest.screenshot({path:path.join(root,'local/guest-ui.png')});
  for(const p of [host,guest])await p.evaluate(()=>document.activeElement.blur());
  // ---- Gamepad: stick, D-pad and A map to the bitmask and merge with the keyboard (OR) ----
  assert.equal(await host.locator('#padBadge').isVisible(),false,'no gamepad badge before a pad connects');
  for(const sel of ['.tc-left','.tc-right','.tc-jump'])assert.equal(await host.locator(sel).isVisible(),false,`${sel} stays hidden on desktop`);
  await host.evaluate(()=>{window.__setPad({});window.dispatchEvent(new Event('gamepadconnected'))});
  await host.waitForSelector('#padBadge.show',{timeout:3000});
  assert.match(await host.locator('#padText').innerText(),/Gamepad Bağlandı \(Xbox\)/);
  const setPad=(p,spec)=>p.evaluate(spec=>window.__setPad(spec),spec);
  await setPad(host,{axes:[0.2,0]});await host.waitForTimeout(150);assert.equal(await host.evaluate(()=>__coopControls.mask()),0,'stick inside the deadzone');
  await setPad(host,{axes:[-1,0]});await host.waitForFunction(()=>__coopControls.mask()===1);await waitHealth(h=>h.pressed===1);
  await setPad(host,{axes:[0,0],pressed:[0]});await host.waitForFunction(()=>__coopControls.mask()===4);await waitHealth(h=>h.pressed===1);
  await setPad(host,{axes:[0,0],pressed:[15,12]});await host.waitForFunction(()=>__coopControls.mask()===6);await waitHealth(h=>h.pressed===2);
  await setPad(host,{axes:[-1,0]});await host.keyboard.down('ArrowRight');await host.waitForFunction(()=>__coopControls.mask()===3);await waitHealth(h=>h.pressed===2);
  await host.keyboard.up('ArrowRight');await host.waitForFunction(()=>__coopControls.mask()===1);await waitHealth(h=>h.pressed===1);
  await setPad(host,{});await host.waitForFunction(()=>__coopControls.mask()===0);await waitHealth(h=>h.pressed===0);
  await host.evaluate(()=>{window.__pads[0]=null;window.dispatchEvent(new Event('gamepaddisconnected'))});
  await host.waitForFunction(()=>!document.querySelector('#padBadge').classList.contains('show'));

  // ---- Resilient input: 20 Hz snapshots even when nothing changes; server watchdog releases silent clients ----
  const snap=await host.evaluate(()=>new Promise(resolve=>{const v=__coopVideo,orig=v.input.bind(v);let all=0,zero=0;v.input=x=>{if(x.type==='inputState'){all++;if(x.buttons===0)zero++}return orig(x)};setTimeout(()=>{v.input=orig;resolve({all,zero})},1000)}));
  assert.ok(snap.zero>=15&&snap.zero<=30,`idle snapshots at ~20 Hz, got ${snap.zero}`);
  await guest.keyboard.down('KeyD');await waitHealth(h=>h.pressed===1);await guest.waitForTimeout(800);
  assert.equal((await health()).pressed,1,'snapshots keep a held key alive well past the 250 ms watchdog');
  await guest.evaluate(()=>{__coopControls.sync=()=>{}});
  const released=await waitHealth(h=>h.pressed===0,1500);
  assert.ok(released<=600,`watchdog released the silent client's key in ${released} ms`);
  await guest.evaluate(()=>{delete __coopControls.sync});
  await waitHealth(h=>h.pressed===1);
  await guest.keyboard.up('KeyD');await waitHealth(h=>h.pressed===0);

  // ---- WebRTC: ICE restart keeps the same connection and the video running ----
  const rtcUp=p=>p.waitForFunction(()=>__coopVideo.pc?.connectionState==='connected'&&__coopVideo.voiceTx,null,{timeout:30000});
  await rtcUp(host);await rtcUp(guest);
  const ufrag=()=>host.evaluate(()=>/a=ice-ufrag:(\S+)/.exec(__coopVideo.pc.remoteDescription.sdp)[1]);
  const ufragBefore=await ufrag();await host.evaluate(()=>{window.__pc0=__coopVideo.pc});
  // The connection reports 'failed': the client must restart ICE (not tear the session down) and clear the state once connected again.
  await host.evaluate(()=>{const pc=__coopVideo.pc;Object.defineProperty(pc,'connectionState',{get:()=>'failed',configurable:true});__coopVideo.linkChanged(pc)});
  await host.waitForFunction(u=>/a=ice-ufrag:(\S+)/.exec(__coopVideo.pc.remoteDescription.sdp)[1]!==u,ufragBefore,{timeout:8000});
  assert.equal(await host.evaluate(()=>__coopVideo.reconnecting),true,'client shows the reconnecting state');
  await host.evaluate(()=>{delete __coopVideo.pc.connectionState;__coopVideo.linkChanged(__coopVideo.pc)});
  await host.waitForFunction(()=>!__coopVideo.reconnecting&&__coopVideo.restarts===0,null,{timeout:8000});
  assert.equal(await host.evaluate(()=>__coopVideo.pc===window.__pc0&&__coopVideo.pc.connectionState),'connected','ICE restart reuses the connection');
  const frames0=await host.evaluate(()=>__coopVideo.presentedFrames);await host.waitForTimeout(800);
  assert.ok(await host.evaluate(f=>__coopVideo.presentedFrames>f,frames0),'video keeps flowing after the ICE restart');

  // ---- Voice chat: mic over the voice transceiver, relayed to the other player, separate volume ----
  const voiceStats=p=>p.evaluate(async()=>{let e=0,b=0;(await __coopVideo.voiceTx.receiver.getStats()).forEach(r=>{if(r.type==='inbound-rtp'){e=r.totalAudioEnergy||0;b=r.packetsReceived||0}});return {e,b}});
  const heard=async(p,ms=12000)=>{const t=Date.now();for(;;){const a=await voiceStats(p);await p.waitForTimeout(1500);const b=await voiceStats(p);if(b.e>a.e)return true;if(Date.now()-t>ms)return false}};
  assert.ok(await guest.evaluate(()=>!!document.querySelector('#peerVoice').srcObject),'peerVoice receives the voice track');
  await guest.fill('#voiceVol','30');assert.equal(await guest.evaluate(()=>document.querySelector('#peerVoice').volume),0.3);await guest.fill('#voiceVol','100');
  assert.equal(await guest.locator('#micBtn').getAttribute('aria-pressed'),'false');
  await guest.click('#micBtn');await guest.waitForFunction(()=>__coopVoice.micOn&&__coopVoice.track);
  assert.match(await guest.locator('#micBtn .label').innerText(),/Kapat/);
  assert.ok(await heard(host),'host hears the guest microphone through the relay');
  await host.click('#micBtn');await host.waitForFunction(()=>__coopVoice.micOn&&__coopVoice.track);
  assert.ok(await heard(guest),'guest hears the host microphone through the relay');
  await guest.click('#pttBtn');assert.equal(await guest.evaluate(()=>__coopVoice.ptt&&!__coopVoice.talking),true,'push-to-talk mutes until V is held');
  await guest.waitForTimeout(1500);const quiet0=await voiceStats(host);await guest.waitForTimeout(2500);const quiet1=await voiceStats(host);
  assert.ok(quiet1.e-quiet0.e<1e-6,'muted push-to-talk sends silence');
  await guest.keyboard.down('KeyV');assert.equal(await guest.evaluate(()=>__coopVoice.talking),true);assert.ok(await heard(host),'holding V talks');await guest.keyboard.up('KeyV');
  assert.equal(await guest.evaluate(()=>__coopVoice.talking),false);
  await guest.focus('#chatInput');await guest.keyboard.press('KeyV');assert.equal(await guest.evaluate(()=>__coopVoice.pttHeld),false,'typing a V in chat does not open the mic');
  await guest.fill('#chatInput','');
  await guest.click('#pttBtn');await guest.click('#micBtn');await host.click('#micBtn');
  assert.equal(await guest.evaluate(()=>__coopVoice.track),null,'mic released when switched off');

  // ---- Save state: server mirrors the game's localStorage into local/save.json ----
  const origin=new URL(s.hostUrl).origin,hostToken=new URL(s.hostUrl).hash.slice(1),guestToken=new URL(s.guestUrl).hash.slice(1);
  assert.equal((await fetch(`${origin}/save.json?token=${guestToken}`)).status,403,'guest cannot read the save');
  assert.equal((await fetch(`${origin}/save.json`)).status,403);
  const saved=await (await fetch(`${origin}/save.json?token=${hostToken}`)).json(),onDisk=JSON.parse(fs.readFileSync(path.join(root,'local/save.json'),'utf8'));
  assert.equal(saved.version,1);assert.ok(Object.keys(saved.entries).some(k=>/^fb-/.test(k)),'save holds the game progress key');assert.deepEqual(saved.entries,onDisk.entries);
  assert.ok((await health()).save.keys>=1);
  await host.waitForFunction(()=>/İlerleme yedeği: \d+ kayıt/.test(document.querySelector('#saveInfo').textContent),null,{timeout:5000});
  const {restoreScript}=require('../../core/save.cjs'),fresh=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'fbwg-restore-'));
  const wiped=await load('playwright').chromium.launchPersistentContext(fresh,{channel:'chrome',headless:true});
  try{await wiped.addInitScript({content:restoreScript(onDisk.entries)});const wp=await wiped.newPage();await wp.goto(`${origin}/health`);
    for(const [k,v] of Object.entries(onDisk.entries))assert.equal(await wp.evaluate(k=>localStorage.getItem(k),k),v,`wiped profile restored ${k}`);
  }finally{await wiped.close();fs.rmSync(fresh,{recursive:true,force:true})}

  // ---- Connection loss: the guest reconnects on its own and voice/video are renegotiated ----
  const epoch0=await guest.evaluate(()=>sessionEpoch);await guest.evaluate(()=>ws.close());
  await guest.waitForFunction(e=>sessionEpoch&&sessionEpoch!==e,epoch0,{timeout:10000});
  await host.waitForFunction(()=>/Bağlandı.*Su/.test(document.querySelector('#presenceText').textContent),null,{timeout:10000});
  await rtcUp(guest);

  // ---- Touch: virtual D-pad and jump button on a touch device ----
  await guest.close();
  const mobile=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:844,height:390}}),touch=await mobile.newPage();touch.on('pageerror',e=>errors.push(e.message));
  await touch.goto(s.guestUrl);await touch.waitForFunction(()=>/Sen Susun/.test(document.querySelector('#role').textContent),null,{timeout:30000});
  assert.equal(await touch.evaluate(()=>document.documentElement.classList.contains('touch')),true);
  for(const sel of ['.tc-left','.tc-right','.tc-jump'])assert.equal(await touch.locator(sel).isVisible(),true,`${sel} visible on touch devices`);
  assert.equal(await touch.locator('#keys').isVisible(),false,'desktop key buttons replaced by the touch pad');
  assert.equal(await touch.evaluate(()=>getComputedStyle(document.querySelector('.tc-jump')).touchAction),'none','touch-action: none on the buttons');
  assert.match(await touch.evaluate(()=>document.querySelector('meta[name=viewport]').content),/user-scalable=no/);
  const cdp=await mobile.newCDPSession(touch),centre=async sel=>{const b=await touch.locator(sel).boundingBox();return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}};
  const L=await centre('.tc-left'),R=await centre('.tc-right'),J=await centre('.tc-jump');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...L,id:1}]});
  await touch.waitForFunction(()=>__coopControls.mask()===1);await waitHealth(h=>h.pressed===1);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...L,id:1},{...J,id:2}]});
  await touch.waitForFunction(()=>__coopControls.mask()===5,null,{timeout:3000});await waitHealth(h=>h.pressed===2);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{...L,id:1}]});
  await touch.waitForFunction(()=>__coopControls.mask()===4);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await touch.waitForFunction(()=>__coopControls.mask()===0);await waitHealth(h=>h.pressed===0);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...L,id:3}]});await touch.waitForFunction(()=>__coopControls.mask()===1);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...R,id:3}]});await touch.waitForFunction(()=>__coopControls.mask()===2,null,{timeout:3000});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
  await touch.waitForFunction(()=>__coopControls.mask()===0);await waitHealth(h=>h.pressed===0);
  await touch.screenshot({path:path.join(root,'local/touch-ui.png')});
  assert.deepEqual(errors,[]);console.log('RESULT: PASS - chat, presence badge, telemetry HUD, guest mouse, host and public guest browser UI, live video/images, role labels, quality bar, invitation, keyboard controls, gamepad (deadzone, D-pad, A, keyboard OR), 20 Hz input snapshots, 250 ms watchdog, ICE restart, WebRTC voice chat (both directions, push-to-talk, volume), save-state mirror and restore, WebSocket reconnect, touch D-pad (multi-touch, slide); no page errors');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});

// Two independent Chrome processes/profiles. The guest uses the public tunnel.
const fs=require('node:fs');const path=require('node:path');const {load}=require('../../plugins/index.cjs');
const root=path.resolve(__dirname,'../..'),session=JSON.parse(fs.readFileSync(path.join(root,'local/session.json')));
const browsers=[];const seconds=Number(process.env.MEASURE_SECONDS||60);
async function open(role,url,x){
  const browser=await load('playwright').chromium.launch({
    channel:'chrome',
    headless:false,
    chromiumSandbox:true,
    args:[
      `--window-position=${x},0`,
      '--window-size=710,820',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--disable-features=CalculateNativeWinOcclusion'
    ]
  });
  browsers.push(browser);
  const context=await browser.newContext({viewport:null});
  await context.addInitScript(()=>{
    window.coopMeasurement={frames:[],bytes:0,started:performance.now(),mode:'JPEG'};
    const NativeWebSocket=window.WebSocket;
    window.WebSocket=class extends NativeWebSocket{constructor(...args){super(...args);this.addEventListener('message',e=>{if(e.data instanceof Blob)window.coopMeasurement.bytes+=e.data.size})}};
    document.addEventListener('load',e=>{if(e.target.id==='screen')window.coopMeasurement.frames.push(performance.now())},true);
    window.addEventListener('DOMContentLoaded',()=>{
      const video=document.querySelector('#liveVideo');if(video&&video.requestVideoFrameCallback){const tick=()=>{window.coopMeasurement.videoFrames=(window.coopMeasurement.videoFrames||0)+1;video.requestVideoFrameCallback(tick)};video.requestVideoFrameCallback(tick)}
    });
  });
  const page=await context.newPage();await page.goto(url,{timeout:45000});await page.waitForFunction(()=>document.querySelector('#role').textContent.length>0,{timeout:15000});
  await page.evaluate(role=>{document.title=`${role==='host'?'PC 1 · Ateş':'PC 2 · Su'} · Yalıtılmış test`;const p=document.createElement('p');p.textContent=role==='host'?'TEST PC 1 · Ayrı Chrome süreci · Yerel ev sahibi':'TEST PC 2 · Ayrı Chrome süreci · İnternet tünelinden misafir';p.style.color='#f2d789';document.querySelector('header').after(p)},role);
  return {role,page};
}
async function close(){await Promise.all(browsers.map(b=>b.close().catch(()=>{})));process.exit(0)}process.on('SIGINT',close);process.on('SIGTERM',close);
(async()=>{
  const host=await open('host',session.hostUrl,0),guest=await open('guest',session.guestUrl,710);
  for(const {page} of [host,guest])await page.waitForFunction(()=>window.__coopVideo?.ready,{timeout:30000});
  if(process.env.START_LEVEL==='1'){const box=await host.page.locator('#liveVideo').boundingBox();await host.page.mouse.click(box.x+box.width*.5,box.y+box.height*.855)}
  await host.page.waitForTimeout(10000);
  for(const {page} of [host,guest])await page.evaluate(()=>{window.coopMeasurement.frames=[];window.coopMeasurement.bytes=0;window.coopMeasurement.started=performance.now();window.coopMeasurement.videoFrames=0;window.coopMeasurement.startPresented=window.__coopVideo.presentedFrames;window.coopMeasurement.startQuality=document.querySelector('#liveVideo').getVideoPlaybackQuality().toJSON?.()||{};window.__coopVideo.frameTimes=[]});
  console.log(`Two isolated Chrome processes opened. Measuring ${seconds}s...`);
  await host.page.waitForTimeout(seconds*1000);
  const reports=[];
  for(const {role,page}of [host,guest]){
    const metrics=await page.evaluate(async()=>{const m=window.coopMeasurement,elapsed=(performance.now()-m.started)/1000;const times=window.__coopVideo.frameTimes,gaps=times.slice(1).map((t,i)=>t.at-times[i].at).sort((a,b)=>a-b);let previous=m.startPresented;const buckets=Array.from({length:Math.floor(elapsed)},(_,i)=>{const end=m.started+(i+1)*1000;const records=times.filter(t=>t.at<end);const presented=records.length?records[records.length-1].presented:previous;const count=presented-previous;previous=presented;return count});const stats=[];if(window.__coopVideo.pc)for(const s of(await window.__coopVideo.pc.getStats()).values())if(s.type==='inbound-rtp'&&s.kind==='video')stats.push({framesPerSecond:s.framesPerSecond,framesDecoded:s.framesDecoded,framesDropped:s.framesDropped,jitter:s.jitter,packetsLost:s.packetsLost,frameWidth:s.frameWidth,frameHeight:s.frameHeight,bytesReceived:s.bytesReceived});return {seconds:elapsed,jpegFps:m.frames.length/elapsed,videoFps:(window.__coopVideo.presentedFrames-m.startPresented)/elapsed,callbackFps:(m.videoFrames||0)/elapsed,minOneSecondFps:Math.min(...buckets),oneSecondFps:buckets,frameGapP95Ms:gaps[Math.floor(gaps.length*.95)]||0,megabitsPerSecond:m.bytes*8/elapsed/1e6,videoReady:!!document.querySelector('#liveVideo')?.videoWidth,uiStatus:document.querySelector('#status').textContent,mode:document.querySelector('#transport')?.textContent||'JPEG',rtc:stats}});
    await page.screenshot({path:path.join(root,`local/sandbox-${role}.png`)});reports.push({role,...metrics});
  }
  fs.writeFileSync(path.join(root,'local/sandbox-performance.json'),JSON.stringify({time:new Date().toISOString(),scope:'Two isolated Chrome processes on one physical PC. Guest via public HTTPS tunnel; not two VMs or physical PCs.',reports},null,2));console.log(JSON.stringify(reports));
  const sharp=load('sharp');await sharp({create:{width:1420,height:900,channels:3,background:'#101714'}}).composite(await Promise.all(['host','guest'].map(async(role,i)=>({input:await sharp(path.join(root,`local/sandbox-${role}.png`)).resize({width:710,height:900,fit:'contain',background:'#101714'}).toBuffer(),left:i*710,top:0})))).png().toFile(path.join(root,'local/sandbox-both.png'));
  console.log('RESULT: Two clients open; local/sandbox-performance.json and local/sandbox-both.png saved.');
  console.log(reports.every(r=>r.minOneSecondFps>=30)?'30 FPS TARGET: PASS':'30 FPS TARGET: NOT MET');
  if(process.env.KEEP_OPEN==='0')await close();else setInterval(()=>{},60000);
})().catch(async e=>{console.error(e);await Promise.all(browsers.map(b=>b.close().catch(()=>{})));process.exit(1)});

const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {load}=require('../../plugins/index.cjs');
const {matches}=require('../../pipelines/index.cjs');
const {allowedKey}=require('../../core/input.cjs');
const {chromium}=load('playwright');
const WS=load('ws');
const root=path.resolve(__dirname,'../..'),local=path.join(root,'local');
fs.mkdirSync(local,{recursive:true});
const random=()=>crypto.randomBytes(24).toString('hex');
const hostToken=random();let guestToken=random(),publicUrl='',guest=null,lastFrame=null,browser,page,cdp,tunnel,closing=false;
let frames=0,inputs=0;const clients=new Set();
const diagnostics=[];
function flushFrame(ws){if(ws.readyState===1&&!ws.awaitingFrame&&lastFrame&&ws.frameNumber!==frames&&ws.bufferedAmount<150000){ws.awaitingFrame=true;ws.frameNumber=frames;ws.send(lastFrame,{binary:true})}}
const send=(ws,value)=>{if(ws.readyState===1)ws.send(JSON.stringify(value))};
function invite(){return publicUrl?`${publicUrl}/#${guestToken}`:''}
function publish(){const state={hostUrl:`http://127.0.0.1:4183/#${hostToken}`,guestUrl:invite(),pid:process.pid,gameUrl:page?.url(),startedAt:new Date().toISOString()};fs.writeFileSync(path.join(local,'session.json'),JSON.stringify(state,null,2));for(const ws of clients)if(ws.role==='host')send(ws,{type:'invite',url:invite()});}
function presence(){for(const ws of clients)send(ws,{type:'presence',guest:!!guest})}
let inputQueue=Promise.resolve();
function enqueue(fn){inputQueue=inputQueue.then(fn).catch(e=>console.error('Input:',e.message))}
function release(ws){for(const code of ws.held){const key=allowedKey(ws.role,code);if(key)enqueue(()=>page.keyboard.up(key))}ws.held.clear()}
const html=fs.readFileSync(path.join(root,'shared/index.html'));
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  if(u.pathname==='/health'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ready:!!cdp,frames,inputs,guest:!!guest}));return}
  if(u.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return}
  res.writeHead(404);res.end();
});
const wss=new WS.Server({noServer:true,maxPayload:2048});
server.on('upgrade',(req,socket,head)=>{
  const u=new URL(req.url,'http://localhost');const token=u.searchParams.get('token');
  const role=matches(token,hostToken)?'host':matches(token,guestToken)?'guest':null;
  if(u.pathname!=='/play'||!role||!cdp){socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');return}
  wss.handleUpgrade(req,socket,head,ws=>{ws.role=role;wss.emit('connection',ws)});
});
wss.on('connection',ws=>{
  if(ws.role==='guest'&&guest){ws.close(4001,'Seat occupied');return}
  if(ws.role==='host'&&[...clients].some(c=>c.role==='host')){ws.close(4001,'Host connected');return}
  ws.held=new Set();ws.lastBeat=Date.now();clients.add(ws);if(ws.role==='guest')guest=ws;
  send(ws,{type:'hello',role:ws.role});if(ws.role==='host')send(ws,{type:'invite',url:invite()});presence();flushFrame(ws);
  let messages=0,windowStart=Date.now();
  ws.on('message',raw=>{
    if(Date.now()-windowStart>1000){messages=0;windowStart=Date.now()}if(++messages>80){release(ws);ws.close(4008,'Rate limit');return}
    let m;try{m=JSON.parse(raw)}catch{return}if(!m||typeof m!=='object')return;
    if(m.type==='frameAck'){ws.awaitingFrame=false;flushFrame(ws);return}
    if(m.type==='inspect'&&ws.role==='host')enqueue(async()=>send(ws,{type:'inspection',data:{frames:page.frames().map(f=>new URL(f.url()||'about:blank').pathname),visible:await page.locator('body').innerText(),errors:diagnostics.slice(-10)}}));
    if(m.type==='reload'&&ws.role==='host')enqueue(async()=>{for(const client of clients)release(client);await page.reload({waitUntil:'domcontentloaded'})});
    if(m.type==='heartbeat'){ws.lastBeat=Date.now();if(Array.isArray(m.held))for(const code of [...ws.held])if(!m.held.includes(code)){ws.held.delete(code);enqueue(()=>page.keyboard.up(allowedKey(ws.role,code)))}return}
    if(m.type==='key'){
      const key=allowedKey(ws.role,m.code);if(!key||typeof m.down!=='boolean')return;
      ws.lastBeat=Date.now();if(m.down&&!ws.held.has(m.code)){ws.held.add(m.code);inputs++;enqueue(()=>page.keyboard.down(key))}else if(!m.down&&ws.held.has(m.code)){ws.held.delete(m.code);inputs++;enqueue(()=>page.keyboard.up(key))}
    }
    if(m.type==='click'&&ws.role==='host'&&Number.isFinite(m.x)&&Number.isFinite(m.y)&&m.x>=0&&m.x<=1&&m.y>=0&&m.y<=1)enqueue(()=>page.mouse.click(m.x*960,m.y*720));
    if(m.type==='rotate'&&ws.role==='host'){if(guest){release(guest);guest.close(4001,'Invitation replaced')}guest=null;guestToken=random();publish();presence()}
  });
  ws.on('close',()=>{release(ws);clients.delete(ws);if(guest===ws)guest=null;presence()});ws.on('error',()=>{});
});
const watchdog=setInterval(()=>{for(const ws of clients)if(Date.now()-ws.lastBeat>1500)release(ws)},200);
async function start(){
  browser=await chromium.launchPersistentContext(path.join(local,'chrome-profile'),{channel:'chrome',headless:true,viewport:{width:960,height:720},deviceScaleFactor:1,args:['--autoplay-policy=no-user-gesture-required']});
  page=await browser.newPage();
  page.on('pageerror',e=>diagnostics.push(e.message));
  page.on('requestfailed',r=>diagnostics.push(r.url().split('?')[0]+' '+r.failure()?.errorText));
  page.on('popup',p=>p.close());
  cdp=await page.context().newCDPSession(page);
  cdp.on('Page.screencastFrame',async event=>{cdp.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(()=>{});lastFrame=Buffer.from(event.data,'base64');frames++;for(const ws of clients)flushFrame(ws)});
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:45,maxWidth:960,maxHeight:720,everyNthFrame:3});
  await new Promise(resolve=>server.listen(4183,'127.0.0.1',resolve));
  publish();console.log('Local host ready. Session details: local/session.json');
  await page.goto('https://html5.gamedistribution.com/a55c9cc9c21e4fc683c8c6857f3d0c75/',{waitUntil:'domcontentloaded',timeout:60000});
  publish();
  // Use only the distributor's visible controls. The host handles any consent choices.
  if(process.env.NO_TUNNEL!=='1'){
    tunnel=spawn(path.join(local,'cloudflared.exe'),['tunnel','--url','http://127.0.0.1:4183','--no-autoupdate','--protocol','http2'],{windowsHide:true});
    const log=fs.createWriteStream(path.join(local,'tunnel.log'),{flags:'w'});
    for(const stream of [tunnel.stdout,tunnel.stderr])stream.on('data',chunk=>{log.write(chunk);const found=chunk.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);if(found){publicUrl=found[0];publish();console.log('Public invitation ready. See local/session.json')}});
    tunnel.on('error',e=>console.error('Tunnel:',e.message));
  }
  setInterval(()=>page.screenshot({path:path.join(local,'game-latest.jpg'),type:'jpeg',quality:70}).catch(()=>{}),5000).unref();
}
async function stop(){if(closing)return;closing=true;clearInterval(watchdog);for(const ws of clients){release(ws);ws.close()}tunnel?.kill();await browser?.close();server.close();process.exit(0)}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
start().catch(async e=>{console.error(e);await stop()});

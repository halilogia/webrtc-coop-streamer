process.on('uncaughtException', err => console.error('Session uncaught:', err.message));
process.on('unhandledRejection', reason => console.error('Session unhandled rejection:', reason));
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {load}=require('../../plugins/index.cjs');
const {matches}=require('../../pipelines/index.cjs');
const {allowedKey, resolveBitmask, MASK_KEYS, isInputStale}=require('../../core/input.cjs');
const {pickSaveEntries, serializeSave, parseSave, sameEntries, restoreScript}=require('../../core/save.cjs');
const {createStream}=require('../stream/index.cjs');
const {isAdUrl}=require('../../core/adblock.cjs');
const {normalizeChat}=require('../../core/chat.cjs');
const {screencastSize}=require('../../core/screencast.cjs');
const {chromium}=load('playwright');
const WS=load('ws');
const root=path.resolve(__dirname,'../..'),local=path.join(root,'local');
fs.mkdirSync(local,{recursive:true});
const random=()=>crypto.randomBytes(24).toString('hex');
const VIEWPORT={width:1280,height:960};
const resumed=process.env.RESUME_SESSION==='1'?JSON.parse(fs.readFileSync(path.join(local,'session.json'),'utf8')):null;
const hostToken=resumed?new URL(resumed.hostUrl).hash.slice(1):random();let guestToken=resumed?new URL(resumed.guestUrl).hash.slice(1):random(),publicUrl=resumed&&!resumed.guestUrl.includes('api.trycloudflare.com')?new URL(resumed.guestUrl).origin:'',guest=null,lastFrame=null,browser,page,cdp,tunnel,closing=false,video,capturing=true;
if(process.env.TUNNEL_URL)publicUrl=new URL(process.env.TUNNEL_URL).origin;
let frames=0,inputs=0,clicks=0,adsBlocked=0;const clients=new Set(),chatLog=[];
const diagnostics=[];
// Save-state mirror: the persistent Chrome profile keeps the game's localStorage; local/save.json is a readable backup of it.
const savePath=path.join(local,'save.json');
const localGamePath=path.join(local,'game','game.html');
const localGamesDir=path.join(local,'games');
const GAMES = [
  { id: 'forest', name: '1. Orman Tapınağı', subtitle: 'Forest Temple (Klasik)', url: fs.existsSync(path.join(localGamesDir,'forest','game.html')) ? 'http://127.0.0.1:4183/games/forest/game.html' : 'http://127.0.0.1:4183/game/game.html' },
  { id: 'light', name: '2. Işık Tapınağı', subtitle: 'Light Temple (Aynalar & Işınlar)', url: 'http://127.0.0.1:4183/games/light/index.html' },
  { id: 'ice', name: '3. Buz Tapınağı', subtitle: 'Ice Temple (Buz Mekaniği)', url: 'http://127.0.0.1:4183/games/ice/index.html' },
  { id: 'crystal', name: '4. Kristal Tapınağı', subtitle: 'Crystal Temple (Portallar)', url: 'http://127.0.0.1:4183/games/crystal/index.html' },
  { id: 'elements', name: '5. Elementler', subtitle: 'Elements (Dev Dünya)', url: 'http://127.0.0.1:4183/games/elements/index.html' },
  { id: 'fairytales', name: '6. Peri Masalları', subtitle: 'Fairy Tales (Uçan Periler)', url: 'http://127.0.0.1:4183/games/fairytales/index.html' }
];
let currentGameId = 'forest';

async function loadGame(gameId) {
  const g = GAMES.find(x => x.id === gameId);
  if (!g || !page) return;
  currentGameId = g.id;
  for (const client of clients) {
    release(client);
    send(client, { type: 'gameChanged', gameId: g.id, gameName: g.name, gameSubtitle: g.subtitle });
  }
  await page.goto(g.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  publish();
}
function loadSave(){for(const file of [savePath,savePath+'.bak']){try{const entries=parseSave(fs.readFileSync(file,'utf8'));if(entries)return entries}catch{}}return null}
let lastSave=loadSave(),savedAt='',saving=false;
function flushFrame(ws){
  if(ws.readyState===1&&!ws.videoReady&&!ws.awaitingFrame){
    if(lastFrame&&ws.frameNumber!==frames&&ws.bufferedAmount<150000){
      ws.awaitingFrame=true;ws.frameNumber=frames;ws.send(lastFrame,{binary:true});
      clearTimeout(ws.frameAckTimer);
      ws.frameAckTimer=setTimeout(()=>{ws.awaitingFrame=false;},1500);
    }else if(!lastFrame&&page){
      page.screenshot({type:'jpeg',quality:50}).then(buf=>{
        lastFrame=buf;frames++;
        if(ws.readyState===1&&!ws.awaitingFrame){
          ws.awaitingFrame=true;ws.frameNumber=frames;ws.send(buf,{binary:true});
          clearTimeout(ws.frameAckTimer);
          ws.frameAckTimer=setTimeout(()=>{ws.awaitingFrame=false;},1500);
        }
      }).catch(()=>{});
    }
  }
}
const send=(ws,value)=>{if(ws.readyState===1)ws.send(JSON.stringify(value))};
function invite(){return publicUrl?`${publicUrl}/#${guestToken}`:''}
function publish(){const state={hostUrl:`http://127.0.0.1:4183/#${hostToken}`,guestUrl:invite(),pid:process.pid,gameUrl:page?.url(),startedAt:new Date().toISOString()};fs.writeFileSync(path.join(local,'session.json'),JSON.stringify(state,null,2));for(const ws of clients)if(ws.role==='host')send(ws,{type:'invite',url:invite()});}
function presence(){const host=[...clients].some(c=>c.role==='host');for(const ws of clients)send(ws,{type:'presence',guest:!!guest,host})}
// The JPEG fallback uses the sharpest scale any fallback viewer asked for; WebRTC viewers do not need screencast frames.
let castKey='';
function applyScreencast(){
  if(!cdp)return;
  const viewers=[...clients].filter(ws=>!ws.videoReady);
  if(!viewers.length){if(capturing){capturing=false;castKey='';cdp.send('Page.stopScreencast').catch(()=>{})}return}
  const {maxWidth,maxHeight}=screencastSize(VIEWPORT,Math.min(...viewers.map(ws=>ws.scale||1.333)));
  const key=maxWidth+'x'+maxHeight;
  if(capturing&&key===castKey)return;
  capturing=true;castKey=key;
  cdp.send('Page.stopScreencast').catch(()=>{}).then(()=>cdp.send('Page.startScreencast',{format:'jpeg',quality:45,maxWidth,maxHeight,everyNthFrame:3})).catch(()=>{});
}
let inputQueue=Promise.resolve();
function enqueue(fn){inputQueue=inputQueue.then(fn).catch(e=>console.error('Input:',e.message))}
function release(ws){
  if(ws.currentMask){
    const keys=resolveBitmask(ws.role,ws.currentMask);
    for(const k of keys)enqueue(()=>page.keyboard.up(k));
    ws.currentMask=0;
  }
  for(const code of ws.held){const key=allowedKey(ws.role,code);if(key)enqueue(()=>page.keyboard.up(key))}
  ws.held.clear();
}
function saveStatus(){return {type:'saveStatus',savedAt:savedAt||null,keys:Object.keys(lastSave||{}).length}}
async function readSave(){
  const all={};
  for(const frame of page.frames()){
    if(!/^https?:/.test(frame.url()))continue;
    try{Object.assign(all,await frame.evaluate(()=>{const o={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);o[k]=localStorage.getItem(k)}return o}))}catch{}
  }
  return pickSaveEntries(all);
}
async function syncSave(){
  if(saving||!page)return;saving=true;
  try{
    const entries=await readSave();
    // An empty read (page still loading) never overwrites an existing backup.
    if(!Object.keys(entries).length||sameEntries(entries,lastSave||{}))return;
    const tmp=savePath+'.tmp';
    fs.writeFileSync(tmp,serializeSave(entries));
    if(fs.existsSync(savePath))fs.copyFileSync(savePath,savePath+'.bak');
    fs.renameSync(tmp,savePath);
    lastSave=entries;savedAt=new Date().toISOString();
    for(const ws of clients)if(ws.role==='host')send(ws,saveStatus());
  }catch(e){console.error('Save sync:',/** @type {any} */ (e).message)}
  finally{saving=false}
}
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  if(u.pathname==='/diagnostic.jpg'){
    if(page){
      page.screenshot({type:'jpeg',quality:60}).then(buf=>{
        res.setHeader('Content-Type','image/jpeg');
        res.end(buf);
      }).catch(e=>{res.writeHead(500);res.end(e.message);});
      return;
    }
    res.writeHead(404);res.end();return;
  }
  if(u.pathname==='/health'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ready:!!cdp,frames,inputs,clicks,adsBlocked,guest:!!guest,pressed:[...clients].reduce((n,c)=>n+resolveBitmask(c.role,c.currentMask).length+c.held.size,0),save:{keys:Object.keys(lastSave||{}).length,savedAt:savedAt||null}}));return}
  if(u.pathname==='/mask.js'){res.setHeader('Content-Type','text/javascript; charset=utf-8');res.end(fs.readFileSync(path.join(root,'core/mask.cjs')));return}
  if(u.pathname==='/save.json'){if(!matches(u.searchParams.get('token'),hostToken)){res.writeHead(403);res.end();return}res.setHeader('Content-Type','application/json');res.end(fs.existsSync(savePath)?fs.readFileSync(savePath):'{}');return}
  if(u.pathname==='/stream.js'){res.setHeader('Content-Type','text/javascript; charset=utf-8');res.end(fs.readFileSync(path.join(root,'shared/stream.js')));return}
  if(u.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fs.readFileSync(path.join(root,'shared/index.html')));return}
  if(u.pathname==='/favicon.ico'){
    const icoPath=path.join(local,'game/icon-60x60.png');
    if(fs.existsSync(icoPath)){res.setHeader('Content-Type','image/png');res.end(fs.readFileSync(icoPath));return}
    res.writeHead(204);res.end();return;
  }
  if(u.pathname.startsWith('/games/')){
    const rel=decodeURIComponent(u.pathname.slice('/games/'.length));
    let filePath=path.join(local,'games',rel.split('?')[0]);
    if(fs.existsSync(filePath)&&fs.statSync(filePath).isDirectory()){
      filePath=path.join(filePath,'index.html');
    }
    if(!fs.existsSync(filePath)||!fs.statSync(filePath).isFile()){
      const parts=rel.split('/');
      const gameFolder=path.join(local,'games',parts[0]);
      const base=path.basename(filePath);
      const candidates=[
        path.join(gameFolder,base),
        path.join(gameFolder,'assets',base),
        path.join(gameFolder,'assets/images',base),
        path.join(gameFolder,'data',base),
        path.join(gameFolder,'js',base)
      ];
      for(const c of candidates){if(fs.existsSync(c)&&fs.statSync(c).isFile()){filePath=c;break;}}
    }
    if(fs.existsSync(filePath)&&fs.statSync(filePath).isFile()){
      const ext=path.extname(filePath).toLowerCase();
      const mimeTypes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.mp3':'audio/mpeg','.ogg':'audio/ogg','.wav':'audio/wav','.m4a':'audio/mp4','.aac':'audio/aac','.css':'text/css; charset=utf-8','.woff':'font/woff','.woff2':'font/woff2'};
      res.setHeader('Content-Type',mimeTypes[ext]||'application/octet-stream');
      res.end(fs.readFileSync(filePath));
      return;
    }
    if(u.pathname.includes('.json')){res.setHeader('Content-Type','application/json');res.end('{}');return}
    res.writeHead(404);res.end();return;
  }
  if(u.pathname.startsWith('/game/')){
    const rel=decodeURIComponent(u.pathname.slice('/game/'.length))||'game.html';
    let filePath=path.join(local,'game',rel.split('?')[0]);
    if(!fs.existsSync(filePath)||!fs.statSync(filePath).isFile()){
      const base=path.basename(filePath);
      const candidates=[
        path.join(local,'game',base),
        path.join(local,'game/assets',base),
        path.join(local,'game/assets/images',base),
        path.join(local,'game/img.gamedistribution.com',base),
        path.join(local,'game/cdn.fbrq/@azerion/splash/assets/images',base)
      ];
      for(const c of candidates){if(fs.existsSync(c)&&fs.statSync(c).isFile()){filePath=c;break;}}
    }
    if(fs.existsSync(filePath)&&fs.statSync(filePath).isFile()){
      const ext=path.extname(filePath).toLowerCase();
      const mimeTypes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.mp3':'audio/mpeg','.ogg':'audio/ogg','.wav':'audio/wav','.m4a':'audio/mp4','.aac':'audio/aac','.css':'text/css; charset=utf-8','.woff':'font/woff','.woff2':'font/woff2'};
      res.setHeader('Content-Type',mimeTypes[ext]||'application/octet-stream');
      res.end(fs.readFileSync(filePath));
      return;
    }
    if(u.pathname.includes('.json')){res.setHeader('Content-Type','application/json');res.end('{}');return}
    res.writeHead(404);res.end();return;
  }
  res.writeHead(404);res.end();
});
const wss=new WS.Server({noServer:true,maxPayload:32768});
server.on('upgrade',(req,socket,head)=>{
  const u=new URL(req.url,'http://localhost');const token=u.searchParams.get('token');
  const role=matches(token,hostToken)?'host':matches(token,guestToken)?'guest':null;
  if(u.pathname!=='/play'||!role||!cdp){socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');return}
  wss.handleUpgrade(req,socket,head,ws=>{ws.role=role;wss.emit('connection',ws)});
});
wss.on('connection',ws=>{
  if(ws.role==='host'){
    const oldHost=[...clients].find(c=>c.role==='host'&&c!==ws);
    if(oldHost){console.log('Reconnecting host session...');release(oldHost);clients.delete(oldHost);oldHost.close(4001,'Replaced by new host');}
  }
  if(ws.role==='guest'&&guest&&guest!==ws){
    console.log('Reconnecting guest session...');release(guest);clients.delete(guest);guest.close(4001,'Replaced by new guest');guest=null;
  }
  ws.held=new Set();ws.isAlive=true;ws.on('pong',()=>{ws.isAlive=true});ws.lastBeat=Date.now();ws.epoch=crypto.randomUUID();ws.currentMask=0;clients.add(ws);if(ws.role==='guest')guest=ws;
  send(ws,{type:'hello',role:ws.role,epoch:ws.epoch,currentGame:currentGameId,games:GAMES.map(g=>({id:g.id,name:g.name,subtitle:g.subtitle}))});send(ws,{type:'chatHistory',messages:chatLog});if(ws.role==='host'){send(ws,{type:'invite',url:invite()});send(ws,saveStatus())}presence();flushFrame(ws);
  let messages=0,windowStart=Date.now();
  ws.consume=raw=>{
    if(Date.now()-windowStart>1000){messages=0;windowStart=Date.now()}if(++messages>80){release(ws);ws.close(4008,'Rate limit');return}
    let m;try{m=JSON.parse(raw)}catch{return}if(!m||typeof m!=='object')return;
    if(m.type==='inputState'){
      if(m.epoch!==ws.epoch)return;
      if(typeof m.seq!=='number'||m.seq<=(ws.lastSeq??-1))return;
      ws.lastSeq=m.seq;ws.lastBeat=Date.now();
      const newMask=(m.buttons||0)&0x07;
      const oldMask=ws.currentMask||0;
      if(newMask!==oldMask){
        const changed=newMask^oldMask;
        const mapping=MASK_KEYS[ws.role];
        if(mapping){
          if(changed&1){const k=mapping[1];enqueue(()=>(newMask&1?page.keyboard.down(k):page.keyboard.up(k)));}
          if(changed&2){const k=mapping[2];enqueue(()=>(newMask&2?page.keyboard.down(k):page.keyboard.up(k)));}
          if(changed&4){const k=mapping[4];enqueue(()=>(newMask&4?page.keyboard.down(k):page.keyboard.up(k)));}
          ws.currentMask=newMask;
          inputs++;
        }
      }
      return;
    }
    if(m.type==='chat'){const msg=normalizeChat(ws.role,m.text);if(msg){chatLog.push(msg);if(chatLog.length>50)chatLog.shift();for(const c of clients)send(c,msg)}return}
    if(m.type==='rtcStart'){video.start(ws).catch(()=>{});return}
    if(m.type==='rtcAnswer'){video.answer(ws,m.answer).catch(()=>{});return}
    if(m.type==='rtcIce'){video.ice(ws,m.candidate).catch(()=>{});return}
    if(m.type==='rtcRestart'){if(Date.now()-(ws.lastRestart||0)>1000){ws.lastRestart=Date.now();video.restart(ws).catch(()=>{})}return}
    if(m.type==='rtcReady'){ws.videoReady=true;applyScreencast();return}
    if(m.type==='rtcFallback'){video.close(ws).catch(()=>{}).then(applyScreencast);return}
    if(m.type==='setQuality'){
      const scale=Number(m.scale),bitrate=Number(m.bitrate),fps=Number(m.fps);
      if(scale>=0.5&&scale<=3.0&&bitrate>=300000&&bitrate<=10000000&&fps>=15&&fps<=60){
        ws.scale=scale;applyScreencast();
        video.setQuality(ws,{scaleResolutionDownBy:scale,maxBitrate:bitrate,maxFramerate:fps}).catch(()=>{});
        send(ws,{type:'qualityChanged',mode:m.mode||'auto',label:m.label||'',scale,bitrate,fps});
      }
      return;
    }
    if(m.type==='ping'){send(ws,{type:'pong',at:m.at});return}
    if((m.type==='key'||m.type==='heartbeat')&&m.seq!==undefined){if(!Number.isSafeInteger(m.seq)||m.seq<0||m.seq<=(ws.lastSeq??-1))return;ws.lastSeq=m.seq}
    if(m.type==='frameAck'){ws.awaitingFrame=false;flushFrame(ws);return}
    if(m.type==='inspect'&&ws.role==='host')enqueue(async()=>send(ws,{type:'inspection',data:{frames:page.frames().map(f=>new URL(f.url()||'about:blank').pathname),visible:await page.locator('body').innerText(),errors:diagnostics.slice(-10),video:await Promise.all([...clients].map(async client=>({role:client.role,stats:await video.inspect(client),voice:await video.inspectVoice(client)})))}}));
    if(m.type==='switchGame'&&ws.role==='host'&&typeof m.gameId==='string'){enqueue(()=>loadGame(m.gameId));return;}
    if(m.type==='reload'&&ws.role==='host')enqueue(async()=>{for(const client of clients)release(client);await page.reload({waitUntil:'domcontentloaded'})});
    if(m.type==='heartbeat'){ws.lastBeat=Date.now();if(Array.isArray(m.held)){for(const code of [...ws.held])if(!m.held.includes(code)){ws.held.delete(code);enqueue(()=>page.keyboard.up(allowedKey(ws.role,code)))}for(const code of m.held.slice(0,3)){const key=allowedKey(ws.role,code);if(key&&!ws.held.has(code)){ws.held.add(code);enqueue(()=>page.keyboard.down(key))}}}return}
    if(m.type==='key'){
      const key=allowedKey(ws.role,m.code);if(!key||typeof m.down!=='boolean')return;
      ws.lastBeat=Date.now();if(m.down&&!ws.held.has(m.code)){ws.held.add(m.code);inputs++;enqueue(()=>page.keyboard.down(key))}else if(!m.down&&ws.held.has(m.code)){ws.held.delete(m.code);inputs++;enqueue(()=>page.keyboard.up(key))}
    }
    if(m.type==='click'&&Number.isFinite(m.x)&&Number.isFinite(m.y)&&m.x>=0&&m.x<=1&&m.y>=0&&m.y<=1){clicks++;enqueue(()=>page.mouse.click(m.x*VIEWPORT.width,m.y*VIEWPORT.height))}
    if(m.type==='rotate'&&ws.role==='host'){if(guest){release(guest);guest.close(4001,'Invitation replaced')}guest=null;guestToken=random();publish();presence()}
  };
  ws.on('message',ws.consume);
  ws.on('close',()=>{release(ws);video.close(ws).catch(()=>{});clients.delete(ws);if(guest===ws)guest=null;presence();applyScreencast()});ws.on('error',()=>{});
});
// Any inputState, snapshot, key or heartbeat refreshes lastBeat; a client silent for INPUT_TIMEOUT_MS cannot keep keys down.
const watchdog=setInterval(()=>{const now=Date.now();for(const ws of clients)if((ws.currentMask||ws.held.size)&&isInputStale(now,ws.lastBeat))release(ws)},50);
// Half-open sockets (sleeping laptop, dropped Wi-Fi) are terminated so the same seat can reconnect quickly.
const keepalive=setInterval(()=>{for(const ws of clients){if(ws.isAlive===false){ws.terminate();continue}ws.isAlive=false;try{ws.ping()}catch{}}},5000);
const saver=setInterval(syncSave,3000);saver.unref();
async function start(){
  browser=await chromium.launchPersistentContext(path.join(local,'chrome-profile'),{channel:'chrome',headless:true,viewport:VIEWPORT,deviceScaleFactor:1.5,ignoreDefaultArgs:['--mute-audio'],args:['--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--disable-features=CalculateNativeWinOcclusion']});
  page=await browser.newPage();
  await page.addInitScript(()=>{
    window.playBtn=false;
    window.fbrqSA=true;
    const OrigAC=window.AudioContext||window.webkitAudioContext;
    if(OrigAC&&!window.__audioHooked){
      window.__audioHooked=true;
      window.AudioContext=window.webkitAudioContext=class extends OrigAC{
        constructor(...args){
          super(...args);
          try{
            const dest=this.createMediaStreamDestination();
            this.__coopDest=dest;
            window.__coopAudioTrack=dest.stream.getAudioTracks()[0];
          }catch(e){}
        }
      };
      const origConnect=AudioNode.prototype.connect;
      /** @type {any} */ (AudioNode.prototype).connect=function(destination,outputIndex,inputIndex){
        if(this.context&&this.context.__coopDest&&destination===this.context.destination){
          try{return /** @type {any} */ (origConnect).call(this,this.context.__coopDest,outputIndex,inputIndex);}catch(e){}
        }
        return /** @type {any} */ (origConnect).apply(this,arguments);
      };
    }
  });
  // Restore the backup into any origin whose game keys are missing (e.g. a wiped Chrome profile) before the game boots.
  if(lastSave&&Object.keys(lastSave).length)await page.addInitScript({content:restoreScript(lastSave)});
  page.on('pageerror',e=>diagnostics.push(e.message));
  page.on('requestfailed',r=>diagnostics.push(r.url().split('?')[0]+' '+r.failure()?.errorText));
  page.on('popup',p=>p.close());
  await page.route(url=>isAdUrl(url.href),route=>{adsBlocked++;route.abort('blockedbyclient').catch(()=>{})});
  video=await createStream(page,send);
  cdp=await page.context().newCDPSession(page);
  await cdp.send('Page.enable').catch(()=>{});
  cdp.on('Page.screencastFrame',async event=>{cdp.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(()=>{});lastFrame=Buffer.from(event.data,'base64');frames++;for(const ws of clients)flushFrame(ws)});
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:45,maxWidth:VIEWPORT.width,maxHeight:VIEWPORT.height,everyNthFrame:3});
  castKey=VIEWPORT.width+'x'+VIEWPORT.height;
  setInterval(applyScreencast,500).unref();
  await new Promise(resolve=>server.listen(4183,'127.0.0.1',()=>resolve(null)));
  publish();console.log('Local host ready. Session details: local/session.json');
  await loadGame('forest');
  // Use only the distributor's visible controls. The host handles any consent choices.
  function startTunnel() {
    if(closing||process.env.NO_TUNNEL==='1'||process.env.TUNNEL_URL)return;
    tunnel=spawn(path.join(local,'cloudflared.exe'),['tunnel','--url','http://127.0.0.1:4183','--no-autoupdate'],{windowsHide:true});
    const log=fs.createWriteStream(path.join(local,'tunnel.log'),{flags:'a'});
    for(const stream of [tunnel.stdout,tunnel.stderr])stream.on('data',chunk=>{
      log.write(chunk);
      const found=chunk.toString().match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/);
      if(found){publicUrl=found[0];publish();console.log('Public invitation ready. See local/session.json')}
    });
    tunnel.on('error',e=>console.error('Tunnel:',e.message));
    tunnel.on('exit',code=>{
      if(!closing&&!publicUrl){
        console.log('Tunnel exited, retrying in 2s...');
        setTimeout(startTunnel,2000);
      }
    });
  }
  startTunnel();
}
async function stop(){if(closing)return;closing=true;clearInterval(watchdog);clearInterval(keepalive);clearInterval(saver);await syncSave().catch(()=>{});for(const ws of clients){release(ws);ws.close()}tunnel?.kill();await browser?.close();server.close();process.exit(0)}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
start().catch(async e=>{console.error(e);await stop()});

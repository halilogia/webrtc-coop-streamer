// Exercise the same invitation protocol as a browser, without OS input injection.
const fs=require('node:fs');const path=require('node:path');const {load}=require('../../plugins/index.cjs');
const WS=load('ws').WebSocket||load('ws');
const root=path.resolve(__dirname,'../..');const session=JSON.parse(fs.readFileSync(path.join(root,'local/session.json')));
const [role='host',action='observe',a,b]=process.argv.slice(2);const url=new URL(role==='guest'?session.guestUrl:session.hostUrl);
const token=url.hash.slice(1);url.hash='';url.pathname='/play';url.searchParams.set('token',token);url.protocol=url.protocol==='https:'?'wss:':'ws:';
const ws=new WS(url);let latest,frames=0;let held=[];
const timer=setTimeout(()=>{console.error('Probe timeout');ws.terminate();process.exitCode=1},20000);
const send=m=>ws.send(JSON.stringify(m));
ws.on('message',(data,binary)=>{if(binary){latest=data;frames++;send({type:'frameAck'});return}const m=JSON.parse(data);if(m.type==='inspection')console.log(JSON.stringify(m.data));if(m.type==='hello'){
  console.log('ROLE',m.role);
  if(action==='click')send({type:'click',x:Number(a)/960,y:Number(b)/720});
  if(action==='inspect'||action==='reload')send({type:action});
  if(action==='key'){held=[a];send({type:'key',code:a,down:true});setTimeout(()=>{send({type:'key',code:a,down:false});held=[]},Number(b)||300)}
  setTimeout(()=>{if(latest)fs.writeFileSync(path.join(root,'local/probe.jpg'),latest);console.log('FRAMES',frames,'BYTES',latest?.length||0);ws.close()},action==='click'?6000:3500);
}});
const beat=setInterval(()=>{if(ws.readyState===1)send({type:'heartbeat',held})},300);
ws.on('error',e=>{console.error(e.message);process.exitCode=1});ws.on('close',code=>{clearTimeout(timer);clearInterval(beat);if(!latest)process.exitCode=1;console.log('CLOSE',code)});

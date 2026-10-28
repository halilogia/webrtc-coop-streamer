const crypto=require('node:crypto');
// Capture only the publisher's game canvas. Never request desktop or camera; the only extra audio is the players' voice,
// which each viewer sends over its own connection and this page relays to the other viewer.
async function createStream(page,send){
  const peers=new Map();
  await page.context().exposeBinding('__coopSignal',({frame},id,event)=>{
    const ws=peers.get(id);if(!ws||ws.rtcFrame!==frame||ws.readyState!==1)return;
    if(event?.type==='ice')send(ws,{type:'rtcIce',candidate:event.candidate});
  });
  await page.context().exposeBinding('__coopInput',({frame},id,raw)=>{
    const ws=peers.get(id);if(ws&&ws.rtcFrame===frame&&ws.readyState===1&&typeof raw==='string'&&raw.length<=2048)ws.consume?.(raw);
  });
  async function close(ws){
    const id=ws.rtcId;peers.delete(id);ws.rtcId=null;ws.videoReady=false;
    if(ws.rtcFrame)await ws.rtcFrame.evaluate(id=>{
      const entry=globalThis.__coopPeers?.get(id);
      if(entry){
        entry.pc?.close();
        entry.stream?.getTracks().forEach(t=>t.stop());
        entry.audioStream?.getTracks().forEach(t=>t.stop());
        entry.voiceSink?.remove();
        globalThis.__coopPeers.delete(id);
        globalThis.__coopRelayVoice?.();
      }
    },id).catch(()=>{});
    ws.rtcFrame=null;ws.rtcStarting=false;
  }
  async function setQuality(ws,{scaleResolutionDownBy,maxBitrate,maxFramerate}){
    if(!ws.rtcId||!ws.rtcFrame)return;
    await ws.rtcFrame.evaluate(async({id,scale,bitrate,fps})=>{
      const entry=globalThis.__coopPeers?.get(id);
      if(!entry||!entry.videoSender)return;
      const params=entry.videoSender.getParameters();
      if(!params.encodings||!params.encodings.length)params.encodings=[{}];
      if(scale!==undefined)params.encodings[0].scaleResolutionDownBy=scale;
      if(bitrate!==undefined)params.encodings[0].maxBitrate=bitrate;
      if(fps!==undefined)params.encodings[0].maxFramerate=fps;
      params.degradationPreference='maintain-framerate';
      await entry.videoSender.setParameters(params);
    },{id:ws.rtcId,scale:scaleResolutionDownBy,bitrate:maxBitrate,fps:maxFramerate}).catch(()=>{});
  }
  async function start(ws){
    if(ws.rtcStarting||ws.rtcId)return;ws.rtcStarting=true;
    try{
      let frame;
      for(let attempt=0;attempt<20;attempt++){
        for(const candidate of page.frames()){
          const hasCanvas=await candidate.evaluate(()=>{
            const c=document.querySelector('#container canvas')||[...document.querySelectorAll('canvas')].find(c=>c.isConnected&&c.width>=600);
            return !!c;
          }).catch(()=>false);
          if(hasCanvas){frame=candidate;break;}
        }
        if(frame)break;
        await new Promise(r=>setTimeout(r,250));
      }
      if(!frame){ws.rtcStarting=false;return;}
      const id=crypto.randomUUID();ws.rtcFrame=frame;ws.rtcId=id;peers.set(id,ws);
      const {offer,voiceMid}=await frame.evaluate(async id=>{
        const canvas=document.querySelector('#container canvas')||[...document.querySelectorAll('canvas')].filter(c=>c.isConnected&&c.width>=600&&c.height>=400).sort((a,b)=>b.width*b.height-a.width*a.height)[0]||[...document.querySelectorAll('canvas')].filter(c=>c.isConnected&&c.width>=300&&c.height>=200)[0];
        if(!canvas)throw new Error('Game canvas not ready');
        const stream=/** @type {any} */ (canvas).captureStream(60);
        const pc=new RTCPeerConnection({iceServers:[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302','stun:stun.cloudflare.com:3478']}]});
        globalThis.__coopPeers??=new Map();
        // Voice relay: every viewer's voice receiver feeds the other viewer's voice sender (no mixing, two seats only).
        globalThis.__coopRelayVoice??=()=>{
          const entries=[...globalThis.__coopPeers.values()];
          for(const e of entries){
            const other=entries.find(o=>o!==e);
            e.voiceTx.sender.replaceTrack(other?other.voiceTx.receiver.track:null).catch(()=>{});
          }
        };
        pc.onicecandidate=e=>{if(e.candidate)globalThis.__coopSignal(id,{type:'ice',candidate:e.candidate.toJSON()}).catch(()=>{})};
        const channel=pc.createDataChannel('controls',{ordered:false,maxRetransmits:0});
        channel.onmessage=e=>{globalThis.__coopInput(id,e.data).catch(()=>{})};
        let videoSender;
        for(const track of stream.getTracks()){
          track.contentHint='motion';
          const sender=pc.addTrack(track,stream);
          videoSender=sender;
          const codecs=RTCRtpSender.getCapabilities('video').codecs;
          const transceiver=pc.getTransceivers().find(t=>t.sender===sender);
          transceiver.setCodecPreferences([...codecs.filter(c=>c.mimeType==='video/H264'),...codecs.filter(c=>c.mimeType!=='video/H264')]);
          const params=sender.getParameters();
          params.encodings=[{maxBitrate:5500000,maxFramerate:60,scaleResolutionDownBy:1.0}];
          params.degradationPreference='maintain-framerate';
          await sender.setParameters(params);
        }
        // Game audio streaming or fallback silent keepalive
        let audioStream;
        try{
          const track = window.__coopAudioTrack;
          if (track) {
            pc.addTrack(track, stream);
          } else {
            const ac=new (window.AudioContext||window.webkitAudioContext)();
            const dest=ac.createMediaStreamDestination();
            const osc=ac.createOscillator();
            const gain=ac.createGain();gain.gain.value=0.0001;
            osc.connect(gain);gain.connect(dest);osc.start();
            audioStream=dest.stream;
            const at=audioStream.getAudioTracks()[0];
            if(at)pc.addTrack(at,audioStream);
          }
        }catch(e){}
        const voiceTx=pc.addTransceiver('audio',{direction:'sendrecv'});
        // Chrome only decodes (and therefore only relays) a remote audio track that has a sink; this one is silent.
        const voiceSink=document.createElement('audio');voiceSink.autoplay=true;voiceSink.volume=0;
        voiceSink.srcObject=new MediaStream([voiceTx.receiver.track]);document.body.append(voiceSink);voiceSink.play().catch(()=>{});
        globalThis.__coopPeers.set(id,{pc,stream,audioStream,videoSender,voiceTx,voiceSink,pending:[]});
        const offer=await pc.createOffer();await pc.setLocalDescription(offer);return {offer:{type:offer.type,sdp:offer.sdp},voiceMid:voiceTx.mid};
      },id);
      send(ws,{type:'rtcOffer',offer,voiceMid});
    }catch(e){await close(ws);send(ws,{type:'rtcFallback'});console.error('Video fallback:',/** @type {any} */ (e).message?.slice(0,180))}
    finally{ws.rtcStarting=false}
  }
  async function answer(ws,answer){if(!ws.rtcId||typeof answer?.sdp!=='string'||answer.sdp.length>24000||answer.type!=='answer')return;await ws.rtcFrame.evaluate(async({id,answer})=>{const entry=globalThis.__coopPeers?.get(id);if(!entry)return;await entry.pc.setRemoteDescription(answer);for(const ice of entry.pending)await entry.pc.addIceCandidate(ice);entry.pending=[];globalThis.__coopRelayVoice?.()},{id:ws.rtcId,answer})}
  async function ice(ws,candidate){if(!ws.rtcId||typeof candidate?.candidate!=='string'||candidate.candidate.length>2048)return;await ws.rtcFrame.evaluate(async({id,candidate})=>{const entry=globalThis.__coopPeers?.get(id);if(!entry)return;if(entry.pc.remoteDescription)await entry.pc.addIceCandidate(candidate);else entry.pending.push(candidate)},{id:ws.rtcId,candidate})}
  // ICE restart on the existing connection: same transceivers, data channel and voice relay, new candidate pairs.
  async function restart(ws){
    if(!ws.rtcId||!ws.rtcFrame||ws.readyState!==1)return;
    const offer=await ws.rtcFrame.evaluate(async id=>{
      const entry=globalThis.__coopPeers?.get(id);
      if(!entry||entry.pc.signalingState!=='stable')return null;
      const o=await entry.pc.createOffer({iceRestart:true});await entry.pc.setLocalDescription(o);return {type:o.type,sdp:o.sdp};
    },ws.rtcId).catch(()=>null);
    if(offer)send(ws,{type:'rtcOffer',offer,restart:true});
  }
  async function inspect(ws){if(!ws.rtcId)return [];return ws.rtcFrame.evaluate(async id=>{const entry=globalThis.__coopPeers?.get(id);if(!entry)return [];const stats=await entry.pc.getStats();return [...stats.values()].filter(s=>s.type==='outbound-rtp'&&s.kind==='video').map(s=>({framesPerSecond:s.framesPerSecond,framesEncoded:s.framesEncoded,frameWidth:s.frameWidth,frameHeight:s.frameHeight,qualityLimitationReason:s.qualityLimitationReason,totalEncodeTime:s.totalEncodeTime,codec:stats.get(s.codecId)?.mimeType}))},ws.rtcId).catch(()=>[])}
  // Diagnostics for the voice relay: what this page receives from the viewer's mic and what it sends back.
  async function inspectVoice(ws){if(!ws.rtcId)return null;return ws.rtcFrame.evaluate(async id=>{const entry=globalThis.__coopPeers?.get(id);if(!entry)return null;const out={senderTrack:entry.voiceTx.sender.track?.readyState||null,receiverMuted:entry.voiceTx.receiver.track.muted,direction:entry.voiceTx.currentDirection};(await entry.pc.getStats()).forEach(s=>{if(s.type==='inbound-rtp'&&s.mid===entry.voiceTx.mid)out.in={packets:s.packetsReceived,energy:s.totalAudioEnergy};if(s.type==='outbound-rtp'&&s.mid===entry.voiceTx.mid)out.out={packets:s.packetsSent,bytes:s.bytesSent}});return out},ws.rtcId).catch(()=>null)}
  return {start,answer,ice,close,restart,inspect,inspectVoice,setQuality};
}
module.exports={createStream};

// Verify fallback, shared references, persistence and Full opt-out with synthetic PCM.
const {createServer,fs,path,assert,sleep,checks,profile,boot}=require('./chromium.cjs');
const script=fs.readFileSync(path.join(process.argv[2] || "04_本地离线刷题器","core/local_listening.js"));
const wav=Buffer.alloc(44+8000*2*3);
wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
const html='<html data-audio-edition="web"><head><meta charset="utf-8"></head><body><div id="audio-dock"></div><script src="/local_listening.js"></script><script>window.confirm=()=>true;window.draw=(id,mode,src="/missing.wav")=>{Nexus.LocalListening.reset();document.querySelector("#audio-dock").innerHTML="<div><audio id=audio></audio></div>";const a=document.querySelector("#audio");a.src=src;Nexus.LocalListening.bind(a,{id,audio:{audioSourceId:"shared"}},mode);return true};</script></body></html>';
let server,live;
(async()=>{
server=createServer((req,res)=>{if(req.url==='/'){res.setHeader('content-type','text/html; charset=utf-8');res.end(html)}else if(req.url==='/local_listening.js'){res.setHeader('content-type','text/javascript; charset=utf-8');res.end(script)}else if(req.url==='/valid.wav'){res.setHeader('content-type','audio/wav');res.end(wav)}else{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/';
live=await boot();await live.go(url);checks.browser=live.version;
const evalFile="(()=>{const a=Uint8Array.from(atob('"+wav.toString('base64')+"'), c=>c.charCodeAt(0));const d=new DataTransfer();d.items.add(new File([a],'synthetic.wav',{type:'audio/wav'}));const i=document.querySelector('input[type=file]');i.files=d.files;i.dispatchEvent(new Event('change'));return true})()";
const wait=async ex=>{for(let i=0;i<80;i++){if(await live.ev(ex))return;await sleep(80)}throw Error('timed out '+ex+' status='+await live.ev("document.querySelector('[role=status]')?.textContent+' | '+document.querySelector('audio')?.src"))};
await live.ev("draw('A','cet4')");await wait("document.querySelector('audio').error!==null");
await live.ev(evalFile);await wait("document.querySelector('audio').src.startsWith('blob:')");await wait("document.querySelector('audio').readyState>=1");checks.realFallback=true;
await live.ev("draw('B','cet4','/valid.wav')");await wait("document.querySelector('audio').readyState>=1");await live.ev(evalFile);await wait("document.querySelector('[role=status]').textContent.includes('已绑定')");assert.equal(await live.ev("document.querySelector('audio').src.endsWith('/valid.wav')"),true);checks.bundledPriority=true;
const stats="(()=>new Promise((ok,no)=>{const q=indexedDB.open('nexus.local-listening.v1:/',1);q.onsuccess=()=>{const db=q.result,t=db.transaction(['blobs','refs'],'readonly'),a=t.objectStore('blobs').count(),b=t.objectStore('refs').count();t.oncomplete=()=>{db.close();ok([a.result,b.result])};t.onabort=no};q.onerror=no}))()";
assert.deepEqual(await live.ev(stats),[1,2]);checks.dedup=true;
await live.close();live=await boot();await live.go(url);await live.ev("draw('A','cet4')");await wait("document.querySelector('audio').src.startsWith('blob:')");await wait("document.querySelector('audio').readyState>=1");checks.browserRestart=true;
await live.ev("document.querySelector('details button').click();true");await wait('(async()=>JSON.stringify(await '+stats+')===JSON.stringify([1,1]))()');assert.deepEqual(await live.ev(stats),[1,1]);
await live.ev("draw('B','cet4')");await wait("document.querySelector('audio').src.startsWith('blob:')");await live.ev("document.querySelector('details button').click();true");await wait('(async()=>JSON.stringify(await '+stats+')===JSON.stringify([0,0]))()');assert.deepEqual(await live.ev(stats),[0,0]);checks.lastRefRemoval=true;
await live.ev("document.documentElement.dataset.audioEdition='full';draw('A','cet4')");assert.equal(await live.ev("!!document.querySelector('details')"),false);checks.fullDisabled=true;
console.log(JSON.stringify(checks,null,2));
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(live)await live.close();if(server)await new Promise(r=>server.close(r));try{fs.rmSync(profile,{recursive:true,force:true})}catch{}});

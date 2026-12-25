const {createServer,fs,path,assert,sleep,checks,profile,boot}=require('./chromium.cjs');
// Inject storage failures into the shipped player and its optional local-source module.
// Only synthetic, silent PCM WAV over loopback. No external runtime dependencies.
// CHROME_BIN=... node tests/local-listening/guards.cjs /path/to/04_本地离线刷题器 [--baseline]
const dir=process.argv[2] || '04_本地离线刷题器',baseline=process.argv[3]==='--baseline';
const audio=fs.readFileSync(path.join(dir,'core/audio.js'));
const local=fs.readFileSync(path.join(dir,'core/local_listening.js'));
const wav=Buffer.alloc(44+16000);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
const html='<html data-audio-edition="web"><meta charset="UTF-8"><div id=audio-dock></div><script>window.App={esc:s=>s};window.Nexus={State:{get:()=>({drafts:{}}),getMode:()=>"cet4",getModeConfig:()=>({audioDir:"/"})}};window.draw=(src="valid.wav")=>Nexus.Audio.renderDock({id:"test",audio:{mp3File:src,audioSourceId:"same",pieces:[{start:0,end:1,label:"Section A"}]}});window.confirm=()=>true;window.faults=[];window.addEventListener("error",e=>{if(e.message)faults.push(String(e.message))});window.addEventListener("unhandledrejection",e=>faults.push(String(e.reason)));<\/script><script src="/audio.js"><\/script><script src="/local.js"><\/script></html>';
let server,live;
(async()=>{server=createServer((req,res)=>{if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html)}else if(['/audio.js','/local.js'].includes(req.url)){res.setHeader('Content-Type','text/javascript');res.end(req.url==='/audio.js'?audio:local)}else if(req.url==='/valid.wav'){res.setHeader('Content-Type','audio/wav');res.end(wav)}else{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';live=await boot();checks.browser=live.version;
const wait=async(expr)=>{for(let i=0;i<80;i++){if(await live.ev(expr))return;await sleep(50)}throw Error('Timed out: '+expr)};
async function test(name,setup,kind='disabled',edition='web'){await live.go(url);const out=await live.ev(`(()=>{
document.documentElement.dataset.audioEdition=${JSON.stringify(edition)};window.accesses=0;
const fail=()=>{accesses++;throw new DOMException("test: denied","SecurityError")};
${setup};
let thrown=null;try{draw()}catch(e){thrown=e.name+': '+e.message}
const a=document.querySelector('audio');return {thrown,handlers:['onplay','onpause','onloadedmetadata','ontimeupdate'].every(k=>typeof a?.[k]==='function'),picker:!!document.querySelector('details'),source:a?.getAttribute('src'),accesses};})()`);
if(baseline){assert.match(out.thrown,/SecurityError/);assert.equal(out.handlers,false);checks[name]=out;return;}
assert.equal(out.thrown,null,name);assert.equal(out.handlers,true,name);assert.equal(out.source,'/valid.wav',name);assert.equal(out.picker,kind==='storage',name);
await wait("document.querySelector('audio').readyState>=2");assert.equal(await live.ev("(()=>{const a=document.querySelector('audio');Nexus.Audio.setSpeed(1.25);return a.playbackRate===1.25 && !!document.querySelector('.au-marker')})()"),true,name);
await live.ev("Nexus.Audio.togglePlay();true");await wait("document.querySelector('audio').currentTime>0");
if(kind==='storage'){await live.ev("draw('missing.wav');true");await wait("document.querySelector('[role=status]')?.textContent.includes('无法读取')");assert.equal(await live.ev("document.querySelector('audio').getAttribute('src')"),'/missing.wav',name);}
if(edition==='full')assert.equal(out.accesses,0,name);if(kind==='storage')assert.ok(await live.ev("accesses>0"),name);
assert.deepEqual(await live.ev('faults'),[],name);checks[name]={...out,accessesAfterFallback:await live.ev('accesses'),playAdvanced:true};}
await test('IndexedDB getter throws',"Object.defineProperty(window,'indexedDB',{configurable:true,get:fail})");
if(!baseline){
await test('Web Crypto getter throws',"Object.defineProperty(window,'crypto',{configurable:true,get:fail})");
await test('observer constructor throws',"window.MutationObserver=class{constructor(){fail()}}");
await test('listener registration fails',"const orig=HTMLMediaElement.prototype.addEventListener;HTMLMediaElement.prototype.addEventListener=function(...args){if(args[0]==='error')return fail();return orig.apply(this,args)}");
await test('controls insertion fails',"Element.prototype.after=fail");
await test('observer registration throws',"MutationObserver.prototype.observe=fail");
await test('optional bind throws',"Nexus.LocalListening.bind=fail");
await test('optional reset throws',"Nexus.LocalListening.reset=fail;Nexus.LocalListening.bind=()=>{}");
await test('synchronous IDB open denial',"IDBFactory.prototype.open=fail",'storage');
await test('IDB schema creation denial aborts upgrade',"IDBDatabase.prototype.createObjectStore=fail",'storage');
await test('synchronous IDB transaction denial',"IDBDatabase.prototype.transaction=fail",'storage');
await test('Full short-circuits storage',"Object.defineProperty(window,'indexedDB',{configurable:true,get:fail})",'disabled','full');
}
console.log(JSON.stringify(checks,null,2))
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(live)await live.close();if(server)await new Promise(r=>server.close(r));try{fs.rmSync(profile,{recursive:true,force:true})}catch{}});

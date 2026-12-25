const {strict:A}=require('node:assert'), vm=require('node:vm'), {webcrypto}=require('node:crypto'), {Blob}=require('node:buffer');
const fs=require('node:fs'),path=require('node:path'),dir=process.argv[2] || '04_本地离线刷题器';
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const src=read('core/local_listening.js'),banks={};
for(const [m,f] of [['cet4','data.js'],['cet6','data_cet6.js']]){const line=read(f).split('\n')[0];banks[m]=JSON.parse(line.slice(line.indexOf('=')+1).replace(/;\s*$/,'')).map(p=>[p.id,p.audio.audioSourceId]);}
const assert=(name,fn)=>{fn();console.log('PASS '+name);};
const blobs=new Map, refs=new Map;let writes=0, reads=0, truncated=false, denied=false, txnCount=0;
const q=x=>{const o={};queueMicrotask(()=>{o.result=x;o.onsuccess?.()});return o;};
const store=(m,key)=>({get:id=>q(m.get(id)),add:x=>(m.set(x[key],x),q(1)),put:x=>(m.set(x[key],x),q(1)),delete:id=>(m.delete(id),q(1)),index:()=>({count:id=>q(Array.from(refs.values()).filter(x=>x.id===id).length)})});
const db={close(){},transaction(){++txnCount;let aborted=false;const t={objectStore:n=>n==='blobs'?store(blobs,'id'):store(refs,'set'),abort(){aborted=true;queueMicrotask(()=>this.onabort?.())}};setImmediate(()=>{if(!aborted)t.oncomplete?.()});return t;}};
const indexedDB={open(){if(denied)throw Error('blocked');return q(db);}};
const storage={};const backing=JSON.stringify({wrong:[{qid:'synthetic',wrong:true}],drafts:{dict_1:'unmodified'},progress:17});
const localStorage={setItem(){throw Error('progress write')},getItem(){return backing}};
const ctx={window:{},Blob,URL,document:{baseURI:'https://example.invalid/study/index.html',documentElement:{dataset:{audioEdition:'web'}}},isSecureContext:true,indexedDB,crypto:webcrypto,localStorage,console,Uint8Array};
vm.createContext(ctx);const injected=src.replace('LocalListening={bind,reset}', 'LocalListening={bind,reset,save,remove,saved,keys,allowed}');vm.runInContext(injected,ctx);
const M=ctx.window.Nexus.LocalListening;const f=(txt,delta=0)=>{const bytes=Uint8Array.from([...txt],s=>s.charCodeAt(0));return {size:bytes.byteLength+delta,type:'audio/mpeg',arrayBuffer:async()=>bytes.buffer}};
const find=(mode,i)=>{const [id,a]=banks[mode][i];return M.keys({id,audio:{audioSourceId:a}},mode)};
(async()=>{
const a=find('cet4',0), b=find('cet4',2), c=find('cet6',0),file=f('non-music-fixture');
assert('real bank sets (36) / distinct recordings (24)',()=>{A.equal(Object.values(banks).flat().length,36);A.equal(new Set(Object.keys(banks).flatMap(m=>banks[m].map((_,i)=>find(m,i).id))).size,24);});
assert('aliases + mode isolation',()=>{A.equal(a.id,b.id);A.notEqual(a.set,b.set);A.notEqual(a.id,c.id)});
assert('unknown keys rejected',()=>A.equal(M.keys({id:'x',audio:{}},'cet4'),null));
assert('Web/Lite only; Full/source/HTTP are off',()=>{for(const [v,ok] of [['web',true],['lite',true],['full',false],['source',false]]){ctx.document.documentElement.dataset.audioEdition=v;A.equal(M.allowed(),ok);}ctx.document.documentElement.dataset.audioEdition='web';ctx.isSecureContext=false;A.equal(M.allowed(),false);ctx.isSecureContext=true;});
const sha=await M.save(a,file);assert('whole-file marker matches independent digest',()=>A.equal(sha,require('node:crypto').createHash('sha256').update('non-music-fixture').digest('hex')));
await M.save(b,file);assert('two paper bindings share one blob',()=>{A.equal(refs.size,2);A.equal(blobs.size,1)});
await A.rejects(M.save(b,f('not same')),/不同录音/);
assert('different bytes under same recording ID rejected',()=>A.equal(blobs.get(a.id).sha,sha));
await A.rejects(M.save(c,f('too short',1)),/不完整/); assert('short read rejected before bind',()=>A.equal(refs.size,2));
await A.rejects(M.save(c,f('')),/非空/);assert('empty file excluded',()=>A.equal(blobs.size,1));
assert('study state unchanged; optional module has no progress-store or network imports',()=>{A.equal(ctx.localStorage.getItem(),backing);A.ok(!src.includes('localStorage') && !src.includes('fetch(') && !src.includes('serviceWorker'));});
await M.remove(a);assert('deleting first alias leaves shared bytes',()=>{A.equal(refs.size,1);A.equal(blobs.size,1)});
A.equal(await M.saved(a),null);A.equal((await M.saved(b)).sha,sha);
await M.remove(b);assert('last reference deletes bytes; repeated delete harmless',()=>{A.equal(refs.size,0);A.equal(blobs.size,0)});await M.remove(b);
denied=true;await A.rejects(M.save(c,file),/blocked/);assert('storage refusal does not claim a binding',()=>A.equal(refs.size,0));

// Drive the production bind() with a DOM/media shim. Real decoding is NOT claimed.
denied=false;ctx.document.documentElement.dataset.audioEdition='web';
const elements=[];const urls=[];
function el(tag){const e={tag,children:[],disabled:false,isConnected:true,setAttribute(k,v){this[k]=v},append(...xs){this.children.push(...xs)}};elements.push(e);return e;}
Object.assign(ctx.document,{createElement:el,createTextNode:text=>({text})});
ctx.MutationObserver=class{observe(){}disconnect(){}};
ctx.URL=class extends URL{static createObjectURL(){return 'blob:synthetic/'+(urls.push('created'))}static revokeObjectURL(u){urls.push('revoke:'+u)}};
ctx.confirm=()=>true;const listeners={};let pauseCount=0;
const au={src:'../audio/original.mp3',error:null,isConnected:true,closest(){return {};},parentElement:{after(box){elements.push(box)}},getAttribute(k){return this[k]},addEventListener(e,f){listeners[e]=f},removeEventListener(e,f){if(listeners[e]===f)delete listeners[e]},pause(){pauseCount++}};
const paper={id:banks.cet4[0][0],audio:{audioSourceId:banks.cet4[0][1]}};
const prev=txnCount;M.bind(au,paper,'cet4');const picker=elements.find(e=>e.tag==='input'),del=elements.find(e=>e.tag==='button');picker.files=[file];
assert('bind leaves original src untouched and performs no DB or media prefetch',()=>{A.equal(au.src,'../audio/original.mp3');A.equal(prev,txnCount)});
ctx.confirm=()=>false;await picker.onchange();assert('reject confirmation saves nothing',()=>A.equal(refs.size,0));ctx.confirm=()=>true;
await picker.onchange();assert('explicit bind never overrides a playable original',()=>{A.equal(refs.size,1);A.equal(au.src,'../audio/original.mp3')});
au.error=new Error('unavailable');await listeners.error();assert('original media error alone switches to blob',()=>A.ok(au.src.startsWith('blob:synthetic/')));
await del.onclick();assert('remove switches back and revokes the object URL',()=>{A.equal(au.src,'../audio/original.mp3');A.equal(blobs.size,0);A.equal(pauseCount,1);A.ok(urls.some(u=>u.startsWith('revoke:')))});
M.reset();ctx.document.documentElement.dataset.audioEdition='full';const nels=elements.length,ntxn=txnCount;M.bind(au,paper,'cet4');
assert('Full has no controls, listener, or DB activity even for broken built-in audio',()=>{A.equal(elements.length,nels);A.equal(txnCount,ntxn);A.equal(listeners.error,undefined)});

})().catch(e=>{console.error(e);process.exitCode=1});
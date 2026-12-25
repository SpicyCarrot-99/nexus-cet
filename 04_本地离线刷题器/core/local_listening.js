/* Local-only, per-paper recording fallback for the Web/Lite editions. */
(() => {
  'use strict';
  let active = null;
  function allowed() {
    try {
      return ['web','lite'].includes(document.documentElement.dataset.audioEdition) &&
        globalThis.isSecureContext && !!globalThis.indexedDB && !!globalThis.crypto?.subtle;
    } catch { return false; } // Restricted profiles can throw on property access.
  }
  const req = r => new Promise((resolve,reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  async function tx(mode, f) {
    const open = indexedDB.open('nexus.local-listening.v1:' + new URL('.',document.baseURI).pathname, 1);
    open.onupgradeneeded = () => {
      try {
        open.result.createObjectStore('blobs',{keyPath:'id'});
        open.result.createObjectStore('refs',{keyPath:'set'}).createIndex('id','id');
      } catch { open.transaction.abort(); } // Don't commit a partial schema.
    };
    const db = await req(open);
    try {
      const t = db.transaction(['blobs','refs'],mode);
      const end = new Promise((resolve,reject) => {
        t.oncomplete = resolve; t.onabort = () => reject(t.error || Error('事务取消'));
      });
      end.catch(()=>{});
      try {
        const result = await f(t.objectStore('blobs'),t.objectStore('refs'));
        await end; return result;
      } catch(e) { try { t.abort(); } catch {} await end.catch(()=>{}); throw e; }
    } finally { db.close(); }
  }
  const digest = async b => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)), x=>x.toString(16).padStart(2,'0')).join('');
  function keys(paper,mode) {
    const id = paper?.audio?.audioSourceId;
    return ['cet4','cet6'].includes(mode) && typeof id === 'string' && id &&
      typeof paper.id === 'string' && paper.id ?
      {set:mode+'/'+paper.id,id:mode+'/'+id} : null;
  }
  async function save(k,file) {
    if (!file || file.size <= 0 || file.size > 64*1024*1024) throw Error('请选择 64 MiB 以内的非空录音');
    const buf = await file.arrayBuffer();
    if (buf.byteLength !== file.size) throw Error('文件读取不完整');
    const sha = await digest(buf), bytes = new Blob([buf],{type:file.type || 'audio/mpeg'});
    await tx('readwrite',async(a,r)=>{
      const [prev,ref] = await Promise.all([req(a.get(k.id)),req(r.get(k.set))]);
      if (ref && ref.id !== k.id) throw Error('题库绑定已变更，请先移除旧绑定');
      if (prev && (prev.sha !== sha || prev.bytes.size !== bytes.size)) throw Error('共享套次已有不同录音，请先移除相关绑定');
      if (!prev) await req(a.add({id:k.id,sha,bytes}));
      await req(r.put(k));
    });
    return sha;
  }
  async function remove(k) {
    await tx('readwrite',async(a,r)=>{
      const ref = await req(r.get(k.set)); if(!ref) return;
      await req(r.delete(k.set)); if(!await req(r.index('id').count(ref.id))) await req(a.delete(ref.id));
    });
  }
  const saved = k => tx('readonly',async(a,r)=>{
    const ref=await req(r.get(k.set));
    return ref?.id === k.id ? req(a.get(k.id)) : null;
  });
  function reset() {
    const previous=active;
    active=null;
    previous?.stop();
  }
  function bind(au,paper,mode) {
    reset();
    const k=keys(paper,mode);
    if(!k || !allowed()) return;
    const box=document.createElement('details'), title=document.createElement('summary'), input=document.createElement('input'),
      del=document.createElement('button'), msg=document.createElement('span');
    title.textContent='我的授权录音 · '+paper.id;
    input.type='file'; input.accept='audio/*,.mp3'; input.setAttribute('aria-label','选取并保存我有权使用的本地录音');
    del.type='button'; del.textContent='移除本套绑定'; msg.setAttribute('role','status');
    box.append(title,document.createTextNode('仅选有权使用的本地文件；只存在本浏览器。'),input,del,msg);
    const original=au.getAttribute('src');
    let live=true,url=null,epoch=0;
    const current=()=>live && au.isConnected;
    const status=s=>{if(current()) msg.textContent=s};
    const revoke=()=>{if(url) URL.revokeObjectURL(url);url=null};
    const fallback=async()=>{
      const n=++epoch;
      if(!current() || !au.error) return;
      if(url){status('已选文件无法播放，请检查录音格式');return;}
      try { const record=await saved(k);
        if(n!==epoch || !current() || !au.error || url) return;
        if(!record) {status('没有本地绑定，可选择录音');return}
        url=URL.createObjectURL(record.bytes); au.src=url; status('使用本套已保存的录音');
      } catch { status('浏览器无法读取本地录音；未改动刷题记录'); }
    };
    const busy=b=>{input.disabled=b;del.disabled=b;};
    input.onchange=async()=>{
      const file=input.files[0]; input.value=''; if(!file || !current() || !confirm('确认有权使用此文件，并将它绑定到 '+paper.id+'？'))return;
      busy(true);
      try { const sha=await save(k,file); status('已绑定 · SHA-256 '+sha.slice(0,12)); if(au.error) await fallback(); }
      catch(e){ status(String(e.message || e)); } finally {busy(false);}
    };
    del.onclick=async()=>{
      if(!confirm('只移除本套录音绑定；最后一个引用移除后丢弃本地副本。继续？'))return;
      busy(true);
      try { await remove(k); ++epoch; if(current() && url){au.pause(); au.src=original; revoke();} status('已移除本套绑定'); }
      catch(e){status(String(e.message || e));} finally{busy(false);}
    };
    let observer;
    const stop=()=>{
      live=false; ++epoch;
      try { observer?.disconnect(); } catch {}
      try { au.removeEventListener('error',fallback); } catch {}
      try { box.remove(); } catch {}
      try { revoke(); } catch {}
    };
    try {
      const dock=au.closest('#audio-dock');
      if(!dock) return;
      observer=new MutationObserver(()=>{if(!au.isConnected && live) reset()});
      observer.observe(dock,{childList:true,subtree:true});
      au.addEventListener('error',fallback);
      au.parentElement.after(box);
      active={stop};
      if(au.error) void fallback();
    } catch { active=null; stop(); }
  }
  (window.Nexus ||= {}).LocalListening={bind,reset};
})();

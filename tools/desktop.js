<script>
/* ===== Desk Hub · Mac app bridge =====
   Runs first. On GitHub Pages (no window.claude) it does nothing.
   Inside the installed Claude desktop app it:
   - sets the app icon, window chrome, a menu-bar item and a global play/pause shortcut;
   - with "full-access", routes the network through curl so radio streams, station logos,
     now-playing and covers work despite the artifact's content security policy:
       NET.json(url)   -> JSON via curl
       NET.src(url)    -> blob: URL fed by curl through MediaSource (keeps the <audio> element)
       remote <img>/CSS background urls -> data: URLs
   Elsewhere inside Claude (browser / panel) it shows an "Install as app" button. */
(()=>{
const NET=window.NET={desktop:null,ready:false,src:u=>u,stop(){},json:null};
if(!window.claude||!window.claude.use)return;
const RX_REMOTE=/^https?:\/\//i;const own=location.origin;
const isRemote=u=>typeof u==='string'&&RX_REMOTE.test(u)&&!u.startsWith(own);
const q=s=>"'"+String(s).replace(/'/g,"'\\''")+"'";
let D=null,readyRes;const ready=new Promise(r=>readyRes=r);

/* ---------- JSON ---------- */
async function json(url){await ready;const r=await D.childProcess.exec(`curl -sL --compressed --max-time 12 -A 'DeskHub/1.0' ${q(url)}`,{timeout:15000});
  if(r.code!==0)throw new Error('curl '+r.code);return JSON.parse(r.stdout);}
/* fetch() look-alike for the page's own helpers */
NET.fetch=async(url)=>{try{const d=await json(url);return{ok:true,status:200,json:async()=>d}}catch(e){return{ok:false,status:0,json:async()=>{throw e}}}};

/* ---------- images -> data: URLs ---------- */
const imgCache=new Map();
function dataURL(url){if(imgCache.has(url))return imgCache.get(url);
  const p=(async()=>{await ready;const f='/tmp/deskhub_'+Math.random().toString(36).slice(2);
    const r=await D.childProcess.exec(`ct=$(curl -sL --max-time 12 -A 'DeskHub/1.0' -o ${f} -w '%{content_type}' ${q(url)}); echo "$ct"; base64 -i ${f}; rm -f ${f}`,{timeout:15000});
    const nl=r.stdout.indexOf('\n');const ct=(r.stdout.slice(0,nl).split(';')[0]||'image/png').trim();const b=r.stdout.slice(nl+1).replace(/\s+/g,'');
    if(!b)throw new Error('empty');return `data:${ct.startsWith('image/')?ct:'image/png'};base64,${b}`;})();
  imgCache.set(url,p);p.catch(()=>imgCache.delete(url));return p;}
NET.dataURL=dataURL;

/* ---------- live radio through MediaSource ---------- */
let curProc=null,curMS=null;
function stopStream(){try{curProc&&curProc.kill()}catch(e){}curProc=null;curMS=null;}
function streamSrc(url){stopStream();const ms=new MediaSource();curMS=ms;const blobURL=URL.createObjectURL(ms);
  ms.addEventListener('sourceopen',async()=>{await ready;if(curMS!==ms)return;
    let sb=null,pend='',queue=[],mime=null;
    const feed=()=>{if(!sb||sb.updating||!queue.length)return;try{sb.appendBuffer(queue.shift())}catch(e){/* QuotaExceeded: trim and retry */trim(true)}};
    const trim=(force)=>{const a=document.querySelector('audio')||window.__deskAudio;if(!sb||sb.updating)return;try{const t=(a&&a.currentTime)||0;if(sb.buffered.length&&(force||t-sb.buffered.start(0)>60))sb.remove(0,Math.max(0,t-20))}catch(e){}};
    const p=D.childProcess.spawn('/bin/sh',['-c',`curl -sN -L --max-time 0 -A 'DeskHub/1.0' ${q(url)} | base64 -b 1024`]);curProc=p;
    p.stdout.on('data',chunk=>{if(curMS!==ms)return;pend+=chunk.replace(/\s+/g,'');const n=pend.length-(pend.length%4);if(!n)return;
      const bin=atob(pend.slice(0,n));pend=pend.slice(n);const u8=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);
      if(!sb){const adts=u8[0]===0xFF&&(u8[1]&0xF6)===0xF0;mime=adts?'audio/aac':'audio/mpeg';
        try{sb=ms.addSourceBuffer(mime);sb.mode='sequence';sb.addEventListener('updateend',()=>{feed();trim(false)});}catch(e){ms.endOfStream('decode');stopStream();return;}}
      queue.push(u8);feed();});
    p.on('exit',()=>{if(curMS===ms&&ms.readyState==='open'){try{ms.endOfStream()}catch(e){}}});
    p.on('error',()=>{try{ms.endOfStream('network')}catch(e){}});
  },{once:true});
  return blobURL;}

/* ---------- patches that only act once the bridge is ready ---------- */
function installPatches(){
  NET.src=u=>isRemote(u)?streamSrc(u):u;NET.stop=stopStream;NET.json=json;
  // <img>.src = remote  ->  data: URL
  const desc=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
  Object.defineProperty(HTMLImageElement.prototype,'src',{configurable:true,get(){return desc.get.call(this)},
    set(v){if(isRemote(v)){const el=this;dataURL(v).then(d=>desc.set.call(el,d),()=>el.dispatchEvent(new Event('error')));return;}desc.set.call(this,v);}});
  // JSONP <script src="https://itunes.apple.com/...&callback=x"> -> curl JSON -> window[x](data)
  const app=Node.prototype.appendChild;
  Node.prototype.appendChild=function(n){if(n&&n.tagName==='SCRIPT'&&n.src&&/^https:\/\/itunes\.apple\.com\//.test(n.src)){
      const u=new URL(n.src);const cb=u.searchParams.get('callback');u.searchParams.delete('callback');
      json(u.toString()).then(d=>{try{window[cb]&&window[cb](d)}catch(e){}},()=>{n.onerror&&n.onerror(new Event('error'))});return n;}
    return app.call(this,n);};
  // remote url(...) in inline styles -> data: URLs
  const RX=/url\((['"]?)(https?:\/\/[^'")]+)\1\)/g;
  const fix=el=>{const s=el.getAttribute&&el.getAttribute('style');if(!s||!/url\(['"]?https?:/.test(s))return;
    for(const m of s.matchAll(RX)){const u=m[2];if(!isRemote(u))continue;dataURL(u).then(d=>{const cur=el.getAttribute('style')||'';if(cur.includes(u))el.setAttribute('style',cur.split(u).join(d));}).catch(()=>{});}};
  new MutationObserver(ms=>{for(const m of ms){if(m.type==='attributes')fix(m.target);else m.addedNodes.forEach(n=>{if(n.nodeType===1){fix(n);n.querySelectorAll&&n.querySelectorAll('[style]').forEach(fix);}});}})
    .observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['style']});
  document.querySelectorAll('[style]').forEach(fix);
}

/* ---------- app icon (drawn: white record with a red label) ---------- */
function drawIcon(){const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
  const g=x.createLinearGradient(0,0,0,256);g.addColorStop(0,'#232027');g.addColorStop(1,'#0c0c0d');x.fillStyle=g;
  x.beginPath();x.roundRect(8,8,240,240,56);x.fill();
  x.fillStyle='#111';x.beginPath();x.arc(128,128,88,0,7);x.fill();
  x.strokeStyle='rgba(255,255,255,.08)';for(let r=40;r<86;r+=7){x.beginPath();x.arc(128,128,r,0,7);x.stroke();}
  x.fillStyle='#d71921';x.beginPath();x.arc(128,128,30,0,7);x.fill();x.fillStyle='#f3eee9';x.beginPath();x.arc(128,128,5,0,7);x.fill();
  return c.toDataURL('image/png');}
function trayIcon(){const c=document.createElement('canvas');c.width=c.height=36;const x=c.getContext('2d');x.fillStyle='#000';
  x.beginPath();x.arc(18,18,15,0,7);x.arc(18,18,5,0,7,true);x.fill('evenodd');return c.toDataURL('image/png');}

/* ---------- install button / banners ---------- */
function banner(text,btn,onClick){const b=document.createElement('div');b.id='dhBanner';
  b.innerHTML='<span></span><button></button>';b.firstChild.textContent=text;b.lastChild.textContent=btn;b.lastChild.onclick=()=>onClick(b);
  const st=document.createElement('style');st.textContent='#dhBanner{position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:200;display:flex;align-items:center;gap:16px;padding:8px 8px 8px 20px;border-radius:28px;background:#1c1c1e;color:#f3eee9;font:500 14px/20px Urbanist,system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.45)}#dhBanner button{height:40px;padding:0 20px;border:0;border-radius:20px;background:#f3eee9;color:#141110;font:600 14px/20px Urbanist,system-ui,sans-serif;cursor:pointer}#dhBanner button:focus-visible{outline:2px solid #f3eee9;outline-offset:2px}';
  document.head.appendChild(st);document.body.appendChild(b);return b;}

(async()=>{
  const desktop=await window.claude.use('desktop');NET.desktop=desktop;
  if(!document.body)await new Promise(r=>document.addEventListener('DOMContentLoaded',r,{once:true}));
  if(!desktop)return;
  if(!desktop.window||!desktop.permissions){ // not inside the app: offer the install
    const st=await desktop.install.state().catch(()=>'unavailable');
    if(st==='available')banner('Desk Hub runs best as a Mac app','Install as app',async b=>{const r=await desktop.install.request().catch(()=>'failed');if(r==='installed')b.remove();});
    else if(st==='installed'&&desktop.install.open)banner('Desk Hub is installed','Open app',b=>desktop.install.open().then(()=>b.remove()).catch(()=>{}));
    return;}
  document.documentElement.classList.add('in-app');
  desktop.app.dock.setIcon(drawIcon()).catch(()=>{});
  desktop.window.setOptions({titleBarStyle:'hiddenInset',dragHeight:40,backgroundColor:'#0c0c0d',width:1180,height:820,minWidth:900,minHeight:640}).catch(()=>{});
  const goNet=()=>{D=desktop;NET.ready=true;installPatches();readyRes();document.dispatchEvent(new Event('net-ready'));};
  const s=await desktop.permissions.state('full-access').catch(()=>'unavailable');
  if(s==='granted')goNet();
  else if(s==='prompt')banner('Allow internet for radio, logos and covers','Allow',async b=>{const r=await desktop.permissions.request(['full-access']).catch(()=>({}));if(r['full-access']==='granted'){b.remove();goNet();}});
  else if(s==='denied')banner('Radio needs internet access','Permissions',()=>desktop.permissions.manage().catch(()=>{}));
  // menu bar item + global shortcut (each asks once; the app works without them)
  const toggle=()=>{try{window.hub&&window.hub.toggle()}catch(e){}};
  desktop.tray.set({icon:trayIcon(),toolTip:'Play / pause',menu:[{label:'Play / pause',click:toggle},{label:'Show Desk Hub',click:()=>desktop.window.show()}]}).catch(()=>{});
  desktop.globalShortcut.register('Alt+Shift+P',toggle).catch(()=>{});
  NET.notify=t=>desktop.notification.show({body:String(t).slice(0,300)}).catch(()=>{});
})();
})();
</script>

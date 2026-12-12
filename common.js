/* 구구단 두더지 잡기 — 공통 도구. 순수 JavaScript, 빌드 불필요. */
'use strict';
const CONFIG = window.APP_CONFIG || {};
const db = (() => {
  if (!window.supabase || !/^https:\/\/[\w.-]+(?::\d+)?\/?$/.test(CONFIG.SUPABASE_URL || '') || !CONFIG.SUPABASE_KEY) return null;
  try { return window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, {auth:{persistSession:false, autoRefreshToken:false, detectSessionInUrl:false}}); }
  catch (e) { console.warn('Supabase 연결 설정을 확인하세요.', e); return null; }
})();
const RULES = Object.freeze({dans:Object.freeze([1,2,3,4,5,6,7,8,9]), durations:Object.freeze([60,120,180,300]), defaultDuration:120, defaultDifficulty:'normal', moleCount:6, baseScore:100, bonusMax:100, bonusPerSecond:20, comboAt:Object.freeze([3,5,10]), goldenSeconds:20, wrongCooldownMs:450, hitMs:260});
const DIFFICULTY = Object.freeze({easy:{label:'쉬움',speed:0.07,turnMs:4000},normal:{label:'보통',speed:0.11,turnMs:2600},hard:{label:'어려움',speed:0.16,turnMs:1500}});
const STORAGE = Object.freeze({host:'mole-host-v1',player:'mole-player-v1',sound:'mole-sound-v1'});
const AVATARS = Object.freeze({brown:'#a57750',green:'#7ca751',blue:'#6da9ca',pink:'#d991aa',gold:'#e7b851',purple:'#a28cc4'});
const RPC = Object.freeze({
  create:'mole_create_room', start:'mole_start_game', pause:'mole_pause_game', resume:'mole_resume_game', end:'mole_end_game', delete:'mole_delete_room', golden:'mole_set_golden', blind:'mole_set_blind', join:'mole_join_room', question:'mole_next_question', answer:'mole_submit_answer', review:'mole_review', summary:'mole_summary'
});
// 다음 단계 SQL은 위 RPC 이름으로 구현한다. 모든 변경은 RPC로만 수행.
// 공통 응답의 server_now는 ISO 8601 서버 시각. 읽기는 mole_rooms, mole_players.
const ERROR_TEXT = {room_not_found:'방 번호를 다시 확인해 주세요.',name_taken:'같은 별명이 있어요. 다른 별명을 써 주세요.',invalid_name:'별명은 1~10글자로 써 주세요.',not_host:'방을 만든 선생님만 할 수 있어요.',not_waiting:'이미 시작한 방이에요.',invalid_player:'입장 정보가 없어요. 다시 입장해 주세요.',closed:'게임이 끝났어요.',not_playing:'게임이 시작되지 않았어요.',invalid_choice:'숫자를 다시 확인해 주세요.',invalid_dans:'구구단을 하나 이상 골라 주세요.', 'Failed to fetch':'인터넷 연결을 확인해 주세요.'};
function friendly(message){const s=String(message||'알 수 없는 오류');for(const [k,v] of Object.entries(ERROR_TEXT))if(s.includes(k))return v;return '문제가 생겼어요: '+s;}
function requireDB(){if(!db)throw new Error('config.js에 Supabase URL과 공개용 키를 입력하고 인터넷 연결을 확인해 주세요.');return db;}
let clockOffset=0;
function syncClock(serverTime,sentAt,receivedAt=Date.now()){const t=new Date(serverTime).getTime();if(Number.isFinite(t))clockOffset=t-(sentAt+receivedAt)/2;}
function serverNow(){return Date.now()+clockOffset;}
function secondsLeft(endsAt){const t=new Date(endsAt).getTime();return endsAt&&Number.isFinite(t)?Math.max(0,(t-serverNow())/1000):0;}
function mmss(seconds){const s=Math.max(0,Math.ceil(Number(seconds)||0));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');}
async function call(fn,args={}){const client=requireDB(),sent=Date.now();const {data,error}=await client.rpc(fn,args);if(error)throw new Error(friendly(error.message));if(data?.server_now)syncClock(data.server_now,sent);return data;}
async function readRows(table,filters={}){let q=requireDB().from(table).select('*');for(const [k,v] of Object.entries(filters))q=q.eq(k,v);const {data,error}=await q;if(error)throw new Error(friendly(error.message));return data||[];}
function setConn(mode){let node=document.querySelector('.conn');if(!node){node=el('div',{class:'conn',role:'status'});document.body.append(node);}node.classList.toggle('poll',mode==='poll');node.textContent=mode==='live'?'실시간 연결됨':mode==='poll'?'자동 새로고침 중':'연결 확인 중';}
function watch({name,tables,onChange,refresh,pollMs=2000}){const client=requireDB();let stopped=false,poll=null,debounce=null,busy=false,again=false;const run=async()=>{if(stopped)return;if(busy){again=true;return;}busy=true;try{await refresh();}catch(e){console.warn(e);}finally{busy=false;if(again&&!stopped){again=false;schedule();}}};const schedule=()=>{if(stopped||debounce)return;debounce=setTimeout(()=>{debounce=null;run();},400);};const startPoll=()=>{if(stopped||poll)return;setConn('poll');poll=setInterval(run,pollMs);schedule();};setConn('connecting');const channel=client.channel(name);for(const t of tables)channel.on('postgres_changes',{event:'*',schema:'public',table:t.table,...(t.filter?{filter:t.filter}:{})},payload=>{if(stopped)return;try{onChange?.(payload);}catch(e){console.warn(e);}schedule();});const fallback=setTimeout(startPoll,6000),safety=setInterval(run,10000);channel.subscribe(status=>{if(stopped)return;if(status==='SUBSCRIBED'){clearTimeout(fallback);clearInterval(poll);poll=null;setConn('live');schedule();}else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status))startPoll();});run();return{stop(){if(stopped)return;stopped=true;clearTimeout(fallback);clearTimeout(debounce);clearInterval(poll);clearInterval(safety);client.removeChannel(channel);}};}
function el(tag,attrs={},...children){const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='class')n.className=v;else if(k==='style')n.style.cssText=v;else if(k.startsWith('on')&&typeof v==='function')n.addEventListener(k.slice(2),v);else if(v!==null&&v!==undefined&&v!==false)n.setAttribute(k,v===true?'':String(v));}for(const c of children.flat(Infinity))if(c!=null&&c!==false)n.append(c instanceof Node?c:document.createTextNode(String(c)));return n;}
function toast(message,ms=2600){const n=el('div',{class:'toast',role:'status'},message);document.body.append(n);setTimeout(()=>n.remove(),ms);}
function showScreen(id,ids){for(const key of ids)document.getElementById(key)?.classList.toggle('hidden',key!==id);}
function shuffle(items,random=Math.random){const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function normalizeDans(dans){return [...new Set((Array.isArray(dans)?dans:[]).map(Number).filter(n=>Number.isInteger(n)&&n>=1&&n<=9))].sort((a,b)=>a-b);}
// 개인 연습/화면 시안용. 교실 모드는 반드시 DB가 생성한 문제와 채점을 사용.
function makePracticeQuestion(dans=RULES.dans,difficulty='normal',last=null,random=Math.random){const valid=normalizeDans(dans);if(!valid.length)throw new Error(ERROR_TEXT.invalid_dans);const all=valid.flatMap(a=>RULES.dans.map(b=>({a,b})));const eligible=all.filter(q=>!(last&&last.a===q.a&&last.b===q.b));const q=shuffle(eligible.length?eligible:all,random)[0],answer=q.a*q.b;const nearby=[q.a*(q.b-1),q.a*(q.b+1),(q.a-1)*q.b,(q.a+1)*q.b,answer-1,answer+1];const close=shuffle([...new Set(nearby.filter(x=>x>=1&&x<=81&&x!==answer))],random);const wanted=difficulty==='hard'?4:difficulty==='normal'?2:0;const wrong=close.slice(0,wanted);const pool=shuffle(Array.from({length:81},(_,i)=>i+1).filter(x=>x!==answer&&!wrong.includes(x)),random);wrong.push(...pool.slice(0,5-wrong.length));return{...q,answer,options:shuffle([answer,...wrong],random)};}
function calcGain(responseMs,hadWrong=false,golden=false){const ms=Number(responseMs);if(!Number.isFinite(ms)||ms<0)throw new Error('반응 시간 오류');const bonus=hadWrong?0:Math.max(0,Math.round(RULES.bonusMax-ms*RULES.bonusPerSecond/1000));return (RULES.baseScore+bonus)*(golden?2:1);}
function accuracy(p){const c=Number(p.correct)||0,w=Number(p.wrong)||0;return c+w?c/(c+w):0;}
function sortPlayers(list){return [...list].sort((a,b)=>(b.score||0)-(a.score||0)||(b.correct||0)-(a.correct||0)||accuracy(b)-accuracy(a)||(a.avg_ms??Infinity)-(b.avg_ms??Infinity)||new Date(a.joined_at||0)-new Date(b.joined_at||0)||String(a.id).localeCompare(String(b.id)));}
function avatarEl(player,size=44){return el('span',{class:'avatar',style:`width:${size}px;height:${size}px;background:${AVATARS[player.avatar]||AVATARS.brown}`,'aria-hidden':'true'},el('img',{src:'images/mole.png',alt:''}));}
function withJosa(name,a,b){const s=String(name||'');const c=s.charCodeAt(s.length-1);return s+(c>=0xac00&&c<=0xd7a3&&(c-0xac00)%28!==0?a:b);}
function getStored(storage,key){try{return JSON.parse(storage.getItem(key)||'null');}catch{return null;}}
function putStored(storage,key,value){try{if(value==null)storage.removeItem(key);else storage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
const SOUNDS=Object.freeze({hit:'hit',correct:'correct',wrong:'wrong',combo:'combo',finish:'finish'});
let soundEnabled=true;
function setSoundEnabled(value){soundEnabled=!!value;try{localStorage.setItem(STORAGE.sound,String(soundEnabled));}catch{}}
try{soundEnabled=localStorage.getItem(STORAGE.sound)!=='false';}catch{}
function playSound(name,enabled=soundEnabled){if(!enabled||!SOUNDS[name])return;try{const a=new Audio(`sounds/${SOUNDS[name]}.mp3`);a.volume=name==='hit'?.32:.45;a.play().catch(()=>{});}catch{}}
function csvCell(value){let s=String(value??'');if(/^\s*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
function downloadCSV(filename,rows){const text='\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));const a=el('a',{href:url,download:filename});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

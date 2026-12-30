const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2,'0');
const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseDate = key => { const [y,m,d]=key.split('-').map(Number); return new Date(y,m-1,d,12); };
const monthKey = key => key.slice(0,7);
const monthLabel = key => parseDate(key+'-01').toLocaleDateString('ru-RU',{month:'long',year:'numeric'});
const fmtDate = key => parseDate(key).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
const todayKey = dateKey(new Date());
const safeParse = (key, fallback) => { try { const v=JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; } };
let shifts = safeParse('waiter-shifts-v1', []);
let schedule = safeParse('waiter-schedule-v1', {});
if (!Array.isArray(shifts)) shifts=[];
if (!schedule || typeof schedule!=='object' || Array.isArray(schedule)) schedule={};
const APP_VERSION='4.3.0', BUILD_NUMBER='430', ARCHIVE_SCHEMA=3;
const makeId = () => (globalThis.crypto?.randomUUID?.() || `ws-${Date.now()}-${Math.random().toString(36).slice(2,10)}`);
const minsBetween = (a,b) => {const [h1,m1]=a.split(':').map(Number),[h2,m2]=b.split(':').map(Number);let n=h2*60+m2-(h1*60+m1);if(n<=0)n+=1440;return n;};
const validDateKey = v => { if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false; const [y,m,d]=v.split('-').map(Number); const x=new Date(y,m-1,d); return x.getFullYear()===y&&x.getMonth()===m-1&&x.getDate()===d; };
const validTime = v => typeof v==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
const legacyFingerprint = s => [s.date,s.start,s.end,Number(s.personal||0),Number(s.actual||0),String(s.note||'').trim()].join('|');
function normalizeShift(s, assignId=true){
 if(!s || typeof s!=='object' || Array.isArray(s)) throw Error('В архиве найдена некорректная запись смены.');
 if(!validDateKey(s.date) || !validTime(s.start) || !validTime(s.end)) throw Error('У смены неверная дата или время.');
 const personal=Number(s.personal??0), actual=Number(s.actual??0);
 if(!Number.isFinite(personal)||personal<0||!Number.isFinite(actual)||actual<0) throw Error('Чаевые должны быть неотрицательными числами.');
 if(s.note!=null && typeof s.note!=='string') throw Error('Некорректная заметка в смене.');
 const id=(typeof s.id==='string'||typeof s.id==='number') && String(s.id).trim()?String(s.id):null;
 return {id:id||(assignId?makeId():null),date:s.date,start:s.start,end:s.end,mins:minsBetween(s.start,s.end),personal,actual,note:String(s.note||''),created:Number.isFinite(Number(s.created))?Number(s.created):Date.now()};
}
function normalizeSchedule(value){
 if(!value || typeof value!=='object' || Array.isArray(value)) throw Error('Некорректный календарь графика.');
 const out={};
 for(const [key,val] of Object.entries(value)){
  const date=key.endsWith('__missed')?key.slice(0,-8):key;
  if(!validDateKey(date) || typeof val!=='boolean') throw Error('В архиве найдена некорректная отметка графика.');
  if(val) out[key]=true;
 }
 return out;
}
shifts=shifts.filter(s=>s&&typeof s==='object').map(s=>{try{return normalizeShift(s,true)}catch{return null}}).filter(Boolean);
schedule=(()=>{try{return normalizeSchedule(schedule)}catch{return {}}})();
try {
 const normalizedShifts=JSON.stringify(shifts), normalizedSchedule=JSON.stringify(schedule);
 localStorage.setItem('waiter-shifts-v1',normalizedShifts);
 localStorage.setItem('waiter-schedule-v1',normalizedSchedule);
} catch(err) { console.warn('Waiter Shift: не удалось обновить локальный формат данных',err); }
let calendarMonth = todayKey.slice(0,7), scheduleMonth = todayKey.slice(0,7), selectedDate=todayKey, editingId=null;
let activeTab='home', homeMonth=todayKey.slice(0,7), statMonth=todayKey.slice(0,7), compareA='', compareB='';
const money = n => `${Math.round(Number(n)||0).toLocaleString('ru-RU')} ₽`;

const durationText = n => `${Math.floor(n/60)} ч ${String(n%60).padStart(2,'0')} мин`;
const shiftMins = s => Number(s.mins)||minsBetween(s.start,s.end);
const getShift = key => shifts.find(s=>s.date===key);
const planned = key => schedule[key]===true;
const missed = key => schedule[key+'__missed']===true;

const YANDEX_CLIENT_ID='779017cf78164c3481e5b57544bab9b7';
const YANDEX_TOKEN_KEY='waiter-yandex-oauth-token-v1';
let yandexSyncTimer=null, yandexSyncRunning=false, yandexSyncQueued=false;
function yandexStatus(message){const el=$('yandexSyncStatus');if(el)el.textContent=message;}
function getYandexToken(){try{return localStorage.getItem(YANDEX_TOKEN_KEY)||'';}catch{return '';}}
function setYandexToken(token){try{if(token)localStorage.setItem(YANDEX_TOKEN_KEY,token);else localStorage.removeItem(YANDEX_TOKEN_KEY);return true;}catch{return false;}}
function scheduleYandexSync(){
 if(!getYandexToken())return;
 clearTimeout(yandexSyncTimer);
 yandexSyncTimer=setTimeout(()=>syncYandexBackup(false),1800);
}
async function syncYandexBackup(manual=true){
 const token=getYandexToken();
 if(!token){yandexStatus('Сначала подключи Яндекс Диск.');return false;}
 if(yandexSyncRunning){yandexSyncQueued=true;return false;}
 yandexSyncRunning=true;
 if(manual)yandexStatus('Отправляю архив на Яндекс Диск…');
 try{
  const payload=makeArchivePayload();
  const filename='waiter-shift-backup.json';
  const api='https://cloud-api.yandex.net/v1/disk/resources/upload?path='+encodeURIComponent('app:/'+filename)+'&overwrite=true';
  const linkResponse=await fetch(api,{method:'GET',headers:{Authorization:'OAuth '+token}});
  if(!linkResponse.ok){
   if(linkResponse.status===401){setYandexToken('');throw Error('Токен недействителен или отозван. Подключи Диск заново.');}
   const details=await linkResponse.text().catch(()=> '');
   throw Error('Яндекс API ответил '+linkResponse.status+(details?' · '+details.slice(0,160):''));
  }
  const link=await linkResponse.json();
  if(!link.href)throw Error('Яндекс не вернул ссылку для загрузки файла.');
  const uploadResponse=await fetch(link.href,{method:'PUT',headers:{'Content-Type':'application/json;charset=utf-8'},body:JSON.stringify(payload,null,2)});
  if(!uploadResponse.ok)throw Error('Загрузка файла завершилась с ошибкой HTTP '+uploadResponse.status+'.');
  const stamp=new Date().toLocaleString('ru-RU');
  yandexStatus('Облачная копия обновлена: '+stamp);
  return true;
 }catch(err){
  console.warn('Yandex Disk backup failed',err);
  const msg=String(err?.message||err);
  if(/Failed to fetch|NetworkError|Load failed/i.test(msg)){
   yandexStatus('Не удалось связаться с Яндекс Диском. Возможно, браузер блокирует CORS-запрос. Локальные данные сохранены.');
  }else{
   yandexStatus('Облачная копия не обновлена: '+msg+' Локальные данные сохранены.');
  }
  return false;
 }finally{
  yandexSyncRunning=false;
  if(yandexSyncQueued){yandexSyncQueued=false;scheduleYandexSync();}
 }
}

function persistState(nextShifts,nextSchedule){
 const nextShiftsJSON=JSON.stringify(nextShifts),nextScheduleJSON=JSON.stringify(nextSchedule);
 const oldShifts=localStorage.getItem('waiter-shifts-v1'),oldSchedule=localStorage.getItem('waiter-schedule-v1');
 try{
  localStorage.setItem('waiter-shifts-v1',nextShiftsJSON);
  localStorage.setItem('waiter-schedule-v1',nextScheduleJSON);
  if(localStorage.getItem('waiter-shifts-v1')!==nextShiftsJSON || localStorage.getItem('waiter-schedule-v1')!==nextScheduleJSON) throw Error('Проверка сохранения не пройдена');
  try{
   const backup={format:'waiter-shift-auto-backup-v1',version:'4.3.0',savedAt:new Date().toISOString(),shifts:nextShifts,schedule:nextSchedule};
   localStorage.setItem('waiter-auto-backup-v1',JSON.stringify(backup));
   const backupStatus=$('autoBackupStatus');
   if(backupStatus)backupStatus.textContent='Автокопия обновлена: '+new Date(backup.savedAt).toLocaleString();
  }catch(backupError){
   console.warn('Waiter Shift: автоматическая копия не обновилась',backupError);
   const backupStatus=$('autoBackupStatus');
   if(backupStatus)backupStatus.textContent='Не удалось обновить автокопию. Проверь свободное место.';
  }
  $('saveStatus').textContent='Сохранено';
  scheduleYandexSync();
  return true;
 }catch(err){
  try{
   if(oldShifts===null)localStorage.removeItem('waiter-shifts-v1');else localStorage.setItem('waiter-shifts-v1',oldShifts);
   if(oldSchedule===null)localStorage.removeItem('waiter-schedule-v1');else localStorage.setItem('waiter-schedule-v1',oldSchedule);
  }catch(rollbackErr){console.error('Не удалось откатить локальное хранилище',rollbackErr);}
  $('saveStatus').textContent='Ошибка сохранения';
  console.error('Waiter Shift save failed',err);
  alert('Браузер не смог сохранить данные. Проверь свободное место и разрешения хранения сайта.');
  return false;
 }
}
const saveAll=()=>persistState(shifts,schedule);
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function monthStats(key){
 const arr=shifts.filter(s=>monthKey(s.date)===key);
 return {personal:arr.reduce((a,s)=>a+Number(s.personal||0),0),actual:arr.reduce((a,s)=>a+Number(s.actual||0),0),hours:arr.reduce((a,s)=>a+shiftMins(s),0)/60,count:arr.length};
}
function renderHome(){
 const st=monthStats(homeMonth), diff=st.actual-st.personal;
 $('monthName').textContent=monthLabel(homeMonth);
 $('difference').textContent=(diff>0?'+':diff<0?'−':'')+money(Math.abs(diff));
 $('difference').className='difference '+(diff>0?'positive':diff<0?'negative':'neutral');
 $('differenceMood').textContent=diff>0?'😊 Фактические чаевые выше личных':diff<0?'😔 Фактические чаевые ниже личных':'😐 Личные и фактические чаевые совпадают';
 $('personalMonth').textContent=money(st.personal);$('actualMonth').textContent=money(st.actual);$('hoursMonth').textContent=`${st.hours.toFixed(1).replace('.',',')} ч`;
 $('toggleDetails').textContent=$('monthDetails').classList.contains('hidden')?'Показать суммы и часы ↓':'Скрыть суммы и часы ↑';
 renderCalendar();renderSelected();renderHistory();
}
function renderCalendar(){
 const [y,m]=calendarMonth.split('-').map(Number), first=new Date(y,m-1,1), offset=(first.getDay()+6)%7, count=new Date(y,m,0).getDate();
 $('calendarLabel').textContent=monthLabel(calendarMonth);
 let html='';for(let i=0;i<offset;i++)html+='<span class="blank"></span>';
 for(let d=1;d<=count;d++){const key=`${y}-${pad(m)}-${pad(d)}`,s=getShift(key);let cls='cal-day';if(key===todayKey)cls+=' today';if(key===selectedDate)cls+=' selected';if(s)cls+=' completed';else if(missed(key))cls+=' missed';else if(planned(key))cls+=' planned';html+=`<button class="${cls}" data-date="${key}">${d}${s||missed(key)||planned(key)?'<i></i>':''}</button>`;}
 $('calendar').innerHTML=html;
 $('calendar').querySelectorAll('[data-date]').forEach(b=>b.onclick=()=>{selectedDate=b.dataset.date;renderCalendar();renderSelected();});
}
function renderSelected(){
 const s=getShift(selectedDate),p=planned(selectedDate),m=missed(selectedDate);let html=`<div class="selected-heading">${fmtDate(selectedDate)}</div>`;
 if(s) html+=`<p class="muted">${s.start}–${s.end} · ${durationText(shiftMins(s))}</p><div class="selected-metrics"><span>Личные <b>${money(s.personal)}</b></span><span>Фактические <b>${money(s.actual)}</b></span><span>Разница <b>${money(Number(s.actual||0)-Number(s.personal||0))}</b></span></div><button class="soft-btn" id="editSelected">Редактировать смену</button>`;
 else if(m) html+=`<p class="negative-text">Смена отмечена как пропущенная.</p><div class="actions"><button class="soft-btn" id="undoMissed">Отменить пропуск</button><button class="primary-btn" id="addSelected">Добавить смену</button></div>`;
 else if(p) html+=`<p class="planned-text">Запланированный рабочий день. Смена ещё не заполнена.</p><div class="actions"><button class="primary-btn" id="addSelected">Заполнить смену</button><button class="missed-btn" id="markSelectedMissed">Отметить пропущенной</button></div>`;
 else html+=`<p class="muted">Нет запланированной смены.</p><button class="primary-btn" id="addSelected">Добавить смену</button>`;
 $('selectedDay').innerHTML=html;
 $('editSelected')?.addEventListener('click',()=>openForm(selectedDate,true));
 $('addSelected')?.addEventListener('click',()=>openForm(selectedDate));
 $('markSelectedMissed')?.addEventListener('click',()=>{if(getShift(selectedDate))return;const oldSchedule={...schedule};schedule[selectedDate+'__missed']=true;if(!saveAll())schedule=oldSchedule;renderHome();});
 $('undoMissed')?.addEventListener('click',()=>{const oldSchedule={...schedule};delete schedule[selectedDate+'__missed'];if(!saveAll())schedule=oldSchedule;renderHome();});
}
function renderHistory(){
 const list=$('history');const arr=[...shifts].sort((a,b)=>b.date.localeCompare(a.date));
 if(!arr.length){list.innerHTML='<p class="empty">Смен пока нет. Добавь первую.</p>';return;}
 list.innerHTML=arr.map(s=>{const delta=Number(s.actual||0)-Number(s.personal||0);return `<article class="history-card"><div class="history-top"><div><b>${fmtDate(s.date)}</b><small>${s.start}–${s.end} · ${durationText(shiftMins(s))}</small></div><span>${money(s.actual)}<small class="history-delta ${delta>0?'positive':delta<0?'negative':'neutral'}">Разница ${delta>0?'+':delta<0?'−':''}${money(Math.abs(delta))}</small></span></div><div class="history-bottom">Личные ${money(s.personal)} · Фактические ${money(s.actual)}</div><div class="actions"><button class="soft-btn" data-edit="${esc(s.id)}">Изменить</button><button class="delete-btn" data-delete="${esc(s.id)}">Удалить</button></div></article>`}).join('');
 list.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{const s=shifts.find(x=>String(x.id)===b.dataset.edit);if(s){switchTab('home');openForm(s.date,true);}});
 list.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{if(confirm('Удалить эту смену?')){const oldShifts=shifts.slice();shifts=shifts.filter(x=>String(x.id)!==b.dataset.delete);if(!saveAll())shifts=oldShifts;renderHome();renderStats();renderArchive();}});
}
function openForm(key,edit=false){
 const s=edit?getShift(key):null;editingId=s?.id??null;
 $('shiftDate').value=s?.date||key;$('startTime').value=s?.start||'11:00';$('endTime').value=s?.end||'23:00';
 $('personalTips').value=s?.personal??'';$('actualTips').value=s?.actual??'';$('note').value=s?.note||'';
 $('formTitle').textContent=edit?'Редактировать смену':'Новая смена';$('cancelEdit').classList.remove('hidden');
 $('shiftFormWrap').classList.remove('hidden');$('shiftFormWrap').scrollIntoView({behavior:'smooth',block:'start'});preview();syncAllQuickTimes();
}
function closeForm(){
 $('shiftFormWrap').classList.add('hidden');
 editingId=null;
 $('shiftForm').reset();
 $('startTime').value='11:00';$('endTime').value='23:00';
 preview();syncAllQuickTimes();
}
function preview(){$('durationPreview').textContent='Продолжительность: '+durationText(minsBetween($('startTime').value||'11:00',$('endTime').value||'23:00'));}
function renderSchedule(){
 const [y,m]=scheduleMonth.split('-').map(Number),first=new Date(y,m-1,1),off=(first.getDay()+6)%7,n=new Date(y,m,0).getDate();$('scheduleLabel').textContent=monthLabel(scheduleMonth);
 let h='';for(let i=0;i<off;i++)h+='<span class="blank"></span>';for(let d=1;d<=n;d++){let k=`${y}-${pad(m)}-${pad(d)}`;h+=`<button class="schedule-day ${planned(k)?'on':''}" data-schedule="${k}">${d}</button>`;}
 $('scheduleCalendar').innerHTML=h;$('scheduleCalendar').querySelectorAll('[data-schedule]').forEach(b=>b.onclick=()=>{let k=b.dataset.schedule,oldSchedule={...schedule};if(planned(k))delete schedule[k];else{schedule[k]=true;delete schedule[k+'__missed'];}if(!saveAll())schedule=oldSchedule;renderSchedule();renderHome();});
}
function monthRangeKeys(){
 const dated=shifts.map(s=>monthKey(s.date)).filter(Boolean).sort();
 const start=dated[0]||todayKey.slice(0,7), end=todayKey.slice(0,7);
 const [sy,sm]=start.split('-').map(Number),[ey,em]=end.split('-').map(Number);
 let cur=new Date(sy,sm-1,1),last=new Date(ey,em-1,1),out=[];
 while(cur<=last&&out.length<120){out.push(`${cur.getFullYear()}-${pad(cur.getMonth()+1)}`);cur.setMonth(cur.getMonth()+1);}
 [statMonth,compareA,compareB].filter(Boolean).forEach(k=>{if(!out.includes(k))out.push(k);});
 return out.sort();
}
function renderStats(){
 const keys=monthRangeKeys();
 $('statsMonth').textContent=monthLabel(statMonth);
 const st=monthStats(statMonth),diff=st.actual-st.personal;
 $('statPersonal').textContent=money(st.personal);$('statActual').textContent=money(st.actual);
 $('statDiff').textContent=(diff>0?'+':diff<0?'−':'')+money(Math.abs(diff));
 $('statDiff').className='stats-total '+(diff>0?'positive-text':diff<0?'negative-text':'neutral-text');
 $('statHours').textContent=st.hours.toFixed(1).replace('.',',')+' ч';$('statCount').textContent=st.count;
 const recent=keys.slice(-6),max=Math.max(1,...recent.flatMap(k=>{let x=monthStats(k);return [x.personal,x.actual]}));
 $('bars').innerHTML=recent.map(k=>{let x=monthStats(k);return `<div class="bar-group"><div class="bars"><i class="bar personal-bar" title="Личные: ${money(x.personal)}" style="height:${Math.max(3,x.personal/max*100)}%"></i><i class="bar actual-bar" title="Фактические: ${money(x.actual)}" style="height:${Math.max(3,x.actual/max*100)}%"></i></div><small>${parseDate(k+'-01').toLocaleDateString('ru-RU',{month:'short'})}</small></div>`;}).join('')||'<p class="muted">Данные появятся после первых смен.</p>';
 if(!compareA)compareA=keys.length>1?keys[keys.length-2]:statMonth;
 if(!compareB)compareB=statMonth;
 const opts=keys.map(k=>`<option value="${k}">${monthLabel(k)}</option>`).join('');
 $('compareA').innerHTML=opts;$('compareB').innerHTML=opts;
 $('compareA').value=keys.includes(compareA)?compareA:statMonth;
 $('compareB').value=keys.includes(compareB)?compareB:statMonth;
 compareA=$('compareA').value;compareB=$('compareB').value;
 $('compareALabel').textContent=monthLabel(compareA);$('compareBLabel').textContent=monthLabel(compareB);
 const a=monthStats(compareA),b=monthStats(compareB);
 $('compareRows').innerHTML=[
  ['Личные чаевые',money(a.personal),money(b.personal)],
  ['Фактические чаевые',money(a.actual),money(b.actual)],
  ['Разница чаевых',money(a.actual-a.personal),money(b.actual-b.personal)],
  ['Отработанные часы',a.hours.toFixed(1).replace('.',',')+' ч',b.hours.toFixed(1).replace('.',',')+' ч'],
  ['Количество смен',String(a.count),String(b.count)]
 ].map(([label,av,bv])=>`<div class="compare-row"><span>${label}</span><b>${av}</b><b>${bv}</b></div>`).join('');
}
function switchTab(tab){
 activeTab=tab;
 document.querySelectorAll('.tab-page').forEach(p=>p.classList.toggle('active',p.id==='page-'+tab));
 document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
 if(tab==='stats')renderStats();
 if(tab==='archive')renderArchive();
 window.scrollTo(0,0);
}
function renderArchive(){$('archiveCount').textContent=`Смен в архиве: ${shifts.length}`;$('archiveSchema').textContent=`Формат архива: ${ARCHIVE_SCHEMA}`;}
function makeArchivePayload(){
 return {
  app:'waiter-shift',schemaVersion:ARCHIVE_SCHEMA,appVersion:APP_VERSION,build:BUILD_NUMBER,
  createdAt:new Date().toISOString(),
  shifts:shifts.map(s=>normalizeShift(s,true)),
  schedule:normalizeSchedule(schedule),
  settings:{}
 };
}
function setBackupStatus(message){
 if($('backupStatus'))$('backupStatus').textContent=message;
 if($('archiveBackupStatus'))$('archiveBackupStatus').textContent=message;
}
async function downloadJSON(){
 try{
  const payload=makeArchivePayload();
  const json=JSON.stringify(payload,null,2);
  const filename=`waiter-shift-backup-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;
  const blob=new Blob([json],{type:'application/json;charset=utf-8'});
  // iOS/Yandex may expose the share sheet. User explicitly chooses Save to Files.
  if(typeof navigator.share==='function' && typeof File==='function'){
   const file=new File([blob],filename,{type:'application/json'});
   if(!navigator.canShare || navigator.canShare({files:[file]})){
    try{
     await navigator.share({files:[file],title:'Waiter Shift: резервная копия'});
     setBackupStatus('Архив передан в меню «Поделиться». Выбери «Сохранить в Файлы».');
     return true;
    }catch(shareErr){
     if(shareErr?.name==='AbortError'){setBackupStatus('Сохранение архива отменено.');return false;}
     console.warn('Системное меню недоступно, пробую скачивание',shareErr);
    }
   }
  }
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=filename;link.rel='noopener';link.style.position='fixed';link.style.left='-10000px';
  document.body.appendChild(link);link.click();
  setTimeout(()=>{link.remove();URL.revokeObjectURL(url);},60000);
  setBackupStatus('Архив сформирован. Проверь загрузки браузера.');
  return true;
 }catch(err){
  console.error('Archive export failed',err);
  setBackupStatus('Не удалось сформировать архив.');
  alert('Не удалось создать архив: '+(err?.message||'ошибка данных'));
  return false;
 }
}
function importJSON(file,mode){
 const reader=new FileReader();
 reader.onload=()=>{
  try{
   const data=JSON.parse(String(reader.result||''));
   if(!data||typeof data!=='object'||Array.isArray(data)||data.app!=='waiter-shift')throw Error('Это не архив Waiter Shift.');
   const version=Number(data.schemaVersion||2);
   if(!Number.isInteger(version)||version<2||version>ARCHIVE_SCHEMA)throw Error('Версия архива не поддерживается.');
   if(!Array.isArray(data.shifts))throw Error('В архиве отсутствует список смен.');
   if(!data.schedule||typeof data.schedule!=='object'||Array.isArray(data.schedule))throw Error('В архиве отсутствует график.');
   if(version>=3&&(data.settings==null||typeof data.settings!=='object'||Array.isArray(data.settings)))throw Error('Некорректный раздел настроек.');
   const importedShifts=data.shifts.map(s=>normalizeShift(s,true));
   const importedIds=new Set();
   for(const shift of importedShifts){
    const id=String(shift.id);
    if(importedIds.has(id))throw Error('В архиве повторяется ID смены.');
    importedIds.add(id);
   }
   const importedSchedule=normalizeSchedule(data.schedule);
   let nextShifts,nextSchedule;
   if(mode==='replace'){
    nextShifts=importedShifts;
    nextSchedule=importedSchedule;
   }else if(mode==='merge'){
    nextShifts=shifts.slice();
    const ids=new Set(nextShifts.map(s=>String(s.id)));
    const fingerprints=new Set(nextShifts.map(legacyFingerprint));
    for(const shift of importedShifts){
     const id=String(shift.id),fingerprint=legacyFingerprint(shift);
     if(!ids.has(id)&&!fingerprints.has(fingerprint)){
      nextShifts.push(shift);ids.add(id);fingerprints.add(fingerprint);
     }
    }
    nextSchedule={...schedule,...importedSchedule};
   }else throw Error('Не выбран режим восстановления.');
   // Persist both stores first; only then replace in-memory values.
   if(!persistState(nextShifts,nextSchedule))throw Error('Сохранение восстановленных данных не удалось. Текущая база не изменена.');
   shifts=nextShifts;schedule=nextSchedule;
   selectedDate=todayKey;calendarMonth=monthKey(todayKey);homeMonth=monthKey(todayKey);
   renderHome();renderSchedule();renderStats();renderArchive();
   alert(mode==='replace'?'Архив восстановлен. Текущие данные заменены.':'Архив объединён. Совпадающие записи пропущены.');
  }catch(err){
   console.error('Archive restore failed',err);
   alert('Не удалось восстановить архив: '+(err?.message||'неверный формат файла'));
  }
 };
 reader.onerror=()=>alert('Не удалось прочитать выбранный файл.');
 reader.readAsText(file);
}
$('shiftForm').addEventListener('submit',e=>{
 e.preventDefault();
 try{
  const date=$('shiftDate').value,start=$('startTime').value,end=$('endTime').value;
  if(!date||!start||!end){alert('Заполни дату, время прихода и ухода.');return;}
  const personal=Number($('personalTips').value||0),actual=Number($('actualTips').value||0);
  if(!Number.isFinite(personal)||personal<0||!Number.isFinite(actual)||actual<0){alert('Чаевые должны быть неотрицательными числами.');return;}
  const wasNew=!editingId;
  const item={id:editingId||makeId(),date,start,end,mins:minsBetween(start,end),personal,actual,note:$('note').value.trim(),created:Date.now()};
  const previous=shifts;
  if(editingId)shifts=shifts.map(s=>String(s.id)===String(editingId)?item:s);
  else shifts=[...shifts,item];
  const oldSchedule={...schedule};delete schedule[date+'__missed'];
  if(!saveAll()){shifts=previous;schedule=oldSchedule;return;}
  selectedDate=date;calendarMonth=monthKey(date);homeMonth=monthKey(date);
  closeForm();renderHome();renderStats();renderArchive();
  if(wasNew)offerBackup();
 }catch(err){console.error('Shift save failed',err);alert('Не удалось сохранить смену: '+(err?.message||'неизвестная ошибка'));}
});
let backupOfferTimer=null;
function offerBackup(){
 const offer=$('backupOffer');if(!offer)return;
 clearTimeout(backupOfferTimer);
 offer.classList.remove('hidden');
 offer.scrollIntoView({behavior:'smooth',block:'nearest'});
 backupOfferTimer=setTimeout(()=>offer.classList.add('hidden'),15000);
}
function syncQuickTimeSelection(target){
 const input=$(target);
 document.querySelectorAll(`[data-time-target="${target}"]`).forEach(btn=>{
  const selected=btn.dataset.time===input.value;
  btn.classList.toggle('selected-time',selected);btn.classList.toggle('is-selected',selected);
  btn.setAttribute('aria-pressed',selected?'true':'false');
 });
}
function syncAllQuickTimes(){syncQuickTimeSelection('startTime');syncQuickTimeSelection('endTime');}
$('backupOfferBtn')?.addEventListener('click',()=>{clearTimeout(backupOfferTimer);downloadJSON();});
$('dismissBackupOffer')?.addEventListener('click',()=>{clearTimeout(backupOfferTimer);$('backupOffer').classList.add('hidden');});

function downloadAutoBackup(){
 const raw=localStorage.getItem('waiter-auto-backup-v1');
 if(!raw){alert('Автоматическая копия пока не создана. Сохрани хотя бы одну смену.');return;}
 const blob=new Blob([raw],{type:'application/json'});
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');
 a.href=url;a.download='waiter-shift-auto-backup.json';
 document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}


$('yandexAuthorize')?.addEventListener('click',()=>{
 const url='https://oauth.yandex.ru/authorize?response_type=token&client_id='+encodeURIComponent(YANDEX_CLIENT_ID);
 window.open(url,'_blank','noopener');
 yandexStatus('Разреши доступ Яндексу. На странице verification_code скопируй значение access_token из адресной строки и вставь его сюда.');
});
$('saveYandexToken')?.addEventListener('click',()=>{
 const token=String($('yandexToken')?.value||'').trim();
 if(!token){yandexStatus('Вставь OAuth-токен, полученный после подтверждения доступа.');return;}
 if(!setYandexToken(token)){yandexStatus('Не удалось сохранить токен в этом браузере.');return;}
 $('yandexToken').value='';
 yandexStatus('Токен сохранён локально. Проверяю подключение…');
 syncYandexBackup(true);
});
$('removeYandexToken')?.addEventListener('click',()=>{
 setYandexToken('');
 if($('yandexToken'))$('yandexToken').value='';
 yandexStatus('Яндекс Диск отключён. Локальное сохранение продолжает работать.');
});
$('syncYandexNow')?.addEventListener('click',()=>syncYandexBackup(true));
if(getYandexToken())yandexStatus('Яндекс Диск подключён. Проверяю облачную копию при следующем сохранении.');

$('cancelEdit').onclick=closeForm;
$('cancelNew').onclick=closeForm;
$('downloadAutoBackup').onclick=downloadAutoBackup;
$('startTime').oninput=()=>{preview();syncQuickTimeSelection('startTime');};
$('endTime').oninput=()=>{preview();syncQuickTimeSelection('endTime');};
document.querySelectorAll('[data-time-target]').forEach(btn=>btn.addEventListener('click',()=>{
 const input=$(btn.dataset.timeTarget);input.value=btn.dataset.time;
 input.dispatchEvent(new Event('input',{bubbles:true}));syncQuickTimeSelection(btn.dataset.timeTarget);
}));
$('calendarPrev').onclick=()=>{let d=parseDate(calendarMonth+'-01');d.setMonth(d.getMonth()-1);calendarMonth=monthKey(dateKey(d));renderCalendar();};
$('calendarNext').onclick=()=>{let d=parseDate(calendarMonth+'-01');d.setMonth(d.getMonth()+1);calendarMonth=monthKey(dateKey(d));renderCalendar();};
$('homeMonthPrev').onclick=()=>{let d=parseDate(homeMonth+'-01');d.setMonth(d.getMonth()-1);homeMonth=monthKey(dateKey(d));renderHome();};
$('homeMonthNext').onclick=()=>{let d=parseDate(homeMonth+'-01');d.setMonth(d.getMonth()+1);homeMonth=monthKey(dateKey(d));renderHome();};
$('statsPrev').onclick=()=>{let d=parseDate(statMonth+'-01');d.setMonth(d.getMonth()-1);statMonth=monthKey(dateKey(d));renderStats();};
$('statsNext').onclick=()=>{let d=parseDate(statMonth+'-01');d.setMonth(d.getMonth()+1);statMonth=monthKey(dateKey(d));renderStats();};
$('schedulePrev').onclick=()=>{let d=parseDate(scheduleMonth+'-01');d.setMonth(d.getMonth()-1);scheduleMonth=monthKey(dateKey(d));renderSchedule();};
$('scheduleNext').onclick=()=>{let d=parseDate(scheduleMonth+'-01');d.setMonth(d.getMonth()+1);scheduleMonth=monthKey(dateKey(d));renderSchedule();};
$('toggleDetails').onclick=()=>{$('monthDetails').classList.toggle('hidden');$('toggleDetails').textContent=$('monthDetails').classList.contains('hidden')?'Показать суммы и часы ↓':'Скрыть суммы и часы ↑';};
$('toggleSchedule').onclick=()=>{$('schedulePanel').classList.toggle('hidden');$('toggleSchedule').textContent=$('schedulePanel').classList.contains('hidden')?'График работы ＋':'Свернуть график работы −';};
$('exportCSV').onclick=()=>{const rows=[['Дата','Начало','Окончание','Минуты','Личные чаевые','Фактические чаевые','Заметка'],...shifts.map(s=>[s.date,s.start,s.end,shiftMins(s),s.personal,s.actual,s.note])];const csv='\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='waiter-shift.csv';a.click();};
$('backupBtn').addEventListener('click',()=>{downloadJSON();});
let pendingRestoreFile=null;
$('restoreFile').addEventListener('change',e=>{
 const file=e.target.files&&e.target.files[0];
 pendingRestoreFile=file||null;
 $('restoreChoice').classList.toggle('hidden',!pendingRestoreFile);
 $('restoreSelectedName').textContent=pendingRestoreFile?`Выбран файл: ${pendingRestoreFile.name}`:'';
 e.target.value='';
});
$('chooseRestoreFile').addEventListener('click',()=>$('restoreFile').click());
$('restoreReplace').addEventListener('click',()=>{
 if(!pendingRestoreFile)return;
 const file=pendingRestoreFile;pendingRestoreFile=null;$('restoreChoice').classList.add('hidden');
 importJSON(file,'replace');
});
$('restoreMerge').addEventListener('click',()=>{
 if(!pendingRestoreFile)return;
 const file=pendingRestoreFile;pendingRestoreFile=null;$('restoreChoice').classList.add('hidden');
 importJSON(file,'merge');
});
$('cancelRestore').addEventListener('click',()=>{
 pendingRestoreFile=null;$('restoreChoice').classList.add('hidden');$('restoreSelectedName').textContent='';
});
$('compareA').onchange=e=>{compareA=e.target.value;renderStats();};$('compareB').onchange=e=>{compareB=e.target.value;renderStats();};
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));
if('serviceWorker' in navigator){
 window.addEventListener('load',()=>{
  navigator.serviceWorker.register('./sw.js').then(reg=>{
   if(reg.waiting)$('updateBanner').classList.remove('hidden');
   reg.addEventListener('updatefound',()=>{
    const worker=reg.installing;
    worker?.addEventListener('statechange',()=>{
     if(worker.state==='installed'&&navigator.serviceWorker.controller)$('updateBanner').classList.remove('hidden');
    });
   });
   window.setInterval(()=>reg.update().catch(()=>{}),6*60*60*1000);
  }).catch(error=>console.warn('SW registration failed',error));
 });
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(!window.__waiterSwReloaded){window.__waiterSwReloaded=true;location.reload();}
 });
}
$('applyUpdate').onclick=async()=>{const reg=await navigator.serviceWorker.getRegistration();if(reg?.waiting){reg.waiting.postMessage({type:'SKIP_WAITING'});}else{location.reload();}};
renderHome();renderSchedule();renderStats();renderArchive();preview();
try{
 if(!localStorage.getItem('waiter-auto-backup-v1')){
  localStorage.setItem('waiter-auto-backup-v1',JSON.stringify({
   format:'waiter-shift-auto-backup-v1',version:'4.3.0',savedAt:new Date().toISOString(),shifts,schedule
  }));
 }
}catch(error){console.warn('Waiter Shift: initial auto-backup unavailable',error);}


// Keep the bottom bar aligned with the actually visible viewport in mobile browsers.
(function keepBottomNavInVisualViewport(){
 const nav=document.querySelector('.bottom-nav');
 if(!nav)return;
 const sync=()=>{
  const vv=window.visualViewport;
  const bottomGap=vv?Math.max(0,window.innerHeight-(vv.height+vv.offsetTop)):0;
  nav.style.setProperty('--waiter-nav-bottom',bottomGap+'px');
 };
 sync();
 window.addEventListener('resize',sync,{passive:true});
 window.addEventListener('orientationchange',()=>setTimeout(sync,80),{passive:true});
 if(window.visualViewport){
  window.visualViewport.addEventListener('resize',sync,{passive:true});
  window.visualViewport.addEventListener('scroll',sync,{passive:true});
 }
})();

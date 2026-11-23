import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Модель DOM проверяет обработчики и реальные API; это не браузер и не проверка CSS-layout.
const base=new URL('../',import.meta.url);
const read=path=>readFileSync(new URL(path,base),'utf8');
const fixture=JSON.parse(read('tests/fixtures/roommatch-integration.json'));
const plain=value=>JSON.parse(JSON.stringify(value));
const PROFILE='roommatch.profile.v5',FAVORITES='roommatch.favorites.v5';
class Element {
  constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.style={};this.dataset={};this.hidden=false;this.value='';this.checked=false;this.listeners={};this._text='';this.className='';this.classList={toggle:(name,on)=>{const set=new Set(this.className.split(' ').filter(Boolean));if(on)set.add(name);else set.delete(name);this.className=[...set].join(' ');},add:name=>this.classList.toggle(name,true),remove:name=>this.classList.toggle(name,false)};}
  append(...nodes){for(const node of nodes){if(typeof node==='string'){this._text+=node;continue;}node.parentElement=this;this.children.push(node);}}
  appendChild(node){this.append(node);return node;}
  replaceChildren(...nodes){this.children=[];this._text='';this.append(...nodes);}
  set textContent(value){this._text=String(value);this.children=[];}
  get textContent(){return this._text+this.children.map(node=>node.textContent).join('');}
  setAttribute(key,value){this.attrs[key]=String(value);if(key==='class')this.className=value;if(['id','name','type','value'].includes(key))this[key]=String(value);if(key==='hidden')this.hidden=true;if(key.startsWith('data-'))this.dataset[key.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=value;}
  getAttribute(key){return this.attrs[key]??null;}
  removeAttribute(key){delete this.attrs[key];}
  matches(selector){if(selector.startsWith('.'))return this.className.split(' ').includes(selector.slice(1));if(selector.startsWith('#'))return this.id===selector.slice(1);const m=selector.match(/^(\w+)?\[([\w-]+)(?:="([^"]*)")?\]$/);if(m)return (!m[1]||this.tagName===m[1])&&this.getAttribute(m[2])!==null&&(m[3]===undefined||this.getAttribute(m[2])===m[3]);return this.tagName===selector;}
  querySelectorAll(selector){const parts=selector.trim().split(/\s+/);const all=this.children.flatMap(node=>[node,...node.descendants()]);return all.filter(node=>{if(!node.matches(parts.at(-1)))return false;let parent=node.parentElement;for(let i=parts.length-2;i>=0;i--){while(parent&&!parent.matches(parts[i]))parent=parent.parentElement;if(!parent)return false;parent=parent.parentElement;}return true;});}
  descendants(){return this.children.flatMap(node=>[node,...node.descendants()]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector);}
  addEventListener(type,handler){(this.listeners[type]??=[]).push(handler);}
  emit(type){return Promise.all((this.listeners[type]||[]).map(handler=>handler({preventDefault(){},target:this,key:''})));}
  focus(){this.focused=true;}
  select(){this.selected=true;}
}
function boot(options={}){
  const root=new Element('document'),stack=[root];const html=read('index.html');
  for(const match of html.matchAll(/<!--[\s\S]*?-->|<![^>]*>|<\/?[\w-]+\b[^>]*>|[^<]+/g)){
    const text=match[0];if(text.startsWith('<!'))continue;if(text.startsWith('</')){stack.pop();continue;}if(!text.startsWith('<')){stack.at(-1)._text+=text;continue;}
    const tag=text.match(/^<([\w-]+)/)[1],node=new Element(tag);for(const a of text.slice(tag.length+1,-1).matchAll(/([\w-]+)(?:="([^"]*)")?/g))node.setAttribute(a[1],a[2]??'');stack.at(-1).append(node);if(!text.endsWith('/>')&&!['meta','link','input','br','hr'].includes(tag))stack.push(node);
  }
  const document={createElement:tag=>new Element(tag),getElementById:id=>root.querySelector('#'+id),querySelector:selector=>root.querySelector(selector),querySelectorAll:selector=>root.querySelectorAll(selector)};
  let hash=options.hash||'',pending=false,calculations=0;const events={};const values=options.values||new Map(),operations=[];
  const storage={getItem(key){operations.push(['get',key]);return values.get(key)??null;},setItem(key,value){operations.push(['set',key]);if(options.failWrite)throw Object.assign(new Error('quota'),{name:'QuotaExceededError'});values.set(key,String(value));},removeItem(key){operations.push(['remove',key]);if(options.failRemove===key)throw new Error('denied');values.delete(key);}};
  const window={location:{get hash(){return hash;},set hash(value){if(value!==hash){hash=value;pending=true;}}},history:{replaceState(a,b,value){hash=value;}},addEventListener(type,handler){events[type]=handler;},scrollY:0,scrollTo(a,b){this.scrollY=typeof a==='number'?b:(a.top||0);},navigator:{},setTimeout,clearTimeout};
  Object.defineProperty(window,'localStorage',{get(){if(options.denyStorage)throw new Error('denied');return storage;}});
  const context=vm.createContext({window,document,navigator:window.navigator,Intl,URL,console,setTimeout,clearTimeout});
  for(const script of root.querySelectorAll('script')){
    const path=script.getAttribute('src');vm.runInContext(read(path),context,{filename:path});
    if(path==='js/matching.js'){const original=window.RoomMatchMatching.evaluateCandidates;window.RoomMatchMatching.evaluateCandidates=(...args)=>{calculations++;return original(...args);};}
  }
  const flush=()=>{let limit=0;while(pending){assert.ok(limit++<10,'hash loop');pending=false;events.hashchange?.();}};
  const id=name=>document.getElementById(name),active=()=>id('public-screen');
  const go=route=>{window.location.hash=route.startsWith('#')?route:'#/'+route;flush();};
  const click=async node=>{assert.ok(node,'missing control');await node.emit('click');if(node.tagName==='a')window.location.hash=node.href;flush();};
  const input=(name,value)=>{const node=id('draft-'+name);assert.ok(node,name);node.value=String(value);node.emit('input');};
  const choose=(name,index)=>{const node=id('draft-'+name+'-'+index);assert.ok(node,name);node.checked=true;node.emit('change');};
  const submit=()=>{const form=active().querySelector('form');assert.ok(form,'active form');form.emit('submit');flush();};
  return {window,document,id,active,go,click,input,choose,submit,flush,values,operations,run:code=>vm.runInContext(code,context),get calculations(){return calculations;}};
}
function broadProfile(site){const candidate=plain(site.window.RoomMatchData[0]);return {...candidate,id:'user-local',displayName:'Тестовый сосед',age:candidate.preferredAgeMin,sex:candidate.preferredSex==='any'?candidate.sex:candidate.preferredSex,preferredSex:'any',preferredAgeMin:18,preferredAgeMax:100,districtSelection:{mode:'all',districtIds:[]},budgetMin:5000,budgetMax:700000,bedtimeExact:null,housingFormat:candidate.housingFormat==='joint_rent'?'joint_rent':candidate.housingFormat==='seeking_room'?'offering_room':'seeking_room',moveInTiming:'flexible',aboutMe:''};}
function restore(site,profile=broadProfile(site)){site.window.RoomMatchPages.questionnaire.restore(profile);site.window.RoomMatchApp.invalidate();return profile;}
function formUntilResults(site){
  const p=broadProfile(site);site.go('form/about');
  site.input('displayName',p.displayName);site.input('age',p.age);site.input('preferredAgeMin',18);site.input('preferredAgeMax',100);site.choose('sex',p.sex==='male'?0:1);site.choose('preferredSex',2);site.submit();assert.equal(site.window.location.hash,'#/form/housing');
  const city=site.id('draft-cityId');city.value=p.cityId;city.emit('change');site.input('budgetMin',5000);site.input('budgetMax',700000);site.id('draft-anyDistrict').checked=true;site.id('draft-anyDistrict').emit('change');for(const key of ['housingFormat','moveInTiming'])site.choose(key,site.window.RoomMatchQuestions[key].options.findIndex(o=>o.value===p[key]));site.submit();
  for(const key of ['bedtime','wakeTime','quietAfter','cleaning','dishes','guests','homeWorkDays'])site.choose(key,p[key]-1);if(p.guests!==1)site.choose('overnightGuests',p.overnightGuests-1);site.submit();
  for(const key of ['smokingTolerance','petTolerance','foodModel','personalItemsRule'])site.choose(key,p[key]-1);site.choose('priorities',0);site.choose('priorities',2);site.choose('priorities',4);site.input('aboutMe','Описание только в памяти');site.id('draft-platform-telegram').checked=true;site.id('draft-platform-telegram').emit('change');site.input('contact','@demo_name');site.submit();
  assert.equal(site.window.location.hash,'#/matches');assert.equal(site.window.RoomMatchApp.profile().scenarioAnswers,null);site.go('week/1');
  site.window.RoomMatchScenarios.forEach((story,index)=>{assert.equal(site.window.location.hash,'#/week/'+(index+1));assert.equal(site.id('draft-'+story.id+'-0').checked,false);site.choose(story.id,p.scenarioAnswers[story.id]-1);site.submit();});
  assert.equal(site.window.location.hash,'#/matches');return p;
}

test('UI: пустая анкета и прямые ссылки не обходят обязательные ответы',()=>{const s=boot();s.go('week/7');assert.equal(s.window.location.hash,'#/form/about');assert.equal(s.id('draft-age').value,'');assert.equal(s.id('draft-sex-0').checked,false);s.submit();assert.equal(s.active().querySelector('.draft-errors').hidden,false);s.go('matches');assert.equal(s.calculations,0);assert.match(s.active().textContent,/Сначала заверши/);assert.equal(s.values.has(PROFILE),false);});
test('UI: полный реальный путь, отчёт, ручное копирование, избранное и демо-заявка',async()=>{const s=boot();formUntilResults(s);assert.ok(s.window.RoomMatchApp.state.selection.eligible.length);assert.equal(s.calculations,2);s.window.RoomMatchApp.saveProfile();const chosen=s.window.RoomMatchApp.state.selection.eligible[0];await s.click(s.id('favorite-'+chosen.profile.id));assert.deepEqual(JSON.parse(s.values.get(FAVORITES)),[chosen.profile.id]);await s.click(s.id('details-'+chosen.profile.id));assert.match(s.active().textContent,/Ваше соседство в деталях/);assert.match(s.active().textContent,/Семь историй/);assert.equal(s.calculations,2);const copy=s.active().querySelectorAll('button').find(b=>b.textContent==='Скопировать');await s.click(copy);assert.equal(s.active().querySelector('.manual-copy').hidden,false);s.go('request/'+chosen.profile.id);await s.click(s.active().querySelectorAll('button').find(b=>b.textContent==='Отправить демо-заявку →'));assert.match(s.active().textContent,/Демо-заявка принята/);assert.match(s.active().textContent,/demo-contact@example.invalid/);assert.deepEqual([...s.values.keys()].sort(),[PROFILE,FAVORITES].sort());});
test('UI: сохраняется только допустимый профиль; описание, контакты и заявки не восстанавливаются',async()=>{const s=boot();formUntilResults(s);s.window.RoomMatchApp.saveProfile();const saved=JSON.parse(s.values.get(PROFILE));assert.equal(saved.schemaVersion,5);for(const key of ['aboutMe','about','contacts','contactDraft','score','demoRequest'])assert.equal(Object.hasOwn(saved,key),false,key);const reloaded=boot({values:s.values});assert.equal(reloaded.calculations,0);assert.equal(reloaded.window.RoomMatchApp.validation().valid,true);assert.equal(reloaded.window.RoomMatchApp.profile().aboutMe,'');reloaded.go('form/boundaries');assert.equal(reloaded.id('draft-aboutMe').value,'');assert.equal(reloaded.id('draft-contact'),null);reloaded.go('matches');assert.equal(reloaded.calculations,1);});
test('UI: каждый из 10 городов показывает только собственные активные районы; смена города сбрасывает выбор',()=>{const s=boot();restore(s);s.go('form/housing');assert.equal(s.id('draft-cityId').children.length,11);for(const city of s.window.RoomMatchGeo){const select=s.id('draft-cityId');select.value=city.id;select.emit('change');const ids=s.active().querySelectorAll('input').filter(node=>(node.id||'').startsWith('draft-district-')).map(node=>node.id.slice(15));assert.deepEqual(ids,plain(city.divisions.filter(d=>d.status==='active').map(d=>d.id)));assert.equal(s.id('draft-anyDistrict').checked,false);const first=s.id('draft-district-'+ids[0]);first.checked=true;first.emit('change');const second=s.id('draft-district-'+ids[1]);second.checked=true;second.emit('change');assert.equal(s.window.RoomMatchApp.profile().districtSelection.districtIds.length,2);}
 s.id('draft-cityId').value='moscow';s.id('draft-cityId').emit('change');assert.deepEqual(plain(s.window.RoomMatchApp.profile().districtSelection),{mode:'selected',districtIds:[]});});
test('UI: неактивная территория не показывается, all передаётся с пустым массивом',()=>{const s=boot();restore(s);const city=s.window.RoomMatchGeo.find(c=>c.id===s.window.RoomMatchApp.profile().cityId);city.divisions[0].status='inactive';s.go('form/housing');s.id('draft-anyDistrict').checked=false;s.id('draft-anyDistrict').emit('change');assert.equal(s.id('draft-district-'+city.divisions[0].id),null);s.id('draft-anyDistrict').checked=true;s.id('draft-anyDistrict').emit('change');assert.deepEqual(plain(s.window.RoomMatchApp.profile().districtSelection),{mode:'all',districtIds:[]});});
test('UI: выбранные города и районы реально меняют обязательный допуск',()=>{const s=boot();let p=restore(s);s.go('matches');assert.ok(s.window.RoomMatchApp.state.selection.eligible.length);const candidate=plain(s.window.RoomMatchData[0]);const other=s.window.RoomMatchGeo.find(c=>c.id!==candidate.cityId);s.go('form/housing');s.id('draft-cityId').value=other.id;s.id('draft-cityId').emit('change');s.id('draft-anyDistrict').checked=true;s.id('draft-anyDistrict').emit('change');s.go('matches');let result=s.window.RoomMatchApp.state.selection.excluded.find(x=>x.profile.id===candidate.id).result;assert.ok(result.blockerCodes.includes('CITY_MISMATCH'));p={...p,districtSelection:{mode:'selected',districtIds:[s.window.RoomMatchGeo.find(c=>c.id===p.cityId).divisions.find(d=>!candidate.districtSelection.districtIds.includes(d.id)).id]}};assert.equal(candidate.districtSelection.mode,'selected');restore(s,p);s.window.RoomMatchApp.navigate('matches');s.flush();result=s.window.RoomMatchApp.state.selection.excluded.find(x=>x.profile.id===candidate.id).result;assert.ok(result.blockerCodes.includes('DISTRICTS_DISJOINT'));});
test('UI: ответы сохраняются при возвратах; редактирование аннулирует результаты и демо-заявки',()=>{const s=boot();formUntilResults(s);s.window.RoomMatchApp.state.accepted.add('candidate-01');s.go('form/about');s.input('displayName','Другой псевдоним');assert.equal(s.window.RoomMatchApp.state.selection,null);assert.equal(s.window.RoomMatchApp.state.accepted.size,0);s.go('privacy');s.go('form/about');assert.equal(s.id('draft-displayName').value,'Другой псевдоним');s.go('week/7');assert.ok(s.active().querySelectorAll('input').some(node=>node.checked));s.go('matches');assert.equal(s.calculations,3);});
test('UI: каталог использует 4050 анкет и не создаёт тысячи карточек',async()=>{const s=boot();const p=restore(s);s.run(`for(const c of window.RoomMatchData){c.cityId=${JSON.stringify(p.cityId)};c.districtSelection={mode:'all',districtIds:[]};c.budgetMin=5000;c.budgetMax=700000;c.preferredSex='any';c.preferredAgeMin=18;c.preferredAgeMax=100;c.housingFormat='joint_rent';c.moveInTiming='flexible';}`);p.housingFormat='joint_rent';restore(s,p);s.go('matches');assert.equal(s.active().querySelectorAll('.match-card').length,5);assert.equal(s.window.RoomMatchApp.state.selection.eligible.length,4050);s.window.scrollY=380;await s.click(s.id('more-candidates'));assert.equal(s.active().querySelectorAll('.match-card').length,25);assert.equal(s.window.scrollY,380);await s.click(s.active().querySelectorAll('button').find(b=>b.textContent==='Следующие →'));assert.equal(s.active().querySelectorAll('.match-card').length,25);assert.match(s.active().textContent,/26–45/);});
test('UI: возврат из отчёта сохраняет раскрытый список, прокрутку и исходную карточку',async()=>{const s=boot();formUntilResults(s);s.window.RoomMatchApp.state.visibleCount=25;s.window.scrollY=620;const chosen=s.window.RoomMatchApp.state.selection.eligible[0];await s.click(s.id('details-'+chosen.profile.id));const back=s.active().querySelectorAll('a').find(a=>a.textContent==='← К кандидатам');await s.click(back);assert.equal(s.window.scrollY,620);assert.equal(s.id('details-'+chosen.profile.id).focused,true);assert.equal(s.window.RoomMatchApp.state.visibleCount,25);});
test('UI: пустая выдача и исключённые не получают числовой отчёт или заявку',()=>{const s=boot();restore(s);s.run(`for(const c of window.RoomMatchData){c.cityId='ufa';c.districtSelection={mode:'all',districtIds:[]};}`);const p=s.window.RoomMatchApp.profile();p.cityId='moscow';restore(s,p);s.go('matches');assert.equal(s.active().querySelectorAll('.match-card').length,0);assert.match(s.active().textContent,/Пока не нашли подходящих соседей/);assert.equal(s.active().querySelectorAll('.excluded-card').length,20);s.go('candidate/candidate-01');assert.match(s.active().textContent,/Карточка недоступна/);s.go('request/candidate-01');assert.match(s.active().textContent,/Заявка доступна только/);});
test('UI: неверный ID не подменяется первым кандидатом',()=>{const s=boot();restore(s);s.go('candidate/does-not-exist');assert.match(s.active().textContent,/Карточка недоступна/);assert.equal(s.active().querySelector('.big-score'),null);});
test('UI: исключение алгоритма отличается от пустой выдачи',()=>{const s=boot();restore(s);s.window.RoomMatchMatching.evaluateCandidates=()=>{throw new Error('failure');};s.go('matches');assert.match(s.active().textContent,/ошибка обработки данных/);assert.equal(s.active().querySelector('.empty'),null);});
test('UI: ошибки точного времени, приоритетов и зависимых ответов проверяет настоящий валидатор',()=>{const s=boot();restore(s);s.go('form/habits');s.choose('bedtime',1);s.id('draft-exactEnabled').checked=true;s.id('draft-exactEnabled').emit('change');s.input('bedtimeExact','01:30');s.submit();assert.equal(s.window.location.hash,'#/form/habits');assert.equal(s.id('draft-bedtimeExact').getAttribute('aria-invalid'),'true');s.input('bedtimeExact','01:00');s.choose('guests',0);assert.equal(s.id('draft-overnightGuests-0'),null);assert.equal(s.window.RoomMatchApp.profile().overnightGuests,1);s.submit();assert.equal(s.window.location.hash,'#/form/boundaries');for(const i of [0,1,2,3])s.choose('priorities',i);assert.equal(s.id('draft-priorities-3').checked,false);});
test('UI: отсутствие доступа и квота не мешают подбору и не обещают сохранение',()=>{for(const options of [{denyStorage:true},{failWrite:true}]){const s=boot(options);restore(s);s.go('matches');assert.ok(s.active().querySelectorAll('.match-card').length);s.window.RoomMatchApp.saveProfile();assert.match(s.id('app-notice').textContent,/Сохранить данные не удалось/);assert.equal(s.values.has(PROFILE),false);}});
test('UI: повреждённая анкета не восстанавливается и не перезаписывается',()=>{const values=new Map([[PROFILE,'{broken'],['roommatch.profile.v2','legacy']]);const s=boot({values});assert.match(s.id('app-notice').textContent,/не восстановлена/);assert.equal(s.values.get(PROFILE),'{broken');assert.equal(s.window.RoomMatchApp.validation().valid,false);assert.equal(s.operations.some(([,key])=>key==='roommatch.profile.v2'),false);});
test('UI: избранное восстанавливается, снимается и при ошибке записи не показывает ложный успех',async()=>{const s=boot();formUntilResults(s);const chosen=s.window.RoomMatchApp.state.selection.eligible[0];await s.click(s.id('favorite-'+chosen.profile.id));s.window.RoomMatchApp.saveProfile();const reloaded=boot({values:s.values});reloaded.go('favorites');assert.equal(reloaded.active().querySelectorAll('.match-card').length,1);await reloaded.click(reloaded.id('favorite-'+chosen.profile.id));assert.deepEqual(JSON.parse(reloaded.values.get(FAVORITES)),[]);const failed=boot({values:s.values,failWrite:true});failed.go('matches');const heart=failed.id('favorite-'+chosen.profile.id);await failed.click(heart);assert.equal(heart.getAttribute('aria-pressed'),'false');assert.match(failed.id('app-notice').textContent,/Избранное не изменено/);});
test('UI: удаление анкеты сохраняет избранное; полная очистка затрагивает только новые ключи',()=>{const s=boot();formUntilResults(s);s.window.RoomMatchApp.state.favorites=['candidate-01'];s.values.set(FAVORITES,'["candidate-01"]');s.values.set('roommatch.profile.v2','legacy');s.values.set('unrelated','keep');assert.equal(s.window.RoomMatchApp.removeData(false),true);s.flush();assert.equal(s.values.has(PROFILE),false);assert.equal(s.values.has(FAVORITES),true);assert.equal(s.window.RoomMatchApp.profile().displayName,'');assert.equal(s.window.RoomMatchApp.removeData(true),true);s.flush();assert.equal(s.values.has(FAVORITES),false);assert.equal(s.values.get('roommatch.profile.v2'),'legacy');assert.equal(s.values.get('unrelated'),'keep');});
test('UI: частичный отказ удаления не выдаётся за полную очистку',()=>{const values=new Map([[PROFILE,JSON.stringify(fixture.user)],[FAVORITES,'["candidate-01"]']]);const s=boot({values,failRemove:FAVORITES});assert.equal(s.window.RoomMatchApp.removeData(true),false);assert.match(s.id('app-notice').textContent,/часть ключей могла быть удалена/);assert.equal(s.values.has(FAVORITES),true);});
test('UI: пользовательский текст выводится значением поля и textContent, без HTML-инъекции',()=>{const s=boot();const p=broadProfile(s);p.displayName='<img src=x>';restore(s,p);s.go('profile');assert.match(s.active().textContent,/<img src=x>/);assert.equal(s.active().querySelector('img'),null);s.go('form/about');assert.equal(s.id('draft-displayName').value,'<img src=x>');});

test('UI: предварительный H без недели, частичный квест не подставляет ответы, полный даёт K/S',()=>{const s=boot();const p=broadProfile(s);p.scenarioAnswers=null;restore(s,p);s.go('matches');const first=s.window.RoomMatchApp.state.selection.eligible[0];assert.equal(first.result.stage,'preliminary');assert.equal(first.result.scoreKind,'H');assert.equal(first.result.conflictScore,null);assert.equal(s.values.has(PROFILE),false);s.go('week/1');s.submit();assert.equal(s.window.location.hash,'#/week/1');s.choose(s.window.RoomMatchScenarios[0].id,0);s.go('matches');assert.equal(s.window.RoomMatchApp.profile().scenarioAnswers,null);assert.equal(s.window.RoomMatchApp.state.selection.eligible[0].result.scoreKind,'H');s.go('week/1');for(const [i,story]of s.window.RoomMatchScenarios.entries()){s.choose(story.id,i%4);s.submit();}const result=s.window.RoomMatchApp.state.selection.eligible[0].result;assert.equal(result.stage,'full');assert.equal(result.scoreKind,'S');assert.equal(typeof result.conflictScore,'number');assert.equal(result.score,result.finalScore);});
test('UI: выбор до трёх для сравнения и редактируемые договорённости только в памяти',async()=>{const s=boot();restore(s);s.go('matches');const entries=s.window.RoomMatchApp.state.selection.eligible.slice(0,4);assert.equal(entries.length,4);for(const entry of entries)await s.click(s.id('compare-'+entry.profile.id));assert.equal(s.window.RoomMatchApp.state.compareIds.length,3);s.go('compare');assert.equal(s.active().querySelector('.compare-grid').children.length,3);const id=entries[0].profile.id;s.go('agreements/'+id);const text=s.active().querySelector('textarea');text.value='Наш изменённый черновик';await text.emit('input');s.go('matches');s.go('agreements/'+id);assert.equal(s.active().querySelector('textarea').value,'Наш изменённый черновик');assert.equal(s.values.size,0);s.go('form/about');s.input('displayName','Новое имя');assert.equal(s.window.RoomMatchApp.state.agreements.get(id).stale,true);assert.equal(s.window.RoomMatchApp.state.agreements.get(id).lines[0],'Наш изменённый черновик');});
test('UI: явное сохранение предварительного профиля, возврат к сохранённому и старые ключи',()=>{const s=boot();const p=broadProfile(s);p.scenarioAnswers=null;restore(s,p);s.values.set('roommatch.profile.v4','historical');s.go('matches');assert.equal(s.values.has(PROFILE),false);assert.equal(s.window.RoomMatchApp.saveProfile(),true);s.go('form/about');s.input('displayName','Другой');assert.match(s.id('app-notice').textContent,/Изменения пока/);s.input('displayName',p.displayName);assert.match(s.id('app-notice').textContent,/соответствует сохранённой/);const next=boot({values:s.values});assert.equal(next.window.RoomMatchApp.validation().valid,true);assert.equal(next.window.RoomMatchApp.profile().scenarioAnswers,null);assert.equal(s.values.get('roommatch.profile.v4'),'historical');assert.equal(next.operations.some(([,key])=>key==='roommatch.profile.v4'),false);});
test('UI: неожиданное исключение валидатора показывает понятную ошибку',()=>{const s=boot();restore(s);s.window.RoomMatchMatching.validateProfile=()=>{throw new Error('broken');};s.go('matches');assert.equal(s.calculations,0);assert.match(s.active().textContent,/Не удалось проверить анкету/);s.go('form/about');s.submit();assert.match(s.active().textContent,/Не удалось проверить анкету/);});
test('UI: несовместимые формат жилья и срок действительно исключают кандидата',()=>{const s=boot();const p=restore(s);const c=s.window.RoomMatchData[0];p.housingFormat=c.housingFormat==='joint_rent'?'seeking_room':c.housingFormat;p.moveInTiming=c.moveInTiming==='later'?'asap':'later';restore(s,p);s.go('matches');const result=s.window.RoomMatchApp.state.selection.excluded.find(e=>e.profile.id===c.id).result;assert.ok(result.blockerCodes.includes('HOUSING_FORMAT_MISMATCH'));if(c.moveInTiming!=='flexible')assert.ok(result.blockerCodes.includes('MOVE_IN_TIMING_MISMATCH'));assert.equal(result.score,null);});


test('UI: диагностика использует готовые городские причины и ведёт к конкретному вопросу',async()=>{
  const s=boot(),p=broadProfile(s);p.age=100;p.preferredAgeMin=100;p.preferredAgeMax=100;p.budgetMin=700000;p.budgetMax=700000;restore(s,p);
  const original=s.window.RoomMatchMatching.diagnoseSelection;let called=null;
  s.window.RoomMatchMatching.diagnoseSelection=(selection,user,options)=>{called={selection,user,options};return original(selection,user,options);};
  s.go('matches');const state=s.window.RoomMatchApp.state,expected=original(state.selection,state.user);
  assert.equal(expected.status,'no_matches');assert.equal(called.selection,state.selection);assert.equal(called.options.visibleEligibleCount,null);
  const rows=s.active().querySelector('.diagnostic-reasons').children;assert.equal(rows.length,expected.cityBlockerCounts.length);
  expected.cityBlockerCounts.forEach((item,index)=>{assert.match(rows[index].textContent,new RegExp('Анкет с этой причиной: '+item.count));assert.notEqual(item.code,'CITY_MISMATCH');});
  assert.doesNotMatch(s.active().querySelector('.diagnostic-empty').textContent,/[A-Z]+_[A-Z_]+/);
  assert.match(s.active().textContent,new RegExp('Отдельно исключены анкеты других городов: '+expected.outsideCityCount));
  await s.click(s.active().querySelectorAll('button').find(node=>node.textContent==='Изменить бюджет'));assert.equal(s.window.location.hash,'#/form/housing');assert.equal(s.id('draft-budgetMin').focused,true);
});
test('UI: текстовый поиск отличается от пустого подбора и очищается без пересчёта',async()=>{
  const s=boot();restore(s);s.go('matches');const original=s.window.RoomMatchMatching.diagnoseSelection;let visible=null;
  s.window.RoomMatchMatching.diagnoseSelection=(selection,user,options)=>{visible=options.visibleEligibleCount;return original(selection,user,options);};
  s.id('candidate-search').value='Невозможный запрос без совпадений';await s.active().querySelector('form').emit('submit');s.flush();
  assert.equal(visible,0);assert.ok(s.active().querySelector('.search-empty'));assert.equal(s.active().querySelector('.diagnostic-empty'),null);assert.equal(s.calculations,1);
  await s.click(s.active().querySelectorAll('button').find(node=>node.textContent==='Очистить поиск'));assert.equal(s.id('candidate-search').value,'');assert.ok(s.active().querySelector('.match-card'));assert.equal(s.calculations,1);
});
test('UI: отказ диагностики не создаёт вымышленных причин или ошибки вместо каталога',()=>{
  for(const unavailable of [undefined,()=>({}),()=>{throw new Error('diagnostic error');}]){
    const s=boot(),p=broadProfile(s);p.age=100;p.preferredAgeMin=100;p.preferredAgeMax=100;restore(s,p);s.window.RoomMatchMatching.diagnoseSelection=unavailable;s.go('matches');
    assert.match(s.active().textContent,/Диагностика сейчас недоступна/);assert.equal(s.active().querySelector('.diagnostic-reasons'),null);assert.equal(s.window.RoomMatchApp.state.selectionError,'');assert.ok(s.active().querySelector('.excluded-results'));
  }
});
test('UI: проценты имеют человеческие подписи; после квеста показывается разница готовых значений',()=>{
  const s=boot(),p=broadProfile(s);p.scenarioAnswers=null;restore(s,p);s.go('matches');
  assert.match(s.active().querySelector('.scorebox').textContent,/Предварительная совместимость\d+%/);assert.doesNotMatch(s.active().querySelector('.scorebox').textContent,/[HKS]/);
  const id=s.window.RoomMatchApp.state.selection.eligible[0].profile.id;s.go('candidate/'+id);assert.match(s.active().querySelector('.score-explanation').textContent,/первый результат по бытовым привычкам/);assert.match(s.active().querySelector('.big-score').textContent,/Предварительная совместимость/);
  p.scenarioAnswers=Object.fromEntries(s.window.RoomMatchScenarios.map(story=>[story.id,1]));restore(s,p);s.go('matches');
  const entry=s.window.RoomMatchApp.state.selection.eligible.find(item=>item.result.finalScore!==item.result.preliminaryScore);assert.ok(entry);
  s.go('candidate/'+entry.profile.id);const difference=entry.result.finalScore-entry.result.preliminaryScore,text=s.active().querySelector('.score-explanation').textContent;
  assert.match(text,new RegExp((difference>0?'выше':'ниже')+' на '+Math.abs(difference)+' процентн'));assert.match(s.active().querySelector('.big-score').textContent,new RegExp('Итоговая совместимость'+entry.result.score+'%'));
  for(const route of ['home','profile','about']){s.go(route);assert.doesNotMatch(s.active().textContent,/подбор [HS]\b|H —|K —|S —|2050/);}
});
test('UI: сравнение содержит пять готовых сфер, различия и вопросы каждого кандидата',async()=>{
  const s=boot();restore(s);s.go('matches');const chosen=s.window.RoomMatchApp.state.selection.eligible.slice(0,3);
  for(const entry of chosen)await s.click(s.id('compare-'+entry.profile.id));s.go('compare');
  const panels=s.active().querySelector('.compare-grid').children;assert.equal(panels.length,3);
  panels.forEach((panel,index)=>{const entry=chosen[index],report=s.window.RoomMatchReport.buildSummary(s.window.RoomMatchApp.state.user,entry.profile,entry.result);
    assert.equal(panel.querySelectorAll('.meter-row').length,5);assert.match(panel.querySelector('.comparison-score').textContent,new RegExp(entry.result.score+'%'));
    for(const question of report.questions)assert.ok(panel.textContent.includes(question));assert.match(panel.textContent,/Сильные стороны/);assert.match(panel.textContent,/Важные различия/);assert.doesNotMatch(panel.querySelector('.comparison-score').textContent,/[HKS]/);
  });
});
test('UI: отметки обсуждения и свежий текст копируются с успехом или ручным запасным путём',async()=>{
  const s=boot();restore(s);s.go('matches');const id=s.window.RoomMatchApp.state.selection.eligible[0].profile.id;s.go('agreements/'+id);
  const field=s.active().querySelector('textarea');field.value='Обсудить нашу уборку';await field.emit('input');s.id('discuss-0').checked=true;await s.id('discuss-0').emit('change');
  let copied='';s.window.navigator.clipboard={writeText:async text=>{copied=text;}};
  const copy=()=>s.active().querySelectorAll('button').find(node=>node.textContent==='Скопировать договорённости');await s.click(copy());assert.ok(copied.includes('[Обсудить отдельно] Обсудить нашу уборку'));assert.match(s.active().querySelector('.copy-status').textContent,/Договорённости скопированы/);
  s.go('matches');s.go('agreements/'+id);assert.equal(s.id('discuss-0').checked,true);s.window.navigator.clipboard=undefined;await s.click(copy());assert.equal(s.active().querySelector('.manual-copy'),null);const manual=s.active().querySelectorAll('textarea').find(node=>node.readOnly);assert.ok(manual.value.includes('[Обсудить отдельно] Обсудить нашу уборку'));assert.equal(manual.parentElement.hidden,false);assert.equal(manual.selected,true);assert.equal(s.values.size,0);
});

test('UI: сравнение проходит состояния 0 → 1 → 2 → 3 → 2 → 1 → 0',async()=>{
  const s=boot();restore(s);s.go('matches');const chosen=s.window.RoomMatchApp.state.selection.eligible.slice(0,4);
  const ids=chosen.map(entry=>entry.profile.id),state=s.window.RoomMatchApp.state;
  const checkCount=count=>{assert.equal(state.compareIds.length,count);if(count<2){assert.equal(s.active().querySelector('.compare-grid'),null);assert.equal(s.active().querySelector('.comparison-score'),null);assert.equal(s.active().querySelectorAll('.meter-row').length,0);assert.equal(s.id('comparison-prompt').textContent,count?'Выберите ещё одного кандидата для сравнения':'Выберите кандидатов для сравнения');}else{assert.equal(s.active().querySelector('.compare-grid').children.length,count);assert.equal(s.active().querySelectorAll('.meter-row').length,count*5);}};
  s.go('compare');checkCount(0);await s.click(s.active().querySelectorAll('a').find(node=>node.textContent==='Перейти к кандидатам'));assert.equal(s.window.location.hash,'#/matches');
  for(let i=0;i<3;i++){await s.click(s.id('compare-'+ids[i]));s.go('compare');checkCount(i+1);assert.ok(s.active().textContent.includes(chosen[i].profile.displayName));if(i<2)s.go('matches');}
  s.go('matches');const before=plain(state.compareIds);await s.click(s.id('compare-'+ids[3]));assert.deepEqual(plain(state.compareIds),before);assert.equal(s.id('app-notice').textContent,'Можно сравнить не более трёх кандидатов');
  s.go('compare');for(let i=2;i>=0;i--){await s.click(s.id('compare-'+ids[i]));checkCount(i);}
  assert.equal(s.id('comparison-prompt').focused,true);s.go('matches');assert.match(s.active().textContent,/Сравнение · 0 из 3/);s.go('compare');checkCount(0);
});
test('UI: после удаления из тройки можно выбрать другого; старый обработчик не создаёт дубликаты',async()=>{
  const s=boot();restore(s);s.go('matches');const ids=s.window.RoomMatchApp.state.selection.eligible.slice(0,4).map(entry=>entry.profile.id),state=s.window.RoomMatchApp.state;
  const oldButton=s.id('compare-'+ids[0]);await s.click(oldButton);await s.click(oldButton);assert.equal(state.compareIds.length,0);await s.click(oldButton);assert.deepEqual(plain(state.compareIds),[ids[0]]);
  for(const id of ids.slice(1,3))await s.click(s.id('compare-'+id));s.go('compare');await s.click(s.id('compare-'+ids[1]));assert.equal(state.compareIds.length,2);
  s.go('matches');await s.click(s.id('compare-'+ids[3]));assert.deepEqual(plain(state.compareIds),[ids[0],ids[2],ids[3]]);assert.equal(new Set(state.compareIds).size,3);assert.equal(s.id('compare-'+ids[1]).getAttribute('aria-pressed'),'false');assert.equal(s.id('compare-'+ids[3]).getAttribute('aria-pressed'),'true');
  s.go('compare');assert.equal(s.active().querySelector('.compare-grid').children.length,3);
});
test('UI: тот же предел сравнения работает для карточек избранного',async()=>{
  const s=boot();restore(s);s.go('matches');const ids=s.window.RoomMatchApp.state.selection.eligible.slice(0,4).map(entry=>entry.profile.id),state=s.window.RoomMatchApp.state;
  for(const id of ids.slice(0,3))await s.click(s.id('compare-'+id));await s.click(s.id('favorite-'+ids[3]));s.go('favorites');await s.click(s.id('compare-'+ids[3]));assert.deepEqual(plain(state.compareIds),plain(ids.slice(0,3)));assert.equal(s.id('compare-'+ids[3]).getAttribute('aria-pressed'),'false');
  s.go('compare');await s.click(s.id('compare-'+ids[0]));s.go('favorites');await s.click(s.id('compare-'+ids[3]));assert.deepEqual(plain(state.compareIds),[ids[1],ids[2],ids[3]]);
});
test('UI: недоступный выбранный кандидат не создаёт фиктивное сравнение или занятое место',async()=>{
  const s=boot();restore(s);s.go('matches');const state=s.window.RoomMatchApp.state,ids=state.selection.eligible.slice(0,2).map(entry=>entry.profile.id);
  for(const id of ids)await s.click(s.id('compare-'+id));state.selection.eligible=state.selection.eligible.filter(entry=>entry.profile.id!==ids[0]);s.go('compare');assert.equal(s.active().querySelector('.compare-grid'),null);assert.equal(s.id('comparison-prompt').textContent,'Выберите ещё одного кандидата для сравнения');assert.deepEqual(plain(state.compareIds),[ids[1]]);
  await s.click(s.id('compare-'+ids[1]));assert.equal(state.compareIds.length,0);assert.equal(s.id('comparison-prompt').textContent,'Выберите кандидатов для сравнения');
});

test('UI: видимая сводка показывает готовые H, K, S и рост, снижение или нулевое изменение',()=>{
  const site=boot();
  const profile=broadProfile(site);
  profile.scenarioAnswers=Object.fromEntries(site.window.RoomMatchScenarios.map(story=>[story.id,1]));
  restore(site,profile);
  site.go('matches');
  const entries=site.window.RoomMatchApp.state.selection.eligible;
  const format=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
  for(const [sign,description] of [[1,'выше на '],[-1,'ниже на '],[0,'Изменение: 0 процентных пунктов.']]){
    const entry=entries.find(({result})=>Math.sign(result.finalScore-result.preliminaryScore)===sign);
    assert.ok(entry,'нет подходящей пары для знака '+sign);
    const {result}=entry;
    site.go('candidate/'+entry.profile.id);
    const overview=site.active().querySelector('.week-result-overview');
    assert.deepEqual(overview.querySelectorAll('dt').map(node=>node.textContent),
      ['Предварительная совместимость','Сходство решений в ситуациях','Итоговая совместимость']);
    assert.deepEqual(overview.querySelectorAll('dd').map(node=>node.textContent),
      [result.preliminaryScore,result.conflictScore,result.finalScore].map(value=>format.format(value)+'%'));
    const delta=overview.querySelector('.score-explanation').textContent;
    assert.ok(delta.includes(sign ? description+Math.abs(result.finalScore-result.preliminaryScore)+' процентн' : description));
  }
  assert.equal(site.calculations,1);
});

test('UI: семь отдельных разборов показывают дословные ответы и вопросы по выбранным подходам',async()=>{
  const site=boot();
  const candidate=site.window.RoomMatchData[0];
  const profile=broadProfile(site);
  profile.scenarioAnswers={...profile.scenarioAnswers,mondayMissedCleaning:2,tuesdayPersonalItems:4};
  restore(site,profile);
  site.go('candidate/'+candidate.id);
  const entry=site.window.RoomMatchApp.state.selection.eligible.find(item=>item.profile.id===candidate.id);
  const rows=site.active().querySelectorAll('.week-scenario');
  assert.equal(rows.length,7);
  assert.deepEqual([...new Set(Array.from(entry.result.scenarioBreakdown,item=>item.relation))].sort(),
    ['close','different','same']);
  const relations={same:'Совпадение',close:'Близкие ответы',different:'Разные подходы'};
  const selectedText=(story,value)=>story.options.find(option=>option.value===value).label;
  rows.forEach((row,index)=>{
    const story=site.window.RoomMatchScenarios[index];
    const result=entry.result.scenarioBreakdown[index];
    assert.equal(row.tagName,'details');
    assert.notEqual(row.open,true);
    assert.equal(row.querySelector('.week-scenario-title').textContent,story.day+' · '+story.title);
    assert.equal(row.querySelector('.week-scenario-story').textContent,story.story);
    assert.equal(row.querySelector('.week-scenario-relation').textContent,relations[result.relation]+' · '+result.score+'/100');
    assert.deepEqual(row.querySelectorAll('dd').map(node=>node.textContent),
      [selectedText(story,profile.scenarioAnswers[story.id]),selectedText(story,candidate.scenarioAnswers[story.id])]);
    assert.match(row.querySelector('.week-scenario-discussion p').textContent,/[?]$/);
    assert.match(row.querySelector('.week-scenario-explanation').textContent,
      result.relation==='same'?/^Вы оба предлагаете/:/могут быть разные ожидания/);
  });
  assert.match(rows[0].querySelector('.week-scenario-discussion p').textContent,
    /согласовать новый срок.*напомнить о графике и попросить убрать сегодня/);
  await site.click(site.active().querySelector('.week-result-overview button'));
  assert.equal(site.id('week-analysis-title').focused,true);
});

test('UI: частичная неделя оставляет только H и не восстанавливает ответы из хранилища',()=>{
  const site=boot();
  const profile=broadProfile(site);
  profile.scenarioAnswers=null;
  restore(site,profile);
  const id=site.window.RoomMatchData[0].id;
  const assertPreliminary=current=>{
    const report=current.active();
    assert.match(report.querySelector('.big-score').textContent,/Предварительная совместимость/);
    assert.equal(report.querySelector('.week-result-scores'),null);
    assert.equal(report.querySelector('.week-analysis'),null);
    assert.ok(report.querySelector('.week-result-overview a'));
  };
  site.go('candidate/'+id);
  assertPreliminary(site);
  site.go('week/1');
  const stories=site.window.RoomMatchScenarios;
  for(let i=0;i<6;i++){
    site.choose(stories[i].id,0);
    site.submit();
  }
  site.go('candidate/'+id);
  assertPreliminary(site);
  assert.equal(site.window.RoomMatchApp.saveProfile(),true);
  assert.equal(JSON.parse(site.values.get(PROFILE)).scenarioAnswers,null);
  const reloaded=boot({values:site.values,hash:'#/candidate/'+id});
  assertPreliminary(reloaded);
  reloaded.go('week/1');
  assert.equal(reloaded.id('draft-'+stories[0].id+'-0').checked,false);
});

test('UI: сохранённый квест восстанавливается, а правка ответа обновляет отчёт и сравнение',async()=>{
  const site=boot();
  restore(site);
  assert.equal(site.window.RoomMatchApp.saveProfile(),true);
  const candidate=site.window.RoomMatchData[0];
  const reloaded=boot({values:site.values,hash:'#/candidate/'+candidate.id});
  const story=reloaded.window.RoomMatchScenarios[0];
  const current=()=>reloaded.active().querySelector('.week-scenario-answers dd').textContent;
  assert.equal(current(),story.options.find(option=>option.value===candidate.scenarioAnswers[story.id]).label);
  const oldScore=reloaded.window.RoomMatchApp.state.selection.eligible.find(entry=>entry.profile.id===candidate.id).result.conflictScore;
  reloaded.go('week/1');
  reloaded.choose(story.id,2);
  reloaded.go('candidate/'+candidate.id);
  assert.equal(current(),story.options[2].label);
  const updated=reloaded.window.RoomMatchApp.state.selection.eligible.find(entry=>entry.profile.id===candidate.id).result;
  assert.notEqual(updated.conflictScore,oldScore);
  assert.equal(reloaded.calculations,2);
  reloaded.go('matches');
  const entries=reloaded.window.RoomMatchApp.state.selection.eligible.slice(0,5);
  assert.deepEqual(reloaded.active().querySelectorAll('.match-card .candidate-name').map(node=>node.textContent),
    Array.from(entries,entry=>entry.profile.displayName+', '+entry.profile.age));
  for(const entry of entries.slice(0,2))await reloaded.click(reloaded.id('compare-'+entry.profile.id));
  reloaded.go('compare');
  assert.deepEqual(reloaded.active().querySelectorAll('.comparison-score').map(node=>node.textContent),
    Array.from(entries.slice(0,2),entry=>'Итоговая совместимость — '+entry.result.finalScore+'%'));
  assert.equal(reloaded.calculations,2);
});

/* Навигация и состояние единого сценария RoomMatch. Расчёты — только API Ани. */
(() => {
  'use strict';
  const state={selection:null,selectionSignature:null,selectionError:'',validationErrors:{},user:null,favorites:[],favoritesError:'',accepted:new Set(),visibleCount:5,excludedCount:20,favoriteCount:20,query:'',compareIds:[],agreements:new Map(),returnTo:null,savedSignature:null,storageWarning:false};
  let started=false;
  const form=()=>window.RoomMatchPages.questionnaire;
  function el(tag,className='',text){const node=document.createElement(tag);node.className=className;if(text!==undefined)node.textContent=String(text);return node;}
  function link(text,href,className='btn primary'){const node=el('a',className,text);node.href=href;return node;}
  function button(text,handler,className='btn primary'){const node=el('button',className,text);node.type='button';node.addEventListener('click',handler);return node;}
  function list(items,className='detail-lines'){const node=el('ul',className);for(const text of items)node.append(el('li','',text));return node;}
  function notice(message,warning=false){const node=document.getElementById('app-notice');if(!node)return;node.textContent=message;node.hidden=!message;node.className='notice'+(warning?' app-warning':'');state.storageWarning=warning;}
  function storage(method,...args){try{return window.RoomMatchStorage[method](...args);}catch{return {ok:false,code:'UNAVAILABLE',message:'Локальное хранилище недоступно.'};}}
  function storedSignature(profile){const copy={...profile};delete copy.aboutMe;return JSON.stringify(copy);}
  function validation(){try{return window.RoomMatchMatching.validateProfile(form().profile());}catch{return {valid:false,errors:{$:'Не удалось проверить анкету. Обнови страницу и повтори попытку.'}};}}
  function invalidate(){
    state.selection=null;state.selectionSignature=null;state.selectionError='';state.validationErrors={};state.user=null;state.accepted.clear();state.visibleCount=5;state.excludedCount=20;state.compareIds=[];for(const draft of state.agreements.values())draft.stale=true;state.returnTo=null;
    if(state.savedSignature && !state.storageWarning){notice(storedSignature(form().profile())===state.savedSignature?'Анкета соответствует сохранённой версии. Описание и контакты остаются только в этой вкладке.':'Изменения пока в памяти вкладки. Сохрани обновлённую анкету в разделе «Мой профиль».');}
  }
  function ensureSelection(){
    const check=validation();state.validationErrors=check.errors;
    if(!check.valid){state.selection=null;return false;}
    const profile=form().profile(),snapshot=JSON.stringify(profile);
    try{
      if(!state.selection || snapshot!==state.selectionSignature){
        const selected=window.RoomMatchMatching.evaluateCandidates(profile,window.RoomMatchData);
        if(!selected || !Array.isArray(selected.eligible) || !Array.isArray(selected.excluded))throw new Error('Invalid result');
        state.selection=selected;state.user=profile;state.selectionSignature=snapshot;state.selectionError='';
      }
      return true;
    }catch{state.selection=null;state.selectionError='Не удалось выполнить подбор. Это ошибка обработки данных, а не отсутствие подходящих кандидатов. Повтори попытку или вернись к анкете.';return false;}
  }
  function saveProfile(){const check=validation();if(!check.valid){form().showErrors(check.errors);navigate(form().errorRoute(check.errors));return false;}const profile=form().profile(),saved=storage('saveProfile',profile);if(!saved.ok){notice('Сохранить данные не удалось. '+saved.message,true);return false;}state.savedSignature=storedSignature(profile);notice('Анкета сохранена на этом устройстве. Описание, контакты, результаты и демо-заявки не сохраняются.');return true;}
  function focusQuestion(field,route){state.focusQuestion=field;navigate(route);}
  function navigate(route){if(window.location.hash==='#/'+route)render();else window.location.hash='#/'+route;}
  function completeQuestionnaire(){
    const result=validation();
    if(!result.valid){form().showErrors(result.errors);navigate(form().errorRoute(result.errors));return;}
    navigate('matches');
  }
  function guard(container){
    const wrap=el('div','container info-wrap');const panel=el('section','panel info-card');
    if(state.selectionError){panel.append(el('h1','','Подбор временно недоступен'),el('p','',state.selectionError),button('Повторить подбор',()=>{state.selection=null;render();}),link('Изменить анкету','#/form/about','btn ghost'));}
    else {
      panel.append(el('h1','','Сначала заверши анкету'),el('p','','Результаты доступны только после полной проверки ответов. Введённые значения остаются в этой вкладке.'));
      const entries=Object.entries(state.validationErrors);if(entries.length)panel.append(list(entries.map(([,text])=>text)));
      panel.append(button('Вернуться к нужному вопросу',()=>{form().showErrors(state.validationErrors);navigate(form().errorRoute(state.validationErrors));}));
    }
    wrap.append(panel);container.append(wrap);
  }
  function routeFromHash(){
    const hash=window.location.hash;
    const aliases={'#profile':'form/about','#priorities':'form/boundaries','#quest':'week/1','#candidates':'matches','#report':'matches'};
    if(aliases[hash])return aliases[hash];
    if(!hash || hash==='#')return 'home';
    if(!hash.startsWith('#/'))return 'not-found';
    return hash.slice(2).split('?')[0]||'home';
  }
  function render(moveFocus=true){
    let route=routeFromHash();const pages=window.RoomMatchPages||{};
    let controller=pages[route.split('/')[0]];
    if(controller && typeof controller.resolveRoute==='function')route=controller.resolveRoute(route);
    if(window.location.hash!=='#/'+route)window.history.replaceState(null,'','#/'+route);
    controller=pages[route.split('/')[0]]||pages.upcoming;
    const publicScreen=document.getElementById('public-screen');publicScreen.hidden=false;publicScreen.replaceChildren();
    const active=el('section','public-page');active.setAttribute('data-page',route);publicScreen.append(active);
    const protectedRoute=['matches','candidate','request','compare','agreements'].includes(route.split('/')[0]);
    try{
      if(protectedRoute && !ensureSelection())guard(active);
      else if(controller && typeof controller.render==='function')controller.render(active,{el,link,button,list},route);
      else active.append(el('h1','','Раздел не найден'),link('На главную','#/home'));
    }catch{active.replaceChildren(el('div','container', 'Не удалось открыть раздел. Ответы остаются в памяти вкладки.'),link('Вернуться к анкете','#/form/about'));notice('Не удалось отобразить данные. Обнови страницу или сообщи команде проекта.',true);}
    const navRoute=route.startsWith('form/')||route.startsWith('week/')?'questionnaire':['candidate','request','compare','agreements'].includes(route.split('/')[0])?'matches':route.split('/')[0];
    document.querySelectorAll('[data-shell-route]').forEach(node=>{if(node.getAttribute('data-shell-route')===navRoute)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current');});
    const heading=active.querySelector('h1');document.title=(heading?heading.textContent:'RoomMatch')+' — RoomMatch';
    if(moveFocus){if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}window.scrollTo({top:0,behavior:'instant'});}
    if(state.focusQuestion){const field=state.focusQuestion;state.focusQuestion=null;const control=document.getElementById('draft-'+field)||active.querySelector('[name="draft-'+field+'"]');if(control){control.focus();control.scrollIntoView?.({block:'center',behavior:'instant'});}}
    if((route==='matches'||route==='favorites') && state.returnTo && state.returnTo.route===route){
      const target=document.getElementById(state.returnTo.buttonId);if(target)target.focus({preventScroll:true});window.scrollTo(0,state.returnTo.scroll);state.returnTo=null;
    }
  }
  function toggleFavorite(id){
    const result=storage('setFavorite',id,!state.favorites.includes(id));
    if(!result.ok){state.favoritesError=result.message;notice('Избранное не изменено. '+result.message,true);return false;}
    state.favorites=result.ids;state.favoritesError='';return true;
  }
  function openCandidate(id,source,buttonId){state.returnTo={route:source,buttonId,scroll:window.scrollY};navigate('candidate/'+id);}
  function removeData(all){
    const result=storage(all?'clearAll':'deleteProfile');
    if(!result.ok){notice((all?'Не удалось полностью очистить данные; часть ключей могла быть удалена. ':'Не удалось удалить сохранённую анкету. ')+result.message,true);return false;}
    form().reset();invalidate();state.agreements.clear();state.query='';state.favoriteCount=20;state.savedSignature=null;if(all){state.favorites=[];state.favoritesError='';}
    notice(all?'Анкета и избранное очищены. Контактный черновик, результаты и демо-заявки сброшены.':'Анкета удалена. Ответы, контактный черновик, результаты и демо-заявки сброшены; избранное сохранено.');navigate('profile');return true;
  }
  function start(){
    if(started)return;started=true;
    const saved=storage('loadProfile');
    if(saved.ok && saved.status==='loaded'){form().restore(saved.profile);state.savedSignature=storedSignature(form().profile());notice('Анкета восстановлена на этом устройстве. Описание и контакты не сохранялись. Результаты будут рассчитаны заново при открытии подбора.');}
    else if(!saved.ok)notice('Сохранённая анкета не восстановлена. '+saved.message+' Можно заполнить новую анкету или очистить данные в профиле.',true);
    const favorites=storage('loadFavorites');
    if(favorites.ok){state.favorites=favorites.ids;if(favorites.removedIds.length)notice('Некоторые сохранённые кандидаты больше не входят в текущий каталог. Остальные доступны в избранном.');}
    else {state.favoritesError=favorites.message;notice('Не удалось загрузить избранное. '+favorites.message,true);}
    document.querySelector('.skip-link')?.addEventListener('click',event=>{event.preventDefault();document.getElementById('main-content').focus();});
    window.addEventListener('hashchange',()=>render());render(false);
  }
  window.RoomMatchApp={start,navigate,render,notice,invalidate,completeQuestionnaire,validation,ensureSelection,guard,state,toggleFavorite,openCandidate,removeData,saveProfile,focusQuestion,profile:()=>form().profile(),storage};
  start();
})();

/* Анкета схемы 5: незавершённые ответы хранятся только в памяти вкладки. */
(() => {
  'use strict';
  const questions = Object.fromEntries(Object.entries(window.RoomMatchQuestions).map(([key,item]) => [key, {title:item.label, options:item.options.map(option=>option.label), values:item.options.map(option=>option.value)}]));
  questions.sex={title:'Твой пол',options:['Мужской','Женский'],values:['male','female']};
  questions.preferredSex={title:'Кого рассматриваешь в качестве соседа?',options:['Мужчину','Женщину','Пол не имеет значения'],values:['male','female','any']};
  const stories=window.RoomMatchScenarios.map((story,index)=>({...story,options:story.options.map(option=>option.label),scene:['🧽','🫖','🌙','💻','🥑','☕','🤝'][index]}));
  const cities=window.RoomMatchGeo.map(city=>[city.id,city.name]);
  const priorities = [['budget','Бюджет'],['district','Район'],['quiet','Тишина'],['cleaning','Чистота'],['guests','Гости'],['smoking','Курение'],['pets','Питомцы'],['personalItems','Личные вещи']];
  const names = ['О себе','Жильё','Привычки','Границы и контакты','Неделя · по желанию'];
  const routes = ['form/about','form/housing','form/habits','form/boundaries'];
  const groups = [['displayName','age','sex','preferredAgeMin','preferredAgeMax','preferredSex'],['cityId','districtSelection','budgetMin','budgetMax','housingFormat','moveInTiming'],['bedtime','wakeTime','quietAfter','cleaning','dishes','guests','overnightGuests','homeWorkDays'],['smokingTolerance','petTolerance','foodModel','personalItemsRule']];
  const emptyDraft=()=>({priorities:[], scenarioAnswers:{}, districtIds:[], anyDistrict:false, contacts:{}, exactEnabled:false});
  const draft=emptyDraft();
  const changed=()=>window.RoomMatchApp?.invalidate();
  let errors = {}, notice = '';
  const int = value => typeof value === 'string' && value.trim() !== '' && Number.isInteger(Number(value)) ? Number(value) : NaN;
  const selectedDivisions = () => {
    const geo = Array.isArray(window.RoomMatchGeo) ? window.RoomMatchGeo : [];
    const city = geo.find(item => item.id === draft.cityId);
    return city && Array.isArray(city.divisions) ? city.divisions.filter(item => typeof item.id === 'string' && typeof item.name === 'string' && item.status === 'active' && item.cityId === draft.cityId) : [];
  };
  function contactError(platform, value) {
    if (!value || !value.trim()) return '';
    const text = value.trim();
    if (platform === 'telegram' && /^@?[A-Za-z0-9_]{5,32}$/.test(text)) return '';
    if (platform === 'vk' && /^[A-Za-z0-9_.-]{3,64}$/.test(text)) return '';
    try {
      const url = new URL(text);
      if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash) throw new Error();
      const path = url.pathname.slice(1);
      if (platform === 'telegram' && url.hostname === 't.me' && /^[A-Za-z0-9_]{5,32}$/.test(path)) return '';
      if (platform === 'vk' && url.hostname === 'vk.com' && /^[A-Za-z0-9_.-]{3,64}$/.test(path)) return '';
      if (platform === 'max' && url.hostname === 'max.ru' && path && !/^(join|c)(\/|$)/i.test(path)) return '';
    } catch { /* Неподходящий текст остаётся в памяти для исправления. */ }
    return 'Проверь формат или удали необязательный контакт. Используй вымышленные данные.';
  }
  function profile() {
    const result={schemaVersion:5,id:'user-local',displayName:(draft.displayName||'').trim(),sex:draft.sex,preferredSex:draft.preferredSex,cityId:draft.cityId,
      districtSelection:{mode:draft.anyDistrict?'all':'selected',districtIds:draft.anyDistrict?[]:[...draft.districtIds]},
      bedtimeExact:draft.bedtime===4 || !draft.exactEnabled ? null : (draft.bedtimeExact||''),
      priorities:[...draft.priorities],scenarioAnswers:stories.every(story=>[1,2,3,4].includes(draft.scenarioAnswers[story.id]))?{...draft.scenarioAnswers}:null,aboutMe:draft.aboutMe||''};
    for(const key of ['age','preferredAgeMin','preferredAgeMax','budgetMin','budgetMax']) result[key]=int(draft[key]);
    for(const key of Object.keys(window.RoomMatchQuestions)) result[key]=draft[key];
    if(draft.guests===1)result.overnightGuests=1;
    return result;
  }
  function fieldErrors(source) {
    const result={};
    for(const [path,message] of Object.entries(source)) {
      const key=path.startsWith('scenarioAnswers.')?path.slice(16):path.startsWith('districtSelection')?'districtSelection':path;
      result[key]=message;
    }
    return result;
  }
  function validateStep(step) {
    let result;
    try{result=window.RoomMatchMatching.validateProfile(profile());}
    catch{return {'$':'Не удалось проверить анкету. Обнови страницу и повтори попытку.'};}
    const allowed=[...groups[step],...(step===2?['bedtimeExact']:[]),...(step===3?['priorities','aboutMe']:[])];
    const filtered=Object.fromEntries(Object.entries(fieldErrors(result.errors)).filter(([key])=>allowed.includes(key) || key==='$'));
    if(step===3)for(const platform of ['telegram','vk','max']){const message=contactError(platform,draft.contacts[platform]);if(message)filtered['contact.'+platform]=message;}
    return filtered;
  }
  function errorRoute(source) {
    const keys=Object.keys(fieldErrors(source));
    for(let i=0;i<4;i++)if(keys.some(key=>[...groups[i],...(i===2?['bedtimeExact']:[]),...(i===3?['priorities','aboutMe']:[])].includes(key)))return routes[i];
    const day=stories.findIndex(story=>keys.includes(story.id));return day<0?routes[0]:'week/'+(day+1);
  }
  function resolveRoute(route) {
    let index = route === 'questionnaire' ? 0 : routes.indexOf(route);
    const week = route === 'week' || route.startsWith('week/');
    if (week) index = 4;
    if (index < 0) return 'form/about';
    for (let i=0;i<index;i++) if (Object.keys(validateStep(i)).length) { errors=validateStep(i); return routes[i]; }
    if (week) {
      const part=route.split('/')[1];
      let day = part === undefined ? 1 : Number(part);
      if (!Number.isInteger(day) || day < 1 || day > 7) day=1;
      for (let i=0;i<day-1;i++) if (!draft.scenarioAnswers[stories[i].id]) { day=i+1; break; }
      return 'week/'+day;
    }
    return routes[index];
  }
  const controller = {
    resolveRoute,
    profile,
    errorRoute,
    showErrors(source){errors=fieldErrors(source);},
    restore(saved){
      for(const key of Object.keys(draft))delete draft[key];Object.assign(draft,emptyDraft(),saved);
      for(const key of ['age','preferredAgeMin','preferredAgeMax','budgetMin','budgetMax'])draft[key]=String(saved[key]);
      draft.districtIds=[...saved.districtSelection.districtIds];draft.anyDistrict=saved.districtSelection.mode==='all';
      draft.scenarioAnswers={...saved.scenarioAnswers};draft.priorities=[...saved.priorities];draft.exactEnabled=saved.bedtimeExact!==null;
      delete draft.districtSelection;errors={};notice='';
    },
    reset(){for(const key of Object.keys(draft))delete draft[key];Object.assign(draft,emptyDraft());errors={};notice='';},
    render(container,ui,route) { this.activate(container,ui,route); },
    activate(container,ui,route) {
      const {el,link}=ui;
      const isWeek=route.startsWith('week/');
      const step=isWeek?4:routes.indexOf(route);
      const day=isWeek?Number(route.split('/')[1])-1:0;
      const currentFields=isWeek?[stories[day].id]:[...groups[step],'bedtimeExact','aboutMe','priorities','contact.telegram','contact.vk','contact.max','$'];
      errors=Object.fromEntries(Object.entries(errors).filter(([key])=>currentFields.includes(key)));
      if(step!==2 || !draft.bedtime || draft.bedtime===4 || !draft.exactEnabled)delete errors.bedtimeExact;
      if(!draft.guests || draft.guests===1)delete errors.overnightGuests;
      function go(next) { errors={};notice='';window.location.hash='#/'+next; }
      function redraw(focusId) {
        controller.activate(container,ui,route);
        if (focusId) container.querySelector('#'+focusId)?.focus({preventScroll:true});
      }
      function errorNode(key) {
        const p=el('p','form-error',errors[key]||'');p.id='draft-error-'+key.replace(/\W/g,'-');p.hidden=!errors[key];return p;
      }
      function describe(control,key) {
        if (errors[key]) control.setAttribute('aria-invalid','true');
        control.setAttribute('aria-describedby','draft-error-'+key.replace(/\W/g,'-'));
      }
      function field(key,title,type='text',hint='') {
        const label=el('label','field');label.append(el('span','label',title));
        const input=el('input','input');input.type=type;input.id='draft-'+key;input.name=key;input.value=draft[key]||'';
        if (type==='number') {input.min=key.startsWith('budget')?'5000':'18';input.max=key.startsWith('budget')?'700000':'100';input.step='1';}
        if (type==='time') input.step='1800';
        if(key==='displayName') {input.maxLength=30;input.autocomplete='off';}
        input.addEventListener('input',()=>{draft[key]=input.value;changed();
          const slider=container.querySelector('#draft-range-'+key);
          if(slider && Number.isFinite(int(input.value)) && int(input.value)>=18 && int(input.value)<=100){slider.value=input.value;slider.setAttribute('aria-valuetext',input.value+' лет');}
        });
        describe(input,key);label.append(input);if(hint)label.append(el('span','hint',hint));label.append(errorNode(key));return label;
      }
      function choices(key, compact=false, multiple=false) {
        const definition=questions[key];const box=el('fieldset','field draft-fieldset');
        const legend=el('legend','label',definition.title);box.append(legend);
        const grid=el('div',compact?'options':'choice-grid');
        definition.options.forEach((text,i)=>{
          const value=definition.values?definition.values[i]:i+1;
          const checked=multiple?draft.priorities.includes(value):draft[key]===value;
          const label=el('label',(compact?'option':'choice')+' draft-choice'+(checked?' selected':''));
          const input=el('input','');input.type=multiple?'checkbox':'radio';input.name='draft-'+key;input.value=String(value);input.id='draft-'+key+'-'+i;input.checked=checked;describe(input,key);
          input.addEventListener('change',()=>{
            if(multiple) {
              if(input.checked && draft.priorities.length===3) {notice='Можно выбрать не больше трёх условий. Сначала сними одну отметку.';redraw(input.id);return;}
              draft.priorities=input.checked?[...draft.priorities,value]:draft.priorities.filter(v=>v!==value);
            } else draft[key]=value;
            changed();delete errors[key];if(key==='bedtime' && value===4)delete errors.bedtimeExact;if(key==='guests' && value===1)delete errors.overnightGuests;notice='';redraw(input.id);
          });
          label.append(input,el('span','',text));grid.append(label);
        });box.append(grid,errorNode(key));return box;
      }
      function footer(previous,next,label='Далее →') {
        const row=el('div','step-footer');row.append(link('← Назад','#/'+previous,'btn ghost'));
        const button=el('button','btn primary',label);button.type='submit';row.append(button);return row;
      }
      container.replaceChildren();
      const wrap=el('div','container draft-workflow');
      const heading=el('div','page-heading');heading.append(el('span','eyebrow','Твой путь к комфортному соседству'),el('h1','',isWeek?'Неделя вместе':'Анкета'),el('p','','Первый подбор доступен сразу после анкеты. «Неделя вместе» — по желанию. Сохранение на устройстве можно включить отдельно в профиле.'));
      const stepper=el('nav','stepper');stepper.setAttribute('aria-label','Этапы новой анкеты');
      names.forEach((name,i)=>{
        const item=el('span','stepper-item'+(i===step?' on':i<step?' done':''));if(i===step)item.setAttribute('aria-current','step');
        const done=i<4?Object.keys(validateStep(i)).length===0:profile().scenarioAnswers!==null;item.className='stepper-item'+(i===step?' on':done?' done':'');const dot=el('span','stepper-dot',done&&i!==step?'✓':String(i+1));dot.setAttribute('aria-hidden','true');item.append(dot,el('span','step-name',name));item.setAttribute('aria-label',name+': '+(i===step?'текущий этап':done?'завершён':'предстоит'));stepper.append(item);if(i<4)stepper.append(el('span','stepper-connector'));
      });heading.append(stepper);wrap.append(heading);
      const layout=el('div',isWeek?'week-layout':'wizard-layout');
      const card=el('form',isWeek?'panel week-card':'panel wizard-card');card.noValidate=true;
      const summary=el('div','notice draft-errors');summary.setAttribute('role','alert');summary.tabIndex=-1;summary.hidden=!Object.keys(errors).length;
      summary.append(el('strong','','Проверь ответы перед продолжением.'));
      if(Object.keys(errors).length){
        const list=el('ul','');
        Object.entries(errors).forEach(([key,text])=>{
          const row=el('li','');const button=el('button','draft-error-link',(questions[key]?.title || (isWeek?'Ответ на ситуацию':key.startsWith('contact.')?'Необязательный контакт':'Поле анкеты'))+': '+text);button.type='button';
          button.addEventListener('click',()=>{if(key.startsWith('contact.')){draft.platform=key.split('.')[1];redraw('draft-contact');return;}const control=container.querySelector('[aria-describedby="draft-error-'+key.replace(/\W/g,'-')+'"]');if(control)control.focus();});row.append(button);list.append(row);
        });summary.append(list);
      }
      const body=el('div',isWeek?'week-content':'form-stack');
      if(isWeek){
        const story=stories[day];const visual=el('div','week-visual');const title=el('div','week-visual-title');title.append(el('div','week-day','День '+(day+1)+' из 7 · '+story.day),el('h2','',story.title));visual.append(title,el('div','moon','✦'),el('div','scene',story.scene));card.append(visual);
        const dots=el('div','day-dots');dots.setAttribute('role','progressbar');dots.setAttribute('aria-label','Дни квеста');dots.setAttribute('aria-valuemin','1');dots.setAttribute('aria-valuemax','7');dots.setAttribute('aria-valuenow',String(day+1));
        stories.forEach((s,i)=>dots.append(el('span','day-dot'+(i<day?' done':i===day?' on':''))));body.append(dots,summary);
        const status=el('p','progress-mini','День '+(day+1)+' из 7 · '+story.day);status.setAttribute('role','status');body.append(status);
        const box=el('fieldset','draft-fieldset');box.append(el('legend','draft-story',story.story));
        const options=el('div','week-options');story.options.forEach((text,i)=>{
          const selected=draft.scenarioAnswers[story.id]===i+1;const label=el('label','week-choice'+(selected?' selected':''));
          const input=el('input','');input.type='radio';input.name='draft-'+story.id;input.id='draft-'+story.id+'-'+i;input.value=String(i+1);input.checked=selected;describe(input,story.id);
          input.addEventListener('change',()=>{draft.scenarioAnswers[story.id]=i+1;changed();delete errors[story.id];redraw(input.id);});label.append(input,el('span','',text));options.append(label);
        });box.append(options,errorNode(story.id));body.append(box);
        body.append(footer(day? 'week/'+day:'matches', '',day===6?'Обновить подбор →':'Следующий день →'),link('Вернуться к подбору без завершения недели','#/matches','text-link'));
      }else{
        const topline=el('div','topline');topline.append(el('h2','',names[step]),el('span','pill','Шаг '+(step+1)+' из 4'));card.append(topline);body.append(summary);
        if(step===0){
          const row=el('div','two-cols');row.append(field('displayName','Как тебя называть?','text','Можно использовать вымышленное имя.'),field('age','Твой возраст','number','Участие только с 18 лет.'));body.append(row,choices('sex'));
          const ages=el('fieldset','field draft-fieldset');ages.append(el('legend','label','Какой возраст будущего соседа тебе подходит?'));
          const inputs=el('div','two-cols');inputs.append(field('preferredAgeMin','Возраст от','number'),field('preferredAgeMax','Возраст до','number'));ages.append(inputs);
          ['preferredAgeMin','preferredAgeMax'].forEach((key,i)=>{
            const label=el('label','field');label.append(el('span','hint',i?'Верхняя граница возраста':'Нижняя граница возраста'));
            const slider=el('input','draft-age-range');slider.id='draft-range-'+key;slider.type='range';slider.min='18';slider.max='100';slider.step='1';slider.value=draft[key]||'18';slider.setAttribute('aria-label',i?'Верхняя граница возраста соседа':'Нижняя граница возраста соседа');
            slider.setAttribute('aria-valuetext',draft[key]?draft[key]+' лет':'Не выбрано. Числовое поле не заполнено.');
            slider.addEventListener('input',()=>{draft[key]=slider.value;changed();const input=container.querySelector('#draft-'+key);if(input)input.value=slider.value;slider.setAttribute('aria-valuetext',slider.value+' лет');});label.append(slider);ages.append(label);
          });body.append(ages,choices('preferredSex'));
        } else if(step===1){
          const label=el('label','field');label.append(el('span','label','Где хочешь жить?'),el('span','hint','RoomMatch работает в тестовом режиме. Больше всего демонстрационных анкет доступно для Москвы; в остальных городах выбор пока ограничен.'));
          const select=el('select','select');select.id='draft-cityId';select.name='cityId';const empty=el('option','','Выбери город');empty.value='';select.append(empty);cities.forEach(([id,name])=>{const option=el('option','',name);option.value=id;select.append(option)});select.value=draft.cityId||'';describe(select,'cityId');
          select.addEventListener('change',()=>{draft.cityId=select.value;draft.districtQuery='';draft.anyDistrict=false;draft.districtIds=[];changed();notice='При смене города выбор районов сброшен.';delete errors.cityId;delete errors.districtSelection;redraw(select.id)});label.append(select,errorNode('cityId'));body.append(label);
          const districts=el('fieldset','field draft-fieldset');districts.append(el('legend','label','Районы'));
          const allLabel=el('label','draft-checkbox');const all=el('input','');all.type='checkbox';all.id='draft-anyDistrict';all.checked=draft.anyDistrict;all.disabled=!draft.cityId;describe(all,'districtSelection');all.addEventListener('change',()=>{draft.anyDistrict=all.checked;changed();if(all.checked)draft.districtIds=[];delete errors.districtSelection;redraw(all.id)});allLabel.append(all,el('span','','Рассмотрю любой район города'));districts.append(allLabel);
          const divisions=selectedDivisions();
          if(!divisions.length) districts.append(el('p','hint','Выбор конкретных районов станет доступен после подключения проверенного справочника. Непроверенные районы из макета не используются.'));
          if(!draft.anyDistrict && divisions.length){
            const searchLabel=el('label','field');searchLabel.append(el('span','label','Поиск района'));
            const search=el('input','input');search.type='search';search.id='district-search';search.value=draft.districtQuery||'';search.placeholder='Начни вводить название';searchLabel.append(search);
            const count=el('p','hint');count.setAttribute('role','status');
            const options=el('div','options draft-districts');
            function filterDistricts(){const query=(draft.districtQuery||'').trim().toLocaleLowerCase('ru-RU').replace(/ё/g,'е');let visible=0;for(const label of options.children){label.hidden=!label.textContent.toLocaleLowerCase('ru-RU').replace(/ё/g,'е').includes(query);if(!label.hidden)visible++;}count.textContent='Найдено районов: '+visible+'. Выбрано: '+draft.districtIds.length;}
            search.addEventListener('input',()=>{draft.districtQuery=search.value;filterDistricts();});
            districts.append(searchLabel,count);divisions.forEach(item=>{const label=el('label','option draft-choice'+(draft.districtIds.includes(item.id)?' selected':''));const input=el('input','');input.type='checkbox';input.id='draft-district-'+item.id;input.checked=draft.districtIds.includes(item.id);input.addEventListener('change',()=>{draft.districtIds=input.checked?[...draft.districtIds,item.id]:draft.districtIds.filter(id=>id!==item.id);changed();delete errors.districtSelection;redraw(input.id)});label.append(input,el('span','',item.name));options.append(label)});districts.append(options);filterDistricts();}
          districts.append(errorNode('districtSelection'));body.append(districts);
          const budget=el('fieldset','field draft-fieldset');budget.append(el('legend','label','Какой бюджет комфортен?'),el('p','hint','Аренда в месяц на одного человека, без коммунальных платежей'));const row=el('div','two-cols');row.append(field('budgetMin','Минимальный бюджет, ₽','number'),field('budgetMax','Максимальный бюджет, ₽','number'));budget.append(row);body.append(budget,choices('housingFormat'),choices('moveInTiming'),el('p','hint','«Позже» означает позже трёх месяцев. Точную дату можно обсудить лично.'));
        }else if(step===2){
          body.append(choices('bedtime'));
          if(draft.bedtime && draft.bedtime!==4){const label=el('label','draft-checkbox');const input=el('input','');input.type='checkbox';input.id='draft-exactEnabled';input.checked=draft.exactEnabled;input.addEventListener('change',()=>{draft.exactEnabled=input.checked;changed();delete errors.bedtimeExact;redraw(input.id)});label.append(input,el('span','','Хочу уточнить время'));body.append(label);if(draft.exactEnabled)body.append(field('bedtimeExact','Точное время сна','time','Шаг 30 минут. Время должно соответствовать выбранному варианту сна.'));}
          ['wakeTime','quietAfter','cleaning','dishes','guests'].forEach(key=>body.append(choices(key,key==='quietAfter')));
          if(draft.guests && draft.guests!==1)body.append(choices('overnightGuests'));
          body.append(choices('homeWorkDays'));
        }else{
          body.append(el('p','hint','Здесь мы спрашиваем не только о твоих привычках, но и о том, что ты готов принять со стороны соседа'));
          groups[3].forEach(key=>body.append(choices(key)));
          questions.priorities={title:'Выбери до трёх наиболее принципиальных условий',options:priorities.map(x=>x[1]),values:priorities.map(x=>x[0])};body.append(choices('priorities',true,true),el('p','hint','Не нужно выставлять важность каждому вопросу. Отметь только то, по чему действительно сложно уступить'));
          if(draft.priorities.length)body.append(el('p','hint','Порядок приоритетов: '+draft.priorities.map(id=>priorities.find(item=>item[0]===id)[1]).join(' → ')));
          const about=el('label','field');about.append(el('span','label','Немного о себе · необязательно'));const textarea=el('textarea','textarea');textarea.value=draft.aboutMe||'';textarea.maxLength=300;textarea.id='draft-aboutMe';textarea.addEventListener('input',()=>{draft.aboutMe=textarea.value;changed()});describe(textarea,'aboutMe');about.append(textarea,el('span','hint','До 300 символов. Не указывай настоящие контакты.'),errorNode('aboutMe'));body.append(about);
          const contacts=el('fieldset','field draft-fieldset');contacts.append(el('legend','label','Как с тобой связаться? · необязательно'),el('p','hint','Только вымышленные значения. Контакты остаются в памяти вкладки и никому не отправляются.'));
          const tabs=el('div','options');[['telegram','Telegram'],['vk','ВКонтакте'],['max','MAX']].forEach(([id,name])=>{const label=el('label','option draft-choice'+(draft.platform===id?' selected':''));const input=el('input','');input.type='radio';input.name='draft-platform';input.id='draft-platform-'+id;input.checked=draft.platform===id;input.addEventListener('change',()=>{draft.platform=id;redraw(input.id)});label.append(input,el('span','',name));tabs.append(label)});contacts.append(tabs);
          if(draft.platform){const input=el('input','input');input.id='draft-contact';input.value=draft.contacts[draft.platform]||'';input.setAttribute('aria-label','Необязательный контакт '+draft.platform);input.placeholder=draft.platform==='max'?'HTTPS-ссылка max.ru':'Ник или HTTPS-ссылка';input.addEventListener('input',()=>{draft.contacts[draft.platform]=input.value});describe(input,'contact.'+draft.platform);contacts.append(input)}
          ['telegram','vk','max'].forEach(id=>contacts.append(errorNode('contact.'+id)));body.append(contacts);
        }
        body.append(footer(step?routes[step-1]:'home',step===3?'week/1':routes[step+1],step===3?'Посмотреть подбор →':'Далее →'));
      }
      const message=el('p','draft-status hint',notice);message.setAttribute('role','status');body.append(message);
      card.append(body);
      card.addEventListener('submit',event=>{
        event.preventDefault();
        errors=isWeek?(draft.scenarioAnswers[stories[day].id]?{}:{[stories[day].id]:'Выбери один из четырёх вариантов.'}):validateStep(step);
        if(Object.keys(errors).length){redraw();container.querySelector('.draft-errors')?.focus();return;}
        if((isWeek && day===6)||(!isWeek && step===3)){window.RoomMatchApp.completeQuestionnaire();return;}
        go(isWeek?'week/'+(day+2):step===3?'week/1':routes[step+1]);
      });
      const aside=el('aside','aside-card');aside.append(el('div','aside-icon',['🌿','🏠','☕','🔐','🌙'][step]),el('h3','',['Каждому — своё комфортное соседство','Ищем в твоём городе','Совместный быт начинается с мелочей','Границы важны','Представь обычную жизнь'][step]),el('p','',isWeek?'Не нужно искать идеальный ответ. Выбирай то, что действительно предложишь в такой ситуации.':'Не оцениваем характер. Ответы помогают заранее обсудить совместный быт.'),el('div','accent-line'));
      ['18+ · учебный прототип','Никакой отправки данных на сервер','Ответы можно изменить позже'].forEach(text=>aside.append(el('div','aside-tick','✓ '+text)));aside.append(el('p','hint','Анкета сохраняется только по твоему выбору в профиле. Необязательное описание и контакты не восстанавливаются после обновления страницы.'));
      layout.append(card,aside);wrap.append(layout);container.append(wrap);
    }
  };
  window.RoomMatchPages=window.RoomMatchPages||{};
  ['questionnaire','form','week'].forEach(key=>{window.RoomMatchPages[key]=controller;});
})();

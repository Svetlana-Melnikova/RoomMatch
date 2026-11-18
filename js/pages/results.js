/* Каталог, отчёт, избранное, профиль и демо-заявка. Только готовые результаты API. */
(() => {
  'use strict';
  const app=()=>window.RoomMatchApp;
  const money=new Intl.NumberFormat('ru-RU');
  let pendingDelete=null;
  function cityName(id){return window.RoomMatchGeo.find(city=>city.id===id)?.name||'Не выбран';}
  function districtNames(profile){
    if(profile.districtSelection?.mode==='all')return 'Любой район города';
    const city=window.RoomMatchGeo.find(item=>item.id===profile.cityId);
    return (profile.districtSelection?.districtIds||[]).map(id=>city?.divisions.find(item=>item.id===id)?.name||'Территория недоступна').join(', ');
  }
  function budget(profile){return money.format(profile.budgetMin)+'–'+money.format(profile.budgetMax)+' ₽ / мес. на человека';}
  function heading(ui,title,eyebrow,description){const node=ui.el('div','page-heading');node.append(ui.el('span','eyebrow',eyebrow),ui.el('h1','',title));if(description)node.append(ui.el('p','',description));return node;}
  function refreshAt(id){const top=window.scrollY;app().render(false);document.getElementById(id)?.focus({preventScroll:true});window.scrollTo(0,top);}
  function favorite(ui,profile){const saved=app().state.favorites.includes(profile.id),id='favorite-'+profile.id;const button=ui.button(saved?'♥':'♡',()=>{if(app().toggleFavorite(profile.id))refreshAt(id);},'book-btn'+(saved?' saved':''));button.id=id;button.setAttribute('aria-pressed',String(saved));button.setAttribute('aria-label',(saved?'Убрать из избранного: ':'Сохранить: ')+profile.displayName);return button;}
  function avatar(ui,profile){const icon=ui.el('div','avatar '+(Number(profile.id.slice(-2))%2?'violet':'peach'),profile.displayName.slice(0,2).toUpperCase());icon.setAttribute('aria-hidden','true');return icon;}
  function reportList(ui,title,items){const section=ui.el('section','panel detail-section');section.append(ui.el('h3','',title));if(items.length)section.append(ui.list(items));else section.append(ui.el('p','hint','По указанным ответам таких тем нет.'));return section;}
  function categories(ui,items){const box=ui.el('section','panel detail-section');box.append(ui.el('h3','','Сходство по темам'));for(const item of items){const row=ui.el('div','meter-row');const meter=ui.el('div','meter'),fill=ui.el('div','');fill.style.width=item.score+'%';meter.setAttribute('aria-hidden','true');meter.append(fill);row.append(ui.el('span','',item.label),meter,ui.el('b','',String(item.score)));box.append(row);}return box;}
  function card(ui,entry,source){
    const {profile,result}=entry;const eligible=result?.eligible===true;
    const card=ui.el('article','panel match-card');card.append(avatar(ui,profile));
    const body=ui.el('div','match-body');body.append(ui.el('h2','candidate-name',profile.displayName+', '+profile.age),ui.el('p','meta-line','⌖ '+cityName(profile.cityId)+' · '+districtNames(profile)),ui.el('p','meta-line','Аренда: '+budget(profile)));
    const actions=ui.el('div','match-actions');
    if(eligible){
      const summary=window.RoomMatchReport.buildSummary(app().state.user,profile,result);
      const notes=ui.el('div','match-notes');
      if(summary.matches.length)notes.append(ui.el('p','note','✓ '+summary.matches[0]));
      if(summary.differences.length)notes.append(ui.el('p','note caution','◌ '+summary.differences[0]));
      for(const warning of result.priorityWarnings)notes.append(ui.el('p','notice priority-warning',warning.text));
      body.append(notes);
      const detailsId='details-'+profile.id;
      const details=ui.button('Подробнее →',()=>app().openCandidate(profile.id,source,detailsId),'btn primary small');details.id=detailsId;details.setAttribute('aria-label','Подробнее: '+profile.displayName);
      actions.append(details,ui.link('Демо-заявка','#/request/'+profile.id,'btn ghost small'));
    }else if(result){body.append(ui.el('p','pill warn','Не подходит по обязательным условиям'),ui.list(result.blockers,'blocker-list'));}
    else body.append(ui.el('p','hint','Заполни анкету и семь дней для актуального сравнения.'),ui.link('Заполнить анкету','#/form/about','btn ghost small'));
    body.append(actions);card.append(body);
    const right=ui.el('div','rightbar');
    if(eligible){const score=ui.el('div','scorebox');score.append(ui.el('strong','',String(result.score)),ui.el('small','','из 100 · сходство'));right.append(score);}
    right.append(favorite(ui,profile));card.append(right);return card;
  }
  function empty(ui,title,description){const panel=ui.el('section','empty');const art=ui.el('div','empty-symbol','🌿');art.setAttribute('aria-hidden','true');panel.append(art,ui.el('h2','',title),ui.el('p','',description),ui.link('Изменить условия','#/form/housing'));return panel;}
  function unavailable(container,ui,text){const wrap=ui.el('div','container info-wrap');wrap.append(heading(ui,'Карточка недоступна','ROOMMATCH',text),ui.link('К списку кандидатов','#/matches'));container.append(wrap);}
  function matches(container,ui){
    const selection=app().state.selection,user=app().state.user;const wrap=ui.el('div','container');
    const header=ui.el('div','results-header');const copy=ui.el('div','');copy.append(ui.el('span','eyebrow','Твой персональный подбор'),ui.el('h1','','Люди, с которыми по пути'),ui.el('p','','Из '+window.RoomMatchData.length+' вымышленных анкет '+selection.eligible.length+' подходят по обязательным условиям.'));header.append(copy,ui.link('Изменить анкету','#/form/about','btn ghost small'));wrap.append(header);
    const layout=ui.el('div','results-layout');const filters=ui.el('aside','panel filterbox');filters.append(ui.el('h2','','Условия подбора'));
    for(const [title,text] of [[cityName(user.cityId),districtNames(user)],['Возраст '+user.preferredAgeMin+'–'+user.preferredAgeMax+' лет','Предпочтения проверяются взаимно'],[user.preferredSex==='any'?'Пол не имеет значения':user.preferredSex==='male'?'Мужчину':'Женщину','Предпочтения проверяются взаимно'],[budget(user),'Аренда без коммунальных платежей'],[String(selection.excluded.length)+' исключено','Причины доступны ниже']]){const row=ui.el('div','filterrow');row.append(ui.el('b','',title),ui.el('span','',text));filters.append(row);}
    filters.append(ui.link('Изменить фильтры','#/form/housing','btn soft wide small'),ui.el('p','notice','Индекс показывает сходство ответов, а не вероятность успешного проживания. Низкий индекс не скрывает допущенную анкету.'));
    const list=ui.el('section','cards-list');list.setAttribute('aria-label','Подходящие кандидаты');
    if(!selection.eligible.length)list.append(empty(ui,'По обязательным условиям пока никого нет','Попробуй изменить город, районы, возрастные предпочтения или бюджет. Условия не меняются автоматически.'));
    else {
      list.append(ui.el('h2','catalog-label',selection.eligible.length>5?'Топ-5 и остальные подходящие':'Подходящие кандидаты'));
      (app().state.showMore?selection.eligible:selection.eligible.slice(0,5)).forEach(entry=>list.append(card(ui,entry,'matches')));
      if(selection.eligible.length>5 && !app().state.showMore){const button=ui.button('Показать остальных ('+(selection.eligible.length-5)+') ↓',()=>{app().state.showMore=true;refreshAt('more-candidates');},'btn ghost wide');button.id='more-candidates';list.append(button);}
      else if(selection.eligible.length>5){const status=ui.el('p','hint','Показаны все подходящие кандидаты.');status.id='more-candidates';status.tabIndex=-1;list.append(status);}
    }
    const excluded=ui.el('details','accordion excluded-results');const summary=ui.el('summary','','Не подходят по обязательным условиям: '+selection.excluded.length);excluded.append(summary);
    const excludedBody=ui.el('div','accordion-body');for(const {profile,result} of selection.excluded){const item=ui.el('article','excluded-card');item.append(ui.el('h3','',profile.displayName+', '+profile.age),ui.el('p','meta-line',cityName(profile.cityId)+' · '+districtNames(profile)),ui.list(result.blockers,'blocker-list'));excludedBody.append(item);}if(!selection.excluded.length)excludedBody.append(ui.el('p','','Все кандидаты прошли обязательные условия.'));excluded.append(excludedBody);list.append(excluded,ui.el('p','tagline','Все кандидаты вымышлены. Реальных сообщений и обмена контактами нет.'));
    layout.append(filters,list);wrap.append(layout);container.append(wrap);
  }
  function copyButton(ui,section,items,title){
    const status=ui.el('p','copy-status');status.setAttribute('role','status');
    const manual=ui.el('div','manual-copy');manual.hidden=true;
    const label=ui.el('label','field');label.append(ui.el('span','label','Текст для ручного копирования'));const text=ui.el('textarea','textarea');text.readOnly=true;text.value=title+'\n\n'+items.map((item,index)=>(index+1)+'. '+item).join('\n\n');label.append(text);manual.append(label);
    const button=ui.button('Скопировать',async()=>{try{if(!window.navigator?.clipboard?.writeText)throw new Error();await window.navigator.clipboard.writeText(text.value);status.textContent='Текст скопирован.';}catch{manual.hidden=false;status.textContent='Автоматическое копирование недоступно. Выдели и скопируй текст вручную.';text.focus();text.select();}},'btn ghost small');section.append(button,status,manual);
  }
  function candidate(container,ui,route){
    const id=route.split('/')[1],entry=app().state.selection.eligible.find(item=>item.profile.id===id);
    if(!entry){unavailable(container,ui,'Кандидат не найден среди подходящих. Числовой отчёт исключённым кандидатам недоступен.');return;}
    const {profile,result}=entry;
    const summary=window.RoomMatchReport.buildSummary(app().state.user,profile,result),details=window.RoomMatchReport.buildDetails(app().state.user,profile,result);
    const wrap=ui.el('div','container');const content=ui.el('div','wide-content');content.append(heading(ui,'Ваше соседство в деталях','Короткий отчёт о совместимости','Самое важное — наверху. Все подробности можно раскрыть отдельно.'));
    const person=ui.el('div','panel profile-heading');const meta=ui.el('div','');meta.append(ui.el('h2','',profile.displayName+', '+profile.age),ui.el('p','meta-line',cityName(profile.cityId)+' · '+districtNames(profile)),ui.el('p','meta-line',budget(profile)));
    const score=ui.el('div','big-score');score.append(ui.el('b','',String(summary.score)),ui.el('span','','из 100 · сходство ответов'));person.append(avatar(ui,profile),meta,score);content.append(person);
    const banner=ui.el('section','summary-banner');banner.append(ui.el('span','check','✓'),ui.el('h2','',summary.headline));content.append(banner);
    const columns=ui.el('div','details-grid');columns.append(categories(ui,summary.categoryScores));const facts=ui.el('div','panel detail-section');facts.append(ui.el('h3','','Что важно знать'),ui.el('h4','','В чём вы совпадаете'),ui.list(summary.matches.length?summary.matches:['Полных совпадений в кратком отчёте нет.']),ui.el('h4','','В чём вы различаетесь'),ui.list(summary.differences.length?summary.differences:['Различий в кратком отчёте нет.']));columns.append(facts);content.append(columns);
    if(details.priorityWarnings.length){const warnings=reportList(ui,'Особенно важно обсудить',details.priorityWarnings.map(item=>item.text));warnings.classList.add('report-important');content.append(warnings);}
    const questions=reportList(ui,'Вопросы для первого разговора',summary.questions);copyButton(ui,questions,summary.questions,'Вопросы для обсуждения');content.append(questions);
    const accordion=ui.el('details','accordion');accordion.append(ui.el('summary','','Подробности сравнения и методика'));const body=ui.el('div','accordion-body');
    body.append(ui.el('h3','','Индексы модели'),ui.el('p','','B · Бытовые ответы: '+details.habitScore+'/100. Q · Семь ситуаций: '+details.scenarioScore+'/100. S · Общий индекс: '+details.score+'/100.'),ui.el('p','','S объединяет B и Q с весами 70/30. Это учебная модель сходства ответов, не прогноз отношений.'));
    const habits=ui.el('section','detail-section');habits.append(ui.el('h3','','Повседневные привычки'));
    for(const row of details.habitsBreakdown){const question=window.RoomMatchQuestions[row.field],item=ui.el('article','habit-detail');item.append(ui.el('h4','',question.label));for(const [label,value] of [['Ты',row.userValue],['Кандидат',row.candidateValue]])item.append(ui.el('p','',label+': '+question.options.find(option=>option.value===value).label));item.append(ui.el('p','hint','Коэффициент сходства: '+new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(row.factor)));habits.append(item);}body.append(habits);
    const scenarios=ui.el('section','detail-section');scenarios.append(ui.el('h3','','Семь историй «Недели вместе»'));
    for(const row of details.scenarioBreakdown){const story=window.RoomMatchScenarios.find(item=>item.id===row.id),item=ui.el('article','scenario-detail');item.append(ui.el('h4','',story.day+' · '+story.title),ui.el('p','',story.story));for(const [label,value] of [['Ты',row.userChoice],['Кандидат',row.candidateChoice]])item.append(ui.el('p','',label+': '+story.options.find(option=>option.value===value).label));item.append(ui.el('p','hint','Сходство ответов: '+row.score+'/100'));scenarios.append(item);}body.append(scenarios);
    if(details.preferenceDifferences.length){const differences=ui.el('section','detail-section');differences.append(ui.el('h3','','Предпочтения по курению и питомцам'),ui.el('p','hint','Это сравнение допусков. Из него нельзя делать вывод, курит ли человек или есть ли у него животное.'));for(const row of details.preferenceDifferences){const q=window.RoomMatchQuestions[row.field];differences.append(ui.el('h4','',q.label),ui.el('p','','Ты: '+q.options.find(o=>o.value===row.userValue).label),ui.el('p','','Кандидат: '+q.options.find(o=>o.value===row.candidateValue).label));}body.append(differences);}
    body.append(reportList(ui,'Рекомендации для разговора',details.recommendations));accordion.append(body);content.append(accordion);
    const agreements=reportList(ui,'Предложения к совместным договорённостям',details.agreementsDraft);agreements.append(ui.el('p','hint','Это предложения для обсуждения, а не уже принятые обязательства.'));copyButton(ui,agreements,details.agreementsDraft,'Предложения к совместным договорённостям');content.append(agreements);
    if(profile.aboutMe)content.append(reportList(ui,'Немного о человеке',[profile.aboutMe]));
    const actions=ui.el('div','report-actions');actions.append(ui.link('Отправить демо-заявку →','#/request/'+id),ui.link('← К кандидатам','#/'+(app().state.returnTo?.route||'matches'),'btn ghost'),favorite(ui,profile));content.append(actions);wrap.append(content);container.append(wrap);
  }
  function favorites(container,ui){
    const wrap=ui.el('div','container');wrap.append(heading(ui,'Избранные кандидаты','Сохранённые анкеты','Закладки хранят только ID вымышленных кандидатов. Оценки рассчитываются заново по актуальной анкете.'));
    if(app().state.favoritesError)wrap.append(ui.el('p','notice app-warning','Избранное не удалось прочитать. '+app().state.favoritesError));
    if(app().validation().valid)app().ensureSelection();
    const selection=app().state.selection;
    if(app().state.selectionError)wrap.append(ui.el('p','notice app-warning',app().state.selectionError));
    const list=ui.el('div','cards-list');
    for(const id of app().state.favorites){const profile=window.RoomMatchData.find(item=>item.id===id);if(!profile)continue;const entry=selection?[...selection.eligible,...selection.excluded].find(item=>item.profile.id===id):null;list.append(card(ui,entry||{profile,result:null},'favorites'));}
    if(!app().state.favorites.length)list.append(empty(ui,'Пока никого нет в избранном','Сохраняй вымышленные анкеты сердечком в подборе.'));
    wrap.append(list,ui.link('К подбору','#/matches','btn ghost'));container.append(wrap);
  }
  function request(container,ui,route){
    const id=route.split('/')[1],entry=app().state.selection.eligible.find(item=>item.profile.id===id);
    if(!entry){unavailable(container,ui,'Заявка доступна только подходящему кандидату из актуального подбора.');return;}
    const accepted=app().state.accepted.has(id),wrap=ui.el('div','container'),content=ui.el('div','request-wrap');content.append(heading(ui,'Пора сказать «привет»','Демо-знакомство','Это симуляция. Реальных заявок, сообщений и обмена контактами нет.'));
    const panel=ui.el('section','panel request-card');panel.append(ui.el('div','round-illustration',accepted?'💌':'🤝'),ui.el('h2','',accepted?'Демо-заявка принята!':'Хочешь познакомиться?'),ui.el('p','',entry.profile.displayName+' · учебный профиль'));
    if(accepted){const contact=ui.el('div','request-contact');contact.append(ui.el('p','','В учебном сценарии кандидат заранее согласен. Настоящее сообщение никому не отправлялось.'),ui.el('h3','','Демонстрационный нерабочий контакт'),ui.el('p','','demo-contact@example.invalid'),ui.el('p','hint','Это обычный вымышленный текст, а не контакт для связи. Состояние исчезнет после обновления страницы.'));panel.append(contact,ui.link('Назад к кандидатам','#/matches'),ui.button('Сбросить демо',()=>{app().state.accepted.delete(id);app().render();},'btn ghost'));
    }else panel.append(ui.el('p','','После нажатия сразу покажем условное принятие. Вымышленный кандидат заранее согласен.'),ui.button('Отправить демо-заявку →',()=>{app().state.accepted.add(id);app().render();},'btn primary wide'),ui.link('← К отчёту','#/candidate/'+id,'btn ghost'));
    content.append(panel);wrap.append(content);container.append(wrap);
  }
  function profile(container,ui){
    const draft=app().profile(),valid=app().validation().valid,wrap=ui.el('div','container');wrap.append(heading(ui,'Мой профиль','Настройки и данные','Анкета хранится локально. Описание, контакты и демо-заявки не сохраняются после обновления страницы.'));
    const layout=ui.el('div','settings-layout'),nav=ui.el('nav','panel settings-nav');nav.setAttribute('aria-label','Управление профилем');for(const [text,href]of [['Моя анкета','#/form/about'],['Описание и контакты','#/form/boundaries'],['Избранное','#/favorites'],['Конфиденциальность','#/privacy']])nav.append(ui.link(text,href,''));
    const content=ui.el('div','');const information=ui.el('section','panel settings-card');information.append(ui.el('h2','',draft.displayName||'Анкета ещё не заполнена'),ui.el('p','',valid?'Анкета и семь дней заполнены. Можно открыть актуальный подбор.':'Анкета ещё не завершена. Заполни обязательные поля и семь дней.'),ui.el('p','','Город: '+cityName(draft.cityId)));if(Number.isFinite(draft.budgetMin)&&Number.isFinite(draft.budgetMax))information.append(ui.el('p','',budget(draft)));
    const actions=ui.el('div','report-actions');actions.append(ui.link('Изменить анкету','#/form/about'),ui.link('Показать кандидатов','#/matches','btn ghost'),ui.link('Вернуться к семи дням','#/week/1','btn ghost'));information.append(actions);content.append(information);
    const saved=ui.el('section','panel settings-card');saved.append(ui.el('h2','','Избранное'),ui.el('p','','Сохранено анкет: '+app().state.favorites.length),ui.link('Открыть избранное','#/favorites','btn ghost'));content.append(saved);
    const data=ui.el('section','panel settings-card');data.append(ui.el('h2','','Управление данными'),ui.el('p','','Удаление анкеты сбрасывает текущие ответы, описание, контакты, результаты и демо-заявки. Можно отдельно сохранить избранное или очистить оба текущих ключа RoomMatch. Исторические ключи браузера не затрагиваются.'));
    if(pendingDelete!==null){const confirmation=ui.el('div','notice');confirmation.setAttribute('role','group');confirmation.append(ui.el('h3','',pendingDelete?'Очистить анкету и избранное?':'Удалить анкету, сохранив избранное?'),ui.button('Подтвердить удаление',()=>{if(app().removeData(pendingDelete)){pendingDelete=null;app().render(false);}},'btn primary'),ui.button('Отмена',()=>{pendingDelete=null;app().render(false);document.getElementById('delete-profile')?.focus();},'btn ghost'));data.append(confirmation);
    }else{const remove=ui.button('Удалить анкету',()=>{pendingDelete=false;app().render(false);document.querySelector('.settings-card [role="group"] button')?.focus();},'btn ghost');remove.id='delete-profile';data.append(remove,ui.button('Очистить анкету и избранное',()=>{pendingDelete=true;app().render(false);document.querySelector('.settings-card [role="group"] button')?.focus();},'btn ghost'));}
    content.append(data);layout.append(nav,content);wrap.append(layout);container.append(wrap);
  }
  window.RoomMatchPages=window.RoomMatchPages||{};
  for(const [name,render]of Object.entries({matches,candidate,favorites,request,profile}))window.RoomMatchPages[name]={render};
})();

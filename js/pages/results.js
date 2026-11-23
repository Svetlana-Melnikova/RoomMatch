/* Каталог, отчёт, избранное, профиль и демо-заявка. Только готовые результаты API. */
(() => {
  'use strict';
  const app=()=>window.RoomMatchApp;
  const money=new Intl.NumberFormat('ru-RU');
  const number=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
  const plurals=new Intl.PluralRules('ru-RU');
  const answer=(field,value)=>window.RoomMatchQuestions[field]?.options.find(option=>option.value===value)?.label||String(value);
  // Это подписи готовых результатов, а не пороги или дополнительная оценка.
  const scoreTitle=result=>result.stage==='full'?'Итоговая совместимость':'Предварительная совместимость';
  function scoreExplanation(result){
    if(result.stage!=='full')return 'Это первый результат по бытовым привычкам. «Неделя вместе» поможет сравнить, как вы предлагаете договариваться в семи повседневных ситуациях.';
    const difference=result.finalScore-result.preliminaryScore;
    const amount=Math.abs(difference);
    const unit={one:'процентный пункт',few:'процентных пункта',many:'процентных пунктов',other:'процентного пункта'}[plurals.select(amount)];
    if(difference===0)return 'Итоговый процент совпал с предварительным. Изменение: 0 процентных пунктов.';
    return 'По сравнению с подбором по привычкам результат '+(difference>0?'выше':'ниже')+' на '+amount+' '+unit+'.';
  }
  const weekRelations={same:'Совпадение',close:'Близкие ответы',different:'Разные подходы'};
  // Краткие пересказы утверждённых вариантов для обсуждения. Оценки и отношения приходят из отчёта.
  const weekTopics={
    mondayMissedCleaning:{
      approaches:['напомнить о графике и попросить убрать сегодня','согласовать новый срок','убрать сейчас и предложить обмен очередями','в первый раз оставить пропуск без обсуждения'],
      expectation:'как поступить с уборкой после пропуска',
      question:'Как вы будете предупреждать о переносе уборки и что сделаете, если смена пропущена?'
    },
    tuesdayPersonalItems:{
      approaches:['каждый раз спрашивать разрешения','согласовать список общих вещей','делать исключение после предупреждения','разрешить пользоваться вещью в таком случае'],
      expectation:'когда нужно разрешение на использование личных вещей',
      question:'Для каких вещей нужно разрешение и в каких случаях достаточно предупредить?'
    },
    wednesdayUnapprovedExpense:{
      approaches:['уточнить, была ли покупка нужна','оплатить разово и согласовывать следующие покупки','делить расходы только на то, чем пользуетесь','установить лимит общих трат'],
      expectation:'когда считать покупку общей и как согласовывать её оплату',
      question:'Какие покупки вы считаете общими и при какой сумме согласуете их заранее?'
    },
    thursdaySharedRoom:{
      approaches:['договориться об очередности','сравнить срочность дел','разделить пространство или снизить шум','установить расписание'],
      expectation:'как поделить общую комнату, когда она нужна обоим',
      question:'Как вы поделите комнату, если она нужна обоим одновременно, и что изменится для срочного дела?'
    },
    fridayRepeatQuiet:{
      approaches:['напомнить о договорённости','уточнить причину и пересмотреть правило','закрепить правило и последствия','допускать редкое исключение после предупреждения'],
      expectation:'что делать после повторного нарушения тишины',
      question:'Что вы сделаете при повторном нарушении тишины и какие исключения готовы согласовать?'
    },
    saturdayIllness:{
      approaches:['помочь и затем обменяться очередями','согласовать перенос уборки','иначе распределить нагрузку','сохранить прежний график'],
      expectation:'как распределить обязанности на время болезни',
      question:'Как вы распределите уборку на время болезни и когда вернётесь к обычному графику?'
    },
    sundayFutureRules:{
      approaches:['записать договорённости','обсуждать правила каждую неделю','возвращаться к правилам при возникновении проблемы','начать с трёх главных вопросов'],
      expectation:'с чего начать обсуждение правил и когда к ним возвращаться',
      question:'Какие правила вы обсудите в первую очередь, как их зафиксируете и когда пересмотрите?'
    }
  };

  function weekOverview(ui,summary,heading){
    const panel=ui.el('section','panel detail-section week-result-overview');
    panel.append(ui.el('h2','','Что показала «Неделя вместе»'));
    const scores=ui.el('dl','week-result-scores');
    for(const [label,value] of [
      ['Предварительная совместимость',summary.preliminaryScore],
      ['Сходство решений в ситуациях',summary.conflictScore],
      ['Итоговая совместимость',summary.finalScore]
    ]){
      const item=ui.el('div','week-result-score');
      item.append(ui.el('dt','',label),ui.el('dd','',number.format(value)+'%'));
      scores.append(item);
    }
    panel.append(scores,ui.el('p','notice score-explanation',scoreExplanation(summary)),
      ui.button('Смотреть разбор семи ситуаций',()=>{
        heading.focus({preventScroll:true});
        heading.scrollIntoView?.({block:'start',behavior:'instant'});
      },'btn soft small'));
    return panel;
  }

  function weekSituation(ui,row){
    const story=window.RoomMatchScenarios.find(item=>item.id===row.id);
    const topic=weekTopics[row.id];
    const userChoice=story.options.find(option=>option.value===row.userChoice);
    const candidateChoice=story.options.find(option=>option.value===row.candidateChoice);
    const userApproach=topic.approaches[row.userChoice-1];
    const candidateApproach=topic.approaches[row.candidateChoice-1];
    const situation=ui.el('details','accordion week-scenario');
    const summary=ui.el('summary','');
    summary.append(ui.el('span','week-scenario-title',story.day+' · '+story.title),
      ui.el('span','week-scenario-relation',weekRelations[row.relation]+' · '+row.score+'/100'));
    const body=ui.el('div','accordion-body week-scenario-body');
    const responses=ui.el('dl','week-scenario-answers');
    for(const [label,choice] of [['Твой ответ',userChoice],['Ответ кандидата',candidateChoice]]){
      const item=ui.el('div','');
      item.append(ui.el('dt','',label),ui.el('dd','',choice.label));
      responses.append(item);
    }
    const same=row.relation==='same';
    const explanation=same
      ? 'Вы оба предлагаете '+userApproach+'.'
      : 'Если ситуация повторится, у вас могут быть разные ожидания о том, '+topic.expectation+'.';
    const question=same?topic.question:'Когда стоит '+userApproach+', а когда — '+candidateApproach+'?';
    const discussion=ui.el('div','week-scenario-discussion');
    discussion.append(ui.el('b','','Что обсудить'),ui.el('p','',question));
    body.append(ui.el('p','week-scenario-story',story.story),responses,
      ui.el('p','week-scenario-explanation',explanation),discussion);
    situation.append(summary,body);
    return situation;
  }

  function weekAnalysis(ui,details,title){
    const section=ui.el('section','panel detail-section week-analysis');
    section.setAttribute('aria-labelledby',title.id);
    section.append(title,ui.el('p','','Раскрой ситуацию, чтобы прочитать оба ответа и подготовить вопрос для разговора.'));
    for(const row of details.scenarioBreakdown)section.append(weekSituation(ui,row));
    return section;
  }
  const blockerTopics={
    CITY_MISMATCH:['Выбран другой город','housing','cityId','Проверить город'],
    DISTRICTS_DISJOINT:['Не совпадают выбранные районы','housing','anyDistrict','Изменить районы'],
    BUDGET_DISJOINT:['Не пересекаются бюджеты','housing','budgetMin','Изменить бюджет'],
    AGE_USER_REJECTS_CANDIDATE:['Возраст кандидата вне твоего диапазона','about','preferredAgeMin','Проверить возрастные предпочтения'],
    AGE_CANDIDATE_REJECTS_USER:['Твой возраст вне предпочтений кандидата','about','age','Проверить анкету'],
    SEX_USER_REJECTS_CANDIDATE:['Пол кандидата не соответствует твоему выбору','about','preferredSex','Проверить предпочтения к соседу'],
    SEX_CANDIDATE_REJECTS_USER:['Кандидат рассматривает соседа другого пола','about','sex','Проверить анкету'],
    HOUSING_FORMAT_MISMATCH:['Не совпадают форматы поиска жилья','housing','housingFormat','Изменить формат поиска'],
    MOVE_IN_TIMING_MISMATCH:['Не совпадают сроки заселения','housing','moveInTiming','Изменить срок заселения']
  };
  function diagnose(selection,user,visibleEligibleCount){
    try{
      if(typeof window.RoomMatchMatching.diagnoseSelection!=='function')return null;
      const result=window.RoomMatchMatching.diagnoseSelection(selection,user,{visibleEligibleCount});
      if(!result||!['no_matches','no_search_results','has_matches'].includes(result.status)||!['eligibleCount','excludedCount','cityCandidateCount','cityExcludedCount','outsideCityCount'].every(key=>Number.isInteger(result[key])&&result[key]>=0)||!Array.isArray(result.cityBlockerCounts)||!result.cityBlockerCounts.every(item=>item&&typeof item.code==='string'&&Number.isInteger(item.count)&&item.count>0))return null;
      return result;
    }catch{return null;}
  }
  function noMatches(ui,diagnostic){
    const panel=ui.el('section','empty diagnostic-empty');panel.append(ui.el('div','empty-symbol','🌿'),ui.el('h2','','Пока не нашли подходящих соседей'));
    if(!diagnostic){panel.append(ui.el('p','','Диагностика сейчас недоступна. Причины отдельных исключений можно посмотреть ниже; общие причины и количества не подставляются.'));}
    else if(diagnostic.cityCandidateCount===0){panel.append(ui.el('p','','В текущем каталоге нет анкет выбранного города. Можно самостоятельно выбрать другой город.'));}
    else{
      panel.append(ui.el('p','','В выбранном городе проверено анкет: '+diagnostic.cityCandidateCount+'. Ни одна не прошла все обязательные условия.'));
      const reasons=ui.el('ul','diagnostic-reasons');
      for(const item of diagnostic.cityBlockerCounts){
        const topic=blockerTopics[item.code],row=ui.el('li','');row.append(ui.el('strong','',topic?topic[0]:'Другое обязательное условие'),ui.el('span','hint','Анкет с этой причиной: '+item.count));
        if(topic)row.append(ui.button(topic[3],()=>app().focusQuestion(topic[2],'form/'+topic[1]),'btn ghost small'));
        reasons.append(row);
      }
      panel.append(reasons,ui.el('p','hint','У одной анкеты может быть несколько причин. Изменение одного условия не гарантирует появления подходящих соседей. Указывай достоверные данные; параметры не меняются автоматически.'));
    }
    if(diagnostic?.outsideCityCount)panel.append(ui.el('p','hint','Отдельно исключены анкеты других городов: '+diagnostic.outsideCityCount+'.'));
    panel.append(ui.link('Самостоятельно изменить условия','#/form/housing','btn primary'));return panel;
  }
  function warningText(item,candidate){
    const owner={user:'Важно тебе',candidate:'Важно кандидату',both:'Важно обоим'}[item.owner];
    const field={quiet:'quietAfter',smoking:'smokingTolerance',pets:'petTolerance',personalItems:'personalItemsRule'}[item.field]||item.field;
    const describe=value=>item.field==='guests'?answer('guests',value.guests)+' Ночёвки: '+answer('overnightGuests',value.overnightGuests):answer(field,value);
    let first,second;
    if(item.field==='budget'){first=budget(app().state.user);second=budget(candidate);}
    else if(item.field==='district'){first=districtNames(app().state.user);second=districtNames(candidate);}
    else{first=describe(item.userValue);second=describe(item.candidateValue);}
    return owner+' · '+(window.RoomMatchQuestions[field]?.label||({budget:'Бюджет',district:'Районы'}[item.field])||field)+': ты — '+first+'; кандидат — '+second;
  }
  function compareButton(ui,profile){
    const selected=app().state.compareIds.includes(profile.id);
    const node=ui.button(selected?'✓ В сравнении':'Сравнить',()=>{
      const ids=app().state.compareIds,isSelected=ids.includes(profile.id);
      if(!isSelected&&ids.length>=3){app().notice('Можно сравнить не более трёх кандидатов');return;}
      app().state.compareIds=isSelected?ids.filter(id=>id!==profile.id):[...ids,profile.id];
      refreshAt('compare-'+profile.id);
      if(!document.getElementById('compare-'+profile.id))document.getElementById('comparison-prompt')?.focus({preventScroll:true});
    },'btn ghost small');
    node.id='compare-'+profile.id;node.setAttribute('aria-pressed',String(selected));return node;
  }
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
  function categories(ui,items){const box=ui.el('section','panel detail-section');box.append(ui.el('h3','','Сходство по темам'));for(const item of items){const row=ui.el('div','meter-row');const meter=ui.el('div','meter'),fill=ui.el('div','');fill.style.width=item.score+'%';meter.setAttribute('aria-hidden','true');meter.append(fill);row.append(ui.el('span','',item.label),meter,ui.el('b','',item.score+'%'));box.append(row);}return box;}
  function card(ui,entry,source){
    const {profile,result}=entry;const eligible=result?.eligible===true;
    const card=ui.el('article','panel match-card');card.append(avatar(ui,profile));
    const body=ui.el('div','match-body');body.append(ui.el('h2','candidate-name',profile.displayName+', '+profile.age),ui.el('p','meta-line','⌖ '+cityName(profile.cityId)+' · '+districtNames(profile)),ui.el('p','meta-line','Аренда: '+budget(profile)));
    body.append(ui.el('p','meta-line',(profile.sex==='male'?'Мужской':'Женский')+' · '+answer('housingFormat',profile.housingFormat)+' '+answer('moveInTiming',profile.moveInTiming)));
    if(eligible)body.append(ui.el('p','meta-line','Общий бюджет: '+money.format(result.commonBudget.min)+'–'+money.format(result.commonBudget.max)+' ₽ / мес. на человека'),ui.el('p','meta-line','Общие районы: '+districtNames({...profile,districtSelection:result.commonDistrictSelection})));
    const actions=ui.el('div','match-actions');
    if(eligible){
      const summary=window.RoomMatchReport.buildSummary(app().state.user,profile,result);
      body.append(ui.el('p','score-lead',summary.headline));
      const notes=ui.el('div','match-notes');
      for(const match of summary.matches)notes.append(ui.el('p','note','✓ '+match));
      if(summary.differences.length)notes.append(ui.el('p','note caution','◌ '+summary.differences[0]));
      for(const warning of summary.priorityWarnings)notes.append(ui.el('p','notice priority-warning',warningText(warning,profile)));
      body.append(notes);
      const detailsId='details-'+profile.id;
      const details=ui.button('Подробнее →',()=>app().openCandidate(profile.id,source,detailsId),'btn primary small');details.id=detailsId;details.setAttribute('aria-label','Подробнее: '+profile.displayName);
      actions.append(details,ui.link('Демо-заявка','#/request/'+profile.id,'btn ghost small'),compareButton(ui,profile));
    }else if(result){body.append(ui.el('p','pill warn','Не подходит по обязательным условиям'),ui.list(result.blockers,'blocker-list'));}
    else body.append(ui.el('p','hint','Заполни анкету для актуального сравнения.'),ui.link('Заполнить анкету','#/form/about','btn ghost small'));
    body.append(actions);card.append(body);
    const right=ui.el('div','rightbar');
    if(eligible){const score=ui.el('div','scorebox');score.append(ui.el('small','',scoreTitle(result)),ui.el('strong','',result.score+'%'));score.setAttribute('aria-label',scoreTitle(result)+': '+result.score+'%. Сходство ответов, не гарантия совместного проживания.');right.append(score);}
    right.append(favorite(ui,profile));card.append(right);return card;
  }
  function empty(ui,title,description){const panel=ui.el('section','empty');const art=ui.el('div','empty-symbol','🌿');art.setAttribute('aria-hidden','true');panel.append(art,ui.el('h2','',title),ui.el('p','',description),ui.link('Изменить условия','#/form/housing'));return panel;}
  function unavailable(container,ui,text){const wrap=ui.el('div','container info-wrap');wrap.append(heading(ui,'Карточка недоступна','ROOMMATCH',text),ui.link('К списку кандидатов','#/matches'));container.append(wrap);}
  function matches(container,ui){
    const state=app().state,selection=state.selection,user=state.user,wrap=ui.el('div','container');
    wrap.append(heading(ui,'Люди, с которыми по пути','Твой персональный подбор','Из '+window.RoomMatchData.length+' вымышленных анкет '+selection.eligible.length+' подходят по обязательным условиям.'));
    const stage=ui.el('section','panel stage-callout');stage.append(ui.el('h2','',user.scenarioAnswers?'Теперь сравниваем и привычки, и решения':'Сначала сравним бытовые привычки'),ui.el('p','',user.scenarioAnswers?'После «Недели вместе» итоговый результат учитывает ответы на семь повседневных ситуаций. Он может отличаться от предварительного. Конкретные совпадения и различия доступны в отчёте каждого кандидата.':'Первый результат основан на бытовых привычках. Квест необязателен: пройди семь историй, если хочешь сравнить способы договариваться в повседневных ситуациях.'),ui.link(user.scenarioAnswers?'Изменить ответы недели':'Пройти «Неделю вместе» · по желанию','#/week/1','btn soft small'));wrap.append(stage);
    const layout=ui.el('div','results-layout'),filters=ui.el('aside','panel filterbox');filters.append(ui.el('h2','','Условия подбора'));
    for(const [title,text]of [[cityName(user.cityId),districtNames(user)],['Возраст '+user.preferredAgeMin+'–'+user.preferredAgeMax+' лет','Возраст и пол проверяются взаимно'],[user.preferredSex==='any'?'Пол не имеет значения':user.preferredSex==='male'?'Мужчину':'Женщину',budget(user)],[answer('housingFormat',user.housingFormat),answer('moveInTiming',user.moveInTiming)]]){const row=ui.el('div','filterrow');row.append(ui.el('b','',title),ui.el('span','',text));filters.append(row);}
    filters.append(ui.link('Изменить фильтры','#/form/housing','btn soft wide small'),ui.link('Избранное · '+state.favorites.length,'#/favorites','btn ghost wide small'),ui.link('Сравнение · '+state.compareIds.length+' из 3','#/compare','btn ghost wide small'),ui.el('p','notice','Индекс — сходство ответов, не вероятность успешного проживания. Низкий индекс не скрывает допущенную анкету.'));
    const cards=ui.el('section','cards-list');cards.setAttribute('aria-label','Подходящие кандидаты');
    const searchForm=ui.el('form','catalog-search'),label=ui.el('label','field');label.append(ui.el('span','label','Поиск по имени или району'));const input=ui.el('input','input');input.type='search';input.id='candidate-search';input.value=state.query;label.append(input);const submit=ui.el('button','btn ghost small','Найти');submit.type='submit';searchForm.append(label,submit);searchForm.addEventListener('submit',event=>{event.preventDefault();state.query=input.value.trim();state.visibleCount=5;state.excludedCount=20;refreshAt('candidate-search');});cards.append(searchForm);
    const query=state.query.toLocaleLowerCase('ru-RU').replace(/ё/g,'е'),includes=entry=>(entry.profile.displayName+' '+districtNames(entry.profile)).toLocaleLowerCase('ru-RU').replace(/ё/g,'е').includes(query);
    const entries=selection.eligible.filter(includes),excludedEntries=selection.excluded.filter(includes);
    const diagnostic=diagnose(selection,user,query?entries.length:null);
    if(!selection.eligible.length)cards.append(noMatches(ui,diagnostic));
    else if(!entries.length){const searchEmpty=ui.el('section','notice search-empty');searchEmpty.append(ui.el('h2','','По этому запросу никого не нашли'),ui.el('p','','Подходящие по обязательным условиям анкеты есть'+(diagnostic?' — '+diagnostic.eligibleCount:'')+'. Измени или очисти текстовый поиск.'),ui.button('Очистить поиск',()=>{state.query='';state.visibleCount=5;state.excludedCount=20;refreshAt('candidate-search');},'btn ghost small'));cards.append(searchEmpty);}
    else{cards.append(ui.el('h2','catalog-label','Топ подходящих'));entries.slice(0,5).forEach(entry=>cards.append(card(ui,entry,'matches')));
      if(entries.length>5){if(state.visibleCount===5){const more=ui.button('Показать остальных ('+(entries.length-5)+') ↓',()=>{state.visibleCount=25;refreshAt('more-candidates');},'btn ghost wide');more.id='more-candidates';cards.append(more);}else{
        const start=state.visibleCount-20;cards.append(ui.el('h2','catalog-label','Остальные подходящие'),ui.el('p','hint','Показаны '+(start+1)+'–'+Math.min(start+20,entries.length)+' из '+entries.length));entries.slice(start,start+20).forEach(entry=>cards.append(card(ui,entry,'matches')));
        const controls=ui.el('div','pagination');controls.id='more-candidates';controls.tabIndex=-1;if(start>5)controls.append(ui.button('← Предыдущие',()=>{state.visibleCount-=20;refreshAt('more-candidates');},'btn ghost small'));if(state.visibleCount<entries.length)controls.append(ui.button('Следующие →',()=>{state.visibleCount+=20;refreshAt('more-candidates');},'btn ghost small'));cards.append(controls);
      }}
    }
    const excluded=ui.el('details','accordion excluded-results');excluded.open=!!state.excludedOpen;excluded.addEventListener('toggle',()=>{state.excludedOpen=excluded.open;});excluded.append(ui.el('summary','','Не подходят по обязательным условиям: '+excludedEntries.length));const body=ui.el('div','accordion-body');const offset=state.excludedCount-20;
    excludedEntries.slice(offset,offset+20).forEach(({profile,result})=>{const item=ui.el('article','excluded-card');item.append(ui.el('h3','',profile.displayName+', '+profile.age),ui.el('p','meta-line',cityName(profile.cityId)+' · '+districtNames(profile)),ui.list(result.blockers,'blocker-list'));body.append(item);});
    const controls=ui.el('div','pagination');controls.id='excluded-pagination';controls.tabIndex=-1;controls.append(ui.el('p','hint',excludedEntries.length?'Показаны '+(offset+1)+'–'+Math.min(offset+20,excludedEntries.length)+' из '+excludedEntries.length:'Исключённых анкет по этому поиску нет.'));
    if(offset)controls.append(ui.button('← Предыдущие исключённые',()=>{state.excludedCount-=20;state.excludedOpen=true;refreshAt('excluded-pagination');},'btn ghost small'));if(state.excludedCount<excludedEntries.length)controls.append(ui.button('Следующие исключённые →',()=>{state.excludedCount+=20;state.excludedOpen=true;refreshAt('excluded-pagination');},'btn ghost small'));body.append(controls);excluded.append(body);cards.append(excluded,ui.el('p','tagline','Все кандидаты вымышлены. Реальных сообщений и обмена контактами нет.'));layout.append(filters,cards);wrap.append(layout);container.append(wrap);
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
    const banner=ui.el('section','summary-banner');banner.append(ui.el('span','check','✓'),ui.el('h2','',summary.headline));content.append(banner);
    const person=ui.el('div','panel profile-heading');const meta=ui.el('div','');meta.append(ui.el('h2','',profile.displayName+', '+profile.age),ui.el('p','meta-line',cityName(profile.cityId)+' · '+districtNames(profile)),ui.el('p','meta-line',budget(profile)));
    const score=ui.el('div','big-score');score.append(ui.el('span','',scoreTitle(summary)),ui.el('b','',summary.score+'%'));person.append(avatar(ui,profile),meta,score);content.append(person,ui.el('p','meta-line',(profile.sex==='male'?'Мужской':'Женский')+' · '+answer('housingFormat',profile.housingFormat)+' '+answer('moveInTiming',profile.moveInTiming)),ui.el('p','meta-line','Общий бюджет: '+money.format(result.commonBudget.min)+'–'+money.format(result.commonBudget.max)+' ₽ / мес. на человека'));
    const weekTitle=ui.el('h2','','Семь историй «Недели вместе»');
    weekTitle.id='week-analysis-title';
    weekTitle.tabIndex=-1;
    if(summary.stage==='full'){
      content.append(weekOverview(ui,summary,weekTitle));
    }else{
      const invitation=ui.el('section','panel detail-section week-result-overview');
      invitation.append(ui.el('p','score-explanation',scoreExplanation(summary)),
        ui.link('Открыть «Неделю вместе»','#/week/1','btn soft small'));
      content.append(invitation);
    }
    const columns=ui.el('div','details-grid');columns.append(categories(ui,summary.categoryScores));const facts=ui.el('div','panel detail-section');facts.append(ui.el('h3','','Что важно знать'),ui.el('h4','','В чём вы совпадаете'),ui.list(summary.matches.length?summary.matches:['Полных совпадений в кратком отчёте нет.']),ui.el('h4','','В чём вы различаетесь'),ui.list(summary.differences.length?summary.differences:['Различий в кратком отчёте нет.']));columns.append(facts);content.append(columns);
    if(details.priorityWarnings.length){const warnings=reportList(ui,'Особенно важно обсудить',details.priorityWarnings.map(item=>warningText(item,profile)));warnings.classList.add('report-important');content.append(warnings);}
    const questions=reportList(ui,'Вопросы для первого разговора',summary.questions);copyButton(ui,questions,summary.questions,'Вопросы для обсуждения');content.append(questions);
    if(summary.stage==='full')content.append(weekAnalysis(ui,details,weekTitle));
    const accordion=ui.el('details','accordion');accordion.append(ui.el('summary','','Как рассчитывается совместимость'));const boundariesAccordion=ui.el('details','accordion');boundariesAccordion.append(ui.el('summary','','Различия предпочтений и рекомендации'));const body=ui.el('div','accordion-body');
    body.append(ui.el('h3','','Что учитывает результат'),ui.el('p','','Предварительная оценка основана на бытовых привычках. В итоговой оценке 80% веса приходится на привычки, 20% — на решения семи ситуаций. Модель сравнивает указанные в анкете ответы.'));
    const habits=ui.el('section','detail-section');habits.append(ui.el('h3','','Повседневные привычки'));
    for(const row of details.habitsBreakdown){const question=window.RoomMatchQuestions[row.field],item=ui.el('article','habit-detail');item.append(ui.el('h4','',question.label));for(const [label,value] of [['Ты',row.userValue],['Кандидат',row.candidateValue]])item.append(ui.el('p','',label+': '+question.options.find(option=>option.value===value).label));item.append(ui.el('p','hint','Сравниваем именно выбранные ответы, а не оцениваем характер человека.'));habits.append(item);}body.append(habits);
    if(details.preferenceDifferences.length){const differences=ui.el('section','detail-section');differences.append(ui.el('h3','','Предпочтения по курению и питомцам'),ui.el('p','hint','Это сравнение допусков. Из него нельзя делать вывод, курит ли человек или есть ли у него животное.'));for(const row of details.preferenceDifferences){const q=window.RoomMatchQuestions[row.field];differences.append(ui.el('h4','',q.label),ui.el('p','','Ты: '+q.options.find(o=>o.value===row.userValue).label),ui.el('p','','Кандидат: '+q.options.find(o=>o.value===row.candidateValue).label));}boundariesAccordion.append(differences);}
    boundariesAccordion.append(reportList(ui,'Рекомендации для разговора',details.recommendations));accordion.append(body);content.append(accordion,boundariesAccordion);
    const agreements=ui.el('details','accordion');agreements.append(ui.el('summary','','Предложения к совместным договорённостям'),reportList(ui,'Черновик для обсуждения',details.agreementsDraft));agreements.append(ui.el('p','hint','Это предложения для обсуждения, а не уже принятые обязательства.'));copyButton(ui,agreements,details.agreementsDraft,'Предложения к совместным договорённостям');agreements.append(ui.link('Редактировать черновик','#/agreements/'+id,'btn soft small'));content.append(agreements);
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
    for(const id of app().state.favorites.slice(Math.max(0,app().state.favoriteCount-20),app().state.favoriteCount)){const profile=window.RoomMatchData.find(item=>item.id===id);if(!profile)continue;const entry=selection?[...selection.eligible,...selection.excluded].find(item=>item.profile.id===id):null;list.append(card(ui,entry||{profile,result:null},'favorites'));}
    if(!app().state.favorites.length)list.append(empty(ui,'Пока никого нет в избранном','Сохраняй вымышленные анкеты сердечком в подборе.'));
    const paging=ui.el('div','pagination');if(app().state.favoriteCount>20)paging.append(ui.button('← Предыдущие',()=>{app().state.favoriteCount-=20;app().render();},'btn ghost'));if(app().state.favoriteCount<app().state.favorites.length)paging.append(ui.button('Следующие →',()=>{app().state.favoriteCount+=20;app().render();},'btn ghost'));wrap.append(paging);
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
    const content=ui.el('div','');const information=ui.el('section','panel settings-card');information.append(ui.el('h2','',draft.displayName||'Анкета ещё не заполнена'),ui.el('p','',valid?(draft.scenarioAnswers?'Анкета и семь дней заполнены. Доступна итоговая совместимость с учётом недели.':'Анкета заполнена. Доступна предварительная совместимость без квеста.'):'Анкета ещё не завершена. Заполни обязательные поля четырёх шагов.'),ui.el('p','','Город: '+cityName(draft.cityId)));if(Number.isFinite(draft.budgetMin)&&Number.isFinite(draft.budgetMax))information.append(ui.el('p','',budget(draft)));
    const actions=ui.el('div','report-actions');actions.append(ui.link('Изменить анкету','#/form/about'),ui.link('Показать кандидатов','#/matches','btn ghost'),ui.link('Вернуться к семи дням','#/week/1','btn ghost'));information.append(actions,ui.el('p','hint','Сохранение добровольно. Сохраняется только проверенная анкета, без описания, контактов и результатов.'),ui.button('Сохранить анкету на устройстве',()=>app().saveProfile(),'btn soft'));content.append(information);
    const saved=ui.el('section','panel settings-card');saved.append(ui.el('h2','','Избранное'),ui.el('p','','Сохранено анкет: '+app().state.favorites.length),ui.link('Открыть избранное','#/favorites','btn ghost'));content.append(saved);
    const data=ui.el('section','panel settings-card');data.append(ui.el('h2','','Управление данными'),ui.el('p','','Удаление анкеты сбрасывает текущие ответы, описание, контакты, результаты и демо-заявки. Можно отдельно сохранить избранное или очистить оба текущих ключа RoomMatch. Исторические ключи браузера не затрагиваются.'));
    if(pendingDelete!==null){const confirmation=ui.el('div','notice');confirmation.setAttribute('role','group');confirmation.append(ui.el('h3','',pendingDelete?'Очистить анкету и избранное?':'Удалить анкету, сохранив избранное?'),ui.button('Подтвердить удаление',()=>{if(app().removeData(pendingDelete)){pendingDelete=null;app().render(false);}},'btn primary'),ui.button('Отмена',()=>{pendingDelete=null;app().render(false);document.getElementById('delete-profile')?.focus();},'btn ghost'));data.append(confirmation);
    }else{const remove=ui.button('Удалить анкету',()=>{pendingDelete=false;app().render(false);document.querySelector('.settings-card [role="group"] button')?.focus();},'btn ghost');remove.id='delete-profile';data.append(remove,ui.button('Очистить анкету и избранное',()=>{pendingDelete=true;app().render(false);document.querySelector('.settings-card [role="group"] button')?.focus();},'btn ghost'));}
    content.append(data);layout.append(nav,content);wrap.append(layout);container.append(wrap);
  }
  function compare(container,ui){
    const state=app().state,wrap=ui.el('div','container');wrap.append(heading(ui,'Сравнение кандидатов','От двух до трёх анкет рядом','Сопоставь условия, бытовые ответы и вопросы для разговора. Все показатели взяты из готовых отчётов.'));
    const chosen=state.compareIds.map(id=>state.selection.eligible.find(entry=>entry.profile.id===id)).filter(Boolean);
    // Неактуальные ID не занимают место в сравнении и не дают пустые колонки.
    state.compareIds=chosen.map(entry=>entry.profile.id);
    if(chosen.length<2){
      const panel=ui.el('section','panel info-card comparison-empty');
      const prompt=ui.el('h2','',chosen.length?'Выберите ещё одного кандидата для сравнения':'Выберите кандидатов для сравнения');
      prompt.id='comparison-prompt';prompt.tabIndex=-1;
      panel.append(prompt,ui.el('p','','Добавьте двух или трёх кандидатов, чтобы сравнить их привычки и условия проживания'));
      if(chosen.length){
        const profile=chosen[0].profile,remove=compareButton(ui,profile);remove.textContent='Убрать из сравнения';
        panel.append(ui.el('h3','',profile.displayName+', '+profile.age),ui.el('p','meta-line',cityName(profile.cityId)),remove);
      }
      panel.append(ui.link('Перейти к кандидатам','#/matches','btn primary'));
      wrap.append(panel);container.append(wrap);return;
    }
    const grid=ui.el('div','compare-grid');
    chosen.forEach(({profile,result})=>{
      const summary=window.RoomMatchReport.buildSummary(state.user,profile,result),panel=ui.el('section','panel detail-section');
      panel.append(ui.el('h2','',profile.displayName+', '+profile.age),ui.el('p','meta-line',(profile.sex==='male'?'Мужской':'Женский')+' · '+cityName(profile.cityId)),ui.el('p','meta-line',districtNames(profile)),ui.el('p','meta-line',budget(profile)),ui.el('p','meta-line',answer('housingFormat',profile.housingFormat)+' '+answer('moveInTiming',profile.moveInTiming)),ui.el('p','score-lead',summary.headline),ui.el('h3','comparison-score',scoreTitle(summary)+' — '+summary.score+'%'),categories(ui,summary.categoryScores),reportList(ui,'Сильные стороны',summary.matches),reportList(ui,'Важные различия',summary.differences));
      if(summary.priorityWarnings.length){const warnings=reportList(ui,'Особенно важно обсудить',summary.priorityWarnings.map(item=>warningText(item,profile)));warnings.classList.add('report-important');panel.append(warnings);}
      panel.append(reportList(ui,'Вопросы для обсуждения',summary.questions),ui.link('Подробный отчёт','#/candidate/'+profile.id,'btn primary small'),compareButton(ui,profile));grid.append(panel);
    });
    wrap.append(grid,ui.link('← К кандидатам','#/matches','btn ghost'));container.append(wrap);
  }

  function agreements(container,ui,route){
    const id=route.split('/')[1],state=app().state,entry=state.selection.eligible.find(item=>item.profile.id===id);if(!entry){unavailable(container,ui,'Черновик доступен только для подходящего кандидата.');return;}
    const details=window.RoomMatchReport.buildDetails(state.user,entry.profile,entry.result);if(!state.agreements.has(id))state.agreements.set(id,{lines:[...details.agreementsDraft],discuss:details.agreementsDraft.map(()=>false),stale:false});const savedDraft=state.agreements.get(id),lines=savedDraft.lines,wrap=ui.el('div','container info-wrap');wrap.append(heading(ui,'Наши будущие договорённости','Черновик для обсуждения · '+entry.profile.displayName,'Это предложения, а не согласованные правила или юридический договор. Правки остаются только в памяти вкладки. При изменении анкеты прежний черновик будет отмечен как неактуальный.'));const panel=ui.el('section','panel info-card');if(savedDraft.stale)panel.append(ui.el('p','notice app-warning','Анкета изменилась. Этот черновик относится к прежнему сравнению; проверь его перед обсуждением.'),ui.button('Заменить черновик актуальными предложениями',()=>{state.agreements.delete(id);app().render(false);},'btn ghost'));
    lines.forEach((line,index)=>{const row=ui.el('section','agreement-item'),label=ui.el('label','field');label.append(ui.el('span','label','Предложение '+(index+1)));const text=ui.el('textarea','textarea');text.value=line;text.maxLength=2000;text.addEventListener('input',()=>{lines[index]=text.value;});label.append(text);const discussLabel=ui.el('label','draft-checkbox');const discuss=ui.el('input','');discuss.type='checkbox';discuss.id='discuss-'+index;discuss.checked=!!savedDraft.discuss[index];discuss.addEventListener('change',()=>{savedDraft.discuss[index]=discuss.checked;});discussLabel.append(discuss,ui.el('span','','Обсудить отдельно · предложение '+(index+1)));row.append(label,discussLabel);panel.append(row);});
    const status=ui.el('p','copy-status');status.setAttribute('role','status');const manual=ui.el('label','field');manual.hidden=true;manual.append(ui.el('span','label','Текст для ручного копирования'));const text=ui.el('textarea','textarea');text.readOnly=true;manual.append(text);panel.append(ui.button('Скопировать договорённости',async()=>{text.value=lines.map((line,index)=>(savedDraft.discuss[index]?'[Обсудить отдельно] ':'')+line).join('\n\n');try{if(!window.navigator?.clipboard?.writeText)throw new Error();await window.navigator.clipboard.writeText(text.value);status.textContent='Договорённости скопированы.';}catch{manual.hidden=false;status.textContent='Автоматическое копирование недоступно. Выдели и скопируй текст вручную.';text.focus();text.select();}},'btn soft'),status,manual,ui.link('← К отчёту','#/candidate/'+id,'btn ghost'),ui.link('Демо-заявка','#/request/'+id,'btn primary'));wrap.append(panel);container.append(wrap);
  }
  window.RoomMatchPages=window.RoomMatchPages||{};
  for(const [name,render]of Object.entries({matches,candidate,favorites,request,profile,compare,agreements}))window.RoomMatchPages[name]={render};
})();

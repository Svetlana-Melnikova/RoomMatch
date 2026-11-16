/* Анкета, квест и результаты готового модуля подбора. */
(() => {
  'use strict';

  const stages = [
    { id: 'profile', label: 'ЗНАКОМСТВО' },
    { id: 'priorities', label: 'БЫТОВЫЕ ПРИОРИТЕТЫ' },
    { id: 'quest', label: 'НЕДЕЛЯ ВМЕСТЕ' },
    { id: 'candidates', label: 'ПОДХОДЯЩИЕ СОСЕДИ' },
    { id: 'report', label: 'ОТЧЁТ О СОВМЕСТИМОСТИ' }
  ];
  const form = document.getElementById('profile-form');
  const fields = ['displayName', 'district', 'budgetMin', 'budgetMax',
    'sleepSchedule', 'cleanliness', 'noise', 'guests'];
  const screens = stages.map(stage => document.getElementById(stage.id));
  const links = [...document.querySelectorAll('[data-step]')];
  const checkboxes = [...document.querySelectorAll('input[name="priorities"]')];
  const summary = document.getElementById('profile-errors');
  const status = document.getElementById('app-status');
  const backButton = document.getElementById('back-button');
  const nextButton = document.getElementById('next-button');
  const progress = document.querySelector('[role="progressbar"]');
  let currentStage = 0;
  let attempted = false;
  const completedStages = new Set();
  const restoredActions = document.getElementById('restored-actions');

  const scenarioIds = ['nightNoise', 'dishes', 'unexpectedGuests', 'sharedFood'];
  const metadata = window.RoomMatchScenarios;
  const scenarios = scenarioIds.map(id => Array.isArray(metadata) && metadata.find(item => item.id === id));
  const questReady = scenarios.every(scenario => scenario &&
    Array.isArray(scenario.boundaryOptions) && Array.isArray(scenario.resolutionOptions));
  const questControls = {};
  const questPanels = [];
  const questSummary = document.getElementById('quest-errors');
  const completion = document.getElementById('quest-complete');
  const questAttempted = new Set();
  let currentSituation = 0;

  let selection = null;
  let selectionSnapshot = null;
  let selectedCandidate = null;
  let selectedButton = null;
  const districts = { north: 'Север', center: 'Центр', south: 'Юг', east: 'Восток', west: 'Запад' };
  const habitTitles = { sleepSchedule: 'Режим сна', cleanliness: 'Чистота', noise: 'Шум', guests: 'Гости' };
  const candidateList = document.getElementById('candidate-list');
  const excludedList = document.getElementById('excluded-list');
  const resultsError = document.getElementById('results-error');
  const numberFormat = new Intl.NumberFormat('ru-RU');

  const storageKey = 'roommatch.profile.v2';
  const storageStatus = document.getElementById('storage-status');
  const clearButton = document.getElementById('clear-profile');
  const clearConfirmation = document.getElementById('clear-confirmation');
  let savedSnapshot = null;
  let storageWarning = false;

  function storageMessage(message, warning = false) {
    storageStatus.textContent = message;
    storageStatus.classList.toggle('storage-warning', warning);
    storageWarning = warning;
  }

  function saveProfile(profile) {
    try {
      if (profile.id !== 'user-local' || !window.RoomMatchMatching.validateProfile(profile).valid) return;
      const snapshot = JSON.stringify(profile);
      if (snapshot === savedSnapshot && !storageWarning) {
        storageMessage('Завершённая анкета сохранена в этом браузере.');
        return;
      }
      window.localStorage.setItem(storageKey, snapshot);
      savedSnapshot = snapshot;
      storageMessage('Завершённая анкета сохранена в этом браузере.');
    } catch {
      storageMessage('Анкета не сохранена в браузере. Можно продолжить работу в этой вкладке; после обновления изменения могут потеряться.', true);
    }
  }

  function restoreProfile() {
    let serialized;
    try { serialized = window.localStorage.getItem(storageKey); }
    catch {
      storageMessage('Хранилище браузера недоступно. Можно продолжить в этой вкладке; сохранение после обновления не гарантируется.', true);
      return false;
    }
    if (serialized === null) return false;
    let profile;
    try {
      profile = JSON.parse(serialized);
      if (!questReady || !window.RoomMatchMatching ||
          !window.RoomMatchMatching.validateProfile(profile).valid || profile.id !== 'user-local') {
        throw new Error('Invalid stored profile');
      }
    } catch {
      storageMessage('Сохранённую анкету не удалось восстановить: данные повреждены или устарели. Заполните её заново или очистите анкету.', true);
      return false;
    }
    fields.forEach(field => { form.elements.namedItem(field).value = String(profile[field]); });
    checkboxes.forEach(control => { control.checked = profile.priorities.includes(control.value); });
    for (const scenario of scenarios) {
      for (const kind of ['boundary', 'resolution']) {
        questControls[scenario.id][kind].forEach(control => {
          control.checked = control.value === String(profile.scenarioAnswers[scenario.id][kind]);
          control.closest('label').classList.toggle('is-selected', control.checked);
        });
      }
    }
    updatePriorities();
    savedSnapshot = JSON.stringify(readDraft());
    [0, 1, 2].forEach(index => completedStages.add(index));
    restoredActions.hidden = false;
    storageMessage('Анкета восстановлена в этом браузере. Все ответы доступны для редактирования; подбор можно открыть заново.');
    return true;
  }

  function noteUnsavedChanges() {
    if (savedSnapshot && !storageWarning) {
      if (JSON.stringify(readDraft()) === savedSnapshot) storageMessage('Анкета соответствует сохранённой версии в этом браузере.');
      else storageMessage('Изменения пока только в этой вкладке. Завершите анкету для сохранения; после обновления вернётся последняя сохранённая версия.');
    }
  }

  function closeClearConfirmation(moveFocus = true) {
    clearConfirmation.hidden = true;
    clearButton.setAttribute('aria-expanded', 'false');
    if (moveFocus) clearButton.focus();
  }

  function resetProfile() {
    fields.forEach(field => { form.elements.namedItem(field).value = ''; });
    checkboxes.forEach(control => { control.checked = false; });
    for (const scenario of scenarios.filter(scenario => scenario && questControls[scenario.id])) {
      for (const kind of ['boundary', 'resolution']) {
        questControls[scenario.id][kind].forEach(control => {
          control.checked = false;
          control.removeAttribute('aria-invalid');
          control.closest('label').classList.toggle('is-selected', false);
        });
        const error = document.getElementById(`quest-error-${scenario.id}-${kind}`);
        error.textContent = '';
        error.hidden = true;
      }
    }
    currentSituation = 0;
    questPanels.forEach((panel, index) => { panel.hidden = index !== 0; });
    document.getElementById('quest-count').textContent = 'Ситуация 1 из 4';
    questAttempted.clear();
    questSummary.replaceChildren();
    questSummary.hidden = true;
    document.getElementById('priority-error').textContent = '';
    attempted = false;
    completedStages.clear();
    restoredActions.hidden = true;
    savedSnapshot = null;
    resultsScroll = 0;
    renderErrors({});
    updatePriorities();
    clearResults();
    completion.hidden = true;
    status.textContent = '';
    document.getElementById('excluded-section').open = false;
    closeClearConfirmation(false);
    navigate(0);
  }

  clearButton.addEventListener('click', () => {
    clearConfirmation.hidden = false;
    clearButton.setAttribute('aria-expanded', 'true');
    document.getElementById('cancel-clear').focus();
  });
  document.getElementById('cancel-clear').addEventListener('click', () => closeClearConfirmation());
  clearConfirmation.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeClearConfirmation();
  });
  document.getElementById('confirm-clear').addEventListener('click', () => {
    try { window.localStorage.removeItem(storageKey); }
    catch {
      storageMessage('Не удалось удалить сохранённую анкету. Текущие ответы оставлены; после обновления сохранённая версия может восстановиться. Можно повторить удаление.', true);
      closeClearConfirmation();
      return;
    }
    resetProfile();
    storageMessage('Анкета удалена. Можно начать заново.');
  });

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function budgetText(profile) {
    return `${numberFormat.format(profile.budgetMin)}–${numberFormat.format(profile.budgetMax)} ₽/месяц на человека`;
  }

  function clearResults() {
    selection = null;
    selectionSnapshot = null;
    selectedCandidate = null;
    selectedButton = null;
    candidateList.replaceChildren();
    excludedList.replaceChildren();
    clearReport();
    document.getElementById('results-count').textContent = '';
    document.getElementById('results-profile').textContent = '';
    for (const id of ['results-empty', 'excluded-section', 'excluded-none', 'results-error']) {
      document.getElementById(id).hidden = true;
    }
  }

  function invalidateResults(fromStage = 0) {
    for (const index of [...completedStages]) {
      if (index >= fromStage) completedStages.delete(index);
    }
    restoredActions.hidden = true;
    noteUnsavedChanges();
    const hadResults = selection !== null;
    clearResults();
    completion.hidden = true;
    if (hadResults) status.textContent = 'Ответы изменены. При следующем показе подбор будет выполнен заново.';
    updateSteps();
  }

  function textList(items, className) {
    const list = element('ul', className);
    items.forEach(text => list.append(element('li', '', text)));
    return list;
  }

  function renderResults(user) {
    const priorities = user.priorities.length ? user.priorities.map(field => habitTitles[field]).join(', ') : 'не выбраны';
    document.getElementById('results-profile').textContent =
      `${user.displayName} · ${districts[user.district]} · ${budgetText(user)}. Приоритеты: ${priorities}.`;
    document.getElementById('results-count').textContent = `Подходят по району и бюджету: ${selection.eligible.length}`;
    selection.eligible.forEach(entry => {
      const { profile, result } = entry;
      const card = element('article', 'glass-panel candidate-card');
      card.append(element('span', 'eyebrow', 'ВЫМЫШЛЕННЫЙ ПРОФИЛЬ'),
        element('h3', '', profile.displayName), element('p', 'candidate-location', districts[profile.district]),
        element('p', 'candidate-budget', budgetText(profile)));
      const scores = element('div', 'candidate-scores');
      scores.append(element('p', 'main-score', `S · ${result.score} из 100`),
        element('p', 'sub-score', `B · Привычки ${result.habitScore}/100`),
        element('p', 'sub-score', `Q · Ситуации ${result.scenarioScore}/100`));
      const category = result.score >= 80 ? 'Много совпадений' :
        result.score >= 50 ? 'Есть темы для обсуждения' : 'Много различий';
      card.append(scores, element('span', 'neutral-tag', category));
      if (result.matches.length) card.append(textList(result.matches.slice(0, 2), 'candidate-matches'));
      else card.append(element('p', 'form-hint', 'Полных совпадений в ответах нет'));
      if (result.priorityWarnings.length) {
        const warnings = element('div', 'candidate-warnings');
        warnings.append(element('strong', '', 'Есть различия по важным условиям'),
          textList(result.priorityWarnings, ''));
        card.append(warnings);
      }
      const button = element('button', 'button button-primary', 'Подробнее');
      button.type = 'button';
      button.setAttribute('aria-label', `Подробнее: ${profile.displayName}`);
      button.addEventListener('click', () => {
        completedStages.add(3);
        selectedCandidate = entry;
        selectedButton = button;
        resultsScroll = window.scrollY;
        navigate(4);
      });
      card.append(button);
      candidateList.append(card);
    });
    const empty = document.getElementById('results-empty');
    empty.hidden = selection.eligible.length !== 0;
    if (!empty.hidden) {
      const noData = window.RoomMatchData.length === 0;
      document.getElementById('empty-title').textContent = noData ? 'Демонстрационные анкеты пока не добавлены' : 'По этим условиям кандидатов нет';
      document.getElementById('empty-description').textContent = noData ? 'Сейчас сравнение недоступно. Вы можете вернуться к редактированию анкеты.' :
        'В демонстрационном наборе нет анкет с тем же районом и пересекающимся бюджетом. Проверьте район и диапазон бюджета.';
      document.getElementById('edit-budget').hidden = noData;
    }
    document.getElementById('excluded-section').hidden = selection.excluded.length === 0;
    document.getElementById('excluded-count').textContent = `Не подходят по району или бюджету: ${selection.excluded.length}`;
    document.getElementById('excluded-none').hidden = !window.RoomMatchData.length || selection.excluded.length !== 0;
    selection.excluded.forEach(({ profile, result }) => {
      const card = element('article', 'excluded-card');
      card.append(element('h3', '', profile.displayName),
        element('p', 'candidate-budget', `${districts[profile.district]} · ${budgetText(profile)}`),
        textList(result.blockers, 'blocker-list'));
      excludedList.append(card);
    });
  }

  function openResults(index, moveFocus) {
    if (!validateFullProfile(moveFocus)) { clearResults(); return; }
    [0, 1, 2].forEach(stage => completedStages.add(stage));
    const user = readDraft();
    saveProfile(user);
    const snapshot = JSON.stringify(user);
    try {
      if (!selection || snapshot !== selectionSnapshot) {
        clearResults();
        selection = window.RoomMatchMatching.evaluateCandidates(user, window.RoomMatchData);
        selectionSnapshot = snapshot;
        renderResults(user);
      }
      if (index === 4 && selectedCandidate && selection.eligible.includes(selectedCandidate)) {
        renderReport(selectedCandidate);
      } else index = 3;
      window.history.replaceState(null, '', `#${stages[index].id}`);
      showStage(index, moveFocus);
      if (index === 3 && selectedButton && moveFocus) {
        selectedButton.focus({ preventScroll: true });
        window.scrollTo(0, resultsScroll);
      }
    } catch {
      clearResults();
      window.history.replaceState(null, '', '#candidates');
      showStage(3, false);
      resultsError.hidden = false;
      if (moveFocus) resultsError.focus();
    }
  }

  let resultsScroll = 0;
  let reportRevision = 0;
  const reportContent = document.getElementById('report-content');
  const reportError = document.getElementById('report-error');
  const habitLabels = {
    sleepSchedule: { early: 'Ранний', flexible: 'Гибкий', late: 'Поздний' },
    cleanliness: { relaxed: 'Спокойное отношение', regular: 'Регулярная уборка', strict: 'Очень важна чистота' },
    noise: { quiet: 'Тишина', moderate: 'Умеренный шум', lively: 'Оживлённо' },
    guests: { rare: 'Редко', sometimes: 'Иногда', often: 'Часто' }
  };
  const factorLabels = { 1: 'Полное', 0.5: 'Частичное', 0: 'Нет совпадения' };
  const agreementNote = 'Это предложения для совместного обсуждения. Они ещё не согласованы и не являются юридическим договором.';

  function clearReport() {
    reportRevision += 1;
    reportContent.replaceChildren();
    reportContent.hidden = true;
    reportError.hidden = true;
    document.getElementById('report-title').textContent = 'Карта совместного быта';
  }

  function reportSection(title, className = '') {
    const section = element('section', `glass-panel report-block ${className}`);
    section.append(element('h3', '', title));
    return section;
  }

  function reportList(title, items, emptyText, className = '') {
    const section = reportSection(title, className);
    section.append(items.length ? textList(items, 'report-list') : element('p', 'report-empty', emptyText));
    reportContent.append(section);
    return section;
  }

  function answerLabel(scenario, key, value) {
    const option = scenario[key].find(option => option.value === value);
    if (!option || typeof option.label !== 'string') throw new Error('Missing answer label');
    return option.label;
  }

  function addCopy(section, items, title, isAgreement = false) {
    const revision = reportRevision;
    const copyText = [title, ...(isAgreement ? [agreementNote] : []), ...items.map((text, index) => `${index + 1}. ${text}`)].join('\n\n');
    const button = element('button', 'button button-primary', isAgreement ? 'Скопировать предложения' : 'Скопировать вопросы');
    button.type = 'button';
    const message = element('p', 'copy-status');
    message.setAttribute('role', 'status');
    const manual = element('div', 'manual-copy');
    manual.hidden = true;
    const label = element('label', '', 'Текст для ручного копирования');
    const textarea = element('textarea', 'copy-text');
    textarea.readOnly = true;
    textarea.value = copyText;
    textarea.rows = 8;
    label.append(textarea);
    const close = element('button', 'button button-back', 'Закрыть поле копирования');
    close.type = 'button';
    close.addEventListener('click', () => { manual.hidden = true; button.focus(); });
    manual.append(label, close);
    button.addEventListener('click', async () => {
      button.disabled = true;
      message.textContent = '';
      manual.hidden = true;
      try {
        if (!window.navigator.clipboard || typeof window.navigator.clipboard.writeText !== 'function') {
          throw new Error('Clipboard unavailable');
        }
        await window.navigator.clipboard.writeText(copyText);
        if (revision !== reportRevision || currentStage !== 4) return;
        message.textContent = isAgreement ? 'Предложения скопированы' : 'Вопросы скопированы';
      } catch {
        if (revision !== reportRevision || currentStage !== 4) return;
        message.textContent = 'Автоматическое копирование недоступно. Выделите и скопируйте текст вручную.';
        manual.hidden = false;
        textarea.focus();
        textarea.select();
      } finally { button.disabled = false; }
    });
    section.append(button, message, manual);
  }

  function renderReport(entry) {
    clearReport();
    const { profile, result } = entry;
    try {
      if (!result.eligible || result.candidateId !== profile.id ||
          ![result.score, result.habitScore, result.scenarioScore].every(Number.isFinite) ||
          !['matches', 'conflicts', 'priorityWarnings', 'discussionPoints', 'agreementsDraft'].every(key =>
            Array.isArray(result[key]) && result[key].every(text => typeof text === 'string')) ||
          !Array.isArray(result.habitsBreakdown) || result.habitsBreakdown.length !== 4 ||
          !Array.isArray(result.scenarioBreakdown) || result.scenarioBreakdown.length !== 4 ||
          result.discussionPoints.length === 0 || result.agreementsDraft.length < 2 || result.agreementsDraft.length > 4) {
        throw new Error('Incomplete report');
      }
      document.getElementById('report-title').textContent = `Карта совместного быта: ${profile.displayName}`;
      const overview = reportSection('Индекс совпадения ожиданий', 'report-overview');
      overview.append(element('span', 'eyebrow', 'ВЫМЫШЛЕННЫЙ ПРОФИЛЬ'),
        element('p', 'report-person', profile.displayName),
        element('p', 'candidate-budget', `${districts[profile.district]} · ${budgetText(profile)}`));
      const scores = element('div', 'report-scores');
      for (const [label, score] of [['S · Общий индекс', result.score], ['B · Привычки', result.habitScore], ['Q · Ситуации', result.scenarioScore]]) {
        const item = element('div', 'report-score');
        item.append(element('span', '', label), element('strong', '', `${score} из 100`));
        scores.append(item);
      }
      const category = result.score >= 80 ? 'Много совпадений' : result.score >= 50 ? 'Есть темы для обсуждения' : 'Много различий';
      overview.append(element('span', 'neutral-tag', category), scores, element('p', 'form-hint',
        'Индекс отражает заявленные ожидания по учебной модели и не гарантирует комфортное проживание. В итоговом S привычки имеют вес 70%, ситуации — 30%. Веса — гипотеза команды.'));
      reportContent.append(overview);
      reportList('Особенно важно обсудить', result.priorityWarnings,
        'Различий по отмеченным важным темам не выявлено.', result.priorityWarnings.length ? 'report-important' : '');
      reportList('В чём вы совпадаете', result.matches, 'Полных совпадений в ответах нет.');
      reportList('В чём вы различаетесь', result.conflicts, 'По выбранным ответам различий не выявлено.');

      const habits = reportSection('Повседневные привычки · B');
      result.habitsBreakdown.forEach((row, index) => {
        const field = Object.keys(habitTitles)[index];
        const labels = habitLabels[field];
        if (row.field !== field || !labels[row.userValue] || !labels[row.candidateValue] ||
            !Number.isFinite(row.earned) || !Number.isFinite(row.weight) || !factorLabels[row.factor]) throw new Error('Incomplete habit');
        const card = element('article', 'habit-detail');
        card.append(element('h4', '', habitTitles[field]));
        const values = element('dl', 'comparison-values');
        for (const [label, value] of [['Вы', labels[row.userValue]], ['Кандидат', labels[row.candidateValue]],
          ['Совпадение', factorLabels[row.factor]], ['Вклад в B', `${numberFormat.format(row.earned)} из ${numberFormat.format(row.weight)}`]]) {
          const pair = element('div', '');
          pair.append(element('dt', '', label), element('dd', '', value));
          values.append(pair);
        }
        card.append(values);
        habits.append(card);
      });
      reportContent.append(habits);

      const situations = reportSection('Ответы на ситуации · Q');
      result.scenarioBreakdown.forEach((row, index) => {
        const scenario = scenarios[index];
        if (row.id !== scenario.id || !Number.isFinite(row.score) || !factorLabels[row.boundaryFactor] ||
            ![1, 0.5].includes(row.resolutionFactor)) throw new Error('Incomplete situation');
        const card = element('article', 'scenario-detail');
        card.append(element('h4', '', scenario.title), element('p', 'situation-story', scenario.story));
        const answers = element('dl', 'comparison-values scenario-values');
        for (const [label, value] of [
          ['Ваша граница', answerLabel(scenario, 'boundaryOptions', row.userBoundary)],
          ['Граница кандидата', answerLabel(scenario, 'boundaryOptions', row.candidateBoundary)],
          ['Ваш способ обсуждения', answerLabel(scenario, 'resolutionOptions', row.userResolution)],
          ['Способ кандидата', answerLabel(scenario, 'resolutionOptions', row.candidateResolution)]]) {
          const pair = element('div', '');
          pair.append(element('dt', '', label), element('dd', '', value));
          answers.append(pair);
        }
        card.append(answers,
          element('p', 'scenario-factor', `Границы: ${row.boundaryFactor === 0 ? 'нет совпадения' : factorLabels[row.boundaryFactor].toLowerCase() + ' совпадение'}`),
          element('p', 'scenario-factor', row.resolutionFactor === 1 ? 'Способ обсуждения совпадает' : 'Выбраны разные способы обсуждения'),
          element('p', 'sub-score', `Оценка ситуации: ${numberFormat.format(row.score)} из 100`));
        situations.append(card);
      });
      reportContent.append(situations);
      const questions = reportList('Вопросы для обсуждения', result.discussionPoints, '');
      addCopy(questions, result.discussionPoints, 'Вопросы для обсуждения');
      const agreements = reportSection('Предложения к совместным договорённостям');
      agreements.append(element('p', 'form-hint', agreementNote), textList(result.agreementsDraft, 'report-list'));
      addCopy(agreements, result.agreementsDraft, 'Предложения к совместным договорённостям', true);
      reportContent.append(agreements);
      reportContent.hidden = false;
      completedStages.add(4);
    } catch {
      reportContent.replaceChildren();
      reportContent.hidden = true;
      reportError.hidden = false;
    }
  }

  function buildQuest() {
    if (!questReady) return;
    const container = document.getElementById('quest-situations');
    scenarios.forEach((scenario, index) => {
      const panel = document.createElement('article');
      panel.className = 'glass-panel situation-panel';
      panel.hidden = index !== currentSituation;
      const heading = document.createElement('h3');
      heading.id = `situation-${scenario.id}`;
      heading.tabIndex = -1;
      heading.textContent = scenario.title;
      const story = document.createElement('p');
      story.className = 'situation-story';
      story.textContent = scenario.story;
      panel.setAttribute('aria-labelledby', heading.id);
      panel.append(heading, story);
      questControls[scenario.id] = {};
      for (const kind of ['boundary', 'resolution']) {
        const fieldset = document.createElement('fieldset');
        fieldset.className = 'answer-group';
        const legend = document.createElement('legend');
        legend.textContent = kind === 'boundary' ? 'Какой вариант для вас приемлем?' :
          'Как вам комфортнее обсудить такое разногласие?';
        const error = document.createElement('p');
        error.id = `quest-error-${scenario.id}-${kind}`;
        error.className = 'field-error';
        error.hidden = true;
        fieldset.setAttribute('aria-describedby', error.id);
        fieldset.append(legend);
        questControls[scenario.id][kind] = [];
        const options = kind === 'boundary' ? scenario.boundaryOptions : scenario.resolutionOptions;
        options.forEach((option, optionIndex) => {
          const label = document.createElement('label');
          label.className = 'answer-option';
          const control = document.createElement('input');
          control.type = 'radio';
          control.name = `scenarioAnswers.${scenario.id}.${kind}`;
          control.id = `answer-${scenario.id}-${kind}-${optionIndex}`;
          control.value = String(option.value);
          control.required = true;
          control.setAttribute('aria-describedby', error.id);
          const text = document.createElement('span');
          text.textContent = option.label;
          control.addEventListener('change', () => {
            invalidateResults(2);
            questControls[scenario.id][kind].forEach(input => {
              input.closest('label').classList.toggle('is-selected', input.checked);
            });
            if (questAttempted.has(index)) {
              const result = validation();
              if (result) renderQuestErrors(result.errors);
            }
          });
          label.append(control, text);
          fieldset.append(label);
          questControls[scenario.id][kind].push(control);
        });
        fieldset.append(error);
        panel.append(fieldset);
      }
      container.append(panel);
      questPanels.push(panel);
    });
  }

  function renderQuestErrors(errors) {
    questSummary.replaceChildren();
    const scenario = scenarios[currentSituation];
    const messages = [];
    for (const kind of ['boundary', 'resolution']) {
      const message = errors[`scenarioAnswers.${scenario.id}.${kind}`];
      const error = document.getElementById(`quest-error-${scenario.id}-${kind}`);
      error.textContent = message || '';
      error.hidden = !message;
      questControls[scenario.id][kind].forEach(control => {
        if (message) control.setAttribute('aria-invalid', 'true');
        else control.removeAttribute('aria-invalid');
      });
      if (message) messages.push({ kind, message });
    }
    if (errors.scenarioAnswers) messages.push({ message: errors.scenarioAnswers });
    questSummary.hidden = messages.length === 0;
    if (!messages.length) return;
    const title = document.createElement('strong');
    title.textContent = 'Ответьте на оба вопроса, чтобы продолжить';
    const list = document.createElement('ul');
    messages.forEach(({ kind, message }) => {
      const item = document.createElement('li');
      if (kind) {
        const link = document.createElement('a');
        link.textContent = message;
        link.href = `#${questControls[scenario.id][kind][0].id}`;
        link.addEventListener('click', event => {
          event.preventDefault();
          questControls[scenario.id][kind][0].focus();
        });
        item.append(link);
      } else item.textContent = message;
      list.append(item);
    });
    questSummary.append(title, list);
  }

  function showSituation(index, moveFocus = true) {
    currentSituation = index;
    questPanels.forEach((panel, position) => { panel.hidden = position !== index; });
    document.getElementById('quest-count').textContent = `Ситуация ${index + 1} из 4`;
    const result = validation();
    if (questReady && result) renderQuestErrors(questAttempted.has(index) ? result.errors : {});
    document.getElementById('next-label').textContent = index === 3 ? 'Показать кандидатов' : 'Следующая ситуация';
    if (moveFocus && questReady) questPanels[index].querySelector('h3').focus();
  }

  function validateFullProfile(moveFocus = true) {
    const result = validation();
    if (!result) return false;
    if (result.valid) return true;
    completion.hidden = true;
    renderErrors(result.errors);
    if (fields.some(field => result.errors[field])) {
      showStage(0, false);
      window.history.replaceState(null, '', '#profile');
      if (moveFocus) summary.focus();
    } else if (result.errors.priorities) {
      showStage(1, moveFocus);
      window.history.replaceState(null, '', '#priorities');
      document.getElementById('priority-error').textContent = result.errors.priorities;
    } else {
      const index = scenarioIds.findIndex(id => ['boundary', 'resolution'].some(kind =>
        result.errors[`scenarioAnswers.${id}.${kind}`]));
      currentSituation = index < 0 ? currentSituation : index;
      questAttempted.add(currentSituation);
      showStage(2, false);
      window.history.replaceState(null, '', '#quest');
      renderQuestErrors(result.errors);
      if (moveFocus && !questSummary.hidden) questSummary.focus();
      if (result.errors.id || result.errors.profile) status.textContent = 'Не удалось проверить профиль: ' +
        (result.errors.id || result.errors.profile);
    }
    return false;
  }

  function advanceQuest() {
    if (!questReady) {
      status.textContent = 'Не удалось загрузить ситуации. Обновите страницу и проверьте подключение js/data.js.';
      return;
    }
    questAttempted.add(currentSituation);
    const result = validation();
    if (!result) return;
    renderQuestErrors(result.errors);
    if (!questSummary.hidden) { questSummary.focus(); return; }
    if (currentSituation < 3) showSituation(currentSituation + 1);
    else navigate(3);
  }

  // Сами контролы сохраняют незавершённый ввод при переключении секций.
  // Незаполненные ответы не подменяются допустимым нулём.
  function readDraft() {
    const draft = { id: 'user-local', priorities: selectedPriorities(), scenarioAnswers: {} };
    for (const field of fields) {
      const control = form.elements.namedItem(field);
      draft[field] = control.type === 'number' ? control.valueAsNumber : control.value;
    }
    for (const scenario of scenarios.filter(scenario => scenario && questControls[scenario.id])) {
      const answer = {};
      for (const kind of ['boundary', 'resolution']) {
        const selected = questControls[scenario.id][kind].find(control => control.checked);
        if (selected) answer[kind] = kind === 'boundary' ? Number(selected.value) : selected.value;
      }
      draft.scenarioAnswers[scenario.id] = answer;
    }
    return draft;
  }

  function selectedPriorities() {
    return checkboxes.filter(control => control.checked).map(control => control.value);
  }

  fields.forEach(field => {
    const control = form.elements.namedItem(field);
    control.id = `field-${field}`;
    control.required = true;
    const error = document.createElement('span');
    error.id = `error-${field}`;
    error.className = 'field-error';
    error.hidden = true;
    control.setAttribute('aria-describedby', error.id);
    control.closest('label').append(error);
  });

  function validation() {
    const api = window.RoomMatchMatching;
    if (!api || typeof api.validateProfile !== 'function') {
      status.textContent = 'Не удалось загрузить проверку анкеты. Обновите страницу и проверьте подключение js/matching.js.';
      return null;
    }
    try {
      const result = api.validateProfile(readDraft());
      if (!result || typeof result.valid !== 'boolean' || !result.errors || typeof result.errors !== 'object') {
        throw new Error('Invalid validation response');
      }
      status.textContent = '';
      return result;
    } catch {
      clearResults();
      for (const index of [...completedStages]) {
        if (index >= 2) completedStages.delete(index);
      }
      updateSteps();
      status.textContent = 'Не удалось проверить анкету из-за ошибки проверки. Ответы сохранены в этой вкладке. Повторите попытку; если ошибка повторяется, сообщите команде проекта.';
      return null;
    }
  }

  function renderErrors(errors) {
    summary.replaceChildren();
    const invalidFields = fields.filter(field => errors[field]);
    summary.hidden = invalidFields.length === 0;
    for (const field of fields) {
      const control = form.elements.namedItem(field);
      const error = document.getElementById(`error-${field}`);
      error.textContent = errors[field] || '';
      error.hidden = !errors[field];
      if (errors[field]) control.setAttribute('aria-invalid', 'true');
      else control.removeAttribute('aria-invalid');
    }
    if (!invalidFields.length) return;
    const title = document.createElement('strong');
    title.textContent = 'Проверьте выделенные поля';
    const list = document.createElement('ul');
    invalidFields.forEach(field => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = `#field-${field}`;
      link.textContent = errors[field];
      link.addEventListener('click', event => {
        event.preventDefault();
        form.elements.namedItem(field).focus();
      });
      item.append(link);
      list.append(item);
    });
    summary.append(title, list);
  }

  function validateForm(focusErrors = false) {
    const result = validation();
    if (!result) return false;
    // При переходе с анкеты проверяем только поля этого этапа.
    renderErrors(result.errors);
    const valid = !fields.some(field => result.errors[field]);
    if (!valid && focusErrors) summary.focus();
    return valid;
  }

  function updatePriorities() {
    checkboxes.forEach(control => {
      control.closest('.priority-card').classList.toggle('is-selected', control.checked);
    });
    document.getElementById('priority-count').textContent = `Выбрано: ${selectedPriorities().length} из 2`;
  }

  checkboxes.forEach(control => {
    control.addEventListener('change', () => {
      invalidateResults(1);
      const error = document.getElementById('priority-error');
      if (selectedPriorities().length > 2) {
        control.checked = false;
        error.textContent = 'Можно выбрать не больше двух тем. Снимите одну отметку, чтобы выбрать другую.';
      } else {
        error.textContent = '';
      }
      updatePriorities();
    });
  });

  function stepAvailable(index) {
    if (index === 0) return true;
    if (index === 4) return Boolean(selection && selectedCandidate && selection.eligible.includes(selectedCandidate));
    for (let previous = 0; previous < index; previous += 1) {
      if (!completedStages.has(previous)) return false;
    }
    return true;
  }

  function updateSteps() {
    links.forEach((link, index) => {
      const done = completedStages.has(index);
      const available = stepAvailable(index);
      link.classList.toggle('is-complete', done);
      link.setAttribute('aria-disabled', String(!available));
      link.setAttribute('aria-label', `${stages[index].label}: ${index === currentStage ? 'текущий этап' : done ? 'завершён' : available ? 'доступен' : 'пока недоступен'}`);
      link.tabIndex = available ? 0 : -1;
      link.querySelector('.step-number').textContent = done ? '✓' : String(index + 1).padStart(2, '0');
    });
  }

  function showStage(index, moveFocus = true) {
    currentStage = index;
    screens.forEach((screen, position) => { screen.hidden = position !== index; });
    links.forEach((link, position) => {
      if (position === index) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    });
    updateSteps();
    document.getElementById('stage-label').textContent = stages[index].label;
    document.getElementById('stage-count').textContent = `Этап ${index + 1} из ${stages.length}`;
    document.getElementById('progress-fill').style.width = `${(index + 1) / stages.length * 100}%`;
    progress.setAttribute('aria-valuenow', String(index + 1));
    backButton.disabled = index === 0;
    nextButton.type = index === 0 ? 'submit' : 'button';
    nextButton.setAttribute('form', 'profile-form');
    document.getElementById('next-label').textContent = index === stages.length - 1 ? 'К списку соседей' : 'Продолжить';
    document.title = `${links[index].querySelector('strong').textContent} — RoomMatch`;
    nextButton.hidden = index >= 3;
    if (index === 2) showSituation(currentSituation, false);
    if (moveFocus) screens[index].querySelector('h2').focus();
  }

  function navigate(index, moveFocus = true) {
    if (index >= 2 && !questReady) {
      status.textContent = 'Не удалось загрузить ситуации. Обновите страницу и проверьте подключение js/data.js.';
      return;
    }
    if (index > 2) { openResults(index, moveFocus); return; }
    if (index === 2 && !completedStages.has(1) && currentStage !== 1) index = 1;
    if (index > 0) {
      attempted = true;
      if (!validateForm()) {
        showStage(0, false);
        window.history.replaceState(null, '', '#profile');
        if (!summary.hidden && moveFocus) summary.focus();
        return;
      }
      const result = validation();
      if (!result) return;
      if (index > 1 && result.errors.priorities) {
        showStage(1, moveFocus);
        document.getElementById('priority-error').textContent = result.errors.priorities;
        window.history.replaceState(null, '', '#priorities');
        return;
      }
    }
    if (index >= 1) completedStages.add(0);
    if (index === 2) completedStages.add(1);
    window.history.replaceState(null, '', `#${stages[index].id}`);
    showStage(index, moveFocus);
  }

  function requestedStage(moveFocus = true) {
    const index = stages.findIndex(stage => `#${stage.id}` === window.location.hash);
    navigate(index < 0 ? 0 : index, moveFocus);
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    navigate(1);
  });
  form.addEventListener('input', () => {
    invalidateResults();
    if (attempted) validateForm();
  });
  form.addEventListener('change', () => {
    invalidateResults();
    if (attempted) validateForm();
  });
  form.addEventListener('focusout', event => {
    if (!fields.includes(event.target.name)) return;
    // После первого продолжения перепроверяем ошибки; до него не торопим ввод.
    if (attempted) validateForm();
  });
  links.forEach((link, index) => {
    link.addEventListener('click', event => {
      event.preventDefault();
      if (!stepAvailable(index)) {
        status.textContent = 'Сначала завершите предыдущие этапы.';
        return;
      }
      navigate(index);
    });
  });
  backButton.addEventListener('click', () => {
    if (currentStage === 3) { currentSituation = 3; navigate(2); }
    else if (currentStage === 2 && currentSituation > 0) showSituation(currentSituation - 1);
    else if (currentStage > 0) navigate(currentStage - 1);
  });
  nextButton.addEventListener('click', () => {
    // На анкете срабатывает нативный submit, включая Enter в поле.
    if (currentStage === 0) return;
    if (currentStage === 2) { advanceQuest(); return; }
    navigate(currentStage === stages.length - 1 ? 3 : currentStage + 1);
  });
  document.getElementById('restored-results').addEventListener('click', () => navigate(3));
  document.getElementById('restored-edit').addEventListener('click', () => {
    navigate(0);
    form.elements.namedItem('displayName').focus();
  });
  document.querySelector('.skip-link').addEventListener('click', event => {
    event.preventDefault();
    document.getElementById('main-content').focus();
  });
  document.getElementById('report-back').addEventListener('click', () => navigate(3));
  document.getElementById('report-back-bottom').addEventListener('click', () => navigate(3));
  document.getElementById('report-edit').addEventListener('click', () => navigate(0));
  document.getElementById('edit-profile').addEventListener('click', () => navigate(0));
  document.getElementById('edit-budget').addEventListener('click', () => {
    navigate(0);
    form.elements.namedItem('district').focus();
  });
  document.getElementById('retry-results').addEventListener('click', () => {
    clearResults();
    navigate(3);
  });
  window.addEventListener('hashchange', () => requestedStage());
  buildQuest();
  updatePriorities();
  if (restoreProfile()) {
    // Сохранённый отчёт не восстанавливается: результаты получаем заново по запросу.
    navigate(0, false);
  } else requestedStage(false);
})();

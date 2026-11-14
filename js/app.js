/* Визуальный каркас: только навигация, без сохранения и расчётов. */
(() => {
  'use strict';

  const stages = [
    { id: 'profile', label: 'ЗНАКОМСТВО' },
    { id: 'priorities', label: 'БЫТОВЫЕ ПРИОРИТЕТЫ' },
    { id: 'quest', label: 'НЕДЕЛЯ ВМЕСТЕ' },
    { id: 'candidates', label: 'ПОДХОДЯЩИЕ СОСЕДИ' },
    { id: 'report', label: 'ОТЧЁТ О СОВМЕСТИМОСТИ' }
  ];
  const screens = stages.map(stage => document.getElementById(stage.id));
  const links = [...document.querySelectorAll('[data-step]')];
  const backButton = document.getElementById('back-button');
  const nextButton = document.getElementById('next-button');
  const progress = document.querySelector('[role="progressbar"]');
  let currentStage = 0;

  function showStage(index, moveFocus = true) {
    currentStage = index;
    screens.forEach((screen, position) => { screen.hidden = position !== index; });
    links.forEach((link, position) => {
      if (position === index) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    });
    document.getElementById('stage-label').textContent = stages[index].label;
    document.getElementById('stage-count').textContent = `Этап ${index + 1} из ${stages.length}`;
    document.getElementById('progress-fill').style.width = `${(index + 1) / stages.length * 100}%`;
    progress.setAttribute('aria-valuenow', String(index + 1));
    backButton.disabled = index === 0;
    document.getElementById('next-label').textContent = index === stages.length - 1 ? 'К списку соседей' : 'Продолжить';
    document.title = `${links[index].querySelector('strong').textContent} — RoomMatch 2.0`;
    if (moveFocus) screens[index].querySelector('h2').focus();
  }

  function syncLocation(moveFocus = true) {
    const index = stages.findIndex(stage => `#${stage.id}` === window.location.hash);
    showStage(index === -1 ? 0 : index, moveFocus);
  }

  function navigate(index) {
    window.location.hash = stages[index].id;
  }

  backButton.addEventListener('click', () => {
    if (currentStage > 0) navigate(currentStage - 1);
  });
  nextButton.addEventListener('click', () => {
    navigate(currentStage === stages.length - 1 ? 3 : currentStage + 1);
  });
  window.addEventListener('hashchange', () => syncLocation());
  syncLocation(false);
})();

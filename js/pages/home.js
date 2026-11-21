/* Главная по согласованному дизайн-макету. Здесь нет расчётов и профилей. */
(() => {
  'use strict';
  window.RoomMatchPages = window.RoomMatchPages || {};
  window.RoomMatchPages.home = {
    render(container, ui) {
      const { el, link } = ui;
      const hero = el('div', 'hero');
      const grid = el('div', 'container hero-grid');
      const copy = el('div', 'hero-copy');
      copy.append(el('span', 'kicker', '✦ Найдём общий язык ещё до переезда'));
      const heading = el('h1', '', 'Жить вместе — ');
      heading.append(el('em', '', 'значит подходить друг другу.'));
      copy.append(heading, el('p', 'lead', 'Сравни бытовые привычки и ожидания от общего дома. Узнай заранее, что у вас совпадает и о чём стоит договориться до переезда.'));
      const actions = el('div', 'hero-buttons');
      actions.append(link('Подобрать соседа →', '#/form/about'), link('Как это работает', '#/about', 'btn ghost'));
      const trust = el('div', 'hero-trust');
      ['Без регистрации', 'Для людей 18+', 'Кандидаты вымышлены'].forEach(text => trust.append(el('span', '', `✓ ${text}`)));
      copy.append(actions, trust);
      const art = el('div', 'hero-art');
      art.setAttribute('role', 'img');
      art.setAttribute('aria-label', 'Уютная комната с диваном, окном и растением. Иллюстрация, без расчётов совместимости.');
      ['sun', 'window', 'lamp', 'sofa', 'floor', 'table'].forEach(part => {
        const decoration = el('div', `art-${part}`); decoration.setAttribute('aria-hidden', 'true'); art.append(decoration);
      });
      const plant = el('div', 'art-plant', '🪴'); plant.setAttribute('aria-hidden', 'true'); art.append(plant);
      [['one', '👩🏻', 'Комфортное соседство', 'Привычки и ожидания', '✓ Узнай, что важно обсудить'],
       ['two', '☕', 'Важны договорённости', 'Гости, тишина, уборка', 'Обсудите важное заранее']].forEach(([position, icon, title, subtitle, note]) => {
        const card = el('div', `float-card ${position}`);
        const top = el('div', 'float-top');
        const avatar = el('div', position === 'two' ? 'float-avatar peach' : 'float-avatar', icon); avatar.setAttribute('aria-hidden', 'true');
        const text = el('div', ''); text.append(el('div', 'float-name', title), el('div', 'float-meta', subtitle));
        top.append(avatar, text); card.append(top, el('div', 'float-score', note)); art.append(card);
      });
      grid.append(copy, art);
      const content = el('div', 'container');
      const features = el('div', 'feature-strip');
      [['📍', 'Твои условия — в приоритете', 'Город, районы, бюджет, формат жилья, срок и взаимные предпочтения.'],
       ['🌙', 'Совместимость в быту', 'Режим, порядок, гости и семь историй «Недели вместе».'],
       ['💬', 'Понятный отчёт', 'Совпадения, различия и конкретные вопросы для разговора.']].forEach(([icon, title, text]) => {
        const feature = el('div', 'feature'); const symbol = el('div', 'f-icon', icon); symbol.setAttribute('aria-hidden', 'true');
        const body = el('div', ''); body.append(el('b', '', title), el('p', '', text)); feature.append(symbol, body); features.append(feature);
      });
      const stageNotice = el('aside', 'tagline home-notice');
      stageNotice.append(el('strong', '', 'Учебный прототип RoomMatch · 18+'),
        el('p', '', window.RoomMatchData.length+' кандидатов вымышлены. Подбор показывает сходство ответов, а не вероятность удачного проживания. Настоящие сообщения никому не отправляются.'),
        link('Заполнить анкету', '#/form/about', 'text-link'));
      const sectionHeading = el('div', 'section-label'); sectionHeading.append(el('h2', '', 'Три шага до результата'), el('span', 'pill', 'В твоём темпе'));
      const steps = el('div', 'home-steps');
      [['01 / О СЕБЕ', 'Расскажи о своих условиях', 'Укажи город, районы, бюджет и повседневные привычки. Настоящее имя не нужно.'],
       ['02 / ПЕРВЫЙ ПОДБОР', 'Сравни бытовые ожидания', 'Получи предварительный подбор по привычкам сразу после четырёх шагов анкеты.'],
       ['03 / ПО ЖЕЛАНИЮ', 'Представь неделю вместе', 'Семь историй уточнят подбор. В отчёте найдёшь вопросы для разговора и черновик договорённостей.']].forEach(([number, title, text]) => {
        const step = el('article', 'panel home-step'); step.append(el('div', 'step-num', number), el('h3', '', title), el('p', '', text)); steps.append(step);
      });
      content.append(features, sectionHeading, steps, stageNotice);
      hero.append(grid, content); container.append(hero);
    }
  };
})();

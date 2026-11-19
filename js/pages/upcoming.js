/* Безопасная страница неизвестного маршрута. */
(() => {
  'use strict';
  window.RoomMatchPages=window.RoomMatchPages||{};
  window.RoomMatchPages.upcoming={render(container,ui){
    const wrap=ui.el('div','container info-wrap'),heading=ui.el('div','page-heading');
    heading.append(ui.el('span','eyebrow','НАВИГАЦИЯ'),ui.el('h1','','Страница не найдена'));
    const panel=ui.el('div','panel upcoming-card');panel.append(ui.el('p','','Проверь ссылку или вернись на главную. Введённые ответы в этой вкладке сохранены.'),ui.link('На главную','#/home'),ui.link('Открыть анкету','#/form/about','btn ghost'));wrap.append(heading,panel);container.append(wrap);
  }};
})();

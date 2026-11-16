window.RoomMatchScenarios = [
  {
    id: "nightNoise",
    title: "Поздний шум",
    story: "В 23:30 сосед громко разговаривает по видеосвязи, а тебе завтра рано вставать",
    boundaryOptions: [
      { value: 0, label: "После 23:00 нужна тишина" },
      { value: 1, label: "Редкий звонок допустим, если негромко/в наушниках" },
      { value: 2, label: "Поздние звонки обычно допустимы, если предупреждают" }
    ],
    resolutionOptions: [
      { value: "direct", label: "Спокойно поговорить сразу" },
      { value: "rule", label: "Предложить общее правило" },
      { value: "later", label: "Обсудить позже в удобное время" }
    ]
  },
  {
    id: "dishes",
    title: "Посуда до утра",
    story: "После ужина сосед оставил посуду в раковине до утра",
    boundaryOptions: [
      { value: 0, label: "Посуду нужно убрать в тот же вечер" },
      { value: 1, label: "Можно оставить до следующего утра" },
      { value: 2, label: "Допустим гибкий график, если кухней можно пользоваться" }
    ],
    resolutionOptions: [
      { value: "direct", label: "Спокойно поговорить сразу" },
      { value: "rule", label: "Предложить общее правило" },
      { value: "later", label: "Обсудить позже в удобное время" }
    ]
  },
  {
    id: "unexpectedGuests",
    title: "Неожиданные гости",
    story: "Сосед неожиданно приводит друзей, когда тебе нужен спокойный вечер",
    boundaryOptions: [
      { value: 0, label: "Согласовывать визит заранее" },
      { value: 1, label: "Достаточно предварительно предупредить" },
      { value: 2, label: "Короткие спонтанные визиты обычно допустимы" }
    ],
    resolutionOptions: [
      { value: "direct", label: "Спокойно поговорить сразу" },
      { value: "rule", label: "Предложить общее правило" },
      { value: "later", label: "Обсудить позже в удобное время" }
    ]
  },
  {
    id: "sharedFood",
    title: "Чужие продукты",
    story: "Сосед взял твою еду из холодильника, не спросив заранее",
    boundaryOptions: [
      { value: 0, label: "Мои продукты нельзя брать без разрешения" },
      { value: 1, label: "Можно иногда взять, спросив и договорившись о замене" },
      { value: 2, label: "Готова договориться о некоторых общих продуктах" }
    ],
    resolutionOptions: [
      { value: "direct", label: "Спокойно поговорить сразу" },
      { value: "rule", label: "Предложить общее правило" },
      { value: "later", label: "Обсудить позже в удобное время" }
    ]
  }
];

window.RoomMatchData = [
  {
    id: "candidate-01",
    displayName: "Лира",
    district: "north",
    budgetMin: 20000,
    budgetMax: 30000,
    sleepSchedule: "early",
    cleanliness: "strict",
    noise: "quiet",
    guests: "rare",
    priorities: ["noise", "cleanliness"],
    scenarioAnswers: {
      nightNoise: { boundary: 0, resolution: "rule" },
      dishes: { boundary: 0, resolution: "rule" },
      unexpectedGuests: { boundary: 0, resolution: "rule" },
      sharedFood: { boundary: 0, resolution: "rule" }
    }
  },
  {
    id: "candidate-02",
    displayName: "Маяк",
    district: "north",
    budgetMin: 20000,
    budgetMax: 30000,
    sleepSchedule: "flexible",
    cleanliness: "regular",
    noise: "moderate",
    guests: "sometimes",
    priorities: ["sleepSchedule"],
    scenarioAnswers: {
      nightNoise: { boundary: 1, resolution: "direct" },
      dishes: { boundary: 1, resolution: "direct" },
      unexpectedGuests: { boundary: 1, resolution: "direct" },
      sharedFood: { boundary: 1, resolution: "direct" }
    }
  },
  {
    id: "candidate-03",
    displayName: "Сова",
    district: "north",
    budgetMin: 20000,
    budgetMax: 30000,
    sleepSchedule: "late",
    cleanliness: "relaxed",
    noise: "lively",
    guests: "often",
    priorities: ["guests", "sleepSchedule"],
    scenarioAnswers: {
      nightNoise: { boundary: 2, resolution: "later" },
      dishes: { boundary: 2, resolution: "later" },
      unexpectedGuests: { boundary: 2, resolution: "later" },
      sharedFood: { boundary: 2, resolution: "later" }
    }
  },
  {
    id: "candidate-04",
    displayName: "Риф",
    district: "east",
    budgetMin: 20000,
    budgetMax: 30000,
    sleepSchedule: "early",
    cleanliness: "strict",
    noise: "quiet",
    guests: "rare",
    priorities: ["noise", "cleanliness"],
    scenarioAnswers: {
      nightNoise: { boundary: 0, resolution: "rule" },
      dishes: { boundary: 0, resolution: "rule" },
      unexpectedGuests: { boundary: 0, resolution: "rule" },
      sharedFood: { boundary: 0, resolution: "rule" }
    }
  },
  {
    id: "candidate-05",
    displayName: "Искра",
    district: "north",
    budgetMin: 35000,
    budgetMax: 45000,
    sleepSchedule: "early",
    cleanliness: "strict",
    noise: "quiet",
    guests: "rare",
    priorities: ["noise", "cleanliness"],
    scenarioAnswers: {
      nightNoise: { boundary: 0, resolution: "rule" },
      dishes: { boundary: 0, resolution: "rule" },
      unexpectedGuests: { boundary: 0, resolution: "rule" },
      sharedFood: { boundary: 0, resolution: "rule" }
    }
  },
  {
    id: "candidate-06",
    displayName: "Кедр",
    district: "north",
    budgetMin: 20000,
    budgetMax: 30000,
    sleepSchedule: "flexible",
    cleanliness: "regular",
    noise: "moderate",
    guests: "sometimes",
    priorities: ["sleepSchedule"],
    scenarioAnswers: {
      nightNoise: { boundary: 1, resolution: "direct" },
      dishes: { boundary: 1, resolution: "direct" },
      unexpectedGuests: { boundary: 1, resolution: "direct" },
      sharedFood: { boundary: 1, resolution: "direct" }
    }
  },
  {
    id: "candidate-07",
    displayName: "Ветер",
    district: "north",
    budgetMin: 30000,
    budgetMax: 40000,
    sleepSchedule: "early",
    cleanliness: "regular",
    noise: "quiet",
    guests: "sometimes",
    priorities: ["guests"],
    scenarioAnswers: {
      nightNoise: { boundary: 0, resolution: "direct" },
      dishes: { boundary: 1, resolution: "rule" },
      unexpectedGuests: { boundary: 1, resolution: "later" },
      sharedFood: { boundary: 2, resolution: "direct" }
    }
  },
  {
    id: "candidate-08",
    displayName: "Мята",
    district: "south",
    budgetMin: 40000,
    budgetMax: 50000,
    sleepSchedule: "late",
    cleanliness: "strict",
    noise: "lively",
    guests: "often",
    priorities: ["noise", "guests"],
    scenarioAnswers: {
      nightNoise: { boundary: 2, resolution: "direct" },
      dishes: { boundary: 0, resolution: "later" },
      unexpectedGuests: { boundary: 1, resolution: "rule" },
      sharedFood: { boundary: 2, resolution: "later" }
    }
  },
  {
    id: "candidate-09",
    displayName: "Комета",
    district: "north",
    budgetMin: 22000,
    budgetMax: 28000,
    sleepSchedule: "flexible",
    cleanliness: "strict",
    noise: "quiet",
    guests: "rare",
    priorities: ["sleepSchedule"],
    scenarioAnswers: {
      nightNoise: { boundary: 0, resolution: "rule" },
      dishes: { boundary: 1, resolution: "rule" },
      unexpectedGuests: { boundary: 0, resolution: "direct" },
      sharedFood: { boundary: 1, resolution: "later" }
    }
  },
  {
    id: "candidate-10",
    displayName: "Лист",
    district: "north",
    budgetMin: 18000,
    budgetMax: 24000,
    sleepSchedule: "late",
    cleanliness: "strict",
    noise: "quiet",
    guests: "rare",
    priorities: ["sleepSchedule"],
    scenarioAnswers: {
      nightNoise: { boundary: 0, resolution: "rule" },
      dishes: { boundary: 0, resolution: "direct" },
      unexpectedGuests: { boundary: 2, resolution: "later" },
      sharedFood: { boundary: 0, resolution: "rule" }
    }
  },
  {
    id: "candidate-11",
    displayName: "Сфера",
    district: "center",
    budgetMin: 15000,
    budgetMax: 25000,
    sleepSchedule: "flexible",
    cleanliness: "relaxed",
    noise: "moderate",
    guests: "sometimes",
    priorities: [],
    scenarioAnswers: {
      nightNoise: { boundary: 1, resolution: "later" },
      dishes: { boundary: 2, resolution: "direct" },
      unexpectedGuests: { boundary: 0, resolution: "rule" },
      sharedFood: { boundary: 1, resolution: "direct" }
    }
  },
  {
    id: "candidate-12",
    displayName: "Туман",
    district: "west",
    budgetMin: 50000,
    budgetMax: 60000,
    sleepSchedule: "early",
    cleanliness: "relaxed",
    noise: "lively",
    guests: "rare",
    priorities: ["cleanliness", "sleepSchedule"],
    scenarioAnswers: {
      nightNoise: { boundary: 2, resolution: "rule" },
      dishes: { boundary: 1, resolution: "later" },
      unexpectedGuests: { boundary: 2, resolution: "direct" },
      sharedFood: { boundary: 0, resolution: "rule" }
    }
  }
];

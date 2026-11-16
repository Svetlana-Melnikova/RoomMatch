(function () {
  "use strict";

  const HABITS = [
    {
      field: "sleepSchedule",
      weight: 30,
      values: ["early", "flexible", "late"],
      title: "Режим сна",
      labels: { early: "Ранний", flexible: "Гибкий", late: "Поздний" },
      draft: "Обсудить, как учитывать разные режимы сна."
    },
    {
      field: "cleanliness",
      weight: 25,
      values: ["relaxed", "regular", "strict"],
      title: "Чистота",
      labels: {
        relaxed: "Спокойное отношение",
        regular: "Регулярная уборка",
        strict: "Очень важна чистота"
      },
      draft: "Обсудить удобный порядок уборки общих зон."
    },
    {
      field: "noise",
      weight: 25,
      values: ["quiet", "moderate", "lively"],
      title: "Шум",
      labels: { quiet: "Тишина", moderate: "Умеренный шум", lively: "Оживлённо" },
      draft: "Обсудить и записать удобное время для тишины."
    },
    {
      field: "guests",
      weight: 20,
      values: ["rare", "sometimes", "often"],
      title: "Гости",
      labels: { rare: "Редко", sometimes: "Иногда", often: "Часто" },
      draft: "Обсудить, как предупреждать друг друга о визитах гостей."
    }
  ];
  const DISTRICTS = ["north", "center", "south", "east", "west"];
  const SCENARIO_IDS = ["nightNoise", "dishes", "unexpectedGuests", "sharedFood"];
  const RESOLUTIONS = ["direct", "rule", "later"];

  // Формулировки вопросов и черновика согласованы обеими участницами; расчёты от них не зависят.
  const SCENARIO_DRAFTS = {
    nightNoise: "Обсудить и записать удобное время для тишины.",
    dishes: "Обсудить, когда убирать посуду после еды.",
    unexpectedGuests: "Обсудить, как предупреждать друг друга о визитах гостей.",
    sharedFood: "Обсудить, какие продукты можно считать общими и как спрашивать разрешение."
  };
  const FALLBACK_DRAFTS = [
    "Договориться, как обсуждать возникающие бытовые разногласия",
    "Обсудить, как сообщать друг другу об изменении совместных планов"
  ];

  function isPlainObject(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return false;
    }
    const prototype = Object.getPrototypeOf(value);
    return prototype === null || Object.getPrototypeOf(prototype) === null;
  }

  function isValidBudget(value) {
    return Number.isInteger(value) && value >= 5000 && value <= 100000 && value % 1000 === 0;
  }

  function validateProfile(profile) {
    const errors = {};
    if (!isPlainObject(profile)) {
      return { valid: false, errors: { profile: "Ожидается объект анкеты" } };
    }

    if (typeof profile.id !== "string" || profile.id.trim().length === 0) {
      errors.id = "Укажите непустой идентификатор";
    }
    if (typeof profile.displayName !== "string" ||
        profile.displayName.trim().length < 2 || profile.displayName.trim().length > 30) {
      errors.displayName = "Введите псевдоним длиной 2–30 символов";
    }
    if (!DISTRICTS.includes(profile.district)) {
      errors.district = "Выберите район из допустимых значений";
    }

    const budgetMessage = "Введите целую сумму от 5 000 до 100 000 ₽ с шагом 1 000 ₽";
    if (!isValidBudget(profile.budgetMin)) {
      errors.budgetMin = budgetMessage;
    }
    if (!isValidBudget(profile.budgetMax)) {
      errors.budgetMax = budgetMessage;
    }
    if (isValidBudget(profile.budgetMin) && isValidBudget(profile.budgetMax) &&
        profile.budgetMin > profile.budgetMax) {
      errors.budgetMin = "Минимальный бюджет не должен превышать максимальный";
      errors.budgetMax = "Минимальный бюджет не должен превышать максимальный";
    }

    for (const habit of HABITS) {
      if (!habit.values.includes(profile[habit.field])) {
        errors[habit.field] = `Выберите допустимое значение для темы «${habit.title}»`;
      }
    }

    const priorities = profile.priorities;
    if (!Array.isArray(priorities) || priorities.length > 2 ||
        Array.from(priorities).some(field => !HABITS.some(habit => habit.field === field)) ||
        new Set(priorities).size !== priorities.length) {
      errors.priorities = "Выберите не больше двух разных тем из списка";
    }

    const answers = profile.scenarioAnswers;
    if (!isPlainObject(answers)) {
      errors.scenarioAnswers = "Ответы на ситуации должны быть объектом";
      for (const id of SCENARIO_IDS) {
        errors[`scenarioAnswers.${id}.boundary`] = "Выберите вариант для этой ситуации";
        errors[`scenarioAnswers.${id}.resolution`] = "Выберите способ обсуждения для этой ситуации";
      }
      return { valid: false, errors };
    }

    const schemaIssues = [];
    if (Object.keys(answers).some(id => !SCENARIO_IDS.includes(id))) {
      schemaIssues.push("Есть неизвестные ситуации");
    }
    for (const id of SCENARIO_IDS) {
      const answer = answers[id];
      if (!isPlainObject(answer)) {
        errors[`scenarioAnswers.${id}.boundary`] = "Выберите вариант для этой ситуации";
        errors[`scenarioAnswers.${id}.resolution`] = "Выберите способ обсуждения для этой ситуации";
        continue;
      }
      if (Object.keys(answer).some(key => key !== "boundary" && key !== "resolution")) {
        schemaIssues.push(`В ответе на ситуацию ${id} есть лишние поля`);
      }
      if (typeof answer.boundary !== "number" || ![0, 1, 2].includes(answer.boundary)) {
        errors[`scenarioAnswers.${id}.boundary`] = "Выберите вариант для этой ситуации";
      }
      if (typeof answer.resolution !== "string" || !RESOLUTIONS.includes(answer.resolution)) {
        errors[`scenarioAnswers.${id}.resolution`] = "Выберите способ обсуждения для этой ситуации";
      }
    }
    if (schemaIssues.length > 0) {
      errors.scenarioAnswers = schemaIssues.join("; ");
    }
    return { valid: Object.keys(errors).length === 0, errors };
  }

  function assertValidProfile(profile, role) {
    const validation = validateProfile(profile);
    if (!validation.valid) {
      throw new TypeError(`Некорректный профиль ${role}: ${Object.keys(validation.errors).join(", ")}`);
    }
  }

  function assertProfileRoles(user, candidate) {
    if (user.id !== "user-local" || candidate.id === "user-local" || candidate.id === user.id) {
      throw new TypeError("Ожидаются профиль user-local и отдельный профиль кандидата");
    }
  }

  function getScenario(id) {
    const scenarios = window.RoomMatchScenarios;
    const scenario = Array.isArray(scenarios) && scenarios.find(item => item.id === id);
    if (!scenario || !Array.isArray(scenario.boundaryOptions) ||
        !Array.isArray(scenario.resolutionOptions)) {
      throw new Error(`Нет метаданных ситуации ${id}`);
    }
    return scenario;
  }

  function optionLabel(options, value) {
    const option = options.find(item => item.value === value);
    if (!option || typeof option.label !== "string") {
      throw new Error("Нет подписи для ответа на ситуацию");
    }
    return option.label;
  }

  function calculateValidated(user, candidate) {
    const blockers = [];
    if (user.district !== candidate.district) {
      blockers.push("Не совпадает район");
    }
    if (Math.max(user.budgetMin, candidate.budgetMin) >
        Math.min(user.budgetMax, candidate.budgetMax)) {
      blockers.push("Нет общего диапазона бюджета");
    }
    if (blockers.length > 0) {
      return {
        candidateId: candidate.id,
        eligible: false,
        score: null,
        habitScore: null,
        scenarioScore: null,
        habitsBreakdown: [],
        scenarioBreakdown: [],
        matches: [],
        conflicts: [],
        priorityWarnings: [],
        discussionPoints: [],
        agreementsDraft: [],
        blockers
      };
    }

    const habitsBreakdown = [];
    const scenarioBreakdown = [];
    const matches = [];
    const conflicts = [];
    const priorityWarnings = [];
    const priorityQuestions = [];
    const regularQuestions = [];
    const priorityDrafts = [];
    const regularDrafts = [];
    let earnedTotal = 0;

    for (const habit of HABITS) {
      const userValue = user[habit.field];
      const candidateValue = candidate[habit.field];
      const factor = 1 - Math.abs(habit.values.indexOf(userValue) -
        habit.values.indexOf(candidateValue)) / 2;
      const earned = habit.weight * factor;
      earnedTotal += earned;
      habitsBreakdown.push({ field: habit.field, weight: habit.weight, factor, earned,
        userValue, candidateValue });

      if (factor === 1) {
        matches.push(`По теме «${habit.title}» совпадают ответы: «${habit.labels[userValue]}».`);
        continue;
      }

      const difference = `у тебя «${habit.labels[userValue]}», у кандидата «${habit.labels[candidateValue]}»`;
      conflicts.push(`По теме «${habit.title}» ответы различаются: ${difference}.`);
      const question = `Как согласовать ожидания по теме «${habit.title}»: ${difference}?`;
      const userPriority = user.priorities.includes(habit.field);
      const candidatePriority = candidate.priorities.includes(habit.field);
      if (userPriority || candidatePriority) {
        const owner = userPriority && candidatePriority ? "для вас обоих" :
          userPriority ? "для тебя" : "для кандидата";
        priorityWarnings.push(`Тема «${habit.title}» важна ${owner}; ответы различаются: ${difference}.`);
        priorityQuestions.push(question);
        priorityDrafts.push(habit.draft);
      } else {
        regularQuestions.push(question);
        regularDrafts.push(habit.draft);
      }
    }
    const habitScore = Math.round(earnedTotal);
    let scenarioTotal = 0;

    for (const id of SCENARIO_IDS) {
      const scenario = getScenario(id);
      const userAnswer = user.scenarioAnswers[id];
      const candidateAnswer = candidate.scenarioAnswers[id];
      const boundaryFactor = 1 - Math.abs(userAnswer.boundary - candidateAnswer.boundary) / 2;
      const resolutionFactor = userAnswer.resolution === candidateAnswer.resolution ? 1 : 0.5;
      const situationScore = 100 * (0.7 * boundaryFactor + 0.3 * resolutionFactor);
      scenarioTotal += situationScore;
      scenarioBreakdown.push({
        id,
        userBoundary: userAnswer.boundary,
        candidateBoundary: candidateAnswer.boundary,
        userResolution: userAnswer.resolution,
        candidateResolution: candidateAnswer.resolution,
        boundaryFactor,
        resolutionFactor,
        score: situationScore
      });

      if (boundaryFactor === 1 && resolutionFactor === 1) {
        matches.push(`В ситуации «${scenario.title}» совпадают граница и способ обсуждения.`);
        continue;
      }

      const differences = [];
      const questionDetails = [];
      if (boundaryFactor < 1) {
        const userBoundary = optionLabel(scenario.boundaryOptions, userAnswer.boundary);
        const candidateBoundary = optionLabel(scenario.boundaryOptions, candidateAnswer.boundary);
        differences.push(`границы: у тебя «${userBoundary}», у кандидата «${candidateBoundary}»`);
        questionDetails.push(`твоя граница — «${userBoundary}», граница кандидата — «${candidateBoundary}»`);
      }
      if (resolutionFactor < 1) {
        const userResolution = optionLabel(scenario.resolutionOptions, userAnswer.resolution);
        const candidateResolution = optionLabel(scenario.resolutionOptions, candidateAnswer.resolution);
        differences.push(`способы обсуждения: у тебя «${userResolution}», у кандидата «${candidateResolution}»`);
        questionDetails.push(`твой способ обсуждения — «${userResolution}», способ кандидата — «${candidateResolution}»`);
      }
      const detail = differences.join("; ");
      conflicts.push(`В ситуации «${scenario.title}» различаются ${detail}.`);
      regularQuestions.push(`В ситуации «${scenario.title}» ${questionDetails.join("; ")}. ` +
        "Как вам договориться о приемлемом для обоих варианте?");
      regularDrafts.push(SCENARIO_DRAFTS[id]);
    }

    const scenarioScore = Math.round(scenarioTotal / SCENARIO_IDS.length);
    const score = Math.round(0.7 * habitScore + 0.3 * scenarioScore);
    const discussionPoints = [];
    for (const question of [...priorityQuestions, ...regularQuestions]) {
      if (!discussionPoints.includes(question) && discussionPoints.length < 6) {
        discussionPoints.push(question);
      }
    }
    if (discussionPoints.length === 0) {
      discussionPoints.push("Как будем согласовывать правила, если планы изменятся?");
    }

    const agreementsDraft = [];
    for (const proposal of [...priorityDrafts, ...regularDrafts]) {
      if (!agreementsDraft.includes(proposal) && agreementsDraft.length < 4) {
        agreementsDraft.push(proposal);
      }
    }
    for (const proposal of FALLBACK_DRAFTS) {
      if (agreementsDraft.length >= 2) break;
      agreementsDraft.push(proposal);
    }

    return {
      candidateId: candidate.id,
      eligible: true,
      score,
      habitScore,
      scenarioScore,
      habitsBreakdown,
      scenarioBreakdown,
      matches,
      conflicts,
      priorityWarnings,
      discussionPoints,
      agreementsDraft,
      blockers: []
    };
  }

  function calculateCompatibility(user, candidate) {
    assertValidProfile(user, "пользователя");
    assertValidProfile(candidate, "кандидата");
    assertProfileRoles(user, candidate);
    return calculateValidated(user, candidate);
  }

  function evaluateCandidates(user, candidates) {
    assertValidProfile(user, "пользователя");
    if (user.id !== "user-local") {
      throw new TypeError("Идентификатор пользователя должен быть user-local");
    }
    if (!Array.isArray(candidates)) {
      throw new TypeError("Кандидаты должны быть массивом");
    }

    const seenIds = new Set();
    for (const candidate of candidates) {
      assertValidProfile(candidate, "кандидата");
      if (candidate.id === "user-local" || seenIds.has(candidate.id)) {
        throw new TypeError("Идентификаторы кандидатов должны быть уникальными и отличаться от user-local");
      }
      seenIds.add(candidate.id);
    }

    const eligible = [];
    const excluded = [];
    for (const candidate of candidates) {
      const entry = { profile: candidate, result: calculateValidated(user, candidate) };
      if (entry.result.eligible) {
        eligible.push(entry);
      } else {
        excluded.push(entry);
      }
    }
    eligible.sort((left, right) => {
      if (left.result.score !== right.result.score) {
        return right.result.score - left.result.score;
      }
      if (left.profile.id < right.profile.id) return -1;
      if (left.profile.id > right.profile.id) return 1;
      return 0;
    });
    return { eligible, excluded };
  }

  window.RoomMatchMatching = { validateProfile, calculateCompatibility, evaluateCandidates };
})();

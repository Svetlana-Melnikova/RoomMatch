(function () {
  "use strict";

  const HABIT_FIELDS = ["bedtime", "wakeTime", "quietAfter", "cleaning", "dishes",
    "guests", "overnightGuests", "homeWorkDays", "foodModel", "personalItemsRule"];
  const DIFFERENCE_ORDER = [...HABIT_FIELDS, "smokingTolerance", "petTolerance",
    "budget", "district"];
  const SCENARIO_IDS = ["mondayCleaning", "tuesdayGuests", "wednesdaySleep",
    "thursdayWorkStudy", "fridayExpenses", "saturdayBelongings", "sundayConflicts"];
  const CATEGORY_GROUPS = [
    { id: "rhythm", label: "Режим дня", factors: ["bedtime", "wakeTime", "quietAfter"] },
    { id: "houseRoutine", label: "Бытовые привычки",
      factors: ["cleaning", "dishes", "guests", "overnightGuests", "homeWorkDays"] },
    { id: "sharedRules", label: "Совместные правила",
      factors: ["foodModel", "personalItemsRule"] }
  ];
  const BLOCKER_CODES = ["CITY_MISMATCH", "DISTRICTS_DISJOINT", "BUDGET_DISJOINT",
    "AGE_USER_REJECTS_CANDIDATE", "AGE_CANDIDATE_REJECTS_USER",
    "SEX_USER_REJECTS_CANDIDATE", "SEX_CANDIDATE_REJECTS_USER"];
  const SCENARIO_THEMES = {
    mondayCleaning: "cleaning", tuesdayGuests: "guests", wednesdaySleep: "quietAfter",
    thursdayWorkStudy: "homeWorkDays", fridayExpenses: "foodModel",
    saturdayBelongings: "personalItemsRule", sundayConflicts: "sundayConflicts"
  };
  const PRIORITY_FIELDS = {
    budget: "budget", district: "district", quiet: "quietAfter", cleaning: "cleaning",
    guests: "guests", smoking: "smokingTolerance", pets: "petTolerance",
    personalItems: "personalItemsRule"
  };
  const SCENARIO_QUESTIONS = {
    mondayCleaning: "Как поступать, если очередь уборки пропущена?",
    tuesdayGuests: "Как договариваться о поздних гостях?",
    wednesdaySleep: "Какие правила ночной тишины вам обоим подходят?",
    thursdayWorkStudy: "Как согласовывать время звонков и занятий дома?",
    fridayExpenses: "Какие общие покупки допустимы без предварительного согласования?",
    saturdayBelongings: "Какими личными вещами можно пользоваться и с чьего разрешения?",
    sundayConflicts: "Как вам удобнее обсуждать бытовые разногласия?"
  };

  function isRecord(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }

  function fail(code, details) {
    const error = new TypeError("Некорректные данные отчёта");
    error.code = code;
    error.details = details;
    throw error;
  }

  function assertProfile(profile, role) {
    const validation = window.RoomMatchMatching.validateProfile(profile);
    const idIsRight = validation.valid && (role === "user" ? profile.id === "user-local" :
      /^candidate-(0[1-9]|[1-4]\d|50)$/.test(profile.id));
    if (!idIsRight) {
      if (validation.valid) validation.errors.id = "Недопустимый идентификатор для этой роли";
      fail(role === "user" ? "INVALID_USER_PROFILE" : "INVALID_CANDIDATE_PROFILE",
        validation.errors);
    }
  }

  function invalid(path) {
    fail("INVALID_MATCH_RESULT", { [path]: "Некорректная структура результата" });
  }

  function score(value) {
    return Number.isInteger(value) && value >= 0 && value <= 100;
  }

  function assertResult(result) {
    if (!isRecord(result)) {
      fail("INVALID_MATCH_RESULT", { $: "Ожидается результат calculateCompatibility" });
    }
    if (typeof result.candidateId !== "string") invalid("candidateId");
    if (typeof result.eligible !== "boolean") invalid("eligible");
    if (!Array.isArray(result.blockerCodes) || !result.blockerCodes.every(item =>
      BLOCKER_CODES.includes(item)) || new Set(result.blockerCodes).size !==
      result.blockerCodes.length || result.blockerCodes.some((item, index) =>
        index > 0 && BLOCKER_CODES.indexOf(item) <= BLOCKER_CODES.indexOf(result.blockerCodes[index - 1]))) {
      invalid("blockerCodes");
    }
    if (!Array.isArray(result.blockers) || !result.blockers.every(item =>
      typeof item === "string" && item.trim()) || result.blockers.length !== result.blockerCodes.length) {
      invalid("blockers");
    }
    for (const field of ["categoryScores", "habitsBreakdown", "scenarioBreakdown",
      "preferenceDifferences", "priorityWarnings"]) {
      if (!Array.isArray(result[field])) invalid(field);
    }
    if (!result.eligible) {
      for (const field of ["score", "habitScore", "scenarioScore", "commonBudget",
        "commonDistrictSelection"]) {
        if (result[field] !== null) invalid(field);
      }
      if (!result.blockerCodes.length) invalid("blockerCodes");
      for (const field of ["categoryScores", "habitsBreakdown", "scenarioBreakdown",
        "preferenceDifferences", "priorityWarnings"]) {
        if (result[field].length) invalid(field);
      }
      return;
    }
    if (result.blockerCodes.length || result.blockers.length) invalid("blockerCodes");
    for (const field of ["score", "habitScore", "scenarioScore"]) {
      if (!score(result[field])) invalid(field);
    }
    if (!isRecord(result.commonBudget) ||
        !Number.isInteger(result.commonBudget.min) ||
        !Number.isInteger(result.commonBudget.max) ||
        result.commonBudget.min > result.commonBudget.max) invalid("commonBudget");
    if (!isRecord(result.commonDistrictSelection) ||
        !["all", "selected"].includes(result.commonDistrictSelection.mode) ||
        !Array.isArray(result.commonDistrictSelection.districtIds) ||
        !result.commonDistrictSelection.districtIds.every(id => typeof id === "string") ||
        (result.commonDistrictSelection.mode === "all" &&
          result.commonDistrictSelection.districtIds.length !== 0) ||
        (result.commonDistrictSelection.mode === "selected" &&
          result.commonDistrictSelection.districtIds.length === 0) ||
        new Set(result.commonDistrictSelection.districtIds).size !==
          result.commonDistrictSelection.districtIds.length) {
      invalid("commonDistrictSelection");
    }
    if (result.categoryScores.length !== CATEGORY_GROUPS.length) invalid("categoryScores");
    result.categoryScores.forEach((item, index) => {
      const expected = CATEGORY_GROUPS[index];
      if (!isRecord(item) || item.id !== expected.id || item.label !== expected.label ||
          !score(item.score) || !Array.isArray(item.factors) ||
          item.factors.length !== expected.factors.length ||
          item.factors.some((field, factorIndex) => field !== expected.factors[factorIndex])) {
        invalid(`categoryScores.${index}`);
      }
    });
    if (result.habitsBreakdown.length !== HABIT_FIELDS.length) invalid("habitsBreakdown");
    result.habitsBreakdown.forEach((item, index) => {
      if (!isRecord(item) || item.field !== HABIT_FIELDS[index] ||
          !Number.isInteger(item.userValue) || !Number.isInteger(item.candidateValue) ||
          typeof item.factor !== "number" || !Number.isFinite(item.factor) ||
          item.factor < 0 || item.factor > 1) invalid(`habitsBreakdown.${index}`);
    });
    if (result.scenarioBreakdown.length !== SCENARIO_IDS.length) invalid("scenarioBreakdown");
    result.scenarioBreakdown.forEach((item, index) => {
      if (!isRecord(item) || item.id !== SCENARIO_IDS[index] ||
          !Number.isInteger(item.userChoice) || item.userChoice < 1 || item.userChoice > 4 ||
          !Number.isInteger(item.candidateChoice) || item.candidateChoice < 1 ||
          item.candidateChoice > 4 ||
          ![0, 50, 100].includes(item.score) ||
          !["same", "negotiable", "tension"].includes(item.relation) ||
          (item.relation === "same" && (item.score !== 100 ||
            item.userChoice !== item.candidateChoice)) ||
          (item.relation === "negotiable" && (item.score !== 50 ||
            item.userChoice === item.candidateChoice)) ||
          (item.relation === "tension" && (item.score !== 0 ||
            item.userChoice === item.candidateChoice))) {
        invalid(`scenarioBreakdown.${index}`);
      }
    });
    if (result.preferenceDifferences.length > 2 || new Set(result.preferenceDifferences.map(item =>
      item && item.field)).size !== result.preferenceDifferences.length) {
      invalid("preferenceDifferences");
    }
    result.preferenceDifferences.forEach((item, index) => {
      if (!isRecord(item) || Object.keys(item).length !== 3 ||
          !["smokingTolerance", "petTolerance"].includes(item.field) ||
          !Number.isInteger(item.userValue) || !Number.isInteger(item.candidateValue) ||
          item.userValue === item.candidateValue ||
          (index > 0 && item.field !== "petTolerance")) {
        invalid(`preferenceDifferences.${index}`);
      }
    });
    if (result.priorityWarnings.length > 3 || new Set(result.priorityWarnings.map(item =>
      item && item.field)).size !== result.priorityWarnings.length) {
      invalid("priorityWarnings");
    }
    result.priorityWarnings.forEach((item, index) => {
      if (!isRecord(item) || Object.keys(item).length !== 2 ||
          !Object.hasOwn(PRIORITY_FIELDS, item.field) ||
          typeof item.text !== "string" || !item.text.trim()) invalid(`priorityWarnings.${index}`);
    });
  }

  function validated(user, candidate, result) {
    assertProfile(user, "user");
    assertProfile(candidate, "candidate");
    assertResult(result);
    if (candidate.id !== result.candidateId) {
      fail("MISMATCHED_RESULT", {
        expectedCandidateId: candidate.id, actualCandidateId: result.candidateId
      });
    }
    if (result.eligible) {
      result.habitsBreakdown.forEach((item, index) => {
        if (item.userValue !== user[item.field] ||
            item.candidateValue !== candidate[item.field]) invalid(`habitsBreakdown.${index}`);
      });
      result.scenarioBreakdown.forEach((item, index) => {
        if (item.userChoice !== user.scenarioAnswers[item.id] ||
            item.candidateChoice !== candidate.scenarioAnswers[item.id]) {
          invalid(`scenarioBreakdown.${index}`);
        }
      });
      result.preferenceDifferences.forEach((item, index) => {
        if (item.userValue !== user[item.field] ||
            item.candidateValue !== candidate[item.field]) invalid(`preferenceDifferences.${index}`);
      });
      let lastPriorityIndex = -1;
      result.priorityWarnings.forEach((item, index) => {
        const priorityIndex = user.priorities.indexOf(item.field);
        if (priorityIndex <= lastPriorityIndex) invalid(`priorityWarnings.${index}`);
        lastPriorityIndex = priorityIndex;
      });
    }
  }

  function option(field, value) {
    return window.RoomMatchQuestions[field].options.find(item => item.value === value).label;
  }

  function money(value) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }

  function range(profile) {
    return `${money(profile.budgetMin)}–${money(profile.budgetMax)} ₽`;
  }

  function districts(profile) {
    if (profile.districtSelection.mode === "all") return "любой район города";
    const city = window.RoomMatchGeo.find(item => item.id === profile.cityId);
    return profile.districtSelection.districtIds.map(id =>
      city.divisions.find(item => item.id === id).name).join(", ");
  }

  function sameDistricts(left, right) {
    return left.mode === right.mode && left.districtIds.length === right.districtIds.length &&
      left.districtIds.every(id => right.districtIds.includes(id));
  }

  function issue(field, user, candidate, result) {
    if (field === "budget") {
      if (user.budgetMin === candidate.budgetMin && user.budgetMax === candidate.budgetMax) return null;
      const common = `${money(result.commonBudget.min)}–${money(result.commonBudget.max)} ₽`;
      return { theme: field,
        difference: `Твой бюджет ${range(user)}, у кандидата ${range(candidate)}; общий диапазон — ${common}.`,
        question: `Какой бюджет в пределах ${common} на человека вам обоим подходит?` };
    }
    if (field === "district") {
      if (sameDistricts(user.districtSelection, candidate.districtSelection)) return null;
      return { theme: field,
        difference: `Ты рассматриваешь ${districts(user)}, кандидат — ${districts(candidate)}; общий выбор отличается от исходных.`,
        question: "Какие из общих районов подходят вам обоим?" };
    }
    if (field === "guests" || field === "overnightGuests") {
      if (user.guests !== candidate.guests) {
        return { theme: "guests",
          difference: user.guests === 1 || candidate.guests === 1 ?
            `Частота гостей: твой ответ — «${option("guests", user.guests)}», ответ кандидата — «${option("guests", candidate.guests)}».` :
            `Ты приглашаешь гостей ${option("guests", user.guests).toLowerCase()}, а кандидат — ${option("guests", candidate.guests).toLowerCase()}.`,
          question: "За сколько времени нужно предупреждать друг друга о гостях?" };
      }
      if (user.overnightGuests !== candidate.overnightGuests) {
        return { theme: "guests",
          difference: `Ночёвки гостей: твой ответ — «${option("overnightGuests", user.overnightGuests)}», ответ кандидата — «${option("overnightGuests", candidate.overnightGuests)}».`,
          question: "Как заранее согласовывать ночёвки гостей?" };
      }
      return null;
    }
    if (user[field] === candidate[field]) return null;
    if (field === "quietAfter") {
      const first = option(field, user[field]);
      const second = option(field, candidate[field]);
      return { theme: field,
        difference: user[field] === 6 || candidate[field] === 6 ?
          `Твой ответ о времени тишины — «${first}», ответ кандидата — «${second}».` :
          `Тебе нужна тишина с ${first}, а кандидату — с ${second}.`,
        question: "С какого времени вы готовы соблюдать тишину?" };
    }
    const LABELS = {
      bedtime: ["времени отхода ко сну", "Когда вам обоим нужна тишина перед сном?"],
      wakeTime: ["времени пробуждения", "Как учитывать разные часы пробуждения?"],
      cleaning: ["частоты уборки общих помещений", "Как распределить уборку общих помещений?"],
      dishes: ["мытья посуды", "Когда каждый будет мыть свою посуду?"],
      homeWorkDays: ["работы или учёбы дома", "Как согласовывать использование пространства для работы и учёбы?"],
      foodModel: ["покупки продуктов", "Какие продукты покупать вместе?"],
      personalItemsRule: ["использования личных вещей", "Какими вещами можно пользоваться по договорённости?"],
      smokingTolerance: ["отношения к курению соседа", "Какие правила в отношении курения соседа вам обоим приемлемы?"],
      petTolerance: ["отношения к питомцам соседа", "Как обсудить допустимость питомцев для вас обоих?"]
    };
    const [label, question] = LABELS[field];
    return { theme: field,
      difference: `В вопросе ${label}: твой ответ — «${option(field, user[field])}», ответ кандидата — «${option(field, candidate[field])}».`,
      question };
  }

  function scenarioIssues(result) {
    return result.scenarioBreakdown.filter(item => item.relation !== "same")
      .sort((left, right) => (left.relation === "tension" ? 0 : 1) -
        (right.relation === "tension" ? 0 : 1) ||
        SCENARIO_IDS.indexOf(left.id) - SCENARIO_IDS.indexOf(right.id))
      .map(item => {
        const scenario = window.RoomMatchScenarios.find(day => day.id === item.id);
        const first = scenario.options.find(answer => answer.value === item.userChoice).label;
        const second = scenario.options.find(answer => answer.value === item.candidateChoice).label;
        return { theme: item.id,
          difference: `В ситуации «${scenario.title}» твой ответ — «${first}», ответ кандидата — «${second}».`,
          question: SCENARIO_QUESTIONS[item.id] };
      });
  }

  function orderedIssues(user, candidate, result) {
    const issues = new Map();
    for (const field of DIFFERENCE_ORDER) {
      const item = issue(field, user, candidate, result);
      if (item && !issues.has(item.theme)) issues.set(item.theme, item);
    }
    const ordered = [];
    for (const priority of user.priorities) {
      const item = issues.get(PRIORITY_FIELDS[priority]);
      if (item) {
        ordered.push(item);
        issues.delete(item.theme);
      }
    }
    const habitIssues = [...ordered, ...issues.values()];
    const mentionedThemes = new Set(habitIssues.map(item => item.theme));
    const scenario = scenarioIssues(result).filter(item =>
      !mentionedThemes.has(SCENARIO_THEMES[item.theme]));
    const usedScenarioThemes = new Set();
    return [...habitIssues, ...scenario.filter(item => {
      const theme = SCENARIO_THEMES[item.theme];
      if (usedScenarioThemes.has(theme)) return false;
      usedScenarioThemes.add(theme);
      return true;
    })];
  }

  function matches(user, candidate, result) {
    const texts = [];
    // Choose concise representatives rather than repeat several facts from one category.
    if (user.bedtime === candidate.bedtime) {
      texts.push("Вы предпочитаете похожее время отхода ко сну.");
    }
    if (user.foodModel === candidate.foodModel) {
      texts.push("Вам подходит одинаковый подход к покупке общих продуктов.");
    }
    if (texts.length < 2) {
      for (const field of HABIT_FIELDS) {
        if (["bedtime", "foodModel"].includes(field) || user[field] !== candidate[field]) continue;
        texts.push(`Оба выбрали «${option(field, user[field])}» в вопросе «${window.RoomMatchQuestions[field].label}».`);
        if (texts.length === 2) break;
      }
    }
    if (texts.length < 2) {
      for (const item of result.scenarioBreakdown) {
        if (item.relation !== "same") continue;
        const scenario = window.RoomMatchScenarios.find(day => day.id === item.id);
        texts.push(`В ситуации «${scenario.title}» вы выбрали один и тот же вариант: «${scenario.options[item.userChoice - 1].label}»`);
        if (texts.length === 2) break;
      }
    }
    return texts.slice(0, 3);
  }

  function questions(issues) {
    const selected = issues.slice(0, 3).map(item => item.question);
    const themes = new Set(issues.slice(0, 3).map(item =>
      SCENARIO_THEMES[item.theme] || item.theme));
    const neutral = [
      ["cleaning", "Как распределим уборку?"],
      ["guests", "Как будем заранее обсуждать гостей?"]
    ];
    for (const [theme, text] of neutral) {
      if (selected.length >= 2) break;
      if (!themes.has(theme)) {
        selected.push(text);
        themes.add(theme);
      }
    }
    return selected;
  }

  function headline(result, issues) {
    if (result.score === 100 && issues.length === 0) return "Ответы совпадают; обсудите детали совместного быта.";
    if (result.score >= 80) return "Много общего, но есть детали, которые стоит обсудить.";
    if (result.score >= 50) return "Есть совпадения и различия, которые стоит обсудить.";
    return "Ответы заметно различаются; обсудите важные условия заранее.";
  }

  function suggestion(item, result) {
    const common = `${money(result.commonBudget.min)}–${money(result.commonBudget.max)} ₽`;
    const byTheme = {
      budget: [`Выбрать сумму аренды на одного человека в месяц в пределах ${common} без коммунальных платежей.`,
        `Предложение к обсуждению: выбрать сумму аренды на одного человека в месяц в пределах ${common} без коммунальных платежей.`],
      district: ["Сравнить районы из общего допустимого списка.",
        "Предложение к обсуждению: определить подходящие обоим районы."],
      bedtime: ["Обсудить разные интервалы отхода ко сну.",
        "Предложение к обсуждению: согласовать тишину перед сном."],
      wakeTime: ["Учесть разные часы пробуждения.",
        "Предложение к обсуждению: обозначить тихие часы утром."],
      cleaning: ["Согласовать частоту уборки общих помещений.",
        "Предложение к обсуждению: определить график уборки общих помещений."],
      dishes: ["Обсудить срок мытья своей посуды.",
        "Предложение к обсуждению: договориться, когда каждый моет свою посуду."],
      homeWorkDays: ["Согласовать использование пространства для работы и учёбы дома.",
        "Предложение к обсуждению: заранее отмечать время важных занятий и звонков."],
      foodModel: ["Определить, какие продукты покупать отдельно и вместе.",
        "Предложение к обсуждению: составить список возможных общих покупок."],
      personalItemsRule: ["Уточнить правила использования личных вещей.",
        "Предложение к обсуждению: обозначить личные и общие вещи."],
      smokingTolerance: ["Уточнить допустимые правила в отношении курения соседа.",
        "Предложение к обсуждению: зафиксировать допустимые места для курения, если тема возникнет."],
      petTolerance: ["Сравнить ответы о допустимости питомцев соседа.",
        "Предложение к обсуждению: обсудить условия совместного проживания с питомцем, если это потребуется."]
    };
    if (byTheme[item.theme]) return byTheme[item.theme];
    const scenario = window.RoomMatchScenarios.find(day => day.id === item.theme);
    return [`Обсудить разные ответы в ситуации «${scenario.title}».`,
      `Предложение к обсуждению: согласовать действия для ситуации «${scenario.title}».`];
  }

  function prepared(user, candidate, result) {
    validated(user, candidate, result);
    if (!result.eligible) {
      return { candidateId: result.candidateId, eligible: false, score: null,
        blockers: [...result.blockers], blockerCodes: [...result.blockerCodes] };
    }
    const allIssues = orderedIssues(user, candidate, result);
    return { candidateId: result.candidateId, eligible: true, score: result.score,
      headline: headline(result, allIssues),
      categoryScores: result.categoryScores.map(item => ({ ...item, factors: [...item.factors] })),
      matches: matches(user, candidate, result),
      differences: allIssues.slice(0, 3).map(item => item.difference),
      questions: questions(allIssues), allIssues };
  }

  function buildSummary(user, candidate, result) {
    const report = prepared(user, candidate, result);
    if (!report.eligible) return report;
    const { allIssues, ...summary } = report;
    return summary;
  }

  function buildDetails(user, candidate, result) {
    const report = prepared(user, candidate, result);
    if (!report.eligible) return report;
    const { allIssues, headline, ...summary } = report;
    const has = theme => allIssues.some(item =>
      (SCENARIO_THEMES[item.theme] || item.theme) === theme);
    const recommendations = [];
    const agreementsDraft = [];
    if (has("quietAfter")) {
      recommendations.push("Обсудить общие часы тишины.");
    }
    if (has("guests")) {
      recommendations.push("Согласовать правила приглашения гостей.");
      agreementsDraft.push("Предложение к обсуждению: заранее предупреждать о визитах гостей.");
    }
    if (has("quietAfter")) {
      agreementsDraft.push("Предложение к обсуждению: выбрать удобное обоим время тишины.");
    }
    for (const item of allIssues) {
      if (recommendations.length >= 2 && agreementsDraft.length >= 2) break;
      if (!["quietAfter", "guests"].includes(item.theme)) {
        const [recommendation, agreement] = suggestion(item, result);
        if (recommendations.length < 2) recommendations.push(recommendation);
        if (agreementsDraft.length < 2) agreementsDraft.push(agreement);
      }
    }
    const fallback = [
      ["cleaning", "Обсудить распределение уборки общих помещений.",
        "Предложение к обсуждению: определить порядок уборки общих помещений."],
      ["guests", "Обсудить порядок приглашения гостей.",
        "Предложение к обсуждению: заранее обсуждать приглашение гостей."],
      ["sundayConflicts", "Обсудить удобный способ решения бытовых разногласий.",
        "Предложение к обсуждению: выбрать способ обсуждения бытовых разногласий."]
    ];
    for (const [theme, recommendation, agreement] of fallback) {
      if (has(theme)) continue;
      if (recommendations.length < 2) recommendations.push(recommendation);
      if (agreementsDraft.length < 2) agreementsDraft.push(agreement);
    }
    return {
      ...summary, habitScore: result.habitScore, scenarioScore: result.scenarioScore,
      habitsBreakdown: result.habitsBreakdown.map(item => ({ ...item })),
      scenarioBreakdown: result.scenarioBreakdown.map(item => ({ ...item })),
      preferenceDifferences: result.preferenceDifferences.map(item => ({ ...item })),
      priorityWarnings: result.priorityWarnings.map(item => ({ ...item })),
      recommendations, agreementsDraft
    };
  }

  window.RoomMatchReport = { buildSummary, buildDetails };
})();

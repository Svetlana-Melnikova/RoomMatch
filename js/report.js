(function () {
  "use strict";

  const SCENARIO_IDS = ["mondayMissedCleaning", "tuesdayPersonalItems",
    "wednesdayUnapprovedExpense", "thursdaySharedRoom", "fridayRepeatQuiet",
    "saturdayIllness", "sundayFutureRules"];
  const CATEGORIES = [
    ["rhythmNoise", ["bedtime", "wakeTime", "quietAfter"]],
    ["cleanliness", ["cleaning", "dishes"]],
    ["guestBoundaries", ["guests", "overnightGuests", "personalItemsRule"]],
    ["sharedFinances", ["foodModel"]],
    ["homeWork", ["homeWorkDays"]]
  ];
  const BLOCKER_CODES = ["CITY_MISMATCH", "DISTRICTS_DISJOINT", "BUDGET_DISJOINT",
    "AGE_USER_REJECTS_CANDIDATE", "AGE_CANDIDATE_REJECTS_USER",
    "SEX_USER_REJECTS_CANDIDATE", "SEX_CANDIDATE_REJECTS_USER",
    "HOUSING_FORMAT_MISMATCH", "MOVE_IN_TIMING_MISMATCH"];
  const FIELD_QUESTIONS = {
    budget: "Какую сумму аренды на человека в месяц без коммунальных платежей выбрать?",
    district: "Какие из общих районов подходят вам обоим?",
    housingFormat: "Как распределить поиск и предложение комнаты?",
    moveInTiming: "Когда вам обоим удобно заселиться?",
    bedtime: "Как учитывать разное время отхода ко сну?",
    wakeTime: "Как учитывать разное время пробуждения?",
    quietAfter: "С какого времени соблюдать тишину?",
    cleaning: "Как распределить уборку?",
    dishes: "Когда каждый будет мыть посуду?",
    guests: "Как заранее согласовывать гостей и ночёвки?",
    personalItemsRule: "Какими личными вещами можно пользоваться?",
    foodModel: "Какие продукты покупать вместе?",
    homeWorkDays: "Как согласовать работу и учёбу дома?",
    smokingTolerance: "Какие правила в отношении курения соседа приемлемы?",
    petTolerance: "Какие условия проживания с питомцем приемлемы?"
  };
  const SCENARIO_QUESTIONS = {
    mondayMissedCleaning: "Как поступать при пропущенной уборке?",
    tuesdayPersonalItems: "Как обсуждать использование личных вещей?",
    wednesdayUnapprovedExpense: "Как согласовывать общие расходы?",
    thursdaySharedRoom: "Как делить время в общей комнате?",
    fridayRepeatQuiet: "Как обсуждать повторное нарушение тишины?",
    saturdayIllness: "Как поддерживать друг друга в трудную неделю?",
    sundayFutureRules: "Как пересматривать общие правила?"
  };
  const PRIORITY_THEMES = {
    budget: "budget", district: "district", quiet: "quietAfter",
    cleaning: "cleaning", guests: "guests", smoking: "smokingTolerance",
    pets: "petTolerance", personalItems: "personalItemsRule"
  };
  const SCENARIO_THEMES = {
    mondayMissedCleaning: "cleaning", tuesdayPersonalItems: "personalItemsRule",
    thursdaySharedRoom: "homeWorkDays", fridayRepeatQuiet: "quietAfter"
  };

  function record(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }
  function fail(code, details) {
    const error = new TypeError("Некорректные данные отчёта");
    error.code = code;
    error.details = details;
    throw error;
  }
  function invalid(path) {
    fail("INVALID_MATCH_RESULT", { [path]: "Некорректная структура результата" });
  }
  function validScore(value) {
    return Number.isInteger(value) && value >= 0 && value <= 100;
  }
  function validCandidateId(id) {
    if (typeof id !== "string") return false;
    const match = /^candidate-(\d+)$/.exec(id);
    if (!match) return false;
    const number = Number(match[1]);
    return number >= 1 && number <= 4050 &&
      id === `candidate-${String(number).padStart(2, "0")}`;
  }
  function assertProfile(profile, role) {
    const check = window.RoomMatchMatching.validateProfile(profile);
    if (!check.valid || (role === "user" ? profile.id !== "user-local" :
      !validCandidateId(profile.id))) {
      if (check.valid) check.errors.id = "Недопустимый идентификатор для этой роли";
      fail(role === "user" ? "INVALID_USER_PROFILE" : "INVALID_CANDIDATE_PROFILE",
        check.errors);
    }
  }
  function assertResult(result, user, candidate) {
    if (!record(result)) invalid("$");
    if (!validCandidateId(result.candidateId)) invalid("candidateId");
    if (typeof result.eligible !== "boolean") invalid("eligible");
    if (!Array.isArray(result.blockerCodes) ||
      result.blockerCodes.some((code, index) => !BLOCKER_CODES.includes(code) ||
        (index && BLOCKER_CODES.indexOf(code) <=
          BLOCKER_CODES.indexOf(result.blockerCodes[index - 1])))) invalid("blockerCodes");
    if (!Array.isArray(result.blockers) || result.blockers.length !==
      result.blockerCodes.length || result.blockers.some(value =>
      typeof value !== "string" || !value.trim())) invalid("blockers");
    for (const field of ["categoryScores", "habitsBreakdown", "scenarioBreakdown",
      "preferenceDifferences", "priorityWarnings", "missingData"]) {
      if (!Array.isArray(result[field])) invalid(field);
    }
    if (result.stage !== (user.scenarioAnswers === null ? "preliminary" : "full") ||
      result.scoreKind !== (user.scenarioAnswers === null ? "H" : "S")) invalid("stage");
    if (!result.eligible) {
      for (const field of ["score", "preliminaryScore", "conflictScore",
        "finalScore", "individualWeightedScores", "habitScore", "scenarioScore",
        "commonBudget", "commonDistrictSelection"]) {
        if (result[field] !== null) invalid(field);
      }
      if (!result.blockerCodes.length) invalid("blockerCodes");
      for (const field of ["categoryScores", "habitsBreakdown", "scenarioBreakdown",
        "preferenceDifferences", "priorityWarnings", "missingData"]) {
        if (result[field].length) invalid(field);
      }
    } else {
      if (result.blockerCodes.length || !validScore(result.score) ||
        !validScore(result.preliminaryScore) ||
        result.habitScore !== result.preliminaryScore) invalid("score");
      const full = user.scenarioAnswers !== null;
      if (full ? (!validScore(result.finalScore) || result.score !== result.finalScore ||
        typeof result.conflictScore !== "number" ||
        !Number.isFinite(result.conflictScore) || result.conflictScore < 0 ||
        result.conflictScore > 100 || result.scenarioScore !== result.conflictScore) :
        (result.finalScore !== null || result.conflictScore !== null ||
        result.scenarioScore !== null || result.score !== result.preliminaryScore)) {
        invalid("finalScore");
      }
      if (!record(result.individualWeightedScores) ||
        !["user", "candidate"].every(key =>
          typeof result.individualWeightedScores[key] === "number" &&
          Number.isFinite(result.individualWeightedScores[key]) &&
          result.individualWeightedScores[key] >= 0 &&
          result.individualWeightedScores[key] <= 100)) invalid("individualWeightedScores");
      if (!record(result.commonBudget) ||
        result.commonBudget.min !== Math.max(user.budgetMin, candidate.budgetMin) ||
        result.commonBudget.max !== Math.min(user.budgetMax, candidate.budgetMax)) {
        invalid("commonBudget");
      }
      if (!record(result.commonDistrictSelection) ||
        !Array.isArray(result.commonDistrictSelection.districtIds)) {
        invalid("commonDistrictSelection");
      }
      if (result.categoryScores.length !== CATEGORIES.length) invalid("categoryScores");
      result.categoryScores.forEach((item, index) => {
        if (!record(item) || item.id !== CATEGORIES[index][0] ||
          !validScore(item.score) || !Array.isArray(item.factors) ||
          JSON.stringify(item.factors) !== JSON.stringify(CATEGORIES[index][1].filter(field =>
            field !== "overnightGuests" || (user.guests !== 1 && candidate.guests !== 1)))) {
          invalid(`categoryScores.${index}`);
        }
      });
      const expectedFields = result.categoryScores.flatMap(item => item.factors);
      if (result.habitsBreakdown.length !== expectedFields.length) invalid("habitsBreakdown");
      result.habitsBreakdown.forEach((item, index) => {
        if (!record(item) || item.field !== expectedFields[index] ||
          item.userValue !== user[item.field] ||
          item.candidateValue !== candidate[item.field] ||
          typeof item.factor !== "number" || !Number.isFinite(item.factor) ||
          item.factor < 0 || item.factor > 1) invalid(`habitsBreakdown.${index}`);
      });
      if (result.scenarioBreakdown.length !== (full ? 7 : 0)) invalid("scenarioBreakdown");
      result.scenarioBreakdown.forEach((item, index) => {
        if (!record(item) || item.id !== SCENARIO_IDS[index] ||
          item.userChoice !== user.scenarioAnswers[item.id] ||
          item.candidateChoice !== candidate.scenarioAnswers[item.id] ||
          ![50, 75, 100].includes(item.score) ||
          item.relation !== (item.score === 100 ? "same" :
            item.score === 75 ? "close" : "different")) {
          invalid(`scenarioBreakdown.${index}`);
        }
      });
      for (const item of result.preferenceDifferences) {
        if (!record(item) || !["smokingTolerance", "petTolerance"].includes(item.field) ||
          item.userValue !== user[item.field] ||
          item.candidateValue !== candidate[item.field] ||
          item.userValue === item.candidateValue) invalid("preferenceDifferences");
      }
      if (result.priorityWarnings.some(item => !record(item) ||
        !Object.hasOwn(PRIORITY_THEMES, item.field) ||
        !["user", "candidate", "both"].includes(item.owner) ||
        !Object.hasOwn(item, "userValue") || !Object.hasOwn(item, "candidateValue"))) {
        invalid("priorityWarnings");
      }
      if (result.missingData.length) invalid("missingData");
    }
    if (result.candidateId !== candidate.id) {
      fail("MISMATCHED_RESULT", {
        expectedCandidateId: candidate.id, actualCandidateId: result.candidateId
      });
    }
  }
  function option(field, value) {
    return window.RoomMatchQuestions[field].options.find(item =>
      item.value === value).label;
  }
  function money(value) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }
  function fieldText(field, user, candidate) {
    if (field === "budget") return `Бюджет: ты — ${money(user.budgetMin)}–${money(user.budgetMax)} ₽, кандидат — ${money(candidate.budgetMin)}–${money(candidate.budgetMax)} ₽ на человека в месяц.`;
    if (field === "district") {
      const city = window.RoomMatchGeo.find(item => item.id === user.cityId);
      const names = profile => profile.districtSelection.mode === "all" ?
        "любой район" : profile.districtSelection.districtIds.map(id =>
          city.divisions.find(item => item.id === id).name).join(", ");
      return `Районы: ты — ${names(user)}, кандидат — ${names(candidate)}.`;
    }
    if (field === "housingFormat" || field === "moveInTiming") {
      return `${window.RoomMatchQuestions[field].label}: твой ответ — «${option(field, user[field])}», ответ кандидата — «${option(field, candidate[field])}».`;
    }
    const theme = field === "smokingTolerance" ? "отношения к курению соседа" :
      field === "petTolerance" ? "отношения к питомцам соседа" :
      window.RoomMatchQuestions[field].label;
    return `В вопросе ${theme}: твой ответ — «${option(field, user[field])}», ответ кандидата — «${option(field, candidate[field])}».`;
  }
  function different(field, user, candidate) {
    if (field === "budget") return user.budgetMin !== candidate.budgetMin ||
      user.budgetMax !== candidate.budgetMax;
    if (field === "district") {
      const left = user.districtSelection;
      const right = candidate.districtSelection;
      return left.mode !== right.mode || left.districtIds.length !== right.districtIds.length ||
        left.districtIds.some(id => !right.districtIds.includes(id));
    }
    return user[field] !== candidate[field];
  }
  function issues(user, candidate, result) {
    const fields = ["budget", "district", "moveInTiming",
      ...CATEGORIES.flatMap(item => item[1]), "smokingTolerance", "petTolerance"];
    const seen = new Set();
    const ordered = [...user.priorities.map(id => PRIORITY_THEMES[id]),
      ...fields].filter(field => {
      const theme = field === "overnightGuests" ? "guests" : field;
      if (seen.has(theme) || !different(field, user, candidate)) return false;
      seen.add(theme);
      return true;
    }).map(field => ({
      theme: field === "overnightGuests" ? "guests" : field,
      difference: fieldText(field, user, candidate),
      question: FIELD_QUESTIONS[field === "overnightGuests" ? "guests" : field]
    }));
    if (result.stage === "full") {
      for (const item of result.scenarioBreakdown) {
        if (item.relation === "same") continue;
        if (seen.has(SCENARIO_THEMES[item.id])) continue;
        const scenario = window.RoomMatchScenarios.find(day => day.id === item.id);
        const first = scenario.options.find(choice => choice.value === item.userChoice).label;
        const second = scenario.options.find(choice => choice.value === item.candidateChoice).label;
        ordered.push({
          theme: item.id,
          difference: `Ситуация «${scenario.title}»: твой ответ — «${first}», ответ кандидата — «${second}».`,
          question: SCENARIO_QUESTIONS[item.id]
        });
      }
    }
    return ordered;
  }
  function matches(user, candidate, result) {
    const fields = CATEGORIES.flatMap(item => item[1]).filter(field =>
      field !== "overnightGuests" || (user.guests !== 1 && candidate.guests !== 1));
    const found = fields.filter(field => user[field] === candidate[field]).slice(0, 2)
      .map(field => `Оба выбрали «${option(field, user[field])}» в вопросе «${window.RoomMatchQuestions[field].label}».`);
    if (result.stage === "full" && found.length < 2) {
      for (const item of result.scenarioBreakdown) {
        if (item.relation !== "same") continue;
        const scenario = window.RoomMatchScenarios.find(day => day.id === item.id);
        found.push(`В ситуации «${scenario.title}» оба выбрали «${scenario.options[item.userChoice - 1].label}».`);
        if (found.length === 2) break;
      }
    }
    return found;
  }
  function summary(user, candidate, result) {
    assertProfile(user, "user");
    assertProfile(candidate, "candidate");
    assertResult(result, user, candidate);
    if (!result.eligible) return {
      candidateId: result.candidateId, eligible: false, score: null,
      blockerCodes: [...result.blockerCodes], blockers: [...result.blockers]
    };
    const all = issues(user, candidate, result);
    const questions = [];
    const themes = new Set();
    for (const item of all) {
      if (questions.length === 3) break;
      if (themes.has(item.theme)) continue;
      themes.add(item.theme);
      questions.push(item.question);
    }
    for (const [theme, question] of [["cleaning", "Как распределить уборку?"],
      ["guests", "Как заранее обсуждать гостей?"],
      ["sundayFutureRules", "Как пересматривать правила совместного проживания?"]]) {
      if (questions.length >= 2) break;
      if (!themes.has(theme)) questions.push(question);
    }
    return {
      candidateId: result.candidateId, eligible: true,
      stage: result.stage, scoreKind: result.scoreKind, score: result.score,
      preliminaryScore: result.preliminaryScore, conflictScore: result.conflictScore,
      finalScore: result.finalScore,
      headline: result.stage === "preliminary" ?
        "Предварительное сходство известных привычек; условия совместной жизни стоит обсудить." :
        "Сходство привычек и решений в семи ситуациях; условия совместной жизни стоит обсудить.",
      categoryScores: result.categoryScores.map(item => ({ ...item, factors: [...item.factors] })),
      matches: matches(user, candidate, result),
      differences: all.slice(0, 3).map(item => item.difference),
      questions, priorityWarnings: result.priorityWarnings.map(item => ({ ...item }))
    };
  }
  function buildSummary(user, candidate, result) {
    return summary(user, candidate, result);
  }
  function buildDetails(user, candidate, result) {
    const brief = summary(user, candidate, result);
    if (!brief.eligible) return brief;
    const all = issues(user, candidate, result);
    const selected = all.slice(0, 3);
    const recommendations = selected.map(item => `Обсудить: ${item.question}`);
    const agreementsDraft = selected.map(item =>
      `Предложение к обсуждению: ${item.question}`);
    if (!agreementsDraft.length) agreementsDraft.push(
      "Предложение к обсуждению: определить удобный порядок общих дел.");
    return {
      ...brief,
      habitsBreakdown: result.habitsBreakdown.map(item => ({ ...item })),
      scenarioBreakdown: result.scenarioBreakdown.map(item => ({ ...item })),
      preferenceDifferences: result.preferenceDifferences.map(item => ({ ...item })),
      individualWeightedScores: { ...result.individualWeightedScores },
      missingData: [...result.missingData],
      categoryAnswers: CATEGORIES.map(([id, fields]) => ({ id,
        answers: fields.filter(field => field !== "overnightGuests" ||
          (user.guests !== 1 && candidate.guests !== 1)).map(field => ({
          field, userValue: user[field], candidateValue: candidate[field],
          userLabel: option(field, user[field]), candidateLabel: option(field, candidate[field])
        })) })),
      recommendations, agreementsDraft
    };
  }
  window.RoomMatchReport = { buildSummary, buildDetails };
})();

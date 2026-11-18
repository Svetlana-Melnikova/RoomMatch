(function () {
  "use strict";

  const SCENARIO_IDS = ["mondayCleaning", "tuesdayGuests", "wednesdaySleep",
    "thursdayWorkStudy", "fridayExpenses", "saturdayBelongings", "sundayConflicts"];
  const ANSWER_LIMITS = {
    bedtime: 4, wakeTime: 4, quietAfter: 6, cleaning: 4, dishes: 4,
    guests: 4, overnightGuests: 4, homeWorkDays: 4, smokingTolerance: 4,
    petTolerance: 5, foodModel: 4, personalItemsRule: 3
  };
  const FACTOR_GROUPS = [
    { id: "rhythm", label: "Режим дня", factors: ["bedtime", "wakeTime", "quietAfter"] },
    { id: "houseRoutine", label: "Бытовые привычки",
      factors: ["cleaning", "dishes", "guests", "overnightGuests", "homeWorkDays"] },
    { id: "sharedRules", label: "Совместные правила", factors: ["foodModel", "personalItemsRule"] }
  ];
  const FACTOR_FIELDS = FACTOR_GROUPS.flatMap(group => group.factors);
  const PRIORITY_IDS = new Set(["budget", "district", "quiet", "cleaning", "guests",
    "smoking", "pets", "personalItems"]);
  const PROFILE_FIELDS = new Set(["schemaVersion", "id", "displayName", "age", "sex",
    "preferredAgeMin", "preferredAgeMax", "preferredSex", "cityId", "districtSelection",
    "budgetMin", "budgetMax", "bedtimeExact", "priorities", "scenarioAnswers", "aboutMe",
    ...Object.keys(ANSWER_LIMITS)]);
  const REQUIRED_FIELDS = [...PROFILE_FIELDS].filter(field => field !== "aboutMe");
  const TENSION_PAIRS = {
    mondayCleaning: new Set(["1-4"]),
    tuesdayGuests: new Set(["2-3", "3-4"]),
    wednesdaySleep: new Set(["1-3", "3-4"]),
    thursdayWorkStudy: new Set(),
    fridayExpenses: new Set(["2-4"]),
    saturdayBelongings: new Set(["1-4", "3-4"]),
    sundayConflicts: new Set()
  };
  const BLOCKER_TEXT = {
    CITY_MISMATCH: "Не совпадают города",
    DISTRICTS_DISJOINT: "Не совпадают выбранные районы",
    BUDGET_DISJOINT: "Нет общего диапазона аренды",
    AGE_USER_REJECTS_CANDIDATE: "Возраст кандидата вне выбранного диапазона",
    AGE_CANDIDATE_REJECTS_USER: "Возраст пользователя вне диапазона кандидата",
    SEX_USER_REJECTS_CANDIDATE: "Пол кандидата не подходит вашему предпочтению",
    SEX_CANDIDATE_REJECTS_USER: "Ваш пол не подходит предпочтению кандидата"
  };
  const PRIORITY_TEXT = {
    budget: "Для тебя важен бюджет: диапазоны различаются, но пересекаются.",
    district: "Для тебя важен район: выбранные территории различаются, но пересекаются.",
    quiet: "Для тебя важна тишина: выбранные часы различаются.",
    cleaning: "Для тебя важна уборка: выбранная частота различается.",
    guests: "Гости для тебя важны: вы указали разную частоту визитов.",
    smoking: "Для тебя важно отношение к курению: предпочтения различаются.",
    pets: "Для тебя важно отношение к животным: предпочтения различаются.",
    personalItems: "Для тебя важны личные вещи: выбранные правила различаются."
  };

  function isPlainObject(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }

  function setError(errors, path, message) {
    Object.defineProperty(errors, path, { value: message, enumerable: true,
      configurable: true, writable: true });
  }

  function integerInRange(value, minimum, maximum) {
    return Number.isInteger(value) && value >= minimum && value <= maximum;
  }

  function exactTimeMatches(bedtime, value) {
    if (value === null) return true;
    if (typeof value !== "string" || !/^\d{2}:(00|30)$/.test(value)) return false;
    const hour = Number(value.slice(0, 2));
    if (hour > 23) return false;
    const minute = hour * 60 + Number(value.slice(3));
    if (bedtime === 1) return minute >= 360 && minute <= 1350;
    if (bedtime === 2) return minute >= 1380 || minute <= 60;
    if (bedtime === 3) return minute >= 90 && minute <= 330;
    return false;
  }

  function validateProfile(profile) {
    if (!isPlainObject(profile)) {
      return { valid: false, errors: { $: "Ожидается объект анкеты" } };
    }
    const errors = {};
    for (const key of Object.keys(profile)) {
      if (!PROFILE_FIELDS.has(key)) setError(errors, key, "Неизвестное поле анкеты");
    }
    for (const key of REQUIRED_FIELDS) {
      if (!Object.hasOwn(profile, key)) setError(errors, key, "Заполните обязательное поле");
    }
    if (profile.schemaVersion !== 4) {
      setError(errors, "schemaVersion", "Ожидается версия анкеты 4");
    }
    if (typeof profile.id !== "string" ||
        (profile.id !== "user-local" && !/^candidate-(0[1-9]|[1-4]\d|50)$/.test(profile.id))) {
      setError(errors, "id", "Укажите допустимый идентификатор анкеты");
    }
    if (typeof profile.displayName !== "string" ||
        profile.displayName.trim().length < 2 || profile.displayName.trim().length > 30) {
      setError(errors, "displayName", "Введите псевдоним длиной 2–30 символов");
    }
    if (!integerInRange(profile.age, 18, 100)) {
      setError(errors, "age", "Укажите возраст от 18 до 100 лет");
    }
    if (profile.sex !== "male" && profile.sex !== "female") {
      setError(errors, "sex", "Укажите свой пол");
    }
    for (const field of ["preferredAgeMin", "preferredAgeMax"]) {
      if (!integerInRange(profile[field], 18, 100)) {
        setError(errors, field, "Укажите допустимую границу возраста от 18 до 100 лет");
      }
    }
    if (integerInRange(profile.preferredAgeMin, 18, 100) &&
        integerInRange(profile.preferredAgeMax, 18, 100) &&
        profile.preferredAgeMin > profile.preferredAgeMax) {
      setError(errors, "preferredAgeMin", "Минимальный возраст не должен превышать максимальный");
      setError(errors, "preferredAgeMax", "Максимальный возраст не должен быть меньше минимального");
    }
    if (!["male", "female", "any"].includes(profile.preferredSex)) {
      setError(errors, "preferredSex", "Выберите предпочтительный пол соседа");
    }

    const geo = Array.isArray(window.RoomMatchGeo) ? window.RoomMatchGeo : [];
    const city = geo.find(item => item.id === profile.cityId);
    if (!city) setError(errors, "cityId", "Выберите город из справочника");
    const selection = profile.districtSelection;
    if (!isPlainObject(selection)) {
      setError(errors, "districtSelection", "Выберите районы или любой район города");
    } else {
      for (const key of Object.keys(selection)) {
        if (key !== "mode" && key !== "districtIds") {
          setError(errors, `districtSelection.${key}`, "Неизвестное поле выбора районов");
        }
      }
      if (selection.mode !== "all" && selection.mode !== "selected") {
        setError(errors, "districtSelection.mode", "Выберите режим поиска районов");
      }
      if (!Array.isArray(selection.districtIds)) {
        setError(errors, "districtSelection.districtIds", "Укажите список районов");
      } else {
        const ids = selection.districtIds;
        const activeIds = new Set(city?.divisions.filter(item => item.status === "active").map(item => item.id) || []);
        if ((selection.mode === "all" && ids.length !== 0) ||
            (selection.mode === "selected" && ids.length === 0) ||
            ids.length > (city?.divisions.length || 0) ||
            new Set(ids).size !== ids.length ||
            Array.from({ length: ids.length }, (_, index) =>
              !Object.hasOwn(ids, index) || typeof ids[index] !== "string" ||
              !activeIds.has(ids[index])).some(Boolean)) {
          setError(errors, "districtSelection.districtIds",
            selection.mode === "selected" && ids.length === 0 ?
              "Выберите хотя бы один район" : "Укажите допустимые районы выбранного города");
        }
      }
    }
    for (const field of ["budgetMin", "budgetMax"]) {
      if (!integerInRange(profile[field], 5000, 700000)) {
        setError(errors, field, "Введите целую сумму от 5 000 до 700 000 ₽");
      }
    }
    if (integerInRange(profile.budgetMin, 5000, 700000) &&
        integerInRange(profile.budgetMax, 5000, 700000) &&
        profile.budgetMin > profile.budgetMax) {
      setError(errors, "budgetMin", "Минимальный бюджет не должен превышать максимальный");
      setError(errors, "budgetMax", "Максимальный бюджет не должен быть меньше минимального");
    }
    for (const [field, maximum] of Object.entries(ANSWER_LIMITS)) {
      if (!integerInRange(profile[field], 1, maximum)) {
        setError(errors, field, "Выберите допустимый ответ");
      }
    }
    if (profile.guests === 1 && profile.overnightGuests !== 1) {
      setError(errors, "overnightGuests", "Если гостей нет, ночёвки должны быть «Никогда»");
    }
    if (!Object.hasOwn(profile, "bedtimeExact") ||
        (profile.bedtime === 4 ? profile.bedtimeExact !== null :
          !exactTimeMatches(profile.bedtime, profile.bedtimeExact))) {
      setError(errors, "bedtimeExact", "Укажите время с шагом 30 минут в выбранном интервале или null");
    }
    const priorities = profile.priorities;
    if (!Array.isArray(priorities) || priorities.length > 3 ||
        new Set(priorities).size !== priorities.length ||
        Array.from({ length: priorities.length }, (_, index) =>
          !Object.hasOwn(priorities, index) || !PRIORITY_IDS.has(priorities[index])).some(Boolean)) {
      setError(errors, "priorities", "Выберите до трёх разных принципиальных условий");
    }
    const answers = profile.scenarioAnswers;
    if (!isPlainObject(answers)) {
      setError(errors, "scenarioAnswers", "Ответы на семь историй должны быть объектом");
    } else {
      for (const key of Object.keys(answers)) {
        if (!SCENARIO_IDS.includes(key)) {
          setError(errors, `scenarioAnswers.${key}`, "Неизвестная история");
        }
      }
      for (const id of SCENARIO_IDS) {
        if (!integerInRange(answers[id], 1, 4)) {
          setError(errors, `scenarioAnswers.${id}`, "Выберите ответ");
        }
      }
    }
    if (Object.hasOwn(profile, "aboutMe") &&
        (typeof profile.aboutMe !== "string" || profile.aboutMe.length > 300)) {
      setError(errors, "aboutMe", "Введите текст до 300 символов");
    }
    return { valid: Object.keys(errors).length === 0, errors };
  }

  function profileError(code, details, extra) {
    const error = new TypeError("Некорректная анкета");
    error.code = code;
    error.details = details;
    if (extra) Object.assign(error, extra);
    return error;
  }

  function assertValidRole(profile, role, candidateIndex) {
    const validation = validateProfile(profile);
    const expectedId = role === "user" ? "user-local" : /^candidate-(0[1-9]|[1-4]\d|50)$/;
    if (validation.valid && (role === "user" ? profile.id !== expectedId :
        !expectedId.test(profile.id))) {
      validation.valid = false;
      setError(validation.errors, "id", "Недопустимый идентификатор для этой роли");
    }
    if (!validation.valid) {
      throw profileError(role === "user" ? "INVALID_USER_PROFILE" : "INVALID_CANDIDATE_PROFILE",
        validation.errors, candidateIndex === undefined ? undefined : { candidateIndex });
    }
  }

  function commonDistrictSelection(user, candidate) {
    const left = user.districtSelection;
    const right = candidate.districtSelection;
    if (left.mode === "all" && right.mode === "all") {
      return { mode: "all", districtIds: [] };
    }
    const leftIds = left.mode === "all" ? null : new Set(left.districtIds);
    const rightIds = right.mode === "all" ? null : new Set(right.districtIds);
    const city = window.RoomMatchGeo.find(item => item.id === user.cityId);
    return { mode: "selected", districtIds: city.divisions
      .filter(item => item.status === "active" && (!leftIds || leftIds.has(item.id)) &&
        (!rightIds || rightIds.has(item.id))).map(item => item.id) };
  }

  function factor(field, first, second) {
    if (first === second) return 1;
    if (field === "bedtime" || field === "wakeTime") {
      return first === 4 || second === 4 ? 0.5 : 1 - Math.abs(first - second) / 2;
    }
    if (field === "quietAfter") {
      return first === 6 || second === 6 ? 0.5 : 1 - Math.abs(first - second) / 4;
    }
    if (["cleaning", "dishes", "guests", "overnightGuests", "homeWorkDays"].includes(field)) {
      return 1 - Math.abs(first - second) / 3;
    }
    if (field === "foodModel") {
      if (first === 4 || second === 4) return 1;
      return (first === 1 && second === 3) || (first === 3 && second === 1) ? 0 : 0.5;
    }
    return 0.5; // Different personalItemsRule answers.
  }

  function scenarioScore(id, userChoice, candidateChoice) {
    if (userChoice === candidateChoice) return { score: 100, relation: "same" };
    const pair = `${Math.min(userChoice, candidateChoice)}-${Math.max(userChoice, candidateChoice)}`;
    return TENSION_PAIRS[id].has(pair) ? { score: 0, relation: "tension" } :
      { score: 50, relation: "negotiable" };
  }

  function sameDistrictChoice(left, right) {
    return left.mode === right.mode && left.districtIds.length === right.districtIds.length &&
      left.districtIds.every(id => right.districtIds.includes(id));
  }

  function priorityWarnings(user, candidate) {
    const differences = {
      budget: user.budgetMin !== candidate.budgetMin || user.budgetMax !== candidate.budgetMax,
      district: !sameDistrictChoice(user.districtSelection, candidate.districtSelection),
      quiet: user.quietAfter !== candidate.quietAfter,
      cleaning: user.cleaning !== candidate.cleaning,
      guests: user.guests !== candidate.guests || user.overnightGuests !== candidate.overnightGuests,
      smoking: user.smokingTolerance !== candidate.smokingTolerance,
      pets: user.petTolerance !== candidate.petTolerance,
      personalItems: user.personalItemsRule !== candidate.personalItemsRule
    };
    return user.priorities.filter(id => differences[id]).map(field => ({
      field, text: field === "guests" && user.guests === candidate.guests ?
        "Гости для тебя важны: ответы о ночёвках различаются." : PRIORITY_TEXT[field]
    }));
  }

  function calculateValidated(user, candidate) {
    const blockerCodes = [];
    const commonDistrict = user.cityId === candidate.cityId ?
      commonDistrictSelection(user, candidate) : null;
    if (user.cityId !== candidate.cityId) {
      blockerCodes.push("CITY_MISMATCH");
    } else if (commonDistrict.mode === "selected" && commonDistrict.districtIds.length === 0) {
      blockerCodes.push("DISTRICTS_DISJOINT");
    }
    if (Math.max(user.budgetMin, candidate.budgetMin) >
        Math.min(user.budgetMax, candidate.budgetMax)) blockerCodes.push("BUDGET_DISJOINT");
    if (candidate.age < user.preferredAgeMin || candidate.age > user.preferredAgeMax) {
      blockerCodes.push("AGE_USER_REJECTS_CANDIDATE");
    }
    if (user.age < candidate.preferredAgeMin || user.age > candidate.preferredAgeMax) {
      blockerCodes.push("AGE_CANDIDATE_REJECTS_USER");
    }
    if (user.preferredSex !== "any" && user.preferredSex !== candidate.sex) {
      blockerCodes.push("SEX_USER_REJECTS_CANDIDATE");
    }
    if (candidate.preferredSex !== "any" && candidate.preferredSex !== user.sex) {
      blockerCodes.push("SEX_CANDIDATE_REJECTS_USER");
    }
    const blockers = blockerCodes.map(code => BLOCKER_TEXT[code]);
    if (blockerCodes.length > 0) {
      return {
        candidateId: candidate.id, eligible: false, score: null, habitScore: null,
        scenarioScore: null, blockerCodes, blockers, commonBudget: null,
        commonDistrictSelection: null, categoryScores: [], habitsBreakdown: [],
        scenarioBreakdown: [], preferenceDifferences: [], priorityWarnings: []
      };
    }
    const habitsBreakdown = FACTOR_FIELDS.map(field => ({
      field, userValue: user[field], candidateValue: candidate[field],
      factor: factor(field, user[field], candidate[field])
    }));
    const habitScore = Math.round(100 * habitsBreakdown.reduce((total, item) => total + item.factor, 0) / 10);
    const categoryScores = FACTOR_GROUPS.map(group => ({
      id: group.id, label: group.label,
      score: Math.round(100 * group.factors.reduce((total, field) =>
        total + habitsBreakdown.find(item => item.field === field).factor, 0) / group.factors.length),
      factors: [...group.factors]
    }));
    const scenarioBreakdown = SCENARIO_IDS.map(id => ({
      id, userChoice: user.scenarioAnswers[id], candidateChoice: candidate.scenarioAnswers[id],
      ...scenarioScore(id, user.scenarioAnswers[id], candidate.scenarioAnswers[id])
    }));
    const scenarioIndex = Math.round(scenarioBreakdown.reduce((total, item) => total + item.score, 0) / 7);
    const preferenceDifferences = ["smokingTolerance", "petTolerance"]
      .filter(field => user[field] !== candidate[field]).map(field => ({
        field, userValue: user[field], candidateValue: candidate[field]
      }));
    return {
      candidateId: candidate.id, eligible: true,
      score: Math.round(0.7 * habitScore + 0.3 * scenarioIndex),
      habitScore, scenarioScore: scenarioIndex, blockerCodes: [], blockers: [],
      commonBudget: { min: Math.max(user.budgetMin, candidate.budgetMin),
        max: Math.min(user.budgetMax, candidate.budgetMax) },
      commonDistrictSelection: commonDistrict,
      categoryScores, habitsBreakdown, scenarioBreakdown, preferenceDifferences,
      priorityWarnings: priorityWarnings(user, candidate)
    };
  }

  function calculateCompatibility(user, candidate) {
    assertValidRole(user, "user");
    assertValidRole(candidate, "candidate");
    return calculateValidated(user, candidate);
  }

  function evaluateCandidates(user, candidates) {
    assertValidRole(user, "user");
    if (!Array.isArray(candidates)) {
      throw profileError("INVALID_CANDIDATES", { $: "Ожидается массив кандидатов" });
    }
    for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
      assertValidRole(candidates[candidateIndex], "candidate", candidateIndex);
    }
    const seenIds = new Set();
    for (const candidate of candidates) {
      if (seenIds.has(candidate.id)) {
        const error = new TypeError("Повторяется идентификатор кандидата");
        error.code = "DUPLICATE_CANDIDATE_ID";
        error.candidateId = candidate.id;
        throw error;
      }
      seenIds.add(candidate.id);
    }
    const eligible = [];
    const excluded = [];
    for (const candidate of candidates) {
      const entry = { profile: candidate, result: calculateValidated(user, candidate) };
      (entry.result.eligible ? eligible : excluded).push(entry);
    }
    eligible.sort((left, right) => right.result.score - left.result.score ||
      (left.profile.id < right.profile.id ? -1 : left.profile.id > right.profile.id ? 1 : 0));
    return { eligible, excluded };
  }

  window.RoomMatchMatching = { validateProfile, calculateCompatibility, evaluateCandidates };
})();

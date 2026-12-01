(function () {
  "use strict";

  const SCENARIO_IDS = ["mondayMissedCleaning", "tuesdayPersonalItems",
    "wednesdayUnapprovedExpense", "thursdaySharedRoom", "fridayRepeatQuiet",
    "saturdayIllness", "sundayFutureRules"];
  const ANSWER_LIMITS = {
    bedtime: 4, wakeTime: 4, quietAfter: 6, cleaning: 4, dishes: 4,
    guests: 4, overnightGuests: 4, homeWorkDays: 4, smokingTolerance: 4,
    petTolerance: 5, foodModel: 4, personalItemsRule: 3
  };
  const FACTOR_GROUPS = [
    { id: "rhythmNoise", label: "Режим и шум", weight: 24,
      factors: ["bedtime", "wakeTime", "quietAfter"], priorities: ["quiet"] },
    { id: "cleanliness", label: "Чистота и обязанности", weight: 20,
      factors: ["cleaning", "dishes"], priorities: ["cleaning"] },
    { id: "guestBoundaries", label: "Гости и личные границы", weight: 19,
      factors: ["guests", "overnightGuests", "personalItemsRule"],
      priorities: ["guests", "personalItems"] },
    { id: "sharedFinances", label: "Финансы и общие расходы", weight: 20,
      factors: ["foodModel"], priorities: [] },
    { id: "homeWork", label: "Работа/учёба дома", weight: 17,
      factors: ["homeWorkDays"], priorities: [] }
  ];
  const PRIORITY_IDS = new Set(["budget", "district", "quiet", "cleaning", "guests",
    "smoking", "pets", "personalItems"]);
  const PROFILE_FIELDS = new Set(["schemaVersion", "id", "displayName", "age", "sex",
    "preferredAgeMin", "preferredAgeMax", "preferredSex", "cityId", "districtSelection",
    "budgetMin", "budgetMax", "housingFormat", "moveInTiming", "bedtimeExact",
    "priorities", "scenarioAnswers", "aboutMe",
    ...Object.keys(ANSWER_LIMITS)]);
  const REQUIRED_FIELDS = [...PROFILE_FIELDS].filter(field => field !== "aboutMe");
  const CLOSE_PAIRS = {
    mondayMissedCleaning: new Set(["1-2", "2-3", "2-4", "3-4"]),
    tuesdayPersonalItems: new Set(["1-2", "2-3", "3-4"]),
    wednesdayUnapprovedExpense: new Set(["1-2", "1-3", "2-4", "3-4"]),
    thursdaySharedRoom: new Set(["1-2", "1-4", "2-3"]),
    fridayRepeatQuiet: new Set(["1-2", "1-3", "2-4"]),
    saturdayIllness: new Set(["1-2", "1-3", "2-3"]),
    sundayFutureRules: new Set(["1-2", "1-4", "2-4"])
  };
  const HOUSING_FORMATS = new Set(["seeking_room", "offering_room", "joint_rent"]);
  const MOVE_IN_TIMINGS = new Set(["asap", "within_month", "within_three_months",
    "later", "flexible"]);
  const BLOCKER_TEXT = {
    CITY_MISMATCH: "Не совпадают города",
    DISTRICTS_DISJOINT: "Не совпадают выбранные районы",
    BUDGET_DISJOINT: "Нет общего диапазона аренды",
    AGE_USER_REJECTS_CANDIDATE: "Возраст кандидата вне выбранного диапазона",
    AGE_CANDIDATE_REJECTS_USER: "Возраст пользователя вне диапазона кандидата",
    SEX_USER_REJECTS_CANDIDATE: "Пол кандидата не подходит вашему предпочтению",
    SEX_CANDIDATE_REJECTS_USER: "Ваш пол не подходит предпочтению кандидата",
    HOUSING_FORMAT_MISMATCH: "Не совпадают форматы поиска жилья",
    MOVE_IN_TIMING_MISMATCH: "Не совпадают сроки заселения"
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

  function isCandidateId(id) {
    if (typeof id !== "string") return false;
    const match = /^candidate-(\d+)$/.exec(id);
    if (!match) return false;
    const number = Number(match[1]);
    return integerInRange(number, 1, 4050) &&
      id === `candidate-${String(number).padStart(2, "0")}`;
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
    if (profile.schemaVersion !== 5) {
      setError(errors, "schemaVersion", "Ожидается версия анкеты 5");
    }
    if (profile.id !== "user-local" && !isCandidateId(profile.id)) {
      setError(errors, "id", "Укажите допустимый идентификатор анкеты");
    }
    if (typeof profile.displayName !== "string" ||
        profile.displayName.trim().length < 2 || profile.displayName.trim().length > 30 ||
        /@|https?:\/\/|www\.|(?:\+?\d[\s().-]*){10,}/i.test(profile.displayName)) {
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
    if (!HOUSING_FORMATS.has(profile.housingFormat)) {
      setError(errors, "housingFormat", "Выберите формат поиска жилья");
    }
    if (!MOVE_IN_TIMINGS.has(profile.moveInTiming)) {
      setError(errors, "moveInTiming", "Выберите срок заселения");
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
    if (answers === null && profile.id === "user-local") {
      // A complete short questionnaire may be scored before the optional quest.
    } else if (!isPlainObject(answers)) {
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
    if (validation.valid && (role === "user" ? profile.id !== "user-local" :
        !isCandidateId(profile.id))) {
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
    return CLOSE_PAIRS[id].has(pair) ? { score: 75, relation: "close" } :
      { score: 50, relation: "different" };
  }

  function sameDistrictChoice(left, right) {
    return left.mode === right.mode && left.districtIds.length === right.districtIds.length &&
      left.districtIds.every(id => right.districtIds.includes(id));
  }

  function priorityValues(profile, field) {
    if (field === "budget") return { min: profile.budgetMin, max: profile.budgetMax };
    if (field === "district") return { mode: profile.districtSelection.mode,
      districtIds: [...profile.districtSelection.districtIds] };
    if (field === "guests") return { guests: profile.guests,
      overnightGuests: profile.overnightGuests };
    return profile[{
      quiet: "quietAfter", cleaning: "cleaning", smoking: "smokingTolerance",
      pets: "petTolerance", personalItems: "personalItemsRule"
    }[field]];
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
    const order = [...user.priorities, ...candidate.priorities.filter(id =>
      !user.priorities.includes(id))];
    return order.filter(field => differences[field]).map(field => ({
      field,
      owner: user.priorities.includes(field) ?
        (candidate.priorities.includes(field) ? "both" : "user") : "candidate",
      userValue: priorityValues(user, field),
      candidateValue: priorityValues(candidate, field)
    }));
  }

  function housingFormatsCompatible(userFormat, candidateFormat) {
    return userFormat === "joint_rent" ? candidateFormat === "joint_rent" :
      (userFormat === "seeking_room" && candidateFormat === "offering_room") ||
      (userFormat === "offering_room" && candidateFormat === "seeking_room");
  }

  function moveInTimingsCompatible(userTiming, candidateTiming) {
    return userTiming === "flexible" || candidateTiming === "flexible" ||
      (userTiming === "later") === (candidateTiming === "later");
  }

  function householdScores(user, candidate) {
    const includeOvernight = user.guests !== 1 && candidate.guests !== 1;
    const categories = FACTOR_GROUPS.map(group => {
      const fields = group.factors.filter(field => field !== "overnightGuests" || includeOvernight);
      const breakdown = fields.map(field => ({ field, userValue: user[field],
        candidateValue: candidate[field], factor: factor(field, user[field], candidate[field]) }));
      const similarity = breakdown.reduce((sum, item) => sum + item.factor, 0) / breakdown.length;
      const userMultiplier = group.priorities.some(id => user.priorities.includes(id)) ? 1.2 : 1;
      const candidateMultiplier = group.priorities.some(id => candidate.priorities.includes(id)) ? 1.2 : 1;
      return { group, fields, breakdown, similarity,
        userRawWeight: group.weight * userMultiplier,
        candidateRawWeight: group.weight * candidateMultiplier };
    });
    const userTotal = categories.reduce((sum, item) => sum + item.userRawWeight, 0);
    const candidateTotal = categories.reduce((sum, item) => sum + item.candidateRawWeight, 0);
    const userScore = 100 * categories.reduce((sum, item) =>
      sum + item.similarity * item.userRawWeight / userTotal, 0);
    const candidateScore = 100 * categories.reduce((sum, item) =>
      sum + item.similarity * item.candidateRawWeight / candidateTotal, 0);
    const rawH = userScore + candidateScore === 0 ? 0 :
      2 * userScore * candidateScore / (userScore + candidateScore);
    return {
      // Compensate for floating-point error at half-point boundaries.
      preliminaryScore: Math.round(rawH + Number.EPSILON * rawH),
      individualWeightedScores: { user: userScore, candidate: candidateScore },
      categoryScores: categories.map(item => ({
        id: item.group.id, label: item.group.label,
        score: Math.round(100 * item.similarity),
        userWeight: item.userRawWeight / userTotal,
        candidateWeight: item.candidateRawWeight / candidateTotal,
        factors: [...item.fields]
      })),
      habitsBreakdown: categories.flatMap(item => item.breakdown)
    };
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
    if (!housingFormatsCompatible(user.housingFormat, candidate.housingFormat)) {
      blockerCodes.push("HOUSING_FORMAT_MISMATCH");
    }
    if (!moveInTimingsCompatible(user.moveInTiming, candidate.moveInTiming)) {
      blockerCodes.push("MOVE_IN_TIMING_MISMATCH");
    }
    const blockers = blockerCodes.map(code => BLOCKER_TEXT[code]);
    if (blockerCodes.length > 0) {
      return {
        candidateId: candidate.id, eligible: false,
        stage: user.scenarioAnswers === null ? "preliminary" : "full",
        scoreKind: user.scenarioAnswers === null ? "H" : "S",
        score: null, preliminaryScore: null, conflictScore: null, finalScore: null,
        individualWeightedScores: null, habitScore: null, scenarioScore: null,
        blockerCodes, blockers, commonBudget: null, commonDistrictSelection: null,
        housingMatch: null, moveInMatch: null, categoryScores: [], habitsBreakdown: [],
        scenarioBreakdown: [], preferenceDifferences: [], priorityWarnings: [], missingData: []
      };
    }
    const household = householdScores(user, candidate);
    const full = user.scenarioAnswers !== null;
    const scenarioBreakdown = full ? SCENARIO_IDS.map(id => ({
      id, userChoice: user.scenarioAnswers[id], candidateChoice: candidate.scenarioAnswers[id],
      ...scenarioScore(id, user.scenarioAnswers[id], candidate.scenarioAnswers[id])
    })) : [];
    const conflictScore = full ? scenarioBreakdown.reduce((total, item) =>
      total + item.score, 0) / SCENARIO_IDS.length : null;
    const finalScore = full ? Math.round(0.8 * household.preliminaryScore +
      0.2 * conflictScore) : null;
    const preferenceDifferences = ["smokingTolerance", "petTolerance"]
      .filter(field => user[field] !== candidate[field]).map(field => ({
        field, userValue: user[field], candidateValue: candidate[field]
      }));
    return {
      candidateId: candidate.id, eligible: true, stage: full ? "full" : "preliminary",
      scoreKind: full ? "S" : "H", score: full ? finalScore : household.preliminaryScore,
      preliminaryScore: household.preliminaryScore, conflictScore, finalScore,
      individualWeightedScores: household.individualWeightedScores,
      habitScore: household.preliminaryScore, scenarioScore: conflictScore,
      blockerCodes: [], blockers: [],
      commonBudget: { min: Math.max(user.budgetMin, candidate.budgetMin),
        max: Math.min(user.budgetMax, candidate.budgetMax) },
      commonDistrictSelection: commonDistrict,
      housingMatch: { userFormat: user.housingFormat, candidateFormat: candidate.housingFormat,
        relation: user.housingFormat === "joint_rent" ? "joint_rent" : "room_pair" },
      moveInMatch: { userTiming: user.moveInTiming, candidateTiming: candidate.moveInTiming,
        relation: user.moveInTiming === candidate.moveInTiming ? "same" :
          user.moveInTiming === "flexible" || candidate.moveInTiming === "flexible" ?
            "flexible" : "near_term" },
      categoryScores: household.categoryScores, habitsBreakdown: household.habitsBreakdown,
      scenarioBreakdown, preferenceDifferences,
      priorityWarnings: priorityWarnings(user, candidate), missingData: []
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

  function diagnoseSelection(selection, { cityId }, { visibleEligibleCount = null } = {}) {
    const eligibleCount = selection.eligible.length;
    const excludedCount = selection.excluded.length;
    if (visibleEligibleCount !== null && !integerInRange(visibleEligibleCount, 0, eligibleCount)) {
      throw new RangeError("Число результатов текстового поиска вне диапазона допуска");
    }

    const allCounts = new Map();
    const cityCounts = new Map();
    let cityExcludedCount = 0;
    for (const { profile, result } of selection.excluded) {
      const inCity = profile.cityId === cityId;
      if (inCity) cityExcludedCount += 1;
      for (const code of new Set(result.blockerCodes)) {
        allCounts.set(code, (allCounts.get(code) ?? 0) + 1);
        if (inCity) cityCounts.set(code, (cityCounts.get(code) ?? 0) + 1);
      }
    }

    function sortedCounts(counts) {
      return [...counts].sort(([leftCode, leftCount], [rightCode, rightCount]) =>
        rightCount - leftCount || (leftCode < rightCode ? -1 : leftCode > rightCode ? 1 : 0))
        .map(([code, count]) => ({ code, count }));
    }

    let status = "has_matches";
    if (eligibleCount === 0) status = "no_matches";
    else if (visibleEligibleCount === 0) status = "no_search_results";

    return {
      cityId, status, eligibleCount, excludedCount, visibleEligibleCount,
      cityCandidateCount: eligibleCount + cityExcludedCount,
      cityExcludedCount,
      outsideCityCount: excludedCount - cityExcludedCount,
      blockerCounts: sortedCounts(allCounts),
      cityBlockerCounts: sortedCounts(cityCounts)
    };
  }

  window.RoomMatchMatching = { validateProfile, calculateCompatibility, evaluateCandidates, diagnoseSelection };
})();

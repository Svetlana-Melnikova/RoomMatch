(function () {
  "use strict";

  const PROFILE_KEY = "roommatch.profile.v5";
  const FAVORITES_KEY = "roommatch.favorites.v5";
  const PROFILE_FIELDS = [
    "schemaVersion", "id", "displayName", "age", "sex", "preferredAgeMin",
    "preferredAgeMax", "preferredSex", "cityId", "districtSelection", "budgetMin",
    "budgetMax", "bedtime", "bedtimeExact", "wakeTime", "quietAfter", "cleaning",
    "dishes", "guests", "overnightGuests", "homeWorkDays", "smokingTolerance",
    "petTolerance", "foodModel", "personalItemsRule", "housingFormat",
    "moveInTiming", "priorities", "scenarioAnswers"
  ];
  const CANDIDATE_ID = /^candidate-(?:0[1-9]|[1-9]\d|[1-9]\d{2}|[1-3]\d{3}|40[0-4]\d|4050)$/;
  const MESSAGES = {
    INVALID_PROFILE_INPUT: "Анкета содержит недопустимые поля.",
    INVALID_STORED_PROFILE: "Сохранённая анкета не прошла проверку.",
    CORRUPTED_PROFILE: "Не удалось прочитать сохранённую анкету.",
    OLD_SCHEMA: "Сохранена анкета старого формата. Заполните новую.",
    UNAVAILABLE: "Локальное хранилище недоступно.",
    QUOTA: "Недостаточно места для сохранения данных.",
    CATALOG_UNAVAILABLE: "Каталог кандидатов ещё не загружен.",
    CORRUPTED_FAVORITES: "Не удалось прочитать избранное.",
    INVALID_CANDIDATE: "Кандидат отсутствует в каталоге.",
    INVALID_SELECTION: "Укажите, добавлять ли кандидата в избранное."
  };

  function error(code, message) {
    return { ok: false, code, message };
  }

  function unavailable() {
    return error("UNAVAILABLE", MESSAGES.UNAVAILABLE);
  }

  function quota(errorValue) {
    return errorValue && (errorValue.name === "QuotaExceededError" ||
      errorValue.code === 22 || errorValue.code === 1014);
  }

  function store() {
    const storage = window.localStorage;
    if (!storage || typeof storage.getItem !== "function" ||
        typeof storage.setItem !== "function" ||
        typeof storage.removeItem !== "function") {
      throw new TypeError("localStorage unavailable");
    }
    return storage;
  }

  function validUserProfile(profile) {
    try {
      const matching = window.RoomMatchMatching;
      if (!matching || typeof matching.validateProfile !== "function") return false;
      return matching.validateProfile(profile).valid === true && profile.id === "user-local";
    } catch {
      return false;
    }
  }

  function persistedProfile(profile) {
    const result = {};
    for (const field of PROFILE_FIELDS) {
      if (field === "districtSelection") {
        result[field] = { mode: profile[field].mode,
          districtIds: [...profile[field].districtIds] };
      } else if (field === "priorities") {
        result[field] = [...profile[field]];
      } else if (field === "scenarioAnswers") {
        result[field] = profile[field] === null ? null : { ...profile[field] };
      } else {
        result[field] = profile[field];
      }
    }
    return result;
  }

  function saveProfile(profile) {
    if (!validUserProfile(profile)) {
      return error("INVALID", MESSAGES.INVALID_PROFILE_INPUT);
    }
    let serialized;
    try {
      serialized = JSON.stringify(persistedProfile(profile));
    } catch {
      return error("INVALID", MESSAGES.INVALID_PROFILE_INPUT);
    }
    try {
      store().setItem(PROFILE_KEY, serialized);
      return { ok: true };
    } catch (caught) {
      return quota(caught) ? error("QUOTA", MESSAGES.QUOTA) : unavailable();
    }
  }

  function loadProfile() {
    let raw;
    try {
      raw = store().getItem(PROFILE_KEY);
    } catch {
      return unavailable();
    }
    if (raw === null) return { ok: true, status: "missing", profile: null };
    let profile;
    try {
      profile = JSON.parse(raw);
    } catch {
      return error("CORRUPTED", MESSAGES.CORRUPTED_PROFILE);
    }
    if (profile && typeof profile === "object" && !Array.isArray(profile) &&
        (!Object.hasOwn(profile, "schemaVersion") ||
          (Number.isInteger(profile.schemaVersion) && profile.schemaVersion < 5))) {
      return error("OLD_SCHEMA", MESSAGES.OLD_SCHEMA);
    }
    if (!profile || typeof profile !== "object" || Array.isArray(profile) ||
        Object.hasOwn(profile, "aboutMe") || !validUserProfile(profile)) {
      return error("INVALID_PROFILE", MESSAGES.INVALID_STORED_PROFILE);
    }
    return { ok: true, status: "loaded", profile };
  }

  function deleteProfile() {
    try {
      store().removeItem(PROFILE_KEY);
      return { ok: true };
    } catch {
      return unavailable();
    }
  }

  function catalogIds() {
    try {
      const catalog = window.RoomMatchData;
      const matching = window.RoomMatchMatching;
      if (!Array.isArray(catalog) || catalog.length !== 4050 || !matching ||
          typeof matching.validateProfile !== "function") return null;
      const ids = new Set();
      for (const candidate of catalog) {
        if (!candidate || !CANDIDATE_ID.test(candidate.id) || ids.has(candidate.id) ||
            matching.validateProfile(candidate).valid !== true) return null;
        ids.add(candidate.id);
      }
      return ids;
    } catch {
      return null;
    }
  }

  function readFavorites(storage, ids) {
    let raw;
    try {
      raw = storage.getItem(FAVORITES_KEY);
    } catch {
      return unavailable();
    }
    if (raw === null) return { ok: true, ids: [], removedIds: [] };
    let saved;
    try {
      saved = JSON.parse(raw);
    } catch {
      return error("CORRUPTED", MESSAGES.CORRUPTED_FAVORITES);
    }
    if (!Array.isArray(saved) || saved.some(id => typeof id !== "string")) {
      return error("CORRUPTED", MESSAGES.CORRUPTED_FAVORITES);
    }
    const kept = [];
    const removed = [];
    const seen = new Set();
    for (const id of saved) {
      if (seen.has(id)) continue;
      seen.add(id);
      (ids.has(id) ? kept : removed).push(id);
    }
    return { ok: true, ids: kept, removedIds: removed };
  }

  function loadFavorites() {
    const ids = catalogIds();
    if (!ids) return error("CATALOG_UNAVAILABLE", MESSAGES.CATALOG_UNAVAILABLE);
    let storage;
    try {
      storage = store();
    } catch {
      return unavailable();
    }
    return readFavorites(storage, ids);
  }

  function setFavorite(candidateId, selected) {
    const ids = catalogIds();
    if (!ids) return error("CATALOG_UNAVAILABLE", MESSAGES.CATALOG_UNAVAILABLE);
    if (typeof candidateId !== "string" || !ids.has(candidateId)) {
      return error("INVALID", MESSAGES.INVALID_CANDIDATE);
    }
    if (typeof selected !== "boolean") {
      return error("INVALID", MESSAGES.INVALID_SELECTION);
    }
    let storage;
    try {
      storage = store();
    } catch {
      return unavailable();
    }
    const current = readFavorites(storage, ids);
    if (!current.ok) return current;
    const next = selected ? [...current.ids] :
      current.ids.filter(id => id !== candidateId);
    if (selected && !next.includes(candidateId)) next.push(candidateId);
    try {
      storage.setItem(FAVORITES_KEY, JSON.stringify(next));
      return { ok: true, ids: next };
    } catch (caught) {
      return quota(caught) ? error("QUOTA", MESSAGES.QUOTA) : unavailable();
    }
  }

  function clearAll() {
    let storage;
    try {
      storage = store();
    } catch {
      return unavailable();
    }
    let failed = false;
    for (const key of [PROFILE_KEY, FAVORITES_KEY]) {
      try {
        storage.removeItem(key);
      } catch {
        failed = true;
      }
    }
    return failed ? unavailable() : { ok: true };
  }

  window.RoomMatchStorage = {
    saveProfile, loadProfile, deleteProfile, loadFavorites, setFavorite, clearAll
  };
})();

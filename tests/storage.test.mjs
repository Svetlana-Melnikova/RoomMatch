import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/roommatch-integration.json", import.meta.url), "utf8"));
const PROFILE_KEY = "roommatch.profile.v5";
const FAVORITES_KEY = "roommatch.favorites.v5";

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function memoryStorage(entries = []) {
  const values = new Map(entries);
  const operations = [];
  const faults = { get: null, set: null, remove: null, getter: null };
  const storage = {
    getItem(key) {
      operations.push(["get", key]);
      if (faults.get) throw faults.get;
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      operations.push(["set", key]);
      if (faults.set) throw faults.set;
      values.set(key, String(value));
    },
    removeItem(key) {
      operations.push(["remove", key]);
      if (faults.remove) throw faults.remove;
      values.delete(key);
    },
    clear() {
      throw new Error("localStorage.clear() must never be called");
    }
  };
  return { values, operations, faults, storage };
}

function setup(backing = memoryStorage(), options = {}) {
  const window = {};
  Object.defineProperty(window, "localStorage", {
    get() {
      if (backing.faults.getter) throw backing.faults.getter;
      return backing.storage;
    }
  });
  const context = vm.createContext({ window });
  const files = options.loadData === false ? ["../js/matching.js", "../js/storage.js"] :
    ["../js/data.js", "../js/matching.js", "../js/storage.js"];
  for (const path of files) {
    vm.runInContext(readFileSync(new URL(path, import.meta.url), "utf8"), context,
      { filename: path });
  }
  return { context, backing };
}

function invoke(context, operation, data = fixture) {
  context.inputJson = JSON.stringify(data);
  return plain(vm.runInContext(`(() => {
    const input = JSON.parse(inputJson);
    return ${operation};
  })()`, context));
}

function quotaError() {
  const error = new Error("quota message must not be returned");
  error.name = "QuotaExceededError";
  return error;
}

test("storage exports exactly six approved functions", () => {
  const { context } = setup();
  assert.deepEqual(Object.keys(context.window.RoomMatchStorage).sort(),
    ["clearAll", "deleteProfile", "loadFavorites", "loadProfile", "saveProfile", "setFavorite"]);
});

test("missing profile and favorites return the exact fixture shapes", () => {
  const { context, backing } = setup();
  assert.deepEqual(plain(context.window.RoomMatchStorage.loadProfile()), fixture.storageExamples.loadMissing);
  assert.deepEqual(plain(context.window.RoomMatchStorage.loadFavorites()),
    fixture.storageExamples.loadFavoritesWhenMissing);
  assert.equal(backing.values.size, 0);
});

test("saveProfile persists only canonical permitted fields and restores after a new context", () => {
  const backing = memoryStorage([["unrelated", "keep"]]);
  const first = setup(backing).context;
  const saved = invoke(first, "window.RoomMatchStorage.saveProfile(input.user)");
  assert.deepEqual(saved, fixture.storageExamples.saveSuccess);
  assert.deepEqual(JSON.parse(backing.values.get(PROFILE_KEY)), fixture.storageExamples.loadSuccess.profile);
  assert.deepEqual([...backing.values.keys()].sort(), [PROFILE_KEY, "unrelated"].sort());
  const second = setup(backing).context;
  assert.deepEqual(plain(second.window.RoomMatchStorage.loadProfile()), fixture.storageExamples.loadSuccess);
});

test("preliminary profile with null quest answers persists under v5 only", () => {
  const backing = memoryStorage([["roommatch.profile.v4", "legacy"]]);
  const { context } = setup(backing);
  const user = { ...fixture.user, scenarioAnswers: null };
  assert.deepEqual(invoke(context, "window.RoomMatchStorage.saveProfile(input.user)", { user }),
    { ok: true });
  assert.equal(JSON.parse(backing.values.get(PROFILE_KEY)).scenarioAnswers, null);
  assert.equal(backing.values.get("roommatch.profile.v4"), "legacy");
  assert.equal(context.window.RoomMatchStorage.loadProfile().profile.scenarioAnswers, null);
  assert.deepEqual(plain(context.window.RoomMatchStorage.clearAll()), { ok: true });
  assert.equal(backing.values.get("roommatch.profile.v4"), "legacy");
});

test("contact-like pseudonyms cannot be saved as a profile", () => {
  const { context, backing } = setup();
  for (const displayName of ["a@b.ru", "https://example.org", "+7 999 123-45-67"]) {
    const user = { ...fixture.user, displayName };
    assert.equal(invoke(context, "window.RoomMatchStorage.saveProfile(input.user)", { user }).code,
      "INVALID");
    assert.equal(backing.values.has(PROFILE_KEY), false);
  }
});

test("aboutMe is omitted, while unexpected contact and result fields are rejected without overwrite", () => {
  const { context, backing } = setup();
  assert.deepEqual(invoke(context, "window.RoomMatchStorage.saveProfile(input.user)"), { ok: true });
  const original = backing.values.get(PROFILE_KEY);
  for (const field of ["contacts", "contactDraft", "score", "demoRequest"]) {
    const data = { ...fixture, user: { ...fixture.user, [field]: "forbidden" } };
    assert.deepEqual(invoke(context, "window.RoomMatchStorage.saveProfile(input.user)", data),
      fixture.storageExamples.saveWithExtraContacts);
    assert.equal(backing.values.get(PROFILE_KEY), original);
  }
  assert.equal(Object.hasOwn(JSON.parse(original), "aboutMe"), false);
});

test("invalid role, missing answers, wrong schema and noncanonical nested fields never write", () => {
  const { context, backing } = setup();
  const variants = [
    { ...fixture.user, id: "candidate-01" },
    { ...fixture.user, schemaVersion: 3 },
    { ...fixture.user, bedtimeExact: undefined },
    { ...fixture.user, scenarioAnswers: { ...fixture.user.scenarioAnswers, mondayMissedCleaning: undefined } },
    { ...fixture.user, districtSelection: { ...fixture.user.districtSelection, contact: "x" } }
  ];
  for (const user of variants) {
    assert.equal(invoke(context, "window.RoomMatchStorage.saveProfile(input.user)", { user }).code, "INVALID");
    assert.equal(backing.values.has(PROFILE_KEY), false);
  }
});

test("loadProfile distinguishes broken JSON, old version and invalid stored fields without repair", () => {
  const { context, backing } = setup();
  const withoutSchemaVersion = { ...fixture.user };
  delete withoutSchemaVersion.schemaVersion;
  const cases = [
    ["{broken", fixture.storageExamples.loadCorrupted],
    [JSON.stringify({ ...fixture.user, schemaVersion: 3 }), fixture.storageExamples.loadLegacy],
    [JSON.stringify(withoutSchemaVersion), fixture.storageExamples.loadLegacy],
    ["{}", fixture.storageExamples.loadLegacy],
    [JSON.stringify({ ...fixture.user, age: 17 }), fixture.storageExamples.loadInvalidProfile],
    [JSON.stringify({ ...fixture.user, contacts: ["hidden"] }), fixture.storageExamples.loadInvalidProfile],
    [JSON.stringify({ ...fixture.user, schemaVersion: 4 }), fixture.storageExamples.loadLegacy],
    [JSON.stringify({ ...fixture.user, schemaVersion: 6 }), fixture.storageExamples.loadInvalidProfile],
    ["null", fixture.storageExamples.loadInvalidProfile],
    ["[]", fixture.storageExamples.loadInvalidProfile]
  ];
  for (const [raw, expected] of cases) {
    backing.values.set(PROFILE_KEY, raw);
    const before = backing.operations.length;
    assert.deepEqual(plain(context.window.RoomMatchStorage.loadProfile()), expected);
    assert.equal(backing.values.get(PROFILE_KEY), raw);
    assert.deepEqual(backing.operations.slice(before), [["get", PROFILE_KEY]]);
  }
});

test("deleteProfile removes only the current profile key", () => {
  const backing = memoryStorage([[PROFILE_KEY, "profile"], [FAVORITES_KEY, "[]"],
    ["roommatch.profile.v3", "legacy"], ["unrelated", "keep"]]);
  const { context } = setup(backing);
  assert.deepEqual(plain(context.window.RoomMatchStorage.deleteProfile()), { ok: true });
  assert.equal(backing.values.has(PROFILE_KEY), false);
  assert.equal(backing.values.get(FAVORITES_KEY), "[]");
  assert.equal(backing.values.get("roommatch.profile.v3"), "legacy");
  assert.equal(backing.values.get("unrelated"), "keep");
});

test("loadFavorites preserves first occurrences, reports stale IDs and performs no repair write", () => {
  const raw = JSON.stringify(["candidate-01", "candidate-9999", "candidate-02",
    "candidate-01", "candidate-9999", "candidate-02"]);
  const backing = memoryStorage([[FAVORITES_KEY, raw]]);
  const { context } = setup(backing);
  assert.deepEqual(plain(context.window.RoomMatchStorage.loadFavorites()),
    { ok: true, ids: ["candidate-01", "candidate-02"], removedIds: ["candidate-9999"] });
  assert.equal(backing.values.get(FAVORITES_KEY), raw);
  assert.deepEqual(backing.operations, [["get", FAVORITES_KEY]]);
});

test("setFavorite writes canonical IDs, keeps order, removes and rejects unknown candidates", () => {
  const backing = memoryStorage([[FAVORITES_KEY,
    JSON.stringify(["candidate-01", "candidate-9999", "candidate-02", "candidate-01"])]]);
  const { context } = setup(backing);
  assert.deepEqual(plain(context.window.RoomMatchStorage.setFavorite("candidate-01", true)),
    { ok: true, ids: ["candidate-01", "candidate-02"] });
  assert.deepEqual(JSON.parse(backing.values.get(FAVORITES_KEY)), ["candidate-01", "candidate-02"]);
  assert.deepEqual(plain(context.window.RoomMatchStorage.setFavorite("candidate-03", true)),
    { ok: true, ids: ["candidate-01", "candidate-02", "candidate-03"] });
  assert.deepEqual(plain(context.window.RoomMatchStorage.setFavorite("candidate-01", false)),
    { ok: true, ids: ["candidate-02", "candidate-03"] });
  const unchanged = backing.values.get(FAVORITES_KEY);
  for (const selected of [true, false]) {
    for (const id of ["candidate-4051", "candidate-9999"]) {
      assert.deepEqual(plain(context.window.RoomMatchStorage.setFavorite(id, selected)),
        fixture.storageExamples.setFavoriteUnknownId);
      assert.equal(backing.values.get(FAVORITES_KEY), unchanged);
    }
  }
});

test("setFavorite rejects nonboolean selected without writing", () => {
  const { context, backing } = setup();
  for (const selected of ["false", 0, null, undefined]) {
    const result = context.window.RoomMatchStorage.setFavorite("candidate-01", selected);
    assert.equal(result.ok, false);
    assert.equal(result.code, "INVALID");
  }
  assert.equal(backing.values.has(FAVORITES_KEY), false);
});

test("corrupt favorites are not overwritten by loadFavorites or setFavorite", () => {
  const { context, backing } = setup();
  for (const raw of ["{broken", "{}", "[1]", "[null]", "[\"candidate-01\",4]"]) {
    backing.values.set(FAVORITES_KEY, raw);
    assert.equal(context.window.RoomMatchStorage.loadFavorites().code, "CORRUPTED");
    assert.equal(context.window.RoomMatchStorage.setFavorite("candidate-01", true).code, "CORRUPTED");
    assert.equal(backing.values.get(FAVORITES_KEY), raw);
  }
});

test("missing or incomplete catalog prevents favorite operations without erasing saved IDs", () => {
  const backing = memoryStorage([[FAVORITES_KEY, '["candidate-01"]']]);
  const missing = setup(backing, { loadData: false }).context;
  assert.deepEqual(plain(missing.window.RoomMatchStorage.loadFavorites()),
    fixture.storageExamples.loadFavoritesWithoutCatalog);
  assert.equal(missing.window.RoomMatchStorage.setFavorite("candidate-01", true).code,
    "CATALOG_UNAVAILABLE");
  const partial = setup(backing).context;
  partial.window.RoomMatchData.pop();
  assert.equal(partial.window.RoomMatchStorage.loadFavorites().code, "CATALOG_UNAVAILABLE");
  assert.equal(backing.values.get(FAVORITES_KEY), '["candidate-01"]');
});

test("unavailable storage getters, reads and removals never report success", () => {
  const { context, backing } = setup();
  backing.faults.getter = new Error("private detail");
  for (const result of [context.window.RoomMatchStorage.loadProfile(),
    context.window.RoomMatchStorage.loadFavorites(),
    context.window.RoomMatchStorage.deleteProfile(),
    context.window.RoomMatchStorage.clearAll()]) {
    assert.equal(result.code, "UNAVAILABLE");
    assert.doesNotMatch(result.message, /private detail/);
  }
  backing.faults.getter = null;
  backing.faults.get = new Error("read failed");
  assert.equal(context.window.RoomMatchStorage.loadProfile().code, "UNAVAILABLE");
  assert.equal(context.window.RoomMatchStorage.loadFavorites().code, "UNAVAILABLE");
  backing.faults.get = null;
  backing.faults.remove = new Error("remove failed");
  assert.equal(context.window.RoomMatchStorage.deleteProfile().code, "UNAVAILABLE");
  assert.equal(context.window.RoomMatchStorage.clearAll().code, "UNAVAILABLE");
});

test("quota and general write failures have separate codes and preserve prior data", () => {
  const backing = memoryStorage([[PROFILE_KEY, "old"], [FAVORITES_KEY, "[]"]]);
  const { context } = setup(backing);
  backing.faults.set = quotaError();
  assert.equal(invoke(context, "window.RoomMatchStorage.saveProfile(input.user)").code, "QUOTA");
  assert.equal(context.window.RoomMatchStorage.setFavorite("candidate-01", true).code, "QUOTA");
  assert.equal(backing.values.get(PROFILE_KEY), "old");
  assert.equal(backing.values.get(FAVORITES_KEY), "[]");
  backing.faults.set = new Error("secret inner text");
  const save = invoke(context, "window.RoomMatchStorage.saveProfile(input.user)");
  assert.equal(save.code, "UNAVAILABLE");
  assert.doesNotMatch(save.message, /secret inner text/);
  assert.equal(context.window.RoomMatchStorage.setFavorite("candidate-01", true).code, "UNAVAILABLE");
});

test("clearAll removes only two current RoomMatch keys and never clears the origin", () => {
  const backing = memoryStorage([[PROFILE_KEY, "profile"], [FAVORITES_KEY, "favorites"],
    ["roommatch.profile.v3", "legacy"], ["unrelated", "keep"]]);
  const { context } = setup(backing);
  assert.deepEqual(plain(context.window.RoomMatchStorage.clearAll()), { ok: true });
  assert.deepEqual([...backing.values.entries()].sort(),
    [["roommatch.profile.v3", "legacy"], ["unrelated", "keep"]].sort());
  assert.deepEqual(backing.operations, [["remove", PROFILE_KEY], ["remove", FAVORITES_KEY]]);
});

test("clearAll attempts both removals and reports partial failure without a false success", () => {
  const backing = memoryStorage([[PROFILE_KEY, "profile"], [FAVORITES_KEY, "favorites"]]);
  const { context } = setup(backing);
  let calls = 0;
  backing.storage.removeItem = key => {
    backing.operations.push(["remove", key]);
    calls += 1;
    if (calls === 1) throw new Error("blocked");
    backing.values.delete(key);
  };
  assert.equal(context.window.RoomMatchStorage.clearAll().code, "UNAVAILABLE");
  assert.deepEqual(backing.operations, [["remove", PROFILE_KEY], ["remove", FAVORITES_KEY]]);
  assert.equal(backing.values.has(PROFILE_KEY), true);
  assert.equal(backing.values.has(FAVORITES_KEY), false);
});

test("saveProfile does not mutate frozen input or persist demo state", () => {
  const { context, backing } = setup();
  const actual = invoke(context, `(() => {
    const freeze = value => {
      if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.values(value).forEach(freeze);
        Object.freeze(value);
      }
    };
    const before = JSON.stringify(input.user);
    freeze(input.user);
    const saved = window.RoomMatchStorage.saveProfile(input.user);
    return { saved, unchanged: before === JSON.stringify(input.user) };
  })()`);
  assert.deepEqual(actual, { saved: { ok: true }, unchanged: true });
  const stored = backing.values.get(PROFILE_KEY);
  assert.doesNotMatch(stored, /aboutMe|contact|demoRequest|scenarioScore|habitScore/);
});

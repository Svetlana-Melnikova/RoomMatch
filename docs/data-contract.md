# RoomMatch — контракт данных и интеграции

**Статус:** техническая схема, согласованная обеими участницами 19.11.2026 и подключённая в общем проекте. Внутренний `schemaVersion: 5` не является частью названия продукта. Прежняя формула B/Q/S и каталог 50 анкет сохранены в истории Git.

**Границы курсовой.** Исходники открыты на GitHub. Учебная демонстрация размещена на GitHub Pages и также запускается локально по HTTP.

## 1. Архитектура и экспорты

Статические классические скрипты с `defer`: `js/data.js` → `js/matching.js` → `js/report.js` → `js/storage.js` → `js/app.js`. Экспорты: `window.RoomMatchGeo`, `window.RoomMatchScenarios`, `window.RoomMatchQuestions`, `window.RoomMatchData`, `window.RoomMatchMatching`, `window.RoomMatchReport`, `window.RoomMatchStorage`. Алгоритм и отчёт не обращаются к DOM, хранилищу и сети. UI не пересчитывает H/K/S. Каталог создаётся однократно при загрузке `data.js`.

## 2. Профиль

Короткая анкета создаёт полный профиль с `scenarioAnswers:null`. После **всех семи** основных историй поле становится объектом семи ответов. Частичный квест остаётся только в памяти UI. Кандидаты всегда содержат семь ответов; условные вопросы для обсуждения не получают выдуманных ответов.

| Поле | Значение |
|---|---|
| `schemaVersion` | ровно целое `5` |
| `id` | `user-local` либо `candidate-01`…`candidate-4050` |
| `displayName` | строка 2–30 символов после trim; контактные строки (`@`, URL, номер телефона) запрещены |
| `age` | целое 18–100 |
| `sex` | `male` или `female` |
| `preferredSex` | `male`, `female` или `any` |
| `preferredAgeMin`, `preferredAgeMax` | целые 18–100, min ≤ max |
| `cityId` | один ID города раздела 3 |
| `districtSelection` | `{mode:"all",districtIds:[]}` либо `{mode:"selected",districtIds:[...]}` |
| `budgetMin`, `budgetMax` | целые рубли 5 000–700 000, min ≤ max; в месяц на человека без коммунальных платежей |
| `housingFormat` | `seeking_room`, `offering_room`, `joint_rent` |
| `moveInTiming` | `asap`, `within_month`, `within_three_months`, `later`, `flexible` |
| `bedtime`, `wakeTime` | целые 1–4 |
| `bedtimeExact` | `null` либо `HH:MM` с шагом 30 минут |
| `quietAfter` | целое 1–6 |
| `cleaning`, `dishes`, `guests`, `overnightGuests`, `homeWorkDays` | целые 1–4 |
| `smokingTolerance` | целое 1–4: отношение к курению соседа, не факт своего курения |
| `petTolerance` | целое 1–5: отношение к питомцам соседа, не факт своего питомца |
| `foodModel` | целое 1–4 |
| `personalItemsRule` | целое 1–3 |
| `priorities` | 0–3 уникальных ID раздела 6, порядок значим |
| `scenarioAnswers` | `null` либо ровно семь числовых ответов 1–4 |
| `aboutMe` | необязательная строка до 300 символов; **не хранится** |

Все поля, кроме `aboutMe`, обязательны. Отсутствующий `bedtimeExact` или `scenarioAnswers` — ошибка; явный `null` допустим согласно правилам. Строки из HTML нормализует UI **до** валидатора; числовая строка, пустота, дробь, `NaN` и `Infinity` не подменяются числом. Неизвестные ключи верхнего и вложенных уровней запрещены. Поля `contacts`, `contactDraft`, `score`, заявки и вычисленные результаты не принадлежат анкете. Возраст пользователь указывает самостоятельно, личность не проверяется.

### Формат жилья и срок

| `housingFormat` | Дословный вариант |
|---|---|
| `seeking_room` | Ищу комнату. |
| `offering_room` | Предлагаю комнату. |
| `joint_rent` | Хочу совместно арендовать квартиру. |

Совместимы только `seeking_room` ↔ `offering_room` и `joint_rent` ↔ `joint_rent`.

| `moveInTiming` | Дословный вариант |
|---|---|
| `asap` | Как можно скорее. |
| `within_month` | В течение месяца. |
| `within_three_months` | В течение трёх месяцев. |
| `later` | Позже. В этом контракте: **позже трёх месяцев**. |
| `flexible` | Гибкий срок. |

Первые три значения совместимы друг с другом. `later` совместим с `later` и `flexible`. `flexible` совместим со всеми. Матрицы симметричны, проверяются в обе стороны. Точную дату из категории вывести нельзя.

## 3. География

`RoomMatchGeo` — единственный справочник десяти городов: `moscow`, `saint_petersburg`, `kazan`, `yekaterinburg`, `novosibirsk`, `nizhny_novgorod`, `samara`, `krasnodar`, `rostov_on_don`, `ufa`. Объект города имеет `id,name,divisionType,divisions`; единица — `id,cityId,name,type,sourceUrl,verifiedAt,status`. Используются уже подтверждённые реальные административные единицы со стабильными ID и `status:"active"`. Источник и дата проверки находятся в `data.js`, второй каталог не создаётся.

`all` требует пустой список районов, `selected` — непустой уникальный набор ID активных единиц выбранного города. `all` пересекается с любым выбором; два `selected` — при общем ID. При разных городах районный блокер не добавляется. `commonDistrictSelection` имеет форму выбора районов, ID идут в порядке справочника.

## 4. Истории и зависимые ответы

`RoomMatchScenarios` — семь объектов `{id,day,title,story,options:[{value,label},…]}` в порядке понедельник–воскресенье. Все сюжеты и 28 вариантов **дословно** в `docs/roommatch-approved-questionnaire-week.md`. ID: `mondayMissedCleaning`, `tuesdayPersonalItems`, `wednesdayUnapprovedExpense`, `thursdaySharedRoom`, `fridayRepeatQuiet`, `saturdayIllness`, `sundayFutureRules`. У каждого варианта числовой `value` 1–4. `scenarioAnswers:null` означает незавершённый квест, объект содержит ровно семь ID. Максимум три условных вопроса — только рекомендации, **не** дополнительные оцениваемые ответы.

При `guests===1` поле `overnightGuests===1`, вопрос скрыт; при других гостях ответ о ночёвках обязателен. Каноническое значение 1 здесь следует из выбранного «Не приглашаю», а не заменяет произвольный пропуск. `bedtimeExact:null` — добровольное уточнение не дано, не означает «не имеет значения». «До 23:00»: 06:00–22:30; «С 23:00 до 01:00»: 23:00–01:00 включительно через полночь; «После 01:00»: 01:30–05:30; «Нет постоянного времени»: только `null`. Время `HH:MM` с минутами 00 или 30. Точное время не влияет на H/K/S.

## 5. Строгие условия

Оба профиля полностью валидируются **до** процентов. Для валидной пары вернуть **все** независимые причины в указанном порядке:

| Код | Условие |
|---|---|
| `CITY_MISMATCH` | разный город |
| `DISTRICTS_DISJOINT` | общий город, нет общего района |
| `BUDGET_DISJOINT` | `max(min)>min(max)`; касание допустимо |
| `AGE_USER_REJECTS_CANDIDATE` | возраст кандидата вне диапазона пользователя |
| `AGE_CANDIDATE_REJECTS_USER` | возраст пользователя вне диапазона кандидата |
| `SEX_USER_REJECTS_CANDIDATE` | предпочтение пользователя не `any` и не равно полу кандидата |
| `SEX_CANDIDATE_REJECTS_USER` | предпочтение кандидата не `any` и не равно полу пользователя |
| `HOUSING_FORMAT_MISMATCH` | матрица жилья раздела 2 |
| `MOVE_IN_TIMING_MISMATCH` | матрица срока раздела 2 |

`priorities` не создают жёстких фильтров. Обычный ответ о привычке даже с высоким приоритетом — не категорический запрет. Дополнительное жёсткое условие допустимо лишь при **отдельно явно выбранном требовании** и проверяемом факте кандидата. Текущая короткая анкета не имеет таких отдельных полей о собственном курении, питомцах или общей комнате. Не придумывать их. При неизвестном факте будущего явного требования — отдельный `missingData` («нужно уточнить»), ни подтверждение, ни блокер, ни штраф. В текущей схеме у валидной пары `missingData:[]`; сами `priorities` не порождают запись.

При любом блокере `eligible:false` и `score:null`, без фиктивного процента. Пол, возраст, бюджет, район, формат и срок не входят в численную формулу.

## 6. Приоритеты и пояснения

`priorities` содержит 0–3 уникальных ключа в указанном пользователем порядке: `budget`, `district`, `quiet`, `cleaning`, `guests`, `smoking`, `pets`, `personalItems`. Для H `quiet` повышает вес режима, `cleaning` — чистоты, `guests` и/или `personalItems` — гостей и границ (один раз). Остальные приоритеты задают порядок предупреждений, но не вес непроверенного фактора.

`preferenceDifferences` — только разные `smokingTolerance` и `petTolerance` в таком порядке, элемент ровно `{field,userValue,candidateValue}`. Это различие **предпочтений**, а не факт курения или наличия питомца. `priorityWarnings` — массив `{field,owner,userValue,candidateValue}` по фактическим различиям: сначала приоритеты пользователя в его порядке, затем ещё не перечисленные приоритеты кандидата в его порядке; `owner` равен `user`, `candidate` или `both`. Поля сравнения: budget→границы, district→выбор, quiet→quietAfter, cleaning→cleaning, guests→guests/overnightGuests, smoking→smokingTolerance, pets→petTolerance, personalItems→personalItemsRule. Текст предупреждения создаёт отчёт на основе этих значений. При исключении оба массива пусты.

## 7. Численная модель H/K/S

Индексы — учебная гипотеза о сходстве известных ответов, **не** вероятность отсутствия конфликтов или научный прогноз. H — предварительное сходство известных привычек и приоритетов, **не полностью проверенная взаимная приемлемость**. Если допустимые привычки соседа не указаны, фактор симметричен. Две личные оценки могут различаться весами собственных приоритетов, а не вымышленными границами допустимости.

### H: пять сфер

| ID | Название | Базовый вес | Факторы |
|---|---|---:|---|
| `rhythmNoise` | Режим и шум | 24 | `bedtime,wakeTime,quietAfter` |
| `cleanliness` | Чистота и обязанности | 20 | `cleaning,dishes` |
| `guestBoundaries` | Гости и личные границы | 19 | `guests,personalItemsRule` и `overnightGuests` только если оба приглашают гостей |
| `sharedFinances` | Финансы и общие расходы | 20 | `foodModel` |
| `homeWork` | Работа или учёба дома | 17 | `homeWorkDays` |

Для `bedtime,wakeTime`: одинаковые=1, вариант 4 с фиксированным=0,5, остальные `1-|a-b|/2`. Для `quietAfter`: одинаковые=1, вариант 6 с фиксированным=0,5, остальные `1-|a-b|/4`. Для `cleaning,dishes,guests,overnightGuests,homeWorkDays`: `1-|a-b|/3`. Для `foodModel`: одинаковые=1, вариант 4 с любым=1, пара 1↔3=0, остальные разные=0,5. Для `personalItemsRule`: одинаковые=1, разные=0,5. Сфера = среднее применимых факторов × 100 без промежуточного округления. Не считать конфликт дважды. `smokingTolerance` и `petTolerance` без факта о привычке не оцениваются числом.

Для каждой стороны независимо умножить вес выбранной приоритетной сферы на **1,2 один раз**, затем нормировать веса пяти сфер до суммы 1. Личные взвешенные оценки `a` и `b` (0–100) не округлять; `rawH = a + b === 0 ? 0 : 2 * a * b / (a + b)`. Математически H — это `rawH`, округлённое до целого. `individualWeightedScores={user:a,candidate:b}` — сырые значения. `categoryScores` — пять `{id,label,score,userWeight,candidateWeight,factors}` с `score=Math.round(rawSphereScore)` для показа; `userWeight` и `candidateWeight` — нормированные индивидуальные веса сферы. H не считается из округлённых категорий.

В JavaScript индекс сохраняется как `preliminaryScore: Math.round(rawH + Number.EPSILON * rawH)`. Вычислительная поправка компенсирует возможную погрешность представления чисел с плавающей точкой. Математическое значение 73,5 могло быть представлено как 73,49999999999999 и округлиться до 73 вместо 74. [Регрессионный тест округления](../tests/integration.test.mjs)

### K: семь решений

Одинаковые ответы — 100 (`same`); смыслово близкие — 75 (`close`); прочие разные — 50 (`different`). Все пары симметричны:

| ID | Близкие пары |
|---|---|
| `mondayMissedCleaning` | 1–2, 2–3, 2–4, 3–4 |
| `tuesdayPersonalItems` | 1–2, 2–3, 3–4 |
| `wednesdayUnapprovedExpense` | 1–2, 1–3, 2–4, 3–4 |
| `thursdaySharedRoom` | 1–2, 1–4, 2–3 |
| `fridayRepeatQuiet` | 1–2, 1–3, 2–4 |
| `saturdayIllness` | 1–2, 1–3, 2–3 |
| `sundayFutureRules` | 1–2, 1–4, 2–4 |

`K=сумма семи оценок/7` **без округления перед S**. Это сходство способов решения ситуаций, не моральная оценка; K не дублирует бытовые факторы H.

### Два этапа

До квеста: `stage:"preliminary"`, `scoreKind:"H"`, `preliminaryScore:H`, `conflictScore:null`, `finalScore:null`, `score:H`. После всех семи ответов: `stage:"full"`, `scoreKind:"S"`, `conflictScore:K` (сырое среднее), `finalScore:S=Math.round(0.8*H+0.2*K)`, `score:S`. Кандидатские ответы не означают, что квест прошёл пользователь. При исключении все оценки `null`.

### Проверяемый пример расчёта

В интеграционном эталоне обе стороны согласны по обязательным условиям, приоритетов нет. Сходство по уборке равно 2/3 (ответы 4 и 3), по посуде — 1. Сходство по сфере «Чистота и обязанности» равно (2/3 + 1)/2 = 5/6. Сходство по четырём остальным сферам равно 1. У обеих сторон одинаковые базовые веса, поэтому их взвешенные оценки совпадают. Гармоническое среднее оставляет это значение неизменным, и H = round(80 + 20 × 5/6) = 97.

В шести историях ответы совпали и дали по 100, в истории понедельника варианты 1 и 2 дали 75. Поэтому K = (6 × 100 + 75) / 7 ≈ 96,43, а S = round(0,8 × 97 + 0,2 × 675/7) = 97. До завершения квеста выдача сортируется по H, после — по S. Для одинаковых оценок используется ID кандидата.

Из корня репозитория выполните `node --test tests/integration.test.mjs`.


## 8. API алгоритма `window.RoomMatchMatching`

Имена и аргументы сохраняются:

```js
validateProfile(profile)                // {valid:boolean,errors:{[fieldPath]:string}}
calculateCompatibility(user,candidate)  // result
evaluateCandidates(user,candidates)     // {eligible:[{profile,result}],excluded:[{profile,result}]}
```

`validateProfile` собирает все ошибки, не меняя вход. Для не-объекта: `{valid:false,errors:{$:"Ожидается объект анкеты"}}`. Неизвестный ключ даёт ошибку по пути, например `scenarioAnswers.foo`. Отсутствующий `scenarioAnswers` — ошибка; явный `null` — предварительный этап. `calculateCompatibility` и `evaluateCandidates` требуют `user.id==="user-local"` и кандидатские ID диапазона; при невалидном профиле бросают `TypeError` с `.code="INVALID_USER_PROFILE"` или `"INVALID_CANDIDATE_PROFILE"` и `.details=errors`; для элемента списка есть `candidateIndex`. Не-массив кандидатов — `INVALID_CANDIDATES`, повтор ID — `DUPLICATE_CANDIDATE_ID`. Ошибки не содержат анкету.

У подходящего результата определены `candidateId,eligible,stage,scoreKind,score,preliminaryScore,conflictScore,finalScore,individualWeightedScores,blockerCodes,blockers,missingData,commonBudget,commonDistrictSelection,housingMatch,moveInMatch,categoryScores,habitsBreakdown,scenarioBreakdown,preferenceDifferences,priorityWarnings`. `commonBudget={min,max}`; `commonDistrictSelection` — форма раздела 3. `habitsBreakdown` — применённые факторы в порядке пяти сфер, элементы `{field,userValue,candidateValue,factor}`. `scenarioBreakdown` до квеста пустой; после — семь `{id,userChoice,candidateChoice,score,relation}`. `habitScore` — алиас H, `scenarioScore` — алиас K/null для временной адаптации старого отображения; новые поля являются нормативными. `categoryScores` содержит пять сфер раздела 7.

`housingMatch` у допущенной пары — объект `{userFormat,candidateFormat,relation}`. Первые два значения — обязательные коды `housingFormat` из раздела 2. `relation:"joint_rent"` только при `joint_rent` у обоих; `"room_pair"` — для `seeking_room` ↔ `offering_room`. `moveInMatch` — объект `{userTiming,candidateTiming,relation}` с обязательными кодами `moveInTiming` из раздела 2. `relation:"same"` при равных кодах; иначе `"flexible"`, если хотя бы один код `flexible`; иначе `"near_term"` для двух разных совместимых значений из `asap`, `within_month`, `within_three_months`. Оба объекта создаются только для допущенной пары. При любой несовместимости они равны `null`, а соответствующие коды `HOUSING_FORMAT_MISMATCH` и/или `MOVE_IN_TIMING_MISMATCH` входят в `blockerCodes`. Отсутствующий или недопустимый формат/срок — ошибка валидации до расчёта, а не `missingData` или совместимость по умолчанию.

При исключении `eligible:false`, `score/preliminaryScore/conflictScore/finalScore/habitScore/scenarioScore/individualWeightedScores/commonBudget/commonDistrictSelection/housingMatch/moveInMatch:null`, `blockerCodes` и `blockers` — все причины, остальные массивы пусты. `stage` и `scoreKind` отражают состояние квеста, но UI не выводит процент. `evaluateCandidates` сортирует допущенных по текущему `score` убыванию, затем по ID; исключённые сохраняют порядок входа. Числового порога допуска нет. Входы не изменяются.

### 8.1. Необязательная диагностика для интерфейса

```js
const diagnostic = RoomMatchMatching.diagnoseSelection(selection, user, { visibleEligibleCount });
```

- `selection` — полный результат `evaluateCandidates` для того же профиля до текстового поиска и пагинации. От `user` нужен только `cityId`, поэтому можно передать `{ cityId }`.
- Третий аргумент необязателен. `visibleEligibleCount` — число допущенных анкет после активного текстового поиска, до пагинации. Без активного поиска пропустите аргумент или передайте `{ visibleEligibleCount: null }`. Число должно быть целым и лежать в диапазоне от `0` до `selection.eligible.length`, иначе выбрасывается `RangeError`.
- Результат содержит `cityId`, `status`, `eligibleCount`, `excludedCount`, `visibleEligibleCount`, `cityCandidateCount`, `cityExcludedCount`, `outsideCityCount`, `blockerCounts` и `cityBlockerCounts`. Счётчики — неотрицательные целые, `visibleEligibleCount` может быть `null`. `cityCandidateCount` включает допущенные и исключённые анкеты выбранного города, `outsideCityCount` — анкеты других городов. Оба числа относятся к исходной выборке подбора.
- `blockerCounts` содержит встреченные причины всех исключений, `cityBlockerCounts` — только причины исключений анкет с `profile.cityId === user.cityId`. Оба массива состоят из `{code, count}` с `count > 0`, упорядочены по убыванию `count`, затем по коду в лексикографическом порядке. Одна анкета может прибавить единицу нескольким причинам, поэтому их сумма может превышать число исключённых анкет.

| `status` | Условие | Что показать |
|---|---|---|
| `no_matches` | `eligibleCount === 0` | Если `cityCandidateCount > 0`, показать частые причины из `cityBlockerCounts`. Если `cityCandidateCount === 0`, сообщить, что в исходной выборке нет анкет выбранного города. `outsideCityCount` можно показать отдельно. |
| `no_search_results` | Есть допущенные, но `visibleEligibleCount === 0` | Предложить очистить или изменить текстовый запрос. Обязательные условия уже пропустили `eligibleCount` анкет. |
| `has_matches` | Есть допущенные и число результатов поиска положительно или равно `null` | Показать допущенные, при необходимости использовать городские причины как справку. |

Причины описывают текущий результат. Из их частоты нельзя вывести, сколько анкет появится после изменения одного условия. Поиск, пагинация и подписи кодов из §5 остаются в UI. Метод читает готовый результат, не меняет входы, фильтры, H/K/S или три существующих метода matching.

## 9. API отчёта `window.RoomMatchReport`

Для пояснений в отчёте учитываются режим выбора районов и набор их идентификаторов независимо от порядка перечисления. Одинаковые наборы при одинаковом режиме больше не создают ложного разногласия. Обязательные географические ограничения подбора сохранились. [Регрессионный тест районов](../tests/report.test.mjs)

`buildSummary(user,candidate,result)` и `buildDetails(user,candidate,result)` принимают валидные профили и результат matching для пары, **не пересчитывают H/K/S**. Для исключённого возвращают только `{candidateId,eligible:false,score:null,blockerCodes,blockers}`.

Для подходящего `buildSummary` возвращает `candidateId,eligible,stage,scoreKind,score,preliminaryScore,conflictScore,finalScore,headline,categoryScores,matches,differences,questions,priorityWarnings`. `matches` — до двух подтверждённых совпадений, `differences` — до трёх подтверждённых различий, `questions` — до трёх неповторяющихся вопросов. До квеста история решений не упоминается как пройденная. Нейтральный вопрос — предложение обсудить будущее, не факт о поведении.

`buildDetails` добавляет `habitsBreakdown,scenarioBreakdown,preferenceDifferences,individualWeightedScores,missingData,categoryAnswers,recommendations,agreementsDraft` и конкретные ответы обеих сторон по пяти сферам. Риски формулируются условно, договорённости — как черновик. Тексты — строки, не HTML. Для сравнения 2–3 кандидатов UI располагает рядом краткие отчёты; отдельного расчёта не требуется.

`categoryAnswers` в `buildDetails` — массив ровно пяти объектов в порядке `rhythmNoise`, `cleanliness`, `guestBoundaries`, `sharedFinances`, `homeWork`. Каждый элемент имеет `{id:string,answers:Array<{field:string,userValue:number,candidateValue:number,userLabel:string,candidateLabel:string}>}`. `field` — код вопроса соответствующей сферы, числовые значения — действительные ответы двух анкет, подписи — строки из `RoomMatchQuestions[field].options` для этих значений. `overnightGuests` не включается, если хотя бы одна сторона указала `guests===1`. Пример одного корректного элемента для двух анкет с одинаковым ответом `dishes:1`:

```js
{
  id: "cleanliness",
  answers: [
    {field: "cleaning", userValue: 2, candidateValue: 3,
      userLabel: "Каждые 2–3 дня", candidateLabel: "Раз в неделю"},
    {field: "dishes", userValue: 1, candidateValue: 1,
      userLabel: "Сразу после еды", candidateLabel: "Сразу после еды"}
  ]
}
```

Ошибки report: невалидный пользователь/кандидат — `TypeError` с `code="INVALID_USER_PROFILE"` / `"INVALID_CANDIDATE_PROFILE"` и `details=errors`; неверный result — `INVALID_MATCH_RESULT` с путём ошибки; чужой candidateId — `MISMATCHED_RESULT` и `details={expectedCandidateId,actualCandidateId}`. Порядок: пользователь, кандидат, структура результата, ID. В ошибку не копировать текст анкеты.

## 10. API хранения `window.RoomMatchStorage`

**Единственные ключи:** `roommatch.profile.v5`, `roommatch.favorites.v5`. Старые ключи v4 и других схем **не читать, не мигрировать, не перезаписывать, автоматически не удалять**. Сохранение — отдельный явный выбор UI; подбор без сохранения работает в памяти. `saveProfile` не хранит `aboutMe`, контакты, демо-заявки, каталог, отчёты или проценты. `scenarioAnswers:null` разрешён.

```js
saveProfile(profile)               // {ok:true} или {ok:false,code:"INVALID"|"UNAVAILABLE"|"QUOTA",message}
loadProfile()                      // {ok:true,status:"missing",profile:null} / {ok:true,status:"loaded",profile} / ошибка
deleteProfile()                    // {ok:true} / UNAVAILABLE
loadFavorites()                    // {ok:true,ids:[...],removedIds:[...]} / ошибка
setFavorite(candidateId,selected) // {ok:true,ids:[...]} / ошибка
clearAll()                         // {ok:true} / UNAVAILABLE
```

`loadProfile`: неверный JSON — `CORRUPTED`; JSON-объект без `schemaVersion` или с версией ниже 5 — `OLD_SCHEMA`; версия 5 с неверными/лишними полями либо другая структура — `INVALID_PROFILE`; отказ доступа — `UNAVAILABLE`. Не исправлять повреждение молча. `saveProfile` принимает лишь полный валидный `id:"user-local"`; лишний ключ даёт `INVALID` без записи; квота — `QUOTA`. `loadFavorites`/`setFavorite` проверяют полный текущий каталог из 4 050 валидных анкет с уникальными ID; иначе `CATALOG_UNAVAILABLE`. Пустая запись даёт пустой список. Повреждённый JSON или массив не из строк — `CORRUPTED` без записи. `INVALID` — только плохие аргументы или неизвестный ID. Дубликаты удаляются с сохранением первого появления; устаревшие ID выдаются в `removedIds`. `loadFavorites` не переписывает данные; успешный `setFavorite` пишет канонический список. `clearAll` удаляет только два ключа v5, не вызывает `localStorage.clear()`; частичный отказ — `UNAVAILABLE`, без ложного успеха.

`localStorage` не шифрует данные от человека с доступом к профилю браузера или скрипта на том же origin. Проверять хранение через локальный HTTP origin; Node VM тесты не равны браузерной проверке.

## 11. Демо-знакомство и границы безопасности

Контактный черновик хранится во внутреннем объекте интерфейса `draft.contacts`: ключ обозначает платформу, значение — введённый текст. Черновик не входит в профиль, API подбора и сохраняемую запись. Настоящие контакты не требуются. Демо-заявка обрабатывается в браузере без отправки сообщения. Состояние хранится в памяти вкладки, а при условном принятии показывается нерабочий тестовый идентификатор. Исключённому кандидату заявка недоступна. Нет чата, регистрации, серверных заявок и настоящего обмена контактами.

## 12. Каталог, тесты и интеграция

`RoomMatchData` содержит **ровно 4 050** демонстрационных анкет: Москва — 3 000, Санкт-Петербург — 450, остальные восемь городов — по 75. Первые 2 050 анкет сохраняются целиком и в прежнем порядке. Профили `candidate-2051`…`candidate-4050` добавляются отдельной воспроизводимой генерацией при загрузке. У 1 200 из них имена с фамилиями, у 800 — уникальные псевдонимы. У всех кандидатов семь ответов действующего квеста.

Проверки охватывают валидность, распределение, уникальность, семь текстов и 28 вариантов, все 16 пар каждого дня, форматы и сроки, взаимные фильтры, веса, гармоническое среднее, округление, два этапа, отчёты, хранение, ошибки и неизменность входов. Время и память измерялись отдельно. Прежний эталон B=88/Q=79/S=85 — **исторический**, не ожидание схемы 5. `tests/fixtures/roommatch-integration.json` использует H/K/S. [Журнал проверок](review.md)

Интерфейс подключён к схеме 5. В нём работают жилищные поля, предварительный и уточнённый подбор, семь историй, пять сфер, причины исключения, сравнение двух или трёх кандидатов, явное сохранение и уведомление о данных. Сводка отчёта выводит готовые H/K/S, а разбор каждой ситуации использует `scenarioBreakdown` и утверждённые тексты. Размещение и переходы описаны в проекте интерфейса. Общие изменения согласуют обе участницы. [Проект интерфейса](ui.md)

# Спецификация v1 — NetWorth & Pick Recommendation

## Feature 1: NetWorth Расчёт

### Описание
Вывести текущий нетворт игрока в оверлей. NetWorth = золото (надёжное + ненадёжное) + суммарная стоимость всех предметов в инвентаре, рюкзаке, курьере и других слотах.

### Источник данных
- **GSI**: поля `player.gold_reliable`, `player.gold_unreliable`, `items` (все слоты).
- **OpenDota API**: `https://api.opendota.com/api/constants/items` — прайс-лист предметов (загружается один раз при старте).

### Алгоритм

#### 1. Загрузка прайс-листа
- При старте приложения: выполнить запрос к `https://api.opendota.com/api/constants/items`.
- Результат: кэш в памяти (`itemCostMap`), структура: `{ "item_name": cost, ... }`.
- **Обработка ошибок**: если запрос не удался → логировать предупреждение, использовать пустой словарь. При обращении к отсутствующему ключу возвращать 0.
- **Частота обновления**: один раз при инициализации (no hot-reload).

#### 2. Расчёт NetWorth
```
NetWorth = gold_reliable + gold_unreliable + Σ(item_costs)

Где Σ(item_costs) = сумма стоимостей всех предметов в GSI.items

Для каждого предмета:
  1. Получить name (например, "item_branches").
  2. Найти цену в itemCostMap; если не найдено → 0.
  3. Если тип предмета type === "use" И item_charges > 0:
       cost_итого = cost × item_charges
  4. Иначе: cost_итого = cost (без множителя на charges).
  5. Добавить в сумму.
```

#### 3. Реализация
- **Место**: `main/computed.ts` → функция `normalizePlayer()` или отдельная функция `calculateNetWorth()`.
  - Заменить: `netWorth: asNumber(playerCandidate.net_worth)` 
  - На: `netWorth: calculateNetWorth(latestState, itemCostMap)`.
- **Поля предмета из GSI**: 
  - `name` (string) — имя предмета, ключ в itemCostMap.
  - `item_charges` (number | undefined) — количество зарядов (если есть).
  - (из API: `type` для определения нужно ли умножать на charges, но это может быть упрощено через whitelist имён).

#### 4. Отображение
- **Компонент**: `renderer/overlay/Overlay.tsx` (уже готов).
- **Строка**: "Networth: [значение]" (форматируется через `formatMetricValue()`).
- **Условие вывода**: 
  - Если `computed.player.netWorth !== null` → показать число.
  - Иначе → "—".

### Типы данных
- `ComputedPlayer.netWorth: number | null` (уже определено в `shared/types.ts`).

### Тестирование
1. Запустить приложение, проверить логи: успешно ли загрузился прайс-лист.
2. Зайти в матч, проверить:
   - NetWorth обновляется при покупке предметов.
   - NetWorth увеличивается при получении золота.
   - Заряды умножаются корректно (clarity × 3 стоит 3× больше).

---

## Feature 2: Pick Recommendation

### Описание
На этапе **предматча** показывать список из топ-5 рекомендуемых героев для пика, основываясь на матчапах против уже выбранных врагов.

### Источник данных
- **GSI**: `map.draft` или поле с информацией о выбранных врагами героях (hero_id).
- **OpenDota API**: 
  - `https://api.opendota.com/api/heroes/{hero_id}/matchups?duration_bin=all` — матчапы для каждого врага.

### Алгоритм

#### 1. Получение пики врагов
- Из GSI `map.draft` или аналогичного поля извлечь список hero_id выбранных врагами героев.
- Если пиков < 1 → рекомендации не показывать (ждём, пока враги выберут хотя бы одного).

#### 2. Запрос матчапов
- Для каждого врага запросить его worst matchups API.
- Собрать результаты в структуру: `{ [enemy_hero_id]: { [ally_hero_id]: winrate, ... }, ... }`.
- **Кэш**: в пределах одного сеанса рекомендации кэшировать (не переспрашивать API за итерацию).
- **Обработка ошибок**: если запрос упал для одного героя → логировать, пропустить; продолжить с остальными.

#### 3. Расчёт среднего winrate для каждого кандидата
```
For each potential_hero in [all ~123 heroes]:
  avg_winrate = (Σ(winrate_vs_enemy1, winrate_vs_enemy2, ...)) / count_of_enemies
  
Где winrate_vs_enemyN = winrate из matchups для данного врага (или 0, если матчапа нет).
```

#### 4. Фильтрация и сортировка
- Отсортировать всех кандидатов по `avg_winrate` (по убыванию).
- Взять **Top 5**.
- Исключить (опционально) героев, у которых `avg_winrate < 45%` или других явных аутсайдеров (если нужно).

#### 5. Реализация
- **Место**: 
  - Логика: `main/opendota.ts` (добавить функцию `fetchPickRecommendations(enemyHeroIds: number[])`).
  - Поле в `ComputedGsiState`: `recommendations: Array<{ heroName: string; avgWinrate: number }> | null`.
  - UI: `renderer/overlay/Overlay.tsx` → условный блок для предматча.
- **Триггер пересчёта**: 
  - При изменении GSI state (в `ipcHandlers.ts` → `onLatestGsiStateChanged`).
  - Проверить: изменились ли враги → если да → пересчитать.

#### 6. Отображение

**Условия:**
- Показывать **только** если `map.game_state !== DOTA_GAMERULES_STATE_GAME_IN_PROGRESS`.
- Если враги ещё не выбрались → не показывать (ждать).

**UI:**
```
Recommended picks:
1. Anti-Mage — 54.2%
2. Spectre — 52.8%
3. Void Spirit — 51.5%
4. Juggernaut — 50.9%
5. Phantom Assassin — 50.2%
```

**Формат:**
- Список 5 строк.
- Каждая строка: `[Hero Name] — [Avg Winrate]%` (одна десятичная).

#### 7. Переключение режимов оверлея
- **Предматч** (`game_state !== IN_PROGRESS`): показывать рекомендации.
- **Матч** (`game_state === IN_PROGRESS`): показывать обычный оверлей (NetWorth, GPM, XPM, Benchmark).

### Типы данных
- Расширить `ComputedGsiState`:
  ```typescript
  export interface ComputedGsiState {
    // ... existing fields ...
    recommendations: Array<{ heroName: string; avgWinrate: number }> | null;
  }
  ```
- Расширить `OverlayViewData`:
  ```typescript
  export interface OverlayViewData {
    // ... existing fields ...
    overlayMode: "prematch" | "in_game"; // или что-то подобное
    recommendedPicks: Array<{ heroName: string; avgWinrate: string }> | null;
  }
  ```

### Тестирование
1. Запустить приложение.
2. Зайти в режим пика.
3. Враги выбирают героев → проверить, что рекомендации обновляются в реальном времени.
4. Проверить логи: успешны ли запросы к OpenDota API.
5. Как только игра начинается (`game_state === IN_PROGRESS`) → оверлей переключается на обычный режим.

---

## Общие требования

### Обработка ошибок
- Все запросы к OpenDota API должны иметь retry-логику или graceful fallback.
- Ошибки логировать (в `main/logger.ts`).

### Производительность
- Прайс-лист загружается один раз → кэшируется.
- Матчапы для рекомендаций кэшируются в пределах сеанса (не переспрашивать за итерацию).
- NetWorth пересчитывается при каждом обновлении GSI (каждые 0.1 сек по конфигу).

### Совместимость с v0
- Все изменения — **backward compatible**.
- Старая функциональность (GPM, XPM, Benchmark) остаётся без изменений.

---

## Порядок реализации (рекомендуется)

1. **NetWorth** (меньше зависимостей):
   - Загрузка прайс-листа из OpenDota API.
   - Реализация расчёта в `computed.ts`.
   - Тестирование на реальном матче.

2. **Pick Recommendation**:
   - Парсинг `map.draft` из GSI.
   - Реализация `fetchPickRecommendations()`.
   - UI компонент в оверлее.
   - Переключение режимов (prematch ↔ in_game).


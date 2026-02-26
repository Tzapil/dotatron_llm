# TODO — Dota 2 GPM/XPM Overlay (MVP)

> Цель: Electron + React overlay поверх Dota 2 (borderless), GSI (:4000), OpenDota benchmarks, обновление каждые 10 сек, Settings окно, хоткей Alt+O.

---

## A. Базовый каркас проекта

- [ ] A1. Инициализировать проект (Electron + React + TypeScript)
  - [ ] Создать папки `/main`, `/renderer`, `/shared`
  - [ ] Настроить dev-режим (renderer dev server + electron)
  - [ ] Добавить build-скрипт
  - [ ] Добавить базовые скрипты: `dev`, `build`, `start` (и `lint` если есть)
- [ ] A2. Поднять Electron main + базовый renderer
  - [ ] Окно открывается, React рендерится
  - [ ] `/shared/types.ts` создан (заглушки под типы)
- [ ] A3. Добавить базовый IPC каркас
  - [ ] `app:ping` работает
  - [ ] `app:getStatus` возвращает заглушку

---

## B. Окна + управление (WindowManager)

- [ ] B1. Реализовать `windowManager`
  - [ ] Overlay окно: alwaysOnTop, transparent, frame=false, resizable=false, skipTaskbar=true
  - [ ] Settings окно: обычное, отдельный экран
  - [ ] Оба окна открываются и показывают разные UI
- [ ] B2. Развести UI по экранам
  - [ ] `/renderer/overlay/Overlay.tsx`
  - [ ] `/renderer/settings/Settings.tsx`

---

## C. GSI сервер и статус подключения

- [ ] C1. Поднять HTTP сервер GSI на `127.0.0.1:4000`
  - [ ] Принимать POST JSON, не падать на невалидном JSON
  - [ ] Хранить `latestState` в main
- [ ] C2. IPC: `gsi:getLatestState`
  - [ ] Возвращает latestState или null
- [ ] C3. Логика connected/not connected по таймауту
  - [ ] `gsiConnected = true` если POST был недавно (N секунд)
  - [ ] `app:getStatus` возвращает `gsiConnected`, `lastGsiAt`
- [ ] C4. Settings отображает статус GSI
  - [ ] "Connected / Not connected"
  - [ ] "Last update: X sec ago"

---

## D. Настройки: Player Name (electron-store)

- [ ] D1. Подключить `electron-store`
  - [ ] Ключ `playerName`
- [ ] D2. IPC: `settings:getPlayerName`, `settings:setPlayerName`
- [ ] D3. Settings UI: input + Save
  - [ ] Имя подгружается при старте окна
  - [ ] Имя сохраняется между перезапусками

---

## E. Main: вычисленные данные (match/player) для UI

- [ ] E1. Определение `matchInProgress` по `map.game_state`
  - [ ] Если не IN_PROGRESS → Waiting for match
- [ ] E2. Поиск игрока по `player.name` (первое совпадение)
  - [ ] Если матч идет, но игрок не найден → Waiting for player
- [ ] E3. IPC: `gsi:getComputed`
  - [ ] matchInProgress, playerFound, player (normalized), rawGameState

---

## F. OpenDota benchmarks (один раз на матч)

- [ ] F1. Реализовать `/main/opendota.js`
  - [ ] GET `/api/benchmarks?hero_id=XXX`
  - [ ] Достать `gold_per_min.pct50`, `xp_per_min.pct50`
  - [ ] Обработка ошибок: avg=null + error flag, без падения
- [ ] F2. Benchmark state в main
  - [ ] `BenchmarkState`: idle/loading/loaded/error + avgGpm/avgXpm
- [ ] F3. Логика “один раз на матч”
  - [ ] При IN_PROGRESS + hero_id + не загружено → грузить
  - [ ] Сбрасывать при выходе из матча или смене hero_id
- [ ] F4. Статусы в Settings
  - [ ] "Benchmark Loaded / Error / Loading / Idle"
  - [ ] Показ hero_id (если есть)

---

## G. Renderer: обновление раз в 10 сек + расчёты diff

- [ ] G1. Hook `/renderer/hooks/useGameData.ts`
  - [ ] `setInterval` каждые 10 секунд
  - [ ] IPC `gsi:getComputed`
  - [ ] diff_gpm = live_gpm - avg_gpm (только если оба есть)
  - [ ] diff_xpm = live_xpm - avg_xpm (только если оба есть)
  - [ ] Нормализация отсутствующих значений → "—"
- [ ] G2. Overlay UI по ТЗ
  - [ ] Минималистичный дизайн (rgba(0,0,0,0.6), padding, шрифт)
  - [ ] Waiting состояния
  - [ ] Diff цвет: зелёный >0, красный <0
  - [ ] Avg/Diff = "—" если OpenDota error

---

## H. Overlay: интерактивность, Alt+O, drag, сохранение позиции

- [ ] H1. Глобальный хоткей Alt+O
  - [ ] Переключение click-through ↔ interactive
- [ ] H2. Реализовать click-through в overlay окне
  - [ ] В click-through клики проходят в игру
  - [ ] В interactive можно взаимодействовать с overlay
- [ ] H3. Draggable режим только в interactive
  - [ ] Перетаскивание окна мышью
  - [ ] Сохранение x,y в localStorage
  - [ ] Восстановление позиции при запуске

---

## I. Edge cases (таблица из ТЗ)

- [ ] I1. Нет GSI соединения → Settings: Not connected
- [ ] I2. Матч не начался → Overlay: Waiting for match
- [ ] I3. Игрок не найден → Overlay: Waiting for player
- [ ] I4. OpenDota не ответил → Avg/Diff = "—" (приложение не падает)
- [ ] I5. Несколько одинаковых имён → берём первое
- [ ] I6. player.net_worth отсутствует → "—"
- [ ] I7. gpm/xpm отсутствуют → "—"
- [ ] I8. Любой “кривой” payload GSI → не падать

---

## J. README

- [ ] J1. Как найти папку Dota 2
- [ ] J2. Пример `gamestate_integration_overlay.cfg` (нужные поля player/map)
- [ ] J3. Требование Borderless Windowed
- [ ] J4. Порт 4000
- [ ] J5. Запуск приложения (dev/build)
- [ ] J6. Горячая клавиша Alt + O
- [ ] J7. Troubleshooting: “Not connected”, “Waiting for player/match”

---

## K. Smoke-check (перед “готово”)

- [ ] K1. `npm run dev` → два окна работают
- [ ] K2. Dota 2 borderless + cfg установлен → Settings показывает Connected
- [ ] K3. Ввел Player Name → overlay на матче показывает данные
- [ ] K4. Benchmark загрузился (или Error без падения)
- [ ] K5. Diff корректный (+/− и цвета)
- [ ] K6. Alt+O переключает режим, в interactive можно перетащить
- [ ] K7. Позиция восстановилась после перезапуска
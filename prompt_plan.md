# Prompts — Dota 2 GPM/XPM Overlay (MVP)
Последовательность промптов для LLM-генерации кода. Выполнять строго по порядку: Prompt 1 → Prompt 15.  
Каждый промпт содержит: **Цель → Контекст → Задачи → Ограничения → Что написать в конце**.

---

## Prompt 1 — Создать каркас Electron + React + TypeScript

Цель: создать рабочий каркас Electron + React + TypeScript для Windows (MVP).

Контекст:
- Репозиторий пустой, кода нет.

Задачи:
1) Инициализируй проект (Node + package.json), добавь зависимости и структуру:
   - /main
   - /renderer
   - /shared
2) Настрой TypeScript для main и renderer.
3) Подними dev-режим: одновременно запускается renderer dev server и Electron.
4) Добавь build-режим (без инсталлятора).
5) В /renderer сделай минимальный React UI с текстом: “Overlay running”.
6) В /main сделай Electron main, который создаёт окно и грузит renderer.
7) В /shared/types.ts добавь базовые типы-заглушки (потом расширим).

Ограничения:
- Не добавляй автообновления, трей, установщик.
- Держи MVP просто: минимум зависимостей.
- Команды package.json: dev, build, start (lint — опционально).

В конце ответа:
- Опиши структуру проекта.
- Приведи команды запуска dev/build/start.
- Укажи, какие порты/URL использует dev server.

## Prompt 2 — Реализовать WindowManager: Overlay и Settings окна

Цель: добавить два окна: Overlay и Settings, с нужными параметрами.

Контекст:
- Проект Electron + React уже запускается.
- Есть /main и /renderer.
- Есть один renderer entry/страница с текстом “Overlay running”.

Задачи:
1) Добавь /main/windowManager.(ts|js) и вынеси туда:
   - создание overlay окна
   - создание settings окна
   - методы получения ссылок на окна
2) Overlay окно:
   - alwaysOnTop: true
   - transparent: true
   - frame: false
   - resizable: false
   - skipTaskbar: true
   - позиция по умолчанию: левый верхний угол
3) Settings окно:
   - обычное (frame=true)
   - отдельный экран/страница
4) В main startup создай оба окна.
   - Settings можно показывать сразу или по команде, но должно быть удобно тестировать.
5) В renderer добавь два экрана:
   - /renderer/overlay/Overlay.tsx — простой контент-заглушка
   - /renderer/settings/Settings.tsx — простой контент-заглушка
   - Настрой маршрутизацию или отдельные entry так, чтобы окна показывали разные экраны.

Ограничения:
- Пока без бизнес-логики и IPC.
- Не добавляй сложные UI либы.

В конце ответа:
- Объясни как окна получают разные страницы (route/entry).
- Дай команды, как проверить, что оба окна открылись.

## Prompt 3 — Базовый IPC слой и типы сообщений

Цель: добавить IPC каркас между main и renderer.

Контекст:
- Есть WindowManager и два окна (Overlay и Settings) с разными экранами.
- Приложение запускается в dev.

Задачи:
1) Добавь /main/ipcHandlers.(ts|js) и зарегистрируй ipcMain.handle для:
   - "app:ping" -> { ok: true }
   - "app:getStatus" -> базовый статус-заглушка (позже расширим)
2) В /shared/types.ts добавь типы:
   - PingResponse
   - AppStatus (пока минимум полей)
3) В renderer добавь helper для IPC invoke (например /renderer/ipc.ts).
4) На Settings экране:
   - при загрузке вызови app:ping и app:getStatus
   - отобрази результаты на странице (простым текстом)

Ограничения:
- Не добавляй GSI/OpenDota.
- Код должен компилироваться и работать.

В конце ответа:
- Приведи пример, что именно видно в Settings (текст).
- Коротко перечисли IPC каналы, которые появились.

## Prompt 4 — HTTP сервер GSI на :4000 и хранение latestState

Цель: поднять HTTP сервер для Dota 2 GSI и хранить latestState в main процессе.

Контекст:
- IPC уже работает (app:ping, app:getStatus).
- Два окна существуют.
- В проекте пока нет server.js.

Задачи:
1) Реализуй /main/server.(ts|js):
   - HTTP server на 127.0.0.1:4000
   - принимает POST JSON payload от Dota 2 GSI
   - сохраняет latestState в памяти
2) Добавь в /main/ipcHandlers:
   - "gsi:getLatestState" -> latestState или null
3) Добавь обработку ошибок:
   - не POST -> 405
   - невалидный JSON -> 400
   - не падать ни при каких ошибках
4) В Settings UI:
   - добавь блок "GSI Connected: Not connected" пока данных нет
   - добавь "Last state received: yes/no" (просто факт)

Ограничения:
- Пока без таймаутов и сложной логики connected.
- Не внедряй парсинг полей матча — только хранение.

В конце ответа:
- Покажи пример curl команды для тестового POST.
- Опиши, что должно измениться на Settings после POST.

## Prompt 5 — Таймаут “GSI Connected / Not connected” и статус в app:getStatus

Цель: реализовать connected/not connected статус GSI через таймаут.

Контекст:
- Есть /main/server и latestState, IPC gsi:getLatestState.
- Settings умеет показывать факт наличия state.
- app:getStatus пока заглушка.

Задачи:
1) В main добавь учёт времени последнего полученного GSI POST: lastGsiAt.
2) Определи gsiConnected:
   - true, если lastGsiAt был в пределах последних N секунд (например 10)
   - иначе false
3) Расширь app:getStatus:
   - gsiConnected: boolean
   - lastGsiAt: number|null
4) В Settings UI:
   - показывай "GSI: Connected / Not connected"
   - если lastGsiAt есть, показывай "Last update: X sec ago"
5) Обновление статуса:
   - Settings должен периодически обновляться (например раз в 1-2 секунды)
   - очистка интервала при unmount

Ограничения:
- Без вычислений GPM/XPM.
- Не ломать существующие IPC.

В конце ответа:
- Опиши, как проверить работу таймаута вручную (POST → ждать → увидеть Not connected).

## Prompt 6 — electron-store: Player Name (get/set) + UI Save

Цель: добавить сохранение player.name через electron-store и UI сохранения.

Контекст:
- Settings уже показывает живой статус GSI.
- IPC настроен.
- playerName пока нигде не хранится.

Задачи:
1) Подключи electron-store в main.
2) Создай ключ "playerName".
3) Добавь IPC:
   - "settings:getPlayerName" -> string | ""
   - "settings:setPlayerName" -> принимает string, trim, сохраняет, возвращает { ok: true }
4) Settings UI:
   - Input Player Name (контролируемый)
   - Кнопка Save
   - При загрузке окна — загрузить текущее имя и заполнить input
   - После Save показать краткий статус “Saved”/“OK” (без сложных уведомлений)

Ограничения:
- Минимум UX: достаточно input + button + статус.
- Не добавляй сложные формы и библиотеки.

В конце ответа:
- Напиши, где хранится значение (electron-store) и как проверить persistence (перезапуск).

## Prompt 7 — Поиск игрока по имени в latestState + вычисление “Waiting for player”

Цель: добавить вычисленный слой в main: matchInProgress и playerFound по playerName.

Контекст:
- latestState хранится.
- playerName хранится в electron-store.
- Есть IPC gsi:getLatestState и app:getStatus.

Задачи:
1) В main реализуй функцию поиска игрока по имени:
   - берём playerName из store
   - ищем в incoming latestState первое совпадение по имени
   - если несколько совпадений — берём первое
2) Реализуй matchInProgress:
   - matchInProgress = (map.game_state === "DOTA_GAMERULES_STATE_GAME_IN_PROGRESS")
   - если game_state отсутствует — matchInProgress=false
3) Добавь новый IPC:
   - "gsi:getComputed" -> возвращает:
     - matchInProgress: boolean
     - playerFound: boolean
     - player: { name?, heroId?, netWorth?, gpm?, xpm? } | null (все optional/nullable)
     - rawGameState: string|null
4) Settings UI:
   - если !matchInProgress → показать “Waiting for match...”
   - если matchInProgress && !playerFound → “Waiting for player...”

Ограничения:
- Будь устойчив к различиям структуры GSI payload: не падай.
- Пока не делай OpenDota.

В конце ответа:
- Опиши ожидаемый вывод в Settings в 3 кейсах: (нет матча / матч идёт, игрок не найден / матч идёт, игрок найден).

## Prompt 8 — OpenDota клиент: opendota.js + типы pct50

Цель: добавить OpenDota API клиент для benchmarks.

Контекст:
- Есть gsi:getComputed (match/player info).
- hero_id будет нужен, но пока не используем для запросов.
- В /main нет opendota модуля.

Задачи:
1) Создай /main/opendota.(ts|js) с функцией fetchBenchmarks(heroId).
2) Запрос:
   GET https://api.opendota.com/api/benchmarks?hero_id=XXX
3) Из ответа возьми:
   - gold_per_min.pct50
   - xp_per_min.pct50
4) Нормализуй результат:
   - { avgGpm: number|null, avgXpm: number|null, error: boolean }
5) Добавь таймаут запроса (разумный) и обработку ошибок:
   - при любой ошибке не падай, возвращай avg=null и error=true
6) В /shared/types.ts добавь BenchmarkState:
   - status: "idle" | "loading" | "loaded" | "error"
   - avgGpm: number|null
   - avgXpm: number|null

Ограничения:
- Не добавляй тяжёлые зависимости.
- Не кешируй на диск (вне MVP).

В конце ответа:
- Покажи пример вызова fetchBenchmarks(heroId) и какой объект возвращается при успехе/ошибке.

## Prompt 9 — “Один раз на матч”: загрузка benchmark при начале матча и hero_id

Цель: загружать OpenDota benchmark один раз на матч и отдавать его в computed.

Контекст:
- Есть fetchBenchmarks(heroId) в /main/opendota.
- Есть gsi:getComputed, который отдаёт player.heroId (если найден).
- В main пока нет benchmark state.

Задачи:
1) В main добавь BenchmarkState в памяти и поля контроля:
   - benchmark: BenchmarkState
   - benchmarkHeroId: number|null
   - флаг “загружено для текущего матча/героя”
2) Триггер загрузки:
   - matchInProgress=true
   - player.heroId определён
   - benchmark ещё не загружен для этого heroId
   -> поставить status=loading и вызвать fetchBenchmarks
3) Сброс:
   - если matchInProgress стало false → сбросить benchmark в idle
   - если heroId изменился → сбросить и загрузить заново
4) Расширь IPC gsi:getComputed:
   - добавь benchmark: BenchmarkState
   - добавь benchmarkHeroId
5) Расширь app:getStatus:
   - benchmarkStatus: BenchmarkState["status"]
6) Settings UI:
   - отображай Benchmark Loaded / Error / Loading / Idle
   - показывай hero_id, если известен

Ограничения:
- Запрос должен выполняться строго один раз на матч/heroId (не спамить).
- При ошибке OpenDota приложение не падает.

В конце ответа:
- Опиши логику, как проверить, что запрос не повторяется.

## Prompt 10 — Overlay hook: опрос каждые 10 сек + расчёты diff + нормализация “—”

Цель: добавить renderer hook, который раз в 10 сек запрашивает computed и считает diff.

Контекст:
- IPC gsi:getComputed возвращает match/player/benchmark.
- Overlay UI пока может быть заглушкой или простым.

Задачи:
1) Создай /renderer/hooks/useGameData.ts
2) Каждые 10 секунд (setInterval):
   - invoke "gsi:getComputed"
3) На основе данных подготовь модель для UI:
   - state: "waiting_match" | "waiting_player" | "ready"
   - netWorthDisplay: string ("—" если нет)
   - gpmDisplay, xpmDisplay: string ("—" если нет)
   - avgGpmDisplay, avgXpmDisplay: string ("—" если benchmark avg null)
   - diffGpmDisplay, diffXpmDisplay: string ("—" если нельзя посчитать)
   - diffGpmSign/diffXpmSign: "positive"|"negative"|"neutral" (neutral если 0 или "—")
4) Формулы:
   - diff_gpm = live_gpm - avg_gpm
   - diff_xpm = live_xpm - avg_xpm
   - знак “+” добавляй для >0
5) Интервал должен очищаться при unmount.

Ограничения:
- Renderer не хранит “сырое” GSI как постоянное состояние, только результат для UI.
- Никаких лишних оптимизаций.

В конце ответа:
- Кратко опиши возвращаемую структуру hook’а.

## Prompt 11 — Overlay UI: минимализм, цвета diff, waiting-состояния

Цель: реализовать UI overlay строго по ТЗ, используя useGameData.

Контекст:
- Есть useGameData, который возвращает нормализованные строки и state.
- Overlay окно уже создано (transparent, alwaysOnTop, frame=false).

Задачи:
1) Реализуй /renderer/overlay/Overlay.tsx:
   - подключи useGameData
   - рендери:
     - waiting_match -> “Waiting for match...”
     - waiting_player -> “Waiting for player...”
     - ready -> значения:
       Networth
       GPM, Avg GPM, Diff
       XPM, Avg XPM, Diff
2) Стили /renderer/overlay/Overlay.module.css:
   - полупрозрачный фон rgba(0,0,0,0.6)
   - аккуратный шрифт, небольшой padding
   - без анимаций
3) Diff:
   - зелёный если >0
   - красный если <0
   - нейтральный цвет (например серый/белый) если 0 или "—"

Ограничения:
- Минимализм, без UI библиотек.
- Не добавляй анимации.

В конце ответа:
- Опиши, как выглядит overlay в каждом состоянии (waiting_match / waiting_player / ready).

## Prompt 12 — Click-through ↔ Interactive по Alt+O + draggable-режим

Цель: сделать overlay кликабельным/некликабельным по хоткею Alt+O, добавить перетаскивание и сохранение позиции.

Контекст:
- Overlay окно уже существует.
- Overlay UI уже рендерится.
- IPC инфраструктура есть.

Задачи (main):
1) Добавь глобальный хоткей Alt+O.
2) Переключай режим overlay окна:
   - clickThrough=true (по умолчанию)
   - clickThrough=false (interactive)
3) В /main/windowManager добавь:
   - хранение текущего режима
   - методы setOverlayClickThrough(boolean)
4) Добавь IPC:
   - "overlay:getMode" -> { clickThrough: boolean }
   - "overlay:setMode" -> { clickThrough: boolean } применяет режим

Задачи (renderer overlay):
5) Реализуй draggable режим только когда clickThrough=false:
   - перетаскивание мышью всего блока overlay
6) Позиция:
   - сохраняй x,y в localStorage при окончании drag
   - при старте overlay:
     - прочитай x,y из localStorage
     - попроси main установить позицию окна (через IPC), чтобы реально двигалось окно (setBounds/setPosition)

Ограничения:
- В click-through режиме drag не должен срабатывать.
- Без сторонних библиотек drag&drop.

В конце ответа:
- Опиши, как проверить режимы (Alt+O → drag работает/не работает).

## Prompt 13 — Settings: отображение хоткея и статусов (GSI + Benchmark)

Цель: завершить Settings UI по ТЗ: playerName + статусы + отображение хоткея.

Контекст:
- Settings уже умеет сохранять playerName.
- app:getStatus отдаёт gsiConnected/lastGsiAt и benchmarkStatus.
- Overlay режимы есть (Alt+O), но Settings должен просто показать текст хоткея.

Задачи:
1) Доработай /renderer/settings/Settings.tsx:
   - секция Player Name: input + Save
   - секция Status:
     - GSI: Connected/Not connected (+ Last update)
     - Benchmark: Loaded/Error/Loading/Idle
   - секция Hotkey: “Alt + O”
2) Settings должен обновлять статус автоматически:
   - раз в 1-2 секунды через app:getStatus (предпочтительно)
   - чистить интервал при unmount

Ограничения:
- Не перегружай CPU.
- Без лишних UI библиотек.

В конце ответа:
- Опиши, что пользователь видит в Settings при:
  - нет GSI
  - матч идёт, OpenDota загрузился
  - OpenDota упал

## Prompt 14 — Edge cases: отсутствие полей, несколько имён, networth/gpm/xpm отсутствуют

Цель: привести обработку edge cases строго к таблице из ТЗ.

Контекст:
- Main отдаёт computed, renderer рассчитывает и показывает.
- Есть OpenDota интеграция и fallback на avg=null.
- Есть поиск игрока по имени (первое совпадение).

Задачи (main):
1) Явно зафиксируй поведение “если несколько одинаковых имён — берём первое”.
2) Любые отсутствующие поля net_worth/gpm/xpm -> отдавай как null (а не undefined).
3) Любой “кривой” GSI payload -> не падать, computed должен быть безопасным.

Задачи (renderer):
4) Любой null -> отображать "—".
5) diff считать только если есть и live и avg; иначе diff="—".

Мини-проверки:
6) Вынеси форматирование (value -> display, diff -> display + sign) в helper.
7) Добавь минимальные тесты или dev-проверку (в зависимости от стека проекта).

Ограничения:
- Никаких новых фич вне MVP.
- Не меняй UX радикально.

В конце ответа:
- Перечисли edge cases и как они теперь отображаются в UI.

## Prompt 15 — README: GSI конфиг, порт 4000, запуск, хоткей, borderless

Цель: написать README.md строго по ТЗ, без лишних фич.

Контекст:
- MVP реализован.
- Пользователь должен вручную поставить GSI конфиг и запустить приложение.

Задачи (README.md):
1) Как найти папку Dota 2 (Steam-версия)
2) Пример `gamestate_integration_overlay.cfg`:
   - включить поля:
     player: name, steamid, net_worth, gpm, xpm, hero_id
     map: game_state
   - указать endpoint на http://127.0.0.1:4000
3) Требование Borderless Windowed
4) Порт 4000
5) Запуск приложения (dev/build)
6) Горячая клавиша Alt + O
7) Troubleshooting:
   - GSI: Not connected
   - Waiting for match / Waiting for player

Ограничения:
- Не добавляй ничего из “Вне MVP”.
- Не добавляй автоустановку cfg, автообновления и т.п.

В конце ответа:
- Дай короткий чеклист запуска (1-2-3-4).
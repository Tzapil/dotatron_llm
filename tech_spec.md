# Dota 2 GPM/XPM Overlay
## Техническое задание (MVP)

---

# 1. Общая информация о проекте

Разработать desktop-приложение для Windows на базе **React + Electron**, которое:

- Работает поверх игры Dota 2 (только режим Borderless Windowed)
- Получает live-данные через Dota 2 Game State Integration (GSI)
- Отображает:
  - Текущий Networth
  - Текущий GPM
  - Средний GPM по герою (pct50 из OpenDota)
  - Разницу GPM
  - Текущий XPM
  - Средний XPM по герою
  - Разницу XPM
- Пересчитывает значения раз в 10 секунд
- Имеет отдельное окно настроек

Проект предназначен для личного использования (MVP без продуктовой сложности).

---

# 2. Системные требования

- Windows 10+
- Dota 2 (Steam версия)
- Режим игры: **Borderless Windowed**
- Ручная установка GSI-конфига (описана в README)

---

# 3. Архитектура приложения

## 3.1 Общая схема работы

Dota 2 (GSI JSON POST)  
→ Electron Main Process (HTTP сервер :4000)  
→ Хранение latestState  
→ IPC  
→ Renderer (Overlay)  
→ Расчёт (каждые 10 сек)  
→ Обновление UI  

---

## 3.2 Разделение ответственности

### Main process

Отвечает за:

- Запуск HTTP сервера на `localhost:4000`
- Приём GSI JSON
- Хранение `latestState`
- Определение hero_id
- Запрос к OpenDota
- Обработку глобальной горячей клавиши Alt+O
- Управление overlay-окном

---

### Renderer (React)

Отвечает за:

- Запрос `latestState` через IPC раз в 10 секунд
- Расчёт разницы GPM/XPM
- Отображение UI
- Не хранит GSI постоянно

---

# 4. Интеграция с GSI

## 4.1 HTTP сервер

- Адрес: `http://127.0.0.1:4000`
- Метод: POST
- Формат: JSON

---

## 4.2 Обязательные поля GSI

### player:
- name
- steamid
- net_worth
- gpm
- xpm
- hero_id

### map:
- game_state

---

## 4.3 Обработка состояния матча

Если:
`map.game_state !== DOTA_GAMERULES_STATE_GAME_IN_PROGRESS`

Overlay отображает:
`Waiting for match...`

Если игрок с сохранённым именем не найден:
`Waiting for player...`

---

# 5. Идентификация игрока

- Пользователь вводит `player.name` вручную
- Значение сохраняется через `electron-store`
- При поиске в GSI:
  - используется первое совпадение по `player.name`
  - если совпадений несколько → берётся первое

---

# 6. Интеграция с OpenDota

## 6.1 Endpoint
https://api.opendota.com/api/benchmarks?hero_id=XXX


## 6.2 Используемые поля

- gold_per_min.pct50
- xp_per_min.pct50

## 6.3 Когда выполняется запрос

- При старте матча
- Когда определён hero_id
- Выполняется один раз на матч

## 6.4 Обработка ошибок OpenDota

Если OpenDota не отвечает:

- Средние значения не отображаются
- Diff не рассчитывается
- Приложение не падает

Пример:
```
Networth: 5420
GPM: 520
Avg GPM: —
Diff: —

XPM: 610
Avg XPM: —
Diff: —
```

---

# 7. Логика расчётов

## 7.1 Интервал обновления

- Каждые 10 секунд
- Реализуется через setInterval в Renderer

---

## 7.2 Формулы
```
diff_gpm = live_gpm - avg_gpm
diff_xpm = live_xpm - avg_xpm
```


Процентное сравнение не используется.

---

# 8. Overlay окно

## 8.1 Конфигурация окна

- alwaysOnTop: true
- transparent: true
- frame: false
- resizable: false
- skipTaskbar: true

---

## 8.2 Горячая клавиша
`Alt + O`


Переключает:

- click-through режим
- интерактивный режим
- draggable состояние

По умолчанию click-through включён.

---

## 8.3 Позиционирование

- По умолчанию — левый верхний угол
- Блок draggable
- Позиция сохраняется локально

---

# 9. UI Overlay

## 9.1 Стиль

- Минималистичный
- Полупрозрачный тёмный фон (пример: rgba(0,0,0,0.6))
- Без анимаций
- Аккуратная типографика

---

## 9.2 Отображаемые данные
```
Networth: 5420

GPM: 520
Avg GPM: 480
Diff: +40 (зелёный если >0, красный если <0)

XPM: 610
Avg XPM: 580
Diff: +30 (зелёный если >0, красный если <0)
```


---

# 10. Окно настроек

Отдельное стандартное окно.

## Содержимое:

- Поле ввода Player Name
- Кнопка Save
- Статусы:
  - GSI Connected / Not connected
  - Benchmark Loaded / Error
- Отображение горячей клавиши Alt + O

---

# 11. Обработка edge cases

| Ситуация | Поведение |
|-----------|-----------|
| Нет GSI соединения | Показывать Not connected |
| Матч не начался | Waiting for match |
| Игрок не найден | Waiting for player |
| Ошибка OpenDota | Avg и Diff = — |
| Несколько одинаковых имён | Берётся первое |
| Нет net_worth | Показывать — |
| Нет gpm/xpm | Показывать — |

---

# 12. Структура проекта
/main
server.js
opendota.js
windowManager.js
ipcHandlers.js

/renderer
/overlay
Overlay.tsx
Overlay.module.css

/settings
Settings.tsx

/hooks
useGameData.ts

/shared
types.ts


---

# 13. README должен содержать

1. Как найти папку Dota 2
2. Пример файла gamestate_integration_overlay.cfg
3. Указание порта 4000
4. Требование Borderless Windowed режима
5. Инструкцию запуска
6. Горячую клавишу Alt + O

---

# 14. Не входит в MVP

- Автоустановка GSI
- Использование SteamID вместо name
- Кэш OpenDota
- Автообновления
- Системный трей
- Автозапуск Windows
- Расширенная аналитика

---

# Итог

MVP должен обеспечить:

- Стабильный overlay
- Корректное live-сравнение GPM/XPM
- Отображение Networth
- Простую архитектуру
- Чёткую обработку ошибок
- Минималистичный UI
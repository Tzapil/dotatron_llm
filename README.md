# Dota 2 GPM/XPM Overlay (MVP)

Desktop overlay для Dota 2 на `Electron + React`.

## Требования

- Windows 10+
- Steam-версия Dota 2
- Режим игры: **Borderless Windowed**
- Node.js 18+

## Где находится папка Dota 2

Обычно:

`C:\Program Files (x86)\Steam\steamapps\common\dota 2 beta\game\dota\cfg\gamestate_integration`

Если папки `gamestate_integration` нет, создайте её вручную.

## GSI конфиг (`gamestate_integration_overlay.cfg`)

Создайте файл:

`.../game/dota/cfg/gamestate_integration/gamestate_integration_overlay.cfg`

Содержимое:

```cfg
"Overlay"
{
  "uri"           "http://127.0.0.1:4000"
  "timeout"       "5.0"
  "buffer"        "0.1"
  "throttle"      "0.1"
  "heartbeat"     "30.0"

  "data"
  {
    "player"      "1"
    "map"         "1"
  }
}
```

Приложение использует:

- `player`: `name`, `steamid`, `net_worth`, `gpm`, `xpm`, `hero_id`
- `map`: `game_state`

## Порт

GSI endpoint: `http://127.0.0.1:4000` (порт **4000**).

## Запуск

```bash
npm install
npm run dev
```

Дополнительно:

```bash
npm run build
npm run start
```

## Горячая клавиша

- `Alt + O` переключает overlay:
  - click-through режим (клики проходят в игру)
  - interactive режим (можно перетаскивать overlay)

## Troubleshooting

- `GSI: Not connected`
  - проверьте, что файл `gamestate_integration_overlay.cfg` лежит в правильной папке
  - проверьте `uri` = `http://127.0.0.1:4000`
  - перезапустите Dota 2 после изменения cfg
- `Waiting for match...`
  - матч не в состоянии `DOTA_GAMERULES_STATE_GAME_IN_PROGRESS`
- `Waiting for player...`
  - в Settings сохранено неверное `Player Name`
  - имя должно совпадать с `player.name` из GSI

## Быстрый чеклист запуска

1. Создать/проверить GSI cfg с `uri = http://127.0.0.1:4000`.
2. Запустить приложение: `npm run dev`.
3. В Settings ввести `Player Name` и нажать Save.
4. Запустить матч в Dota 2 в режиме Borderless Windowed.

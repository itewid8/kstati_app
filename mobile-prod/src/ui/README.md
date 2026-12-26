# src/ui — дизайн-система «Инструмент»

Сохраняем расположение элементов прежнего интерфейса и шрифты Geist и Geist Mono. Актуальные размеры общих компонентов задаёт `tokens.ts`. В исторических макетах остались контрастные рамки и прямые углы.

## Токены (`tokens.ts`)

- `palettes.light / .dark` — bg, panel, alt, border, hair, hairStrong, faint, text, muted, red, warn, glow, scrim, tintAlpha.
  В тёмной теме hair в макетах разный (#222 / #1E1E1E / #242424), у нас один — `#222222`.
- Цвет человека берётся из его профиля (`User.color`: blue, pink, green, yellow… или свой `#hex`) и одинаков во всех группах:
  `personColor(color, scheme)`, `personInk(color, scheme)` (текст поверх), `tint(hex, a)`. В макетах s = blue, k = pink, g/o = green, y = yellow.
- `spacing` и `controlSize` содержат уже используемые отступы и размеры в dp. Для повторяющихся элементов выбирай роль из `space` или `size`, например `space.barGap` и `size.iconButton`. Если роли ещё нет, используй значение шкалы. Повторяющуюся композицию выноси в общий компонент.
- `radius.control` и `radius.section` задают углы 8 dp, `radius.compact` — 6 для мелких дат и карточек, `radius.mark` — 4 для отметок. Нейтральная граница прозрачна и сохраняет прежнюю толщину. Для пустых индикаторов используй видимый цвет, для разделителей — `hair`.
- На основных вкладках поля верхней и нижней панелей равны `space.side`. За них отвечают `TopBar` и `navEdges`. Доступную ширину делим между кнопками через flex. Масштабируемые высоты, отступы и минимумы зон нажатия вычисляются в `densityMetrics.ts`. Геометрию временной сетки определяет `calendarLayout`.
- `fonts` — имена начертаний expo-google-fonts (`Geist_700Bold`…). `fontWeight` не задаём: у каждого веса своё семейство.
  Загрузка: `useFonts(uiFonts)` из `fonts.ts`.
- В `type` собраны роли текста. Выбирай их по назначению. Например, для основной строки используй `type.rowTitle`, для пояснения — `type.rowMeta`, для текста раздела — `type.section`. Начертание, размер, высоту строки и интервал между буквами меняй вместе в шаблоне. Цвет, доступную ширину и расположение определяет компонент. Уникальные размеры специальных экранов могут оставаться локальными.
- `TopBar` использует `type.group`, `space.groupPad`, `space.groupGap` и общую шкалу `scaleFont` на всех вкладках. В календаре над сеткой и в ней применяй одну роль названия для каждого вида — `type.weekEventTitle` или `type.dayEventTitle`. Расчёт вместимости текста должен учитывать эту же роль.

## Выделение в списках

Передавай доступные для действий строки в `useSelection`. Долгое нажатие вызывает `start(id)`. В обычном состоянии `selected` равно `null`. Пустой массив означает, что галочки сняты и пользователь остаётся в режиме выделения. `selectionHeader` задаёт одну меняющуюся команду и «Отмена». Действия с выбранными записями выводи внизу через `SelectBar`. Для несовместимых действий над заметками и темами сохраняй тип первой выбранной записи до выхода.

## Тема

`useTheme()` → `{ scheme, dark, c, person(color), personInk(color) }`, по `useColorScheme()`.

## Компоненты

`Icon` (back, forward, plus, bell, list, chevronUp/Down/Right, close, check, link, filter, dots, people), `IconButton`,
`TopBar` (lead: caption / group / back + actions), `ScreenTitle`, `Tabs` (равные колонки),
`SectionBox` (inverted / muted, счётчик, сворачивание, scrollable), `ListRow` + `RowLinkButton`, `DoneRow`, `Checkbox`,
`PersonTag`, `BottomNav` (+ REC; режим «удерживать» — `RecButtonContext`), `BottomSheet`, `InputSheet` (ввод текста: ОТМЕНА / СОХРАНИТЬ),
`Marquee` — однострочный текст вместо `<Text numberOfLines={1}>`: не влезает — через 1 с бегущая строка по кругу (UI-поток),
при «уменьшить движение» — многоточие; `ellipsis={false}` — в покое обрезка краем. Блоки событий в колонках Недели/Дня — без него. Импорт: `import { ListRow, useTheme } from '@/ui'`.

## Правила

- Компоненты только рисуют: данные — пропсами, действия — колбэками. Без стора, сети и навигации внутри.
- Цвета, размеры, шрифты — только из токенов. Никаких поясняющих подписей в интерфейсе.
- Экраны раскладываются как в макете: абсолютные отступы из `size` + safe area (`insets`), длинные списки прокручиваются внутри секции.
- Без `numberOfLines` у заголовков с отрицательным letterSpacing: обрезка срезает хвост последней буквы.
- Проверяй мобильные экраны в обеих темах на 320 и 390. Для панелей и недельного календаря запускай `node scripts/ui-calendar.mjs <каталог тестовой веб-сборки>`. Передай `GEOMETRY=<каталог>` в `scripts/ui-pairs.mjs`, чтобы сравнить размеры и координаты элементов между сборками.

## Сверка с макетом

```sh
# из корня репозитория; экраны с данными-моками — в mobile-prod/design-registry.tsx
node design/harness/run.mjs mobile-prod/design-registry.tsx C-Wishes
node design/harness/run.mjs mobile-prod/design-registry.tsx C-Wishes --crop 0,120   # отдельная полоса
```

Результат: `design/out/C-Wishes.<тема>.compare.png` (эталон | рендер | дифф). Подробности — `design/README.md`.

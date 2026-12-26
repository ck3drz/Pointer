# Хостинг поинтер

поинтер — статическое SPA: гостевое состояние живёт в `localStorage`, а необязательная синхронизация аккаунта использует Supabase напрямую из браузера. Сборка кладёт файлы в `dist`; для публикации достаточно статического хостинга: Netlify, Vercel, Cloudflare Pages, GitHub Pages или обычного nginx.

## Что публикуется

```bash
pnpm install --frozen-lockfile
pnpm verify
```

`pnpm verify` запускает unit-тесты, проверку типов, production-сборку, проверку gzip-бюджета и PWA precache (`pnpm check:bundle`) и `pnpm check:hosting`; `pnpm verify:full` добавляет браузерные тесты Playwright (перед первым запуском: `pnpm exec playwright install chromium`). Стартовый JS-бюджет — ориентир 150 kB gzip, потолок 165 kB gzip; тяжёлые экраны и Markdown/KaTeX грузятся лениво, а service worker обязан прекешировать lazy-чанки для офлайна.

После сборки в `dist/` лежат `index.html`, хэшированные файлы в `assets/`, `favicon.svg`, `robots.txt`, `schema/`, PWA-файлы (`manifest.webmanifest`, `sw.js`, `pwa-*.png`, `apple-touch-icon-180x180.png`) и файлы заголовков. Каталог `dist/` в git не хранится.

В проекте уже настроено:

- `base: './'` в `vite.config.ts` — сайт работает и в корне домена, и в подпапке вроде `/Pointer/`;
- hash-маршруты (`#/course/...`) — серверные rewrite и SPA-fallback не нужны;
- `netlify.toml` — команда сборки и каталог публикации для Netlify;
- `vercel.json` — сборка, кэш и заголовки безопасности для Vercel;
- `public/_headers` — те же заголовки для Netlify и Cloudflare Pages;
- meta CSP в production-сборке (`vite.config.ts`) — замена заголовкам на GitHub Pages;
- `.github/workflows/ci.yml` — `pnpm verify:full` (тесты, типы, сборка, `check:bundle`, `check:hosting` и Playwright) на push и pull request;
- `.github/workflows/deploy-pages.yml` — публикация на GitHub Pages (preview/portfolio; для production с полноценными HTTP-заголовками используйте Netlify, Vercel или Cloudflare Pages).

Проверить, что политики безопасности в `public/_headers`, `vercel.json` и meta-теге собранной страницы не разъехались:

```bash
pnpm build
pnpm check:hosting
```

## Требования

- Node.js 22 или новее (см. `.nvmrc` и `engines` в `package.json`; этого требует `@supabase/supabase-js`);
- pnpm 10 (версия закреплена в `packageManager`).

Обязательных секретов нет. В репозитории не должно быть API-ключей: AI-режим работает по BYOK, ключ вводит сам пользователь; локально он хранится в браузере, а при включённом «Запомнить» синхронизируется через аккаунт только в зашифрованном Supabase Vault виде.

Аккаунты и Telegram-уведомления включаются необязательными переменными сборки (см. `.env.example`):

| Переменная | Значение | Секрет? |
|---|---|---|
| `VITE_SUPABASE_URL` | Project URL из Supabase | нет, публичный адрес |
| `VITE_SUPABASE_ANON_KEY` | anon public key | нет, защищён RLS |
| `VITE_TELEGRAM_BOT_USERNAME` | username Telegram-бота без `@` | нет, публичный |
| `VITE_SITE_URL` | публичный адрес сайта для `og:url`/`og:image`; по умолчанию GitHub Pages | нет, публичный |

Без них приложение собирается и работает полностью локально: страницы `#/login` и `#/account` показывают инструкцию по подключению вместо формы. Пароль базы и `service_role` ключ во фронтенд не попадают никогда — они обходят RLS.

## Netlify

1. Подключите репозиторий: **Add new site → Import an existing project**.
2. Netlify прочитает `netlify.toml`: команда `pnpm build`, каталог `dist`.
3. Нажмите **Deploy**.

`public/_headers` автоматически добавит CSP, HSTS, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP и кэширование. Полноценные HTTP-заголовки — причина использовать Netlify/Vercel/Cloudflare Pages как production-хостинг; GitHub Pages остаётся preview/portfolio-вариантом. Проверить заголовки можно так:

```bash
curl -I https://ваш-домен.netlify.app/
```

## Vercel

1. Импортируйте репозиторий в Vercel.
2. Framework определится как Vite, но `vercel.json` уже задаёт `pnpm build` и `dist`.
3. Задеплойте проект.

Заголовки безопасности и кэш описаны в `vercel.json`. Если меняете CSP, обновите его вместе с `public/_headers`, чтобы хостинги не расходились.

## Cloudflare Pages

1. **Workers & Pages → Create → Pages → Connect to Git**.
2. Build command: `pnpm build`.
3. Build output directory: `dist`.
4. В переменных окружения добавьте `NODE_VERSION = 22`.
5. Если нужны аккаунты, добавьте `VITE_SUPABASE_URL` и `VITE_SUPABASE_ANON_KEY` в переменные сборки.

Файл `public/_headers` подхватится автоматически. Cloudflare Pages не поддерживает SPA-fallback из коробки, но он и не нужен: маршруты живут после `#`.

## GitHub Pages

В репозитории уже есть workflow `.github/workflows/deploy-pages.yml`.

1. Откройте **Settings → Pages**.
2. В **Build and deployment → Source** выберите **GitHub Actions**.
3. Откройте **Settings → Secrets and variables → Actions**:
   - вкладка **Secrets** → **New repository secret**: добавьте `VITE_SUPABASE_URL` и `VITE_SUPABASE_ANON_KEY`;
   - вкладка **Variables** → **New repository variable**: добавьте `VITE_TELEGRAM_BOT_USERNAME` (username бота без `@`) и при необходимости `VITE_SITE_URL` (`https://<user>.github.io/Pointer/`, со слэшем на конце).
4. Сделайте push в `main` или `master` (или запустите **Deploy to GitHub Pages** вручную во вкладке Actions). Переменные сборки подставляются только во время сборки: после изменения Secrets/Variables нужен новый push или **Re-run all jobs**, иначе сайт останется со старым бандлом.

Сайт откроется по адресу `https://<user>.github.io/Pointer/`. Благодаря `base: './'` подпапка работает без правок. Пользовательские домены настраиваются там же, в **Settings → Pages → Custom domain**; для своего домена задайте `VITE_SITE_URL` и обновите **Authentication → URL Configuration** в Supabase.

На GitHub Pages попадают только публичные `VITE_*`-переменные. `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `pointer_telegram_cron_secret` и `service_role` в GitHub Secrets/Variables не добавляйте — они живут только в Supabase Function Secrets/Vault. CSP менять не нужно: meta-политика уже разрешает `connect-src https://*.supabase.co`, а ссылка на Telegram-бота — обычный внешний переход.

Ограничения GitHub Pages: он не позволяет задавать HTTP-заголовки, поэтому `Referrer-Policy`, HSTS, `X-Frame-Options` и `frame-ancestors` там не работают, а `public/_headers` просто лежит рядом с сайтом. Взамен при сборке в `dist/index.html` добавляется meta CSP (`vite.config.ts`), и она действует на Pages. Кэширование тоже недоступно: `/assets/*` живут с кэшем GitHub (~10 минут) вместо года; `sw.js` кэшируется примерно на 10 минут, поэтому новая версия PWA появляется с задержкой. Если нужны полноценные заголовки, поставьте перед сайтом Cloudflare или используйте Netlify/Vercel/Cloudflare Pages.

## Свой сервер или nginx

Раздавайте `dist` как обычную статику. Для hash-маршрутов rewrite не требуется. Минимальный пример:

```nginx
server {
  listen 443 ssl;
  server_name course.example.com;
  root /var/www/pointer;
  index index.html;

  location /assets/ {
    add_header Cache-Control "public, max-age=31536000, immutable";
    try_files $uri =404;
  }

  location = /sw.js {
    add_header Cache-Control "no-cache";
    try_files $uri =404;
  }

  location = /manifest.webmanifest {
    types { application/manifest+json webmanifest; }
    add_header Cache-Control "no-cache";
    try_files $uri =404;
  }

  location / {
    add_header Cache-Control "no-cache";
    try_files $uri $uri/ /index.html;
  }
}
```

Заголовки безопасности из `public/_headers` перенесите в конфигурацию сервера вручную.

## Аккаунты (Supabase)

Вход необязателен. После входа синхронизируются курсы, сроки, прогресс, заметки, аннотации, расписание и зашифрованные AI-ключи; приложение обращается к Supabase с публичным `anon`-ключом, доступ ограничивает RLS, а пароли аккаунта хэширует Supabase Auth. Схема, политики и Vault-функции лежат в [supabase/schema.sql](../supabase/schema.sql). Модель угроз и чек-лист настройки — в [SECURITY.md](SECURITY.md).

1. Создайте проект Supabase в нужном регионе (для личных данных — ближе к аудитории, например `eu-central`).
2. **SQL Editor → New query**: вставьте `supabase/schema.sql` целиком и нажмите Run. Скрипт идемпотентен, его можно запускать повторно; он добавляет в уже существующие таблицы `deleted_at`, `note_items`, срок курса, таблицу `ai_settings`, подключает Supabase Vault и создаёт RPC `load_ai_settings`/`save_ai_settings`, которые шифруют AI-ключи в базе.
3. **Project Settings → API**: скопируйте Project URL и `anon public` ключ.
4. Локально: скопируйте `.env.example` в `.env.local` и заполните обе переменные. `.env.local` в `.gitignore`.
5. **Authentication → URL Configuration**: в `Redirect URLs` добавьте адреса возврата — `http://localhost:5173/` и `https://<user>.github.io/Pointer/` (со слэшем на конце, без `#`; для этого репозитория — `https://ck3drz.github.io/Pointer/`). В `Site URL` укажите основной адрес — тот же GitHub Pages URL или пользовательский домен.
6. **Authentication → Providers → Email**: включите Email и выключите **Confirm email**. Тогда `signUp` сразу выдаёт сессию, письмо не отправляется, и вход по паролю работает без SMTP. Для Google: создайте OAuth-клиент в Google Cloud, redirect URI `https://<project>.supabase.co/auth/v1/callback`, затем включите провайдер в Supabase и вставьте Client ID/Secret.
   - **Пароль — основной способ входа**, особенно в установленной PWA: он не зависит от почты, а ссылка на iOS открывается в Safari. Если **Confirm email** оставить включённым, регистрация снова потребует письма, и без своего SMTP пройдут только адреса участников организации.
   - **Почта по умолчанию не для продакшена.** Встроенный SMTP Supabase отправляет письма только на адреса участников организации и не больше 2 писем в час. Для реальных пользователей настройте свой SMTP (Resend, Brevo, Postmark, SES) в **Authentication → Emails → SMTP Settings**; после этого лимит станет 30 писем в час (и его можно поднять).
   - **Ссылку из письма открывайте в том же браузере**, где запрашивали вход: PKCE-проверка хранится в `localStorage`, в другом браузере вернётся ошибка обмена кода. Сама ссылка одноразовая и живёт час.
   - **Шаблоны писем менять не обязательно.** Приложение принимает не только адрес возврата с `?code=`, но и саму ссылку Supabase (`/auth/v1/verify?token=...&type=magiclink`): её можно скопировать из письма и вставить на экране входа. Тогда `verifyOtp` проверяет токен прямо в приложении и PKCE-проверка из `localStorage` не нужна — это и есть вход в установленную PWA. Правка шаблона нужна только для того, чтобы в письме появился код.
   - Если поля шаблонов в вашем проекте недоступны без своего SMTP, сценарий со вставкой ссылки работает и без них: он рассчитан на стандартное письмо Supabase.
   - В Google Cloud в режиме **Testing** войти могут только добавленные test users; чтобы пустить всех, опубликуйте приложение (для scopes `openid`, `email`, `profile` проверка не требуется).
7. Для GitHub Pages добавьте `VITE_SUPABASE_URL` и `VITE_SUPABASE_ANON_KEY` в **Settings → Secrets and variables → Actions → New repository secret**: `deploy-pages.yml` передаёт их в сборку. `VITE_TELEGRAM_BOT_USERNAME` и `VITE_SITE_URL` добавьте во вкладку **Variables** — workflow передаёт их через `vars.*`. На Netlify, Vercel и Cloudflare Pages те же переменные задаются в настройках проекта (это переменные сборки, а не секреты сервера).
   - Нужны именно **repository secrets/variables**: job `build` не использует environment `github-pages`, поэтому environment-секреты до сборки не дойдут и сайт соберётся без аккаунтов/бота. Альтернатива для Supabase — перенести их в **Variables** и заменить `secrets` на `vars` в workflow.
   - Добавление секрета само по себе не пересобирает сайт: нужен новый push в `master` или **Re-run all jobs** у «Deploy to GitHub Pages».
   - Проверка: `#/login` показывает форму, а не карточку «Аккаунты выключены». Ключ всё равно попадёт в JS-бандл — это нормально, строки защищает RLS.

Проверка: `pnpm dev`, открыть `#/account` → «Войти» → на вкладке «Пароль» зарегистрироваться и войти. Если вместо сессии пришло сообщение про подтверждение почты, значит **Confirm email** ещё включён. Второй путь — вкладка «Ссылка из письма»: перейти по ссылке в том же браузере или вставить её в поле вручную.

Что важно знать:

- `flowType: 'pkce'` обязателен: при hash-роутинге токены в `#` конфликтуют с маршрутизатором, а PKCE возвращает код в query;
- вход по паролю идёт через `signInWithPassword` и не трогает почту: `#/login` вызывает `signUp`/`signInWithPassword`, `#/account` — `updateUser({ password })`. Пользователи, пришедшие по ссылке, задают пароль там же;
- с выключенным **Confirm email** адрес не подтверждается: опечатка в нём означает, что в аккаунт нельзя будет войти, а сброс пароля тоже идёт письмом. Приложение предупреждает об этом при регистрации и советует менеджер паролей;
- вход в установленной PWA по ссылке технически возможен: приложение разбирает `token_hash` и вызывает `verifyOtp`, либо обменивает `?code=` через `exchangeCodeForSession`. Но на iOS предпросмотр ссылки в Mail загружает страницу и сжигает токен, поэтому для PWA основной путь — пароль;
- на iOS ссылка из письма всегда открывается в Safari, а домашние веб-приложения не перехватывают `https`-ссылки; хранилище Safari и установленной PWA тоже раздельное, поэтому вход по ссылке в браузере не появится в приложении;
- если в **Authentication → Email Templates** добавлен `{{ .Token }}`, в письме появляется 6-значный код, и его можно вводить через `verifyOtp` вместо ссылки;
- Google OAuth в установленном приложении тоже может уйти в браузер; в standalone-режиме интерфейс предупреждает об этом;
- адрес возврата не содержит hash, поэтому после входа пользователь попадает на главную, а не на `#/account`;
- RLS — граница доступа к данным: `anon`-ключ публичен, роль `anon` не имеет прав на таблицы, а каждая строка закрыта политикой `user_id = auth.uid()`; таблица `ai_settings` недоступна напрямую роли `authenticated`, ключи читаются и пишутся только через версионированные RPC `load_ai_settings`/`save_ai_settings` с оптимистичной блокировкой, а в БД хранятся в зашифрованном Supabase Vault виде;
- первая синхронизация копирует текущую локальную библиотеку в раздел первого аккаунта, не удаляя гостевую копию; локальные состояния разных аккаунтов разделены;
- конфликты одинакового ID курса, заметок и расписания требуют выбора; совместимые отметки и результаты тестов объединяются;
- выход в `#/account` завершает сессию и очищает локальные запомненные AI-ключи и историю чатов, но сохраняет локальную библиотеку и облачные данные;
- запомненный ключ AI-провайдера синхронизируется между устройствами аккаунта в зашифрованном виде (Supabase Vault), а без галочки «Запомнить» остаётся только в памяти вкладки;
- если приложение сообщает об устаревшей схеме, повторно запустите `supabase/schema.sql` в SQL Editor; пока запись не завершилась успешно, локальный базовый снимок синхронизации не продвигается;
- в CSP уже разрешён `connect-src https://*.supabase.co`; если используете собственный домен Supabase, добавьте его в `vite.config.ts`, `public/_headers` и `vercel.json` и прогоните `pnpm check:hosting`. Стили разделены на `style-src-elem 'self'` и `style-src-attr 'unsafe-inline'`, а пользовательский AI-эндпоинт обязан использовать HTTPS, кроме loopback-адресов локальных моделей.

## Данные пользователей и смена домена

Это важно проговорить до публикации:

- гостевая библиотека и локальные кеши аккаунтов хранятся в `localStorage`, привязанном к origin — схеме, домену и порту; облачная копия аккаунта хранится в Supabase;
- смена origin создаёт новое локальное хранилище; после входа аккаунтные данные восстановятся из Supabase, а гостевые данные старого origin останутся доступны только там;
- после входа на новом origin аккаунтная библиотека загружается из Supabase; гостевая библиотека с прежнего origin нужно переносить экспортом;
- локальный кэш ключа AI-провайдера привязан к origin; после входа на новом origin запомненный ключ восстановится из Supabase, если он был сохранён в аккаунте;
- перед сменой адреса выгрузите нужные курсы в `.course.json` или `.md`;
- у preview-деплоев (Netlify Deploy Preview, Vercel Preview) отдельный origin и отдельное хранилище.

Гостевой режим не имеет серверной резервной копии; аккаунтные данные хранятся в Supabase под политиками RLS.

## Безопасность и CSP

Политика описана в трёх местах и обязана совпадать:

- `public/_headers` — Netlify и Cloudflare Pages;
- `vercel.json` — Vercel;
- meta-тег в `dist/index.html`, который добавляет `cspMetaPlugin` из `vite.config.ts` во время сборки — GitHub Pages.

```text
default-src 'self'; base-uri 'self'; object-src 'none'; script-src 'self';
style-src 'self' 'unsafe-inline'; style-src-elem 'self'; style-src-attr 'unsafe-inline';
img-src 'self' data:; font-src 'self'; worker-src 'self'; manifest-src 'self';
connect-src 'self' https: http://localhost:* http://127.0.0.1:* https://*.supabase.co;
form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests
```

В meta-версии намеренно нет `frame-ancestors` (в meta игнорируется) и `upgrade-insecure-requests` (сломал бы локальную раздачу `dist` по http). Эти два отличия зашиты в `scripts/check-hosting.mjs`.

Что учесть:

- `connect-src https:` разрешает BYOK к любому OpenAI-совместимому сервису, `http://localhost:*` и `http://127.0.0.1:*` — к локальным Ollama и LM Studio, `https://*.supabase.co` — к входу и синхронизации. Если добавляете отдельный домен, он уже покрыт `https:`; для нестандартной схемы или порта допишите источник во все три места и прогоните `pnpm build && pnpm check:hosting`;
- `https:` в `connect-src` выбран намеренно вместо белого списка доменов: BYOK рассчитан на любой OpenAI-совместимый сервис и свой сервер на https-домене, а список пришлось бы править под каждый новый сервис. Ключ вводит сам пользователь, запросы уходят только на выбранный им адрес, а ограничить сеть по доменам можно политикой на уровне хостинга или прокси, если это нужно;
- `worker-src 'self'` и `manifest-src 'self'` обязательны для service worker и манифеста; без них установка PWA не работает. `check:hosting` проверяет обе директивы;
- meta CSP добавляется только в сборку: в исходном `index.html` её быть не должно, иначе Vite dev заблокирует инлайновый preamble Fast Refresh. Это тоже проверяет `check:hosting`;
- `img-src 'self' data:` намеренно не разрешает внешние картинки из Markdown. Это защищает от трекинга; при необходимости ослабьте политику осознанно;
- `style-src 'unsafe-inline'` нужен из-за inline-стилей прогресс-баров и вертикальной вёрстки формул KaTeX; `style-src-elem 'self'` запрещает внешние/инлайновые таблицы стилей, а `style-src-attr 'unsafe-inline'` разрешает только style-атрибуты. Шрифты KaTeX лежат локально в сборке и не требуют CDN;
- Markdown санитизируется через DOMPurify, CSP — дополнительный слой защиты;
- не добавляйте общий ключ AI-провайдера в сборку и не проксируйте его через статический хостинг: ключ должен оставаться у пользователя.

## Кэширование

- `/assets/*` — хэшированные файлы, кэш на год с `immutable`;
- `/` и `/index.html` — `no-cache`, чтобы после деплоя пользователь получил новую версию;
- `/sw.js` и `/manifest.webmanifest` — `no-cache`, иначе обновления PWA залипают в кэше браузера; для манифеста ещё и `Content-Type: application/manifest+json`;
- `/schema/*` — час, схема меняется редко.

## Установка и офлайн (PWA)

Сборка кладёт в `dist` манифест, service worker и иконки. `sw.js` кэширует только оболочку — HTML, JS, CSS, шрифты и иконки; запросы к Supabase и AI-провайдерам не кэшируются, иначе персональные данные и ключ оказались бы в общем кэше.

- Установка: в Chrome и Edge — иконка в адресной строке или `#/account` → «Приложение» → «Установить приложение»; на Android — меню браузера → «Установить приложение»; на iPhone и iPad — Safari → «Поделиться» → «На экран „Домой“».
- После установки приложение открывается в отдельном окне без адресной строки. В `#/account` видно, что приложение установлено, и есть статус сети.
- Офлайн: оболочка, курсы, уроки, прогресс, заметки и тесты работают без сети. Вход, синхронизация Supabase, AI-режим и проверка обновлений требуют подключения. Правки, сделанные офлайн, синхронизируются при событии `online`.
- Обновления: внутри сессии показываются подсказка и карточка с кнопкой «Обновить», после нажатия страница перезагружается. Если приложение закрыть и открыть заново, ожидающая версия применяется автоматически, без баннера. Режим `prompt` не активирует новый service worker посреди работы, поэтому старые чанки не пропадают.
- В `pnpm dev` service worker отключён — офлайн проверяйте на production-сборке: `pnpm build && pnpm serve`. `scripts/serve.mjs` отдаёт `.webmanifest` с правильным MIME-типом и не кэширует `sw.js`.
- Для nginx добавьте `Cache-Control: no-cache` для `/sw.js` и `/manifest.webmanifest`, иначе обновления будут залипать. В `public/_headers` и `vercel.json` эти правила уже есть, `pnpm check:hosting` их проверяет.

## Иконки и карточка для соцсетей

Иконки лежат в `public/` и повторяют знак из `src/components/Logo.tsx`: `favicon.svg` — белая звёздочка на синем скруглённом квадрате, `favicon.ico` — те же кадры 16/32/48, `pwa-64x64`, `pwa-192x192`, `pwa-512x512` — иконки установки, `maskable-icon-512x512` — фон без скруглений с запасом под маску Android, `apple-touch-icon-180x180` — квадрат без прозрачности, потому что iOS скругляет сам. Размеры сверяет `pnpm check:hosting`, поэтому иконки меняются вместе с манифестом в `vite.config.ts`.

`og-image.png` — карточка 1200×630 для Telegram, VK и Slack. Соцсети не принимают относительные адреса, поэтому `og:url` и `og:image` подставляются из `VITE_SITE_URL`, а без переменной — из `https://ck3drz.github.io/Pointer/`. На своём домене задайте `VITE_SITE_URL=https://example.com/` в `.env.local` или в переменных сборки хостинга, иначе карточка будет вести на GitHub Pages.

Логотип меняется в трёх местах сразу: знак в `src/components/Logo.tsx`, `public/favicon.svg` и PNG-иконки — они рисуются по тем же координатам, что и `favicon.svg`.

## Чек-лист после деплоя

- `https://<домен>/` открывает кабинет или лендинг;
- `https://<домен>/#/demo` открывает демо-курс;
- импорт JSON работает, курс появляется в библиотеке;
- глубокая ссылка на урок переживает перезагрузку страницы;
- заметка и прогресс сохраняются после перезагрузки;
- в AI-режиме открываются настройки, а запрос уходит только после нажатия кнопки;
- если подключён Supabase: `#/account` открывается, письмо со ссылкой приходит, после перехода по ссылке в шапке появляется «Аккаунт»;
- приложение устанавливается на десктоп и Android, на iOS показывается инструкция «Поделиться → На экран „Домой“»;
- после установки холодный запуск глубокой ссылки работает без сети, правка сохраняется, а после возврата сети уходит в облако;
- после деплоя появляется подсказка обновления, а после закрытия и повторного открытия версия применяется сама;
- в консоли браузера нет ошибок CSP;
- ссылка на сайт в мессенджере разворачивается с картинкой 1200×630;
- иконка установленного приложения совпадает со знаком в шапке;
- `robots.txt` отдаётся, HTTPS включён;
- заголовки видны в `curl -I` (кроме GitHub Pages).

## Обновления и откат

Обычный цикл: коммит → push → CI (`pnpm test`, `pnpm build`) → деплой. Netlify, Vercel и Cloudflare хранят историю деплоев и позволяют откатиться к предыдущему. GitHub Pages откатывается повторным запуском workflow на нужном коммите.

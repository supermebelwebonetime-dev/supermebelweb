# SuperMebelWeb

Сайт мебели на заказ в Шымкенте. React, TypeScript, Vite и Supabase. Интерфейс на русском и казахском языках. В проект входят каталог, личный кабинет, заявки, ИИ-помощник, админ-панель и 3D-просмотр шкафа.

## Локальный запуск

```bash
npm ci
cp .env.example .env
npm run dev
```

Заполните в `.env` только публичные значения сайта. Секреты в репозиторий и в `VITE_*` не добавляются.

## Netlify

Build command: `npm run build`

Publish directory: `dist`

Netlify environment variables:

| Переменная | Назначение |
| --- | --- |
| `VITE_SUPABASE_URL` | URL проекта Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key / anon key |
| `VITE_WHATSAPP_PHONE` | Резервный номер WhatsApp, только цифры |

Не добавляйте в Netlify `SUPABASE_SERVICE_ROLE_KEY`, Gmail Client Secret, Refresh Token, Gemini API key или другие серверные секреты. Серверные секреты хранятся в Supabase Edge Function Secrets.

## Существующая база Supabase

Этот архив предназначен для существующего проекта `supermebelweb`, в котором уже применены семь миграций с версиями `20261126170927`, `20261126191511`, `20261126192821`, `20261129080152`, `20261129091212`, `20261129185654` и `20261129190234`. В базе уже существуют профили, администраторы, заявки, чаты, каталог, настройки сайта, журнал действий и функции лимитов ИИ. Не запускайте повторно базовые миграции и не удаляйте существующие таблицы.

Для добавления защиты администраторов откройте Supabase → SQL Editor и выполните один раз файл `supabase/migrations/20261215000100_admin_email_2fa.sql`. Эта версия включает атомарное ограничение повторной отправки кода на уровне всей учётной записи (60 секунд, в том числе между разными сессиями). Он добавляет таблицы одноразовых кодов и проверенных сессий, атомарную проверку одноразового кода и обновляет административные RLS-политики. Существующие пользовательские политики чтения/создания собственных записей сохраняются.

В текущей базе таблица `admin_members` пока пустая. После регистрации и подтверждения своего аккаунта замените `YOUR_ADMIN_EMAIL@example.com` в `supabase/manual/bootstrap-first-admin.sql` на email владельца и выполните этот файл один раз в SQL Editor. Это назначит первую администраторскую учётную запись. Не публикуйте этот SQL с реальным email в открытом репозитории.

## Supabase Edge Functions

Исходники находятся в `supabase/functions/`. Разверните три функции:

```bash
supabase login
supabase link --project-ref fqewmxrbcjyepojaolwj
supabase functions deploy ai-chat
supabase functions deploy submit-inquiry
supabase functions deploy admin-2fa
```

Функции `ai-chat` и `submit-inquiry` принимают публичные запросы и самостоятельно применяют серверную валидацию и лимиты. Для них `verify_jwt = false`. Функция `admin-2fa` требует действующую сессию Supabase Auth (`verify_jwt = true`) и отдельно проверяет членство в `admin_members`.

### Supabase Edge Function Secrets

Добавьте в Supabase → Edge Functions → Secrets:

| Имя | Назначение |
| --- | --- |
| `GEMINI_API_KEY` | Ключ Gemini для ИИ-чата |
| `INQUIRY_SALT` | Длинная случайная строка для хеширования IP заявок |
| `ALLOWED_ORIGINS` | `https://supermebelweb.netlify.app,http://localhost:5173` для тестов; перед запуском удалите localhost |
| `GEMINI_MODEL` | Необязательно, переопределение модели Gemini |
| `ADMIN_2FA_PEPPER` | Случайная секретная строка не короче 32 символов для хеширования кодов администратора |
| `GMAIL_CLIENT_ID` | Google OAuth Client ID |
| `GMAIL_CLIENT_SECRET` | Google OAuth Client Secret |
| `GMAIL_REFRESH_TOKEN` | Google OAuth Refresh Token |
| `GMAIL_SENDER_EMAIL` | `supermebelwebonetime@gmail.com` |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` и `SUPABASE_SERVICE_ROLE_KEY` предоставляются средой Supabase Edge Functions. Не копируйте Service Role Key в браузер или Netlify.

### Google Gmail API

В Google Cloud включите Gmail API и оставьте только OAuth scope `https://www.googleapis.com/auth/gmail.send`. OAuth Client должен иметь redirect URI `https://developers.google.com/oauthplayground`, если Refresh Token получается через OAuth Playground. В OAuth Playground включите использование собственных OAuth credentials, авторизуйте `gmail.send` и обменяйте authorization code на токены.

Пока приложение Google OAuth находится в режиме Testing, Refresh Token для внешнего scope обычно истекает через семь дней. Это нормально для тестирования; до завершения проверки проекта не переводите OAuth в Production. После получения нового Refresh Token замените значение `GMAIL_REFRESH_TOKEN` в Supabase Secrets.

### Письма Supabase Auth — отдельная настройка

Регистрация, подтверждение адреса, восстановление пароля и смена email отправляются самим Supabase Auth. Для этих системных писем настройте SMTP в Supabase → Authentication → SMTP Settings. Gmail API OAuth Refresh Token не является SMTP-паролем. Для SMTP Gmail нужен отдельный Google App Password при включённой двухэтапной проверке аккаунта. Используйте системный адрес `supermebelwebonetime@gmail.com`. В шаблоне подтверждения включите OTP-переменную `{{ .Token }}`, поскольку форма регистрации проверяет код через `verifyOtp`.

Gmail API из этого проекта используется для отдельного кода подтверждения входа администратора. Код: 6 цифр, действует 5 минут, повторная отправка ограничена 60 секундами, максимум 5 попыток, после успешной проверки код удаляется. Подтверждённая сессия администратора действует до 12 часов и привязана к конкретной Supabase Auth session. RLS-политики блокируют административные операции без подтверждённой сессии.

`MebelSupport@aster.cx` остаётся адресом клиентской поддержки; системные коды авторизации отправляются с `supermebelwebonetime@gmail.com`.

## Supabase Auth URL Configuration

В Authentication → URL Configuration укажите основной адрес сайта и Redirect URLs для `/login`, `/register`, `/forgot`, `/reset`, `/account`, а также соответствующие пути с `/kk`.

## Проверка

```bash
npm run build
```

После успешной сборки Netlify публикует содержимое `dist`. Перед публичным запуском проверьте регистрацию с реальным письмом, вход, восстановление пароля, заявку, ИИ-чат, вход администратора с кодом и блокировку прямых запросов к админским таблицам до прохождения 2FA.

# Текущее состояние Supabase SuperMebelWeb

Проверено чтением подключённого проекта 15 декабря 2026 года. Из этого архива никакие запросы в рабочую базу не отправляются.

## Уже существует в базе

Применены семь миграций:

- `20261126170927` — `create_profile_on_signup`
- `20261126191511` — `harden_rls_inquiries_sessions_and_trigger_fn`
- `20261126192821` — `catalog_settings_audit_notes_profile_email`
- `20261129080152` — `profiles_length_checks`
- `20261129091212` — `admin_panel_support`
- `20261129185654` — `inquiries_consent_at`
- `20261129190234` — `ai_usage_limits`

В схеме `public` уже есть таблицы `profiles`, `admin_members`, `inquiries`, `chat_sessions`, `chat_messages`, `visitor_usage`, `categories`, `projects`, `site_settings`, `admin_audit_log`, `inquiry_notes`. Для перечисленных таблиц RLS включён.

Также присутствуют функции `public.ai_consume`, `public.ai_refund`, `public.set_updated_at` и `private.is_admin`.

## Что ещё не развёрнуто

При проверке Edge Functions список был пуст. Исходники функций лежат в `supabase/functions/` этого архива; их необходимо развернуть отдельно.

В `admin_members` на момент проверки не было записей. Поэтому после регистрации владельца нужно выполнить `supabase/manual/bootstrap-first-admin.sql`, заменив адрес-заполнитель на адрес владельца.

## Что добавляет этот архив

`supabase/migrations/20261215000100_admin_email_2fa.sql` — дополнительная миграция для защиты администраторов кодом из email. Она не создаёт повторно существующие таблицы и не удаляет их. Она добавляет таблицы challenge/verified session, атомарную функцию проверки одноразового кода и обновляет административные RLS-политики.

Не запускайте этот дополнительный SQL повторно после успешного применения. Не запускайте его в другом проекте без предварительной проверки схемы.

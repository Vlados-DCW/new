# StickerLab

Магазин наліпок: вітрина (`apps/web`) + Medusa 2 з адмінкою (`apps/backend`).

- **Адмінка** — `http://<backend>/app`: замовлення, картки мото- і мем-наліпок (назва, опис, фото, ціна) у категоріях «Наліпки на мотоцикл» і «Наліпки з мемами».
- **Нова пошта** — для кожного нового замовлення автоматично створюється ТТН (`NOVAPOSHTA_API_KEY`, `NP_SENDER_*`). На сторінці замовлення в адмінці є блок StickerLab: ТТН, Viber, спосіб оплати, фото клієнта, кнопки «Створити ТТН» і «Відправлено — повідомити клієнта».
- **Telegram** — кожне замовлення надсилається в канал ботом (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`).
- **Листи клієнту** — «Замовлення прийнято» і «Замовлення відправлено» через SMTP (`SMTP_*`). Без SMTP листи лише пишуться в лог.
- **Оплата** — накладений платіж або оплата на картку (реквізити у Viber); обидва варіанти без онлайн-еквайрингу.
- Свої наліпки, наліпки з ніком і друк лого рахуються на сервері (`apps/backend/src/lib/custom-products.ts`), фото клієнтів зберігаються в `static/`.

## Локальний запуск

Потрібні Node 22, PostgreSQL і Redis.

```bash
npm install
cp apps/backend/.env.template apps/backend/.env   # заповнити DATABASE_URL та секрети
cd apps/backend
npx medusa db:migrate                              # таблиці + стартові дані (регіон UAH, НП, категорії, товари)
npx medusa user -e admin@example.com -p <пароль>
npx medusa develop                                 # http://localhost:9000, адмінка /app
```

Вітрина:

```bash
cd apps/web
node server.mjs 8000                               # http://localhost:8000
```

У `apps/web/config.js` вкажіть адресу бекенду і publishable key (адмінка → Settings → Publishable API Keys).

## Нова пошта: довідник міст, відділень і поштоматів

`apps/backend/data/np-directory.json.gz` — усі міста, відділення, пункти видачі й поштомати, де можна отримати посилку (з публічного API НП, ключ не потрібен). Пошук на оформленні замовлення працює по цьому файлу. Сервер оновлює його щоночі (job `np-directory-refresh`), вручну:

```bash
cd apps/backend
npx medusa exec ./src/scripts/np-import.ts
```

## Нова пошта: коди відправника

```bash
cd apps/backend
npx medusa exec ./src/scripts/np-sender.ts "Київ" "25"
```

Скрипт друкує `NP_SENDER_CITY_REF` і `NP_SENDER_WAREHOUSE_REF` для `.env`.

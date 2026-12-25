<div align="center">

<img src="frontend/public/favicon.svg" width="72" alt="Manzil logo" />

# Manzil · منزل

**A real-estate marketplace and property management platform for Amman, with an AI valuation model, natural-language search in Arabic and English, a sales pipeline, rent collection and maintenance, and live notifications.**

[![CI](https://github.com/WhisperVoidXAI/manzil-real-estate/actions/workflows/ci.yml/badge.svg)](https://github.com/WhisperVoidXAI/manzil-real-estate/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.11%20%7C%203.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)
![NumPy](https://img.shields.io/badge/NumPy-hedonic%20AVM-013243?logo=numpy&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)

### [▶ Open the live demo · جرّب النسخة الحية](https://whispervoidxai.github.io/manzil-real-estate/)

[English](#overview) · [العربية](#نظرة-عامة)

<img src="docs/screenshots/home.jpg" alt="Manzil home page with natural-language search and a live AI estimate" width="900" />

</div>

---

## Overview

**[Try it live](https://whispervoidxai.github.io/manzil-real-estate/)**: the whole system, server included, runs in your browser ([how it works](demo/README.md)). The first visit downloads about 17 MB. Pick a demo account on the sign-in page. The data is made up, and your changes stay on your device.

Manzil has two sides. The **public marketplace** lets anyone search Amman's listings in plain language and see what each property is really worth. The **workspace** is where agents, owners and admins run the business: the sales pipeline, leases and rent collection, maintenance with SLA timers, and an audit log. Tenants get their own portal to pay rent and report problems.

| | |
|---|---|
| 🧠 **AI valuation (AVM)** | A hedonic ridge regression on log(price), trained separately for sales and rentals on the platform's own listings and closed deals. Each estimate has an 80% prediction interval, a confidence score, the **drivers** behind the price (location, size, floor, age, amenities…) and the nearest comparable homes. Every listing gets a *great price / fair / above market* signal. |
| 🔎 **Natural-language search** | Type *"furnished flat for rent in Sweifieh under 900"* or *"فيلا للبيع في دابوق مع مسبح"*. The parser turns it into filters and shows what it understood as removable chips. Results appear next to a live map with price pins and "search as I move the map". |
| 📈 **Market insights** | Price per m², rent per m² and gross yield for 14 districts, a district bubble map, and a **quality-adjusted price index**: each deal is divided by the model's estimate, which separates real price movement from changes in the mix of homes sold. Thin districts are shrunk toward the city-wide trend. |
| 🎯 **Sales pipeline** | A drag-and-drop Kanban board (new → contacted → viewing → offer → won / lost). Every lead gets a hot / warm / cold score with the reasons behind it. You can book viewings, mark them done or no-show, and record why a deal was lost. |
| 🏠 **Leases & rent** | Create a lease from a listing and its instalment schedule is generated automatically. Late fees apply after a grace period. Tenants pay by card or CliQ (simulated). The arrears aging donut, a **tenant risk score** and a rent-roll CSV export are all built in. |
| 🔧 **Maintenance** | Requests are **triaged by AI on arrival** in Arabic or English, live as the tenant types: category, priority and SLA, with the reasoning shown. The status board has assignable vendors and SLA-breach highlighting. Urgent issues are escalated to admins. |
| ⚡ **Real time** | A WebSocket hub pushes notifications (new inquiries, payments, urgent maintenance) as toasts and updates the bell badge and the boards without a reload. |
| 🔐 **Roles & audit** | Four roles (admin, agent, owner, tenant) with data scoped on the server, JWT auth, login throttling, user management and a full audit trail. |
| 🌍 **Bilingual** | Every screen is available in English and Arabic (full RTL), in light and dark themes, with about 450 translation keys checked for parity by a unit test. |

The AI parts run **locally and deterministically**: valuation, search parsing, lead scoring, tenant risk and triage need no API key. If you set `OPENAI_API_KEY`, an OpenAI-compatible model also polishes the generated listing descriptions.

On the demo data the model's cross-validated error is **7.5% MAPE (R² 0.98) for sales** and **9.1% MAPE (R² 0.96) for rentals**.

## Screenshots

| Search with map | Property page |
|---|---|
| <img src="docs/screenshots/search.jpg" alt="Natural-language search results with a live map" /> | <img src="docs/screenshots/property.jpg" alt="Property page with photo gallery" /> |
| **AI valuation, drivers and comparables** | **Market insights** |
| <img src="docs/screenshots/valuation.jpg" alt="AI valuation with confidence, range, drivers and comparables" /> | <img src="docs/screenshots/market.jpg" alt="District map and quality-adjusted price index" /> |
| **Workspace overview** | **Portfolio analytics** |
| <img src="docs/screenshots/dashboard.jpg" alt="Admin overview with AI insights and KPIs" /> | <img src="docs/screenshots/analytics.jpg" alt="Collections chart, arrears aging, lead funnel and tenant watchlist" /> |
| **Sales pipeline** | **Maintenance board** |
| <img src="docs/screenshots/pipeline.jpg" alt="Drag-and-drop sales pipeline with lead scores" /> | <img src="docs/screenshots/maintenance.jpg" alt="Maintenance board with AI triage and SLA timers" /> |
| **Tenant portal (Arabic, dark)** | **Sign in with demo accounts** |
| <img src="docs/screenshots/tenant-ar-dark.jpg" alt="Tenant portal in Arabic and dark mode" /> | <img src="docs/screenshots/login.jpg" alt="Login page with one-click demo accounts" /> |

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        UI["Next.js 15 · React 19<br/>Tailwind 4 · Recharts · Leaflet"]
    end
    subgraph API["FastAPI"]
        R["REST routers<br/>auth · properties · leads · leases<br/>maintenance · dashboard · admin"]
        WS["WebSocket hub<br/>/api/ws"]
        AI["AI layer<br/>hedonic AVM (NumPy) · NL search<br/>lead score · tenant risk · triage"]
        LLM["Optional OpenAI-compatible LLM<br/>(listing copy only)"]
    end
    DB[("SQLAlchemy 2<br/>SQLite / PostgreSQL")]
    UI -- "JSON + JWT" --> R
    UI <-- "live events" --> WS
    R --> AI
    AI -. "if OPENAI_API_KEY" .-> LLM
    R --> DB
    AI --> DB
    R -- "notify" --> WS
```

```
manzil-real-estate/
├── backend/                 FastAPI app
│   ├── app/
│   │   ├── ai/              valuation.py (AVM) · nlsearch.py · insights.py · provider.py
│   │   ├── routers/         auth, properties, leads, leases, maintenance, dashboard, ai, admin, notifications
│   │   ├── models.py        SQLAlchemy models
│   │   ├── realtime.py      WebSocket connection hub
│   │   ├── services.py      role scoping, notifications, audit
│   │   └── seed.py          640 listings, leases, leads and requests for the demo
│   └── tests/               63 pytest tests
├── frontend/                Next.js app (App Router)
│   └── src/
│       ├── app/             public pages and /app workspace
│       ├── components/      UI kit, charts, map, valuation, shell
│       └── lib/             API client, i18n dictionary (en/ar), live notifications
├── docs/screenshots/
└── docker-compose.yml
```

## Quick start

### With Docker

```bash
docker compose up --build
```

Open http://localhost:3000. The API is at http://localhost:8000, with interactive docs at http://localhost:8000/docs.

### Local development

```bash
# API
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env
uvicorn app.main:app --reload

# Web (in a second terminal)
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

On first start the database is created and seeded with a realistic demo portfolio: 640 listings in 14 Amman districts, leases with full payment histories, leads at every pipeline stage and maintenance requests.

### Demo accounts

All demo accounts use the password `manzil12345`. The login page also has one-click buttons.

| Role | E-mail | Sees |
|---|---|---|
| Administrator | `admin@manzil.dev` | everything, plus users & audit |
| Agent | `agent@manzil.dev` | their listings, leads and leases |
| Owner | `owner@manzil.dev` | their properties, tenants and income |
| Tenant | `tenant@manzil.dev` | their lease, payments and requests |

## Configuration

Settings are read from environment variables (or `backend/.env`); see [`backend/.env.example`](backend/.env.example).

| Variable | Default | Purpose |
|---|---|---|
| `MANZIL_DATABASE_URL` | `sqlite:///./manzil.db` | Any SQLAlchemy URL |
| `MANZIL_SECRET_KEY` | dev value | JWT signing key: **change it in production** |
| `MANZIL_CORS_ORIGINS` | `["http://localhost:3000"]` | Allowed web origins |
| `MANZIL_SEED_DEMO_DATA` | `true` | Seed the demo portfolio on an empty database |
| `MANZIL_LATE_FEE_RATE` / `MANZIL_GRACE_DAYS` | `0.05` / `5` | Rent late-fee rules |
| `OPENAI_API_KEY` | – | Optional: LLM-polished listing copy |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | API base URL for the web app |

## API

<details>
<summary>Main endpoints (full OpenAPI at <code>/docs</code>)</summary>

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/auth/login`, `/api/auth/register` | JWT sign-in / sign-up |
| `GET` | `/api/properties` | Search: filters, `q` natural language, map bounds, sort, pagination |
| `GET` | `/api/properties/{id}` · `/similar` · `/valuation` | Listing, similar homes, AI valuation |
| `POST` | `/api/properties/{id}/inquiries` | Contact the agent (creates a scored lead) |
| `GET` | `/api/market` | District stats and the price index |
| `POST` | `/api/ai/valuate` · `/api/ai/describe` · `/api/ai/triage` | Value any spec, write listing copy, triage a request |
| `GET` | `/api/ai/parse` · `/api/ai/model` | Parse a search sentence, model accuracy |
| `GET/PATCH` | `/api/leads`, `/api/leads/{id}` | Pipeline; move stages, book viewings |
| `GET/POST` | `/api/leases` · `/api/leases/rent-roll.csv` | Leases with schedules, CSV export |
| `POST` | `/api/installments/{id}/pay` | Record or pay rent |
| `GET/POST/PATCH` | `/api/maintenance` | Requests, assignment and status |
| `GET` | `/api/dashboard` | Role-aware KPIs, charts and AI insights |
| `GET/POST/PATCH` | `/api/admin/users` · `GET /api/admin/audit` | User management, audit log |
| `WS` | `/api/ws?token=…` | Live notifications |

</details>

## Tests

```bash
cd backend && ruff check . && ruff format --check . && pytest -q           # 63 tests
cd frontend && npm run typecheck && npm test && npm run build              # types, i18n parity, build
```

The backend tests cover authentication and roles, data scoping between users, the valuation model's accuracy and intervals, Arabic and English search parsing, lead scoring, tenant risk, triage, the rent schedule and late fees, maintenance escalation and the dashboard. CI runs all of this on Python 3.11 and 3.12, then builds and smoke-tests the Docker images.

> ℹ️ This is a portfolio project. The listings, people and payments in the demo are generated, and card and CliQ payments are simulated.

---

## نظرة عامة

**[جرّبه مباشرة](https://whispervoidxai.github.io/manzil-real-estate/)**: النظام كاملًا، ومعه الخادم، يعمل داخل متصفحك ([كيف يعمل](demo/README.md)). أول زيارة تُنزّل نحو 17 ميغابايت. اختر حسابًا تجريبيًا من صفحة الدخول. البيانات خيالية، وتغييراتك تبقى على جهازك.

**منزل** منصة عقارية متكاملة لمدينة عمّان، وفيها جانبان:

- **السوق العام:** يبحث فيه أي زائر عن العقارات بلغته الطبيعية، ويعرف القيمة الحقيقية لكل عقار.
- **مساحة العمل:** يدير منها الوكلاء والملّاك والمسؤولون أعمالهم، من مسار المبيعات والعقود وتحصيل الإيجارات إلى الصيانة بمهل زمنية محددة وسجل التدقيق.

وللمستأجر بوابة خاصة يدفع منها الإيجار ويبلّغ عن الأعطال.

| | |
|---|---|
| 🧠 **التقييم الذكي** | نموذج انحدار «هيدوني» مدرَّب على إعلانات المنصة وصفقاتها المغلقة، بنموذج للبيع وآخر للإيجار. يعطي كل تقدير نطاق ثقة 80%، ودرجة ثقة، والعوامل التي تحدد السعر، والعقارات المشابهة. ويحصل كل إعلان على مؤشر: سعر ممتاز أو عادل أو أعلى من السوق. |
| 🔎 **البحث باللغة الطبيعية** | اكتب «شقة مفروشة للإيجار في الصويفية بأقل من 900» أو «villa with pool in Dabouq». يحوّلها المحلل إلى فلاتر، ويعرض ما فهمه في شكل وسوم قابلة للحذف، ويُظهر النتائج بجانب خريطة حيّة. |
| 📈 **مؤشرات السوق** | سعر المتر والإيجار والعائد الإجمالي لأربع عشرة منطقة، مع خريطة فقاعية. والمؤشر **معدَّل حسب الجودة**: يُقسم سعر كل صفقة على تقدير النموذج لها، فيعكس تحرك الأسعار الحقيقي لا اختلاف نوعية العقارات المباعة. |
| 🎯 **مسار المبيعات** | لوحة كانبان بالسحب والإفلات. يحصل كل عميل محتمل على تقييم ساخن أو دافئ أو بارد مع أسبابه. ويمكن حجز المعاينات وتوثيق أسباب خسارة الصفقة. |
| 🏠 **العقود والإيجارات** | جدول أقساط يُنشأ تلقائيًا، وغرامات تأخير بعد مهلة سماح، ودفع بالبطاقة أو CliQ (محاكاة). مع تحليل أعمار الذمم، و**مؤشر مخاطر المستأجر**، وتصدير كشف الإيجارات بصيغة CSV. |
| 🔧 **الصيانة** | **فرز ذكي فوري** لكل طلب بالعربية أو الإنجليزية أثناء الكتابة: الفئة والأولوية والمهلة، مع شرح السبب. والطلبات العاجلة تُصعَّد إلى الإدارة. |
| ⚡ **لحظي** | إشعارات فورية عبر WebSocket، دون الحاجة لإعادة تحميل الصفحة. |
| 🔐 **الصلاحيات والتدقيق** | أربعة أدوار: مسؤول ووكيل ومالك ومستأجر. تُعزل البيانات على مستوى الخادم، ويُسجَّل كل إجراء. |
| 🌍 **ثنائي اللغة** | العربية (من اليمين إلى اليسار) والإنجليزية، والوضعان الفاتح والداكن. |

تعمل كل أجزاء الذكاء الاصطناعي **محليًا ودون أي مفتاح API**. وإذا أضفت مفتاح OpenAI، يُستخدم فقط لتحسين صياغة أوصاف الإعلانات.

### التشغيل السريع

```bash
docker compose up --build
```

ثم افتح http://localhost:3000. كلمة مرور جميع الحسابات التجريبية هي `manzil12345`، وفي صفحة الدخول أزرار دخول سريع لكل دور.

> ℹ️ هذا مشروع لعرض الأعمال: بيانات العقارات والأشخاص مولَّدة، وعمليات الدفع محاكاة.

## License

[MIT](LICENSE)

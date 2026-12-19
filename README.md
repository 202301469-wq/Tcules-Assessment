# Actionline

[Open the public demo](https://tcules-assessment-actionline.vercel.app)

A meeting action tracker for one company. The public demo uses fictional employees and browser storage. Use sample notes only. The deployed FastAPI service receives the document or text and returns drafts. For local extraction, run the app locally.

## Try it

Select **New meeting**, enter a title and meeting date, then paste the following notes.

> Neel will send the API report to Priya by tomorrow at 5 PM.
> Priya is working on the onboarding flow.
> Database migration has been completed by Amit.
> We need to finalize the budget next week.

Compare each draft with its source, correct the assignments and dates, then choose **Confirm & assign**. Use the three dots on a card to change its status. **Add task** skips extraction. A shared team or company task has one status for everyone.

## Run locally

Use Python 3.13 and Node 24. From the repository root in PowerShell run

```powershell
npm.cmd ci
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn api.index:app --reload
```

In another terminal run `npm.cmd run dev` and open http://localhost:5173. Vite forwards /api requests to port 8000. FastAPI exposes interactive docs at http://127.0.0.1:8000/docs.

## Connect a private Supabase workspace

1. Run [supabase/schema.sql](supabase/schema.sql) once in a fresh Supabase project's SQL editor. Review existing tables first if the project already has employees or tasks.
2. Disable public sign-ups in Supabase Auth. Create a confirmed user in Authentication → Users for the first administrator. Use a password of at least eight characters.
3. Replace the example email and profile values and run this SQL. Verify it inserts one row.

```sql
insert into public.employees (id, name, team, role)
select id, 'First Admin', 'Product', 'admin' from auth.users
where email = 'admin@example.com';
```

4. Copy `.env.example` to `.env` at the repo root. Fill in SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY. Restart FastAPI. Keep the secret key server-side. With all three values absent the app opens an isolated demo. Partial configuration blocks access.
5. Sign in and use **Employees → Add employee** to register other users. Sessions expire with the Supabase access token. Sign in again when prompted.

FastAPI verifies the user's token and loads the employee profile. Database tables deny direct browser access. The API uses a privileged key and checks visibility and write permissions on the server. Administrators see all tasks. Employees see their own individual tasks, their team's tasks and company tasks. They can assign within their team. Only admins create company tasks. Owners and admins change status, and teammates can update unowned team tasks.

## Extraction and storage

English rules split notes into sentences, detect commitments and status, and match employee names. RapidFuzz suggests spelling matches. Ambiguous names require selection. Relative dates use the meeting date, slash dates use day/month order and times use IST. No generative AI or external extraction provider is involved.

Text-based PDF, DOCX and UTF-8 TXT uploads are limited to 4 MB, 50 PDF pages, 50,000 characters and 100 drafts per batch. Scanned documents need OCR elsewhere. Indirect commitments, compound sentences and ambiguous dates require review. Only confirmed tasks and their meeting title and date are retained. Meeting history groups visible tasks by title and date. Meetings without saved tasks are omitted.

## Verification and deployment

```powershell
npm.cmd run build
npm.cmd run lint
.venv\Scripts\python -m unittest discover -s tests
node tests/smoke.mjs
```

The browser test requires Chrome and a running demo. Set DEMO_URL to test a hosted demo. The backend tests use generated PDF and DOCX fixtures and mocked database operations.

Vercel builds the React app and routes /api to api/index.py. Keep the public demo separate from any private deployment. Add the three backend variables only to a private environment. For local-only processing, keep FastAPI on the local machine. Supabase still receives authentication and approved task data.

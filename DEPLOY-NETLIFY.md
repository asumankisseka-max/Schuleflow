# Deploy SchuleFlow on Netlify

Netlify hosts the website and the API (as a serverless function). It does **not** host databases,
so you need a free PostgreSQL database first.

## 1. Create a PostgreSQL database (free)
Use Neon (neon.tech) or Supabase. Copy the connection string, e.g.
`postgresql://user:password@host/dbname?sslmode=require`

## 2. Put the project on Netlify
- Drag-and-drop does NOT run builds with functions reliably. Use one of:
  - Push this folder to a GitHub repo → Netlify > Add new site > Import from Git, or
  - `npm i -g netlify-cli && netlify deploy --build --prod`
- Build settings are already in `netlify.toml` (nothing to type).

## 3. Set environment variables (Site configuration > Environment variables)
| Name | Value |
|---|---|
| `DATABASE_URL` | your Postgres connection string |
| `SESSION_SECRET` | 32+ random characters (`openssl rand -hex 32`) |
| `SUPER_ADMIN_EMAIL` | e.g. `superadmin@schuleflow.ac.ug` |
| `SUPER_ADMIN_PASSWORD` | 12+ characters |
| `CORS_ORIGIN` | `https://your-site.netlify.app` |

## 4. Deploy
Each deploy builds the site, applies database migrations, and creates the Super Admin account.
Then open your site and log in with the Super Admin email and password.
Create schools from the Platform Admin screen.

## Notes
- Do not change `SESSION_SECRET` after launch, or everyone is logged out.
- Netlify functions have a 26-second limit; very large Excel imports may need to be done in smaller batches.
- Local dev: copy `.env.example` to `.env.local`, then `npm run db:migrate && npm run dev`.

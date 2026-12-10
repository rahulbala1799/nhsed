# Bank staff rota

One admin prepares a weekly rota. Staff do not sign in; they receive a PDF.

## Local use

```bash
npm run auth:hash -- "a long password"
```

The hash command prints an `ADMIN_PASSWORD_HASH=base64:...` line. Paste that into `.env.local` with `ADMIN_USERNAME` and a `SESSION_SECRET` of at least 32 characters. See `.env.example`. The hash is base64 so the `$` signs in a bcrypt hash are not altered when the env file loads.

Without `DATABASE_URL`, the app keeps a local Postgres database in `data/`, which is gitignored. Set `DATABASE_URL` to a Neon connection string in `aws-eu-west-2` when you are ready to deploy. Run `npm run db:migrate` against the direct (non-pooler) string before the first production deploy.

```bash
npm test
npm run dev
```

## Deploy

The Vercel project region is `lhr1`. Store `DATABASE_URL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` and `SESSION_SECRET` as sensitive environment variables. Leave public sign-up unset: there is no sign-up route.

# Campaign account setup

Campaign uses Supabase Auth only; PostgreSQL/FastAPI remain game authorities.

1. Create a Supabase project. Use an asymmetric ES256 or RS256 JWT signing key (legacy HS256 is intentionally rejected).
2. Backend: set `SUPABASE_URL=https://PROJECT.supabase.co`; audience defaults to `authenticated`.
3. Frontend: set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (legacy public anon key also accepted as `NEXT_PUBLIC_SUPABASE_ANON_KEY`). Never put a service-role/secret key in frontend variables. Rebuild after changing them.
4. Enable Google in Supabase, configure its client ID/secret and Google callback URL shown in the provider dashboard. Allow `http://localhost:3000/play/campaign`, `http://localhost:3000/play/campaign/recover` and the production equivalents as redirects.
5. Enable email OTP; customize the email template to show `{{ .Token }}` rather than only a magic link. Configure an SMTP provider such as Resend and verify its sending domain. Default SMTP is unsuitable for public production; providers' free tiers are limited.
6. Enable abuse protection/rate limits and restrict redirect allowlists. Anonymous login is not supported by campaign backend.
7. Run the campaign migration before login, registering `AuthIdentity` in migration metadata.

Normal campaign loads no Privy provider. `/play/campaign/recover` is the isolated legacy bridge. It requires a new Supabase session plus a fresh valid Privy token and must run before campaign creates a different account. A subject already bound to another account returns 409; no emails or inventories are silently merged. Configure `PRIVY_APP_ID` and `NEXT_PUBLIC_PRIVY_APP_ID` during the migration period only.

Local development's explicit `X-Dev-User` header remains available only when `ALLOW_DEV_AUTH=true` and `BLOCKCHAIN_MODE=local`. Unsigned JWTs are no longer accepted. Missing Supabase configuration shows an actionable unavailable screen, never a fake login.

References: https://supabase.com/docs/guides/auth/jwts, https://supabase.com/docs/guides/auth/auth-smtp, https://supabase.com/docs/reference/javascript/auth-signinwithotp

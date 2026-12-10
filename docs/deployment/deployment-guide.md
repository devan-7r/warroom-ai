# Deployment Guide (Netlify + Render)

1. **Google Cloud Console:** Configure Web Application OAuth Client with your Netlify origin under **Authorized JavaScript origins** (see [google-cloud-setup.md](./google-cloud-setup.md)).
2. **Render (Backend):** Set `GOOGLE_API_KEY`, `JWT_SECRET_KEY`, `GOOGLE_OAUTH_CLIENT_ID`, `FRONTEND_URL`, `DATABASE_URL` (PostgreSQL), `COOKIE_SECURE=true`, and `COOKIE_SAMESITE=lax` (with Netlify proxy) or `none` (cross-origin).
3. **Netlify (Frontend):** Set `VITE_GOOGLE_CLIENT_ID` and add `_redirects` to proxy `/api/*` to your Render backend URL.

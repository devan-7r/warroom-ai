# Google Cloud & Authentication Setup Guide — WARROOM AI

This guide explains how to configure Google OAuth 2.0 Sign-In and optional SMTP password-reset delivery for WARROOM AI using environment variables (never hardcoding credentials).

---

## 1. Create or Select a Google Cloud Project

1. Open the [Google Cloud Console](https://console.cloud.google.com/).
2. Click the project selector in the top bar and choose **New Project** (or select your existing project).
3. Give the project a name (for example, `WARROOM-AI-Auth`) and click **Create**.

---

## 2. Enable Required Google APIs

WARROOM AI verifies Google Identity Services (GIS) ID tokens cryptographically on the backend (`google.oauth2.id_token.verify_oauth2_token`) and reads verified `openid`, `email`, and `profile` claims.

1. In the left navigation menu, go to **APIs & Services → Library**.
2. Confirm that **Google Identity Toolkit API** / **People API** (if you expand profile attributes later) or standard OAuth2 OpenID Connect scopes are accessible. Note: Google Identity Services Sign-In works directly through the OAuth consent screen & Web Client ID once configured in **Google Auth Platform**.

---

## 3. Configure the OAuth Consent Screen

1. Go to **Google Auth Platform → Branding / OAuth consent screen**.
2. Choose **External** (or **Internal** if restricting strictly to your Google Workspace organization) and click **Create**.
3. Fill in the required fields:
   - **App name:** `WARROOM AI`
   - **User support email:** your contact email
   - **Developer contact information:** your email
4. Under **Data Access / Scopes**, add:
   - `openid`
   - `.../auth/userinfo.email`
   - `.../auth/userinfo.profile`
5. While the app is in **Testing** publishing status, add test Google email addresses under **Audience → Test users** before publishing to production.

---

## 4. Create OAuth 2.0 Web Client Credentials

1. Go to **Google Auth Platform → Clients** (or **APIs & Services → Credentials**).
2. Click **Create Credentials → OAuth client ID**.
3. Select **Application type: Web application** and name it (for example, `WARROOM AI Web Client`).
4. Under **Authorized JavaScript origins**, add every frontend origin that renders the Login / Signup screens:
   - Local development (Vite default):
     - `http://localhost:5173`
     - `http://127.0.0.1:5173`
   - Production:
     - `https://your-production-domain.com`
5. Under **Authorized redirect URIs**, add (for redirect-based flows if enabled alongside GIS popup/One Tap):
   - `http://localhost:5173`
   - `http://localhost:5173/login`
   - `https://your-production-domain.com/login`
6. Click **Create** and copy the generated **Client ID** (`<id>.apps.googleusercontent.com`).
   > Note: WARROOM AI uses verified Google ID tokens from Google Identity Services on the frontend and verifies them directly against `GOOGLE_OAUTH_CLIENT_ID` on the FastAPI backend—no Google Client Secret is exposed to or required by the browser.

---

## 5. Configure Environment Variables

### Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and set:

```env
# Strong random JWT signing key (required in production)
# Generate with: python3 -c "import secrets; print(secrets.token_urlsafe(48))"
JWT_SECRET_KEY=your_long_random_jwt_secret

# Google OAuth 2.0 Web Client ID (must match the frontend Client ID)
GOOGLE_OAUTH_CLIENT_ID=your_google_oauth_client_id.apps.googleusercontent.com

# Cookie security (set COOKIE_SECURE=true behind HTTPS in production)
COOKIE_SECURE=false
COOKIE_SAMESITE=lax

# Optional: Real SMTP delivery for Forgot/Reset Password emails
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-sender@example.com
SMTP_PASSWORD=your_smtp_app_password
SMTP_FROM_EMAIL=no-reply@example.com
SMTP_USE_TLS=true
```

### Frontend (`frontend/.env`)

Copy `frontend/.env.example` to `frontend/.env` and set:

```env
# Same OAuth 2.0 Web Client ID generated in Google Cloud Console
VITE_GOOGLE_CLIENT_ID=your_google_oauth_client_id.apps.googleusercontent.com
```

> Both backend `/api/auth/config` (`GOOGLE_OAUTH_CLIENT_ID`) and Vite (`VITE_GOOGLE_CLIENT_ID`) support reading the Client ID cleanly without hardcoding secrets in source control.

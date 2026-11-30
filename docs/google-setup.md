# Google Setup Log: Google Doc + Gmail Drafts

Everything done with Google to let the app write approved Pulse Log entries to a Google Doc and save email drafts in Gmail. Use the checklist at the end to remove all of it after the demo.

| Field | Value |
|---|---|
| Set up on | 2026-11-30 |
| Google account | The personal Gmail account added as a test user (the one signed in during step 6) |
| Google Cloud project | The project holding the OAuth client "GrowwReviewPulse" (project number `177281396544`) |
| Secrets stored in | `.env` in this repo (git-ignored). Not committed anywhere. Production copies only if added to Vercel |

No secret values are written in this document.

---

## What was set up

### 1. Google Cloud project

A Google Cloud project was created (or reused) in [console.cloud.google.com](https://console.cloud.google.com). Its project number, `177281396544`, appears in Google's API URLs.

### 2. APIs enabled

| API | Why | Link |
|---|---|---|
| Google Docs API | Append approved Pulse Log entries to the Doc | [Docs API](https://console.developers.google.com/apis/api/docs.googleapis.com/overview?project=177281396544) |
| Gmail API | Create email drafts (the app never sends) | [Gmail API](https://console.developers.google.com/apis/api/gmail.googleapis.com/overview?project=177281396544) |

The first test failed with "API has not been used in project … or it is disabled" until both were enabled.

### 3. OAuth consent screen (Google Auth Platform → Branding / Audience)

| Setting | Value |
|---|---|
| App name | GrowwReviewPulse |
| User type | External |
| Publishing status | Testing |
| Test users | Your Gmail account. It was added after Google blocked the first sign-in with "Error 403: access_denied" |

In Testing mode, Google expires the refresh token after **7 days**. Switching to "In production" removes that limit (your own use doesn't need Google's verification, but the "unverified app" warning still shows).

### 4. OAuth client (Google Auth Platform → Clients, or APIs & Services → Credentials)

| Setting | Value |
|---|---|
| Type | Desktop app |
| Redirect | Local loopback `http://127.0.0.1:53682/callback`, used only during sign-in. Desktop clients allow loopback redirects without registering them |
| Stored as | `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env` |

### 5. Google Doc

A blank Google Doc was created in the same account. Its URL is stored as `GOOGLE_DOC_ID` in `.env`. It is private unless you share it.

### 6. Sign-in and permissions granted

`npm run google:auth` (script: `scripts/google-auth.ts`) opened Google's consent page at `http://127.0.0.1:53682/start`. You approved the "unverified app" warning (Advanced → Go to GrowwReviewPulse) and granted:

| Scope | What it allows Google to let the app do | What the app actually uses |
|---|---|---|
| `https://www.googleapis.com/auth/documents` | View, edit, create and delete **all** your Google Docs | Only `documents.batchUpdate` (insert text at the end) on the one Doc in `GOOGLE_DOC_ID` |
| `https://www.googleapis.com/auth/gmail.compose` | Manage drafts **and send** email | Only `users/me/drafts` (create a draft). There is no send call; a test (`tests/unit/safety-guards.test.ts`) fails the build if any other Gmail endpoint appears |

The script exchanged the approval for a **refresh token** and wrote it to `.env` as `GOOGLE_REFRESH_TOKEN` without printing it. Google lists this access under your account's **Third-party apps & services** as "GrowwReviewPulse".

These scopes are broader than the app needs, because Google has no narrower drafts-only or single-doc scope. That is the main reason to revoke the access after the demo.

### 7. What was written to your account

| Where | What | When |
|---|---|---|
| Google Doc | One line: "Connection test from Groww Weekly Pulse (… IST). Approved weekly entries will appear below." | 2026-11-30, connection test |
| Gmail Drafts | "Groww Weekly Pulse: connection test", to `product-team@example.com`, not sent | 2026-11-30, connection test |
| Google Doc / Gmail Drafts | One Pulse Log entry and one email draft per approved run, from then on | Each approval while Google is connected |

### 8. Where the credentials live

| Variable | Local | Production |
|---|---|---|
| `GOOGLE_CLIENT_ID` | `.env` | Vercel, only if you added it |
| `GOOGLE_CLIENT_SECRET` | `.env` | Vercel, only if you added it |
| `GOOGLE_REFRESH_TOKEN` | `.env` | Vercel, only if you added it |
| `GOOGLE_DOC_ID` | `.env` | Vercel, only if you added it |

The app also stores the Doc and draft links (not credentials) in the database: `doc_entries.external_url` and `email_drafts.external_url`.

---

## Revoking everything after the demo

Do these in order. Step 1 alone cuts off the app's access immediately; the rest clean up.

- [ ] **1. Remove the app's access to your account.** Go to [myaccount.google.com/connections](https://myaccount.google.com/connections) (Security → Your connections to third-party apps & services), open **GrowwReviewPulse**, and choose **Delete all connections** / **Remove access**. This invalidates the refresh token everywhere, local and Vercel.
- [ ] **2. Remove the credentials from Vercel.** Project → Settings → Environment Variables: delete `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` and `GOOGLE_DOC_ID` from every environment, then redeploy. The app keeps working and writes in-app only.
- [ ] **3. Remove the credentials locally.** Delete the four `GOOGLE_*` lines from `.env`.
- [ ] **4. Delete the OAuth client.** Google Cloud Console → Google Auth Platform → **Clients** (or APIs & Services → Credentials) → delete the Desktop client. The client secret then stops working.
- [ ] **5. Disable the APIs.** APIs & Services → Enabled APIs & services → **Google Docs API** → Disable; **Gmail API** → Disable.
- [ ] **6. Remove the test user** (optional if you do step 7). Google Auth Platform → Audience → Test users → remove your account.
- [ ] **7. Shut down the project** (optional, removes everything above at once). IAM & Admin → Settings → **Shut down**. Google deletes it after 30 days; you can restore it within that window.
- [ ] **8. Clean up content.** Delete the test line or the whole Doc, and stop sharing it if you shared it with mentors. Delete the test draft and any "Weekly Product Pulse" drafts from Gmail.

### Check that access is really gone

After step 1 (or step 4), this should print `invalid_grant` or `invalid_client`. Run it before deleting the `.env` lines:

```bash
node --env-file=.env -e 'fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,refresh_token:process.env.GOOGLE_REFRESH_TOKEN,grant_type:"refresh_token"})}).then(r=>r.json()).then(d=>console.log(d.access_token?"STILL ACTIVE: revoke again":d.error))'
```

---

## Turning it back on later

1. Re-enable the two APIs (or restore the project within 30 days).
2. Create a new Desktop OAuth client and put its ID and secret in `.env`.
3. Put a Doc URL in `GOOGLE_DOC_ID`.
4. Run `npm run google:auth`, open `http://127.0.0.1:53682/start`, and approve.
5. Copy the four values to Vercel if production should write to Google too.

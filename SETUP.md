# Haseeb's Digital Library (MDCAT BLAZE) — Setup & Deployment Guide

**Tagline:** Ignite Your Potential  
**Creator:** Muhammad Haseeb  
**Contact Administrator:** `www.haseebharaj2009@gmail.com`

---

## 1. Firebase Configuration
The application uses the provisioned Firebase Web configuration in `firebase-applet-config.json`:
- **Project ID:** `prefab-cortex-891ww`
- **Firestore Database ID:** `ai-studio-74ecbb71-0bbc-4ccd-bdbb-b03935ca3241`
- **Storage Bucket:** `prefab-cortex-891ww.firebasestorage.app`

### Enable Authentication Providers
1. Open the [Firebase Console](https://console.firebase.google.com/) and select project `prefab-cortex-891ww`.
2. Navigate to **Authentication → Sign-in method**.
3. Enable **Email/Password** (required for student email registration, login, and password resets).
4. Keep **Google** enabled if you want students to have one-click Google sign-in.
5. Under **Authentication → Settings → Authorized domains**, add your deployed Netlify URL (e.g., `your-site.netlify.app`).

---

## 2. Firestore & Storage Security Rules
Both `firestore.rules` and `storage.rules` are included in the repository root.

### Deploy Firestore Rules
`firestore.rules` enforces:
- Role-based access control (`student` vs `admin`) verified via Firestore (`users/{uid}.role` or `admins/{uid}`) or verified owner email.
- Students cannot self-promote to `admin`.
- Students can only read their own `/users/{uid}` profile and `/activity` records.
- Only verified admins can create, edit, or delete books, categories, and announcements.

To redeploy manually via Firebase CLI:
```bash
firebase deploy --only firestore:rules
```

### Deploy Storage Rules & CORS
1. In Firebase Console, ensure **Storage** is initialized.
2. Deploy `storage.rules` (enforces admin-only uploads, PDF-only up to 100 MB, and JPG/PNG/WebP cover images up to 5 MB):
```bash
firebase deploy --only storage
```
3. Configure CORS on your Storage bucket so mobile and desktop browsers can render PDFs directly in the in-app PDF.js viewer:
```json
[
  {
    "origin": ["*"],
    "method": ["GET", "HEAD"],
    "maxAgeSeconds": 3600
  }
]
```
Apply with:
```bash
gsutil cors set cors.json gs://prefab-cortex-891ww.firebasestorage.app
```

---

## 3. Administrator Setup Instructions
1. Register a standard user account through the website's **Register** form (or sign in with Google).
2. Open **Cloud Firestore** in the Firebase Console (select database `ai-studio-74ecbb71-0bbc-4ccd-bdbb-b03935ca3241`).
3. Open the `users` collection and select the user's document (`users/{uid}`).
4. Change the `role` field from `"student"` to `"admin"` and save.
5. Sign out and sign back in on the website—the **Admin Portal** navigation link will now appear.
6. Inside the Admin Dashboard, open the **Categories** tab and click **Seed Standard MDCAT Categories** to create Biology, Chemistry, Physics, English, Logical Reasoning, MDCAT Preparation, Past Papers, Practice Books, and Other Study Materials.

---

## 4. Deploying to Netlify (Netlify Drop & Git)
`netlify.toml`, `public/_redirects`, and `public/_headers` are already configured for single-page routing and PDF.js worker MIME types.

### Option A: Netlify Drop (Drag & Drop `dist/`)
1. Run `npm install` and `npm run build` locally (or use the pre-built `dist/` folder).
2. Open [Netlify Drop](https://app.netlify.com/drop).
3. Drag and drop the **`dist`** folder (not the whole source folder) onto the Netlify Drop page.
4. Copy your new Netlify URL (for example, `your-site-name.netlify.app`).
5. **Important (Required for Firebase Auth):** Open **Firebase Console → Authentication → Settings → Authorized domains**, click **Add domain**, and add `your-site-name.netlify.app`.

### Option B: Continuous Deployment via Git
1. Push this repository to GitHub/GitLab.
2. In Netlify Site Settings:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
3. Deploy the site and add your Netlify domain to **Firebase Console → Authentication → Settings → Authorized domains**.


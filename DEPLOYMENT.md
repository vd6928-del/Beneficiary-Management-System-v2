# Google Cloud Deployment Guide (GitHub Repository -> Cloud Run + Firebase)

This application runs purely on **Firebase Authentication** and **Firebase Cloud Firestore** — no SQL database, connection strings, or database secrets are required. It is configured for automated build and deployment from GitHub to **Google Cloud Run** using either **Cloud Run Continuous Deployment** (`Dockerfile`) or a **Google Cloud Build Trigger** (`cloudbuild.yaml`).

---

## Option 1: Direct GitHub Continuous Deployment in Cloud Run (Easiest)

1. Push this repository to GitHub (never commit `.env` files or private keys).
2. Open **Google Cloud Console -> Cloud Run -> Create Service**.
3. Select **Continuously deploy from a repository (source or function)** and click **Set up with Cloud Build**.
4. Connect your GitHub account, select your repository and branch (e.g. `main`).
5. Under **Build Configuration**, select **Dockerfile** (source location: `/Dockerfile`).
6. Set **Region** (e.g. `asia-southeast1`) and **Container port** to `8080`.
7. Under **Variables & Secrets**, ensure `NODE_ENV=production` (no database secrets needed; Firebase client config is loaded from `firebase-applet-config.json` or optional `VITE_FIREBASE_*` build args).
8. Click **Create** to build and deploy.

---

## Option 2: Automated Cloud Build Trigger (`cloudbuild.yaml`)

1. Enable required APIs in your GCP project:
   ```bash
   gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
   ```
2. Create an Artifact Registry Docker repository (if not already present):
   ```bash
   gcloud artifacts repositories create cloud-run-source-deploy \
     --repository-format=docker \
     --location=asia-southeast1
   ```
3. Grant the Cloud Build service account permission to deploy to Cloud Run (`roles/run.admin`, `roles/iam.serviceAccountUser`, `roles/artifactregistry.writer`).
4. In **Google Cloud Console -> Cloud Build -> Triggers -> Create Trigger**:
   - Connect your GitHub repository and branch (e.g. `^main$`).
   - Select **Cloud Build configuration file (yaml or json)** -> `cloudbuild.yaml`.
   - Set Substitution Variables:
     - `_REGION`: `asia-southeast1`
     - `_SERVICE_NAME`: `cra-beneficiary-portal`
     - `_AR_REPO`: `cloud-run-source-deploy`

---

## Post-Deploy Checklist

1. **Firebase Authorized Domains**: Add your deployed `https://<service>-<hash>.a.run.app` (and custom domain, if any) in **Firebase Console -> Authentication -> Settings -> Authorized domains** so Google Sign-In works.
2. **Firestore Security Rules**: Keep `firestore.rules` deployed in your Firebase project (`firebase deploy --only firestore:rules` if deploying externally).
3. **Health Check**: Verify deployment health at `https://<your-cloud-run-url>/api/health` (returns `{"status":"ok","backend":"firebase-firestore"}`).

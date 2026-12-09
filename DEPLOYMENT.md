# Google Cloud Deployment Guide (Cloud Run + Cloud SQL PostgreSQL + Cloud Storage)

This application runs with **Google Cloud SQL PostgreSQL (`pg`)**, **Google Cloud Storage** (private bucket for beneficiary documents), and **Firebase Authentication** (`firebase-admin` token verification on the Express backend), with `dist/server.cjs` built via Vite + `esbuild`.

---

## 1. Prerequisites in GCP (`sustainableagriculture`)

1. **Cloud SQL PostgreSQL Instance**: `sustainableagriculture-2-instance` in `asia-southeast1` (`--add-cloudsql-instances=sustainableagriculture:asia-southeast1:sustainableagriculture-2-instance`).
2. **Private Cloud Storage Bucket**: Create a private bucket with **Uniform bucket-level access** enabled and **Public access prevention** enforced:
   ```bash
   gcloud storage buckets create gs://<your-private-beneficiary-docs-bucket> \
     --location=asia-southeast1 \
     --uniform-bucket-level-access \
     --public-access-prevention
   ```
3. **Cloud Run Service Account IAM Permissions**:
   Grant your Cloud Run runtime service account:
   - `roles/cloudsql.client` (connect to Cloud SQL Unix socket)
   - `roles/storage.objectAdmin` scoped to the private document bucket
   - `roles/secretmanager.secretAccessor` (if injecting `SQL_PASSWORD` from Secret Manager)

---

## 2. Required Cloud Run Runtime Environment Variables & Secrets

Never hardcode secrets in `Dockerfile` or source files. Configure these on the Cloud Run service:

- `NODE_ENV`: `production`
- `SQL_HOST`: `/cloudsql/sustainableagriculture:asia-southeast1:sustainableagriculture-2-instance`
- `SQL_DB_NAME`: Your database name
- `SQL_USER`: Application PostgreSQL user
- `SQL_PASSWORD`: Mount from **Google Secret Manager**
- `GCS_BUCKET_NAME`: Your private Cloud Storage bucket name (e.g. `sustainableagriculture-beneficiary-docs`)

On startup, `initDatabase()` automatically ensures `users`, `role_invitations`, `beneficiaries`, and `beneficiary_documents` tables and indexes exist using `CREATE ... IF NOT EXISTS` without touching existing records.

---

## 3. Deploy with Cloud Build (`cloudbuild.yaml`) or Cloud Run Source Deploy

1. Enable required APIs:
   ```bash
   gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com sqladmin.googleapis.com storage.googleapis.com
   ```
2. Create Artifact Registry Docker repository (if not already present):
   ```bash
   gcloud artifacts repositories create cloud-run-source-deploy \
     --repository-format=docker \
     --location=asia-southeast1
   ```
3. Build & push using `cloudbuild.yaml` (or attach the GitHub repo directly in Cloud Run -> Dockerfile -> Port `8080`).

---

## 4. Post-Deploy Verification

1. **Firebase Authorized Domains**: Add your deployed `https://<service>-<hash>.a.run.app` domain in **Firebase Console -> Authentication -> Settings -> Authorized domains**.
2. **Health Check**: Check `https://<your-cloud-run-url>/api/health` (returns JSON with `"backend":"cloudsql-postgres-gcs"`).

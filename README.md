# 📂 Fabric Open Mirroring for Files

A production-ready Rayfin Fabric app for uploading Excel and CSV files to
Microsoft Fabric. The app archives each original file in a Lakehouse and
publishes every worksheet to an Open Mirroring LandingZone as a separate table.

> **Excel and CSV upload · Lakehouse archive · Open Mirroring LandingZone · Delegated OneLake access · Replication monitoring**

---

## 📋 Table of Contents

- [🎯 Overview](#-overview)
- [📐 Architecture](#-architecture)
- [🚀 Prerequisites](#-prerequisites)
- [📝 Step-by-Step Setup Guide](#-step-by-step-setup-guide)
  - [Step 1: Clone and Install](#step-1-clone-and-install)
  - [Step 2: Create Local Configuration](#step-2-create-local-configuration)
  - [Step 3: Configure the Entra App Registration](#step-3-configure-the-entra-app-registration)
  - [Step 4: Confirm Fabric Permissions](#step-4-confirm-fabric-permissions)
  - [Step 5: Run Locally](#step-5-run-locally)
  - [Step 6: Deploy with Rayfin](#step-6-deploy-with-rayfin)
  - [Step 7: Connect OneLake](#step-7-connect-onelake)
  - [Step 8: Upload and Mirror a File](#step-8-upload-and-mirror-a-file)
- [📁 Open Mirroring File Layout](#-open-mirroring-file-layout)
- [🔄 Row Marker Behavior](#-row-marker-behavior)
- [🗂️ Repository Structure](#️-repository-structure)
- [❓ Troubleshooting](#-troubleshooting)
- [🔐 Publishing Without Credentials](#-publishing-without-credentials)
- [🛡️ Security Notes](#️-security-notes)
- [🤝 Contributing](#-contributing)

---

## 🎯 Overview

This solution turns spreadsheet uploads into Open Mirroring tables without
requiring a server-side client secret. Fabric authenticates the app session,
and MSAL obtains a delegated Azure Storage token for the current user.

| Component | Purpose |
| --- | --- |
| **Rayfin Fabric App** | Hosts the React UI inside the Fabric portal |
| **Fabric SSO** | Authenticates the application session |
| **MSAL + popup relay** | Obtains delegated OneLake authorization from an embedded app |
| **Workbook parser** | Reads `.xlsx`, `.xls`, and `.csv` files in the browser |
| **Lakehouse archive** | Preserves the original uploaded file |
| **Open Mirroring publisher** | Writes metadata and sequential data files to the LandingZone |
| **Monitoring reader** | Displays table replication state from `tables.json` |

### Key Capabilities

| Capability | Behavior |
| --- | --- |
| Supported uploads | Excel `.xlsx`, legacy Excel `.xls`, and `.csv` |
| Worksheet handling | Preview and publish selected worksheets independently |
| Table naming | Normalizes names to Fabric-compatible identifiers |
| Upsert support | Uses selected key columns and row marker `4` |
| Append-only support | Uses row marker `0` when no keys are selected |
| Credential model | Delegated user access; no client secret |
| Replication visibility | Reads Open Mirroring monitoring status |

### Target Fabric Resources

| Resource | ID |
| --- | --- |
| Workspace | Set with `VITE_TARGET_WORKSPACE_ID` |
| Mirrored database | Set with `VITE_MIRRORED_DATABASE_ID` |
| Lakehouse | Set with `VITE_LAKEHOUSE_ID` |

These IDs identify Fabric resources; they are not passwords or credentials.
Replace them in your local environment file when deploying to another
workspace.

---

## 📐 Architecture

```text
┌──────────────────────────── Microsoft Fabric Portal ────────────────────────────┐
│                                                                                │
│  ┌─────────────────────── Rayfin Fabric App ────────────────────────────────┐   │
│  │                                                                          │   │
│  │  File Upload ──▶ Workbook Preview ──▶ Schema, Table and Key Selection    │   │
│  │       │                                      │                           │   │
│  │       │                                      ▼                           │   │
│  │       │                         Open Mirroring CSV Generator              │   │
│  │       │                                      │                           │   │
│  └───────┼──────────────────────────────────────┼───────────────────────────┘   │
│          │                                      │                               │
└──────────┼──────────────────────────────────────┼───────────────────────────────┘
           │                                      │
           │ Fabric SSO + delegated               │ OneLake REST
           │ Azure Storage token                  │
           ▼                                      ▼
┌─────────────────────────┐          ┌─────────────────────────────────────────────┐
│ Microsoft Entra ID      │          │ OneLake                                     │
│                         │          │                                             │
│ SPA authorization code  │          │ ┌─────────────────┐  ┌───────────────────┐ │
│ flow with PKCE          │          │ │ Lakehouse       │  │ Mirrored Database │ │
└─────────────────────────┘          │ │ Original files  │  │ LandingZone       │ │
                                     │ └─────────────────┘  │ Monitoring        │ │
                                     │                      └───────────────────┘ │
                                     └─────────────────────────────────────────────┘
```

### Data Flow

1. **Authenticate** — Fabric SSO signs the user into the app.
2. **Authorize** — MSAL requests delegated Azure Storage access for OneLake.
3. **Parse** — The browser reads the workbook and previews its worksheets.
4. **Archive** — The original upload is written to the target Lakehouse.
5. **Transform** — Selected worksheets become delimited Open Mirroring data.
6. **Publish** — Metadata and sequential data files are written to LandingZone.
7. **Replicate** — Fabric Open Mirroring ingests the new files.
8. **Monitor** — The app reads `Files/Monitoring/tables.json`.

---

## 🚀 Prerequisites

| Requirement | Details |
| --- | --- |
| **Node.js and npm** | Node.js 24 is recommended for the Rayfin CLI; install dependencies, run tests, and build the Vite app |
| **Microsoft Fabric** | Workspace assigned to active Fabric capacity |
| **Workspace access** | Write access to the Lakehouse and mirrored database |
| **Entra app registration** | SPA registration in the same tenant |
| **Azure Storage permission** | Delegated `user_impersonation` scope |
| **Rayfin CLI access** | Required to deploy the Fabric app |
| **Browser** | Microsoft Edge or Google Chrome with popups enabled |

---

## 📝 Step-by-Step Setup Guide

Follow these steps in order to configure and deploy the application.

### Step 1: Clone and Install

```powershell
git clone https://github.com/nikunj11itdhm/Fabric-OpenMirroring-for-Files-Rayfin.git
Set-Location Fabric-OpenMirroring-for-Files
npm ci
```

### Step 2: Create Local Configuration

Copy the credential-free template:

```powershell
Copy-Item .env.example .env.development.local
Copy-Item .env.example .env.production.local
```

Set the following values in both mode-specific files:

```dotenv
VITE_FABRIC_ENTRA_CLIENT_ID=<entra-application-client-id>
VITE_FABRIC_ENTRA_TENANT_ID=<entra-directory-tenant-id>
VITE_TARGET_WORKSPACE_ID=<fabric-workspace-id>
VITE_MIRRORED_DATABASE_ID=<mirrored-database-item-id>
VITE_LAKEHOUSE_ID=<lakehouse-item-id>
```

Client IDs, tenant IDs, and Fabric item IDs are public identifiers. Do not put
a client secret, access token, refresh token, storage key, or connection string
in any `VITE_` variable because Vite values are included in the browser bundle.

Rayfin generates `.env.local` during deployment. Keep the application-specific
values in `.env.development.local` and `.env.production.local`; Vite uses these
mode-specific files alongside Rayfin's generated values. All `.env` variants
are ignored by Git except `.env.example`.

### Step 3: Configure the Entra App Registration

1. Open **Azure portal > Microsoft Entra ID > App registrations**.
2. Create or select the app registration used by the Fabric app.
3. Copy its **Application (client) ID** and **Directory (tenant) ID** into
   both mode-specific local environment files.
4. Open **Authentication** and add a **Single-page application** platform.
5. Add the local callback:

   ```text
   http://localhost:5173/auth-callback.html
   ```

6. After Fabric deployment, add the deployed callback:

   ```text
   https://<fabric-app-host>.webapp.fabricapps.net/auth-callback.html
   ```

7. Open **API permissions > Add a permission > APIs my organization uses**.
8. Select **Azure Storage**.
9. Add the delegated permission `user_impersonation`.
10. Grant tenant admin consent if required by tenant policy.

This is a browser-based SPA and uses authorization code flow with PKCE. It must
not use a client secret.

### Step 4: Confirm Fabric Permissions

The signed-in user must be able to access all three target resources:

1. Open the configured Fabric workspace.
2. Confirm the Lakehouse opens and the user can write under `Files`.
3. Confirm the mirrored database opens and Open Mirroring is configured.
4. Confirm the Fabric capacity is active.
5. Confirm the user has sufficient workspace or item permissions to write to
   both items.

The application uses the user's delegated OneLake token. It does not bypass
Fabric permissions.

### Step 5: Run Locally

```powershell
npm run dev
```

Open the Vite URL shown in the terminal. Fabric SSO only operates inside the
Fabric portal, so full end-to-end authentication should be tested after
deployment. Local development is primarily useful for UI and workbook parsing.

Run the available checks:

```powershell
npm test
npm run lint
npm run build
```

### Step 6: Deploy with Rayfin

Authenticate Rayfin:

```powershell
npx rayfin login
```

Deploy the app to the target workspace:

```powershell
npx rayfin up --workspace-id <fabric-workspace-id> -y
```

Check deployment status:

```powershell
npx rayfin up status
```

After the first deployment:

1. Copy the generated static hosting URL.
2. Add `<hosting-url>/auth-callback.html` to the Entra app registration's SPA
   redirect URIs.
3. Wait a few minutes for Entra configuration propagation.
4. Open the app from its Fabric workspace item.
5. Hard-refresh the page after redeployments when the browser has cached an
   older JavaScript bundle.

### Step 7: Connect OneLake

1. Open the app from the Fabric portal.
2. Select **Connect OneLake**.
3. In the relay window, select **Continue with Microsoft**.
4. Choose the same organizational account used in Fabric.
5. Complete MFA or consent when prompted.
6. Allow the authentication windows to close automatically.
7. Confirm the app shows that OneLake is connected for the session.

The app uses a same-origin popup relay because it runs inside a cross-origin
Fabric iframe. The relay transfers only the short-lived authorization response
back to MSAL; tokens remain in browser session memory/storage.

### Step 8: Upload and Mirror a File

1. Select an `.xlsx`, `.xls`, or `.csv` file.
2. Review the detected worksheets and preview rows.
3. Enable only the worksheets that should become mirrored tables.
4. Enter or confirm the schema and table name for each worksheet.
5. Select key columns when rows should be upserted.
6. Leave key columns empty for append-only inserts.
7. Select **Archive & Mirror**.
8. Wait for the archive and LandingZone uploads to finish.
9. Refresh replication status until Fabric reports a healthy state.

Table names are normalized to Fabric-compatible identifiers. Existing
`_metadata.json` key definitions are validated and are not silently replaced
with different keys.

---

## 📁 Open Mirroring File Layout

Original uploads are archived under:

```text
Lakehouse/Files/OpenMirroringUploads/<timestamp>-<filename>
```

Mirroring files are written under:

```text
MirroredDatabase/Files/LandingZone/<schema>.schema/<table>/
```

Each table directory contains:

- `_metadata.json` with the table key definition
- Sequential data files such as `00000000000000000001.csv`

Replication monitoring is read from:

```text
MirroredDatabase/Files/Monitoring/tables.json
```

## 🔄 Row Marker Behavior

The generated `__rowMarker__` column is always the final column:

| Configuration | Marker | Behavior |
| --- | ---: | --- |
| One or more key columns | `4` | Upsert |
| No key columns | `0` | Append-only insert |

---

## 🗂️ Repository Structure

```text
Fabric-OpenMirroring-for-Files/
├── auth-callback.html          # Entra authorization callback entry
├── popup-relay.html            # Embedded Fabric popup relay entry
├── rayfin/
│   ├── data/schema.ts          # Rayfin data schema placeholder
│   └── rayfin.yml              # Fabric deployment configuration
├── src/
│   ├── components/             # Shared React components
│   ├── config/fabric.ts        # Fabric resource configuration
│   ├── hooks/                  # Authentication context
│   ├── lib/
│   │   ├── workbook.ts         # Workbook parsing and CSV generation
│   │   └── popupRelayProtocol.ts
│   ├── pages/HomePage.tsx      # Upload and mirroring workflow
│   ├── services/
│   │   ├── oneLake.ts          # OneLake and Open Mirroring operations
│   │   └── storageAuth.ts      # Delegated Azure Storage authentication
│   ├── auth-callback.ts        # Callback response delivery
│   └── popup-relay.ts          # Cross-origin embedded sign-in relay
├── .env.example                # Credential-free configuration template
├── package.json                # Scripts and dependencies
└── vite.config.ts              # Multi-page Vite build
```

---

## ❓ Troubleshooting

### Redirect URI mismatch (`AADSTS50011`)

Add the exact callback URL shown in the error to the Entra app registration as
an SPA redirect URI. The path must include `/auth-callback.html`, and the
protocol, host, and path must match exactly.

### Popup blocked

Allow popups for both `app.fabric.microsoft.com` and the deployed
`webapp.fabricapps.net` host. Close old authentication windows before retrying.

### Sign-in window closes before authorization completes

Hard-refresh the Fabric app to load the latest relay bundle, reconnect OneLake,
and let all windows close automatically. Also confirm third-party cookie,
popup, and browser privacy policies are not blocking Microsoft sign-in.

### Consent is missing

Confirm the Entra app has the delegated Azure Storage `user_impersonation`
permission and that tenant admin consent has been granted when required.

### OneLake returns `401` or `403`

Reconnect OneLake and verify the signed-in user has access to the workspace,
Lakehouse, and mirrored database. A successful Entra login does not grant
Fabric item permissions automatically.

### Mirroring files upload but no table appears

Check:

1. The mirrored database is running.
2. `_metadata.json` contains the intended key columns.
3. Data file names are sequential 20-digit values.
4. `__rowMarker__` is the final column.
5. `Files/Monitoring/tables.json` for ingestion errors.

---

## 🔐 Publishing Without Credentials

Never commit environment files or deployment output:

```powershell
git status --short
git check-ignore -v .env.local .env.development.local .env.production.local rayfin/.env rayfin/.deployments.json
```

Scan staged files before committing:

```powershell
git diff --cached --name-only
git grep -n -I -E "(client[_-]?secret|api[_-]?key|refresh[_-]?token|connection[_-]?string|AccountKey|SharedAccessSignature)"
```

Use Git Credential Manager or GitHub CLI browser authentication for pushes.
Never paste a personal access token into the repository, source files, command
history, or `.env.example`.

---

## 🛡️ Security Notes

- No client secret is required or used.
- OneLake access is delegated to the signed-in user.
- Tokens are not committed to source control.
- Tenant, workspace, client, Lakehouse, and mirrored database IDs belong only
  in ignored local environment files, not in tracked source or documentation.
- `.env`, `.env.*`, Rayfin runtime environments, and deployment metadata are
  excluded by `.gitignore`.
- If a secret has ever been exposed, revoke or rotate it even if it was later
  removed from a file.

---

## 🤝 Contributing

1. Fork or clone the repository.
2. Create a feature branch from `main`.
3. Keep credentials and local environment files out of Git.
4. Run `npm test`, `npm run lint`, and `npm run build`.
5. Commit focused changes with a clear message.
6. Open a pull request describing the behavior and validation performed.

# Google Drive publishing

The existing React portfolio remains the public site. Its Express API inventories Drive metadata, stores approvals in SQLite, and serves only items explicitly approved by an administrator. The service never downloads the video collection during sync.

## Connect the existing KAVYA folder

Use the existing folder as the monitored root. The current inventory snapshot is:

```text
KAVYA/
├── Certificates/
│   ├── 2025/
│   └── 2026/
├── Work/
│   └── video work/
└── scripts/
```

This is not a required or complete tree. The service discovers nested folders and files dynamically; do not move files into a new `Published` or `Drafts` layout. Copy the **KAVYA folder ID** from Drive into `PORTFOLIO_DRIVE_ROOT_ID`. No Drive ID is hardcoded in the application.

## Google Cloud and service account

1. Create or select a Google Cloud project and enable the Google Drive API.
2. Create a service account and a key. Keep the key on the server; never add it to `VITE_` variables or commit it.
3. Share the KAVYA root folder with the service account email as **Viewer**. Limit that service account to this folder; do not share unrelated private Drive folders with it.
4. Copy `.env.example` to `.env` and fill in the values below. The API uses the read-only Drive scope.

```dotenv
PORT=3001
HOST=127.0.0.1
PORTFOLIO_DRIVE_ROOT_ID=your_existing_kavya_folder_id
PORTFOLIO_SYNC_MS=300000
DATABASE_PATH=./data/portfolio.sqlite
SQLITE_BACKUP_DIR=./data/backups
TRUST_PROXY=loopback
GOOGLE_SERVICE_ACCOUNT_EMAIL=portfolio-reader@your-project.iam.gserviceaccount.com
GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
ADMIN_USERNAME=your_admin_name
ADMIN_PASSWORD=use-a-long-unique-password
ADMIN_SESSION_SECRET=use-at-least-32-random-characters
```

Generate a session secret with `openssl rand -base64 48`. Put a newly created service-account key only in the private `.env`; never paste real credentials into `.env.example`. The server turns escaped `\n` sequences in the private-key variable into newlines. The `.env` file, database, credential directory, and SQLite WAL files are ignored by Git.

Start the API with `npm run dev:server` locally or `npm run start:server` in deployment. Check `GET /api/health`; it reports whether Drive is configured and the last successful sync/error. If Drive credentials are absent, public APIs return no dynamic content and the existing static portfolio remains available.

## Admin dashboard and approvals

Open `/admin` on the same site origin and sign in with `ADMIN_USERNAME` and `ADMIN_PASSWORD`. There is no public registration page. Sessions expire after eight hours and are cleared when the server restarts; sign in again after a restart.

Every discovered file starts as **pending**. Filename, folder name, and file type never publish content automatically. In the dashboard an administrator can preview supported files, edit display details, manually assign a category/order, select an already published raster cover, then approve, reject, unpublish, or resubmit an item. A published item's display metadata is also withdrawn for review if changed.

- Only approved files with a manually entered title and category can appear as work items.
- Rejected and unpublished items remain private. Resubmitting returns them to pending.
- A changed published Drive file returns to pending. A deleted, inaccessible, or moved-outside-root item becomes unpublished.
- Certificates and other personal documents start pending and remain private unless an administrator approves them.
- Shortcuts require the target to be inventoried inside the monitored tree and published first. Targets outside that tree cannot be delivered.
- `profile.json` is read only when an administrator approves it. It can set `email`, `linkedin`, `instagram`, and `resume` (a monitored Drive file ID). A resume is served from Drive only after both the profile and the PDF resume file are approved. Do not publish an unredacted resume containing private contact details.
- Approval history and file metadata persist in SQLite. A Drive sync failure preserves approval state and hides dynamic public API output until a successful sync.

No `project.json` or folder manifest is required. Per-file display details are stored in the private SQLite database, not in Drive.

## Synchronization

The first successful sync validates the root and recursively lists file metadata with pagination. It records file ID, name, MIME type, parent, relative path, size, Drive modified time/version, first discovery, last sync, publishing state, approval data, and review reason. It does not download content.

Scheduled sync runs every five minutes by default; `PORTFOLIO_SYNC_MS` can change this (minimum one minute). An authenticated administrator can also choose **Sync Drive**. The service stores a Google Drive Changes API cursor in SQLite and skips recursive listings when there are no changes. When changes are reported, it performs a full metadata reconciliation so moved/deleted files and nested folder renames are handled consistently. If the cursor API is unavailable or stale, it falls back to a full scan. A failed scan does not replace the inventory or advance the cursor.

## Supported delivery

- **Images:** JPEG, PNG, WebP, GIF, and AVIF. The server proxies Drive's credentialed thumbnail when available, without exposing its temporary URL. If Drive has no usable thumbnail, it streams the approved original (up to 40 MiB). Images in the work section use lazy loading.
- **PDF:** inline preview and approved public delivery through `/api/assets/:id`.
- **Google Docs:** exported as PDF through the API; no editor URL is exposed.
- **DOCX:** delivered as an attachment.
- **Video:** MP4, WebM, QuickTime, and Ogg files stream from Drive through the API. The proxy forwards a single HTTP byte range and does not buffer or store the full video. Admin preview requests metadata first. Each video is limited to 12 GiB.

No object store or CDN is configured, so there is no new external storage service or CDN charge. Video bytes are served from the existing Drive account through this server; Google API quotas and the deployment host's normal network limits still apply. Approved image originals may be larger than their thumbnail fallback; this implementation does not create or persist transformed derivatives.

## Deployment

- Use Node.js 22.13 or newer (`node:sqlite` is used by the API).
- Serve the existing Vite build and route `/api/*` to the Express process on the same origin. Configure the host's SPA fallback so `/admin` loads the existing app entry point.
- For a same-machine reverse proxy, bind the API to `127.0.0.1`, set `TRUST_PROXY=loopback`, and expose only the proxy's ports 80 and 443. If a managed host requires a public process bind, set `HOST=0.0.0.0` and `TRUST_PROXY` to the exact trusted proxy hop count/address; never trust forwarded headers from arbitrary clients.
- Terminate HTTPS at the production host/reverse proxy. Production admin cookies are `Secure`, `HttpOnly`, `SameSite=Strict`; the API also checks the request origin and CSRF token on mutations.
- Mount a persistent writable volume at the path used by `DATABASE_PATH`. Keep the SQLite file on one API instance; this implementation is a single-server SQLite setup, not a horizontally shared database.
- Run `npm run backup:sqlite` daily. Keep the snapshots on persistent storage and enable provider-level or off-site backups so a VM loss does not take the snapshots with it.
- The backup command verifies each snapshot and keeps the newest seven local copies. For a Linux VM, schedule it with cron, for example: `0 2 * * * cd /opt/kavya && npm run backup:sqlite`. A local copy is not an off-site backup; enable the host's volume backups or copy snapshots to separate storage.
- Keep `.env` and the database outside the public web root. Set a strong unique admin password and a random session secret. Rotate the service-account key if it is exposed.

## Troubleshooting

- **Drive not configured:** check all three Drive values and ensure the root ID is the KAVYA folder, not its parent.
- **Permission/sync error:** confirm the service-account email has Viewer access to KAVYA and the Drive API is enabled. Check `GET /api/health` and the authenticated dashboard's sync status.
- **Private item missing:** new files are pending. Approve it in `/admin`; for work items, set a title and category first. A selected cover image must also be published.
- **Published item disappeared:** a successful sync may have detected a modification, move, deletion, or access loss. Review its status and reason in `/admin`.
- **Image preview unavailable:** Drive may not have generated a thumbnail. The server falls back to the approved original if it is within the image size limit.
- **Video seek fails:** confirm the deployment proxy forwards the `Range` request and the `206` response headers/body. The video remains private unless approved.
- **Admin cookie is not kept:** production must use HTTPS, and the browser must open the admin page and API on the same origin.

Drive API references: [Changes API](https://developers.google.com/workspace/drive/api/guides/manage-changes), [file thumbnails](https://developers.google.com/workspace/drive/api/guides/file-metadata).

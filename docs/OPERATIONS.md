# Operations

## Environments

|               | Local              | Staging                                             | Production                                       |
| ------------- | ------------------ | --------------------------------------------------- | ------------------------------------------------ |
| App           | `pnpm dev`         | Fly.io app from `fly.staging.toml`, stops when idle | Fly.io app from `fly.production.toml`, always on |
| Database      | Docker, port 5643  | Its own Neon project                                | Its own Neon project                             |
| Mail          | Mailpit, port 5645 | SMTP provider                                       | SMTP provider                                    |
| Error reports | Off                | `environment: staging`                              | `environment: production`                        |

Both hosted environments run the same revision, built from the same Dockerfile. Everything that differs is read when the server starts.

## Settings

Secrets of the app, set with `fly secrets set`:

| Name            | Value                                                                                           |
| --------------- | ----------------------------------------------------------------------------------------------- |
| `APP_URL`       | Public address, with `https://`                                                                 |
| `DATABASE_URL`  | Role `linewright_app`. Use the **direct** address: `LISTEN` does not work through Neon's pooler |
| `AUTH_SECRET`   | `openssl rand -base64 32`, different per environment                                            |
| `SMTP_URL`      | Address of the mail provider, with its key                                                      |
| `MAIL_FROM`     | A sender on a verified domain                                                                   |
| `CONTACT_EMAIL` | Shown in the privacy policy and terms                                                           |
| `SENTRY_DSN`    | Optional. Empty turns error reports off                                                         |

Settings of the GitHub environments `staging` and `production`: secrets `DATABASE_OWNER_URL`, `DATABASE_APP_PASSWORD`, `FLY_API_TOKEN`; variable `APP_URL`. The environment `backup` has the secret `DATABASE_OWNER_URL` of production. Repository variables: `DEPLOY` (`on` starts deploys and backups) and `BACKUP_PUBLIC_KEY`.

The app never receives the owner's database address. Only migrations and backups use it.

## First-time setup

Every step with a password, key or payment card is done by the owner. Values go from the owner's computer straight to the service, never into the repository.

1. **Databases.** In Neon, create two projects in Singapore with PostgreSQL 18, one for staging and one for production. Copy the **direct** address of each (without `-pooler`).
2. **Mail.** In Resend, add a sending subdomain and set the DNS records it shows. They belong to that subdomain only, so the main domain is not affected. Create one key per environment.
3. **Error reports.** In Sentry, create one Next.js project and copy its DSN.
4. **Apps.** The names must match `fly.staging.toml` and `fly.production.toml`:

   ```bash
   fly apps create linewright-staging
   fly apps create linewright
   ```

5. **Settings of the app.** One file per environment outside the repository, with the lines from the table above, then:

   ```bash
   fly secrets import --stage --app linewright < production.env
   ```

6. **Address.** `fly certs add <address> --app linewright` prints the DNS record that the subdomain needs.
7. **Backup key.** `age-keygen -o linewright-backup.key` prints the public key for `BACKUP_PUBLIC_KEY`.
8. **GitHub.** Create the environments `staging`, `production` (with the owner as required reviewer) and `backup`, and fill in the secrets and variables listed above. `fly tokens create deploy --app <app>` makes a token that can reach only that app.
9. Set the repository variable `DEPLOY` to `on` and push to `main`.

## Deploying

A push to `main` runs CI. If it passes, the release goes to staging: migrate, deploy, then `scripts/smoke.ts` waits for the new revision and checks it from outside. Production follows with the same steps after the owner approves it in GitHub.

Migrations run before the new version starts, so they must work with the version that is still running: add first, remove in a later release.

**Going back:** `fly releases --image` lists earlier images, `fly deploy --image <image> --config fly.production.toml` starts one. The database is not rolled back, which is the other reason for the rule above.

## Health

- `/api/health` answers while the process works. The host restarts the machine if it does not. It does not ask the database, because restarting the app does not repair a database.
- `/api/ready` also asks the database and names the running revision.

## Backups

Every night a workflow dumps production from one consistent snapshot, restores the dump into an empty PostgreSQL, compares the content of every table with the source, encrypts it with [age](https://github.com/FiloSottile/age) and keeps it for 14 days. A dump that does not restore fails the run, and GitHub sends a mail.

The private key exists only on the owner's computer. Without it the backups cannot be read, by anyone. Keep a second copy of it.

GitHub pauses scheduled workflows of a public repository after 60 days without activity in it, and says so by mail. Press "Enable workflow" then.

### Restoring

1. Download `backup.tar.gz.age` from the run in GitHub Actions.
2. `age --decrypt --identity key.txt backup.tar.gz.age | tar -xz`
3. Create an empty database and restore into it. The script refuses a database that has tables.

   ```bash
   DATABASE_OWNER_URL=… node scripts/restore.ts copy
   ```

4. Give the app role its password: `DATABASE_OWNER_URL=… DATABASE_APP_PASSWORD=… pnpm db:migrate`
5. Point `DATABASE_URL` of the app at the new database.

Up to a day of scans can be missing. Stations agree with the restored server on the next number by themselves and send what they still hold, but not what was already answered. Units whose last scans are missing have to be scanned again.

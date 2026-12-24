# Operations

## Environments

|               | Local              | Staging                             | Production                  |
| ------------- | ------------------ | ----------------------------------- | --------------------------- |
| App           | `pnpm dev`         | Vercel project `linewright-staging` | Vercel project `linewright` |
| Database      | Docker, port 5643  | Its own Neon project                | Its own Neon project        |
| Mail          | Mailpit, port 5645 | SMTP provider                       | SMTP provider               |
| Error reports | Off                | `environment: staging`              | `environment: production`   |

Both hosted environments run the same revision. Everything that differs is read when the server starts. The Docker image is the way to run Linewright on a server of one's own; CI builds it on every push.

## Settings

Set in each Vercel project, for its environment "Production", by `scripts/connect.ts`:

| Name            | Value                                                                                           |
| --------------- | ----------------------------------------------------------------------------------------------- |
| `APP_URL`       | Public address, with `https://`                                                                 |
| `DATABASE_URL`  | Role `linewright_app`. Use the **direct** address: `LISTEN` does not work through Neon's pooler |
| `AUTH_SECRET`   | `openssl rand -base64 32`, different per environment                                            |
| `SMTP_URL`      | Address of the mail provider, with its key                                                      |
| `MAIL_FROM`     | A sender on a verified domain                                                                   |
| `CONTACT_EMAIL` | Shown in the privacy policy and terms                                                           |
| `SENTRY_DSN`    | Optional. Empty turns error reports off                                                         |
| `CRON_SECRET`   | `openssl rand -hex 24`. Vercel sends it with the daily call of `/api/housekeeping`              |

Settings without a secret, such as the length and the monthly number of live streams and the daily number of mails, are in [`release.yml`](../.github/workflows/release.yml).

Settings of the GitHub environments `staging` and `production`: secrets `DATABASE_OWNER_URL`, `DATABASE_APP_PASSWORD`, `VERCEL_TOKEN` and, for a locked site, `BASIC_AUTH`; variables `APP_URL`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`. The environment `backup` has the secret `DATABASE_OWNER_URL` of production. Repository variables: `DEPLOY` (`staging` deploys only staging, `on` deploys both and starts the backups) and `BACKUP_PUBLIC_KEY`.

The app never receives the owner's database address. Only migrations and backups use it.

### Locking a site

Staging and production are both locked, each with a login of its own. With the secret `BASIC_AUTH` the whole site asks for one shared name and password. The value is `name:password`, with at least 8 characters in the password. The command asks for it without showing it:

```bash
gh secret set BASIC_AUTH --env production
```

For the other site, use `--env staging`. It takes effect with the next release. To open the site, delete the secret and release again:

```bash
gh secret delete BASIC_AUTH --env production
```

Paired tablets and wall screens keep working, because they are checked by their own secret. `/api/health` and `/api/ready` stay open for monitoring.

## First-time setup

Every step with a password, key or payment card is done by the owner. Values go from the owner's computer straight to the service, never into the repository.

1. **Databases.** In Neon, create two projects in Singapore with PostgreSQL 18, one for staging and one for production. Copy the **direct** address of each (without `-pooler`).
2. **Mail.** In Resend, add a sending subdomain and set the DNS records it shows. They belong to that subdomain only, so the main domain is not affected. The free plan holds three domains and 100 mails a day per account, so Linewright shares the subdomain `mail` with another product and has a daily limit of its own. Create one key per environment, for sending only and for this domain only.
3. **Error reports.** In Sentry, create one Next.js project and copy its DSN.
4. **Apps.** Create one Vercel project per environment, with Node.js 24 and the function region Singapore:

   ```bash
   vercel project create linewright-staging
   vercel project create linewright
   ```

5. **Tokens.** Create one token per environment on the [token page of Vercel](https://vercel.com/account/settings/tokens). Under Scope, pick the team and then the project, not "All Projects", so that the token cannot reach the other projects of the account. `vercel tokens create` refuses a session that was started with `vercel login`. Note the day the token expires: releases fail from then on.
6. **Backup key.** `age-keygen -o linewright-backup.key` prints the public key. Keep the file outside the repository.
7. **Connect.** This asks for the addresses and keys from the steps above, makes the other secrets itself, and stores everything at Vercel and GitHub. What is secret is not shown while it is typed:

   ```bash
   node scripts/connect.ts staging
   node scripts/connect.ts production
   ```

   It also creates the GitHub environments. They accept only the branch `main`, and `production` waits for the owner's approval.

8. **Address.** Add the subdomain to the project `linewright` under Settings, Domains. It shows the DNS record that the subdomain needs, if any.
9. **Release.** Set the repository variable `DEPLOY` to `staging` and push to `main`. When staging was tested, connect production and set it to `on`.

## Deploying

A push to `main` runs CI. If it passes, the release goes to staging: migrate, deploy, then `scripts/smoke.ts` waits for the new revision and checks it from outside. Production follows with the same steps after the owner approves it in GitHub.

Migrations run before the new version starts, so they must work with the version that is still running: add first, remove in a later release.

**Going back:** `vercel rollback <deployment>` puts an earlier deployment back at the address at once; `vercel ls linewright` lists them. After a rollback, `vercel promote` is needed before new releases go live again. The database is not rolled back, which is the other reason for the rule above.

Deploy only through the workflow. The Vercel command on a computer uploads the whole folder, including files that Git ignores locally.

## Health

- `/api/health` answers while the process works. Docker restarts the container if it does not. It does not ask the database, because restarting the app does not repair a database.
- `/api/ready` also asks the database and names the running revision.

## The monthly allowance

Vercel's Hobby plan has one allowance for **all** projects of the account and can pause all of them when it is used up. The dashboard shows it under Usage. Live boards are the only part of Linewright that can use much of it, so their number is limited in `release.yml`. To stop one project without touching the others, use Settings, General, Pause Project.

Vercel keeps log lines for one hour on this plan. Errors are kept in Sentry.

## Backups

Every night a workflow dumps production from one consistent snapshot, restores the dump into an empty PostgreSQL, compares the content of every table with the source, encrypts it with [age](https://github.com/FiloSottile/age) and keeps it for 14 days. A dump that does not restore fails the run, and GitHub sends a mail.

The private key exists only on the owner's computer. Without it the backups cannot be read, by anyone. Keep a second copy of it.

GitHub pauses scheduled workflows of a public repository after 60 days without activity in it, and says so by mail. Press "Enable workflow" then.

### Restoring

1. Download `backup.tar.gz.age` from the run in GitHub Actions.
2. `age --decrypt --identity key.txt backup.tar.gz.age | tar -xz`, with age 1.3 or newer, because the key is a post-quantum one.
3. Create an empty database and restore into it. The script refuses a database that has tables.

   ```bash
   DATABASE_OWNER_URL=… node scripts/restore.ts copy
   ```

4. Give the app role its password: `DATABASE_OWNER_URL=… DATABASE_APP_PASSWORD=… pnpm db:migrate`
5. Point `DATABASE_URL` of the app at the new database.

Up to a day of scans can be missing. Stations agree with the restored server on the next number by themselves and send what they still hold, but not what was already answered. Units whose last scans are missing have to be scanned again.

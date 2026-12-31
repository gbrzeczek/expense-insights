# Deployment

The app runs on the home server (`debianhome`) with Docker Compose and is reachable **only inside
the tailnet**, under a normal Cloudflare-managed name with a real certificate:

```
phone (Tailscale app) ──tailnet──▶ debianhome 100.x.y.z:443
                                   └─ homelab-caddy (gbrzeczek/homelab, TLS via Cloudflare DNS-01)
                                      └─ expense-insights-api :8080 (via external network tailnet-proxy)
                                         └─ db (Postgres, named volume)
expenses.gbrzeczek.dev  ─ Cloudflare DNS, A record → 100.x.y.z, "DNS only" (grey cloud)
```

- [How a deploy works](#how-a-deploy-works) · [Production setup](#production-setup-once) ·
  [Deploying](#deploying) · [Secrets](#secrets-where-they-live) · [Backups](#backups) · [Restore](#restore) · [Disaster recovery](#disaster-recovery) ·
  [Monitoring and logs](#monitoring-and-logs) · [What the owner still has to do](#what-the-owner-still-has-to-do-on-the-server)
- The dev stack (`docker-compose.yml`) is described in `AGENTS.md`; this file covers production
  (`docker-compose.prod.yml`, `scripts/`, `systemd/`) and sign-in.

## Why Tailscale, and a Cloudflare name that isn't a tunnel

The data is bank history, so nothing is published to the internet:

- **The name resolves publicly but only routes inside the tailnet.** `expenses.gbrzeczek.dev` is a
  plain DNS record pointing at the server's Tailscale address (100.64.0.0/10, not routable on the
  internet). Anyone can look it up; only devices in the tailnet can connect.
- **Caddy listens only on the Tailscale address.** Not on the LAN, not on `0.0.0.0`. The home
  router forwards nothing.
- **A real certificate without an open port.** Let's Encrypt's DNS-01 challenge: Caddy creates a
  TXT record through the Cloudflare API, so the browser and the PWA see a normal trusted HTTPS
  site. Google sign-in works too; Google never connects to the server, it only redirects the
  phone's browser to `https://expenses.gbrzeczek.dev/api/auth/callback/google`.
- **Don't add this hostname to the existing Cloudflare Tunnel.** A tunnel route would make it
  public, and the proxied (orange-cloud) mode would send the traffic through Cloudflare. The
  tunnel already running for the other subdomain stays as it is; the two don't interact.
- The trade-off: everyone who uses the app needs the Tailscale app, and the server must be shared
  with them (see step 7).

Things to know: the hostname appears in public Certificate Transparency logs (it reveals that the
name exists, nothing more); any device in the tailnet can reach the login page (sign-in is still
needed; tighten with Tailscale ACLs if the tailnet grows).

## How a deploy works

Every merge to `main` that passes CI deploys itself: on a push to `main`, CI's last job (`release`)
calls `.github/workflows/deploy.yml` once every other job has passed. Pull requests, a fork's
included, never reach it (D36). The work is done by the shared workflows in
[gbrzeczek/homelab-actions](https://github.com/gbrzeczek/homelab-actions) (D40); its README has the
details:

1. **Image.** GitHub's runners build the app image and push it to the GitHub Container Registry,
   tagged with the commit (`ghcr.io/gbrzeczek/expense-insights:<sha>`). The package is private,
   whatever the repository's visibility (set separately per package).
2. **Tailscale.** The deploy job joins the tailnet for its duration as `tag:ci`, using GitHub's OIDC
   token, and logs in to the server as `deploy` through Tailscale SSH. This repository stores no
   deploy credentials.
3. **Settings.** Every variable and secret of the GitHub environment `production` (step 5) goes
   into a generated `.env`, so GitHub is where settings are edited and the server only holds the
   generated copy.
4. **On the server.** It pulls the image, makes a [backup](#backups), because the API runs
   migrations on start (if it fails, nothing changes), runs `hooks/pre-up`, moves
   `/opt/apps/expense-insights-prod/current/` to `previous/`, unpacks `deploy/` and the `.env` as the
   new `current/`, and runs `docker compose up --wait`. If the containers aren't healthy within 3
   minutes it starts `previous/` again and the job fails.

The shared Caddy TLS edge lives in `gbrzeczek/homelab` (`/opt/apps/homelab`); this stack's `api`
attaches to the external Docker network `tailnet-proxy` under the alias `expense-insights-api`.

The Compose project, and so the directory, is **`expense-insights-prod`**. Don't rename it: the
database volume is `expense-insights-prod_pgdata`, and another project name would start with an empty
database.

The server never builds anything and needs no access to GitHub.

## Production setup (once)

Server commands run as an admin user with `sudo`, unless they say `sudo -u deploy`. The app lives
in `/opt/apps/expense-insights-prod`, owned by the server's shared `deploy` user.

### 1. Server: packages, user, directories

```bash
sudo apt install curl
id deploy || sudo adduser --disabled-password --gecos '' deploy
sudo usermod -aG docker deploy
sudo install -d -o deploy -m 750 /opt/apps/expense-insights-prod
```

Docker Engine with the Compose plugin and Tailscale are assumed to be there already. Nothing
else has to be copied by hand: the first deploy brings the files along.

### 2. The Tailscale address, and binding to it at boot

```bash
tailscale ip -4                       # e.g. 100.101.102.103 → TAILSCALE_IP in gbrzeczek/homelab
```

Docker binds the published ports when the containers start. At boot Docker can start before
Tailscale has brought the address up, and then Caddy's ports fail to bind. Allow binding to an
address that isn't up yet:

```bash
echo 'net.ipv4.ip_nonlocal_bind = 1' | sudo tee /etc/sysctl.d/60-expense-insights.conf
sudo sysctl --system
```

Nothing else may listen on port 443 or 80 on all addresses (`0.0.0.0`); check with
`sudo ss -ltnp '( sport = :443 or sport = :80 )'`. `cloudflared` only connects outwards, so the
sheetsolver tunnel doesn't conflict.

### 3. DNS record and Cloudflare API token

In the Cloudflare dashboard for `gbrzeczek.dev`:

1. **DNS → Records → Add record:** type `A`, name `expenses`, IPv4 = the Tailscale address,
   **Proxy status: DNS only** (grey cloud). Proxied would not work: Cloudflare can't reach a
   tailnet address.
2. **My Profile → API Tokens → Create Token → Edit zone DNS** template: permission
   `Zone · DNS · Edit`, zone resources `Include · Specific zone · gbrzeczek.dev`. It can change DNS
   records of this one zone and nothing else. → secret `CLOUDFLARE_API_TOKEN` in `gbrzeczek/homelab`
   (Caddy lives there), not in this repository.

Some routers block DNS answers that point at private ranges ("DNS rebinding protection"). Phones
on the Tailscale app use Tailscale's resolver, so this usually doesn't matter; if the name doesn't
resolve on the home Wi-Fi, allow `gbrzeczek.dev` in the router or enable MagicDNS.

### 4. Google OAuth redirect URI

In the Google Cloud client (see [Google Cloud OAuth client](#google-cloud-oauth-client)), add
`https://expenses.gbrzeczek.dev/api/auth/callback/google` to **Authorized redirect URIs**. The
same client serves development and production.

### 5. GitHub: the `production` environment

Repository → **Settings → Environments → New environment** `production`. Under **Deployment
branches and tags**, choose *Selected branches* and add `main`, so only workflows on `main` can
read these values. Then add:

| Kind | Name | Value |
|---|---|---|
| Secret | `POSTGRES_PASSWORD` | `openssl rand -base64 32 \| tr -d '/+='`. Set once: the database keeps it |
| Secret | `GOOGLE_CLIENT_SECRET` | Google OAuth client |
| Secret | `HEALTH_PING_URL` | healthchecks.io ping URL (optional, see *Monitoring*) |
| Secret | `AUTH_OWNER_EMAIL` | Your Google address |
| Variable | `GOOGLE_CLIENT_ID` | Google OAuth client id (public) |
| Variable | `APP_HOST` | `expenses.gbrzeczek.dev` (used by `healthcheck.sh`) |

*(Caddy settings — `TAILSCALE_IP`, `ACME_EMAIL`, and `CLOUDFLARE_API_TOKEN` — live in `gbrzeczek/homelab`.)*

Every variable and secret in this environment ends up in the server's `.env`, except names starting
with `DEPLOY_`, `TS_`, `ACTIONS_` or `HOMELAB_`, so keep only what the app uses here. Variables are
printed in the job log, which anyone can read in a public repository; secrets are masked. So anything
personal or naming the tailnet is a secret, even when it isn't a credential. Values must be a single
line without a single quote (the job refuses them otherwise).

`.github/workflows/deploy.yml` passes the secrets on with `secrets: inherit`; without it the shared
workflow would see none of them. Deploy access itself (the tailnet policy that lets the shared
workflow in) is set up once for all apps: `docs/tailscale.md` in `gbrzeczek/homelab`.

### 6. First deploy, uptime timer, first backup

**Actions → Deploy → Run workflow** on `main` (or merge something). Then on the server:

```bash
sudo -u deploy docker compose -f /opt/apps/homelab/deploy/docker-compose.prod.yml logs caddy | grep -i certificate
curl -fsS https://expenses.gbrzeczek.dev/health                          # Healthy
sudo /opt/apps/expense-insights-prod/current/systemd/install.sh deploy        # uptime timer
systemctl list-timers 'expense-insights-*'                               # it must be listed
sudo docker exec homelab-backup homelab-backup run expense-insights-prod   # first backup now
sudo docker exec homelab-backup homelab-backup test expense-insights-prod  # and a restore test
```

The API migrates the database on start. The owner (`AUTH_OWNER_EMAIL`) signs in with Google and
invites the others from the app. Deploys don't install the timer; re-run
`install.sh` only if a deploy changes the units in `deploy/systemd/`.

### 7. Phones and invited people

- **You:** install Tailscale on the phone and sign in to your tailnet. Open
  `https://expenses.gbrzeczek.dev`, sign in with Google, then install the app (Android Chrome: menu
  → *Install app*; iPhone Safari: Share → *Add to Home Screen*).
- **Someone else:** invite their Google address in the app and, while the OAuth consent screen is
  in *Testing*, add it under *Test users*. Then either share the machine with them (Tailscale admin
  console → **Machines → debianhome → Share**; they accept with their own Tailscale account and
  see only this machine) or invite them to your tailnet. They install the Tailscale app and open the
  same address.

## Deploying

- **Normally:** merge to `main`. CI runs, then *Deploy*. While the API restarts, Caddy holds
  requests for up to 30 seconds instead of failing them.
- **Again, e.g. after changing a secret:** Actions → Deploy → *Run workflow* (deploys `main`).
- **Roll back:** a deploy that doesn't become healthy rolls itself back. To go back by hand, open an
  older successful *CI* run on `main` → *Re-run all jobs* (it tests and deploys that run's commit; a
  run from before D40 uses the retired deploy and fails), or on the server swap in the deploy before:

  ```bash
  sudo -iu deploy
  cd /opt/apps/expense-insights-prod && mv current x && mv previous current && mv x previous
  docker compose -p expense-insights-prod --project-directory current -f current/docker-compose.prod.yml up -d --wait
  ```

  No rollback, automatic or by hand, undoes database migrations. If the newer version migrated the
  schema and the older one can't run on it, restore the backup taken before the deploy (see
  *Restore*); the job log shows its ID.

## Secrets: where they live

| Where | What | Role |
|---|---|---|
| GitHub environment `production` | Everything in step 5 | Where you edit settings; write-only, can't be read back |
| Password manager | All of step 5 | The master copy, for rebuilding everything |
| Server, `/opt/apps/expense-insights-prod/current/.env` (mode 600; the deploy before in `previous/`) | Generated by each deploy | Runtime copy; overwritten on every deploy |

To change or rotate a value: change it where it was issued (Google, healthchecks.io),
update the password manager and the GitHub environment, then run *Deploy*. The exception is
`POSTGRES_PASSWORD`: the database keeps its own copy, so first run
`ALTER USER expense_insights PASSWORD '<new>'` in the db container
(`docker compose … exec db psql -U expense_insights`), then update GitHub and deploy.

Development doesn't use any of this: locally the Google client comes from `dotnet user-secrets`,
and CI builds and tests without secrets.

## Backups

The server's shared [homelab-backup](https://github.com/gbrzeczek/homelab/blob/main/backup/README.md)
service dumps the database nightly and before every deploy, and stores it encrypted in Cloudflare R2.
It finds the database through the `homelab.backup.postgres` label in `docker-compose.prod.yml`, so
this repository has no backup code or credentials (D41). It keeps about three months, restores the
newest backup into a throwaway database every 30 days, and alerts when either fails.

```bash
sudo docker exec homelab-backup homelab-backup status                      # last backup and restore test
sudo docker exec homelab-backup homelab-backup run expense-insights-prod   # back up now
sudo docker exec homelab-backup homelab-backup test expense-insights-prod  # restore test; production is untouched
```

What the dump contains: every table, including the Data Protection keys, so sessions survive a
restore. What it doesn't: the settings (they come from GitHub on every deploy, master copy in the
password manager) and Caddy's certificates (re-issued automatically).

## Restore

Back up the current state first (`run`, above). `list expense-insights-prod` shows the backup IDs;
without one, `export` takes the newest.

```bash
umask 077; mkdir restore && cd restore
sudo docker exec homelab-backup homelab-backup export expense-insights-prod <id> | tar -x
dc() { sudo docker compose -p expense-insights-prod "$@"; }
pg() { dc exec -T db "$@"; }
dc stop api
pg createdb -U expense_insights restored
pg pg_restore -U expense_insights -d restored --exit-on-error < db-postgres-expense_insights/expense_insights.dump
pg psql -U expense_insights -d postgres -c 'alter database expense_insights rename to expense_insights_old' \
  -c 'alter database restored rename to expense_insights'
dc start api
```

When everything works, delete `restore/` (it holds plaintext bank history) and drop
`expense_insights_old`.

## Disaster recovery

New or rebuilt server: steps 1 and 2 of the setup on the new machine, and Tailscale, Caddy and
`homelab-backup` from `gbrzeczek/homelab` (with the DNS record, if the address changed). Run *Deploy*;
it starts with an empty database. Then [restore](#restore) over it, skipping the backup of the current
state, and install the uptime timer (step 6).

## Monitoring and logs

- `/health` checks the API and its database connection. The `api` container's healthcheck requests it
  too (`dotnet ExpenseInsights.Api.dll healthcheck`, since the image has no shell or curl). `expense-insights-healthcheck.timer`
  requests `https://expenses.gbrzeczek.dev/health` every 5 minutes, through Caddy, so the
  certificate is checked too.
- Alerts come from a dead man's switch: create a free check at <https://healthchecks.io>
  (`expense-insights-health`: period 5 min, grace 10 min) and put its ping URL in
  `HEALTH_PING_URL`. `homelab-backup` has its own checks. If the server is off, the pings stop and healthchecks.io emails you. An external
  checker couldn't reach a tailnet-only address anyway, so the server reports out instead.
- Logs, in `/opt/apps/expense-insights-prod/current`: `docker compose -f docker-compose.prod.yml logs api` (JSON). Docker rotates them
  (`json-file`, 3 × 10 MB per container). Timer runs: `journalctl -u 'expense-insights-*'`.
- The homelab monitor (`gbrzeczek/homelab`, `https://monitor.gbrzeczek.dev`) shows the same logs
  under `~/logs`, and every request's status under `~/traffic` from Caddy's access log (query
  strings removed). A failed request that left no log line shows up there: a 400 the API
  answered on purpose (e.g. a rejected XSRF token, now also logged as a warning), a 502 from
  Caddy, or nothing at all when it never reached the server. The import page shows the status and
  problem code of any failure it has no words for.
- Memory limits: db 512 MB, api 1 GB. Locally the idle stack used about 160 MB
  (api 92, db 58, caddy 11) after importing the fake data.

## What the owner still has to do on the server

These can't be done from a development machine:

- [ ] Steps 1–7 above: server user and directories, DNS, Google redirect URI, the `production`
      environment, a first deploy, **the uptime timer**.
- [ ] Sign in from a phone **on mobile data** (Wi-Fi off, Tailscale on) and install the PWA.
- [ ] Check that the app isn't reachable off the tailnet: with Tailscale off on the phone,
      `https://expenses.gbrzeczek.dev` must not load. Also from the LAN:
      `curl -m 5 https://<server LAN IP>/` must fail to connect.
- [ ] Idle RAM: `docker stats --no-stream` an hour after a deploy; the three containers together
      must stay under 1 GB.
- [ ] Reboot the server once and check that the app comes back (`curl https://expenses.gbrzeczek.dev/health`).

## Sign-in configuration

The API reads these settings (user-secrets locally, environment variables in Docker; never commit
them):

| Setting | Env var | What |
|---|---|---|
| `Auth:OwnerEmail` | `Auth__OwnerEmail` | The owner's Google address. Seeded into the invitation allow-list at startup; it signs in as the owner. Without it nobody new can sign in. |
| `Auth:Google:ClientId` | `Auth__Google__ClientId` | OAuth client id from Google Cloud. |
| `Auth:Google:ClientSecret` | `Auth__Google__ClientSecret` | OAuth client secret. |

Without the Google settings the login page says Google sign-in isn't set up. In Development you
can still sign in with the dev login (the form under the Google button, or
`/api/auth/dev-login?email=<invited address>`); it exists only in Development.

### Google Cloud OAuth client

1. Open <https://console.cloud.google.com/>, create a project (e.g. `expense-insights`).
2. **APIs & Services → OAuth consent screen** (Google Auth Platform): user type **External**,
   app name `Wydatki`, your support email. Scopes: `openid`, `email`, `profile` (non-sensitive, so
   no verification is needed). While the app is in **Testing**, add every invited person under
   **Test users** (max 100), or publish the app; the app's own invitation list still decides who
   gets in.
3. **Clients → Create client → Web application**, name `expense-insights`.
   - **Authorized JavaScript origins:** none needed (the browser never calls Google directly).
   - **Authorized redirect URIs:**
     - `http://localhost:4200/api/auth/callback/google` (`npm start`, proxied to the API)
     - `http://localhost:5080/api/auth/callback/google` (API on its own)
     - `https://expenses.gbrzeczek.dev/api/auth/callback/google` (production)
4. Copy the client id and secret.

### Locally (user-secrets)

```bash
cd src/backend
dotnet user-secrets --project ExpenseInsights.Api set "Auth:OwnerEmail" "you@gmail.com"
dotnet user-secrets --project ExpenseInsights.Api set "Auth:Google:ClientId" "<id>.apps.googleusercontent.com"
dotnet user-secrets --project ExpenseInsights.Api set "Auth:Google:ClientSecret" "<secret>"
```

Sign in at `http://localhost:4200`. Google only accepts `http` redirect URIs for `localhost`, so
signing in from a phone on the LAN (`http://<computer-ip>:4200`) needs the production HTTPS setup;
use the dev login there.

### Docker / production

For the dev stack, put the three values in `deploy/.env` (git-ignored, see `.env.example`). In
production they come from the GitHub environment `production`, and the Deploy workflow writes them
to the server's `.env` (see *Production setup*, step 5). In production Caddy terminates TLS, and
`docker-compose.prod.yml` sets `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` so the API trusts its
`X-Forwarded-Proto` and builds an `https` redirect URI (the API port is reachable only from Caddy
and from the server's loopback). Outside Development the session and antiforgery cookies are
`Secure`, so the app must be served over HTTPS; Caddy redirects HTTP and sends HSTS.

### How sessions work

- The session is an HttpOnly, SameSite=Lax cookie (`.ExpenseInsights.Session`, 30 days sliding)
  holding only the internal user id and role. Google tokens are not stored.
- Data Protection keys (which encrypt the cookie) live in the `DataProtectionKeys` table, so
  sessions survive restarts and are included in database backups. Deleting that table signs
  everyone out.
- State-changing requests need the `X-XSRF-TOKEN` header matching the `XSRF-TOKEN` cookie; the
  Angular app does this automatically.

# CrackTheVibe production · Primary server

Use a fresh Ubuntu 24.04 server for nginx, the public Next.js site, the React app build, the API, PostgreSQL 16 and the report grader. Use a different Ubuntu 24.04 server for the [sandbox worker](production-worker.md). Run these steps yourself on the intended host. Commands with `sudo` use your SSH administrator account.

## 1. DNS, access and release bundle

Point both DNS records at the **primary server**. The worker needs only its SSH access and outbound HTTPS.

| Type | Host | Value |
| --- | --- | --- |
| A | `crackthevibe.io` | Primary server public IPv4 |
| A | `app.crackthevibe.io` | Primary server public IPv4 |

Use DNS-only routing during setup. Remove stale AAAA records if the server has no working public IPv6. In the cloud firewall allow TCP 80/443 to the primary and SSH only from your administration address. Use the worker's public egress IPv4 when allowlisting it below.

From the approved Windows checkout:

```powershell
git status --short
git rev-parse HEAD
$ctvArchive = Join-Path $env:TEMP 'crackthevibe-release.tar.gz'
git archive --format=tar.gz --output=$ctvArchive HEAD
scp $ctvArchive YOUR_SSH_USER@PRIMARY_IP:~/
```

The archive contains committed source. Set production secrets separately on the server. Use the same archive for the worker.

## 2. Install Node.js 22 and base packages

Run this section on both Ubuntu servers. It installs the current Node.js 22 binary from the official release channel and verifies its published checksum. [Node.js 22 releases](https://nodejs.org/en/download/archive/v22)

```bash
sudo apt update
sudo apt install -y ca-certificates curl git xz-utils openssl python3 ufw

(
  set -euo pipefail
  case "$(uname -m)" in
    x86_64) node_arch=x64 ;;
    aarch64) node_arch=arm64 ;;
    *) echo "Unsupported Node architecture"; exit 1 ;;
  esac
  node_tmp="$(mktemp -d)"
  trap 'rm -r -- "$node_tmp"' EXIT
  cd "$node_tmp"
  node_base=https://nodejs.org/dist/latest-v22.x
  curl -fsSLO "$node_base/SHASUMS256.txt"
  node_archive="$(awk -v tail="-linux-$node_arch.tar.xz" '$2 ~ /^node-v22\./ && substr($2,length($2)-length(tail)+1) == tail {print $2; exit}' SHASUMS256.txt)"
  test -n "$node_archive"
  curl -fsSLO "$node_base/$node_archive"
  awk -v name="$node_archive" '$2 == name' SHASUMS256.txt | sha256sum --check
  sudo tar -xJf "$node_archive" -C /usr/local --strip-components=1 --no-same-owner
)
node --version
npm --version
sudo /usr/local/bin/npm install --global pm2@6
pm2 --version
```

## 3. Primary packages and loopback PostgreSQL

Run on the primary only. Install PostgreSQL 16 and nginx. Keep your SSH session open and check that the SSH firewall rule matches your actual port before enabling UFW. [PostgreSQL TLS configuration](https://www.postgresql.org/docs/16/ssl-tcp.html)

```bash
sudo apt install -y postgresql-16 postgresql-client-16 nginx snapd dnsutils
sudo systemctl enable --now postgresql nginx
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status
pg_lsclusters
sudo -u postgres psql -X
```

In the `psql` prompt, run the following. Use your password manager to generate a new long **hexadecimal** database password and enter it when prompted. Hex keeps the password safe to copy into a connection URL without further encoding.

```sql
SET password_encryption = 'scram-sha-256';
CREATE ROLE crackthevibe LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
\password crackthevibe
CREATE DATABASE crackthevibe OWNER crackthevibe;
ALTER SYSTEM SET listen_addresses = '127.0.0.1';
\q
```

Issue a private database certificate for loopback. The separate HTTPS website certificate is configured later.

```bash
sudo install -d -m 0700 /root/crackthevibe-db-ca
sudo bash <<'EOF'
set -eu
umask 077
cd /root/crackthevibe-db-ca
openssl req -x509 -newkey rsa:3072 -noenc -sha256 -days 3650 -subj '/CN=CrackTheVibe PostgreSQL root' -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' -keyout root.key -out root.crt
openssl req -new -newkey rsa:2048 -noenc -sha256 -subj '/CN=localhost' -keyout server.key -out server.csr
cat > server.ext <<'EXT'
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=IP:127.0.0.1,DNS:localhost
EXT
openssl x509 -req -in server.csr -CA root.crt -CAkey root.key -CAcreateserial -days 365 -sha256 -extfile server.ext -out server.crt
install -m 0644 root.crt /etc/postgresql/16/main/crackthevibe-ca.crt
install -m 0644 server.crt /etc/postgresql/16/main/crackthevibe-server.crt
install -o postgres -g postgres -m 0600 server.key /etc/postgresql/16/main/crackthevibe-server.key
EOF
sudo -u postgres psql -X -v ON_ERROR_STOP=1 <<'SQL'
ALTER SYSTEM SET ssl = 'on';
ALTER SYSTEM SET ssl_cert_file = '/etc/postgresql/16/main/crackthevibe-server.crt';
ALTER SYSTEM SET ssl_key_file = '/etc/postgresql/16/main/crackthevibe-server.key';
SQL
sudoedit /etc/postgresql/16/main/pg_hba.conf
```

Insert these entries **above** existing loopback `host` rules. Keep the packaged `local` peer rule for the `postgres` administrator. [PostgreSQL HBA rules](https://www.postgresql.org/docs/16/auth-pg-hba-conf.html)

```text
hostnossl crackthevibe crackthevibe 127.0.0.1/32 reject
hostssl   crackthevibe crackthevibe 127.0.0.1/32 scram-sha-256
```

```bash
sudo systemctl restart postgresql@16-main
sudo ss -ltnp 'sport = :5432'
PGSSLMODE=verify-full PGSSLROOTCERT=/etc/postgresql/16/main/crackthevibe-ca.crt psql -X -h 127.0.0.1 -U crackthevibe -d crackthevibe -W -c '\conninfo'
```

The socket listing should show loopback only. Keep ports 5432, 3000 and 4000 closed in the cloud firewall. Renew the one-year DB leaf certificate before expiry. Preserve the root signing key in your protected backup.

## 4. Extract and configure the release

Use a dedicated non-root process account. Keep static files traversable by nginx and secrets in the restricted shared directory.

```bash
sudo adduser --system --group --home /srv/crackthevibe --shell /bin/bash ctv
sudo install -d -o ctv -g ctv -m 0755 /srv/crackthevibe /srv/crackthevibe/releases
sudo install -d -o ctv -g ctv -m 0700 /srv/crackthevibe/shared /srv/crackthevibe/backups
sudo install -o ctv -g ctv -m 0640 "$HOME/crackthevibe-release.tar.gz" /srv/crackthevibe/shared/release.tar.gz
sudo -iu ctv
cd /srv/crackthevibe
release="/srv/crackthevibe/releases/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir "$release"
tar -xzf shared/release.tar.gz -C "$release"
umask 077
if [ ! -f shared/.env.local ]; then
  openssl rand -hex 32 > shared/auth-secret
  install -m 0600 /dev/null shared/.env.local
fi
nano shared/.env.local
```

Fill in the primary environment file. Replace the database and grader placeholders via your editor. Leave the auth secret placeholder for the next command to fill from the generated file. Keep the auth secret stable between releases.

```dotenv
NODE_ENV=production
WEBSITE_URL=https://crackthevibe.io
APP_URL=https://app.crackthevibe.io
API_PORT=4000
AUTH_SECRET=REPLACE_WITH_GENERATED_SECRET
DATABASE_URL=postgresql://crackthevibe:REPLACE_WITH_DATABASE_PASSWORD@127.0.0.1:5432/crackthevibe?sslmode=verify-full&sslrootcert=/etc/postgresql/16/main/crackthevibe-ca.crt
GRADER_LLM_BASE_URL=REPLACE_WITH_HTTPS_CHAT_COMPLETIONS_BASE_URL
GRADER_LLM_API_KEY=REPLACE_WITH_REPORT_PROVIDER_KEY
GRADER_LLM_MODEL=REPLACE_WITH_REPORT_PROVIDER_MODEL
```

If the report provider is still pending, leave its settings empty and start the grader later. Remove the temporary generator output after putting the secret into the env file. Keep env values out of shell history and PM2 commands. The worker never receives this file.

```bash
if [ -f shared/auth-secret ]; then
  python3 - <<'PY'
from pathlib import Path
env = Path("shared/.env.local")
marker = "AUTH_SECRET=REPLACE_WITH_GENERATED_SECRET"
content = env.read_text()
if content.count(marker) != 1:
    raise SystemExit("Expected one new auth secret placeholder")
secret = Path("shared/auth-secret").read_text().strip()
env.write_text(content.replace(marker, "AUTH_SECRET=" + secret))
PY
  rm -- /srv/crackthevibe/shared/auth-secret
fi
chmod 0600 /srv/crackthevibe/shared/.env.local
umask 022
ln -s /srv/crackthevibe/shared/.env.local "$release/.env.local"
cd "$release"
npm ci
npm audit --audit-level=high
npm run lint
npm run build
PGSSLMODE=verify-full PGSSLROOTCERT=/etc/postgresql/16/main/crackthevibe-ca.crt pg_dump -h 127.0.0.1 -U crackthevibe -d crackthevibe -W -Fc -f "/srv/crackthevibe/backups/crackthevibe-$(date -u +%Y%m%dT%H%M%SZ).dump"
npm run db:migrate
ln -s "$release" /srv/crackthevibe/current
cd /srv/crackthevibe/current
```

Run the full `npm test` suite in CI or on a separate test database with `TEST_DATABASE_URL` before making the release. Never point tests at the production database. Copy the database backup to protected off-host storage and test a restore into a separate database.

## 5. Start PM2 processes

Still as the `ctv` user, start the website and API. Start the report grader once its three provider settings are configured. Set up the startup hook with the command PM2 prints for your machine. [PM2 startup guide](https://pm2.keymetrics.io/docs/usage/startup/)

```bash
pm2 start npm --name crackthevibe-web --cwd /srv/crackthevibe/current -- run start:website
pm2 start npm --name crackthevibe-api --cwd /srv/crackthevibe/current -- run start:api
# Run only after the report provider environment is configured.
pm2 start npm --name crackthevibe-grader --cwd /srv/crackthevibe/current -- run start:grader
pm2 save
pm2 startup systemd
pm2 status
curl -fsS http://127.0.0.1:3000/ -o /dev/null
curl -fsS -H 'X-Real-IP: 127.0.0.1' http://127.0.0.1:4000/api/projects
npm run auth:create-superadmin
npm run api:key -- create worker "Ubuntu worker 1"
exit
```

Run the printed startup command from the SSH administrator account. Store the new worker key in the worker env file. Complete superadmin authenticator enrollment through the HTTPS app after configuring nginx.

```bash
sudo -u www-data test -r /srv/crackthevibe/current/apps/app/dist/index.html
```

## 6. Nginx and public HTTPS

Confirm DNS first. Configure the HTTP ACME path before the HTTPS vhosts so nginx can start without certificates. [Ubuntu Certbot guide](https://ubuntu.com/server/docs/how-to/security/obtain-tls-certificates/)

```bash
dig +short A crackthevibe.io
dig +short A app.crackthevibe.io
sudo install -d -m 0755 /var/www/acme
sudo tee /etc/nginx/sites-available/crackthevibe-http >/dev/null <<'NGINX'
server {
    listen 80;
    listen [::]:80;
    server_name crackthevibe.io app.crackthevibe.io;
    location ^~ /.well-known/acme-challenge/ {
        root /var/www/acme;
        try_files $uri =404;
    }
    location / { return 301 https://$host$request_uri; }
}
NGINX
sudo ln -s /etc/nginx/sites-available/crackthevibe-http /etc/nginx/sites-enabled/crackthevibe-http
if [ "$(readlink /etc/nginx/sites-enabled/default)" = '/etc/nginx/sites-available/default' ]; then sudo unlink /etc/nginx/sites-enabled/default; fi
sudo nginx -t
sudo systemctl reload nginx
sudo snap install --classic certbot
sudo /snap/bin/certbot certonly --webroot -w /var/www/acme --cert-name crackthevibe.io -d crackthevibe.io -d app.crackthevibe.io
```

Keep the app restricted during production validation. In the access-file command, first replace `OPERATOR_IPV4` and `WORKER_EGRESS_IPV4` with numeric IPv4 addresses. The public website can use crawlable content on the primary domain while the app is restricted.

```bash
sudo tee /etc/nginx/snippets/crackthevibe-app-access.conf >/dev/null <<'NGINX'
allow OPERATOR_IPV4/32;
allow WORKER_EGRESS_IPV4/32;
deny all;
NGINX
sudo tee /etc/nginx/snippets/crackthevibe-tls.conf >/dev/null <<'NGINX'
ssl_certificate /etc/letsencrypt/live/crackthevibe.io/fullchain.pem;
ssl_certificate_key /etc/letsencrypt/live/crackthevibe.io/privkey.pem;
ssl_protocols TLSv1.2 TLSv1.3;
add_header Strict-Transport-Security "max-age=31536000" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
NGINX
sudo tee /etc/nginx/snippets/crackthevibe-api-proxy.conf >/dev/null <<'NGINX'
proxy_pass http://127.0.0.1:4000;
proxy_http_version 1.1;
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $remote_addr;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_read_timeout 30s;
NGINX
sudo tee /etc/nginx/conf.d/crackthevibe-limits.conf >/dev/null <<'NGINX'
limit_req_zone $binary_remote_addr zone=ctv_auth:10m rate=30r/m;
limit_req_zone $binary_remote_addr zone=ctv_preview:10m rate=25r/s;
map $uri $ctv_app_cache_control {
    default "";
    /index.html "no-store";
}
NGINX
sudo tee /etc/nginx/sites-available/crackthevibe-https >/dev/null <<'NGINX'
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name crackthevibe.io;
    include /etc/nginx/snippets/crackthevibe-tls.conf;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
    }
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name app.crackthevibe.io;
    root /srv/crackthevibe/current/apps/app/dist;
    include /etc/nginx/snippets/crackthevibe-tls.conf;
    include /etc/nginx/snippets/crackthevibe-app-access.conf;
    add_header X-Robots-Tag "noindex" always;
    add_header Cache-Control $ctv_app_cache_control always;
    add_header Content-Security-Policy "default-src 'self'; style-src 'self' 'nonce-$request_id'; frame-src https://preview.crackthevibe.io; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'" always;

    location = /index.html {
        etag off;
        if_modified_since off;
        sub_filter '__CTV_STYLE_NONCE__' '$request_id';
    }

    location = /api/agent/projects {
        client_max_body_size 1m;
        include /etc/nginx/snippets/crackthevibe-api-proxy.conf;
    }
    location ^~ /api/agent/projects/ {
        client_max_body_size 1m;
        include /etc/nginx/snippets/crackthevibe-api-proxy.conf;
    }
    location = /api/submissions {
        client_max_body_size 1m;
        include /etc/nginx/snippets/crackthevibe-api-proxy.conf;
    }
    location ^~ /api/practice-runs/ {
        client_max_body_size 1m;
        include /etc/nginx/snippets/crackthevibe-api-proxy.conf;
    }
    location ^~ /api/previews/ {
        client_max_body_size 1m;
        include /etc/nginx/snippets/crackthevibe-api-proxy.conf;
    }
    location ~ ^/api/projects/[^/]+/comments$ {
        client_max_body_size 12k;
        include /etc/nginx/snippets/crackthevibe-api-proxy.conf;
    }
    location = /api/worker/result {
        client_max_body_size 32k;
        include /etc/nginx/snippets/crackthevibe-api-proxy.conf;
    }
    location = /api/worker/practice-result {
        client_max_body_size 64k;
        include /etc/nginx/snippets/crackthevibe-api-proxy.conf;
    }
    location ^~ /api/auth/ {
        client_max_body_size 4k;
        limit_req zone=ctv_auth burst=20 nodelay;
        limit_req_status 429;
        include /etc/nginx/snippets/crackthevibe-api-proxy.conf;
    }
    location /api/ {
        client_max_body_size 4k;
        include /etc/nginx/snippets/crackthevibe-api-proxy.conf;
    }
    location /assets/ { try_files $uri =404; }
    location / { try_files $uri $uri/ /index.html; }
}
NGINX
sudo ln -s /etc/nginx/sites-available/crackthevibe-https /etc/nginx/sites-enabled/crackthevibe-https
sudo nginx -t
sudo systemctl reload nginx
sudo install -d -m 0755 /etc/letsencrypt/renewal-hooks/deploy
sudo tee /etc/letsencrypt/renewal-hooks/deploy/reload-crackthevibe-nginx >/dev/null <<'SH'
#!/bin/sh
set -eu
nginx -t
systemctl reload nginx
SH
sudo chmod 0755 /etc/letsencrypt/renewal-hooks/deploy/reload-crackthevibe-nginx
sudo /snap/bin/certbot renew --dry-run
```

The public site supplies its own nonce-based CSP. The app host uses a per-request style nonce for the editor and marks the HTML response `no-store`. Check that `nginx -V` includes `--with-http_sub_module` before reloading. The API trusts the `X-Real-IP` overwritten by this nginx configuration, so keep the Node API bound to loopback. These proxy includes assume nginx receives clients directly. Review trusted proxy settings separately if inserting a CDN or load balancer. [nginx proxy directives](https://nginx.org/en/docs/http/ngx_http_proxy_module.html) [nginx substitution filter](https://nginx.org/en/docs/http/ngx_http_sub_module.html)

After each deploy, check the active app vhost from an allowlisted address using a deep link such as `/login`. A placeholder in the HTML or a missing matching CSP nonce blocks the editor stylesheet.

```bash
check_dir=$(mktemp -d)
curl -fsS -D "$check_dir/headers" -o "$check_dir/page" https://app.crackthevibe.io/login
style_nonce=$(sed -n 's/.*name="ctv-style-nonce" content="\([a-f0-9]\{32\}\)".*/\1/p' "$check_dir/page")
test -n "$style_nonce" && grep -i '^content-security-policy:' "$check_dir/headers" | grep -F "'nonce-$style_nonce'"
```

### Browser previews

Create the `preview.crackthevibe.io` A record with the primary address. Add this name to the port 80 ACME server's `server_name`, validate and reload nginx, then issue the separate certificate:

```bash
sudo /snap/bin/certbot certonly --webroot -w /var/www/acme --cert-name preview.crackthevibe.io -d preview.crackthevibe.io
```

Set `PREVIEW_URL=https://preview.crackthevibe.io` in the primary shared environment and add the following server block to the HTTPS configuration. The preview host deliberately has its own TLS directives because the app TLS snippet sets an anti-framing header. The API supplies the preview document's sandbox and framing policy.

```nginx
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name preview.crackthevibe.io;
    ssl_certificate /etc/letsencrypt/live/preview.crackthevibe.io/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/preview.crackthevibe.io/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Robots-Tag "noindex" always;
    access_log off;
    location ^~ /_preview/ {
        limit_req zone=ctv_preview burst=120 nodelay;
        limit_req_status 429;
        proxy_set_header Cookie "";
        proxy_set_header Authorization "";
        proxy_hide_header Set-Cookie;
        include /etc/nginx/snippets/crackthevibe-api-proxy.conf;
    }
    location / { return 404; }
}
```

Test nginx before reloading. Browser preview supports static HTML and relative CSS, JavaScript and assets in the draft's HTML directory. Test one HTML challenge from the signed-in workspace after rollout. Preview URLs expire after 10 minutes, and each new preview replaces the learner's last preview.

## 7. Verify and roll back

Check from the allowlisted administration workstation. Confirm the expected production domain appears in the canonical URLs and there are no loopback URLs in the sitemap.

```bash
curl -fsS -D - https://crackthevibe.io/ -o /dev/null
curl -fsS https://crackthevibe.io/sitemap.xml
curl -fsS -D - https://app.crackthevibe.io/ -o /dev/null
curl -fsS https://app.crackthevibe.io/api/projects
curl -s -o /dev/null -w '%{http_code}\n' https://app.crackthevibe.io/api/admin/projects
```

Expect HTTP 401 on the anonymous admin call from an allowlisted address. From an address outside the allowlist, the app and its API should return 403. Check that the homepage CSP has a script nonce, app responses have `noindex`, and certificates are valid for both hostnames. Sign in, create a disposable learner account, check the admin gate, and use the [worker runbook](production-worker.md) for the real sample challenge and report grade.

On later releases, prepare a fresh release directory, build with the shared env and back up PostgreSQL. Apply compatible migrations, switch the `current` symlink and restart PM2. To roll back application code after a compatible migration, point `current` to the previous release and restart the same PM2 processes. A breaking database migration needs its own rollback plan, typically a restore after stopping writes. Restore into a separate database first to verify the backup and understand which writes would be lost.

```bash
sudo -iu ctv
cd /srv/crackthevibe
test -d /srv/crackthevibe/releases/PREVIOUS_RELEASE
ln -s /srv/crackthevibe/releases/PREVIOUS_RELEASE current.rollback
mv -Tf current.rollback current
pm2 restart crackthevibe-web crackthevibe-api
# Include the grader only when it was configured and started.
pm2 restart crackthevibe-grader
```

Keep the app allowlist until the [launch checklist](release-readiness.md) is complete. To open access then, clear the app access snippet and reload nginx after running `sudo nginx -t`.

# CrackTheVibe production · Linux sandbox worker

Use the second Ubuntu 24.04 server as a dedicated worker. It downloads jobs over `https://app.crackthevibe.io`, runs them with Docker and gVisor, and returns results over HTTPS. Keep the primary server's PostgreSQL, auth secret and report grader credentials on the primary. Use a cloud firewall that permits SSH from your administration address and permits outbound HTTPS.

## 1. Base setup and Docker Engine

Follow [step 2 of the primary guide](production-primary.md#2-install-nodejs-22-and-base-packages) to install Node.js and PM2 on the worker. Copy the release archive from Windows.

```powershell
$ctvArchive = Join-Path $env:TEMP 'crackthevibe-release.tar.gz'
scp $ctvArchive YOUR_SSH_USER@WORKER_IP:~/
```

On the worker, confirm your current SSH port before enabling the firewall. Install Docker Engine from its signed apt repository on a fresh VPS. [Docker Engine for Ubuntu](https://docs.docker.com/engine/install/ubuntu/)

```bash
sudo ufw allow OpenSSH
sudo ufw enable
sudo ufw status
sudo apt update
sudo apt install -y ca-certificates curl gnupg iptables
sudo install -d -m 0755 /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
docker_arch="$(dpkg --print-architecture)"
printf '%s\n' "deb [arch=$docker_arch signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu noble stable" | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io
sudo systemctl enable --now docker
sudo docker version
```

## 2. Install and register gVisor

Use the signed gVisor apt repository, register `runsc` with Docker, and run a trusted Node smoke test. The worker itself also checks for the runtime, the immutable image and isolated network support during startup. [gVisor installation](https://gvisor.dev/docs/user_guide/install/) · [Docker runtime setup](https://gvisor.dev/docs/user_guide/quick_start/docker/)

```bash
curl -fsSL https://gvisor.dev/archive.key | sudo gpg --dearmor -o /usr/share/keyrings/gvisor-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/gvisor-archive-keyring.gpg] https://storage.googleapis.com/gvisor/releases release main" | sudo tee /etc/apt/sources.list.d/gvisor.list >/dev/null
sudo apt update
sudo apt install -y runsc
sudo runsc install
sudo systemctl restart docker
sudo docker info --format '{{json .Runtimes}}'
sudo docker pull node:22-bookworm-slim
sudo docker image inspect --format '{{.Id}}' node:22-bookworm-slim
sudo docker run --rm --runtime=runsc --network none --read-only --cap-drop ALL --security-opt no-new-privileges=true --user 1000:1000 node:22-bookworm-slim node --version
```

Save the image ID printed above for `RUNNER_IMAGE`. The runtime listing must include `runsc`. Use an up-to-date Docker Engine with the isolated gateway bridge mode. [Docker isolated gateway mode](https://docs.docker.com/engine/network/port-publishing/#gateway-modes)

## 3. Apply sandbox firewall rules

These rules match the worker's configured sandbox subnet `172.30.90.0/29`. Reserve it on this host. The worker creates an internal, IPv4-only isolated Docker bridge without published ports. The firewall also blocks sandbox packets destined for the host and forwarding outside the sandbox subnet, including cloud metadata. Use Docker's iptables backend for these commands. [Docker firewall guidance](https://docs.docker.com/engine/network/packet-filtering-firewalls/)

```bash
sudo iptables -S DOCKER-USER
sudo tee /usr/local/sbin/crackthevibe-sandbox-firewall >/dev/null <<'SH'
#!/bin/sh
set -eu
subnet=172.30.90.0/29
iptables -C INPUT -s "$subnet" -j DROP 2>/dev/null || iptables -I INPUT 1 -s "$subnet" -j DROP
iptables -C DOCKER-USER -s "$subnet" ! -d "$subnet" -j DROP 2>/dev/null || iptables -I DOCKER-USER 1 -s "$subnet" ! -d "$subnet" -j DROP
iptables -C DOCKER-USER ! -s "$subnet" -d "$subnet" -j DROP 2>/dev/null || iptables -I DOCKER-USER 1 ! -s "$subnet" -d "$subnet" -j DROP
SH
sudo chmod 0755 /usr/local/sbin/crackthevibe-sandbox-firewall
sudo tee /etc/systemd/system/crackthevibe-sandbox-firewall.service >/dev/null <<'UNIT'
[Unit]
Description=CrackTheVibe sandbox network isolation
Requires=docker.service
After=docker.service ufw.service
PartOf=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/crackthevibe-sandbox-firewall
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now crackthevibe-sandbox-firewall.service
sudo systemctl is-active crackthevibe-sandbox-firewall.service
sudo iptables -S INPUT
sudo iptables -S DOCKER-USER
```

Verify the rules after reboot and after any firewall or Docker change. Keep cloud instance metadata disabled where the provider supports it.

## 4. Start the worker

Run one worker process on this VPS. The Docker socket grants administrative rights on the worker, so use the dedicated server for sandbox jobs only. Keep this user's SSH access disabled.

```bash
sudo adduser --system --group --home /srv/crackthevibe-worker --shell /bin/bash ctvworker
sudo usermod -aG docker ctvworker
sudo install -d -o ctvworker -g ctvworker -m 0750 /srv/crackthevibe-worker/current
sudo install -o ctvworker -g ctvworker -m 0640 "$HOME/crackthevibe-release.tar.gz" /srv/crackthevibe-worker/release.tar.gz
sudo -iu ctvworker
cd /srv/crackthevibe-worker/current
tar -xzf /srv/crackthevibe-worker/release.tar.gz
npm ci --workspace @crackthevibe/worker --omit=dev
docker image inspect --format '{{.Id}}' node:22-bookworm-slim
umask 077
install -m 0600 /dev/null apps/worker/.env
nano apps/worker/.env
```

Fill the env file with the image ID from step 2 and the worker key created on the primary server.

```dotenv
API_URL=https://app.crackthevibe.io
WORKER_KEY=REPLACE_WITH_THE_WORKER_KEY
RUNNER_IMAGE=sha256:REPLACE_WITH_THE_LOCAL_IMAGE_ID_HEX
```

```bash
curl -fsS https://app.crackthevibe.io/api/projects
pm2 start npm --name crackthevibe-worker --cwd /srv/crackthevibe-worker/current -- start --workspace @crackthevibe/worker
pm2 save
pm2 startup systemd
pm2 status
pm2 logs crackthevibe-worker --lines 30 --nostream
exit
```

Run PM2's printed startup command from the SSH administrator shell. Then make that unit depend on the sandbox firewall. The default startup unit name for this account is `pm2-ctvworker.service`.

```bash
sudo systemctl edit pm2-ctvworker.service
```

```ini
[Unit]
Requires=crackthevibe-sandbox-firewall.service
After=crackthevibe-sandbox-firewall.service
PartOf=crackthevibe-sandbox-firewall.service
```

```bash
sudo systemctl daemon-reload
sudo systemctl is-enabled pm2-ctvworker.service crackthevibe-sandbox-firewall.service
```

## 5. Verify a real challenge and report

From the allowlisted primary server administrator session, create a temporary agent key. From the allowlisted workstation, submit the included sample with that key. The shell example prompts without echoing the key and sends it in curl's standard input configuration. Run it from the repository root in Bash.

```bash
# Primary, as ctv, in /srv/crackthevibe/current
npm run api:key -- create agent "First production smoke check"
```

```bash
# On an allowlisted workstation with Bash, from the checkout root
read -rsp 'Agent key: ' CTV_AGENT_KEY
printf '\n'
curl --config - <<EOF
url = "https://app.crackthevibe.io/api/agent/projects"
header = "Authorization: Bearer $CTV_AGENT_KEY"
header = "Content-Type: application/json"
data-binary = "@examples/shipping-quotes.json"
fail-with-body
EOF
curl --config - <<EOF
url = "https://app.crackthevibe.io/api/agent/projects/shipping-quotes"
header = "Authorization: Bearer $CTV_AGENT_KEY"
fail-with-body
EOF
unset CTV_AGENT_KEY
```

The worker should make the project reach `pending_review` after both real sandbox checks complete. Sign in on `app.crackthevibe.io`, finish TOTP enrollment, and publish the project as the test reviewer. From a disposable learner account, submit a passing fix with a report. Check the private result and leaderboard for code points and the report bonus. Run the same published path with a challenge that opts into the mock LLM and SQLite before offering those services publicly.

Revoke the temporary agent key on the primary with `npm run api:key -- revoke KEY_ID`. Monitor worker logs and repeat the checks after worker, Docker, gVisor or firewall upgrades. Keep public submissions restricted until the [release checklist](release-readiness.md) is complete.

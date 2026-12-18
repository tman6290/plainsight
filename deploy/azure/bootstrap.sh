#!/usr/bin/env bash
# Plain Sight: install or update the hosted demo on the Azure machine.
#
# deploy.mjs copies this file and a code archive to the machine, then starts
# it under systemd, so a dropped SSH connection does not stop it:
#   sudo systemd-run --unit plainsight-bootstrap --collect \
#     bash bootstrap.sh <archive.tar.gz> <observer host> <dashboard host> <email or ->
# It writes "ok" or "failed" to /var/lib/plainsight/bootstrap.status at the end.
#
# It runs on Ubuntu 24.04 as root. A second run updates the code and keeps
# the secrets, the database, the signing key and the model weights.
set -euo pipefail

ARCHIVE=${1:?archive path}
OBSERVER_HOST=${2:?observer host name}
DASHBOARD_HOST=${3:?dashboard host name}
# For the certificate authority's account. Let's Encrypt limits certificates
# per registered domain, and cloudapp.azure.com is shared by every Azure
# customer; Caddy then falls back to ZeroSSL, which wants an email.
ACME_EMAIL=${4:--}

APP_DIR=/opt/plainsight
ENV_DIR=/etc/plainsight
ENV_FILE=$ENV_DIR/plainsight.env
LOG=/var/log/plainsight-bootstrap.log
STATUS_DIR=/var/lib/plainsight
STATUS=$STATUS_DIR/bootstrap.status

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root (sudo)."
  exit 1
fi

# The log holds invite links: root only.
install -d -m 700 "$STATUS_DIR"
[ -f "$LOG" ] || install -m 600 /dev/null "$LOG"
chmod 600 "$LOG"
rm -f "$STATUS"
exec > >(tee -a "$LOG") 2>&1
say() { printf '\n== %s\n' "$*"; }

compose() {
  docker compose --env-file /etc/plainsight/plainsight.env -f /opt/plainsight/docker-compose.yml \
    -f /opt/plainsight/deploy/azure/compose.azure.yml --project-directory /opt/plainsight "$@"
}

# "ok" only when the script reaches its last line: a kill or an error both
# count as failed.
DONE=0
finish() {
  local rc=$?
  if [ "$DONE" != 1 ]; then
    [ "$rc" -ne 0 ] || rc=1
    echo
    echo "== The install stopped (exit $rc). State of the stack:"
    compose ps -a 2>/dev/null || true
    compose logs --no-color --tail 30 setup api web 2>/dev/null || true
    echo "failed $rc" >"$STATUS"
  else
    echo ok >"$STATUS"
  fi
}
trap finish EXIT
trap 'exit 143' TERM INT HUP

# Host names reach a Caddyfile and an env file: accept plain DNS names only.
host_ok() { [[ "$1" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]]; }
for h in "$OBSERVER_HOST" "$DASHBOARD_HOST"; do
  host_ok "$h" || { echo "Not a host name: $h"; exit 1; }
done
if [ "$ACME_EMAIL" != "-" ] && ! [[ "$ACME_EMAIL" =~ ^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; then
  echo "Not an email address: $ACME_EMAIL"; exit 1
fi
[ "$OBSERVER_HOST" != "$DASHBOARD_HOST" ] || { echo "The two host names must differ."; exit 1; }

say "Waiting for first-boot setup (cloud-init) to finish"
cloud-init status --wait >/dev/null || true
for cmd in docker caddy python3 openssl; do
  command -v "$cmd" >/dev/null || { echo "Missing $cmd: cloud-init did not finish. See /var/log/cloud-init-output.log"; exit 1; }
done
docker compose version >/dev/null || { echo "Missing the Docker Compose plugin."; exit 1; }

say "Checking that each of the machine's private addresses is configured"
# The second public address (the dashboard's) maps to a second private
# address on the same network card. Ubuntu usually configures it at first
# boot; if not, add it now and for later boots.
python3 - <<'PY'
import ipaddress, json, subprocess, urllib.request

def imds(path):
    req = urllib.request.Request(
        f"http://169.254.169.254/metadata/instance/network/interface/0/ipv4/{path}?api-version=2021-02-01&format=json",
        headers={"Metadata": "true"},
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=5) as r:
        return json.load(r)

addrs = [a["privateIpAddress"] for a in imds("ipAddress")]
subnet = imds("subnet")[0]
prefix = int(subnet["prefix"])
dev = subprocess.run(["ip", "-o", "route", "get", "168.63.129.16"], capture_output=True, text=True).stdout.split(" dev ")[1].split()[0]
have = subprocess.run(["ip", "-o", "-4", "addr", "show", "dev", dev], capture_output=True, text=True).stdout
missing = [a for a in addrs if f" {a}/" not in have]
for a in missing:
    ipaddress.IPv4Address(a)  # refuses anything but an address
    subprocess.run(["ip", "addr", "add", f"{a}/{prefix}", "dev", dev], check=True)
if missing:
    lines = "\n".join(f"        - {a}/{prefix}" for a in missing)
    with open("/etc/netplan/60-plainsight-addresses.yaml", "w") as f:
        f.write(f"network:\n  version: 2\n  ethernets:\n    {dev}:\n      addresses:\n{lines}\n")
    import os
    os.chmod("/etc/netplan/60-plainsight-addresses.yaml", 0o600)
print(f"{dev}: {', '.join(addrs)}" + (f" (added {', '.join(missing)})" if missing else " (all present)"))
PY

say "Unpacking the code into $APP_DIR"
# A fresh copy each run, so a file removed from the repo leaves the machine too.
rm -rf "$APP_DIR.new"
mkdir -p "$APP_DIR.new"
tar -xzf "$ARCHIVE" -C "$APP_DIR.new"
rm -rf "$APP_DIR.old"
[ -d "$APP_DIR" ] && mv "$APP_DIR" "$APP_DIR.old"
mv "$APP_DIR.new" "$APP_DIR"
rm -f "$ARCHIVE"

say "Secrets"
install -d -m 700 "$ENV_DIR"
rand() { openssl rand -hex "$1"; }
if [ ! -f "$ENV_FILE" ]; then
  umask 077
  cat >"$ENV_FILE" <<EOF
# Made on this machine by bootstrap.sh on $(date -u +%Y-%m-%dT%H:%M:%SZ).
# Root only. Never copy it off the machine or into git.
POSTGRES_USER=plainsight
POSTGRES_DB=plainsight
POSTGRES_PORT=5432
POSTGRES_PASSWORD=$(rand 24)
API_DB_PASSWORD=$(rand 24)
DEMO_ADMIN_PASSWORD=$(rand 10)
OBSERVER_PORT=5173
DASHBOARD_PORT=5174
AI_WORKER=true
# Recordings go at the first sweep after review (docs/ARCHITECTURE.md, 7.1).
AUDIO_RETENTION_HOURS=0
# Judges may open an invite days after the demo seed made it.
INVITE_TTL_HOURS=168
EOF
  echo "Wrote $ENV_FILE with fresh passwords."
else
  echo "Kept $ENV_FILE."
fi
# The public origins follow the host names given on each run.
sed -i -e '/^PUBLIC_OBSERVER_ORIGIN=/d' -e '/^PUBLIC_DASHBOARD_ORIGIN=/d' -e '/^AI_CPUS=/d' "$ENV_FILE"
{
  echo "PUBLIC_OBSERVER_ORIGIN=https://$OBSERVER_HOST"
  echo "PUBLIC_DASHBOARD_ORIGIN=https://$DASHBOARD_HOST"
  echo "AI_CPUS=$(nproc)"
} >>"$ENV_FILE"
chmod 600 "$ENV_FILE"

say "HTTPS front door (Caddy)"
EMAIL_LINE=""
[ "$ACME_EMAIL" = "-" ] || EMAIL_LINE=$'\temail '"$ACME_EMAIL"$'\n'
cat >/etc/caddy/Caddyfile <<EOF
# Written by Plain Sight's bootstrap.sh. Caddy gets and renews the
# certificates from Let's Encrypt and forwards to the web container on this
# machine. It keeps no access log and drops the error log of failed
# requests, so no client address is written down.
{
${EMAIL_LINE}	servers {
		protocols h1 h2
	}
	log {
		level ERROR
		# Caddy writes the client's address beside each failed request.
		exclude http.log.error
	}
}

(front) {
	# No product names in responses: drop Caddy's and nginx's Server header.
	header -Server
	reverse_proxy {args.0} {
		header_down -Server
	}
}

$OBSERVER_HOST {
	import front 127.0.0.1:5173
}

$DASHBOARD_HOST {
	import front 127.0.0.1:5174
}
EOF
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
systemctl enable caddy >/dev/null 2>&1
systemctl reload caddy 2>/dev/null || systemctl restart caddy

say "Building and starting the stack (the first build takes 10 to 20 minutes)"
compose up -d --build --remove-orphans

say "Waiting for the demo data"
seeded=0
for _ in $(seq 1 120); do
  state=$(compose ps -a --format '{{.State}} {{.ExitCode}}' demo 2>/dev/null || true)
  case "$state" in
    "exited 0"*) seeded=1; break ;;
    exited*) echo "The demo step failed:"; compose logs --no-color demo | tail -40; exit 1 ;;
  esac
  sleep 5
done
if [ "$seeded" != 1 ]; then
  echo "The demo step did not finish within 10 minutes."
  exit 1
fi
compose logs --no-color --no-log-prefix demo | tail -25

say "Checking HTTPS"
# Asked on this machine, so the check needs neither the outside route nor DNS.
ok=0
for _ in $(seq 1 60); do
  if curl -fsS --max-time 10 --resolve "$OBSERVER_HOST:443:127.0.0.1" "https://$OBSERVER_HOST/v1/health" >/dev/null 2>&1 &&
     curl -fsS --max-time 10 --resolve "$DASHBOARD_HOST:443:127.0.0.1" "https://$DASHBOARD_HOST/v1/health" >/dev/null 2>&1; then
    ok=1; break
  fi
  sleep 10
done
if [ "$ok" = 1 ]; then
  echo "Observer app:  https://$OBSERVER_HOST"
  echo "Dashboard:     https://$DASHBOARD_HOST"
  curl -sS --resolve "$OBSERVER_HOST:443:127.0.0.1" "https://$OBSERVER_HOST/v1/health"; echo
else
  echo "HTTPS does not answer after 10 minutes. The certificate step: journalctl -u caddy --since -15min"
  exit 1
fi

say "Model service"
compose ps --format '{{.Service}}: {{.Status}}' ai
echo "On the first start it downloads about 5 GB of weights. Voice reports wait in"
echo "the queue until it shows (healthy). Follow it with:"
echo "  sudo docker compose --env-file $ENV_FILE -f $APP_DIR/docker-compose.yml -f $APP_DIR/deploy/azure/compose.azure.yml --project-directory $APP_DIR logs -f ai"

say "Demo admin"
echo "User name: demo-admin"
echo "Password:  sudo grep DEMO_ADMIN_PASSWORD $ENV_FILE"
rm -rf "$APP_DIR.old"
echo "Done."
DONE=1

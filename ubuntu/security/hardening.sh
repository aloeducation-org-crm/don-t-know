#!/usr/bin/env bash
# ALO BRAHMA — Ubuntu server hardening (Server A primary; Server B = standby).
# Run as root ONCE after fresh audit. Review every line first. No single tool
# is a security guarantee — this is defense-in-depth (Spec §4.5).
set -euo pipefail
echo "== ALO BRAHMA hardening — review before applying =="

# SSH: key-only, no root login. Add your key to /home/alo/.ssh/authorized_keys FIRST.
install -d -m 700 /home/alo/.ssh
cat > /etc/ssh/sshd_config.d/99-alo-brahma.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
MaxAuthTries 3
EOF
systemctl restart ssh || systemctl restart sshd

# Firewall: default deny inbound; allow SSH + HTTPS only (tailnet recommended).
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 443/tcp
ufw --force enable

apt-get update
apt-get install -y unattended-upgrades fail2ban apparmor-utils
dpkg-reconfigure -f noninteractive unattended-upgrades || true
systemctl enable --now fail2ban apparmor

echo "Done. Next: install Tailscale for private access, create /opt/alo-brahma/.env (0600),"
echo "copy ubuntu/systemd/alo-brahma.service, then: systemctl enable --now alo-brahma"

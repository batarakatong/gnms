# Greentech Network Monitoring System (GNMS)

FastAPI + React application for realtime network security monitoring with MikroTik RouterOS integration, threat detection, scanner tooling, notifications, and PDF reporting.

## Features

- MikroTik API and REST connectivity with encrypted credential storage
- Periodic polling for firewall connections, DHCP leases, ARP table, interface traffic, logs, hotspot users, and wireless clients
- Realtime WebSocket dashboard updates
- Threat detection for new devices, ARP spoofing or IP conflict behavior, traffic spikes, port scanning, brute-force attempts, and repeated access to sensitive ports
- Email, Telegram, and in-dashboard alerting
- Threat intelligence hooks for AbuseIPDB, VirusTotal, RDAP/WHOIS, reverse DNS, and GeoIP
- Built-in tools for ping sweep, port scan, DNS lookup, WHOIS, external IP checks, and open-port detection
- RBAC login with admin and operator roles
- Docker-based deployment with PostgreSQL
- Light and dark mode UI plus PDF security summaries

## Stack

- Backend: FastAPI, SQLAlchemy async, PostgreSQL
- Backend: FastAPI, SQLAlchemy async, PostgreSQL or SQLite for local mode
- Frontend: React + Vite + Recharts
- Realtime: WebSocket
- Router integration: `routeros-api` plus optional RouterOS REST

## Quick Start

1. Copy `.env.example` to `.env`.
2. Adjust secrets, SMTP, Telegram, and threat-intel API keys.
3. Start the stack:

```bash
docker compose up --build
```

4. Open [http://localhost:8080](http://localhost:8080).
5. Sign in with the default admin from `.env`.
6. Add one or more MikroTik routers from the dashboard.

## VPS Deployment

The simplest VPS deployment path is Docker Compose behind Nginx.

### 1. Prepare the VPS

Recommended:

- Ubuntu 22.04 or 24.04
- 2 vCPU minimum
- 4 GB RAM minimum
- Public IP or domain

Install dependencies:

```bash
sudo apt update
sudo apt install -y git curl nginx ufw ca-certificates
```

Install Docker:

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker
```

### 2. Clone the project

```bash
git clone <your-repo-url> gnms
cd gnms
```

If you are uploading manually, copy the full project folder to the VPS and `cd` into it.

### 3. Create the environment file

```bash
cp .env.example .env
```

Edit `.env` and set at minimum:

- `JWT_SECRET`
- `CREDENTIAL_ENCRYPTION_KEY`
- `DEFAULT_ADMIN_USERNAME`
- `DEFAULT_ADMIN_PASSWORD`
- `ABUSEIPDB_API_KEY` and `VIRUSTOTAL_API_KEY` if used
- `SMTP_*` and `TELEGRAM_*` if notifications are used

Important:

- For Docker on VPS, use the database URL from the compose stack:

```env
DATABASE_URL=postgresql+asyncpg://monitor:monitor@db:5432/network_monitor
```

- For frontend calls through Nginx/docker reverse proxy:

```env
VITE_API_BASE_URL=/api
```

### 4. Start GNMS

```bash
docker compose up -d --build
```

Check containers:

```bash
docker compose ps
docker compose logs -f backend
docker compose logs -f frontend
```

Default ports from `docker-compose.yml`:

- `8080` -> frontend
- `8000` -> backend
- `5432` -> PostgreSQL

### 5. Open firewall

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 8080/tcp
sudo ufw enable
```

If you only want public access through Nginx, you can avoid exposing `8000` and `5432` externally.

### 6. Put Nginx in front

Example `/etc/nginx/sites-available/gnms`:

```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

Enable it:

```bash
sudo ln -s /etc/nginx/sites-available/gnms /etc/nginx/sites-enabled/gnms
sudo nginx -t
sudo systemctl reload nginx
```

### 7. Add HTTPS

If you use a real domain:

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```

### 8. Login and configure router

Open:

- `http://your-vps-ip:8080`, or
- `https://your-domain.com` if using Nginx + SSL

Then:

1. Login with the default admin credentials from `.env`
2. Add your MikroTik router IP, username, password, and API port
3. Wait one polling cycle for data to populate

### 9. Update the application later

```bash
cd gnms
git pull
docker compose up -d --build
```

### 10. Production notes

- Change MikroTik accounts from empty or weak passwords before exposing GNMS on a public VPS.
- Prefer restricting MikroTik API access to the VPS IP only.
- Put GNMS behind HTTPS.
- Back up PostgreSQL volumes regularly.
- If the VPS should only act as the app host, do not expose PostgreSQL publicly.

## Backend Run Without Docker

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

## Frontend Run Without Docker

```bash
cd frontend
npm install
npm run dev
```

Set `VITE_API_BASE_URL` if the backend is not on `http://localhost:8000/api`.

## Notes

- RouterOS realtime log streaming varies by deployment. This application uses reliable polling and pushes updates over WebSocket to the UI after each cycle.
- Per-client bandwidth is estimated from active connection counters and correlated with ARP or DHCP data.
- Auto-block adds suspicious sources to the MikroTik `auto-block` address list when enabled.

# 🚀 Tubstore (MiniStore) — Production VPS + Namecheap + Cloudflare + Telegram Mini App Guide
### មគ្គុទ្ទេសក៍ Deploy ប្រព័ន្ធ Mini App 24/7 លើ VPS + Domain Namecheap + Cloudflare HTTPS

This guide walks you step-by-step from zero to a **fast, 24/7, HTTPS-secured Telegram Mini App** with live SQLite Admin-to-User sync and strict Admin PIN security.

---

## 📋 Architecture Overview / រចនាសម្ព័ន្ធប្រព័ន្ធ

```
Telegram User (Mobile / Desktop)
        │  HTTPS (Mandatory for Telegram Mini App)
        ▼
Cloudflare Edge (Orange Cloud Proxy + Free SSL + DDoS Protection)
        │  HTTP (Flexible) or HTTPS (Full / Full Strict)
        ▼
VPS Nginx Reverse Proxy (:80 / :443)  ──► Blocks .env, .db, .py, .git (403)
        │  http://127.0.0.1:8000
        ▼
systemd `tubstore.service` (.venv/bin/python server.py)
        │
        ├── SQLite `tubstore.db` (Live products, prices, profit markup, Admin PIN)
        └── Telegram Bot API (Order alerts & Mini App Menu Button)
```

---

## 🛒 Step 1: Buy a Domain on Namecheap & Point Nameservers to Cloudflare
### ជំហានទី ១៖ ទិញ Domain លើ Namecheap និងភ្ជាប់ Nameservers ទៅ Cloudflare

1. **Buy a Domain on Namecheap / ទិញ Domain លើ Namecheap:**
   - Go to [namecheap.com](https://www.namecheap.com) and register your domain (e.g. `tubstorekh.com`, `yourshop.store`, etc.).
2. **Create a Free Cloudflare Account / បង្កើតគណនី Cloudflare (Free):**
   - Go to [dash.cloudflare.com](https://dash.cloudflare.com) → click **Add a site** → enter your domain (e.g. `yourdomain.com`) → choose the **Free** plan.
   - Cloudflare will give you **2 Nameservers**, for example:
     - `ada.ns.cloudflare.com`
     - `bob.ns.cloudflare.com`
3. **Update Nameservers in Namecheap / ប្តូរ Nameservers ក្នុង Namecheap:**
   - Open Namecheap Dashboard → **Domain List** → click **Manage** next to your domain.
   - Scroll to **Nameservers** → select **Custom DNS**.
   - Paste Cloudflare's 2 Nameservers and click the green checkmark (**✓ Save**).
   - Wait 5–30 minutes until Cloudflare shows **Active** (Status: Green).

---

## ☁️ Step 2: Configure Cloudflare DNS & HTTPS (SSL/TLS)
### ជំហានទី ២៖ កំណត់ Cloudflare DNS និងបើក HTTPS សម្រាប់ Telegram Mini App

Telegram Mini Apps **require valid HTTPS**. Cloudflare provides free HTTPS automatically.

1. **Add DNS `A` Record / បន្ថែម DNS `A` Record:**
   - In Cloudflare Dashboard → **DNS** → **Records** → click **Add record**:

   | Type | Name | IPv4 Address | Proxy Status | TTL |
   | :--- | :--- | :--- | :--- | :--- |
   | `A` | `@` | `YOUR_VPS_IP` (e.g. `123.45.67.89`) | **Proxied (🟠 Orange Cloud ON)** | Auto |
   | `A` | `www` | `YOUR_VPS_IP` | **Proxied (🟠 Orange Cloud ON)** | Auto |

   *(Optional for Split Cloudflare Pages + VPS API: add an `A` record with Name `api` → `YOUR_VPS_IP`, Orange Cloud ON.)*

2. **Configure SSL/TLS Mode / កំណត់ SSL/TLS:**
   - In Cloudflare Dashboard → **SSL/TLS** → **Overview**:
     - **Fastest Setup:** Select **Flexible** (Cloudflare terminates HTTPS and forwards HTTP port 80 to your VPS Nginx — works immediately with `deploy/nginx_tubstore.conf`!).
     - **Maximum Security (Recommended later):** Select **Full (Strict)**, generate a free **Cloudflare Origin Certificate** (SSL/TLS → Origin Server → Create Certificate), save the cert/key to `/etc/ssl/cloudflare/origin.pem` and `/etc/ssl/cloudflare/origin.key`, and uncomment the `listen 443 ssl` block in `deploy/nginx_tubstore.conf`.
   - Go to **SSL/TLS** → **Edge Certificates**:
     - Turn **Always Use HTTPS** → **ON**.
     - Turn **Automatic HTTPS Rewrites** → **ON**.

---

## 🖥️ Step 3: Upload Project to VPS & Run 1-Command Setup
### ជំហានទី ៣៖ ដំឡើងលើ VPS (Ubuntu 22.04 / 24.04 ឬ Debian 12) ដោយប្រើ ១ Command

Connect to your VPS via SSH:
```bash
ssh root@YOUR_VPS_IP
```

### 3.1 Clone your GitHub repository / ទាញកូដពី GitHub
```bash
sudo mkdir -p /opt/ministore
cd /opt
sudo git clone https://github.com/RomThanun/Ministore.git ministore
cd /opt/ministore
```
*(បើប្រើ Private Repo `MiniStore_v1`, ប្រើ SSH key ឬ GitHub Personal Access Token ពេល clone។)*

### 3.2 Run the 1-Command Auto-Setup Script / រត់ Script ដំឡើងស្វ័យប្រវត្តិ
Replace `yourdomain.com` with your real Namecheap domain:
```bash
sudo bash deploy/setup_vps.sh yourdomain.com
```
This script automatically:
- Installs `python3`, `python3-venv`, `python3-pip`, `nginx`, `git`, `curl`
- Creates `.venv` and installs `requirements.txt`
- Creates `.env` (from `.env.example`) with strict `chmod 600` permissions
- Installs & starts `tubstore.service` (auto-restart 24/7 + starts automatically on VPS reboot)
- Configures Nginx reverse proxy (with Cloudflare headers + `403` blocks on `.env`, `.db`, `.py`, `.git`)
- Verifies `http://127.0.0.1:8000/api/health`

### 3.3 Fill in your `.env` secrets / បំពេញព័ត៌មានសម្ងាត់ក្នុង `.env`
```bash
nano /opt/ministore/.env
```
Fill in your real values:
```env
PORT=8000
PUBLIC_BASE_URL=https://yourdomain.com
ALLOWED_ORIGIN=*
QR_ENABLED=0
ADMIN_PIN=8899
TELEGRAM_BOT_TOKEN=123456789:AAYourBotTokenFromBotFather
TELEGRAM_ADMIN_CHAT_ID=123456789
```
Save (`Ctrl+O` → `Enter` → `Ctrl+X`), then restart the service:
```bash
sudo systemctl restart tubstore
```

### 3.4 Verify Live HTTPS & Security / ពិនិត្យដំណើរការ HTTPS និងសុវត្ថិភាព
```bash
# 1) Health check (must return {"ok": true, ...})
curl -s https://yourdomain.com/api/health

# 2) Public live catalog (must return {"ok": true, "version": ...})
curl -s https://yourdomain.com/api/store/public

# 3) Security check (MUST return HTTP 403 Forbidden!)
curl -I https://yourdomain.com/.env
curl -I https://yourdomain.com/tubstore.db
curl -I https://yourdomain.com/server.py
```

---

## 🤖 Step 4: Auto-Configure Telegram Bot & Verify in @BotFather
### ជំហានទី ៤៖ ភ្ជាប់ Telegram Bot Menu Button ដោយស្វ័យប្រវត្តិ

Run the included setup script right on your VPS:
```bash
/opt/ministore/.venv/bin/python /opt/ministore/deploy/setup_bot.py
```
This automatically:
1. Verifies your `TELEGRAM_BOT_TOKEN` and prints your Bot `@username`
2. Sets the persistent Mini App **Menu Button** (`🛒 Open Store` → `https://yourdomain.com`)
3. Registers `/start`, `/store`, and `/support` commands
4. Checks whether a conflicting Webhook is active *(if a webhook is active, re-run with `--clear-webhook` so `server.py` polling works cleanly)*

### Optional: Also set Direct Mini App URL in `@BotFather`
If you share a Direct Mini App link (`https://t.me/YourBot/app`):
1. Open **@BotFather** in Telegram → send `/mybots` → select your Bot.
2. Go to **Bot Settings** → **Menu Button** (already set by `setup_bot.py`!) or **Configure Mini App**.
3. Set Web App URL to `https://yourdomain.com`.

Now open your Bot in Telegram and tap **🛒 Open Store**:
- Unlock Admin Panel with your `ADMIN_PIN` from `.env` (e.g. `8899`).
- Edit any product price or apply **Global Fixed Profit (+ $ USD)** → verify your VPS log prints `[ADMIN SAVE] version=... products=...` and another Telegram account sees the updated price within **4 seconds**!

---

## 🌐 Optional: Split Hosting (Cloudflare Pages Frontend + VPS Backend API)
### ជម្រើសបន្ថែម៖ ដាក់ Frontend លើ Cloudflare Pages + Backend API លើ VPS

If you want Cloudflare's global CDN to serve `index.html`, `js/`, and `assets/` while your VPS handles `/api/...` + SQLite:

1. Point `api.yourdomain.com` (`A` record, Orange Cloud ON) to your VPS IP and run:
   ```bash
   sudo bash deploy/setup_vps.sh api.yourdomain.com
   ```
2. In `/opt/ministore/.env` on your VPS, restrict CORS to your Cloudflare Pages URL:
   ```env
   ALLOWED_ORIGIN=https://yourdomain.com,https://ministore.pages.dev
   ```
   Then run `sudo systemctl restart tubstore`.
3. In `index.html`, uncomment the API base line before `js/tubstore-products.js`:
   ```html
   <script>window.TUBSTORE_API_BASE = 'https://api.yourdomain.com';</script>
   ```
4. Deploy the repo to **Cloudflare Pages** (Framework preset: `None`, Build output directory: `/`).

---

## 🛠️ Daily Maintenance Commands / Command ប្រើប្រាស់ប្រចាំថ្ងៃ

```bash
# View live backend logs (see [ADMIN SAVE] & order alerts)
sudo journalctl -u tubstore -f

# Check service status
sudo systemctl status tubstore

# Pull latest GitHub update & restart cleanly
cd /opt/ministore && sudo git pull origin main && sudo systemctl restart tubstore

# Backup SQLite database safely
cp /opt/ministore/tubstore.db /opt/ministore/backup_$(date +%F).db

# Open Firewall ports (if UFW is enabled on Ubuntu)
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

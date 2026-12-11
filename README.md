# 🛒 Tubstore — Telegram Mini App & Bakong KHQR Store

កម្មវិធី **Tubstore** Telegram Mini App & Web Storefront សម្រាប់លក់គណនី AI & Digital Subscriptions (៥៦ មុខ) ភ្ជាប់ជាមួយប្រព័ន្ធផ្ទៀងផ្ទាត់ការទូទាត់ **Bakong Open API (MD5)** និង **Telegram Bot Admin 2-Step Approval** ដោយស្វ័យប្រវត្តិ។

---

## ✨ មុខងារសំខាន់ៗ (Core Features)

- **56 Digital Products & Multi-Plan Pricing**: ផលិតផល AI, Creative, VPN, Software Keys និងគណនីកម្សាន្ត ព្រមទាំងកាតព័ត៌មានលម្អិត (Khmer / English)។
- **Direct Bakong Open API Verification (`check_transaction_by_md5`)**:
  - បង្កើត Dynamic KHQR (USD / KHR) តាមតម្លៃទំនិញពិតជាក់ស្តែង (Tag `62-01` Bill Number ផ្ទាល់ខ្លួនសម្រាប់ Order នីមួយៗ)។
  - ផ្ទៀងផ្ទាត់ស្វ័យប្រវត្តិរៀងរាល់ ៣ វិនាទី និងផ្ញើរូបវិក្កយបត្រ **ABA Receipt PNG** + **`🛒 NEW SALE ALERT`** ចូល Telegram Bot Admin។
- **Close QR Fallback & 2-Step Admin Telegram Approval**:
  - Admin អាចចុច **Close QR** ក្នុង Admin Panel ពេល Bakong មានបញ្ហា ដើម្បីឱ្យភ្ញៀវបញ្ជាទិញតាម Admin ដោយផ្ទាល់។
  - Bot ផ្ញើ **រូបកាត Red KHQR Auto-Price** ស្អាត + ផ្ទាំង **Admin Control** (`✅ Confirm Paid` / `❌ Cancel` / `💬 ផ្ញើសារទៅភ្ញៀវ`) ចូល Telegram ហើយទំព័រភ្ញៀវ Update ស្វ័យប្រវត្តិ។
- **Admin Command Center (2FA PIN)**: គ្រប់គ្រង Order, Clear Orders, កែផលិតផល/តម្លៃ, កំណត់ Telegram Bot / Bakong Token, Lucky Wheel & Daily Streak Rewards។

---

## 📁 រចនាសម្ព័ន្ធគម្រោង (Project Structure)

```text
MiniStore/
├── index.html               # UI & Modals (Storefront, KHQR Modal, Cart, Admin Panel)
├── server.py                # Python HTTP Server + Bakong MD5 API + Telegram Bot Callback Poller
├── khqr_generator.py        # EMVCo KHQR Generator (Tag 62-01 + CRC-16) & Bakong MD5 Checker
├── receipt_bot.py           # Pillow/QRCode KHQR Card & Digital ABA Receipt PNG Generator
├── requirements.txt         # Python dependencies (Pillow, qrcode)
├── .env.example             # Template សម្រាប់កំណត់ Token & Admin Chat ID
├── .gitignore               # ការពារកុំឱ្យ Push .env, *.db, និង __pycache__ ឡើង GitHub
├── css/
│   └── style.css            # Custom styles & theme utilities
├── js/
│   ├── tubstore-products.js # ទិន្នន័យផលិតផលទាំង ៥៦ មុខ
│   └── tubstore-app.js      # Frontend state, i18n, KHQR modal, 3s polling & Admin dashboard
└── assets/                  # Product icons & hero banner images
```

---

## 🚀 របៀបដំឡើង និងដំណើរការ (Quick Start)

1. **ដំឡើង Python Dependencies**
   ```bash
   pip install -r requirements.txt
   ```

2. **បង្កើត File `.env`** (ចម្លងពី `.env.example` រួចបញ្ចូល Token របស់អ្នក)
   ```bash
   cp .env.example .env
   ```
   កែតម្លៃក្នុង `.env`៖
   - `TELEGRAM_BOT_TOKEN` — Token ពី `@BotFather`
   - `TELEGRAM_ADMIN_CHAT_ID` — Telegram Chat ID របស់ Admin
   - `BAKONG_API_TOKEN` — Bakong Open API Developer JWT Token *(អាចបញ្ចូលតាម Admin Panel បានដែរ)*

3. **បើកដំណើរការ Server**
   ```bash
   python server.py
   ```
   បើក Browser ចូលទៅកាន់ **`http://localhost:8000`**។

---

## 🔒 សុវត្ថិភាព (Security Notes)

- **កុំ Commit File `.env` ឬ `tubstore.db` ឡើង GitHub ជាដាចារ** — File ទាំងនេះត្រូវបានបន្ថែមក្នុង `.gitignore` រួចរាល់ហើយ។
- រាល់ Bot Token, Admin Chat ID, និង Bakong JWT Token ត្រូវរក្សាទុកក្នុង `.env` ឬកំណត់តាម **Admin Panel** ក្នុង Local Database ប៉ុណ្ណោះ។

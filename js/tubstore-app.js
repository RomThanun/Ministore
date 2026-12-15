    // Configurable Backend API Base URL (empty '' = same-origin VPS; set window.TUBSTORE_API_BASE for split Cloudflare Pages + VPS API)
    const API_BASE = String(window.TUBSTORE_API_BASE || '').trim().replace(/\/+$/, '');
    function apiUrl(path) {
      return `${API_BASE}${path}`;
    }

    // =========================================================================
    // 1. SECURITY HELPERS (XSS SANITIZATION & HASH SIGNATURE)
    // =========================================================================
    function escapeHtml(str) {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function generateSecurityHash(payloadStr) {
      let hash = 2166136261;
      for (let i = 0; i < payloadStr.length; i++) {
        hash ^= payloadStr.charCodeAt(i);
        hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
      }
      return 'SEC-' + (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
    }

    function safeCreateIcons() {
      if (window.lucide && typeof window.lucide.createIcons === 'function') {
        try { window.lucide.createIcons(); } catch (e) {}
      }
    }

    // =========================================================================
    // 2. TELEGRAM WEBAPP SDK INITIALIZATION
    // =========================================================================
    const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
    let tgUser = null;

    if (tg) {
      tg.ready();
      tg.expand();
      if (tg.initDataUnsafe && tg.initDataUnsafe.user) {
        tgUser = tg.initDataUnsafe.user;
      }
    }

    function getAutoTelegramBuyer() {
      const liveTg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : tg;
      const u = (liveTg && liveTg.initDataUnsafe && liveTg.initDataUnsafe.user) || tgUser || null;
      if (!u) {
        return {
          isTelegram: false,
          name: 'Web Guest',
          username: '',
          cleanUsername: '',
          id: '',
          displayLine: 'Web Guest',
          source: 'Web Browser'
        };
      }
      const name = [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || 'Telegram User';
      const cleanUsername = String(u.username || '').replace(/^@+/, '').trim();
      const username = cleanUsername ? `@${cleanUsername}` : '';
      const id = u.id !== undefined && u.id !== null ? String(u.id).trim() : '';
      const displayLine = username ? `${name} (${username})` : name;
      return {
        isTelegram: true,
        name,
        username,
        cleanUsername,
        id,
        displayLine,
        source: 'Telegram Mini App'
      };
    }

    // =========================================================================
    // 3. PRODUCT CATALOG (Official Multi-Color Brand Logos & Rich Details)
    // =========================================================================
    const EXCHANGE_RATE = 4100;

// DEFAULT_PRODUCTS loaded from js/tubstore-products.js

    // =========================================================================
    // 4. BILINGUAL I18N STRINGS
    // =========================================================================
    const I18N = {
      km: {
        adminBtn: 'គណនី',
        userBtn: 'ហាងទំនិញ',
        cart: 'កន្ត្រក',
        depositBtn: 'បញ្ចូលប្រាក់',
        announcementText: 'សេវាកម្មបញ្ជាទិញស្វ័យប្រវត្តិ 24/7 • ស្កេន KHQR ភ្លាម ទទួលបានគណនីភ្លាមៗ ធានា 100% គ្រប់គម្រោង!',
        supportShort: 'ជំនួយ',
        tabStore: 'ហាង',
        tabWallet: 'កាបូប',
        tabRewards: 'រង្វាន់',
        tabOrders: 'ប្រវត្តិទិញ',
        tabSupport: 'ជំនួយ',
        heroBadge: 'ប្រព័ន្ធបញ្ជាទិញតាម Telegram Bot 24/7',
        heroTitle: 'គណនី AI & Premium តម្លៃពិសេស ធានាគុណភាព 100%',
        heroSubtitle: 'ទិញ Gemini Advanced, ChatGPT Plus, Claude Pro, CapCut Pro និង Netflix — ចុចបញ្ជាទិញភ្លាម ទិន្នន័យលោតចូល Telegram Bot ភ្លាមៗ!',
        flashLabel: '⚡ បញ្ចុះតម្លៃពិសេសថ្ងៃនេះ',
        spinNowShort: 'SPIN & WIN',
        itemsUnit: 'មុខ',
        catAll: 'ទាំងអស់',
        filterInStock: 'មានស្តុក',
        catFav: 'ចូលចិត្ត',
        catAI: 'ឧបករណ៍ AI',
        catAccount: 'គណនី',
        catCreative: 'កាត់ត & ឌីហ្សាញ',
        catEntertainment: 'កម្សាន្ត',
        catKey: 'Software Keys',
        catVpn: 'VPN',
        outStockBanner: 'អស់ស្តុក • នឹងបញ្ចូលថ្មីឆាប់ៗ (Restocking Soon)',
        outStockSub: 'ចុច "ជូនដំណឹង" ដើម្បីកត់ត្រាការរំលឹកពេលមានស្តុកវិញ',
        inviteTitle: 'ណែនាំមិត្តភក្តិ ទទួលបាន +50 PTS!',
        inviteSub: 'ចែករំលែកតំណភ្ជាប់ Mini App ទៅមិត្តភក្តិដើម្បីទទួលពិន្ទុប្តូរកូប៉ុង។',
        inviteBtn: '🔗 ចម្លងតំណភ្ជាប់',
        backToShop: 'ត្រឡប់ទៅហាង',
        rewardsHeader: '🎡 រង្វាន់ប្រចាំថ្ងៃ',
        noProducts: 'រកមិនឃើញផលិតផលដែលអ្នកស្វែងរកទេ',
        resetBtn: 'បង្ហាញទាំងអស់វិញ',
        buyNow: 'ទិញឥឡូវ',
        addToCart: 'ដាក់កន្ត្រក',
        selectPlan: 'ជ្រើសរើសកញ្ចប់ (Select Plan)',
        viewCartBtn: 'មើលកន្ត្រក & បញ្ជាទិញ',
        checkoutTitle: 'កន្ត្រកទំនិញ & បញ្ជូនការបញ្ជាទិញ',
        deliveryLabel: 'Telegram @Username ឬ Email សម្រាប់ទទួលគណនី *',
        noteLabel: 'ចំណាំបន្ថែម (ស្រេចចិត្ត / Optional Note)',
        botDirectTitle: 'ផ្ញើទិន្នន័យការបញ្ជាទិញផ្ទាល់',
        botDirectHint: 'មិនបាច់ស្កេន QR ទេ! ពេលចុចបញ្ជាទិញ ទិន្នន័យនឹងផ្ញើទៅកាន់ Telegram Bot ដោយផ្ទាល់ ដើម្បីឱ្យ Admin ទាក់ទង និងបញ្ជូនគណនីជូនអ្នក។',
        grandTotal: 'ទឹកប្រាក់សរុប',
        confirmOrderBtn: 'បញ្ជូនទិន្នន័យចូល Telegram ដោយផ្ទាល់',
        payKhqrBtn: 'ទូទាត់តាម KHQR ឥឡូវនេះ',
        khqrScanHint: 'ស្កេនជាមួយកម្មវិធីធនាគារដែលគាំទ្រ KHQR',
        khqrDownloadBtn: 'ទាញយក QR (Download QR)',
        khqrConfirmBtn: 'ខ្ញុំបានបង់ប្រាក់រួចរាល់ (Confirm)',
        orderSuccessTitle: 'ការបញ្ជាទិញជោគជ័យ!',
        doneBtn: 'រួចរាល់ (Done)',
        startingFrom: 'ចាប់ពី',
        inStockLabel: 'មានស្តុក',
        outStockLabel: 'អស់ស្តុក',
        ordAll: 'ទាំងអស់',
        ordDelivered: '✓ បានប្រគល់',
        ordPending: '⏳ រង់ចាំ',
        orderHelpBtn: 'ត្រូវការជំនួយ?',
        floatCartItems: 'មុខក្នុងកន្ត្រក',
        floatCheckoutBtn: 'ទូទាត់ឥឡូវ →',
        availBalance: 'សមតុល្យកាបូប (Wallet Balance)',
        addFundsBtn: 'បញ្ចូលប្រាក់',
        statOrders: 'ការបញ្ជាទិញ',
        statSpent: 'ចំណាយសរុប',
        statCoupons: 'កូប៉ុងសកម្ម',
        accLuckyWheel: 'បង្វិលកងសំណាងប្រចាំថ្ងៃ (Lucky Wheel)',
        accLuckySub: 'ឈ្នះកូប៉ុងបញ្ចុះតម្លៃ និងពិន្ទុហ្វ្រីរៀងរាល់ថ្ងៃ',
        accStreak: 'កំណត់ត្រាចូលប្រើប្រចាំថ្ងៃ',
        accStreakSub: 'ចុចទទួល +30 PTS ជារៀងរាល់ថ្ងៃ',
        prefsHeading: 'ការកំណត់ & ជម្រើសប្រើប្រាស់ (PREFERENCES)',
        prefCurrency: 'រូបិយប័ណ្ណ (Currency Display)',
        prefCurrencySub: 'បង្ហាញតម្លៃជាដុល្លារ ($) ឬ រៀល (៛)',
        prefAccent: 'ពណ៌ Theme (Accent Color)',
        prefAccentSub: 'ប្តូរពណ៌ប៊ូតុង និងចំណុចលេចធ្លោ',
        prefBg: 'ផ្ទៃខាងក្រោយ Animation (Background)',
        prefBgSub: 'ជ្រើសរើសពណ៌ និងចលនាផ្ទៃខាងក្រោយ Mini App',
        prefLayout: 'ទម្រង់បង្ហាញទំនិញ (Layout)',
        prefLayoutSub: 'ជ្រើសរើសបង្ហាញជាតារាង Grid ឬ List',
        prefHaptic: 'រំញ័រពេលចុច (Haptic Feedback)',
        prefHapticSub: 'ញ័រស្រាលៗពេលចុចប៊ូតុងក្នុង Telegram',
        prefSfx: 'សំឡេងប៊ូតុង (Sound Effects)',
        prefSfxSub: 'សំឡេងស្រទន់ពេលចុចទិញ ឬបង្វិលកង',
        accOrdersLink: 'ប្រវត្តិការបញ្ជាទិញ & គណនី',
        accSupportLink: 'សេវាកម្មជំនួយ ២៤/៧ (Customer Support)',
        accAdminLink: 'ផ្ទាំងគ្រប់គ្រង Admin (Admin Panel PIN)',
        walletTopupTag: 'WALLET TOP-UP',
        walletTitle: 'បញ្ចូលប្រាក់ក្នុងកាបូប (Add Funds)',
        walletCurrLabel: 'សមតុល្យបច្ចុប្បន្ន',
        selectAmountLabel: 'ជ្រើសរើសចំនួនទឹកប្រាក់ (USD):',
        genKhqrBtn: 'បង្កើតកូដ KHQR (Generate KHQR Code)',
        bankRefLabel: 'បញ្ចូល Bank Ref / Transaction ID ក្រោយពេលបង់ប្រាក់:',
        submitRefBtn: '✅ បញ្ជាក់ការបញ្ចូលប្រាក់ (Submit Ref ID)',
        recentDepositsLabel: 'ប្រវត្តិបញ្ចូលប្រាក់ថ្មីៗ (Recent Deposits)',
        suppModalTitle: 'សេវាកម្មអតិថិជន ២៤/៧',
        suppChatBtn: 'ជជែកជាមួយ Admin លើ Telegram',
        suppChannelBtn: 'ឆានែលព័ត៌មានផ្លូវការ',
        faqHeading: 'សំណួរដែលសួរញឹកញាប់ (FAQ)',
        faq1Q: 'តើបង់ប្រាក់រួច ទទួលបានគណនីប៉ុន្មាននាទី?',
        faq1A: 'សម្រាប់គណនី Instant ទទួលបានភ្លាមៗក្នុងប្រវត្តិទិញ (Orders) ឬតាម Telegram Bot ក្នុងរយៈពេល 1-5 នាទី។',
        faq2Q: 'តើមានការធានាយ៉ាងដូចម្តេច?',
        faq2A: 'គ្រប់ផលិតផលមានធានាពេញរយៈពេលដែលបានជ្រើសរើស។ បើមានបញ្ហា Admin នឹងដូរថ្មីជូនភ្លាមដោយឥតគិតថ្លៃ។',
        faq3Q: 'តើអាចបញ្ចូលប្រាក់តាមធនាគារណាខ្លះ?',
        faq3A: 'គាំទ្រគ្រប់ធនាគារកម្ពុជាតាម KHQR (ABA, ACLEDA, Bakong, Wing) រួមទាំង Binance Pay និង USDT (BEP-20)។',
        wheelBadge: 'បង្វិលកងសំណាងប្រចាំថ្ងៃ (LUCKY WHEEL)',
        wheelTitle: 'បង្វិលយកកូដបញ្ចុះតម្លៃ & ពិន្ទុប្តូរគណនីហ្វ្រី!',
        wheelSub: 'បង្វិលហ្វ្រី ១ ដងរៀងរាល់ថ្ងៃ ឬប្រើ 50 ពិន្ទុដើម្បីបង្វិលបន្ថែម។ រង្វាន់អាចយកទៅប្រើពេលបញ្ជាទិញភ្លាមៗ!',
        streakTitle: 'សន្សំពិន្ទុប្រចាំថ្ងៃ (Daily Streak)',
        streakSub: 'ចូលបើក Mini App រាល់ថ្ងៃដើម្បីទទួលពិន្ទុហ្វ្រី!',
        myCouponsTitle: 'កូប៉ុង & រង្វាន់របស់ខ្ញុំ',
        orderHistoryTitle: 'ប្រវត្តិការបញ្ជាទិញ & គណនីដែលទទួលបាន',
        orderHistorySub: 'ព័ត៌មានគណនីត្រូវបានការពារដោយប្រព័ន្ធ Security Masking'
      },
      en: {
        adminBtn: 'Account',
        userBtn: 'Store View',
        cart: 'Cart',
        depositBtn: 'Deposit',
        announcementText: '24/7 Automated Store • Pay via KHQR Bakong & receive your premium account fast with 100% warranty!',
        supportShort: 'Support',
        tabStore: 'Shop',
        tabWallet: 'Wallet',
        tabRewards: 'Spin',
        tabOrders: 'Orders',
        tabSupport: 'Support',
        heroBadge: '24/7 Telegram Bot Order System',
        heroTitle: 'Premium AI & Digital Subscriptions at Best Prices',
        heroSubtitle: 'Order Gemini Advanced, ChatGPT Plus, Claude Pro, CapCut Pro & Netflix — tap Place Order to send your order straight to our Telegram Bot!',
        flashLabel: '⚡ Today Flash Deal',
        spinNowShort: 'SPIN & WIN',
        itemsUnit: 'Items',
        catAll: 'All Products',
        filterInStock: 'In Stock',
        catFav: 'Favorites',
        catAI: 'AI Tools',
        catAccount: 'Accounts',
        catCreative: 'Design & Video',
        catEntertainment: 'Entertainment',
        catKey: 'Software Keys',
        catVpn: 'VPN',
        outStockBanner: 'Out of Stock • Restocking Soon',
        outStockSub: 'Tap "Restock" to save an alert when items return',
        inviteTitle: 'Invite Friends & Earn +50 PTS!',
        inviteSub: 'Share your Mini App referral link with friends to earn bonus points.',
        inviteBtn: '🔗 Copy Invite Link',
        backToShop: 'Back to Shop',
        rewardsHeader: '🎡 Daily Rewards',
        noProducts: 'No products matched your search.',
        resetBtn: 'Show All Products',
        buyNow: 'Buy',
        addToCart: 'Add to Cart',
        selectPlan: 'Choose Subscription Plan',
        viewCartBtn: 'View Cart & Order',
        checkoutTitle: 'Shopping Cart & Send Order',
        deliveryLabel: 'Telegram @Username or Email for Account Delivery *',
        noteLabel: 'Additional Note (Optional)',
        botDirectTitle: 'Direct Telegram Bot Order',
        botDirectHint: 'No QR scan required! Placing your order sends the structured order payload directly to the Telegram Bot so Admin can fulfill it.',
        grandTotal: 'Total Amount',
        confirmOrderBtn: 'Send Order Straight to Telegram',
        payKhqrBtn: 'Pay with KHQR Now',
        khqrScanHint: 'Scan with mobile banking app that supports KHQR',
        khqrDownloadBtn: 'Download QR',
        khqrConfirmBtn: 'I Have Paid (Confirm Order)',
        orderSuccessTitle: 'Order Sent Successfully!',
        doneBtn: 'Done',
        startingFrom: 'From',
        inStockLabel: 'In Stock',
        outStockLabel: 'Out of Stock',
        ordAll: 'All',
        ordDelivered: '✓ Delivered',
        ordPending: '⏳ Pending',
        orderHelpBtn: 'Need Help?',
        floatCartItems: 'items in cart',
        floatCheckoutBtn: 'Checkout →',
        availBalance: 'Available Balance',
        addFundsBtn: 'Add Funds',
        statOrders: 'Orders',
        statSpent: 'Total Spent',
        statCoupons: 'Coupons',
        accLuckyWheel: 'Daily Lucky Wheel (Win Rewards)',
        accLuckySub: 'Spin daily to win discount codes & bonus points',
        accStreak: 'Daily Check-In Streak',
        accStreakSub: 'Claim +30 PTS every day you visit',
        prefsHeading: 'PREFERENCES & OPTIONS',
        prefCurrency: 'Currency Display',
        prefCurrencySub: 'Show prices in USD ($) or Cambodian Riel (៛)',
        prefAccent: 'Accent Color',
        prefAccentSub: 'Personalize buttons and highlights',
        prefBg: 'Animated Background',
        prefBgSub: 'Choose Mini App animated background theme',
        prefLayout: 'Catalog View Layout',
        prefLayoutSub: 'Default product cards display style',
        prefHaptic: 'Haptic Feedback',
        prefHapticSub: 'Vibration on taps and button clicks',
        prefSfx: 'Sound Effects (SFX)',
        prefSfxSub: 'Clean audio feedback on actions',
        accOrdersLink: 'Order History & Deliveries',
        accSupportLink: 'Customer Support 24/7',
        accAdminLink: 'Admin Command Center (PIN)',
        walletTopupTag: 'WALLET TOP-UP',
        walletTitle: 'Add Funds / Deposit',
        walletCurrLabel: 'Current Balance',
        selectAmountLabel: 'Select Amount to Top-Up (USD):',
        genKhqrBtn: 'Generate KHQR Code',
        bankRefLabel: 'Enter Bank Ref / Transaction ID after payment:',
        submitRefBtn: '✅ Submit Ref ID for Verification',
        recentDepositsLabel: 'Recent Deposits',
        suppModalTitle: 'Customer Support 24/7',
        suppChatBtn: 'Chat with Admin on Telegram',
        suppChannelBtn: 'Official Updates Channel',
        faqHeading: 'Frequently Asked Questions',
        faq1Q: 'How fast do I receive my account after paying?',
        faq1A: 'Instant products are delivered right away in Orders or via Telegram Bot within 1-5 minutes.',
        faq2Q: 'How does the replacement warranty work?',
        faq2A: 'All products include full warranty for the chosen duration. Contact Admin anytime for free replacement.',
        faq3Q: 'Which deposit methods are supported?',
        faq3A: 'We support all Cambodian banks via KHQR (ABA, ACLEDA, Bakong, Wing), plus Binance Pay and USDT (BEP-20).',
        wheelBadge: 'DAILY LUCKY WHEEL',
        wheelTitle: 'Spin to Win Discount Coupons & Free Points!',
        wheelSub: 'Get 1 FREE spin every day or use 50 PTS for extra spins. Apply won promo codes when ordering!',
        streakTitle: 'Daily Check-In Streak',
        streakSub: 'Open the Mini App daily to stack bonus points!',
        myCouponsTitle: 'My Coupons & Vouchers',
        orderHistoryTitle: 'Order History & Delivered Credentials',
        orderHistorySub: 'Delivered account secrets are protected with Security Masking'
      }
    };

    const CATEGORY_LABELS = {
      km: { ai: 'ឧបករណ៍ AI', account: 'គណនី', creative: 'កាត់ត & ឌីហ្សាញ', entertainment: 'កម្សាន្ត', key: 'Software Keys', vpn: 'VPN' },
      en: { ai: 'AI Tools', account: 'Accounts', creative: 'Creative & Study', entertainment: 'Entertainment', key: 'Software Keys', vpn: 'VPN' }
    };

    // =========================================================================
    // 5. PERSISTENT PER-USER & ADMIN STORAGE (LOCALSTORAGE + TG CLOUDSTORAGE + SQLITE)
    // =========================================================================
    const USER_STORAGE_PREFIX = (tgUser && tgUser.id !== undefined && tgUser.id !== null && String(tgUser.id).trim() !== '')
      ? `tubstore_u_${String(tgUser.id).trim()}_`
      : 'tubstore_local_';
    const STORE_STORAGE_PREFIX = 'tubstore_store_';

    function uKey(name) { return USER_STORAGE_PREFIX + name; }
    function sKey(name) { return STORE_STORAGE_PREFIX + name; }

    function safeReadRaw(primaryKey, legacyKey) {
      try {
        const val = localStorage.getItem(primaryKey);
        if (val !== null) return val;
        if (legacyKey) {
          const legacyVal = localStorage.getItem(legacyKey);
          if (legacyVal !== null) return legacyVal;
        }
      } catch (e) {}
      return null;
    }

    function safeReadJSON(primaryKey, legacyKey, fallback) {
      const raw = safeReadRaw(primaryKey, legacyKey);
      if (raw === null || raw === '') return fallback;
      try {
        const parsed = JSON.parse(raw);
        return parsed !== null && parsed !== undefined ? parsed : fallback;
      } catch (e) {
        return fallback;
      }
    }

    function safeWriteLS(key, value) {
      try {
        localStorage.setItem(key, value);
      } catch (e) {}
    }

    const CATALOG_SEED_VERSION = '20261215_retail_72items_plus075';
    const DEFAULT_GLOBAL_PROFIT_USD = 0.75;

    function loadGlobalProfitUsd() {
      const raw = safeReadRaw(sKey('global_profit_usd'), null);
      if (raw === null || raw === '') return DEFAULT_GLOBAL_PROFIT_USD;
      const num = parseFloat(raw);
      return Number.isFinite(num) && num >= 0 ? Number(num.toFixed(2)) : DEFAULT_GLOBAL_PROFIT_USD;
    }

    function ensurePlanBasePrices(productsList) {
      if (!Array.isArray(productsList)) return productsList;
      productsList.forEach(prod => {
        if (!prod || !Array.isArray(prod.plans)) return;
        prod.plans.forEach(pl => {
          if (!pl || typeof pl !== 'object') return;
          const curPrice = Number(pl.price);
          if (pl.basePrice === undefined || pl.basePrice === null || !Number.isFinite(Number(pl.basePrice))) {
            pl.basePrice = Number.isFinite(curPrice) ? Number(curPrice.toFixed(2)) : 0;
          } else {
            pl.basePrice = Number(Number(pl.basePrice).toFixed(2));
          }
          const rawOrig = pl.origPrice !== undefined && pl.origPrice !== null ? pl.origPrice : pl.originalPrice;
          if (rawOrig !== undefined && rawOrig !== null && Number(rawOrig) > 0) {
            if (pl.baseOrigPrice === undefined || pl.baseOrigPrice === null || !Number.isFinite(Number(pl.baseOrigPrice))) {
              pl.baseOrigPrice = Number(Number(rawOrig).toFixed(2));
            } else {
              pl.baseOrigPrice = Number(Number(pl.baseOrigPrice).toFixed(2));
            }
          }
        });
      });
      return productsList;
    }

    function applyProfitMarkupToProducts(productsList, profitUsd) {
      const add = Math.max(0, Number(Number(profitUsd || 0).toFixed(2)));
      ensurePlanBasePrices(productsList);
      if (!Array.isArray(productsList)) return productsList;
      productsList.forEach(prod => {
        if (!prod || !Array.isArray(prod.plans)) return;
        prod.plans.forEach(pl => {
          if (!pl || typeof pl !== 'object') return;
          pl.price = Number((Number(pl.basePrice || 0) + add).toFixed(2));
          if (pl.baseOrigPrice !== undefined && pl.baseOrigPrice !== null && Number(pl.baseOrigPrice) > 0) {
            const adjOrig = Number((Number(pl.baseOrigPrice) + add).toFixed(2));
            pl.origPrice = adjOrig;
            if ('originalPrice' in pl) pl.originalPrice = adjOrig;
          }
        });
      });
      return productsList;
    }

    function cloneDefaultProducts() {
      return ensurePlanBasePrices(JSON.parse(JSON.stringify(DEFAULT_PRODUCTS)));
    }

    function loadSavedProducts() {
      const currentSeedVer = safeReadRaw(sKey('catalog_seed_version'), null);
      if (currentSeedVer !== CATALOG_SEED_VERSION) {
        safeWriteLS(sKey('global_profit_usd'), DEFAULT_GLOBAL_PROFIT_USD.toFixed(2));
        const seeded = applyProfitMarkupToProducts(cloneDefaultProducts(), DEFAULT_GLOBAL_PROFIT_USD);
        safeWriteLS(sKey('catalog_seed_version'), CATALOG_SEED_VERSION);
        safeWriteLS(sKey('products'), JSON.stringify(seeded));
        return seeded;
      }
      const savedProfit = loadGlobalProfitUsd();
      const raw = safeReadRaw(sKey('products'), 'nexus_products');
      if (raw === null) {
        return applyProfitMarkupToProducts(cloneDefaultProducts(), savedProfit);
      }
      try {
        const saved = JSON.parse(raw);
        if (Array.isArray(saved)) {
          ensurePlanBasePrices(saved);
          if (savedProfit > 0) {
            applyProfitMarkupToProducts(saved, savedProfit);
          }
          return saved;
        }
      } catch (e) {}
      return applyProfitMarkupToProducts(cloneDefaultProducts(), savedProfit);
    }

    const BASE_ABA_STATIC_KHQR = '00020101021129450016abaakhppxxx@abaa01090108041820208ABA Bank40600006abaP2P0112DFD2EE6CC7F4020901080418203090108041810404Dual5204599953031165802KH5910THANUN ROM6010Phnom Penh6304C6D2';
    const DEFAULT_TEMP_BOT_TOKEN = '';
    const DEFAULT_ADMIN_CHAT_ID = '';
    function loadBotConfig() {
      const parsed = safeReadJSON(sKey('bot_cfg'), 'nexus_bot_cfg', null);
      if (!parsed || typeof parsed !== 'object') {
        return { token: DEFAULT_TEMP_BOT_TOKEN, chatId: DEFAULT_ADMIN_CHAT_ID, webhookUrl: '', bakongToken: '' };
      }
      return {
        token: parsed.token || DEFAULT_TEMP_BOT_TOKEN,
        chatId: parsed.chatId || DEFAULT_ADMIN_CHAT_ID,
        webhookUrl: parsed.webhookUrl || '',
        bakongToken: parsed.bakongToken || ''
      };
    }

    function getAdminAuthHeaders() {
      return {
        'Content-Type': 'application/json',
        'X-Admin-Pin': String((typeof state !== 'undefined' && state && state.adminPin) ? state.adminPin : '')
      };
    }

    async function syncBackendTelegramConfig() {
      if (!state || !state.adminUnlocked) return;
      try {
        const resp = await fetch(apiUrl('/api/config/telegram'), {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          cache: 'no-store',
          body: JSON.stringify({
            bot_token: state.botConfig.token || '',
            chat_id: state.botConfig.chatId || DEFAULT_ADMIN_CHAT_ID,
            bakong_token: state.botConfig.bakongToken || ''
          })
        });
        if (resp.status === 401) {
          showToast('🚫 Telegram Config មិនអាចរក្សាទុកបានទេ: Invalid Admin PIN!', '❌');
        }
      } catch (e) {}
    }

    function loadKhqrConfig() {
      const parsed = safeReadJSON(sKey('khqr_cfg'), 'nexus_khqr_cfg', null);
      if (!parsed || typeof parsed !== 'object') {
        return { baseKhqr: BASE_ABA_STATIC_KHQR, merchantName: 'Tubstore', qrEnabled: false };
      }
      const rawBase = (parsed.baseKhqr || '').trim();
      const rawName = (parsed.merchantName || '').trim();
      return {
        baseKhqr: rawBase && rawBase.startsWith('000201') ? rawBase : BASE_ABA_STATIC_KHQR,
        merchantName: (!rawName || rawName === 'NEXUS KH') ? 'Tubstore' : rawName,
        qrEnabled: parsed.qrEnabled === true
      };
    }

    let qrToggleInFlight = false;

    async function syncPublicPaymentConfig() {
      try {
        const resp = await fetch(apiUrl('/api/config/public'), { cache: 'no-store' });
        const data = await resp.json();
        if (resp.ok && data && typeof data.qr_enabled === 'boolean') {
          if (qrToggleInFlight) return;
          state.khqrConfig.qrEnabled = data.qr_enabled;
          safeWriteLS(sKey('khqr_cfg'), JSON.stringify(state.khqrConfig));
          updateAdminQrToggleUI();
      updateGlobalProfitUI();
          renderCartItems();
          if (typeof activeProduct !== 'undefined' && activeProduct) {
            renderProductModalContent();
          }
        }
      } catch (e) {}
    }

    function loadWalletCfg() {
      const parsed = safeReadJSON(sKey('wallet_cfg'), 'nexus_wallet_cfg', null);
      if (!parsed || typeof parsed !== 'object') {
        return { binanceId: '123456789', usdtAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F', supportHandle: '@RomThanun', channelHandle: '@RomThanun' };
      }
      const s = (parsed.supportHandle || '').trim();
      const c = (parsed.channelHandle || '').trim();
      return {
        binanceId: parsed.binanceId || '123456789',
        usdtAddress: parsed.usdtAddress || '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
        supportHandle: (!s || s === '@AriyakStore_bot') ? '@RomThanun' : s,
        channelHandle: (!c || c === '@AriyakStoreUpdate') ? '@RomThanun' : c
      };
    }

    function loadSavedBgTheme() {
      const saved = safeReadRaw(uKey('bg_theme'), 'nexus_bg_theme');
      return saved || 'christmas';
    }

    function loadCheckedInDate() {
      return safeReadRaw(uKey('checked_in_date'), 'nexus_checked_in_date') || '';
    }

    function loadSavedNumber(name, legacyKey, fallback, isFloat = false) {
      const raw = safeReadRaw(uKey(name), legacyKey);
      if (raw === null || raw === '') return fallback;
      const num = isFloat ? parseFloat(raw) : parseInt(raw, 10);
      return Number.isFinite(num) ? num : fallback;
    }

    const initialCheckedInDate = loadCheckedInDate();

    let state = {
      lang: safeReadRaw(uKey('lang'), 'nexus_lang') === 'en' ? 'en' : 'km',
      currency: safeReadRaw(uKey('currency'), 'nexus_currency') === 'KHR' ? 'KHR' : 'USD',
      viewMode: safeReadRaw(uKey('view_mode'), 'nexus_view_mode') === 'list' ? 'list' : 'grid',
      accentTheme: safeReadRaw(uKey('accent'), 'nexus_accent') || 'orange',
      bgTheme: loadSavedBgTheme(),
      hapticEnabled: safeReadRaw(uKey('haptic'), 'nexus_haptic') !== 'false',
      sfxEnabled: safeReadRaw(uKey('sfx'), 'nexus_sfx') !== 'false',
      role: 'user',
      adminUnlocked: false,
      adminPin: safeReadRaw(sKey('admin_pin'), 'nexus_admin_pin') || '1234',
      category: 'all',
      filterInStockOnly: false,
      orderFilter: 'all',
      favorites: safeReadJSON(uKey('favorites'), 'nexus_favorites', []),
      restockAlerts: safeReadJSON(uKey('restock_alerts'), 'nexus_restock_alerts', []),
      walletBalance: loadSavedNumber('wallet_balance', 'nexus_wallet_balance', 0, true),
      deposits: safeReadJSON(uKey('deposits'), 'nexus_deposits', []),
      products: loadSavedProducts(),
      globalProfitUsd: loadGlobalProfitUsd(),
      storeVersion: parseInt(safeReadRaw(sKey('store_version'), null) || '0', 10) || 0,
      cart: safeReadJSON(uKey('cart'), 'nexus_cart', []),
      orders: safeReadJSON(uKey('orders'), 'nexus_orders', []),
      points: loadSavedNumber('points', 'nexus_points', 120, false),
      freeSpins: loadSavedNumber('free_spins', 'nexus_free_spins', 1, false),
      streakDays: loadSavedNumber('streak_days', 'nexus_streak_days', 3, false),
      checkedInDate: initialCheckedInDate,
      checkedInToday: initialCheckedInDate === new Date().toDateString(),
      coupons: safeReadJSON(uKey('coupons'), 'nexus_coupons', [{ code: 'WELCOME10', label: '10% OFF First Order', type: 'percent', value: 10 }]),
      appliedCoupon: null,
      revealSecrets: false,
      lastOrderTime: 0,
      botConfig: loadBotConfig(),
      khqrConfig: loadKhqrConfig(),
      walletCfg: loadWalletCfg(),
      externalSync: {
        enabled: false,
        url: '',
        authType: 'bearer',
        markupPct: 0,
        count: 0,
        lastSync: '',
        hasApiKey: false
      },
      auditLogs: safeReadJSON(sKey('audit_logs'), 'nexus_audit_logs', [])
    };

    // Unified Per-User Persistence (localStorage + Telegram CloudStorage backup)
    let _tgCloudTimer = null;

    function getTgCloudStorage() {
      const liveTg = (window.Telegram && window.Telegram.WebApp) ? window.Telegram.WebApp : tg;
      if (liveTg && liveTg.CloudStorage && typeof liveTg.CloudStorage.setItem === 'function' && typeof liveTg.CloudStorage.getItems === 'function') {
        return liveTg.CloudStorage;
      }
      return null;
    }

    function syncUserStateToTelegramCloud() {
      const cs = getTgCloudStorage();
      if (!cs) return;
      if (_tgCloudTimer) clearTimeout(_tgCloudTimer);
      _tgCloudTimer = setTimeout(() => {
        try {
          const prefsStr = JSON.stringify({
            lang: state.lang,
            currency: state.currency,
            bgTheme: state.bgTheme,
            accentTheme: state.accentTheme,
            viewMode: state.viewMode,
            hapticEnabled: state.hapticEnabled,
            sfxEnabled: state.sfxEnabled,
            favorites: (state.favorites || []).slice(0, 60),
            restockAlerts: (state.restockAlerts || []).slice(0, 60)
          });
          const rewardsStr = JSON.stringify({
            points: state.points,
            freeSpins: state.freeSpins,
            streakDays: state.streakDays,
            checkedInDate: state.checkedInDate || '',
            walletBalance: state.walletBalance,
            coupons: (state.coupons || []).slice(0, 20),
            deposits: (state.deposits || []).slice(0, 10)
          });
          const cartStr = JSON.stringify((state.cart || []).slice(0, 20));
          const ordersStr = JSON.stringify((state.orders || []).slice(0, 12));

          if (prefsStr.length <= 4000) cs.setItem('ts_prefs', prefsStr, () => {});
          if (rewardsStr.length <= 4000) cs.setItem('ts_rewards', rewardsStr, () => {});
          if (cartStr.length <= 4000) cs.setItem('ts_cart', cartStr, () => {});
          if (ordersStr.length <= 4000) cs.setItem('ts_orders', ordersStr, () => {});
        } catch (e) {}
      }, 250);
    }

    function saveUserState(syncCloud = true) {
      safeWriteLS(uKey('initialized'), '1');
      safeWriteLS(uKey('cart'), JSON.stringify(state.cart || []));
      safeWriteLS(uKey('orders'), JSON.stringify(state.orders || []));
      safeWriteLS(uKey('favorites'), JSON.stringify(state.favorites || []));
      safeWriteLS(uKey('restock_alerts'), JSON.stringify(state.restockAlerts || []));
      safeWriteLS(uKey('lang'), state.lang);
      safeWriteLS(uKey('currency'), state.currency);
      safeWriteLS(uKey('bg_theme'), state.bgTheme);
      safeWriteLS(uKey('accent'), state.accentTheme);
      safeWriteLS(uKey('view_mode'), state.viewMode);
      safeWriteLS(uKey('haptic'), String(state.hapticEnabled));
      safeWriteLS(uKey('sfx'), String(state.sfxEnabled));
      safeWriteLS(uKey('points'), String(state.points));
      safeWriteLS(uKey('free_spins'), String(state.freeSpins));
      safeWriteLS(uKey('streak_days'), String(state.streakDays));
      safeWriteLS(uKey('checked_in_date'), state.checkedInDate || '');
      safeWriteLS(uKey('coupons'), JSON.stringify(state.coupons || []));
      safeWriteLS(uKey('wallet_balance'), String(state.walletBalance));
      safeWriteLS(uKey('deposits'), JSON.stringify(state.deposits || []));

      if (syncCloud) {
        syncUserStateToTelegramCloud();
      }
    }

    function hydrateFromTelegramCloudStorage() {
      const cs = getTgCloudStorage();
      if (!cs) return;
      const hasLocalUser = safeReadRaw(uKey('initialized'), null) === '1';
      try {
        cs.getItems(['ts_prefs', 'ts_rewards', 'ts_cart', 'ts_orders'], (err, values) => {
          if (err || !values || typeof values !== 'object') return;
          let changed = false;

          if (!hasLocalUser && values.ts_prefs) {
            try {
              const p = JSON.parse(values.ts_prefs);
              if (p.lang === 'km' || p.lang === 'en') state.lang = p.lang;
              if (p.currency === 'USD' || p.currency === 'KHR') state.currency = p.currency;
              if (p.bgTheme) state.bgTheme = p.bgTheme;
              if (p.accentTheme) state.accentTheme = p.accentTheme;
              if (p.viewMode === 'grid' || p.viewMode === 'list') state.viewMode = p.viewMode;
              if (typeof p.hapticEnabled === 'boolean') state.hapticEnabled = p.hapticEnabled;
              if (typeof p.sfxEnabled === 'boolean') state.sfxEnabled = p.sfxEnabled;
              if (Array.isArray(p.favorites)) state.favorites = p.favorites;
              if (Array.isArray(p.restockAlerts)) state.restockAlerts = p.restockAlerts;
              changed = true;
            } catch (e) {}
          }

          if (!hasLocalUser && values.ts_rewards) {
            try {
              const r = JSON.parse(values.ts_rewards);
              if (Number.isFinite(Number(r.points))) state.points = Number(r.points);
              if (Number.isFinite(Number(r.freeSpins))) state.freeSpins = Number(r.freeSpins);
              if (Number.isFinite(Number(r.streakDays))) state.streakDays = Number(r.streakDays);
              if (typeof r.checkedInDate === 'string') {
                state.checkedInDate = r.checkedInDate;
                state.checkedInToday = r.checkedInDate === new Date().toDateString();
              }
              if (Number.isFinite(Number(r.walletBalance))) state.walletBalance = Number(r.walletBalance);
              if (Array.isArray(r.coupons) && r.coupons.length > 0) state.coupons = r.coupons;
              if (Array.isArray(r.deposits)) state.deposits = r.deposits;
              changed = true;
            } catch (e) {}
          }

          if ((!hasLocalUser || state.cart.length === 0) && values.ts_cart) {
            try {
              const c = JSON.parse(values.ts_cart);
              if (Array.isArray(c) && c.length > 0) {
                state.cart = c;
                changed = true;
              }
            } catch (e) {}
          }

          if ((!hasLocalUser || state.orders.length === 0) && values.ts_orders) {
            try {
              const o = JSON.parse(values.ts_orders);
              if (Array.isArray(o) && o.length > 0) {
                state.orders = o;
                changed = true;
              }
            } catch (e) {}
          }

          if (changed) {
            saveUserState(false);
            if (document.getElementById('lang-flag')) document.getElementById('lang-flag').textContent = state.lang === 'km' ? '🇰🇭' : '🇺🇸';
            if (document.getElementById('lang-label')) document.getElementById('lang-label').textContent = state.lang === 'km' ? 'ខ្មែរ' : 'EN';
            if (document.getElementById('fav-count-pill')) document.getElementById('fav-count-pill').textContent = state.favorites.length;
            updatePreferencesUI();
            updateAllBalances();
            applyTranslations();
            renderProducts();
            updateCartBadges();
            renderCartItems();
            updateRewardsUI();
            renderOrderHistory();
            renderAccountView();
          }
        });
      } catch (e) {}
    }

    let adminSaveInFlight = false;
    let liveStoreSyncTimer = null;
    let lastLiveSyncFocusAt = 0;

    async function pushAdminStoreToServer(options = {}) {
      const payload = options.reset
        ? { reset: true }
        : {
            products: state.products || [],
            globalProfitUsd: Number(state.globalProfitUsd || 0),
            khqrConfig: state.khqrConfig,
            walletCfg: state.walletCfg
          };

      adminSaveInFlight = true;
      try {
        const resp = await fetch(apiUrl('/api/store/admin-save'), {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          cache: 'no-store',
          body: JSON.stringify(payload)
        });
        const data = await resp.json().catch(() => null);
        if (resp.status === 401) {
          const msg = (data && data.error) || 'Invalid Admin PIN';
          showToast(`🚫 រក្សាទុកបរាជ័យ (${msg}) — សូមដោះសោ Admin ម្តងទៀត!`, '❌');
          return { ok: false, status: 401, error: msg };
        }
        if (resp.ok && data && data.ok) {
          if (data.version) {
            state.storeVersion = Number(data.version);
            safeWriteLS(sKey('store_version'), String(state.storeVersion));
          }
          safeWriteLS(sKey('products'), JSON.stringify(state.products || []));
          safeWriteLS(sKey('global_profit_usd'), Number(state.globalProfitUsd || 0).toFixed(2));
          safeWriteLS(sKey('khqr_cfg'), JSON.stringify(state.khqrConfig || {}));
          safeWriteLS(sKey('wallet_cfg'), JSON.stringify(state.walletCfg || {}));
          return { ok: true, version: state.storeVersion };
        }
        const errMsg = (data && data.error) || `HTTP ${resp.status}`;
        showToast(`❌ រក្សាទុកទៅ Server បរាជ័យ (${errMsg}) — ការកែប្រែមិនទាន់លោតទៅ User ផ្សេងទេ!`, '❌');
        return { ok: false, status: resp.status, error: errMsg };
      } catch (e) {
        showToast('❌ មិនអាចភ្ជាប់ទៅ Server (/api/store/admin-save) — ការកែប្រែរក្សាទុកបានតែលើឧបករណ៍នេះទេ!', '❌');
        return { ok: false, error: 'backend_unreachable' };
      } finally {
        adminSaveInFlight = false;
      }
    }

    const pushAdminStoreToBackend = pushAdminStoreToServer;

    async function saveStoreConfigToBackend(patch) {
      try {
        const resp = await fetch(apiUrl('/api/config/store-data'), {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          cache: 'no-store',
          body: JSON.stringify(patch)
        });
        const data = await resp.json().catch(() => null);
        if (resp.ok && data && data.version) {
          state.storeVersion = Number(data.version);
          safeWriteLS(sKey('store_version'), String(state.storeVersion));
        }
      } catch (e) {}
    }

    async function saveAdminProductsPersist() {
      safeWriteLS(sKey('products'), JSON.stringify(state.products || []));
      safeWriteLS(sKey('global_profit_usd'), Number(state.globalProfitUsd || 0).toFixed(2));
      return await pushAdminStoreToServer();
    }

    function reconcileCartWithLatestProducts() {
      if (!Array.isArray(state.cart) || state.cart.length === 0) return false;
      let changed = false;
      state.cart.forEach(item => {
        const prod = state.products.find(p => p.id === item.productId);
        if (!prod || !Array.isArray(prod.plans)) return;
        const plan = prod.plans.find(pl => pl.id === item.planId) || prod.plans[0];
        if (!plan) return;
        const nextPrice = Number(plan.price);
        if (Number.isFinite(nextPrice) && Math.abs(Number(item.price) - nextPrice) > 0.001) {
          item.price = nextPrice;
          changed = true;
        }
        if (prod.name && item.productName !== prod.name) {
          item.productName = prod.name;
          changed = true;
        }
      });
      if (changed) {
        saveUserState(false);
      }
      return changed;
    }

    async function syncPublicStoreFromBackend(isBackgroundPoll = false) {
      if (adminSaveInFlight || qrToggleInFlight) return false;
      if (isBackgroundPoll && typeof editingProductIdx !== 'undefined' && editingProductIdx >= 0) {
        return false;
      }
      try {
        const resp = await fetch(apiUrl(`/api/store/public?t=${Date.now()}`), { cache: 'no-store' });
        if (!resp.ok) return false;
        const data = await resp.json().catch(() => null);
        if (!data || !data.ok) return false;

        const prevVer = Number(state.storeVersion || 0);
        const serverVer = Number(data.version || 0);
        const hasServerProducts = Array.isArray(data.products) && data.products.length > 0;
        const shouldForceReplace = (!isBackgroundPoll && (hasServerProducts || serverVer > 0)) || (serverVer > prevVer) || (serverVer > 0 && serverVer !== prevVer);

        if (!shouldForceReplace) {
          return false;
        }

        // Force-replace Global Profit USD from server
        if (typeof data.globalProfitUsd === 'number' && Number.isFinite(data.globalProfitUsd) && data.globalProfitUsd >= 0) {
          state.globalProfitUsd = Number(data.globalProfitUsd.toFixed(2));
          safeWriteLS(sKey('global_profit_usd'), state.globalProfitUsd.toFixed(2));
        }

        // Force-replace Global Products from server
        if (Array.isArray(data.products) && data.products.length > 0) {
          state.products = applyProfitMarkupToProducts(data.products, state.globalProfitUsd);
          safeWriteLS(sKey('products'), JSON.stringify(state.products));
        } else if (data.products === null && serverVer > prevVer) {
          state.products = applyProfitMarkupToProducts(cloneDefaultProducts(), state.globalProfitUsd);
          safeWriteLS(sKey('products'), JSON.stringify(state.products));
        } else if (data.products === null) {
          applyProfitMarkupToProducts(state.products, state.globalProfitUsd);
        }

        // Force-replace Global KHQR & QR Toggle config from server
        if (data.khqrConfig && typeof data.khqrConfig === 'object' && !qrToggleInFlight) {
          const mergedKhqr = { ...state.khqrConfig, ...data.khqrConfig };
          if (!mergedKhqr.baseKhqr || !String(mergedKhqr.baseKhqr).startsWith('000201')) {
            mergedKhqr.baseKhqr = state.khqrConfig.baseKhqr || BASE_ABA_STATIC_KHQR;
          }
          if (!mergedKhqr.merchantName) {
            mergedKhqr.merchantName = state.khqrConfig.merchantName || 'Tubstore';
          }
          state.khqrConfig = mergedKhqr;
          safeWriteLS(sKey('khqr_cfg'), JSON.stringify(state.khqrConfig));
          const khqrInp = document.getElementById('cfg-base-khqr');
          if (khqrInp && document.activeElement !== khqrInp) khqrInp.value = state.khqrConfig.baseKhqr;
          const merchInp = document.getElementById('cfg-merchant-name');
          if (merchInp && document.activeElement !== merchInp) merchInp.value = state.khqrConfig.merchantName;
        }

        // Force-replace Global Support / Wallet handles from server
        if (data.walletCfg && typeof data.walletCfg === 'object') {
          state.walletCfg = { ...state.walletCfg, ...data.walletCfg };
          safeWriteLS(sKey('wallet_cfg'), JSON.stringify(state.walletCfg));
          const bInp = document.getElementById('cfg-binance-id');
          if (bInp && document.activeElement !== bInp) bInp.value = state.walletCfg.binanceId || '';
          const uInp = document.getElementById('cfg-usdt-address');
          if (uInp && document.activeElement !== uInp) uInp.value = state.walletCfg.usdtAddress || '';
          const sInp = document.getElementById('cfg-support-handle');
          if (sInp && document.activeElement !== sInp) sInp.value = state.walletCfg.supportHandle || '@RomThanun';
          const cInp = document.getElementById('cfg-channel-handle');
          if (cInp && document.activeElement !== cInp) cInp.value = state.walletCfg.channelHandle || '@RomThanun';
          syncSupportLinks();
        }

        if (serverVer > 0) {
          state.storeVersion = serverVer;
          safeWriteLS(sKey('store_version'), String(serverVer));
        }

        reconcileCartWithLatestProducts();
        updateAdminQrToggleUI();
        updateGlobalProfitUI();
        renderQuickBrandStrip();
        renderProducts();
        renderAdminProducts();
        renderAdminDashboard();
        updateCartBadges();
        renderCartItems();
        if (typeof activeProduct !== 'undefined' && activeProduct) {
          const refreshed = state.products.find(p => p.id === activeProduct.id);
          if (refreshed) {
            activeProduct = refreshed;
            renderProductModalContent();
          }
        }

        if (isBackgroundPoll && prevVer > 0 && serverVer > prevVer && state.role !== 'admin') {
          showToast(
            state.lang === 'km'
              ? '✨ ហាងទើបត្រូវបានអាប់ដេតតម្លៃ និងស្តុកថ្មី!'
              : '✨ Store prices & stock just updated!',
            '🔄'
          );
        }
        return true;
      } catch (e) {
        return false;
      }
    }

    function startLiveStoreSync() {
      if (liveStoreSyncTimer) clearInterval(liveStoreSyncTimer);
      liveStoreSyncTimer = setInterval(() => {
        if (!document.hidden) {
          syncPublicStoreFromBackend(true);
        }
      }, 4000);

      window.addEventListener('focus', () => {
        const now = Date.now();
        if (now - lastLiveSyncFocusAt >= 2000) {
          lastLiveSyncFocusAt = now;
          syncPublicStoreFromBackend(true);
        }
      });
    }

    async function loadStoreDataFromBackend() {
      try {
        const resp = await fetch(apiUrl(`/api/config/store-data?t=${Date.now()}`), { cache: 'no-store' });
        if (!resp.ok) return;
        const data = await resp.json();
        if (!data || !data.ok) return;

        if (data.external_sync && typeof data.external_sync === 'object') {
          state.externalSync = {
            enabled: Boolean(data.external_sync.enabled),
            url: String(data.external_sync.url || ''),
            authType: String(data.external_sync.auth_type || 'bearer'),
            markupPct: Number(data.external_sync.markup_pct || 0),
            count: Number(data.external_sync.count || 0),
            lastSync: String(data.external_sync.last_sync || ''),
            hasApiKey: Boolean(data.external_sync.has_api_key)
          };
          updateExternalApiStatusUI();
        }
      } catch (e) {}
    }

    function addAuditLog(action, detail) {
      const entry = {
        time: new Date().toLocaleTimeString('en-GB'),
        action,
        detail
      };
      state.auditLogs.unshift(entry);
      if (state.auditLogs.length > 40) state.auditLogs.pop();
      safeWriteLS(sKey('audit_logs'), JSON.stringify(state.auditLogs));
      renderAuditLogs();
    }

    // =========================================================================
    // 5B. SOUND EFFECTS (WEB AUDIO), HAPTICS & CURRENCY / PREFERENCES HELPERS
    // =========================================================================
    let audioCtx = null;
    function playSfx(type = 'tap') {
      if (!state.sfxEnabled) return;
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!audioCtx) audioCtx = new Ctx();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        const now = audioCtx.currentTime;
        if (type === 'success' || type === 'win') {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.14);
          gain.gain.setValueAtTime(0.08, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
          osc.start(now);
          osc.stop(now + 0.25);
        } else {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(640, now);
          gain.gain.setValueAtTime(0.04, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
          osc.start(now);
          osc.stop(now + 0.07);
        }
      } catch (e) {}
    }

    function triggerHaptic(type = 'light') {
      if (!state.hapticEnabled || !tg || !tg.HapticFeedback) return;
      try {
        if (type === 'selection') tg.HapticFeedback.selectionChanged();
        else if (type === 'success' || type === 'warning' || type === 'error') tg.HapticFeedback.notificationOccurred(type);
        else tg.HapticFeedback.impactOccurred(type);
      } catch (e) {}
    }

    function formatMoney(usd) {
      const val = Number(usd) || 0;
      if (state.currency === 'KHR') {
        return Math.round(val * EXCHANGE_RATE).toLocaleString('en-US') + ' ៛';
      }
      return '$' + val.toFixed(2);
    }

    function formatAltMoney(usd) {
      const val = Number(usd) || 0;
      if (state.currency === 'KHR') {
        return '$' + val.toFixed(2);
      }
      return Math.round(val * EXCHANGE_RATE).toLocaleString('en-US') + ' ៛';
    }

    function updateAllBalances() {
      const balStr = formatMoney(state.walletBalance);
      const khrStr = '≈ ' + formatAltMoney(state.walletBalance);
      const hBal = document.getElementById('header-balance-val');
      if (hBal) hBal.textContent = balStr;
      const aBal = document.getElementById('acc-balance-val');
      if (aBal) aBal.textContent = balStr;
      const aKhr = document.getElementById('acc-balance-khr');
      if (aKhr) aKhr.textContent = khrStr;
      const wBal = document.getElementById('wallet-modal-bal');
      if (wBal) wBal.textContent = balStr;
    }

    function applyAccentTheme(color) {
      const allowed = ['orange', 'blue', 'emerald', 'violet', 'rose'];
      const chosen = allowed.includes(color) ? color : 'orange';
      state.accentTheme = chosen;
      document.body.setAttribute('data-accent', chosen);
      document.querySelectorAll('[data-accent-pick]').forEach(btn => {
        if (btn.getAttribute('data-accent-pick') === chosen) {
          btn.classList.add('ring-2', 'ring-stone-900', 'scale-110');
        } else {
          btn.classList.remove('ring-2', 'ring-stone-900', 'scale-110');
        }
      });
    }

    function setAccentTheme(color) {
      applyAccentTheme(color);
      saveUserState();
      playSfx('tap');
      triggerHaptic('selection');
      showToast(state.lang === 'km' ? 'បានប្តូរពណ៌ Theme!' : 'Accent color updated!', '🎨');
    }

    function setCurrency(curr) {
      state.currency = curr === 'KHR' ? 'KHR' : 'USD';
      saveUserState();
      updatePreferencesUI();
      updateAllBalances();
      renderProducts();
      renderCartItems();
      updateCartBadges();
      renderAccountView();
      playSfx('tap');
      triggerHaptic('selection');
      showToast(state.currency === 'KHR' ? 'ប្តូរទៅជា KHR (៛)' : 'Switched to USD ($)', '💱');
    }

    function setViewMode(mode) {
      state.viewMode = mode === 'list' ? 'list' : 'grid';
      saveUserState();
      updatePreferencesUI();
      renderProducts();
      playSfx('tap');
      triggerHaptic('selection');
    }

    function toggleViewMode() {
      setViewMode(state.viewMode === 'grid' ? 'list' : 'grid');
    }

    function toggleHaptic() {
      state.hapticEnabled = !state.hapticEnabled;
      saveUserState();
      updatePreferencesUI();
      triggerHaptic('light');
    }

    function toggleSfx() {
      state.sfxEnabled = !state.sfxEnabled;
      saveUserState();
      updatePreferencesUI();
      if (state.sfxEnabled) playSfx('tap');
    }

    function updatePreferencesUI() {
      const usdBtn = document.getElementById('pref-curr-usd');
      const khrBtn = document.getElementById('pref-curr-khr');
      if (usdBtn && khrBtn) {
        usdBtn.className = state.currency === 'USD'
          ? 'px-3 py-1 rounded-full text-xs font-extrabold accent-gradient text-white transition'
          : 'px-3 py-1 rounded-full text-xs font-bold text-stone-600 transition';
        khrBtn.className = state.currency === 'KHR'
          ? 'px-3 py-1 rounded-full text-xs font-extrabold accent-gradient text-white transition'
          : 'px-3 py-1 rounded-full text-xs font-bold text-stone-600 transition';
      }

      const gridBtn = document.getElementById('pref-view-grid');
      const listBtn = document.getElementById('pref-view-list');
      if (gridBtn && listBtn) {
        gridBtn.className = state.viewMode === 'grid'
          ? 'px-3 py-1 rounded-full text-xs font-extrabold accent-gradient text-white transition'
          : 'px-3 py-1 rounded-full text-xs font-bold text-stone-600 transition';
        listBtn.className = state.viewMode === 'list'
          ? 'px-3 py-1 rounded-full text-xs font-extrabold accent-gradient text-white transition'
          : 'px-3 py-1 rounded-full text-xs font-bold text-stone-600 transition';
      }

      const layoutIcon = document.getElementById('catalog-layout-icon');
      if (layoutIcon) {
        layoutIcon.setAttribute('data-lucide', state.viewMode === 'grid' ? 'list' : 'layout-grid');
        safeCreateIcons();
      }

      const hBtn = document.getElementById('toggle-haptic-btn');
      if (hBtn) hBtn.classList.toggle('on', state.hapticEnabled);

      const sBtn = document.getElementById('toggle-sfx-btn');
      if (sBtn) sBtn.classList.toggle('on', state.sfxEnabled);

      applyAccentTheme(state.accentTheme);
      applyBgTheme(state.bgTheme);
    }

    const BG_THEMES = ['christmas', 'aurora', 'ocean', 'sunset', 'cyber'];
    const BG_LABELS = {
      christmas: '🎄 Pixel Xmas',
      aurora: '✨ Aurora',
      ocean: '🌊 Ocean',
      sunset: '🌅 Sunset',
      cyber: '🌌 Neon Dark'
    };
    const BG_ICONS = {
      christmas: '🎄',
      aurora: '✨',
      ocean: '🌊',
      sunset: '🌅',
      cyber: '🌌'
    };

    let renderBgStaticFrame = null;

    function applyBgTheme(theme) {
      const chosen = BG_THEMES.includes(theme) ? theme : 'christmas';
      state.bgTheme = chosen;
      document.body.setAttribute('data-bg', chosen);
      const hdrIcon = document.getElementById('header-bg-icon');
      if (hdrIcon) hdrIcon.textContent = BG_ICONS[chosen] || '🎄';
      document.querySelectorAll('[data-bg-pick]').forEach(btn => {
        const isOn = btn.getAttribute('data-bg-pick') === chosen;
        btn.className = isOn
          ? 'px-2.5 py-1.5 rounded-full text-[11px] font-extrabold accent-gradient text-white transition'
          : 'px-2.5 py-1.5 rounded-full text-[11px] font-bold border border-stone-200 bg-white text-stone-700 transition';
      });
      if (typeof renderBgStaticFrame === 'function') {
        renderBgStaticFrame();
      }
    }

    function setBgTheme(theme) {
      applyBgTheme(theme);
      saveUserState();
      playSfx('tap');
      triggerHaptic('selection');
      showToast(`${BG_LABELS[state.bgTheme] || theme}`, BG_ICONS[state.bgTheme] || '🎄');
    }

    function cycleBgTheme() {
      const idx = BG_THEMES.indexOf(state.bgTheme);
      const next = BG_THEMES[(idx + 1) % BG_THEMES.length];
      setBgTheme(next);
    }

    function initBgParticles() {
      const bgCanvas = document.getElementById('bg-particles-canvas');
      if (!bgCanvas) return;
      const bgCtx = bgCanvas.getContext('2d');
      if (!bgCtx) return;

      const ovCanvas = document.getElementById('xmas-overlay-canvas');
      const ovCtx = ovCanvas ? ovCanvas.getContext('2d') : null;

      const reducedMotion = Boolean(
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );

      const palettes = {
        aurora: ['rgba(99,102,241,0.35)', 'rgba(236,72,153,0.28)', 'rgba(6,182,212,0.30)', 'rgba(255,255,255,0.65)'],
        ocean: ['rgba(14,165,233,0.35)', 'rgba(20,184,166,0.32)', 'rgba(99,102,241,0.25)', 'rgba(255,255,255,0.65)'],
        sunset: ['rgba(244,63,94,0.32)', 'rgba(249,115,22,0.32)', 'rgba(168,85,247,0.26)', 'rgba(255,255,255,0.65)'],
        cyber: ['rgba(167,139,250,0.45)', 'rgba(34,211,238,0.42)', 'rgba(244,114,182,0.38)', 'rgba(255,255,255,0.55)']
      };

      // =====================================================================
      // 2D RETRO PIXEL ART CHRISTMAS SPRITE MATRICES (Crisp Square Pixels)
      // =====================================================================
      const XMAS_PAL = {
        W: '#FFFFFF',
        I: '#CBD5E1',
        S: '#93C5FD',
        R: '#EF4444',
        D: '#B91C1C',
        G: '#22C55E',
        E: '#15803D',
        F: '#14532D',
        Y: '#FACC15',
        L: '#FEF08A',
        B: '#38BDF8',
        C: '#0284C7',
        P: '#F472B6',
        O: '#F97316',
        T: '#78350F',
        N: '#92400E',
        A: '#D97706',
        K: '#0F172A',
        H: '#334155',
        U: '#FED7AA'
      };

      const SPRITE_MOON = [
        '...LLL...',
        '..LLLW...',
        '.LLL.....',
        '.LL......',
        '.LL......',
        '.LL......',
        '.LLL.....',
        '..LLLW...',
        '...LLL...'
      ];

      const SPRITE_TREE_A = [
        '......Y......',
        '.....YLY.....',
        '......Y......',
        '.....GGG.....',
        '....GEGEG....',
        '...GREEBGG...',
        '..FFEEEEEFF..',
        '....GEGEG....',
        '...GEEYEEG...',
        '..GPEEEEERG..',
        '.FFEEEEEEEFF.',
        '...GEEEEEG...',
        '..GBEEREEYG..',
        '.GEYEEEEEPGG.',
        'WFEEEEEEEEEFW',
        '.....TTT.....',
        '.....TTT.....'
      ];

      const SPRITE_TREE_B = [
        '......L......',
        '.....LYL.....',
        '......L......',
        '.....GGG.....',
        '....GEGEG....',
        '...GYEEPRG...',
        '..FFEEEEEFF..',
        '....GEGEG....',
        '...GEEBEEG...',
        '..GREEEEEYG..',
        '.FFEEEEEEEFF.',
        '...GEEEEEG...',
        '..GYEEPEEBG..',
        '.GEBEEEEERGG.',
        'WFEEEEEEEEEFW',
        '.....TTT.....',
        '.....TTT.....'
      ];

      const SPRITE_SNOWMAN = [
        '...KKKKK...',
        '...KHHHK...',
        '...RRRRR...',
        '..KKKKKKK..',
        '...WWWWW...',
        '..WWKWWKW..',
        '..WWWOOOW..',
        '...WWWWW...',
        '..RRRRRRR..',
        'T.WWWRRWW.T',
        '.TWWWKWWWT.',
        '..WWWWWWI..',
        '.WWWKWWWWI.',
        '.WWWWWWWII.',
        '..WWWWWII..'
      ];

      const SPRITE_SANTA_WAVE_0 = [
        '....RRRR.....',
        '...RRRRRRR...',
        '...RRRRRRRW..',
        '...WWWWWWW...',
        '...UKUUUKU...',
        '...UWWWWUU...',
        '...WWWWWWW.U.',
        '....WWWWW.WR.',
        '..RRRRRRRRR..',
        '.DRRRWWWRR...',
        '.URRRWWWRR...',
        '..KKKYYKKK...',
        '..RRRWWWRR...',
        '..WWWWWWWW...',
        '...RR..RR....',
        '..KKK..KKK...'
      ];

      const SPRITE_SANTA_WAVE_1 = [
        '....RRRR.....',
        '...RRRRRRR...',
        '...RRRRRRRW..',
        '...WWWWWWW...',
        '...UKUUUKU...',
        '...UWWWWUU...',
        '...WWWWWWW...',
        '....WWWWW....',
        '..RRRRRRRRR..',
        '.DRRRWWWRRRWU',
        '.URRRWWWRR...',
        '..KKKYYKKK...',
        '..RRRWWWRR...',
        '..WWWWWWWW...',
        '...RR..RR....',
        '..KKK..KKK...'
      ];

      const SPRITE_GIFT_RED = [
        '..Y.Y..',
        '.YYYYY.',
        'RRRYRRR',
        'DDDYDDD',
        'RRRYRRR',
        'RRRYRRR',
        'DDDYDDD'
      ];

      const SPRITE_GIFT_BLUE = [
        '.Y..Y.',
        'YYYYYY',
        'BBYBBB',
        'CCYCCC',
        'BBYBBB',
        'CCYCCC'
      ];

      const SPRITE_CANDY_CANE = [
        '..RR..',
        '.W..W.',
        '.R..R.',
        '.W....',
        '.R....',
        '.W....',
        '.R....',
        '.W....',
        '.R....',
        '.W....',
        '.R....'
      ];

      const SPRITE_SLEIGH_0 = [
        '.......RR...............T.T.',
        '......WRRR..............TTT.',
        '......WWWW.............NNN..',
        '..GG..UUWW............NNNKR.',
        '.GYYG.RRRR..Y....YYYYYNNN...',
        '.RRRRRRRRRRRYYYYYNNNNNN.....',
        '..DDDDDDDDD......NNAAAN.....',
        '..Y..Y....Y.Y....N....N.....',
        '.YYYYYYYYYYY....N......N....',
        '............................'
      ];

      const SPRITE_SLEIGH_1 = [
        '.......RR...............T.T.',
        '......WRRR..............TTT.',
        '......WWWW.............NNN..',
        '..GG..UUWW............NNNKR.',
        '.GYYG.RRRR..Y....YYYYYNNN...',
        '.RRRRRRRRRRRYYYYYNNNNNN.....',
        '..DDDDDDDDD......NNAAAN.....',
        '..Y..Y....Y.Y.....N..N......',
        '.YYYYYYYYYYY......N..N......',
        '............................'
      ];

      function bakeSprite(matrix, scale) {
        const rows = matrix.length;
        const cols = matrix[0].length;
        const off = document.createElement('canvas');
        off.width = cols * scale;
        off.height = rows * scale;
        const octx = off.getContext('2d');
        octx.imageSmoothingEnabled = false;
        for (let r = 0; r < rows; r++) {
          const line = matrix[r];
          for (let c = 0; c < cols; c++) {
            const ch = line[c];
            if (ch === '.' || !XMAS_PAL[ch]) continue;
            octx.fillStyle = XMAS_PAL[ch];
            octx.fillRect(c * scale, r * scale, scale, scale);
          }
        }
        return off;
      }

      let vw = 375;
      let vh = 667;
      let dpr = 1;
      let cw = 375;
      let ch = 667;
      let cssPx = 3;
      let px = 3; // Physical device-pixel block size for razor-sharp Retina pixel art
      let sprites = {};
      let stars = [];
      let snowFlakes = [];
      let sleigh = { x: -120, y: 68, speed: 0.9, cooldown: 20 };
      let sleighTrail = [];

      function rebuildChristmasScene() {
        const isMobile = vw < 1024;
        cssPx = vw < 360 ? 2 : (isMobile ? 3 : 4);
        px = Math.max(2, Math.round(cssPx * dpr));
        const smPx = Math.max(2, Math.round(Math.max(2, cssPx - 1) * dpr));
        const sleighPx = Math.max(2, Math.round((vw < 640 ? 2 : 3) * dpr));

        sprites = {
          moon: bakeSprite(SPRITE_MOON, px),
          treeA: bakeSprite(SPRITE_TREE_A, px),
          treeB: bakeSprite(SPRITE_TREE_B, px),
          treeSmA: bakeSprite(SPRITE_TREE_A, smPx),
          treeSmB: bakeSprite(SPRITE_TREE_B, smPx),
          snowman: bakeSprite(SPRITE_SNOWMAN, px),
          santa0: bakeSprite(SPRITE_SANTA_WAVE_0, px),
          santa1: bakeSprite(SPRITE_SANTA_WAVE_1, px),
          giftRed: bakeSprite(SPRITE_GIFT_RED, px),
          giftBlue: bakeSprite(SPRITE_GIFT_BLUE, px),
          candy: bakeSprite(SPRITE_CANDY_CANE, px),
          sleigh0: bakeSprite(SPRITE_SLEIGH_0, sleighPx),
          sleigh1: bakeSprite(SPRITE_SLEIGH_1, sleighPx)
        };

        const starCount = vw < 640 ? 18 : 30;
        stars = Array.from({ length: starCount }, (_, i) => ({
          x: Math.floor((Math.random() * cw) / px) * px,
          y: Math.floor((Math.random() * ch * 0.54) / px) * px,
          phase: Math.random() * Math.PI * 2,
          speed: 0.0018 + (i % 4) * 0.0005,
          gold: i % 3 !== 0,
          big: i % 4 === 0
        }));

        // Cap mobile flake count for smooth 60fps on Telegram Mini App
        const snowCount = vw < 640 ? 22 : 48;
        snowFlakes = Array.from({ length: snowCount }, (_, i) => {
          const depth = i % 3; // 0 = far, 1 = mid, 2 = near
          return {
            x: Math.random() * cw,
            y: Math.random() * ch,
            depth,
            vy: (depth === 0 ? 0.38 : (depth === 1 ? 0.65 : 0.95)) * dpr,
            vx: (Math.random() - 0.5) * 0.22 * dpr,
            phase: Math.random() * Math.PI * 2,
            ice: i % 3 === 0
          };
        });

        // Keep sleigh clearly visible just below the sticky header on mobile & desktop
        const topSkyY = Math.round((vw < 640 ? 64 : 74) * dpr);
        sleigh.y = Math.floor(topSkyY / px) * px;
        sleigh.speed = (vw < 640 ? 0.8 : 1.0) * dpr;
        if (sleigh.x > cw + 60 * dpr || sleigh.x < -sprites.sleigh0.width - 80 * dpr) {
          sleigh.x = -sprites.sleigh0.width - px * 2;
        }
      }

      let lastResizeW = 0;
      let lastResizeH = 0;
      let resizeTimer = null;
      let lastSkyDrawTs = -9999;

      const resize = (force = false) => {
        const nextW = Math.max(1, Math.floor(window.innerWidth || document.documentElement.clientWidth || 375));
        const nextH = Math.max(1, Math.floor(window.innerHeight || document.documentElement.clientHeight || 667));
        // Ignore minor mobile address-bar height changes during scroll to prevent canvas thrashing
        if (!force && lastResizeW > 0 && nextW === lastResizeW && nextW < 1024 && Math.abs(nextH - lastResizeH) < 110) {
          return;
        }
        lastResizeW = nextW;
        lastResizeH = nextH;
        vw = nextW;
        vh = nextH;
        dpr = vw < 768
          ? Math.min(window.devicePixelRatio || 1, 1.25)
          : Math.min(window.devicePixelRatio || 1, 2);
        cw = Math.floor(vw * dpr);
        ch = Math.floor(vh * dpr);

        bgCanvas.width = cw;
        bgCanvas.height = ch;
        bgCtx.setTransform(1, 0, 0, 1, 0, 0);
        bgCtx.imageSmoothingEnabled = false;

        if (ovCanvas && ovCtx) {
          ovCanvas.width = cw;
          ovCanvas.height = ch;
          ovCtx.setTransform(1, 0, 0, 1, 0, 0);
          ovCtx.imageSmoothingEnabled = false;
        }

        lastSkyDrawTs = -9999;
        rebuildChristmasScene();
        if (reducedMotion && state.bgTheme === 'christmas') {
          drawChristmasFrame(0, false, 1);
        }
      };

      const debouncedResize = () => {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => resize(false), 140);
      };

      resize(true);
      window.addEventListener('resize', debouncedResize, { passive: true });
      window.addEventListener('orientationchange', () => setTimeout(() => resize(true), 160), { passive: true });
      if (tg && typeof tg.onEvent === 'function') {
        try { tg.onEvent('viewportChanged', debouncedResize); } catch (e) {}
      }

      const particleCount = vw < 640 ? 16 : 30;
      const particles = Array.from({ length: particleCount }, (_, i) => ({
        x: Math.random() * vw,
        y: Math.random() * vh,
        r: Math.random() * 4.2 + 1.8,
        vx: (Math.random() - 0.5) * 0.32,
        vy: -(Math.random() * 0.42 + 0.12),
        cIdx: i % 4,
        phase: Math.random() * Math.PI * 2,
        sparkle: i % 5 === 0
      }));

      function drawSnowMoundPatch(targetCtx, startX, widthPx, groundY) {
        // Cozy compact pixel snow island tucked cleanly under a mobile character cluster
        const x0 = Math.floor(startX / px) * px;
        const w0 = Math.floor(widthPx / px) * px;
        targetCtx.fillStyle = 'rgba(203, 213, 225, 0.9)';
        targetCtx.fillRect(x0 + px, groundY, Math.max(px * 2, w0 - px * 2), px);
        targetCtx.fillStyle = 'rgba(248, 250, 252, 0.94)';
        targetCtx.fillRect(x0, groundY + px, w0, px * 2);
        targetCtx.fillStyle = 'rgba(224, 242, 254, 0.85)';
        targetCtx.fillRect(x0 + px * 2, groundY + px * 2, Math.max(px * 2, w0 - px * 4), px);
      }

      function drawDesktopSnowGround(targetCtx, groundY) {
        const stepW = px * 4;
        targetCtx.fillStyle = 'rgba(203, 213, 225, 0.92)';
        for (let x = 0; x < cw; x += stepW) {
          const bump = Math.round((Math.sin(x * 0.008) + Math.cos(x * 0.017)) * 1.0) * px;
          const hillY = groundY - px + bump;
          targetCtx.fillRect(x, hillY, stepW, ch - hillY);
        }
        targetCtx.fillStyle = 'rgba(248, 250, 252, 0.96)';
        for (let x = 0; x < cw; x += stepW) {
          const bump = Math.round(Math.sin(x * 0.011 + 0.8) * 1.0) * px;
          const hillY = groundY + bump;
          targetCtx.fillRect(x, hillY, stepW, ch - hillY);
        }
        targetCtx.fillStyle = '#E0F2FE';
        for (let x = px * 3; x < cw; x += px * 11) {
          targetCtx.fillRect(x, ch - px * 2, px * 2, px);
        }
      }

      function drawChristmasFrame(ts, animate, dt = 1) {
        const starUnit = Math.max(2, Math.round(Math.max(2, cssPx - 1) * dpr));

        // ---- LAYER 1: Winter Night Sky Canvas (z-0: Moon + Twinkling Pixel Stars, throttled ~8fps to save mobile GPU) ----
        if (!animate || (ts - lastSkyDrawTs) >= 120) {
          lastSkyDrawTs = ts;
          bgCtx.setTransform(1, 0, 0, 1, 0, 0);
          bgCtx.imageSmoothingEnabled = false;
          bgCtx.clearRect(0, 0, cw, ch);

          if (sprites.moon) {
            const moonX = Math.floor((cw - sprites.moon.width - px * 4) / px) * px;
            const moonY = Math.max(Math.round(58 * dpr), Math.floor((ch * 0.09) / px) * px);
            bgCtx.drawImage(sprites.moon, moonX, moonY);
          }

          for (const st of stars) {
            const blink = animate ? (Math.sin(ts * st.speed + st.phase) + 1) * 0.5 : 0.85;
            if (blink < 0.22) continue;
            const armCol = st.gold ? '#FDE68A' : '#BAE6FD';
            if (st.big && blink > 0.6) {
              bgCtx.fillStyle = armCol;
              bgCtx.fillRect(st.x, st.y - starUnit, starUnit, starUnit);
              bgCtx.fillRect(st.x, st.y + starUnit, starUnit, starUnit);
              bgCtx.fillRect(st.x - starUnit, st.y, starUnit, starUnit);
              bgCtx.fillRect(st.x + starUnit, st.y, starUnit, starUnit);
              bgCtx.fillStyle = '#FFFFFF';
              bgCtx.fillRect(st.x, st.y, starUnit, starUnit);
            } else {
              bgCtx.fillStyle = blink > 0.55 ? '#FFFFFF' : armCol;
              bgCtx.fillRect(st.x, st.y, starUnit, starUnit);
            }
          }
        }

        // ---- LAYER 2: Crisp Foreground Pixel Overlay Canvas (z-25: Snow + Sleigh + Bottom Scene) ----
        const fg = ovCtx || bgCtx;
        if (ovCtx) {
          ovCtx.setTransform(1, 0, 0, 1, 0, 0);
          ovCtx.imageSmoothingEnabled = false;
          ovCtx.clearRect(0, 0, cw, ch);
        }

        // 2A. Smoothly Gliding 2D Pixel Santa Sleigh + Rudolph (Delta-time normalized, no coarse grid stutter!)
        if (sprites.sleigh0) {
          if (animate) {
            if (sleigh.cooldown > 0) {
              sleigh.cooldown -= dt;
            } else {
              sleigh.x += sleigh.speed * dt;
              const bobY = Math.round(Math.sin(ts * 0.0038) * px * 1.15);
              const drawX = Math.round(sleigh.x);
              const drawY = Math.round(sleigh.y + bobY);
              const gallopFrame = Math.floor(ts / 220) % 2;
              fg.drawImage(gallopFrame === 0 ? sprites.sleigh0 : sprites.sleigh1, drawX, drawY);

              if (Math.floor(ts / 110) % 2 === 0 && sleighTrail.length < 7) {
                sleighTrail.push({
                  x: drawX - px,
                  y: drawY + sprites.sleigh0.height - px * 2 + (Math.random() > 0.5 ? 0 : -px),
                  life: 22
                });
              }

              if (sleigh.x > cw + 30 * dpr) {
                sleigh.x = -sprites.sleigh0.width - 20 * dpr;
                const bandMin = vw < 640 ? 60 : 72;
                const bandRange = vw < 640 ? 28 : 48;
                sleigh.y = Math.round((bandMin + Math.random() * bandRange) * dpr);
                sleigh.cooldown = 240;
              }
            }
          } else {
            fg.drawImage(
              sprites.sleigh0,
              Math.round(cw * 0.14),
              Math.round(68 * dpr)
            );
          }

          for (let i = sleighTrail.length - 1; i >= 0; i--) {
            const tr = sleighTrail[i];
            tr.life -= dt;
            if (tr.life <= 0) {
              sleighTrail.splice(i, 1);
              continue;
            }
            fg.fillStyle = tr.life > 11 ? '#FDE68A' : 'rgba(255,255,255,0.65)';
            fg.fillRect(Math.round(tr.x), Math.round(tr.y), starUnit, starUnit);
          }
        }

        // 2B. Bottom Cozy 2D Pixel Christmas Scene
        const isMobileLayout = vw < 1024;
        const groundY = isMobileLayout
          ? Math.floor((ch - Math.round(78 * dpr)) / px) * px
          : Math.floor((ch - px * 4) / px) * px;

        const blinkFrame = animate ? (Math.floor(ts / 550) % 2) : 0;
        const waveFrame = animate ? (Math.floor(ts / 480) % 2) : 0;
        const snowmanBounce = animate && (Math.floor(ts / 650) % 4 === 1) ? -px : 0;

        const treeSprite = blinkFrame === 0 ? sprites.treeA : sprites.treeB;
        const treeSmSprite = blinkFrame === 0 ? sprites.treeSmA : sprites.treeSmB;
        const santaSprite = waveFrame === 0 ? sprites.santa0 : sprites.santa1;

        const sidePad = isMobileLayout ? px * 2 : px * 3;
        const leftTreeX = sidePad;
        const redGiftX = leftTreeX + (treeSprite ? treeSprite.width : 36) - px * 2;
        const snowmanX = redGiftX + (sprites.giftRed ? sprites.giftRed.width : 18) + px;
        const leftClusterEnd = snowmanX + (sprites.snowman ? sprites.snowman.width : 30);

        const rightTreeX = cw - (treeSprite ? treeSprite.width : 36) - sidePad;
        const blueGiftX = rightTreeX - (sprites.giftBlue ? sprites.giftBlue.width : 18) + px;
        const santaX = blueGiftX - (santaSprite ? santaSprite.width : 36) - px;
        const candyX = santaX - (sprites.candy ? sprites.candy.width : 18) - px;

        if (isMobileLayout) {
          drawSnowMoundPatch(fg, Math.max(0, leftTreeX - px), (leftClusterEnd - leftTreeX) + px * 2, groundY);
          drawSnowMoundPatch(fg, candyX - px, (cw - sidePad - candyX) + px * 2, groundY);
        } else {
          drawDesktopSnowGround(fg, groundY);
        }

        if (treeSprite) fg.drawImage(treeSprite, leftTreeX, groundY - treeSprite.height + px);
        if (sprites.giftRed) fg.drawImage(sprites.giftRed, redGiftX, groundY - sprites.giftRed.height + px);
        if (sprites.snowman) fg.drawImage(sprites.snowman, snowmanX, groundY - sprites.snowman.height + px + snowmanBounce);

        if (treeSprite) fg.drawImage(treeSprite, rightTreeX, groundY - treeSprite.height + px);
        if (sprites.giftBlue) fg.drawImage(sprites.giftBlue, blueGiftX, groundY - sprites.giftBlue.height + px);
        if (santaSprite) fg.drawImage(santaSprite, santaX, groundY - santaSprite.height + px);
        if (sprites.candy) fg.drawImage(sprites.candy, candyX, groundY - sprites.candy.height + px);

        if (!isMobileLayout && treeSmSprite) {
          const midLeftX = leftClusterEnd + px * 10;
          const midRightX = candyX - treeSmSprite.width - px * 8;
          if (midLeftX < cw * 0.36) {
            fg.drawImage(treeSmSprite, midLeftX, groundY - treeSmSprite.height + px);
          }
          if (midRightX > cw * 0.62) {
            fg.drawImage(treeSmSprite, midRightX, groundY - treeSmSprite.height + px);
          }
        }

        // 2C. Smooth Falling Pixel Snowflakes (Delta-time normalized, zero snapping stutter!)
        const flakeSmall = Math.max(2, Math.round(2 * dpr));
        const flakeMed = Math.max(3, Math.round(3 * dpr));
        for (const sf of snowFlakes) {
          if (animate) {
            sf.y += sf.vy * dt;
            sf.x += (sf.vx + Math.sin(ts * 0.0012 + sf.phase) * 0.22 * dpr) * dt;
            if (sf.y > ch) {
              sf.y = -px * 2;
              sf.x = Math.random() * cw;
            }
            if (sf.x < -px * 2) sf.x = cw + px;
            if (sf.x > cw + px * 2) sf.x = -px;
          }

          const sx = Math.round(sf.x);
          const sy = Math.round(sf.y);
          if (sf.depth === 0) {
            fg.fillStyle = sf.ice ? 'rgba(147, 197, 253, 0.55)' : 'rgba(255, 255, 255, 0.55)';
            fg.fillRect(sx, sy, flakeSmall, flakeSmall);
          } else if (sf.depth === 1) {
            fg.fillStyle = sf.ice ? 'rgba(186, 230, 253, 0.85)' : 'rgba(255, 255, 255, 0.88)';
            fg.fillRect(sx, sy, flakeMed, flakeMed);
          } else {
            fg.fillStyle = sf.ice ? 'rgba(224, 242, 254, 0.92)' : 'rgba(255, 255, 255, 0.95)';
            fg.fillRect(sx, sy, flakeMed, flakeMed);
            fg.fillStyle = 'rgba(255, 255, 255, 0.65)';
            fg.fillRect(sx + flakeMed, sy, flakeSmall, flakeSmall);
          }
        }
      }

      renderBgStaticFrame = () => {
        lastSkyDrawTs = -9999;
        if (state.bgTheme === 'christmas') {
          if (reducedMotion) drawChristmasFrame(0, false, 1);
        } else {
          if (ovCtx) ovCtx.clearRect(0, 0, cw, ch);
          if (reducedMotion) bgCtx.clearRect(0, 0, cw, ch);
        }
      };

      if (reducedMotion) {
        renderBgStaticFrame();
        return;
      }

      let lastFrameTs = 0;
      function step(ts) {
        if (!document.hidden) {
          const isFirstFrame = lastFrameTs === 0;
          const rawDelta = isFirstFrame ? 16.667 : (ts - lastFrameTs);
          // Target ~50-60fps smoothly on mobile without overloading 120Hz WebViews
          const minInterval = vw < 768 ? 16 : 0;
          if (isFirstFrame || rawDelta >= minInterval) {
            lastFrameTs = ts;
            const dt = Math.min(48, Math.max(4, rawDelta)) / 16.667;
            if (state.bgTheme === 'christmas') {
              drawChristmasFrame(ts, true, dt);
            } else {
              if (ovCtx) ovCtx.clearRect(0, 0, cw, ch);
              bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
              bgCtx.clearRect(0, 0, vw, vh);
              bgCtx.imageSmoothingEnabled = true;
              const pal = palettes[state.bgTheme] || palettes.aurora;
              for (const p of particles) {
                p.x += (p.vx + Math.sin(ts * 0.0008 + p.phase) * 0.16) * dt;
                p.y += p.vy * dt;
                if (p.y < -20) { p.y = vh + 20; p.x = Math.random() * vw; }
                if (p.x < -20) p.x = vw + 20;
                if (p.x > vw + 20) p.x = -20;

                bgCtx.fillStyle = pal[p.cIdx];
                if (p.sparkle) {
                  bgCtx.save();
                  bgCtx.translate(p.x, p.y);
                  bgCtx.rotate(ts * 0.001 + p.phase);
                  const s = p.r * 1.4;
                  bgCtx.beginPath();
                  bgCtx.moveTo(0, -s); bgCtx.lineTo(s * 0.35, 0); bgCtx.lineTo(0, s); bgCtx.lineTo(-s * 0.35, 0);
                  bgCtx.closePath();
                  bgCtx.fill();
                  bgCtx.restore();
                } else {
                  bgCtx.beginPath();
                  bgCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                  bgCtx.fill();
                }
              }
            }
          }
        } else {
          lastFrameTs = 0;
        }
        requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }

    function updateBotAlertBadge() {
      const badge = document.getElementById('admin-alert-badge');
      if (!badge) return;
      const ready = Boolean(state.botConfig.token && state.botConfig.chatId);
      if (ready) {
        badge.className = 'px-3 py-2 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-bold flex items-center gap-1.5 transition';
        badge.innerHTML = '<span>🟢</span><span>Telegram Alert ON</span>';
      } else {
        badge.className = 'px-3 py-2 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-700 text-xs font-bold flex items-center gap-1.5 transition';
        badge.innerHTML = '<span>🟡</span><span>Setup Telegram Alert</span>';
      }
    }

    async function autoDetectTelegramChatId(silent = false) {
      const tokenInp = document.getElementById('cfg-bot-token');
      const token = (tokenInp && tokenInp.value.trim()) || state.botConfig.token;
      if (!token) {
        if (!silent) showToast('សូមបញ្ចូល Telegram Bot Token ជាមុនសិន!', '⚠️');
        return '';
      }
      try {
        const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=20`);
        const data = await res.json();
        if (data.ok && Array.isArray(data.result) && data.result.length > 0) {
          for (let i = data.result.length - 1; i >= 0; i--) {
            const msg = data.result[i].message || data.result[i].channel_post;
            if (msg && msg.chat && msg.chat.id) {
              const detectedId = String(msg.chat.id);
              state.botConfig.token = token;
              state.botConfig.chatId = detectedId;
              safeWriteLS(sKey('bot_cfg'), JSON.stringify(state.botConfig));
              const chatInp = document.getElementById('cfg-chat-id');
              if (chatInp) chatInp.value = detectedId;
              updateBotAlertBadge();
              addAuditLog('CHAT_ID_DETECTED', `Detected Telegram Chat ID ${detectedId}`);
              if (!silent) showToast(`រកឃើញ Chat ID: ${detectedId}!`, '✅');
              return detectedId;
            }
          }
        }
      } catch (e) {}

      if (tgUser && tgUser.id) {
        const fallbackId = String(tgUser.id);
        state.botConfig.token = token;
        state.botConfig.chatId = fallbackId;
        safeWriteLS(sKey('bot_cfg'), JSON.stringify(state.botConfig));
        const chatInp = document.getElementById('cfg-chat-id');
        if (chatInp) chatInp.value = fallbackId;
        updateBotAlertBadge();
        if (!silent) showToast(`ប្រើ Telegram User ID: ${fallbackId}`, '✅');
        return fallbackId;
      }

      if (!silent) showToast('សូមផ្ញើ /start ទៅ Bot ក្នុង Telegram ជាមុនសិន រួចចុច Auto-Detect ម្តងទៀត!', '💬');
      return '';
    }

    async function sendTelegramAdminAlert(htmlMessage, webhookPayload = null, replyMarkup = null) {
      let sent = false;
      const token = (state.botConfig.token || '').trim();
      let chatId = (state.botConfig.chatId || '').trim();

      if (token && !chatId) {
        chatId = await autoDetectTelegramChatId(true);
      }

      if (token && chatId) {
        try {
          const payload = {
            chat_id: chatId,
            text: htmlMessage,
            parse_mode: 'HTML',
            disable_web_page_preview: true
          };
          if (replyMarkup) payload.reply_markup = replyMarkup;
          const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const data = await resp.json();
          if (data.ok) sent = true;
        } catch (err) {}
      }

      const webhookUrl = (state.botConfig.webhookUrl || '').trim();
      if (webhookUrl && webhookUrl.startsWith('https://')) {
        try {
          await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(webhookPayload || { content: htmlMessage.replace(/<[^>]+>/g, '') })
          });
          sent = true;
        } catch (err) {}
      }

      return sent;
    }

    async function sendTelegramAdminPhoto(file, fullHtmlAlert, webhookPayload = null, replyMarkup = null) {
      const token = (state.botConfig.token || '').trim();
      let chatId = (state.botConfig.chatId || '').trim();
      if (token && !chatId) {
        chatId = await autoDetectTelegramChatId(true);
      }

      let photoSent = false;
      if (token && chatId && file) {
        try {
          const isShortCaption = fullHtmlAlert.length <= 980;
          const captionToUse = isShortCaption
            ? fullHtmlAlert
            : fullHtmlAlert.split('\n').slice(0, 7).join('\n') + `\n━━━━━━━━━━━━━━━━━━━━\n📸 <i>រូបវិក្កយបត្របង់ប្រាក់ខាងក្រោម៖</i>`;
          const fd = new FormData();
          fd.append('chat_id', chatId);
          fd.append('photo', file, file.name || 'receipt.jpg');
          fd.append('caption', captionToUse);
          fd.append('parse_mode', 'HTML');
          if (isShortCaption && replyMarkup) {
            fd.append('reply_markup', JSON.stringify(replyMarkup));
          }
          const resp = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
            method: 'POST',
            body: fd
          });
          const data = await resp.json();
          if (data.ok) {
            photoSent = true;
            if (!isShortCaption) {
              await sendTelegramAdminAlert(fullHtmlAlert, webhookPayload, replyMarkup);
              return true;
            }
          }
        } catch (err) {}
      }

      if (!photoSent) {
        return await sendTelegramAdminAlert(fullHtmlAlert, webhookPayload, replyMarkup);
      }
      const webhookUrl = (state.botConfig.webhookUrl || '').trim();
      if (webhookUrl && webhookUrl.startsWith('https://')) {
        try {
          await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(webhookPayload || { content: fullHtmlAlert.replace(/<[^>]+>/g, '') })
          });
        } catch (err) {}
      }
      return true;
    }

    // =========================================================================
    // 6. INITIALIZATION
    // =========================================================================
    window.addEventListener('DOMContentLoaded', () => {
      safeCreateIcons();

      if (tgUser) {
        const name = tgUser.first_name + (tgUser.last_name ? ' ' + tgUser.last_name : '');
        document.getElementById('tg-user-greeting').textContent = `${name}${tgUser.username ? ' (@' + tgUser.username + ')' : ''}`;
        document.getElementById('header-avatar-letter').textContent = (tgUser.first_name || 'T').charAt(0).toUpperCase();
        if (tgUser.username) {
          document.getElementById('customer-contact').value = `@${tgUser.username}`;
        }
      }

      if (state.botConfig.token) document.getElementById('cfg-bot-token').value = state.botConfig.token;
      if (state.botConfig.chatId) document.getElementById('cfg-chat-id').value = state.botConfig.chatId;
      if (document.getElementById('cfg-bakong-token') && state.botConfig.bakongToken) {
        document.getElementById('cfg-bakong-token').value = state.botConfig.bakongToken;
      }
      if (document.getElementById('cfg-webhook-url') && state.botConfig.webhookUrl) {
        document.getElementById('cfg-webhook-url').value = state.botConfig.webhookUrl;
      }
      syncPublicPaymentConfig();
      syncPublicStoreFromBackend(false);
      loadStoreDataFromBackend();
      startLiveStoreSync();
      hydrateFromTelegramCloudStorage();

      // Safety-net persistence when user closes/hides Mini App + instant live sync when returning
      window.addEventListener('beforeunload', () => saveUserState(false));
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          saveUserState(true);
        } else {
          syncPublicStoreFromBackend(true);
        }
      });
      if (document.getElementById('cfg-base-khqr')) document.getElementById('cfg-base-khqr').value = state.khqrConfig.baseKhqr || BASE_ABA_STATIC_KHQR;
      if (document.getElementById('cfg-merchant-name')) document.getElementById('cfg-merchant-name').value = state.khqrConfig.merchantName || 'Tubstore';
      updateAdminQrToggleUI();
      updateGlobalProfitUI();
      if (document.getElementById('cfg-binance-id')) document.getElementById('cfg-binance-id').value = state.walletCfg.binanceId || '';
      if (document.getElementById('cfg-usdt-address')) document.getElementById('cfg-usdt-address').value = state.walletCfg.usdtAddress || '';
      if (document.getElementById('cfg-support-handle')) document.getElementById('cfg-support-handle').value = state.walletCfg.supportHandle || '@RomThanun';
      if (document.getElementById('cfg-channel-handle')) document.getElementById('cfg-channel-handle').value = state.walletCfg.channelHandle || '@RomThanun';

      if (state.auditLogs.length === 0) {
        addAuditLog('SYSTEM_INIT', 'Tubstore Mini App initialized (Animated Neon UI + Sale Alerts)');
      }

      document.getElementById('lang-flag').textContent = state.lang === 'km' ? '🇰🇭' : '🇺🇸';
      document.getElementById('lang-label').textContent = state.lang === 'km' ? 'ខ្មែរ' : 'EN';
      document.getElementById('fav-count-pill').textContent = state.favorites.length;

      initBgParticles();
      startFlashCountdown();
      updatePreferencesUI();
      updateBotAlertBadge();
      updateAllBalances();
      applyTranslations();
      renderQuickBrandStrip();
      initDesktopHorizontalScroll();
      renderProducts();
      updateCartBadges();
      updateRewardsUI();
      drawLuckyWheel(0);
      renderOrderHistory();
      renderAccountView();
      renderAuditLogs();
      syncSupportLinks();

      if (state.botConfig.token && !state.botConfig.chatId) {
        autoDetectTelegramChatId(true);
      }

      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        closeProductModal();
        closeKhqrModal();
        closeCartDrawer();
        closeWalletModal();
        closeSupportModal();
        closeEditProductModal();
        closeAdminPinModal();
        closeReceiptModal();
        closeSpinWinModal();
      });
    });

    function copyQuickPromo(code) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code);
      }
      const pInp = document.getElementById('promo-code-input');
      if (pInp) pInp.value = code;
      playSfx('success');
      showToast(state.lang === 'km' ? `បានចម្លងកូដ ${code}!` : `Copied promo code ${code}!`, '🎟️');
    }

    function showToast(msg, icon = '✨') {
      const toast = document.getElementById('toast');
      document.getElementById('toast-msg').textContent = msg;
      document.getElementById('toast-icon').textContent = icon;
      toast.classList.remove('opacity-0', '-translate-y-2');
      toast.classList.add('opacity-100', 'translate-y-0');
      setTimeout(() => {
        toast.classList.add('opacity-0', '-translate-y-2');
        toast.classList.remove('opacity-100', 'translate-y-0');
      }, 2500);
    }

    function startFlashCountdown() {
      let seconds = 5 * 3600 + 42 * 60 + 19;
      setInterval(() => {
        if (seconds <= 0) seconds = 6 * 3600;
        seconds--;
        const h = String(Math.floor(seconds / 3600)).padStart(2, '0');
        const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
        const s = String(seconds % 60).padStart(2, '0');
        const el = document.getElementById('flash-countdown');
        if (el) el.textContent = `${h}:${m}:${s}`;
      }, 1000);
    }

    function toggleLanguage() {
      state.lang = state.lang === 'km' ? 'en' : 'km';
      saveUserState();
      document.getElementById('lang-flag').textContent = state.lang === 'km' ? '🇰🇭' : '🇺🇸';
      document.getElementById('lang-label').textContent = state.lang === 'km' ? 'ខ្មែរ' : 'EN';
      applyTranslations();
      renderProducts();
      renderCartItems();
      renderOrderHistory();
      renderAccountView();
      playSfx('tap');
      triggerHaptic('selection');
    }

    function applyTranslations() {
      const dict = I18N[state.lang];
      document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (dict[key]) el.textContent = dict[key];
      });
      document.getElementById('search-input').placeholder = state.lang === 'km'
        ? 'ស្វែងរក Gemini, ChatGPT, CapCut...'
        : 'Search AI tools, accounts, subscriptions...';
      if (typeof applyQrModeUI === 'function') applyQrModeUI();
    }

    // =========================================================================
    // 7. NAVIGATION & ADMIN PIN SECURITY
    // =========================================================================
    function setDockActive(activeTab) {
      const qrOn = !(state.khqrConfig && state.khqrConfig.qrEnabled === false);
      const map = { store: 'tab-btn-store', orders: 'tab-btn-orders', account: 'tab-btn-account' };
      ['tab-btn-store', 'tab-btn-wallet', 'tab-btn-orders', 'tab-btn-support', 'tab-btn-account'].forEach(id => {
        const btn = document.getElementById(id);
        if (!btn) return;
        const isOn = map[activeTab] === id;
        const hideWallet = (id === 'tab-btn-wallet' && !qrOn) ? ' hidden' : '';
        btn.className = (isOn
          ? 'py-1.5 px-1 rounded-full flex flex-col items-center justify-center gap-0.5 accent-soft-bg transition relative'
          : 'py-1.5 px-1 rounded-full flex flex-col items-center justify-center gap-0.5 text-stone-500 hover:text-stone-900 transition relative') + hideWallet;
        const span = btn.querySelector('span');
        if (span) span.className = isOn ? 'text-[10px] font-extrabold leading-tight' : 'text-[10px] font-semibold leading-tight';
      });

      const dMap = { store: 'dnav-store', rewards: 'dnav-rewards', orders: 'dnav-orders', account: 'dnav-account' };
      ['dnav-store', 'dnav-rewards', 'dnav-orders', 'dnav-support', 'dnav-account'].forEach(id => {
        const btn = document.getElementById(id);
        if (!btn) return;
        const isOn = dMap[activeTab] === id;
        btn.className = isOn
          ? 'px-3.5 py-1.5 rounded-full text-xs font-extrabold accent-gradient text-white transition'
          : 'px-3.5 py-1.5 rounded-full text-xs font-bold text-stone-600 hover:text-stone-900 transition';
      });
    }

    function switchMainTab(tab) {
      if (state.role === 'admin') {
        lockAdminSession(false);
      }

      ['store', 'rewards', 'orders', 'account'].forEach(t => {
        const view = document.getElementById(`view-${t}`);
        if (!view) return;
        if (t === tab) view.classList.remove('hidden');
        else view.classList.add('hidden');
      });

      setDockActive(tab);
      document.getElementById('view-admin').classList.add('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      playSfx('tap');
      triggerHaptic('selection');

      if (tab === 'rewards') {
        drawLuckyWheel(currentWheelAngle);
        updateRewardsUI();
      }
      if (tab === 'orders') renderOrderHistory();
      if (tab === 'account') renderAccountView();
      updateCartBadges();
    }

    function handleRoleSwitchClick() {
      if (state.role === 'admin') {
        lockAdminSession();
        return;
      }
      if (state.adminUnlocked) {
        enterAdminMode();
      } else {
        document.getElementById('admin-pin-input').value = '';
        const modal = document.getElementById('admin-pin-modal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        setTimeout(() => document.getElementById('admin-pin-input').focus(), 100);
      }
    }

    function closeAdminPinModal() {
      const modal = document.getElementById('admin-pin-modal');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    async function verifyAdminPin() {
      const inputEl = document.getElementById('admin-pin-input');
      const input = (inputEl ? inputEl.value : '').trim();
      if (!input) {
        showToast('សូមបញ្ចូលលេខកូដ Admin PIN!', '⚠️');
        return;
      }

      let verified = false;
      try {
        const resp = await fetch(apiUrl('/api/admin/verify-pin'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Admin-Pin': input
          },
          cache: 'no-store',
          body: JSON.stringify({ pin: input })
        });
        if (resp.status === 401) {
          verified = false;
        } else if (resp.ok) {
          const data = await resp.json().catch(() => null);
          verified = Boolean(data && data.ok);
        } else {
          // Static-only hosting (404/405) falls back to local PIN
          verified = (input === state.adminPin);
        }
      } catch (e) {
        // Offline / static hosting fallback
        verified = (input === state.adminPin);
      }

      if (verified) {
        state.adminPin = input;
        safeWriteLS(sKey('admin_pin'), input);
        state.adminUnlocked = true;
        closeAdminPinModal();
        addAuditLog('ADMIN_LOGIN_SUCCESS', 'Admin authenticated via Server Security PIN');
        enterAdminMode();
        playSfx('success');
        showToast('ចូលផ្ទាំង Admin ដោយជោគជ័យ!', '🔓');
      } else {
        addAuditLog('ADMIN_LOGIN_FAILED', 'Invalid PIN attempt blocked');
        showToast('លេខកូដ PIN មិនត្រឹមត្រូវទេ!', '🚫');
        if (inputEl) inputEl.value = '';
      }
    }

    function enterAdminMode() {
      state.role = 'admin';
      document.getElementById('user-nav-bar').classList.remove('hidden');
      ['view-store', 'view-rewards', 'view-orders', 'view-account'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.add('hidden');
      });
      setDockActive('account');

      document.getElementById('view-admin').classList.remove('hidden');
      document.getElementById('role-switch-label').textContent = I18N[state.lang].userBtn;
      renderAdminDashboard();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function lockAdminSession(showMsg = true) {
      state.role = 'user';
      state.adminUnlocked = false;
      document.getElementById('user-nav-bar').classList.remove('hidden');
      document.getElementById('view-admin').classList.add('hidden');
      document.getElementById('role-switch-label').textContent = I18N[state.lang].adminBtn;
      if (showMsg) {
        addAuditLog('ADMIN_LOCKED', 'Admin session locked manually');
        switchMainTab('store');
        showToast('បានចាក់សោ Admin Panel ដោយសុវត្ថិភាព', '🔒');
      }
    }

    // =========================================================================
    // 8. STOREFRONT PRODUCT RENDERING, FAVORITES & RESTOCK ALERTS
    // =========================================================================
    function formatKhr(usd) {
      return Math.round(usd * EXCHANGE_RATE).toLocaleString('en-US') + ' ៛';
    }

    const QUICK_BRANDS = [
      { label: 'ANTIGRAVITY', query: 'Antigravity', iconHtml: '<img src="assets/antigravity.png" alt="Antigravity" class="w-full h-full object-contain bg-white keep-white p-1 rounded-xl" />' },
      { label: 'GEMINI', query: 'Gemini', iconHtml: '<img src="assets/gemini-pro.jpg" alt="Gemini" class="w-full h-full object-cover rounded-xl" />' },
      { label: 'CLAUDE', query: 'Claude', iconHtml: '<img src="assets/claude.png" alt="Claude" class="w-full h-full object-contain rounded-xl" />' },
      { label: 'CHATGPT', query: 'ChatGPT', iconHtml: '<img src="assets/logos/chatgpt.svg" alt="ChatGPT" class="w-full h-full object-contain rounded-xl" />' },
      { label: 'TELEGRAM', query: 'Telegram', iconHtml: '<img src="assets/logos/telegram.svg" alt="Telegram" class="w-full h-full object-contain rounded-xl" />' },
      { label: 'CANVA', query: 'Canva', badge: 'HOT', iconHtml: '<img src="assets/logos/canva.svg" alt="Canva" class="w-full h-full object-contain rounded-xl" />' },
      { label: 'SPOTIFY', query: 'Spotify', iconHtml: '<img src="assets/logos/spotify.svg" alt="Spotify" class="w-full h-full object-contain rounded-xl" />' },
      { label: 'DUOLINGO', query: 'Duolingo', iconHtml: '<img src="assets/logos/duolingo.svg" alt="Duolingo" class="w-full h-full object-contain rounded-xl" />' },
      { label: 'ADOBE', query: 'Adobe', iconHtml: '<img src="assets/adobe-express.png" alt="Adobe Express" class="w-full h-full object-cover rounded-xl" />' },
      { label: 'CAPCUT', query: 'CapCut', iconHtml: '<img src="assets/capcut-pro.png" alt="CapCut" class="w-full h-full object-contain bg-white keep-white p-0.5 rounded-xl" />' },
      { label: 'YOUTUBE', query: 'YouTube', iconHtml: '<img src="assets/logos/youtube.svg" alt="YouTube" class="w-full h-full object-contain rounded-xl" />' },
      { label: 'CURSOR', query: 'Cursor', iconHtml: '<img src="assets/cursor.png" alt="Cursor" class="w-full h-full object-contain rounded-xl" />' }
    ];

    function renderQuickBrandStrip() {
      const strip = document.getElementById('quick-brand-strip');
      if (!strip) return;
      const currentQuery = (document.getElementById('search-input')?.value || '').trim().toLowerCase();

      const brandItems = (state.externalSync && state.externalSync.enabled && Array.isArray(state.products) && state.products.length > 0)
        ? state.products.slice(0, 14).map((p) => ({
            label: (p.shortLabel || (p.name || 'ITEM').split(' ')[0]).slice(0, 12).toUpperCase(),
            query: p.name || '',
            badge: p.inStock === false ? 'OUT' : '',
            iconHtml: p.iconSvg || ''
          }))
        : QUICK_BRANDS;

      strip.innerHTML = brandItems.map((b) => {
        const isActive = currentQuery && currentQuery === b.query.toLowerCase();
        const badgeTag = b.badge
          ? `<span class="absolute -top-1.5 -right-1.5 px-1.5 py-0.2 rounded-full accent-gradient text-white text-[8px] font-bold shadow z-10">${escapeHtml(b.badge)}</span>`
          : '';
        return `
          <button type="button" onclick="selectBrandFilter('${escapeHtml(b.query)}')" class="flex flex-col items-center gap-1.5 shrink-0 group focus:outline-none">
            <div class="relative w-14 h-14 rounded-2xl bg-white ${isActive ? 'border-2 border-amber-500 ring-2 ring-amber-400/30 -translate-y-0.5' : 'border border-stone-200/90 group-hover:border-amber-300 group-hover:-translate-y-0.5'} shadow-sm transition flex items-center justify-center p-1.5">
              ${badgeTag}
              <div class="w-full h-full flex items-center justify-center [&>svg]:max-w-full [&>svg]:max-h-full [&>img]:w-full [&>img]:h-full [&>img]:rounded-xl">${b.iconHtml}</div>
            </div>
            <span class="text-[10px] font-semibold tracking-wide ${isActive ? 'accent-text' : 'text-stone-700 group-hover:text-amber-500'} transition max-w-[70px] truncate">${escapeHtml(b.label)}</span>
          </button>
        `;
      }).join('');
      requestAnimationFrame(updateBrandScrollButtons);
    }

    function scrollQuickBrandStrip(dir) {
      const strip = document.getElementById('quick-brand-strip');
      if (!strip) return;
      strip.scrollBy({ left: dir * 280, behavior: 'smooth' });
    }

    function updateBrandScrollButtons() {
      const strip = document.getElementById('quick-brand-strip');
      const leftBtn = document.getElementById('brand-scroll-left');
      const rightBtn = document.getElementById('brand-scroll-right');
      if (!strip || !leftBtn || !rightBtn) return;
      const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
      const canScrollLeft = strip.scrollLeft > 4;
      const canScrollRight = maxScroll > 4 && strip.scrollLeft < maxScroll - 4;
      leftBtn.classList.toggle('opacity-0', !canScrollLeft);
      leftBtn.classList.toggle('pointer-events-none', !canScrollLeft);
      rightBtn.classList.toggle('opacity-0', !canScrollRight);
      rightBtn.classList.toggle('pointer-events-none', !canScrollRight);
    }

    function initDesktopHorizontalScroll() {
      const strips = document.querySelectorAll('.desktop-hscroll');
      strips.forEach((el) => {
        if (el.dataset.hscrollBound === '1') return;
        el.dataset.hscrollBound = '1';

        el.addEventListener('wheel', (e) => {
          if (el.scrollWidth <= el.clientWidth + 2) return;
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
            e.preventDefault();
            el.scrollLeft += e.deltaY * 1.15;
          }
        }, { passive: false });

        let isDown = false;
        let startX = 0;
        let scrollStart = 0;
        let moved = false;

        el.addEventListener('mousedown', (e) => {
          if (e.button !== 0 || el.scrollWidth <= el.clientWidth + 2) return;
          isDown = true;
          moved = false;
          startX = e.pageX;
          scrollStart = el.scrollLeft;
        });

        window.addEventListener('mousemove', (e) => {
          if (!isDown) return;
          const dx = e.pageX - startX;
          if (Math.abs(dx) > 6) moved = true;
          if (moved) {
            el.scrollLeft = scrollStart - dx;
          }
        });

        window.addEventListener('mouseup', () => {
          if (!isDown) return;
          isDown = false;
          if (moved) {
            setTimeout(() => { moved = false; }, 0);
          }
        });

        el.addEventListener('click', (e) => {
          if (moved) {
            e.preventDefault();
            e.stopPropagation();
            moved = false;
          }
        }, true);

        if (el.id === 'quick-brand-strip') {
          el.addEventListener('scroll', updateBrandScrollButtons, { passive: true });
        }
      });

      if (!window.__hscrollResizeBound) {
        window.__hscrollResizeBound = true;
        window.addEventListener('resize', updateBrandScrollButtons, { passive: true });
      }
      requestAnimationFrame(updateBrandScrollButtons);
    }

    function selectBrandFilter(brandQuery) {
      const inp = document.getElementById('search-input');
      const clr = document.getElementById('clear-search-btn');
      if (!inp) return;
      const alreadyActive = inp.value.trim().toLowerCase() === brandQuery.toLowerCase();
      if (alreadyActive) {
        clearSearch();
        return;
      }
      inp.value = brandQuery;
      if (clr) clr.classList.remove('hidden');
      if (state.category !== 'all') {
        state.category = 'all';
        document.querySelectorAll('.cat-btn').forEach(btn => {
          btn.className = btn.getAttribute('data-cat') === 'all'
            ? 'cat-btn active px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap accent-gradient text-white transition flex items-center gap-1.5'
            : 'cat-btn px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap bg-white text-stone-700 border border-stone-200 hover:border-amber-300 shadow-sm transition flex items-center gap-1.5';
        });
      }
      playSfx('tap');
      renderQuickBrandStrip();
      renderProducts();
    }

    function handleSearchInput() {
      const inp = document.getElementById('search-input');
      const clr = document.getElementById('clear-search-btn');
      if (clr) clr.classList.toggle('hidden', !inp.value.trim());
      renderQuickBrandStrip();
      renderProducts();
    }

    function clearSearch() {
      const inp = document.getElementById('search-input');
      if (inp) inp.value = '';
      const clr = document.getElementById('clear-search-btn');
      if (clr) clr.classList.add('hidden');
      renderQuickBrandStrip();
      renderProducts();
    }

    function toggleInStockFilter() {
      state.filterInStockOnly = !state.filterInStockOnly;
      const btn = document.getElementById('filter-instock-btn');
      if (btn) {
        btn.className = state.filterInStockOnly
          ? 'px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap bg-emerald-500 text-white shadow-sm transition flex items-center gap-1.5'
          : 'px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap bg-white text-stone-700 border border-stone-200 hover:border-emerald-300 shadow-sm transition flex items-center gap-1.5';
      }
      playSfx('tap');
      renderProducts();
    }

    function toggleFavorite(productId, e) {
      if (e) e.stopPropagation();
      const idx = state.favorites.indexOf(productId);
      if (idx === -1) {
        state.favorites.push(productId);
        showToast(state.lang === 'km' ? 'បានរក្សាទុកក្នុងបញ្ជីចូលចិត្ត!' : 'Added to Favorites!', '❤️');
      } else {
        state.favorites.splice(idx, 1);
        showToast(state.lang === 'km' ? 'បានដកចេញពីបញ្ជីចូលចិត្ត' : 'Removed from Favorites', '🤍');
      }
      saveUserState();
      document.getElementById('fav-count-pill').textContent = state.favorites.length;
      playSfx('tap');
      triggerHaptic('selection');
      renderProducts();
      if (activeProduct && activeProduct.id === productId) {
        renderProductModalContent();
      }
    }

    function toggleRestockAlert(productId, e) {
      if (e) e.stopPropagation();
      const idx = state.restockAlerts.indexOf(productId);
      const prod = state.products.find(p => p.id === productId);
      if (idx === -1) {
        state.restockAlerts.push(productId);
        showToast(state.lang === 'km' ? 'បានបើកការជូនដំណឹងពេលមានស្តុកវិញ!' : 'Restock alert enabled!', '🔔');
        const who = tgUser?.username ? `@${tgUser.username}` : (document.getElementById('customer-contact')?.value.trim() || 'Guest Customer');
        sendTelegramAdminAlert(
          `🔔 <b>RESTOCK REQUEST</b>\n📦 Product: <b>${escapeHtml(prod ? prod.name : productId)}</b>\n👤 Customer: <code>${escapeHtml(who)}</code>`
        );
      } else {
        state.restockAlerts.splice(idx, 1);
        showToast(state.lang === 'km' ? 'បានបិទការជូនដំណឹងស្តុក' : 'Restock alert removed', '🔕');
      }
      saveUserState();
      playSfx('tap');
      renderProducts();
    }

    function copyInviteLink() {
      const url = window.location.href;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url);
      }
      playSfx('success');
      showToast(state.lang === 'km' ? 'បានចម្លងតំណភ្ជាប់ណែនាំមិត្តភក្តិ!' : 'Invite link copied!', '🎁');
    }

    function setCategory(cat) {
      state.category = cat;
      document.querySelectorAll('.cat-btn').forEach(btn => {
        if (btn.getAttribute('data-cat') === cat) {
          btn.className = 'cat-btn active px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap accent-gradient text-white transition flex items-center gap-1.5';
        } else {
          btn.className = 'cat-btn px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap bg-white text-stone-700 border border-stone-200 hover:border-amber-300 shadow-sm transition flex items-center gap-1.5';
        }
      });
      playSfx('tap');
      renderProducts();
    }

    function resetFilters() {
      clearSearch();
      if (state.filterInStockOnly) toggleInStockFilter();
      setCategory('all');
    }

    function renderProductCardHtml(product) {
      const dict = I18N[state.lang];
      const catNames = CATEGORY_LABELS[state.lang];
      const cheapestPlan = product.plans.reduce((a, b) => (a.price < b.price ? a : b), product.plans[0]);
      const minPrice = cheapestPlan.price;
      const origPrice = cheapestPlan.origPrice && cheapestPlan.origPrice > minPrice ? cheapestPlan.origPrice : null;
      const discountPct = origPrice ? Math.round((1 - minPrice / origPrice) * 100) : 0;
      const desc = state.lang === 'km' ? product.descKm : product.descEn;
      const outOfStock = product.inStock === false;
      const warrantyTag = product.warrantyTag || '1M Warranty';
      const catLabel = catNames[product.category] || product.category;
      const tileBg = product.tileBg || 'bg-amber-50';
      const iconColor = product.iconColor || 'text-orange-500';
      const isFav = state.favorites.includes(product.id);
      const isRestockSet = state.restockAlerts.includes(product.id);
      const compactBuy = state.lang === 'km' ? 'ទិញ' : 'Buy';

      const isKm = state.lang === 'km';
      const stockPillHtml = outOfStock
        ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg discount-pill text-[9px] sm:text-[10px] font-semibold shrink-0">• ${isKm ? 'អស់ស្តុក' : 'Out'}</span>`
        : `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 instock-badge border border-emerald-200 text-[9px] sm:text-[10px] font-semibold shrink-0 tabular-nums"><span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>${product.stockCount ?? 1} ${isKm ? 'ក្នុងស្តុក' : 'in stock'}</span>`;
      const promoType = product.promoTagType || (discountPct > 0 ? 'festival' : 'instant');
      const promoCls = promoType === 'festival'
        ? 'discount-pill'
        : (promoType === 'new' ? 'bg-amber-50 text-amber-700 border border-amber-200' : (promoType === 'instant' ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-slate-100 text-slate-600 border border-slate-200'));
      const promoBadgeHtml = product.promoTag
        ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg ${promoCls} text-[9px] sm:text-[10px] font-semibold truncate max-w-[130px]">${escapeHtml(product.promoTag)}</span>`
        : (discountPct > 0 ? `<span class="px-2 py-0.5 rounded-lg discount-pill text-[9px] sm:text-[10px] font-semibold tabular-nums">-${discountPct}%</span>` : `<span></span>`);

      const ctaHtml = outOfStock
        ? `<button type="button" onclick="toggleRestockAlert('${escapeHtml(product.id)}', event)" class="px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl ${isRestockSet ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'modal-pill-btn'} text-[10px] sm:text-[11px] font-semibold transition flex items-center gap-1 shrink-0">
            <span>${isRestockSet ? '✓' : '🔔'}</span>
            <span>${isRestockSet ? (isKm ? 'បានកត់ត្រា' : 'Notified') : (isKm ? 'អស់ស្តុក' : 'Out')}</span>
          </button>`
        : `<button type="button" onclick="event.stopPropagation(); openProductModal('${escapeHtml(product.id)}')" class="px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl accent-gradient hover:brightness-105 active:scale-95 text-white text-[11px] sm:text-xs font-semibold transition flex items-center gap-1 shrink-0">
            <span class="sm:hidden">${compactBuy}</span>
            <span class="hidden sm:inline">${dict.buyNow}</span>
            <i data-lucide="chevron-right" class="w-3 h-3"></i>
          </button>`;

      if (state.viewMode === 'list') {
        return `
          <div onclick="openProductModal('${escapeHtml(product.id)}')" class="clean-card card-enter group rounded-2xl p-3.5 flex items-center gap-3 cursor-pointer ${outOfStock ? 'opacity-80' : ''}">
            <div class="relative w-14 h-14 rounded-2xl product-icon-tile ${tileBg} border border-stone-100 flex items-center justify-center p-1.5 shrink-0 overflow-hidden ${iconColor} [&>svg]:w-full [&>svg]:h-full [&>svg]:rounded-xl [&>svg]:transition-transform [&>svg]:duration-300 group-hover:[&>svg]:scale-110 [&>img]:w-full [&>img]:h-full [&>img]:rounded-xl [&>img]:transition-transform [&>img]:duration-300 group-hover:[&>img]:scale-110">
              ${product.iconSvg}
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <h3 class="font-bold text-xs sm:text-sm text-stone-900 line-clamp-1">${escapeHtml(product.name)}</h3>
                ${discountPct > 0 ? `<span class="px-1.5 py-0.5 rounded-lg discount-pill text-[9px] font-semibold tabular-nums">-${discountPct}%</span>` : ''}
              </div>
              <p class="text-[11px] font-medium text-stone-500 line-clamp-1 mt-0.5">${escapeHtml(desc)}</p>
              <div class="flex items-center gap-2 mt-1 text-[10px]">
                <span class="${outOfStock ? 'text-rose-600 font-semibold' : 'instock-badge font-semibold'} tabular-nums">${outOfStock ? dict.outStockLabel : `${product.stockCount ?? 1} ${isKm ? 'ក្នុងស្តុក' : 'in stock'}`}</span>
                <span class="text-stone-400">•</span>
                <span class="text-stone-400 font-medium">${escapeHtml(warrantyTag)}</span>
              </div>
            </div>
            <div class="flex flex-col items-end gap-1.5 shrink-0">
              <div class="text-right tabular-nums">
                <div class="text-sm font-bold text-stone-900 leading-tight">${formatMoney(minPrice)}</div>
                ${origPrice ? `<div class="text-[10px] text-stone-400 line-through">${formatMoney(origPrice)}</div>` : ''}
              </div>
              ${ctaHtml}
            </div>
          </div>
        `;
      }

      return `
        <div onclick="openProductModal('${escapeHtml(product.id)}')" class="clean-card card-enter group rounded-3xl p-3 sm:p-4 flex flex-col justify-between cursor-pointer ${outOfStock ? 'opacity-85' : ''}">
          <div>
            <!-- Top Promo Pill & Live Stock Count Pill -->
            <div class="flex items-center justify-between gap-1.5 mb-2">
              ${promoBadgeHtml}
              ${stockPillHtml}
            </div>

            <!-- Clean Brand Showcase Tile with Bottom Favorite & Warranty -->
            <div class="relative w-full mb-2.5 sm:mb-3 py-4 sm:py-5 rounded-2xl product-icon-tile ${tileBg} border border-stone-100/80 flex items-center justify-center ${iconColor} overflow-hidden">
              <div class="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl flex items-center justify-center overflow-hidden transition-transform duration-300 group-hover:scale-110 [&>svg]:w-full [&>svg]:h-full [&>svg]:rounded-2xl [&>img]:w-full [&>img]:h-full [&>img]:rounded-2xl">
                ${product.iconSvg}
              </div>
              <span class="tile-warranty-pill absolute bottom-2 left-2 px-2 py-0.5 rounded-lg text-[9px] font-semibold bg-white/90 text-stone-700 border border-stone-200/80 shadow-sm">
                ${escapeHtml(warrantyTag)}
              </span>
              <button type="button" onclick="toggleFavorite('${escapeHtml(product.id)}', event)" class="tile-fav-btn absolute bottom-2 right-2 w-7 h-7 rounded-xl bg-white/90 hover:bg-rose-50 border border-stone-200/80 shadow-sm flex items-center justify-center text-xs transition active:scale-90" aria-label="Favorite">
                ${isFav ? '❤️' : '🤍'}
              </button>
            </div>

            <!-- Category Label -->
            <div class="flex items-center justify-between gap-1 text-[10px] font-semibold">
              <span class="text-stone-400 truncate">${escapeHtml(catLabel)}</span>
            </div>

            <!-- Title & Short Description -->
            <div class="mt-1">
              <h3 class="font-bold text-xs sm:text-sm text-stone-900 leading-snug line-clamp-2 min-h-[2.5em]">${escapeHtml(product.name)}</h3>
              <p class="text-[11px] font-medium text-stone-500 mt-0.5 line-clamp-1 leading-relaxed">${escapeHtml(desc)}</p>
            </div>
          </div>

          <!-- Footer Price + Responsive CTA -->
          <div class="mt-2.5 pt-2.5 border-t border-stone-100 flex items-center justify-between gap-1.5">
            <div class="min-w-0 tabular-nums">
              <div class="flex items-baseline gap-1 flex-wrap">
                <span class="text-sm sm:text-base font-bold text-stone-900 leading-tight">${formatMoney(minPrice)}</span>
                ${origPrice ? `<span class="text-[10px] text-stone-400 line-through">${formatMoney(origPrice)}</span>` : ''}
              </div>
              <div class="text-[10px] font-medium text-stone-400 truncate">${formatAltMoney(minPrice)}</div>
            </div>
            ${ctaHtml}
          </div>
        </div>
      `;
    }

    function renderProducts() {
      const query = document.getElementById('search-input').value.trim().toLowerCase();
      const sortEl = document.getElementById('sort-select');
      const sortBy = sortEl ? sortEl.value : 'popular';
      const grid = document.getElementById('product-grid');
      const outSection = document.getElementById('out-of-stock-section');
      const outGrid = document.getElementById('out-of-stock-grid');
      const empty = document.getElementById('empty-state');

      const filtered = state.products.filter(p => {
        const matchesCat = state.category === 'all'
          ? true
          : (state.category === 'favorites' ? state.favorites.includes(p.id) : p.category === state.category);
        const searchHay = [
          p.name || '',
          p.descKm || '',
          p.descEn || '',
          p.shortLabel || '',
          p.categoryTag || '',
          p.groupSlug || '',
          (p.featuresKm || []).join(' ')
        ].join(' ').toLowerCase();
        const matchesQuery = !query || searchHay.includes(query);
        const matchesStock = !state.filterInStockOnly || p.inStock !== false;
        return matchesCat && matchesQuery && matchesStock;
      });

      const minPriceOf = (p) => Math.min(...p.plans.map(pl => pl.price));
      const maxDiscOf = (p) => {
        const c = p.plans.reduce((a, b) => (a.price < b.price ? a : b), p.plans[0]);
        return c.origPrice && c.origPrice > c.price ? (1 - c.price / c.origPrice) : 0;
      };

      const inStockItems = filtered.filter(p => p.inStock !== false);
      if (sortBy === 'price-asc') inStockItems.sort((a, b) => minPriceOf(a) - minPriceOf(b));
      else if (sortBy === 'price-desc') inStockItems.sort((a, b) => minPriceOf(b) - minPriceOf(a));
      else if (sortBy === 'discount') inStockItems.sort((a, b) => maxDiscOf(b) - maxDiscOf(a));

      const outStockItems = filtered.filter(p => p.inStock === false);

      const layoutCls = state.viewMode === 'list'
        ? 'grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3'
        : 'grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-4';
      grid.className = layoutCls;
      outGrid.className = layoutCls;

      const countBadge = document.getElementById('products-count-badge');
      if (countBadge) countBadge.textContent = filtered.length;

      if (filtered.length === 0) {
        grid.innerHTML = '';
        outGrid.innerHTML = '';
        outSection.classList.add('hidden');
        empty.classList.remove('hidden');
        safeCreateIcons();
        return;
      }

      empty.classList.add('hidden');
      if (query) {
        const unified = [...inStockItems, ...outStockItems];
        grid.innerHTML = unified.map(renderProductCardHtml).join('');
        outSection.classList.add('hidden');
        outGrid.innerHTML = '';
      } else {
        grid.innerHTML = inStockItems.map(renderProductCardHtml).join('');
        if (outStockItems.length > 0 && !state.filterInStockOnly) {
          outSection.classList.remove('hidden');
          outGrid.innerHTML = outStockItems.map(renderProductCardHtml).join('');
        } else {
          outSection.classList.add('hidden');
          outGrid.innerHTML = '';
        }
      }

      safeCreateIcons();
    }

    let activeProduct = null;
    let selectedPlanIndex = 0;
    let modalQty = 1;

    function openProductModal(productId) {
      activeProduct = state.products.find(p => p.id === productId);
      if (!activeProduct) return;
      selectedPlanIndex = 0;
      modalQty = 1;
      renderProductModalContent();
      const modal = document.getElementById('product-modal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred('light');
    }

    function closeProductModal() {
      const modal = document.getElementById('product-modal');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    function selectPlanOption(idx) {
      selectedPlanIndex = idx;
      renderProductModalContent();
      if (tg && tg.HapticFeedback) tg.HapticFeedback.selectionChanged();
    }

    function setModalQty(nextQty) {
      modalQty = Math.max(1, Math.min(20, nextQty));
      renderProductModalContent();
      if (tg && tg.HapticFeedback) tg.HapticFeedback.selectionChanged();
    }

    function syncModalContact(val) {
      const mainContact = document.getElementById('customer-contact');
      if (mainContact) mainContact.value = val;
      const modalInput = document.getElementById('modal-contact-input');
      const errEl = document.getElementById('modal-contact-error');
      if (modalInput) modalInput.classList.remove('border-rose-500', 'ring-2', 'ring-rose-300');
      if (errEl) errEl.classList.add('hidden');
    }

    function syncModalNote(val) {
      const mainNote = document.getElementById('customer-note');
      if (mainNote) mainNote.value = val;
    }

    function applyModalPromoCode() {
      const modalInput = document.getElementById('modal-promo-input');
      const mainPromo = document.getElementById('promo-code-input');
      if (modalInput && mainPromo) {
        mainPromo.value = modalInput.value;
        applyPromoCode();
        renderProductModalContent();
      }
    }

    function shareActiveProduct() {
      if (!activeProduct) return;
      const chosenPlan = activeProduct.plans[selectedPlanIndex];
      const text = `${activeProduct.name} (${chosenPlan.labelEn}) - $${chosenPlan.price.toFixed(2)} | Tubstore`;
      if (navigator.share) {
        navigator.share({ title: activeProduct.name, text }).catch(() => {});
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
        showToast(state.lang === 'km' ? 'បានចម្លងព័ត៌មានផលិតផល!' : 'Product info copied!', '🔗');
      }
    }

    function renderProductModalContent() {
      if (!activeProduct) return;
      const isKm = state.lang === 'km';
      const dict = I18N[state.lang];
      const isFav = state.favorites.includes(activeProduct.id);
      const isRestockSet = state.restockAlerts.includes(activeProduct.id);
      const desc = isKm ? activeProduct.descKm : activeProduct.descEn;
      const chosenPlan = activeProduct.plans[selectedPlanIndex] || activeProduct.plans[0];
      const outOfStock = activeProduct.inStock === false || chosenPlan.stock === 0;
      const origPrice = chosenPlan.origPrice && chosenPlan.origPrice > chosenPlan.price ? chosenPlan.origPrice : null;
      const discountPct = origPrice ? Math.round((1 - chosenPlan.price / origPrice) * 100) : 0;
      const stockCount = chosenPlan.stock !== undefined ? chosenPlan.stock : (activeProduct.stockCount !== undefined ? activeProduct.stockCount : 15);
      const categoryTag = activeProduct.categoryTag || activeProduct.shortLabel || 'PREMIUM';
      const statusBadge = isKm ? activeProduct.badge : (activeProduct.badgeEn || activeProduct.badge);
      const features = (chosenPlan.features && chosenPlan.features.length ? chosenPlan.features : (isKm ? activeProduct.featuresKm : activeProduct.featuresEn)) || [desc];
      const howToUse = (chosenPlan.howToUse && chosenPlan.howToUse.length ? chosenPlan.howToUse : (isKm ? activeProduct.howToUseKm : activeProduct.howToUseEn)) || [
        isKm ? 'បញ្ចូល Telegram @Username ឬ Email របស់អ្នក' : 'Enter your Telegram @Username or Email',
        isKm ? 'ចុចបញ្ជាទិញ រួច Admin នឹងផ្ញើគណនីជូនភ្លាមៗ!' : 'Place order and Admin delivers right away!'
      ];
      const warrantyText = chosenPlan.warranty || (isKm ? activeProduct.warrantyKm : activeProduct.warrantyEn) || activeProduct.warrantyTag || 'Full Warranty';
      const contactLabel = (isKm ? activeProduct.contactLabelKm : activeProduct.contactLabelEn) || (isKm ? 'Telegram @Username ឬ Email (Required):' : 'Telegram @Username or Email (Required):');
      const contactHint = (isKm ? activeProduct.contactHintKm : activeProduct.contactHintEn) || (isKm ? 'Admin នឹងបញ្ជូនគណនីទៅកាន់ទំនាក់ទំនងនេះភ្លាមៗ!' : 'Admin will deliver your account to this contact!');

      const rawSubtotal = chosenPlan.price * modalQty;
      let modalDiscount = 0;
      if (state.appliedCoupon) {
        modalDiscount = state.appliedCoupon.type === 'percent'
          ? rawSubtotal * (state.appliedCoupon.value / 100)
          : Math.min(rawSubtotal, state.appliedCoupon.value);
      }
      const lineTotal = Math.max(0, rawSubtotal - modalDiscount);
      const qrOn = !(state.khqrConfig && state.khqrConfig.qrEnabled === false);
      const canPayWallet = qrOn && !outOfStock && state.walletBalance >= lineTotal && lineTotal > 0;
      const currentContact = document.getElementById('customer-contact') ? document.getElementById('customer-contact').value : '';
      const currentNote = document.getElementById('customer-note') ? document.getElementById('customer-note').value : '';
      const currentPromo = state.appliedCoupon ? state.appliedCoupon.code : (document.getElementById('promo-code-input') ? document.getElementById('promo-code-input').value : '');
      const adminHandleDisplay = '@' + getAdminSupportHandleClean();

      const modalContactLabel = qrOn
        ? contactLabel
        : (isKm ? 'Telegram @Username ឬ Email (ស្រេចចិត្ត / Optional):' : 'Telegram @Username or Email (Optional):');
      const modalContactHint = qrOn
        ? contactHint
        : (isKm
            ? `Admin (${adminHandleDisplay}) នឹងឆ្លើយតប និងផ្ញើ QR បង់ប្រាក់ជូនអ្នកដោយផ្ទាល់ក្នុង Telegram!`
            : `Admin (${adminHandleDisplay}) will reply and send you the payment QR directly in Telegram!`);

      const modalBuyLabel = qrOn
        ? `<span>⚡</span><span class="tabular-nums">${dict.buyNow} • ${formatMoney(lineTotal)}</span>`
        : `<span>✈️</span><span class="tabular-nums">${isKm ? 'ទិញតាម Admin' : 'Order via Admin'} • ${formatMoney(lineTotal)}</span>`;

      const footerHtml = outOfStock
        ? `<div class="px-4 py-3 modal-sticky-footer flex items-center gap-2.5 shrink-0">
            <button type="button" onclick="toggleRestockAlert('${escapeHtml(activeProduct.id)}', event); renderProductModalContent();" class="w-full py-3 px-4 rounded-xl ${isRestockSet ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'modal-pill-btn'} font-semibold text-xs sm:text-sm transition flex items-center justify-center gap-2">
              <span>${isRestockSet ? '✅' : '🔔'}</span>
              <span>${isRestockSet ? (isKm ? 'បានបើកការជូនដំណឹងពេលមានស្តុកវិញ' : 'Restock Alert Enabled') : (isKm ? 'ជូនដំណឹងពេលមានស្តុកវិញ (Notify Restock)' : 'Notify Me When Restocked')}</span>
            </button>
          </div>`
        : `<div class="px-4 py-3 modal-sticky-footer space-y-2 shrink-0">
            <div class="grid grid-cols-5 gap-2">
              <button type="button" onclick="addSelectedPlanToCart(false)" class="col-span-2 py-3 px-3 rounded-xl modal-pill-btn font-semibold text-xs sm:text-sm transition flex items-center justify-center gap-1.5">
                <span>🛍️</span>
                <span>${dict.addToCart}</span>
              </button>
              <button type="button" onclick="buyNowWithKhqr()" class="col-span-3 py-3 px-4 rounded-xl accent-gradient hover:brightness-105 text-white font-semibold text-xs sm:text-sm transition flex items-center justify-center gap-1.5 active:scale-[0.99]">
                ${modalBuyLabel}
              </button>
            </div>
            ${canPayWallet ? `
              <button type="button" onclick="payWithWalletFromModal()" class="w-full py-2.5 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-semibold text-xs transition flex items-center justify-center gap-1.5 tabular-nums">
                <span>💳</span>
                <span>${isKm ? `ទូទាត់ភ្លាមតាមកាបូប Wallet (${formatMoney(state.walletBalance)})` : `Pay with Wallet (${formatMoney(state.walletBalance)})`}</span>
              </button>
            ` : ''}
          </div>`;

      document.getElementById('product-modal-content').innerHTML = `
        <!-- Top Modal Header + Scrollable Body -->
        <div class="p-4 overflow-y-auto space-y-3.5 flex-1">
          <div class="w-10 h-1 rounded-full bg-slate-500/40 mx-auto -mt-1 mb-1 sm:hidden"></div>
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-semibold accent-soft-bg border">
                ✦ ${escapeHtml(categoryTag)}
              </span>
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-semibold border ${outOfStock ? 'discount-pill' : (activeProduct.badgeClass || 'bg-emerald-50 text-emerald-700 border-emerald-200')}">
                ${outOfStock ? dict.outStockLabel : escapeHtml(statusBadge)}
              </span>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" onclick="toggleFavorite('${escapeHtml(activeProduct.id)}', event)" class="px-2.5 py-1.5 rounded-xl modal-pill-btn text-[11px] font-semibold flex items-center gap-1 transition" aria-label="Favorite">
                <span>${isFav ? '❤️' : '🤍'}</span>
              </button>
              <button type="button" onclick="shareActiveProduct()" class="px-2.5 py-1.5 rounded-xl modal-pill-btn text-[11px] font-semibold flex items-center gap-1 transition">
                <span>↗</span>
                <span>Share</span>
              </button>
              <button type="button" onclick="closeProductModal()" class="p-1.5 rounded-xl modal-pill-btn transition" aria-label="Close">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>
          </div>

          <!-- Product Title + Big Price & Stock -->
          <div class="flex items-start gap-3">
            <div class="w-16 h-16 rounded-2xl product-icon-tile ${activeProduct.tileBg || 'bg-amber-50'} border border-stone-200/70 flex items-center justify-center p-1 shrink-0 overflow-hidden shadow-sm">
              <div class="w-full h-full flex items-center justify-center rounded-xl overflow-hidden [&>svg]:w-full [&>svg]:h-full [&>svg]:rounded-xl [&>img]:w-full [&>img]:h-full [&>img]:rounded-xl">${activeProduct.iconSvg}</div>
            </div>
            <div class="min-w-0 flex-1">
              <h3 class="font-bold text-base sm:text-lg text-stone-900 leading-snug">${escapeHtml(activeProduct.name)}</h3>
              <div class="flex flex-wrap items-center gap-2 mt-1">
                <span class="text-2xl font-bold text-stone-900 tabular-nums leading-none">${formatMoney(chosenPlan.price)}</span>
                ${origPrice ? `<span class="text-xs text-stone-400 line-through font-medium tabular-nums">${formatMoney(origPrice)}</span>` : ''}
                ${discountPct > 0 ? `<span class="px-2 py-0.5 rounded-lg discount-pill text-[10px] font-semibold tabular-nums">-${discountPct}% OFF</span>` : ''}
                <span class="text-xs font-semibold tabular-nums ${outOfStock ? 'text-rose-600' : 'instock-badge'}">
                  ${outOfStock ? dict.outStockLabel : (isKm ? `មានក្នុងស្តុក (${stockCount} គណនី)` : `In Stock (${stockCount} accounts)`)}
                </span>
              </div>
              <div class="text-[11px] text-stone-400 font-medium tabular-nums mt-0.5">≈ ${formatAltMoney(chosenPlan.price)}</div>
            </div>
          </div>

          <!-- Plan / Duration Selector Grid -->
          <div class="p-4 rounded-2xl modal-inner-card space-y-3">
            <label class="block text-xs font-semibold text-stone-700">
              ${isKm ? 'ជ្រើសរើសរយៈពេល:' : 'Select Plan / Duration:'}
            </label>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
              ${activeProduct.plans.map((plan, idx) => {
                const isSelected = idx === selectedPlanIndex;
                const shortTitle = isKm ? (plan.shortKm || plan.labelKm) : (plan.shortEn || plan.labelEn);
                const planOos = plan.stock === 0;
                return `
                  <button type="button" onclick="selectPlanOption(${idx})" class="relative p-2.5 rounded-xl border text-center transition flex flex-col items-center justify-center gap-0.5 ${isSelected ? 'accent-gradient border-transparent text-white' : 'modal-pill-btn'} ${planOos ? 'opacity-65' : ''}">
                    <span class="text-[11px] font-semibold leading-tight line-clamp-2">${escapeHtml(shortTitle)}</span>
                    <span class="text-xs sm:text-sm font-bold tabular-nums ${isSelected ? 'text-white' : 'accent-text'}">${formatMoney(plan.price)}</span>
                    ${planOos ? `<span class="text-[9px] font-semibold ${isSelected ? 'text-white/90' : 'text-rose-600'}">${isKm ? 'អស់ស្តុក' : 'Out'}</span>` : ''}
                  </button>
                `;
              }).join('')}
            </div>
            <div class="text-[11px] font-medium text-stone-500 pt-0.5">
              ✓ ${escapeHtml(isKm ? chosenPlan.labelKm : chosenPlan.labelEn)}
            </div>
          </div>

          <!-- Quantity Selector + Quick Multipliers -->
          <div class="p-4 rounded-2xl modal-inner-card space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5">
                <span class="text-xs font-semibold text-stone-700">${isKm ? 'ចំនួន:' : 'Qty:'}</span>
                <div class="inline-flex items-center modal-pill-btn rounded-xl p-0.5 gap-0.5">
                  <button type="button" onclick="setModalQty(${modalQty - 1})" class="w-7 h-7 rounded-lg hover:bg-white/10 font-bold text-sm flex items-center justify-center transition">-</button>
                  <span class="w-8 text-center text-xs font-bold text-stone-900 tabular-nums">${modalQty}</span>
                  <button type="button" onclick="setModalQty(${modalQty + 1})" class="w-7 h-7 rounded-lg hover:bg-white/10 font-bold text-sm flex items-center justify-center transition">+</button>
                </div>
              </div>
              <div class="text-right tabular-nums">
                <div class="text-xs font-semibold text-stone-700">
                  ${isKm ? 'សរុប:' : 'Total:'} <span class="text-sm font-bold accent-text">${formatMoney(lineTotal)}</span>
                </div>
                <div class="text-[10px] font-medium text-stone-400">≈ ${formatAltMoney(lineTotal)}</div>
              </div>
            </div>

            <div class="grid grid-cols-5 gap-1.5">
              ${[1, 2, 3, 5, 10].map(q => `
                <button type="button" onclick="setModalQty(${q})" class="py-1.5 rounded-xl text-xs font-semibold border transition tabular-nums ${modalQty === q ? 'accent-gradient border-transparent text-white' : 'modal-pill-btn'}">
                  ${q}x
                </button>
              `).join('')}
            </div>
          </div>

          <!-- Product Details, Features, How-To-Use & Warranty -->
          <div class="p-4 rounded-2xl modal-inner-card space-y-3 text-xs">
            <div class="font-bold text-stone-900">
              ${isKm ? 'ព័ត៌មានលម្អិត & ការធានា' : 'Product Details & Warranty'}
            </div>

            <div class="space-y-1.5">
              <div class="font-semibold text-stone-900 flex items-center gap-1.5 tabular-nums">
                <span class="accent-text">✦</span>
                <span>${escapeHtml(activeProduct.name)} — ${formatMoney(chosenPlan.price)}</span>
              </div>
              <div class="font-semibold text-stone-700 flex items-center gap-1.5 pt-1">
                <span class="accent-text">✦</span>
                <span>${isKm ? 'អត្ថប្រយោជន៍គណនី (Features & Benefits)' : 'Features & Benefits'}</span>
              </div>
              <ul class="space-y-1 pl-4 text-[11px] font-medium text-stone-600 list-disc leading-relaxed">
                ${features.map(f => `<li>${escapeHtml(f)}</li>`).join('')}
              </ul>
            </div>

            <div class="space-y-1.5 pt-2.5 border-t border-stone-200">
              <div class="font-semibold text-sky-700 flex items-center gap-1.5">
                <span>📖</span>
                <span>${isKm ? 'របៀបទិញ និងប្រើប្រាស់ (HOW TO USE)' : 'HOW TO USE'}</span>
              </div>
              <ol class="space-y-1 pl-4 text-[11px] font-medium text-stone-600 list-decimal leading-relaxed">
                ${howToUse.map(step => `<li>${escapeHtml(step)}</li>`).join('')}
              </ol>
            </div>

            <div class="pt-2.5 border-t border-stone-200 flex items-center gap-1.5 text-[11px] font-semibold instock-badge">
              <span>🛡️</span>
              <span>${escapeHtml(warrantyText)}</span>
            </div>
          </div>

          <!-- Delivery Info / Auto-Captured Telegram Buyer & Optional Email/Note Card -->
          <div class="p-4 rounded-2xl modal-inner-card space-y-3">
            ${qrOn ? `
              <div class="space-y-1.5">
                <label class="block text-xs font-semibold text-sky-700">
                  📧 ${escapeHtml(modalContactLabel)}
                </label>
                <input type="text" id="modal-contact-input" value="${escapeHtml(currentContact)}" oninput="syncModalContact(this.value)" placeholder="e.g. @username or name@gmail.com" class="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 text-xs sm:text-sm text-stone-900 placeholder-stone-400 focus:outline-none focus:border-amber-400" />
                <div id="modal-contact-error" class="hidden text-[11px] font-semibold text-rose-600"></div>
              </div>
            ` : (() => {
              const autoBuyer = getAutoTelegramBuyer();
              const badgeSub = autoBuyer.id
                ? `${autoBuyer.displayLine} • ID: ${autoBuyer.id}`
                : autoBuyer.displayLine;
              return `
                <div class="flex items-center gap-2.5 p-2.5 rounded-xl modal-pill-btn">
                  <div class="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-400/30 text-sky-400 flex items-center justify-center shrink-0 text-sm">${autoBuyer.isTelegram ? '✈️' : '🌐'}</div>
                  <div class="min-w-0 flex-1">
                    <div class="text-[10px] font-semibold uppercase tracking-wider text-sky-700">
                      ${isKm ? 'គណនីអ្នកទិញ (ចាប់យកស្វ័យប្រវត្តិ)' : 'Buyer Profile (Auto-Captured)'}
                    </div>
                    <div class="text-xs font-bold text-stone-900 truncate tabular-nums">${escapeHtml(badgeSub)}</div>
                  </div>
                </div>
              `;
            })()}
            <div class="space-y-1.5">
              <label class="block text-xs font-semibold text-stone-700">
                📝 ${qrOn
                  ? (isKm ? 'ចំណាំបន្ថែម (ស្រេចចិត្ត / Optional Note):' : 'Additional Note (Optional):')
                  : (isKm ? 'Email ឬ ចំណាំបន្ថែម (ស្រេចចិត្ត / Optional Email or Note):' : 'Optional Email or Note (for account delivery):')}
              </label>
              <input type="text" id="modal-note-input" value="${escapeHtml(currentNote)}" oninput="syncModalNote(this.value)" placeholder="${isKm ? 'ឧ. example@gmail.com ឬ ចំណាំបន្ថែម...' : 'e.g. yourname@gmail.com or delivery note...'}" class="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 text-xs text-stone-900 placeholder-stone-400 focus:outline-none focus:border-amber-400" />
            </div>
            <p class="text-[11px] font-medium text-stone-500 leading-relaxed">
              💡 ${escapeHtml(modalContactHint)}
            </p>
          </div>

          <!-- Dashed Promo Code Card -->
          <div class="p-4 rounded-2xl modal-inner-card border-dashed space-y-2.5">
            <label class="block text-[11px] font-semibold uppercase tracking-wider text-stone-700">
              🎟️ PROMO CODE
            </label>
            <div class="flex gap-2">
              <input type="text" id="modal-promo-input" value="${escapeHtml(currentPromo)}" placeholder="Enter promo code" class="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-white border border-stone-200 text-xs font-mono uppercase text-stone-900 focus:outline-none focus:border-amber-400" />
              <button type="button" onclick="applyModalPromoCode()" class="px-4 py-2.5 rounded-xl modal-pill-btn text-xs font-semibold transition shrink-0">
                Apply
              </button>
            </div>
            ${state.appliedCoupon ? `<div class="text-[11px] font-semibold instock-badge">✅ ${escapeHtml(state.appliedCoupon.code)}: ${escapeHtml(state.appliedCoupon.label)}</div>` : ''}
          </div>
        </div>

        ${footerHtml}
      `;
      safeCreateIcons();
    }

    // =========================================================================
    // 9. LUCKY SPIN WHEEL & DAILY REWARDS GAME
    // =========================================================================
    const WHEEL_SEGMENTS = [
      { label: '10% OFF', color: '#F97316', type: 'coupon', code: 'SPIN10', discountType: 'percent', value: 10, desc: 'កូដបញ្ចុះតម្លៃ 10% (Code: SPIN10)' },
      { label: '+50 PTS', color: '#10B981', type: 'points', value: 50, desc: 'ទទួលបាន 50 ពិន្ទុបន្ថែមក្នុងកាបូប!' },
      { label: '$1.00 OFF', color: '#F59E0B', type: 'coupon', code: 'LUCKY1$', discountType: 'fixed', value: 1.00, desc: 'ប័ណ្ណទឹកប្រាក់ $1.00 (Code: LUCKY1$)' },
      { label: '+25 PTS', color: '#0EA5E9', type: 'points', value: 25, desc: 'ទទួលបាន 25 ពិន្ទុបន្ថែមក្នុងកាបូប!' },
      { label: '20% VIP', color: '#8B5CF6', type: 'coupon', code: 'VIP20', discountType: 'percent', value: 20, desc: 'កូដបញ្ចុះតម្លៃពិសេស 20% (Code: VIP20)' },
      { label: '+100 PTS', color: '#059669', type: 'points', value: 100, desc: 'អស្ចារ្យ! ទទួលបាន 100 ពិន្ទុ!' },
      { label: 'CAPCUT 7D', color: '#EC4899', type: 'coupon', code: 'CAPFREE', discountType: 'fixed', value: 1.50, desc: 'ប័ណ្ណ $1.50 សម្រាប់ CapCut Pro (Code: CAPFREE)' },
      { label: '+15 PTS', color: '#78716C', type: 'points', value: 15, desc: 'ទទួលបាន 15 ពិន្ទុលើកទឹកចិត្ត!' }
    ];

    let currentWheelAngle = 0;
    let isWheelSpinning = false;

    function drawLuckyWheel(rotationRad) {
      const canvas = document.getElementById('lucky-wheel-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const size = canvas.width;
      const center = size / 2;
      const radius = center - 6;
      const arc = (2 * Math.PI) / WHEEL_SEGMENTS.length;

      ctx.clearRect(0, 0, size, size);

      WHEEL_SEGMENTS.forEach((seg, i) => {
        const startAngle = rotationRad + i * arc;
        const endAngle = startAngle + arc;

        ctx.beginPath();
        ctx.moveTo(center, center);
        ctx.arc(center, center, radius, startAngle, endAngle);
        ctx.closePath();
        ctx.fillStyle = seg.color;
        ctx.fill();

        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.stroke();

        ctx.save();
        ctx.translate(center, center);
        ctx.rotate(startAngle + arc / 2);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 12px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(seg.label, radius - 16, 4);
        ctx.restore();
      });
    }

    function spinLuckyWheel() {
      if (isWheelSpinning) return;

      if (state.freeSpins > 0) {
        state.freeSpins -= 1;
        saveUserState();
      } else if (state.points >= 50) {
        state.points -= 50;
        saveUserState();
      } else {
        showToast('ពិន្ទុមិនគ្រប់គ្រាន់ទេ (ត្រូវការ 50 PTS)', '⚠️');
        return;
      }

      updateRewardsUI();
      isWheelSpinning = true;

      const winIndex = Math.floor(Math.random() * WHEEL_SEGMENTS.length);
      const arc = (2 * Math.PI) / WHEEL_SEGMENTS.length;
      const targetAngle = -Math.PI / 2 - (winIndex * arc + arc / 2);
      const extraSpins = 6 * 2 * Math.PI;
      const finalAngle = currentWheelAngle + extraSpins + ((targetAngle - currentWheelAngle) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);

      const duration = 4200;
      const startTime = performance.now();
      const startAngle = currentWheelAngle;

      function animateSpin(now) {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const easeOut = 1 - Math.pow(1 - progress, 4);
        currentWheelAngle = startAngle + (finalAngle - startAngle) * easeOut;
        drawLuckyWheel(currentWheelAngle);

        if (progress < 1) {
          requestAnimationFrame(animateSpin);
        } else {
          isWheelSpinning = false;
          handleWheelWin(WHEEL_SEGMENTS[winIndex]);
        }
      }
      requestAnimationFrame(animateSpin);
    }

    function handleWheelWin(prize) {
      if (prize.type === 'points') {
        state.points += prize.value;
      } else if (prize.type === 'coupon') {
        const exists = state.coupons.find(c => c.code === prize.code);
        if (!exists) {
          state.coupons.unshift({
            code: prize.code,
            label: prize.desc,
            type: prize.discountType,
            value: prize.value
          });
        }
      }
      saveUserState();

      updateRewardsUI();
      triggerConfetti();
      if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');

      document.getElementById('spin-win-title').textContent = prize.label;
      document.getElementById('spin-win-desc').textContent = prize.desc;
      const modal = document.getElementById('spin-win-modal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    }

    function closeSpinWinModal() {
      const modal = document.getElementById('spin-win-modal');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    function buyExtraSpin() {
      if (state.points < 50) {
        showToast('អ្នកត្រូវការយ៉ាងតិច 50 PTS ដើម្បីប្តូរយក 1 Spin!', '⚠️');
        return;
      }
      state.points -= 50;
      state.freeSpins += 1;
      saveUserState();
      updateRewardsUI();
      showToast('បានប្តូរ 50 PTS យក +1 Spin ជោគជ័យ!', '🎟️');
    }

    function claimDailyCheckIn() {
      if (state.checkedInToday) {
        showToast('អ្នកបានទទួលពិន្ទុប្រចាំថ្ងៃរួចហើយ!', '✅');
        return;
      }
      state.checkedInDate = new Date().toDateString();
      state.checkedInToday = true;
      state.streakDays = state.streakDays >= 7 ? 1 : state.streakDays + 1;
      const bonus = state.streakDays === 7 ? 100 : 30;
      state.points += bonus;

      saveUserState();

      updateRewardsUI();
      triggerConfetti();
      showToast(`ទទួលបាន +${bonus} PTS ពី Daily Check-in!`, '🔥');
    }

    function updateRewardsUI() {
      document.getElementById('header-points-val').textContent = state.points;
      document.getElementById('header-streak-mini').textContent = state.streakDays;
      document.getElementById('free-spins-count').textContent = state.freeSpins;
      document.getElementById('spin-cost-label').textContent = state.freeSpins > 0 ? 'FREE' : '50 PTS';
      document.getElementById('streak-days-label').textContent = state.streakDays;

      const dot = document.getElementById('free-spin-dot');
      if (state.freeSpins > 0) dot.classList.remove('hidden');
      else dot.classList.add('hidden');

      const streakGrid = document.getElementById('daily-streak-grid');
      streakGrid.innerHTML = [1, 2, 3, 4, 5, 6, 7].map(day => {
        const done = day <= state.streakDays;
        return `
          <div class="p-2 rounded-xl border text-center ${done ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-stone-50 border-stone-200 text-stone-400'}">
            <div class="text-[9px] font-bold">D${day}</div>
            <div class="text-xs font-extrabold mt-0.5">${day === 7 ? '+100' : '+30'}</div>
          </div>
        `;
      }).join('');

      const checkinBtn = document.getElementById('claim-checkin-btn');
      if (state.checkedInToday) {
        checkinBtn.textContent = '✅ បានទទួលពិន្ទុថ្ងៃនេះរួចហើយ (Checked In)';
        checkinBtn.className = 'w-full py-2.5 px-4 rounded-2xl bg-stone-100 text-stone-400 font-bold text-xs cursor-default';
      }

      document.getElementById('coupons-count-text').textContent = `${state.coupons.length} Active`;
      const couponsList = document.getElementById('user-coupons-list');
      couponsList.innerHTML = state.coupons.map(c => `
        <div class="p-3 rounded-2xl bg-amber-50/60 border border-amber-200/80 flex items-center justify-between gap-2">
          <div>
            <span class="px-2 py-0.5 rounded-full bg-white border border-amber-200 text-orange-600 font-mono text-xs font-extrabold">${escapeHtml(c.code)}</span>
            <p class="text-[11px] text-stone-600 mt-1">${escapeHtml(c.label)}</p>
          </div>
          <button onclick="useCouponDirectly('${escapeHtml(c.code)}')" class="px-3 py-1.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white text-[11px] font-bold shadow-sm">
            ប្រើឥឡូវ
          </button>
        </div>
      `).join('');
    }

    function useCouponDirectly(code) {
      document.getElementById('promo-code-input').value = code;
      applyPromoCode();
      openCartDrawer();
    }

    function triggerConfetti() {
      const canvas = document.getElementById('confetti-canvas');
      const ctx = canvas.getContext('2d');
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;

      const colors = ['#F59E0B', '#F97316', '#10B981', '#EC4899', '#0EA5E9'];
      const particles = Array.from({ length: 75 }, () => ({
        x: canvas.width / 2,
        y: canvas.height / 2,
        vx: (Math.random() - 0.5) * 14,
        vy: (Math.random() - 0.7) * 14,
        size: Math.random() * 6 + 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1
      }));

      function frame() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        let active = false;
        particles.forEach(p => {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.35;
          p.alpha -= 0.016;
          if (p.alpha > 0) {
            active = true;
            ctx.globalAlpha = p.alpha;
            ctx.fillStyle = p.color;
            ctx.fillRect(p.x, p.y, p.size, p.size);
          }
        });
        ctx.globalAlpha = 1;
        if (active) requestAnimationFrame(frame);
        else ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      requestAnimationFrame(frame);
    }

    // =========================================================================
    // 10. CART, PROMO CODES & DIRECT TELEGRAM BOT SUBMISSION
    // =========================================================================
    function addSelectedPlanToCart(openCheckoutImmediately = false) {
      if (!activeProduct) return;
      const plan = activeProduct.plans[selectedPlanIndex];
      const cartKey = `${activeProduct.id}__${plan.id}`;
      const qtyToAdd = Math.max(1, modalQty || 1);

      const modalContact = document.getElementById('modal-contact-input');
      if (modalContact && modalContact.value.trim()) {
        document.getElementById('customer-contact').value = modalContact.value.trim();
      }

      const existing = state.cart.find(item => item.key === cartKey);
      if (existing) {
        existing.qty += qtyToAdd;
      } else {
        state.cart.push({
          key: cartKey,
          productId: activeProduct.id,
          productName: activeProduct.name,
          planId: plan.id,
          planLabelKm: plan.labelKm,
          planLabelEn: plan.labelEn,
          price: plan.price,
          qty: qtyToAdd
        });
      }

      saveCart();
      closeProductModal();
      if (openCheckoutImmediately) openCartDrawer();
      else showToast(state.lang === 'km' ? `បានដាក់ ${qtyToAdd}x ចូលកន្ត្រកទំនិញ!` : `Added ${qtyToAdd}x to cart!`, '🛒');
    }

    function updateCartQty(key, delta) {
      const idx = state.cart.findIndex(i => i.key === key);
      if (idx === -1) return;
      state.cart[idx].qty += delta;
      if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
      saveCart();
      renderCartItems();
    }

    function saveCart() {
      saveUserState();
      updateCartBadges();
    }

    function updateCartBadges() {
      const totalItems = state.cart.reduce((sum, item) => sum + item.qty, 0);
      document.getElementById('desktop-cart-badge').textContent = totalItems;
      const floatBar = document.getElementById('floating-cart-bar');
      const floatCnt = document.getElementById('float-cart-count');
      const floatTot = document.getElementById('float-cart-total');
      if (floatBar && floatCnt && floatTot) {
        const isStoreActive = !document.getElementById('view-store').classList.contains('hidden');
        if (totalItems > 0 && isStoreActive) {
          const { total } = calculateCartTotals();
          floatCnt.textContent = totalItems;
          floatTot.textContent = formatMoney(total);
          floatBar.classList.remove('hidden');
        } else {
          floatBar.classList.add('hidden');
        }
      }
    }

    function openCartDrawer() {
      renderCartItems();
      const modal = document.getElementById('cart-modal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    }

    function closeCartDrawer() {
      const modal = document.getElementById('cart-modal');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    function applyPromoCode() {
      const code = document.getElementById('promo-code-input').value.trim().toUpperCase();
      const tag = document.getElementById('active-coupon-tag');
      if (!code) {
        state.appliedCoupon = null;
        tag.classList.add('hidden');
        renderCartItems();
        return;
      }

      const found = state.coupons.find(c => c.code === code);
      if (found) {
        state.appliedCoupon = found;
        tag.textContent = `✅ បានប្រើកូដ ${found.code}: ${found.label}`;
        tag.classList.remove('hidden');
        showToast(`ប្រើកូដ ${found.code} ជោគជ័យ!`, '🎟️');
        renderCartItems();
      } else {
        showToast('កូដបញ្ចុះតម្លៃមិនត្រឹមត្រូវទេ!', '⚠️');
      }
    }

    function calculateCartTotals() {
      const subtotal = state.cart.reduce((sum, item) => sum + item.price * item.qty, 0);
      let discount = 0;
      if (state.appliedCoupon && subtotal > 0) {
        if (state.appliedCoupon.type === 'percent') {
          discount = subtotal * (state.appliedCoupon.value / 100);
        } else {
          discount = Math.min(subtotal, state.appliedCoupon.value);
        }
      }
      const total = Math.max(0, subtotal - discount);
      return { subtotal, discount, total };
    }

    function renderCartItems() {
      const container = document.getElementById('cart-items-container');
      const formSection = document.getElementById('checkout-form-section');
      const footer = document.getElementById('checkout-footer');

      if (state.cart.length === 0) {
        container.innerHTML = `<div class="text-center py-8 text-sm text-stone-400">🛒 កន្ត្រកទំនិញរបស់អ្នកនៅទំនេរ</div>`;
        formSection.classList.add('hidden');
        footer.classList.add('hidden');
        return;
      }

      formSection.classList.remove('hidden');
      footer.classList.remove('hidden');

      container.innerHTML = state.cart.map(item => {
        const lineTotal = item.price * item.qty;
        const planTitle = state.lang === 'km' ? item.planLabelKm : item.planLabelEn;
        return `
          <div class="p-3.5 rounded-2xl modal-inner-card flex items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="font-bold text-xs sm:text-sm text-stone-900 truncate">${escapeHtml(item.productName)}</div>
              <div class="text-[11px] font-medium text-stone-500 truncate">${escapeHtml(planTitle)}</div>
              <div class="text-xs font-bold accent-text tabular-nums mt-0.5">$${lineTotal.toFixed(2)}</div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button onclick="updateCartQty('${escapeHtml(item.key)}', -1)" class="w-7 h-7 rounded-xl modal-pill-btn font-bold text-sm flex items-center justify-center">-</button>
              <span class="w-5 text-center text-xs font-bold text-stone-900 tabular-nums">${item.qty}</span>
              <button onclick="updateCartQty('${escapeHtml(item.key)}', 1)" class="w-7 h-7 rounded-xl accent-gradient text-white font-bold text-sm flex items-center justify-center">+</button>
            </div>
          </div>
        `;
      }).join('');

      const { subtotal, discount, total } = calculateCartTotals();
      document.getElementById('summary-subtotal').textContent = formatMoney(subtotal);
      const discRow = document.getElementById('summary-discount-row');
      if (discount > 0) {
        discRow.classList.remove('hidden');
        document.getElementById('summary-discount').textContent = `-${formatMoney(discount)}`;
      } else {
        discRow.classList.add('hidden');
      }
      document.getElementById('summary-total-usd').textContent = formatMoney(total);
      document.getElementById('summary-total-khr').textContent = formatAltMoney(total);

      const qrOn = !(state.khqrConfig && state.khqrConfig.qrEnabled === false);
      const wBtn = document.getElementById('cart-wallet-pay-btn');
      const wLbl = document.getElementById('cart-wallet-pay-label');
      if (wBtn && wLbl) {
        if (!qrOn) {
          wBtn.classList.add('hidden');
        } else {
          wBtn.classList.remove('hidden');
          const enough = state.walletBalance >= total && total > 0;
          wLbl.textContent = state.lang === 'km'
            ? `💳 ទូទាត់តាមកាបូប Wallet (${formatMoney(state.walletBalance)})`
            : `💳 Pay with Wallet Balance (${formatMoney(state.walletBalance)})`;
          wBtn.disabled = !enough;
          wBtn.className = enough
            ? 'w-full py-2.5 px-5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-semibold text-xs flex items-center justify-center gap-2 transition tabular-nums'
            : 'w-full py-2.5 px-5 rounded-xl modal-pill-btn opacity-55 text-xs font-semibold flex items-center justify-center gap-2 cursor-not-allowed tabular-nums';
        }
      }
      const subOrderBtn = document.getElementById('submit-order-btn');
      if (subOrderBtn) subOrderBtn.classList.toggle('hidden', !qrOn);
    }

    async function payWithWalletFromModal() {
      if (!activeProduct) return;
      const plan = activeProduct.plans[selectedPlanIndex] || activeProduct.plans[0];
      const qty = Math.max(1, modalQty || 1);
      const rawSubtotal = plan.price * qty;
      let discount = 0;
      if (state.appliedCoupon && rawSubtotal > 0) {
        discount = state.appliedCoupon.type === 'percent'
          ? rawSubtotal * (state.appliedCoupon.value / 100)
          : Math.min(rawSubtotal, state.appliedCoupon.value);
      }
      const total = Math.max(0.01, rawSubtotal - discount);
      if (state.walletBalance < total) {
        showToast(state.lang === 'km' ? 'សមតុល្យកាបូបមិនគ្រប់គ្រាន់ទេ!' : 'Insufficient wallet balance!', '⚠️');
        return;
      }

      const modalContact = document.getElementById('modal-contact-input');
      const contactVal = (modalContact && modalContact.value.trim()) || document.getElementById('customer-contact').value.trim();
      const contactCheck = validateDeliveryContact(contactVal);
      if (!contactCheck.ok) {
        if (modalContact) {
          modalContact.classList.add('border-rose-500', 'ring-2', 'ring-rose-300');
          if (typeof modalContact.scrollIntoView === 'function') modalContact.scrollIntoView({ behavior: 'smooth', block: 'center' });
          modalContact.focus();
        }
        const errEl = document.getElementById('modal-contact-error');
        if (errEl) {
          errEl.textContent = '⚠️ សូមបញ្ចូល Telegram @Username ឬ Email របស់អ្នកជាមុនសិន មុននឹងចុចបន្ត!';
          errEl.classList.remove('hidden');
        }
        showToast(contactCheck.msg, '⚠️');
        return;
      }

      state.walletBalance = Math.max(0, Number((state.walletBalance - total).toFixed(2)));
      saveUserState();
      updateAllBalances();

      const itemsSummary = `1. ${formatOrderItemLine(activeProduct.name, plan.labelEn, qty, total)}`;
      const ok = await finalizeOrderSubmission({
        total,
        itemsSummary,
        customerContact: contactVal,
        warrantyTag: activeProduct.warrantyTag || 'Full Warranty',
        couponCode: state.appliedCoupon ? state.appliedCoupon.code : '',
        orderNote: state.appliedCoupon ? `Promo: ${state.appliedCoupon.code}` : '',
        orderType: 'Wallet Balance',
        clearCart: false
      });
      if (ok) closeProductModal();
    }

    async function payCartWithWallet() {
      if (state.cart.length === 0) return;
      const { total } = calculateCartTotals();
      if (state.walletBalance < total) {
        showToast(state.lang === 'km' ? 'សមតុល្យកាបូបមិនគ្រប់គ្រាន់ទេ! សូមបញ្ចូលប្រាក់ជាមុន' : 'Insufficient wallet balance! Please add funds first.', '⚠️');
        openWalletModal();
        return;
      }
      const contactInput = document.getElementById('customer-contact');
      const customerContact = contactInput.value.trim();
      if (!customerContact) {
        contactInput.focus();
        showToast(state.lang === 'km' ? 'សូមបញ្ចូល @Username ឬ Email!' : 'Please enter @Username or Email!', '⚠️');
        return;
      }

      state.walletBalance = Math.max(0, Number((state.walletBalance - total).toFixed(2)));
      saveUserState();
      updateAllBalances();

      const orderNote = document.getElementById('customer-note').value.trim();
      const itemsSummary = state.cart.map((item, i) =>
        `${i + 1}. ${formatOrderItemLine(item.productName, item.planLabelEn, item.qty, item.price * item.qty)}`
      ).join('\n');

      const ok = await finalizeOrderSubmission({
        total,
        itemsSummary,
        customerContact,
        couponCode: state.appliedCoupon ? state.appliedCoupon.code : '',
        orderNote,
        orderType: 'Wallet Balance',
        clearCart: true
      });
      if (ok) closeCartDrawer();
    }

    function formatOrderItemLine(productName, planLabel, qty, lineTotal) {
      const pName = (productName || '').trim();
      const pLabel = (planLabel || '').trim();
      const isSame = !pLabel || pLabel.toLowerCase() === pName.toLowerCase();
      const title = isSame ? pName : `${pName} (${pLabel})`;
      return `${title} x${qty} — $${Number(lineTotal || 0).toFixed(2)}`;
    }

    function getBuyerTelegramInfo(customerContact = '') {
      const cleanContact = (customerContact || '').trim();
      const tgFullName = tgUser
        ? [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').trim()
        : '';
      const rawUsername = (tgUser && tgUser.username)
        ? tgUser.username
        : (cleanContact.startsWith('@') || /^https?:\/\/t\.me\//i.test(cleanContact)
            ? cleanContact.replace(/^https?:\/\/t\.me\//i, '').replace(/^@+/, '').split(/[/?\s]/)[0]
            : '');
      const cleanUsername = rawUsername && /^[a-zA-Z0-9_]{4,32}$/.test(rawUsername) ? rawUsername : '';
      const userId = tgUser && tgUser.id ? String(tgUser.id) : '';
      const displayName = tgFullName || (cleanUsername ? `@${cleanUsername}` : (cleanContact || 'Guest (Web)'));
      const source = tgUser ? 'Telegram Mini App' : 'Web Browser';

      let contactUrl = '';
      if (cleanUsername) contactUrl = `https://t.me/${cleanUsername}`;
      else if (userId) contactUrl = `tg://user?id=${userId}`;

      const nameHtml = userId
        ? `<a href="tg://user?id=${escapeHtml(userId)}">${escapeHtml(displayName)}</a>`
        : escapeHtml(displayName);
      const handleText = cleanUsername ? `@${cleanUsername}` : 'មិនមាន @username (ប្រើ Web / Gmail)';

      return {
        fullName: tgFullName,
        username: cleanUsername ? `@${cleanUsername}` : '',
        cleanUsername,
        userId,
        displayName,
        nameHtml,
        handleText,
        source,
        contactUrl
      };
    }

    function validateDeliveryContact(val) {
      const s = (val || '').trim();
      if (!s || s.length < 4) {
        return { ok: false, msg: '⚠️ សូមបញ្ចូល Email ឬ @Username Telegram ឱ្យបានត្រឹមត្រូវ!' };
      }
      if (s.includes('@') && !s.startsWith('@')) {
        // Email must have a real domain with a dot (e.g. name@gmail.com) and reject fake d@gjksdk
        const emailOk = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(s);
        return emailOk
          ? { ok: true, msg: '' }
          : { ok: false, msg: '⚠️ Email មិនត្រឹមត្រូវទេ (ឧ. yourname@gmail.com)!' };
      }
      if (s.startsWith('@')) {
        const tgOk = /^@[a-zA-Z0-9_]{4,32}$/.test(s);
        return tgOk
          ? { ok: true, msg: '' }
          : { ok: false, msg: '⚠️ Telegram @Username ត្រូវមានយ៉ាងតិច 5 តួអក្សរ (ឧ. @RomThanun)!' };
      }
      const phoneOk = /^(\+?855|0)\d{8,9}$/.test(s.replace(/[\s\-]/g, ''));
      return phoneOk
        ? { ok: true, msg: '' }
        : { ok: false, msg: '⚠️ សូមបញ្ចូល Email ត្រឹមត្រូវ ឬ @Username Telegram ឬ លេខទូរស័ព្ទ!' };
    }

    function validateBankRef(ref) {
      const clean = (ref || '').trim();
      if (!clean) {
        return { ok: false, msg: '⚠️ សូមបញ្ចូលលេខវិក្កយបត្រ / Bank Ref ID ជាមុនសិន!' };
      }
      const compact = clean.replace(/[\s\-_]/g, '');
      if (!/^[a-zA-Z0-9]{6,32}$/.test(compact)) {
        return { ok: false, msg: '⚠️ Bank Ref ID ត្រូវមាន 6–32 តួអក្សរឬលេខ (គ្មានសញ្ញាពិសេស)!' };
      }
      if (new Set(compact.toUpperCase()).size < 3) {
        return { ok: false, msg: '🚨 Bank Ref ID មិនត្រឹមត្រូវទេ (លេខដដែលៗ)! សូមបញ្ចូលលេខពិតពីធនាគារ។' };
      }
      const low = compact.toLowerCase();
      const fakeWords = ['123456', '654321', '012345', 'abcdef', 'test', 'fake', 'none', 'null', 'paid', 'free', 'qwerty', 'admin'];
      if (fakeWords.some(w => low.includes(w))) {
        return { ok: false, msg: '🚨 ប្រព័ន្ធរកឃើញ Bank Ref មិនប្រក្រតី — សូមបញ្ចូល Ref ពិតពីវិក្កយបត្រ!' };
      }
      let usedRefs = [];
      try { usedRefs = JSON.parse(localStorage.getItem('nexus_used_txrefs') || '[]'); } catch (e) {}
      if (usedRefs.includes(clean.toUpperCase())) {
        return { ok: false, msg: '🚨 លេខវិក្កយបត្រ (Bank Ref) នេះធ្លាប់ប្រើរួចហើយ! ហាមប្រើវិក្កយបត្រដដែល។' };
      }
      return { ok: true, msg: '' };
    }

    async function computeFileHash(file) {
      try {
        if (window.crypto && window.crypto.subtle && typeof file.arrayBuffer === 'function') {
          const buf = await file.arrayBuffer();
          const digest = await window.crypto.subtle.digest('SHA-256', buf);
          return 'IMG-' + Array.from(new Uint8Array(digest)).slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
        }
      } catch (e) {}
      return 'IMG-' + generateSecurityHash(`${file.name}|${file.size}|${file.lastModified}`);
    }

    function checkOrderSafetySignals({ total, txRef, orderType, slipHash }) {
      const cleanRef = (txRef || '').trim();
      const refUpper = cleanRef.toUpperCase();
      let usedRefs = [];
      try { usedRefs = JSON.parse(localStorage.getItem('nexus_used_txrefs') || '[]'); } catch (e) {}
      let usedSlips = [];
      try { usedSlips = JSON.parse(localStorage.getItem('nexus_used_slip_hashes') || '[]'); } catch (e) {}

      if (cleanRef && usedRefs.includes(refUpper)) {
        return { level: 'HIGH', label: '🚨 DUPLICATE REF — លេខវិក្កយបត្រនេះធ្លាប់ប្រើរួចហើយ! ហាមប្រគល់ទំនិញ' };
      }
      if (slipHash && usedSlips.includes(slipHash)) {
        return { level: 'HIGH', label: '🚨 DUPLICATE SLIP — រូបភាពវិក្កយបត្រនេះធ្លាប់ផ្ញើរួចហើយ! ហាមប្រគល់ទំនិញ' };
      }
      if (orderType === 'KHQR Bakong' && !cleanRef) {
        return { level: 'WARN', label: '⚠️ No Bank Ref ID — សូមពិនិត្យលុយចូល ABA/Bakong មុនប្រគល់' };
      }
      if (orderType === 'KHQR Bakong' && !slipHash) {
        return { level: 'WARN', label: '⚠️ គ្មានរូបវិក្កយបត្រ — សូមផ្ទៀងផ្ទាត់លុយចូលកុងផ្ទាល់' };
      }
      if (total >= 20) {
        return { level: 'WARN', label: '⚠️ High Value (≥ $20) — សូមផ្ទៀងផ្ទាត់វិក្កយបត្រដោយផ្ទាល់' };
      }
      if (total <= 0) {
        return { level: 'WARN', label: '⚠️ $0 / Free Order — សូមពិនិត្យគោលការណ៍កូប៉ុង' };
      }
      return { level: 'VERIFIED_SLIP', label: '🛡️ Has Bank Ref + Receipt Photo — សូមផ្ទៀងផ្ទាត់ចំនួនលុយក្នុង ABA/Bakong មុនចុច Approve' };
    }

    async function finalizeOrderSubmission({ total, itemsSummary, customerContact, buyerTelegram, txRef, slipFile, slipHash, warrantyTag, couponCode, orderNote, orderType, orderId, clearCart, verifiedByBank = false, realSenderName = '', skipClientTelegramPush = false, showAdminTgLink = false, adminTgUrl = '', adminHandleLabel = '@RomThanun', adminTgBtnLabel = '', deliveryStatusOverride = '', awaitingManualPayment = false, customPreviewMessage = '' }) {
      const now = Date.now();
      if (now - state.lastOrderTime < 3000) {
        showToast('សូមរង់ចាំ ៣ វិនាទីមុននឹងបញ្ជាទិញម្តងទៀត (Anti-Spam)', '🛡️');
        return false;
      }

      const pendingCount = state.orders.filter(o => o.status === 'PENDING').length;
      if (!awaitingManualPayment && orderType !== 'Wallet Balance' && pendingCount >= 3) {
        showToast('អ្នកមានការបញ្ជាទិញរង់ចាំផ្ទៀងផ្ទាត់ចំនួន 3 រួចហើយ! សូមរង់ចាំ Admin ពិនិត្យ ឬទាក់ទង @RomThanun', '🛡️');
        return false;
      }

      state.lastOrderTime = now;
      const totalKhr = Math.round(total * EXCHANGE_RATE).toLocaleString('en-US');
      const finalOrderId = orderId || ('ORD-' + Math.floor(100000 + Math.random() * 900000));
      const timestamp = new Date().toLocaleString('en-GB', { hour12: true, timeZone: 'Asia/Phnom_Penh' });
      const buyer = getBuyerTelegramInfo(buyerTelegram || customerContact);
      const cleanRef = (txRef || '').trim();
      const safety = checkOrderSafetySignals({ total, txRef: cleanRef, orderType, slipHash });
      if (cleanRef) {
        let usedRefs = [];
        try { usedRefs = JSON.parse(localStorage.getItem('nexus_used_txrefs') || '[]'); } catch (e) {}
        const refUpper = cleanRef.toUpperCase();
        if (!usedRefs.includes(refUpper)) {
          usedRefs.unshift(refUpper);
          localStorage.setItem('nexus_used_txrefs', JSON.stringify(usedRefs.slice(0, 100)));
        }
      }
      if (slipHash) {
        let usedSlips = [];
        try { usedSlips = JSON.parse(localStorage.getItem('nexus_used_slip_hashes') || '[]'); } catch (e) {}
        if (!usedSlips.includes(slipHash)) {
          usedSlips.unshift(slipHash);
          localStorage.setItem('nexus_used_slip_hashes', JSON.stringify(usedSlips.slice(0, 100)));
        }
      }
      const securityHash = generateSecurityHash(`${finalOrderId}|${customerContact}|${total.toFixed(2)}`);
      const isPrepaidWallet = orderType === 'Wallet Balance';
      const trxId = cleanRef || ('AB' + finalOrderId.replace(/\D/g, '') + String(Date.now()).slice(-4));

      const backendPayload = {
        order_id: finalOrderId,
        amount: Number(total.toFixed(2)),
        currency: 'USD',
        amount_khr: Math.round(total * EXCHANGE_RATE),
        customer_contact: customerContact,
        product_name: itemsSummary.replace(/\n/g, ' | '),
        timestamp,
        payment_method: orderType || 'KHQR Bakong',
        verify_hash: securityHash,
        trx_id: trxId
      };

      const orderRecord = {
        orderId: finalOrderId,
        timestamp,
        customerContact,
        buyerTelegram: buyer.handleText !== 'មិនមាន @username (ប្រើ Web / Gmail)' ? buyer.handleText : buyer.displayName,
        buyerTgName: buyer.displayName,
        buyerTgId: buyer.userId || '',
        txRef: trxId,
        slipHash: slipHash || '',
        pointsAwarded: isPrepaidWallet,
        orderNote: orderNote || '-',
        orderType: orderType || 'Telegram Bot Direct Order',
        totalUsd: total.toFixed(2),
        totalKhr,
        itemsSummary,
        status: 'PENDING',
        credentials: '',
        securityHash,
        safetyLevel: verifiedByBank ? 'BANK_VERIFIED' : safety.level
      };

      const formattedMessage =
        `🛒 ការបញ្ជាទិញថ្មី — Tubstore\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🆔 Order ID: ${finalOrderId}\n` +
        `📅 ពេលវេលា: ${timestamp}\n` +
        `✈️ Telegram អ្នកទិញ: ${buyer.displayName}${buyer.username && buyer.username !== buyer.displayName ? ' (' + buyer.username + ')' : ''}\n` +
        `📧 គណនីទទួលទំនិញ: ${customerContact}\n` +
        `💳 ការទូទាត់: ${orderRecord.orderType} • Trx: ${trxId}\n` +
        (orderNote ? `📝 ចំណាំ: ${orderNote}\n` : '') +
        `🔒 Hash: ${securityHash}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📦 មុខទំនិញ៖\n${itemsSummary}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `💰 សរុប: $${total.toFixed(2)} (${totalKhr} ៛)\n` +
        `💬 ជំនួយ / បញ្ជាក់ការទិញ៖ @RomThanun`;

      // 1. Official Telegram WebApp SDK sendData()
      let sdkSent = false;
      if (tg && typeof tg.sendData === 'function' && tg.initData) {
        try {
          tg.sendData(JSON.stringify(backendPayload));
          sdkSent = true;
        } catch (e) {}
      }

      // 2. Auto-Generate Digital ABA-Style Receipt PNG only when QR is ON and order is paid (NEVER in Close QR / manual catalog mode)
      const qrOn = !(state.khqrConfig && state.khqrConfig.qrEnabled === false);
      let receiptBlob = slipFile || null;
      if (qrOn && !receiptBlob && !awaitingManualPayment && !skipClientTelegramPush && typeof generateAbaReceiptPngBlob === 'function') {
        receiptBlob = await generateAbaReceiptPngBlob({
          orderId: finalOrderId,
          amountUsd: total,
          currency: khqrCurrency || 'USD',
          customerContact: realSenderName ? `${realSenderName} (${customerContact})` : customerContact,
          productName: itemsSummary.replace(/\n/g, ' • '),
          timestamp,
          trxId,
          toAccount: `${extractKhqrAccountName(state.khqrConfig.baseKhqr)} • ABA Bank`,
          securityHash
        });
      }

      const autoBuyerAlert = getAutoTelegramBuyer();
      const htmlAlert = awaitingManualPayment
        ? (
          `🛒 <b>NEW ORDER — CATALOG MODE (Direct to Admin)</b>\n` +
          `━━━━━━━━━━━━━━\n` +
          `💬 <i>សូមពិនិត្យការបញ្ជាទិញ និងផ្ញើ QR បង់ប្រាក់ផ្ទាល់ខ្លួនរបស់ Admin ទៅភ្ញៀវ។</i>\n` +
          `🆔 <b>Order ID:</b> <code>${escapeHtml(finalOrderId)}</code>\n` +
          `📅 <b>Time:</b> ${escapeHtml(timestamp)}\n` +
          `📱 <b>Source:</b> ${escapeHtml(autoBuyerAlert.source)}\n` +
          `👤 <b>Buyer Name:</b> ${autoBuyerAlert.id ? `<a href="tg://user?id=${escapeHtml(autoBuyerAlert.id)}">${escapeHtml(autoBuyerAlert.name)}</a>` : escapeHtml(autoBuyerAlert.name)}\n` +
          (autoBuyerAlert.username ? `✈️ <b>Username:</b> <code>${escapeHtml(autoBuyerAlert.username)}</code>\n` : '') +
          (autoBuyerAlert.id ? `🔢 <b>Telegram ID:</b> <code>${escapeHtml(autoBuyerAlert.id)}</code>\n` : '') +
          `📦 <b>Product:</b> ${escapeHtml(itemsSummary)}\n` +
          `💰 <b>Total Price:</b> <b>$${total.toFixed(2)}</b> (${totalKhr} ៛)` +
          (orderNote ? `\n📝 <b>Email / Note:</b> ${escapeHtml(orderNote)}` : '')
        )
        : (
          `🛒 <b>NEW SALE ALERT — Tubstore</b>\n` +
          `━━━━━━━━━━━━━━\n` +
          `🆔 <b>Order ID:</b> <code>${escapeHtml(finalOrderId)}</code>\n` +
          `📅 <b>Time:</b> ${escapeHtml(timestamp)}\n` +
          `📱 <b>Source:</b> ${escapeHtml(buyer.source)}\n` +
          `🔒 <b>Verify Hash:</b> <code>${escapeHtml(securityHash)}</code>\n` +
          `━━━━━━━━━━━━━━\n` +
          `👤 <b>Customer:</b> ${buyer.nameHtml} (<code>${escapeHtml(customerContact)}</code>)\n` +
          `📦 <b>Product:</b> ${escapeHtml(itemsSummary)}\n` +
          `💰 <b>Total:</b> <b>$${total.toFixed(2)}</b> (${totalKhr} ៛)\n` +
          `🧾 <b>Trx. ID:</b> <code>${escapeHtml(trxId)}</code>` +
          (orderNote ? `\n📝 <b>Note:</b> ${escapeHtml(orderNote)}` : '')
        );

      const replyMarkup = {
        inline_keyboard: [[
          { text: '💬 ទាក់ទងបន្ថែម @RomThanun', url: 'https://t.me/RomThanun' }
        ]]
      };
      let apiSent = Boolean(skipClientTelegramPush);
      if (!skipClientTelegramPush) {
        apiSent = (!awaitingManualPayment && receiptBlob)
          ? await sendTelegramAdminPhoto(receiptBlob, htmlAlert, backendPayload, replyMarkup)
          : await sendTelegramAdminAlert(htmlAlert, backendPayload, replyMarkup);
      }

      if (isPrepaidWallet) {
        state.points += 20;
      }

      state.orders.unshift(orderRecord);
      saveUserState();
      addAuditLog('ORDER_CREATED', `${orderRecord.orderType} ${finalOrderId} ($${total.toFixed(2)}) [${securityHash}]`);

      if (clearCart) {
        state.cart = [];
        state.appliedCoupon = null;
        if (document.getElementById('customer-note')) document.getElementById('customer-note').value = '';
        saveCart();
      }

      updateRewardsUI();
      renderOrderHistory();

      document.getElementById('telegram-formatted-preview').textContent = customPreviewMessage || formattedMessage;
      document.getElementById('receipt-delivery-status').textContent = deliveryStatusOverride
        ? deliveryStatusOverride
        : verifiedByBank
          ? '✅ បានផ្ទៀងផ្ទាត់ប្រតិបត្តិការធនាគារ និងផ្ញើវិក្កយបត្រទៅ Admin (@RomThanun) រួចរាល់!'
          : awaitingManualPayment
            ? (state.lang === 'km'
                ? `✈️ បានបង្កើតសំណើបញ្ជាទិញរួចរាល់! សូមផ្ញើសារទៅ Admin (${adminHandleLabel}) ដើម្បីទទួល QR បង់ប្រាក់។`
                : `✈️ Order ready! Send the pre-filled message to Admin (${adminHandleLabel}) to receive the payment QR.`)
            : showAdminTgLink
              ? `✈️ បានបង្កើតការបញ្ជាទិញរួចរាល់ — សូមផ្ញើទៅ Admin (${adminHandleLabel}) ដើម្បីបន្តការទូទាត់!`
              : apiSent
                ? (isPrepaidWallet
                    ? '✅ បានទូទាត់តាម Wallet និងផ្ញើទៅ Admin ដោយជោគជ័យ (+20 PTS)!'
                    : '⏳ បានបញ្ជូនវិក្កយបត្រទៅ Admin (@RomThanun) — សូមរង់ចាំការផ្ទៀងផ្ទាត់ទឹកប្រាក់មុនទទួលគណនី!')
                : sdkSent
                  ? '⏳ បានបញ្ជូនទិន្នន័យទៅ Telegram Bot (+Admin កំពុងផ្ទៀងផ្ទាត់ទឹកប្រាក់)!'
                  : '⏳ ទិន្នន័យត្រូវបានកត់ត្រា (PENDING)! Admin នឹងពិនិត្យវិក្កយបត្រមុនប្រគល់គណនី។';

      const iconEl = document.getElementById('receipt-modal-icon');
      const titleEl = document.getElementById('receipt-modal-title');
      if (iconEl && titleEl) {
        if (awaitingManualPayment) {
          iconEl.className = 'w-14 h-14 rounded-2xl bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center mx-auto text-2xl font-bold';
          iconEl.innerHTML = '✈️';
          titleEl.textContent = state.lang === 'km'
            ? `បញ្ជាទិញផ្ទាល់ទៅ Admin (${adminHandleLabel})`
            : `Direct Order to Admin (${adminHandleLabel})`;
        } else {
          iconEl.className = 'w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto';
          iconEl.innerHTML = '<i data-lucide="check-circle-2" class="w-8 h-8"></i>';
          const dict = I18N[state.lang] || I18N.km;
          titleEl.textContent = dict.orderSuccessTitle || 'ការបញ្ជាទិញជោគជ័យ!';
          safeCreateIcons();
        }
      }

      const adminTgBtn = document.getElementById('receipt-admin-tg-btn');
      if (adminTgBtn) {
        if (showAdminTgLink && adminTgUrl) {
          adminTgBtn.href = adminTgUrl;
          adminTgBtn.textContent = adminTgBtnLabel || `✈️ ផ្ញើលិខិតបញ្ជាទិញទៅ Admin (${adminHandleLabel})`;
          adminTgBtn.classList.remove('hidden');
        } else {
          adminTgBtn.classList.add('hidden');
        }
      }

      const modal = document.getElementById('receipt-modal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      if (!awaitingManualPayment) triggerConfetti();
      return true;
    }

    async function submitTelegramOrder() {
      if (state.cart.length === 0) return;
      if (state.khqrConfig && state.khqrConfig.qrEnabled === false) {
        return openCartKhqrPayment();
      }

      const contactInput = document.getElementById('customer-contact');
      const customerContact = contactInput.value.trim();
      const contactCheck = validateDeliveryContact(customerContact);
      if (!contactCheck.ok) {
        contactInput.focus();
        showToast(contactCheck.msg, '⚠️');
        return;
      }

      const orderNote = document.getElementById('customer-note').value.trim();
      const { total } = calculateCartTotals();
      const itemsSummary = state.cart.map((item, i) =>
        `${i + 1}. ${formatOrderItemLine(item.productName, item.planLabelEn, item.qty, item.price * item.qty)}`
      ).join('\n');

      const ok = await finalizeOrderSubmission({
        total,
        itemsSummary,
        customerContact,
        couponCode: state.appliedCoupon ? state.appliedCoupon.code : '',
        orderNote,
        orderType: 'Telegram Bot Direct Order',
        clearCart: true
      });
      if (ok) closeCartDrawer();
    }

    let manualOrderPollInterval = null;

    function stopManualOrderStatusPoll() {
      if (manualOrderPollInterval) {
        clearInterval(manualOrderPollInterval);
        manualOrderPollInterval = null;
      }
    }

    function startManualOrderStatusPoll(orderId) {
      stopManualOrderStatusPoll();
      manualOrderPollInterval = setInterval(async () => {
        const modal = document.getElementById('receipt-modal');
        if (!modal || modal.classList.contains('hidden')) {
          stopManualOrderStatusPoll();
          return;
        }
        try {
          const resp = await fetch(apiUrl(`/api/orders/status?order_id=${encodeURIComponent(orderId)}`));
          const data = await resp.json();
          if (!resp.ok || !data || !data.ok) return;
          if (data.status === 'PAID') {
            stopManualOrderStatusPoll();
            const iconEl = document.getElementById('receipt-modal-icon');
            const titleEl = document.getElementById('receipt-modal-title');
            const statusEl = document.getElementById('receipt-delivery-status');
            const adminTgBtn = document.getElementById('receipt-admin-tg-btn');
            if (iconEl) {
              iconEl.className = 'w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto';
              iconEl.innerHTML = '<i data-lucide="check-circle-2" class="w-8 h-8"></i>';
            }
            if (titleEl) titleEl.textContent = '✅ បង់ប្រាក់ជោគជ័យ!';
            if (statusEl) statusEl.textContent = '✅ Admin បានបញ្ជាក់ការបង់ប្រាក់ជោគជ័យ! សូមរង់ចាំទទួលគណនី។';
            if (adminTgBtn) adminTgBtn.classList.add('hidden');
            const ord = state.orders.find(o => o.orderId === orderId);
            if (ord) {
              ord.txRef = data.matched_trx_id || ord.txRef;
              ord.safetyLevel = 'ADMIN_VERIFIED';
              saveUserState();
              renderOrderHistory();
            }
            safeCreateIcons();
            triggerConfetti();
            showToast('✅ Admin បានបញ្ជាក់ការបង់ប្រាក់ជោគជ័យ!', '🎉');
          } else if (data.status === 'CANCELLED') {
            stopManualOrderStatusPoll();
            const iconEl = document.getElementById('receipt-modal-icon');
            const titleEl = document.getElementById('receipt-modal-title');
            const statusEl = document.getElementById('receipt-delivery-status');
            if (iconEl) {
              iconEl.className = 'w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto text-2xl font-bold';
              iconEl.innerHTML = '❌';
            }
            if (titleEl) titleEl.textContent = 'ការបញ្ជាទិញត្រូវបានបោះបង់';
            if (statusEl) statusEl.textContent = '❌ ការបញ្ជាទិញត្រូវបានបោះបង់ដោយ Admin';
            showToast('❌ ការបញ្ជាទិញត្រូវបានបោះបង់ដោយ Admin', '❌');
          }
        } catch (e) {}
      }, 4000);
    }

    function closeReceiptModal() {
      stopManualOrderStatusPoll();
      const modal = document.getElementById('receipt-modal');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    function copyTelegramReceipt() {
      const text = document.getElementById('telegram-formatted-preview').textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast('Copied order data!', '📋');
    }

    // =========================================================================
    // 11. USER ORDER HISTORY, FILTER TABS & SECURITY MASKING
    // =========================================================================
    function setOrderFilter(filter) {
      state.orderFilter = filter;
      const map = { all: 'ord-tab-all', DELIVERED: 'ord-tab-delivered', PENDING: 'ord-tab-pending' };
      Object.entries(map).forEach(([key, id]) => {
        const btn = document.getElementById(id);
        if (!btn) return;
        btn.className = key === filter
          ? 'px-3.5 py-1.5 rounded-xl text-xs font-semibold accent-gradient text-white transition'
          : 'px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white text-stone-700 border border-stone-200 hover:border-amber-300 transition';
      });
      playSfx('tap');
      renderOrderHistory();
    }

    function toggleRevealAllSecrets() {
      state.revealSecrets = !state.revealSecrets;
      document.getElementById('reveal-secrets-label').textContent = state.revealSecrets
        ? 'លាក់ពាក្យសម្ងាត់ (Mask)'
        : 'បង្ហាញពាក្យសម្ងាត់';
      renderOrderHistory();
    }

    function renderOrderHistory() {
      const container = document.getElementById('orders-list');
      const pill = document.getElementById('orders-count-pill');

      if (state.orders.length > 0) {
        pill.textContent = state.orders.length;
        pill.classList.remove('hidden');
      } else {
        pill.classList.add('hidden');
      }

      const visibleOrders = state.orderFilter === 'all'
        ? state.orders
        : state.orders.filter(o => o.status === state.orderFilter);

      if (visibleOrders.length === 0) {
        container.innerHTML = `
          <div class="clean-panel rounded-3xl p-10 text-center space-y-2">
            <i data-lucide="package-open" class="w-10 h-10 text-stone-400 mx-auto"></i>
            <p class="text-sm font-semibold text-stone-500">${state.orders.length === 0 ? (state.lang === 'km' ? 'មិនទាន់មានប្រវត្តិការបញ្ជាទិញនៅឡើយទេ' : 'No orders yet') : (state.lang === 'km' ? 'មិនមានការបញ្ជាទិញក្នុងផ្នែកនេះទេ' : 'No matching orders in this filter')}</p>
          </div>
        `;
        safeCreateIcons();
        return;
      }

      container.innerHTML = visibleOrders.map(ord => {
        const isDelivered = ord.status === 'DELIVERED';
        const credDisplay = ord.credentials
          ? (state.revealSecrets ? escapeHtml(ord.credentials) : '••••••••••••••••••••••••')
          : 'កំពុងរៀបចំគណនីជូនអ្នក (Pending Admin Fulfillment)...';

        return `
          <div class="clean-panel rounded-3xl p-4 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span class="text-xs font-bold accent-text tabular-nums">${escapeHtml(ord.orderId)}</span>
                <span class="text-[10px] font-mono text-stone-400 truncate">${escapeHtml(ord.securityHash || '')}</span>
              </div>
              <span class="px-2.5 py-0.5 rounded-lg text-[10px] font-semibold border shrink-0 ${isDelivered ? 'bg-emerald-50 instock-badge border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}">
                ${isDelivered ? '✅ DELIVERED' : '⏳ PENDING'}
              </span>
            </div>

            <p class="text-xs font-medium text-stone-600 whitespace-pre-line leading-relaxed">${escapeHtml(ord.itemsSummary)}</p>

            <div class="p-3.5 rounded-2xl modal-inner-card flex items-center justify-between gap-2">
              <div class="min-w-0">
                <span class="text-[10px] uppercase tracking-wider text-stone-400 font-semibold block">Account Credentials / Invite Link</span>
                <div class="text-xs font-mono ${isDelivered ? 'instock-badge font-semibold' : 'text-stone-500'} truncate mt-0.5">${credDisplay}</div>
              </div>
              ${ord.credentials ? `
                <button type="button" onclick="copySecretCredential('${escapeHtml(ord.orderId)}')" class="px-3 py-1.5 rounded-xl modal-pill-btn text-[11px] font-semibold shrink-0 transition">
                  Copy
                </button>
              ` : ''}
            </div>

            <div class="pt-1 flex items-center justify-between text-[11px] text-stone-500 font-medium">
              <span class="truncate">👤 ${escapeHtml(ord.customerContact)} • ${escapeHtml(ord.orderType || 'Bot Order')}</span>
              <span class="font-bold text-stone-900 tabular-nums shrink-0">${formatMoney(parseFloat(ord.totalUsd || 0))}</span>
            </div>
          </div>
        `;
      }).join('');
      safeCreateIcons();
    }

    function copySecretCredential(orderId) {
      const ord = state.orders.find(o => o.orderId === orderId);
      if (!ord || !ord.credentials) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(ord.credentials);
      } else {
        const ta = document.createElement('textarea');
        ta.value = ord.credentials;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast('បានចម្លងព័ត៌មានគណនីដោយសុវត្ថិភាព!', '🔐');
    }

    // =========================================================================
    // 12. ADMIN COMMAND CENTER LOGIC
    // =========================================================================
    function switchAdminSubTab(tab) {
      ['orders', 'products', 'bot', 'security'].forEach(t => {
        const panel = document.getElementById(`admin-panel-${t}`);
        const btn = document.getElementById(`adm-sub-${t}`);
        if (t === tab) {
          panel.classList.remove('hidden');
          btn.className = 'adm-tab-btn px-4 py-2 rounded-full text-xs font-bold bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm transition whitespace-nowrap';
        } else {
          panel.classList.add('hidden');
          btn.className = 'adm-tab-btn px-4 py-2 rounded-full text-xs font-semibold bg-white text-stone-600 border border-stone-200 transition whitespace-nowrap';
        }
      });
      if (tab === 'products') {
        renderAdminProducts();
        updateExternalApiStatusUI();
      }
      if (tab === 'security') renderAuditLogs();
    }

    function renderAdminDashboard() {
      const totalRev = state.orders.filter(o => o.status === 'DELIVERED').reduce((sum, o) => sum + parseFloat(o.totalUsd || 0), 0);
      const pendingCount = state.orders.filter(o => o.status === 'PENDING').length;

      document.getElementById('kpi-revenue').textContent = `$${totalRev.toFixed(2)}`;
      document.getElementById('kpi-revenue-khr').textContent = formatKhr(totalRev);
      document.getElementById('kpi-total-orders').textContent = state.orders.length;
      document.getElementById('kpi-pending-orders').textContent = pendingCount;
      document.getElementById('kpi-products-count').textContent = state.products.length;

      const depBox = document.getElementById('admin-deposits-list');
      if (depBox) {
        const pendingDeps = state.deposits.filter(d => d.status === 'PENDING');
        depBox.innerHTML = pendingDeps.length === 0 ? '' : `
          <div class="clean-panel rounded-3xl p-4 border-amber-300 space-y-2.5">
            <div class="text-xs font-extrabold text-amber-700">💰 សំណើបញ្ចូលប្រាក់រង់ចាំផ្ទៀងផ្ទាត់ (${pendingDeps.length})</div>
            ${pendingDeps.map(dep => `
              <div class="p-3 rounded-2xl bg-stone-50 border border-stone-200 flex flex-wrap items-center justify-between gap-2">
                <div class="text-xs space-y-0.5">
                  <div class="font-extrabold text-stone-900">${escapeHtml(dep.id)} • ${escapeHtml(dep.method)} • <span class="text-emerald-600">+$${Number(dep.amount).toFixed(2)}</span></div>
                  <div class="text-[11px] font-mono text-stone-600">Bank Ref: ${escapeHtml(dep.ref)} • ${escapeHtml(dep.date)}</div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button type="button" onclick="adminApproveDeposit('${escapeHtml(dep.id)}')" class="px-3 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition">✅ Approve (+$${Number(dep.amount).toFixed(2)})</button>
                  <button type="button" onclick="adminRejectDeposit('${escapeHtml(dep.id)}')" class="px-3 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-bold transition">❌ Reject</button>
                </div>
              </div>
            `).join('')}
          </div>
        `;
      }

      const countLabel = document.getElementById('admin-orders-count-label');
      if (countLabel) {
        countLabel.textContent = `បញ្ជីការបញ្ជាទិញ (${state.orders.length} វិក្កយបត្រ • Pending: ${pendingCount})`;
      }

      const list = document.getElementById('admin-orders-list');
      if (state.orders.length === 0) {
        list.innerHTML = `<div class="clean-panel rounded-3xl p-8 text-center text-xs text-stone-500">មិនទាន់មានការបញ្ជាទិញពីអតិថិជននៅឡើយទេ</div>`;
        return;
      }

      list.innerHTML = state.orders.map(ord => `
        <div class="clean-panel rounded-3xl p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span class="text-xs font-extrabold text-orange-600">${escapeHtml(ord.orderId)}</span>
              <span class="text-xs text-stone-500 ml-2">👤 ${escapeHtml(ord.customerContact)}</span>
              ${ord.txRef && ord.txRef !== '-' ? `<span class="text-[10px] font-mono bg-sky-50 text-sky-700 border border-sky-200 px-2 py-0.5 rounded-full ml-2">Ref: ${escapeHtml(ord.txRef)}</span>` : ''}
            </div>
            <div class="flex items-center gap-2">
              <span class="text-xs font-extrabold text-emerald-600">$${escapeHtml(ord.totalUsd)}</span>
              <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold ${ord.status === 'DELIVERED' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : (ord.status === 'REJECTED' ? 'bg-rose-50 text-rose-600 border border-rose-200' : 'bg-amber-50 text-amber-700 border border-amber-200')}">${escapeHtml(ord.status)}</span>
              <button type="button" onclick="adminDeleteOrder('${escapeHtml(ord.orderId)}')" title="Delete Order" class="px-2 py-0.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[10px] font-bold transition">🗑️</button>
            </div>
          </div>

          <p class="text-xs text-stone-700 whitespace-pre-line bg-stone-50 p-2.5 rounded-2xl border border-stone-200">${escapeHtml(ord.itemsSummary)}</p>

          <div class="flex flex-col sm:flex-row gap-2">
            <input type="text" id="cred-input-${escapeHtml(ord.orderId)}" value="${escapeHtml(ord.credentials || '')}" placeholder="បញ្ចូល Email:Password ឬ Invite Link សម្រាប់ភ្ញៀវ..." class="flex-1 px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono text-stone-900 focus:outline-none focus:border-amber-400" />
            <button onclick="adminFulfillOrder('${escapeHtml(ord.orderId)}')" class="px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0">
              ✅ បញ្ជូនគណនី (Approve)
            </button>
            ${ord.status === 'PENDING' ? `<button onclick="adminRejectOrder('${escapeHtml(ord.orderId)}')" class="px-3 py-2 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-bold shrink-0">❌ Reject</button>` : ''}
          </div>
        </div>
      `).join('');
    }

    async function adminClearOrders() {
      if (state.orders.length === 0) {
        showToast('មិនមានការបញ្ជាទិញសម្រាប់សម្អាតទេ!', 'ℹ️');
        return;
      }
      if (!confirm('តើអ្នកពិតជាចង់សម្អាតបញ្ជីការបញ្ជាទិញទាំងអស់ (Clear All Orders) មែនទេ?')) return;
      state.orders = [];
      saveUserState();
      try {
        await fetch(apiUrl('/api/orders/clear'), { method: 'POST', headers: getAdminAuthHeaders(), cache: 'no-store', body: '{}' });
      } catch (e) {}
      addAuditLog('ADMIN_ORDERS_CLEARED', 'Cleared all orders from Admin dashboard');
      renderAdminDashboard();
      renderOrderHistory();
      updateRewardsUI();
      showToast('🗑️ បានសម្អាតបញ្ជីការបញ្ជាទិញទាំងអស់រួចរាល់!', '🗑️');
    }

    async function adminDeleteOrder(orderId) {
      if (!confirm(`លុបការបញ្ជាទិញ ${orderId}?`)) return;
      state.orders = state.orders.filter(o => o.orderId !== orderId);
      saveUserState();
      try {
        await fetch(apiUrl('/api/orders/delete'), {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          cache: 'no-store',
          body: JSON.stringify({ order_id: orderId })
        });
      } catch (e) {}
      addAuditLog('ADMIN_ORDER_DELETED', `Deleted order ${orderId}`);
      renderAdminDashboard();
      renderOrderHistory();
      updateRewardsUI();
      showToast(`🗑️ បានលុប ${orderId}`, '🗑️');
    }

    async function adminApproveDeposit(depId) {
      const dep = state.deposits.find(d => d.id === depId);
      if (!dep || dep.status !== 'PENDING') return;
      dep.status = 'APPROVED';
      state.walletBalance = Number((state.walletBalance + Number(dep.amount || 0)).toFixed(2));
      saveUserState();
      addAuditLog('DEPOSIT_APPROVED', `Admin approved ${depId} (+$${Number(dep.amount).toFixed(2)})`);
      updateAllBalances();
      renderDepositsList();
      renderAdminDashboard();
      showToast(`បានអនុម័ត +$${Number(dep.amount).toFixed(2)} ចូលកាបូប!`, '✅');
    }

    function adminRejectDeposit(depId) {
      const dep = state.deposits.find(d => d.id === depId);
      if (!dep || dep.status !== 'PENDING') return;
      dep.status = 'REJECTED';
      saveUserState();
      addAuditLog('DEPOSIT_REJECTED', `Admin rejected ${depId} (Ref: ${dep.ref})`);
      renderDepositsList();
      renderAdminDashboard();
      showToast(`បានបដិសេធសំណើ ${depId}`, '❌');
    }

    async function adminRejectOrder(orderId) {
      const ord = state.orders.find(o => o.orderId === orderId);
      if (!ord) return;
      ord.status = 'REJECTED';
      saveUserState();
      addAuditLog('ORDER_REJECTED', `Admin rejected ${orderId} (Unpaid / Invalid Ref)`);
      renderAdminDashboard();
      renderOrderHistory();
      showToast(`បានបដិសេធ ${orderId}`, '❌');
      await sendTelegramAdminAlert(`❌ <b>ORDER REJECTED</b>\n🆔 <code>${escapeHtml(orderId)}</code>\n👤 Contact: <code>${escapeHtml(ord.customerContact)}</code>\nReason: Invalid or Unpaid Transaction`);
    }

    async function adminFulfillOrder(orderId) {
      const ord = state.orders.find(o => o.orderId === orderId);
      if (!ord) return;
      const credVal = document.getElementById(`cred-input-${orderId}`).value.trim();
      if (!credVal) {
        showToast('សូមបញ្ចូលព័ត៌មានគណនីជាមុនសិន!', '⚠️');
        return;
      }

      ord.credentials = credVal;
      ord.status = 'DELIVERED';
      if (!ord.pointsAwarded) {
        ord.pointsAwarded = true;
        state.points += 20;
      }
      saveUserState();
      addAuditLog('ORDER_FULFILLED', `Admin delivered credentials for ${orderId}`);
      updateRewardsUI();
      renderAdminDashboard();
      renderOrderHistory();
      showToast(`បានបញ្ជូនគណនីសម្រាប់ ${orderId} ជោគជ័យ!`, '🚀');

      await sendTelegramAdminAlert(
        `✅ <b>ORDER DELIVERED — Tubstore</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🆔 <b>Order ID:</b> <code>${escapeHtml(orderId)}</code>\n` +
        `✈️ <b>Buyer TG:</b> <code>${escapeHtml(ord.buyerTelegram || ord.customerContact)}</code>\n` +
        `📧 <b>Delivered To:</b> <code>${escapeHtml(ord.customerContact)}</code>\n` +
        `💰 <b>Total:</b> $${escapeHtml(ord.totalUsd)}\n` +
        `🔐 <b>Hash:</b> <code>${escapeHtml(ord.securityHash || '-')}</code>\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🛡️ <i>ការប្រគល់ទំនិញត្រូវបានកត់ត្រាទុកជាភស្តុតាងសុវត្ថិភាព!</i>`
      );
    }

    let editingProductIdx = -1;
    let editDraftPlans = [];

    function renderAdminProducts() {
      const container = document.getElementById('admin-products-list');
      if (!container) return;
      const profitUsd = Number(state.globalProfitUsd || 0);
      container.innerHTML = state.products.map((p, idx) => {
        const firstPlan = (p.plans && p.plans[0]) ? p.plans[0] : { price: 0, basePrice: 0 };
        const sellPrice = Number(firstPlan.price || 0);
        const basePrice = firstPlan.basePrice !== undefined ? Number(firstPlan.basePrice) : sellPrice;
        const priceMeta = profitUsd > 0
          ? `Starting: <strong class="text-emerald-700">$${sellPrice.toFixed(2)}</strong> <span class="text-stone-400">(Base $${basePrice.toFixed(2)} + $${profitUsd.toFixed(2)})</span>`
          : `Starting: $${sellPrice.toFixed(2)}`;
        return `
        <div class="clean-panel rounded-2xl p-4 flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="font-bold text-sm text-stone-900 truncate">${escapeHtml(p.name)}</div>
            <div class="text-xs text-stone-500">${priceMeta} • Plans: ${p.plans.length} • Cat: ${escapeHtml(p.category)}</div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" onclick="openEditProductModal(${idx})" class="px-3 py-1.5 rounded-full text-[11px] font-bold bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 transition">
              ✏️ Edit
            </button>
            <button type="button" onclick="adminToggleStock(${idx})" class="px-3 py-1.5 rounded-full text-[11px] font-bold border ${p.inStock !== false ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-600 border-rose-200'}">
              ${p.inStock !== false ? 'In Stock' : 'Out Stock'}
            </button>
          </div>
        </div>
      `;
      }).join('');
      updateGlobalProfitPreview();
    }

    function openEditProductModal(idx) {
      const p = state.products[idx];
      if (!p) return;
      editingProductIdx = idx;
      editDraftPlans = (p.plans || []).map(pl => ({ ...pl }));

      document.getElementById('edit-prod-name').value = p.name || '';
      document.getElementById('edit-prod-cat').value = p.category || 'ai';
      document.getElementById('edit-prod-warranty').value = p.warrantyTag || '';
      document.getElementById('edit-prod-stock').value = p.stockCount !== undefined ? p.stockCount : 15;
      document.getElementById('edit-prod-badge').value = p.badge || '';
      document.getElementById('edit-prod-desc-km').value = p.descKm || '';
      document.getElementById('edit-prod-desc-en').value = p.descEn || '';

      renderEditPlanRows();
      const modal = document.getElementById('edit-product-modal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      safeCreateIcons();
      playSfx('tap');
    }

    function closeEditProductModal() {
      const modal = document.getElementById('edit-product-modal');
      if (!modal) return;
      modal.classList.add('hidden');
      modal.classList.remove('flex');
      editingProductIdx = -1;
    }

    function renderEditPlanRows() {
      const list = document.getElementById('edit-prod-plans-list');
      if (!list) return;
      list.innerHTML = editDraftPlans.map((pl, i) => `
        <div class="p-2.5 rounded-2xl bg-stone-50 border border-stone-200 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center">
          <input type="text" value="${escapeHtml(pl.labelKm || pl.shortKm || '')}" oninput="editDraftPlans[${i}].labelKm=this.value; editDraftPlans[${i}].shortKm=this.value" placeholder="Label KM" class="sm:col-span-4 px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 text-xs text-stone-900" />
          <input type="text" value="${escapeHtml(pl.labelEn || pl.shortEn || '')}" oninput="editDraftPlans[${i}].labelEn=this.value; editDraftPlans[${i}].shortEn=this.value" placeholder="Label EN" class="sm:col-span-3 px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 text-xs text-stone-900" />
          <input type="number" step="0.01" min="0.01" value="${Number(pl.price || 0).toFixed(2)}" oninput="editDraftPlans[${i}].price=parseFloat(this.value)||0" placeholder="Price $" class="sm:col-span-2 px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 text-xs font-bold text-stone-900" />
          <input type="number" step="0.01" min="0" value="${pl.origPrice ? Number(pl.origPrice).toFixed(2) : ''}" oninput="editDraftPlans[${i}].origPrice=parseFloat(this.value)||null" placeholder="Orig $" class="sm:col-span-2 px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 text-xs text-stone-500" />
          <button type="button" onclick="removeEditPlanRow(${i})" class="sm:col-span-1 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold ${editDraftPlans.length <= 1 ? 'opacity-40 pointer-events-none' : ''}" title="Remove plan">✕</button>
        </div>
      `).join('');
    }

    function addEditPlanRow() {
      editDraftPlans.push({
        id: 'plan-' + Date.now(),
        shortKm: '1 ខែ',
        shortEn: '1 Month',
        labelKm: '1 ខែ',
        labelEn: '1 Month',
        price: 5.00,
        origPrice: null
      });
      renderEditPlanRows();
    }

    function removeEditPlanRow(pIdx) {
      if (editDraftPlans.length <= 1) return;
      editDraftPlans.splice(pIdx, 1);
      renderEditPlanRows();
    }

    async function adminSaveEditedProduct() {
      if (editingProductIdx < 0 || !state.products[editingProductIdx]) return;
      const name = document.getElementById('edit-prod-name').value.trim();
      if (!name) {
        showToast('សូមបញ្ចូលឈ្មោះផលិតផល!', '⚠️');
        return;
      }
      const activeProfit = Number(state.globalProfitUsd || 0);
      const validPlans = editDraftPlans.filter(pl => Number(pl.price) > 0).map(pl => {
        const nextPrice = Number(Number(pl.price).toFixed(2));
        const hasBase = pl.basePrice !== undefined && pl.basePrice !== null && Number.isFinite(Number(pl.basePrice));
        const expectedWithMarkup = hasBase ? Number((Number(pl.basePrice) + activeProfit).toFixed(2)) : null;
        const resolvedBasePrice = (hasBase && Math.abs(expectedWithMarkup - nextPrice) < 0.001)
          ? Number(Number(pl.basePrice).toFixed(2))
          : Math.max(0.01, Number((nextPrice - activeProfit).toFixed(2)));

        const planObj = {
          ...pl,
          id: pl.id || ('plan-' + Math.random().toString(36).slice(2, 6)),
          shortKm: pl.shortKm || pl.labelKm || '1 ខែ',
          shortEn: pl.shortEn || pl.labelEn || '1 Month',
          labelKm: pl.labelKm || pl.shortKm || '1 ខែ',
          labelEn: pl.labelEn || pl.shortEn || '1 Month',
          basePrice: resolvedBasePrice,
          price: nextPrice
        };
        if (pl.origPrice && Number(pl.origPrice) > nextPrice) {
          const nextOrig = Number(Number(pl.origPrice).toFixed(2));
          const hasBaseOrig = pl.baseOrigPrice !== undefined && pl.baseOrigPrice !== null && Number.isFinite(Number(pl.baseOrigPrice));
          const expOrig = hasBaseOrig ? Number((Number(pl.baseOrigPrice) + activeProfit).toFixed(2)) : null;
          planObj.baseOrigPrice = (hasBaseOrig && Math.abs(expOrig - nextOrig) < 0.001)
            ? Number(Number(pl.baseOrigPrice).toFixed(2))
            : Math.max(resolvedBasePrice + 0.01, Number((nextOrig - activeProfit).toFixed(2)));
          planObj.origPrice = nextOrig;
        } else {
          delete planObj.origPrice;
          delete planObj.baseOrigPrice;
        }
        return planObj;
      });
      if (validPlans.length === 0) {
        showToast('ត្រូវមានយ៉ាងតិច 1 កញ្ចប់ដែលមានតម្លៃ > $0!', '⚠️');
        return;
      }

      const p = state.products[editingProductIdx];
      p.name = name;
      p.shortLabel = name.split(' ')[0].toUpperCase();
      p.category = document.getElementById('edit-prod-cat').value;
      p.warrantyTag = document.getElementById('edit-prod-warranty').value.trim() || p.warrantyTag;
      p.stockCount = Math.max(0, parseInt(document.getElementById('edit-prod-stock').value || '0', 10));
      p.badge = document.getElementById('edit-prod-badge').value.trim() || p.badge;
      p.badgeEn = p.badge;
      p.descKm = document.getElementById('edit-prod-desc-km').value.trim() || p.descKm;
      p.descEn = document.getElementById('edit-prod-desc-en').value.trim() || p.descEn;
      p.plans = validPlans;

      const pushRes = await pushAdminStoreToServer();
      addAuditLog('PRODUCT_UPDATED', `Edited "${p.name}" ($${validPlans[0].price.toFixed(2)})`);
      closeEditProductModal();
      renderQuickBrandStrip();
      renderAdminProducts();
      renderProducts();
      renderAdminDashboard();
      playSfx('success');
      if (pushRes && pushRes.ok) {
        showToast(`បានរក្សាទុក & Sync "${p.name}" ទៅ User ទាំងអស់!`, '✅');
      }
    }

    async function adminDeleteEditedProduct() {
      if (editingProductIdx < 0 || !state.products[editingProductIdx]) return;
      const target = state.products[editingProductIdx];
      state.products.splice(editingProductIdx, 1);
      const pushRes = await pushAdminStoreToServer();
      addAuditLog('PRODUCT_DELETED', `Deleted product "${target.name}"`);
      closeEditProductModal();
      renderQuickBrandStrip();
      renderAdminProducts();
      renderProducts();
      renderAdminDashboard();
      if (pushRes && pushRes.ok) {
        showToast(`បានលុប & Sync "${target.name}"!`, '🗑️');
      }
    }

    async function adminToggleStock(idx) {
      state.products[idx].inStock = state.products[idx].inStock === false ? true : false;
      renderAdminProducts();
      renderProducts();
      await pushAdminStoreToServer();
      addAuditLog('STOCK_UPDATED', `Toggled stock for ${state.products[idx].name}`);
    }

    async function adminAddProduct() {
      const name = document.getElementById('new-prod-name').value.trim();
      const cat = document.getElementById('new-prod-cat').value;
      const price = parseFloat(document.getElementById('new-prod-price').value);
      if (!name || isNaN(price) || price <= 0) {
        showToast('សូមបំពេញឈ្មោះ និងតម្លៃផលិតផលឱ្យត្រឹមត្រូវ!', '⚠️');
        return;
      }

      const newProd = {
        id: 'prod-' + Date.now(),
        shortLabel: name.split(' ')[0].toUpperCase(),
        name,
        category: cat,
        warrantyTag: '1M Warranty',
        badge: '✨ NEW',
        badgeEn: '✨ NEW',
        inStock: true,
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
        tileBg: 'bg-amber-50',
        iconColor: 'text-orange-500',
        accent: 'from-amber-500 to-orange-500',
        descKm: 'គណនី Premium ធានាគុណភាព 100% ប្រើប្រាស់បានភ្លាមៗ។',
        descEn: '100% Genuine Premium Subscription with instant delivery.',
        iconSvg: `<svg class="w-9 h-9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
        plans: [
          {
            id: '1m',
            labelKm: '1 ខែ (Standard)',
            labelEn: '1 Month (Standard)',
            basePrice: Number(price.toFixed(2)),
            price: Number((price + Number(state.globalProfitUsd || 0)).toFixed(2))
          }
        ]
      };

      state.products.unshift(newProd);
      const pushRes = await pushAdminStoreToServer();
      addAuditLog('PRODUCT_ADDED', `Added product "${name}" at $${price}`);
      document.getElementById('new-prod-name').value = '';
      document.getElementById('new-prod-price').value = '';
      renderQuickBrandStrip();
      renderAdminProducts();
      renderProducts();
      renderAdminDashboard();
      if (pushRes && pushRes.ok) {
        showToast('បានបន្ថែម & Sync ផលិតផលថ្មីទៅ User ទាំងអស់ជោគជ័យ!', '✨');
      }
    }

    // =========================================================================
    // 12B. EXTERNAL PRODUCT API SYNC (SERVER-SIDE PROXY)
    // =========================================================================
    function toggleExtApiKeyVisibility() {
      const inp = document.getElementById('cfg-ext-api-key');
      if (!inp) return;
      inp.type = inp.type === 'password' ? 'text' : 'password';
    }

    function updateExternalApiStatusUI() {
      const cfg = state.externalSync || {};
      const badge = document.getElementById('ext-api-status-badge');
      const dot = document.getElementById('ext-api-status-dot');
      const label = document.getElementById('ext-api-status-label');
      const countEl = document.getElementById('ext-api-synced-count');
      const lastSyncEl = document.getElementById('ext-api-last-sync');
      const urlInp = document.getElementById('cfg-ext-api-url');
      const keyInp = document.getElementById('cfg-ext-api-key');
      const authSel = document.getElementById('cfg-ext-api-auth');
      const markupInp = document.getElementById('cfg-ext-markup');

      if (badge && dot && label) {
        if (cfg.enabled && cfg.count > 0) {
          badge.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0';
          dot.className = 'w-2 h-2 rounded-full bg-emerald-500 animate-pulse';
          label.textContent = 'Connected';
        } else {
          badge.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-stone-100 text-stone-600 border border-stone-200 shrink-0';
          dot.className = 'w-2 h-2 rounded-full bg-stone-400';
          label.textContent = 'Not Connected';
        }
      }
      if (countEl) countEl.textContent = String(cfg.enabled ? (cfg.count || 0) : 0);
      if (lastSyncEl) lastSyncEl.textContent = cfg.lastSync || 'Never';

      if (urlInp && !urlInp.value && cfg.url) urlInp.value = cfg.url;
      if (authSel && cfg.authType) authSel.value = cfg.authType;
      if (markupInp && document.activeElement !== markupInp && cfg.markupPct !== undefined) {
        markupInp.value = String(cfg.markupPct);
      }
      if (keyInp) {
        keyInp.placeholder = cfg.hasApiKey
          ? '•••••••• (Saved on server — leave blank to keep)'
          : 'sk_live_... (optional if public API)';
      }
    }

    async function loadExternalProductsOnStartup() {
      try {
        const resp = await fetch(apiUrl('/api/products/external'), { cache: 'no-store' });
        if (!resp.ok) return;
        const data = await resp.json();
        if (!data || !data.ok) return;

        if (typeof data.global_profit_usd === 'number' && Number.isFinite(data.global_profit_usd) && data.global_profit_usd >= 0) {
          state.globalProfitUsd = Number(data.global_profit_usd.toFixed(2));
          safeWriteLS(sKey('global_profit_usd'), state.globalProfitUsd.toFixed(2));
        }

        if (data.version) {
          state.storeVersion = Number(data.version);
          safeWriteLS(sKey('store_version'), String(state.storeVersion));
        }
        state.externalSync = {
          enabled: Boolean(data.enabled),
          url: String(data.url || ''),
          authType: String(data.auth_type || 'bearer'),
          markupPct: Number(data.markup_pct || 0),
          count: Array.isArray(data.products) ? data.products.length : 0,
          lastSync: String(data.last_sync || ''),
          hasApiKey: Boolean(data.has_api_key)
        };
        updateExternalApiStatusUI();
        updateGlobalProfitUI();

        if (data.enabled && Array.isArray(data.products) && data.products.length > 0) {
          state.products = applyProfitMarkupToProducts(data.products, state.globalProfitUsd);
          renderQuickBrandStrip();
          renderProducts();
          renderAdminProducts();
          renderAdminDashboard();
        }
      } catch (e) {
        // Static hosting (e.g. Vercel without Python backend) falls back quietly to local catalog
      }
    }

    async function syncExternalProducts() {
      const urlEl = document.getElementById('cfg-ext-api-url');
      const keyEl = document.getElementById('cfg-ext-api-key');
      const authEl = document.getElementById('cfg-ext-api-auth');
      const markupEl = document.getElementById('cfg-ext-markup');
      const btn = document.getElementById('btn-ext-sync-now');

      const apiUrl = (urlEl ? urlEl.value : '').trim();
      const apiKey = (keyEl ? keyEl.value : '').trim();
      const authType = (authEl ? authEl.value : 'bearer').trim();
      const markupPct = Math.max(0, parseFloat((markupEl ? markupEl.value : '0') || '0') || 0);

      if (!apiUrl || !/^https?:\/\//i.test(apiUrl)) {
        showToast('សូមបញ្ចូល External API URL ឱ្យត្រឹមត្រូវ (https://...)!', '⚠️');
        if (urlEl) urlEl.focus();
        return;
      }

      const prevHtml = btn ? btn.innerHTML : '';
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span>⏳</span><span>កំពុងទាញទិន្នន័យ...</span>';
      }

      try {
        const resp = await fetch(apiUrl('/api/config/external-api'), {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          cache: 'no-store',
          body: JSON.stringify({
            url: apiUrl,
            api_key: apiKey,
            auth_type: authType,
            markup_pct: markupPct,
            global_profit_usd: Number(state.globalProfitUsd || 0)
          })
        });
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data || !data.ok) {
          const errMsg = (data && data.error) ? data.error : `HTTP ${resp.status} (Requires Python server.py backend)`;
          showToast(`Sync បរាជ័យ: ${errMsg}`, '❌');
          addAuditLog('EXT_API_SYNC_FAIL', errMsg);
          return;
        }

        state.products = ensurePlanBasePrices(Array.isArray(data.products) ? data.products : []);
        if (typeof data.global_profit_usd === 'number' && Number.isFinite(data.global_profit_usd) && data.global_profit_usd >= 0) {
          state.globalProfitUsd = Number(data.global_profit_usd.toFixed(2));
          safeWriteLS(sKey('global_profit_usd'), state.globalProfitUsd.toFixed(2));
        }
        if (data.version) {
          state.storeVersion = Number(data.version);
          safeWriteLS(sKey('store_version'), String(state.storeVersion));
        }
        state.externalSync = {
          enabled: true,
          url: data.url || apiUrl,
          authType: data.auth_type || authType,
          markupPct: Number(data.markup_pct || markupPct),
          count: data.count || state.products.length,
          lastSync: data.last_sync || '',
          hasApiKey: Boolean(data.has_api_key)
        };
        if (keyEl) keyEl.value = '';

        await pushAdminStoreToServer();
        updateExternalApiStatusUI();
        updateGlobalProfitUI();
        renderQuickBrandStrip();
        renderProducts();
        renderAdminProducts();
        renderAdminDashboard();
        addAuditLog('EXT_API_SYNC', `Synced ${state.externalSync.count} products (+${markupPct}% markup)`);
        playSfx('success');
        showToast(`✅ ទាញផលិតផលបានជោគជ័យចំនួន ${state.externalSync.count} មុខ!`, '🔌');
      } catch (err) {
        showToast('មិនអាចភ្ជាប់ទៅ Backend Server (/api/config/external-api) បានទេ!', '❌');
        addAuditLog('EXT_API_SYNC_ERR', String(err && err.message ? err.message : err));
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = prevHtml;
        }
      }
    }

    async function resetToLocalProducts() {
      try {
        await fetch(apiUrl('/api/config/external-api'), {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          cache: 'no-store',
          body: JSON.stringify({ reset: true })
        });
      } catch (e) {}

      state.products = applyProfitMarkupToProducts(cloneDefaultProducts(), state.globalProfitUsd);
      state.externalSync.enabled = false;
      state.externalSync.count = 0;
      state.externalSync.lastSync = '';

      const pushRes = await pushAdminStoreToServer();
      updateExternalApiStatusUI();
      updateGlobalProfitUI();
      renderQuickBrandStrip();
      renderProducts();
      renderAdminProducts();
      renderAdminDashboard();
      addAuditLog('EXT_API_RESET', `Restored local catalog (${state.products.length} products)`);
      playSfx('tap');
      if (pushRes && pushRes.ok) {
        showToast(`🔄 បានត្រឡប់មកបញ្ជីទំនិញ Local (${state.products.length} មុខ) វិញ!`, '✅');
      }
    }

    // =========================================================================
    // 12C. GLOBAL FIXED PROFIT MARKUP (+ $ USD)
    // =========================================================================
    function updateGlobalProfitPreview() {
      const inp = document.getElementById('cfg-profit-usd');
      const preview = document.getElementById('global-profit-preview');
      if (!preview) return;
      const rawVal = inp ? parseFloat(inp.value) : Number(state.globalProfitUsd || 0);
      const val = Number.isFinite(rawVal) && rawVal >= 0 ? Number(rawVal.toFixed(2)) : 0;
      const count = Array.isArray(state.products) ? state.products.length : 0;
      if (val > 0) {
        preview.textContent = `តម្លៃលក់ = តម្លៃដើម + $${val.toFixed(2)} (អនុវត្តលើផលិតផលទាំងអស់ • ${count} មុខ)`;
      } else {
        preview.textContent = `តម្លៃលក់ = តម្លៃដើម + $0.00 (ប្រើតម្លៃដើមសុទ្ធលើផលិតផលទាំង ${count} មុខ)`;
      }
    }

    function updateGlobalProfitUI() {
      const profitUsd = Math.max(0, Number(Number(state.globalProfitUsd || 0).toFixed(2)));
      const inp = document.getElementById('cfg-profit-usd');
      const badge = document.getElementById('global-profit-badge');
      if (inp && document.activeElement !== inp) {
        inp.value = profitUsd > 0 ? profitUsd.toFixed(2) : '0';
      }
      if (badge) {
        if (profitUsd > 0) {
          badge.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0 tabular-nums';
          badge.textContent = `Active: +$${profitUsd.toFixed(2)} USD`;
        } else {
          badge.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-stone-100 text-stone-600 border border-stone-200 shrink-0 tabular-nums';
          badge.textContent = 'Base Price (+$0.00)';
        }
      }
      updateGlobalProfitPreview();
    }

    async function applyGlobalProfitUsd(overrideAmount = null) {
      const inp = document.getElementById('cfg-profit-usd');
      const rawVal = overrideAmount !== null ? Number(overrideAmount) : parseFloat(inp ? inp.value : '0');
      if (!Number.isFinite(rawVal) || rawVal < 0) {
        showToast('សូមបញ្ចូលចំនួនប្រាក់ចំណេញ (+ $ USD) >= 0 ឱ្យត្រឹមត្រូវ!', '⚠️');
        if (inp) inp.focus();
        return;
      }

      const addUsd = Number(Math.min(10000, rawVal).toFixed(2));
      state.globalProfitUsd = addUsd;
      applyProfitMarkupToProducts(state.products, addUsd);

      safeWriteLS(sKey('global_profit_usd'), addUsd.toFixed(2));
      safeWriteLS(sKey('products'), JSON.stringify(state.products || []));

      if (inp) inp.value = addUsd > 0 ? addUsd.toFixed(2) : '0';
      updateGlobalProfitUI();
      renderProducts();
      renderAdminProducts();
      renderAdminDashboard();
      if (typeof activeProduct !== 'undefined' && activeProduct) {
        activeProduct = state.products.find(p => p.id === activeProduct.id) || activeProduct;
        renderProductModalContent();
      }
      renderCartItems();

      // Push live to SQLite via /api/store/admin-save + /api/config/profit so all users update immediately
      const pushRes = await pushAdminStoreToServer();
      try {
        await fetch(apiUrl('/api/config/profit'), {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          cache: 'no-store',
          body: JSON.stringify({
            global_profit_usd: addUsd,
            products: state.products
          })
        });
      } catch (e) {}

      addAuditLog('GLOBAL_PROFIT_UPDATED', `Set global fixed profit markup to +$${addUsd.toFixed(2)} across ${state.products.length} products`);
      playSfx('success');
      triggerHaptic('light');
      if (pushRes && pushRes.ok) {
        if (addUsd > 0) {
          showToast(`💰 បានបន្ថែមប្រាក់ចំណេញ +$${addUsd.toFixed(2)} & Sync ទៅ User ទាំងអស់ (${state.products.length} មុខ)!`, '✅');
        } else {
          showToast(`↺ បានត្រឡប់តម្លៃផលិតផលទាំងអស់មកតម្លៃដើម (+$0.00) វិញ!`, '✅');
        }
      }
    }

    function resetGlobalProfitUsd() {
      const inp = document.getElementById('cfg-profit-usd');
      if (inp) inp.value = '0';
      applyGlobalProfitUsd(0);
    }

    async function resetFactoryDefaultData() {
      const ok = confirm(
        'តើអ្នកពិតជាចង់កំណត់ទិន្នន័យទាំងអស់ទៅជា Factory Defaults មែនទេ?\n\n' +
        '• ផលិតផល និងតម្លៃដែលបានកែនឹងត្រឡប់មកបញ្ជីដើម\n' +
        '• Admin PIN, Support Handle, និងការកំណត់ហាងនឹងត្រឡប់មកលំនាំដើម\n' +
        '• កន្ត្រក និងការកំណត់ Local លើឧបករណ៍នេះនឹងត្រូវសម្អាត'
      );
      if (!ok) return;

      await pushAdminStoreToBackend({ reset: true });

      // Clear namespaced user & store keys + legacy keys
      try {
        const toRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (k.startsWith(USER_STORAGE_PREFIX) || k.startsWith(STORE_STORAGE_PREFIX) || k.startsWith('nexus_'))) {
            toRemove.push(k);
          }
        }
        toRemove.forEach(k => localStorage.removeItem(k));
      } catch (e) {}

      // Clear Telegram CloudStorage keys if present
      const cs = getTgCloudStorage();
      if (cs && typeof cs.removeItems === 'function') {
        try { cs.removeItems(['ts_prefs', 'ts_rewards', 'ts_cart', 'ts_orders'], () => {}); } catch (e) {}
      }

      // Restore clean in-memory defaults
      state.globalProfitUsd = 0;
      state.products = cloneDefaultProducts();
      safeWriteLS(sKey('global_profit_usd'), '0.00');
      safeWriteLS(sKey('catalog_seed_version'), CATALOG_SEED_VERSION);
      safeWriteLS(sKey('products'), JSON.stringify(state.products));
      state.adminPin = '1234';
      state.khqrConfig = { baseKhqr: BASE_ABA_STATIC_KHQR, merchantName: 'Tubstore', qrEnabled: false };
      state.walletCfg = {
        binanceId: '123456789',
        usdtAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
        supportHandle: '@RomThanun',
        channelHandle: '@RomThanun'
      };
      state.externalSync = { enabled: false, url: '', authType: 'bearer', markupPct: 0, count: 0, lastSync: '', hasApiKey: false };
      state.cart = [];
      state.orders = [];
      state.favorites = [];
      state.restockAlerts = [];
      state.walletBalance = 0;
      state.deposits = [];
      state.points = 120;
      state.freeSpins = 1;
      state.streakDays = 3;
      state.checkedInDate = '';
      state.checkedInToday = false;
      state.coupons = [{ code: 'WELCOME10', label: '10% OFF First Order', type: 'percent', value: 10 }];
      state.lang = 'km';
      state.currency = 'USD';
      state.viewMode = 'grid';
      state.accentTheme = 'orange';
      state.bgTheme = 'christmas';
      state.hapticEnabled = true;
      state.sfxEnabled = true;
      state.auditLogs = [];

      addAuditLog('FACTORY_RESET', 'Admin manually reset store and local data to factory defaults');
      updatePreferencesUI();
      updateAdminQrToggleUI();
      updateGlobalProfitUI();
      updateExternalApiStatusUI();
      updateAllBalances();
      applyTranslations();
      syncSupportLinks();
      renderQuickBrandStrip();
      renderProducts();
      renderAdminProducts();
      renderAdminDashboard();
      renderOrderHistory();
      updateCartBadges();
      renderCartItems();
      updateRewardsUI();
      renderAccountView();
      showToast('🔄 បានកំណត់ទិន្នន័យទាំងអស់ទៅជា Factory Defaults រួចរាល់!', '✅');
    }

    async function updateAdminPin() {
      const val = document.getElementById('new-admin-pin').value.trim();
      if (val.length < 4) {
        showToast('PIN ត្រូវមានយ៉ាងតិច 4 ខ្ទង់!', '⚠️');
        return;
      }
      try {
        const resp = await fetch(apiUrl('/api/config/admin-pin'), {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          cache: 'no-store',
          body: JSON.stringify({ new_pin: val })
        });
        const data = await resp.json().catch(() => null);
        if (resp.status === 401) {
          showToast('🚫 មិនអាចប្តូរ PIN បានទេ: Invalid Admin PIN!', '❌');
          return;
        }
        if (resp.status === 400) {
          showToast((data && data.error) || 'PIN មិនត្រឹមត្រូវ!', '⚠️');
          return;
        }
      } catch (e) {}

      state.adminPin = val;
      safeWriteLS(sKey('admin_pin'), val);
      document.getElementById('new-admin-pin').value = '';
      addAuditLog('PIN_CHANGED', 'Admin updated security PIN');
      showToast('បានផ្លាស់ប្តូរ Admin PIN ដោយជោគជ័យ!', '🔐');
    }

    function renderAuditLogs() {
      const el = document.getElementById('security-logs-list');
      if (!el) return;
      el.innerHTML = state.auditLogs.map(log => `
        <div class="p-2.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between gap-2">
          <div>
            <span class="text-orange-600 font-bold">[${escapeHtml(log.action)}]</span>
            <span class="text-stone-700 ml-1.5">${escapeHtml(log.detail)}</span>
          </div>
          <span class="text-stone-400 shrink-0">${escapeHtml(log.time)}</span>
        </div>
      `).join('');
    }

    function toggleTokenVisibility() {
      const inp = document.getElementById('cfg-bot-token');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    }

    function toggleBakongTokenVisibility() {
      const inp = document.getElementById('cfg-bakong-token');
      if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
    }

    function saveBotConfig() {
      const token = document.getElementById('cfg-bot-token').value.trim();
      const chatId = document.getElementById('cfg-chat-id').value.trim() || DEFAULT_ADMIN_CHAT_ID;
      const bakongToken = document.getElementById('cfg-bakong-token') ? document.getElementById('cfg-bakong-token').value.trim() : '';
      const webhookUrl = document.getElementById('cfg-webhook-url') ? document.getElementById('cfg-webhook-url').value.trim() : '';
      state.botConfig = { token, chatId, webhookUrl, bakongToken };
      safeWriteLS(sKey('bot_cfg'), JSON.stringify(state.botConfig));
      syncBackendTelegramConfig();
      updateBotAlertBadge();
      addAuditLog('BOT_CONFIG_SAVED', 'Telegram Bot / Bakong Open API settings updated');
      showToast('បានរក្សាទុក Alert & Bakong Config ជោគជ័យ!', '🤖');
    }

    async function sendTestTelegramAlert() {
      const token = document.getElementById('cfg-bot-token').value.trim();
      let chatId = document.getElementById('cfg-chat-id').value.trim();
      if (!token) {
        showToast('សូមបញ្ចូល Bot Token ជាមុនសិន!', '⚠️');
        return;
      }
      if (!chatId) {
        chatId = await autoDetectTelegramChatId(true);
      }
      saveBotConfig();
      if (!chatId && !state.botConfig.webhookUrl) {
        showToast('សូមផ្ញើ /start ទៅ Bot ឬបញ្ចូល Chat ID ជាមុនសិន!', '⚠️');
        return;
      }
      const ok = await sendTelegramAdminAlert(
        `🚀 <b>TEST SALE ALERT — Tubstore</b>\n━━━━━━━━━━━━━━━━━━━━\n✅ Telegram Bot តភ្ជាប់ជោគជ័យ! រាល់ការទិញបណ្តោះអាសន្ន ឬការបញ្ជាទិញថ្មីៗនឹងលោតចូលទីនេះភ្លាមៗ។\n🕒 Time: ${new Date().toLocaleTimeString('en-GB')}`
      );
      if (ok) {
        playSfx('success');
        showToast('ផ្ញើសារសាកល្បងចូល Telegram ជោគជ័យ!', '🚀');
      } else {
        showToast('មិនអាចផ្ញើសារបានទេ — សូមពិនិត្យ Token/Chat ID', '❌');
      }
    }

    async function saveKhqrConfig() {
      const rawBase = document.getElementById('cfg-base-khqr') ? document.getElementById('cfg-base-khqr').value.trim() : '';
      const baseKhqr = (rawBase && rawBase.startsWith('000201')) ? rawBase : BASE_ABA_STATIC_KHQR;
      const merchantName = document.getElementById('cfg-merchant-name').value.trim() || 'Tubstore';
      const qrEnabled = state.khqrConfig && typeof state.khqrConfig.qrEnabled === 'boolean' ? state.khqrConfig.qrEnabled : true;
      state.khqrConfig = { baseKhqr, merchantName, qrEnabled };
      safeWriteLS(sKey('khqr_cfg'), JSON.stringify(state.khqrConfig));

      const binanceId = document.getElementById('cfg-binance-id') ? document.getElementById('cfg-binance-id').value.trim() : state.walletCfg.binanceId;
      const usdtAddress = document.getElementById('cfg-usdt-address') ? document.getElementById('cfg-usdt-address').value.trim() : state.walletCfg.usdtAddress;
      const supportHandle = document.getElementById('cfg-support-handle') ? document.getElementById('cfg-support-handle').value.trim() : state.walletCfg.supportHandle;
      const channelHandle = document.getElementById('cfg-channel-handle') ? document.getElementById('cfg-channel-handle').value.trim() : state.walletCfg.channelHandle;
      state.walletCfg = {
        binanceId: binanceId || '123456789',
        usdtAddress: usdtAddress || '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
        supportHandle: supportHandle || '@RomThanun',
        channelHandle: channelHandle || '@RomThanun'
      };
      safeWriteLS(sKey('wallet_cfg'), JSON.stringify(state.walletCfg));
      syncSupportLinks();
      const pushRes = await pushAdminStoreToServer();
      addAuditLog('PAYMENT_CONFIG_SAVED', `KHQR Merchant: ${merchantName}, Support: ${state.walletCfg.supportHandle}`);
      if (pushRes && pushRes.ok) {
        showToast('បានរក្សាទុក & Sync Payment & Support Settings ជោគជ័យ!', '🏦');
      }
    }

    function applyQrModeUI() {
      const qrOn = !(state.khqrConfig && state.khqrConfig.qrEnabled === false);
      const isKm = state.lang === 'km';
      const dict = I18N[state.lang] || I18N.km;
      const handle = '@' + getAdminSupportHandleClean();

      // 1. Top Announcement Banner & Hero Badges
      const annEl = document.querySelector('[data-i18n="announcementText"]');
      if (annEl) {
        annEl.textContent = qrOn
          ? (dict.announcementText || '')
          : (isKm
              ? `សេវាកម្មបញ្ជាទិញ 24/7 • ជ្រើសរើសផលិតផល រួចបញ្ជាទិញផ្ទាល់ទៅ Admin (${handle}) — Admin ផ្ញើ QR ផ្ទាល់ខ្លួន និងប្រគល់គណនីរហ័ស ធានា 100%!`
              : `24/7 Digital Catalog • Pick your plan & order directly with Admin (${handle}) — Admin sends payment QR manually & delivers fast!`);
      }

      const heroPill = document.querySelector('[data-i18n="heroBadge"]');
      if (heroPill) {
        heroPill.textContent = qrOn
          ? (dict.heroBadge || '')
          : (isKm ? `ទិញផ្ទាល់តាម Admin ${handle}` : `Direct Order via Admin ${handle}`);
      }

      const heroBadge = document.getElementById('hero-payment-badge');
      if (heroBadge) {
        heroBadge.textContent = qrOn ? '🇰🇭 KHQR' : `✈️ Direct ${handle}`;
      }

      // 2. Cart Auto-Captured Buyer Banner, Contact Field Visibility & Primary Checkout Button
      const cartContactWrap = document.getElementById('cart-contact-field-wrap');
      if (cartContactWrap) {
        cartContactWrap.classList.toggle('hidden', !qrOn);
      }
      const cartBuyerBanner = document.getElementById('cart-auto-buyer-banner');
      const cartBuyerTitle = document.getElementById('cart-auto-buyer-title');
      const cartBuyerText = document.getElementById('cart-auto-buyer-text');
      if (cartBuyerBanner) {
        cartBuyerBanner.classList.toggle('hidden', qrOn);
        const autoBuyer = getAutoTelegramBuyer();
        if (cartBuyerTitle) {
          cartBuyerTitle.textContent = isKm ? 'គណនីអ្នកទិញ (ចាប់យកស្វ័យប្រវត្តិ)' : 'Buyer Profile (Auto-Captured)';
        }
        if (cartBuyerText) {
          cartBuyerText.textContent = autoBuyer.id
            ? `${autoBuyer.displayLine} • ID: ${autoBuyer.id}`
            : autoBuyer.displayLine;
        }
      }
      const delivLbl = document.querySelector('[data-i18n="deliveryLabel"]');
      if (delivLbl && qrOn) {
        delivLbl.textContent = dict.deliveryLabel || '';
      }
      const noteLbl = document.querySelector('[data-i18n="noteLabel"]');
      if (noteLbl) {
        noteLbl.textContent = qrOn
          ? (dict.noteLabel || '')
          : (isKm ? 'Email ឬ ចំណាំបន្ថែម (ស្រេចចិត្ត / Optional Email or Note)' : 'Optional Email or Note (for account delivery)');
      }
      const noteInput = document.getElementById('customer-note');
      if (noteInput) {
        noteInput.placeholder = qrOn
          ? (isKm ? 'ឧ. សូមទាក់ទងមកខ្ញុំតាម Telegram...' : 'Optional note...')
          : (isKm ? 'ឧ. example@gmail.com ឬ ចំណាំបន្ថែម...' : 'e.g. yourname@gmail.com or delivery note...');
      }
      const cartBadge = document.getElementById('cart-direct-badge');
      if (cartBadge) {
        cartBadge.textContent = qrOn ? 'TELEGRAM BOT' : 'DIRECT ADMIN';
        cartBadge.className = qrOn
          ? 'px-1.5 py-0.5 rounded bg-orange-500 text-white text-[9px] font-bold'
          : 'px-1.5 py-0.5 rounded bg-sky-600 text-white text-[9px] font-bold';
      }
      const cartNoticeTitle = document.querySelector('[data-i18n="botDirectTitle"]');
      if (cartNoticeTitle) {
        cartNoticeTitle.textContent = qrOn
          ? (dict.botDirectTitle || '')
          : (isKm ? `បញ្ជាទិញផ្ទាល់ទៅ Admin (${handle})` : `Direct Order to Admin (${handle})`);
      }
      const cartNoticeHint = document.querySelector('[data-i18n="botDirectHint"]');
      if (cartNoticeHint) {
        cartNoticeHint.textContent = qrOn
          ? (dict.botDirectHint || '')
          : (isKm
              ? `មិនបាច់ស្កេន QR ក្នុង App ទេ! ចុចបញ្ជាទិញដើម្បីបើក Telegram ជជែកផ្ទាល់ជាមួយ ${handle} រួច Admin នឹងផ្ញើ QR បង់ប្រាក់ជូនអ្នក។`
              : `No in-app QR scan needed! Tap Confirm Order to open Telegram chat with ${handle} with your pre-filled order — Admin will send you the payment QR manually.`);
      }

      const cartBtn = document.getElementById('cart-primary-pay-btn');
      const cartIcon = document.getElementById('cart-primary-pay-icon');
      const cartLabel = document.getElementById('cart-primary-pay-label');
      if (cartBtn) {
        cartBtn.className = qrOn
          ? 'shimmer-btn w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-[#E1232E] to-orange-500 text-white font-semibold text-sm shadow-lg shadow-rose-500/20 flex items-center justify-center gap-2 transition active:scale-[0.99]'
          : 'shimmer-btn w-full py-3.5 px-5 rounded-xl accent-gradient hover:brightness-105 text-white font-semibold text-sm flex items-center justify-center gap-2 transition active:scale-[0.99]';
      }
      if (cartIcon) {
        cartIcon.setAttribute('data-lucide', qrOn ? 'qr-code' : 'send');
      }
      if (cartLabel) {
        cartLabel.textContent = qrOn
          ? (dict.payKhqrBtn || 'ទូទាត់តាម KHQR ឥឡូវនេះ')
          : (isKm ? `បញ្ជាក់ការទិញ / ទិញតាម Admin (${handle})` : `Confirm Order / Order via Admin (${handle})`);
      }

      // 3. Hide ALL KHQR Payment Modals, Bakong Polling, and Wallet Top-Up QR Flows when Close QR is active
      ['header-deposit-btn', 'header-balance-wrap', 'hero-deposit-btn', 'account-deposit-btn', 'account-wallet-card', 'tab-btn-wallet', 'cart-wallet-pay-btn', 'submit-order-btn'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('hidden', !qrOn);
      });
      if (!qrOn) {
        if (typeof stopKhqrAutoPoll === 'function') stopKhqrAutoPoll();
        if (typeof khqrTimerInterval !== 'undefined' && khqrTimerInterval) clearInterval(khqrTimerInterval);
        const kModal = document.getElementById('khqr-modal');
        if (kModal && !kModal.classList.contains('hidden')) {
          closeKhqrModal();
        }
        const wModal = document.getElementById('wallet-modal');
        if (wModal && !wModal.classList.contains('hidden')) {
          closeWalletModal();
        }
        const wKhqrBox = document.getElementById('wallet-khqr-box');
        if (wKhqrBox) wKhqrBox.classList.add('hidden');
        if (typeof walletTimerInterval !== 'undefined' && walletTimerInterval) {
          clearInterval(walletTimerInterval);
        }
      }

      // 4. Support FAQ #3
      const faq3El = document.querySelector('[data-i18n="faq3A"]');
      if (faq3El) {
        faq3El.textContent = qrOn
          ? (dict.faq3A || '')
          : (isKm
              ? `ពេលចុចបញ្ជាទិញ Telegram នឹងបើកជជែកផ្ទាល់ជាមួយ Admin (${handle}) — Admin នឹងផ្ញើ QR បង់ប្រាក់ជូនអ្នកដោយផ្ទាល់ (គាំទ្រ ABA, ACLEDA, Wing, Bakong)។`
              : `When you order, Telegram opens a direct chat with Admin (${handle}) — Admin will manually send you the payment QR (ABA, ACLEDA, Wing, Bakong supported).`);
      }

      // 5. Admin Panel Persistence Hint
      const persistHint = document.getElementById('admin-qr-persist-hint');
      if (persistHint) {
        persistHint.textContent = qrOn
          ? '💡 ដើម្បីឱ្យ KHQR ដំណើរការអចិន្ត្រៃយ៍ សូមដាក់ BAKONG_API_TOKEN និង QR_ENABLED=1 ក្នុង .env ឬ Environment Variables។'
          : '💡 ដើម្បីរក្សា Catalog Mode ជាអចិន្ត្រៃយ៍ពេល Server Restart សូមដាក់ QR_ENABLED=0 ក្នុង .env ឬ Environment Variables។';
      }

      safeCreateIcons();
    }

    function updateAdminQrToggleUI() {
      const pill = document.getElementById('admin-qr-status-pill');
      const desc = document.getElementById('admin-qr-mode-desc');
      const btn = document.getElementById('btn-toggle-khqr');
      const enabled = !(state.khqrConfig && state.khqrConfig.qrEnabled === false);
      const handle = '@' + getAdminSupportHandleClean();
      if (pill) {
        if (enabled) {
          pill.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200';
          pill.textContent = '🟢 KHQR បើកដំណើរការ (ON)';
        } else {
          pill.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200';
          pill.textContent = `🔴 Catalog Mode — Orders go directly to Admin ${handle} (Admin sends QR manually)`;
        }
      }
      if (desc) {
        if (enabled) {
          desc.innerHTML = `ចុច <strong>Close QR</strong> ដើម្បីប្តូរទៅ <strong>Catalog Mode — Orders go directly to Admin <code>${escapeHtml(handle)}</code> (Admin sends QR manually)</strong>។`;
        } else {
          desc.innerHTML = `<strong>Catalog Mode — Orders go directly to Admin <code>${escapeHtml(handle)}</code> (Admin sends QR manually)</strong>។ ការបង្ហាញ KHQR, Wallet Top-Up QR និង Bakong API ត្រូវបានបិទទាំងស្រុង។`;
        }
      }
      if (btn) {
        if (enabled) {
          btn.className = 'px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold shadow-sm shrink-0 transition';
          btn.textContent = '🔴 បិទ QR (Close QR — Catalog Mode)';
        } else {
          btn.className = 'px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-sm shrink-0 transition';
          btn.textContent = '🟢 បើក QR ឡើងវិញ (Open QR)';
        }
      }
      applyQrModeUI();
    }

    async function toggleKhqrEnabled() {
      const next = !(state.khqrConfig && state.khqrConfig.qrEnabled !== false);
      qrToggleInFlight = true;
      state.khqrConfig.qrEnabled = next;
      safeWriteLS(sKey('khqr_cfg'), JSON.stringify(state.khqrConfig));
      updateAdminQrToggleUI();
      renderCartItems();
      if (typeof activeProduct !== 'undefined' && activeProduct) {
        renderProductModalContent();
      }
      let savedOnServer = false;
      try {
        const pushRes = await pushAdminStoreToServer();
        const resp = await fetch(apiUrl('/api/config/payment'), {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          cache: 'no-store',
          body: JSON.stringify({ qr_enabled: next })
        });
        const data = await resp.json().catch(() => null);
        if (resp.ok && data && data.version) {
          state.storeVersion = Number(data.version);
          safeWriteLS(sKey('store_version'), String(state.storeVersion));
        }
        savedOnServer = Boolean((pushRes && pushRes.ok) || (resp.ok && data && data.ok));
      } catch (e) {} finally {
        qrToggleInFlight = false;
      }
      addAuditLog('KHQR_MODE_CHANGED', next ? 'Enabled KHQR payment modal' : 'Catalog Mode — Orders go directly to Admin @RomThanun (Admin sends QR manually)');
      if (!savedOnServer) {
        showToast('⚠️ មិនអាចរក្សាទុកស្ថានភាពលើ Server បានទេ — សូមពិនិត្យ Backend ឬ Env QR_ENABLED!', '⚠️');
        return;
      }
      showToast(
        next
          ? '🟢 បានបើកការទូទាត់តាម KHQR ឡើងវិញ!'
          : '🔴 Catalog Mode ON — ការបញ្ជាទិញទាំងអស់នឹងផ្ញើផ្ទាល់ទៅ Admin @RomThanun!',
        next ? '🟢' : '🔴'
      );
    }

    // =========================================================================
    // 13. KHQR BAKONG EMVCo CRC-16 ENGINE & INSTANT PAYMENT POPUP
    // =========================================================================
    let activeKhqrOrder = null;
    let khqrTimerInterval = null;
    let khqrPollInterval = null;
    let khqrVerifyInFlight = false;
    let khqrCurrency = 'USD';

    function tlv(tag, val) {
      const len = val.length.toString().padStart(2, '0');
      return tag + len + val;
    }

    function calculateCRC16(str) {
      let crc = 0xFFFF;
      for (let i = 0; i < str.length; i++) {
        crc ^= (str.charCodeAt(i) << 8);
        for (let j = 0; j < 8; j++) {
          crc = (crc & 0x8000) ? (((crc << 1) ^ 0x1021) & 0xFFFF) : ((crc << 1) & 0xFFFF);
        }
      }
      return crc.toString(16).toUpperCase().padStart(4, '0');
    }

    function stripEmvTlvTag(body, targetTag) {
      let idx = 0;
      let out = '';
      const total = body.length;
      while (idx + 4 <= total) {
        const tag = body.slice(idx, idx + 2);
        const lenStr = body.slice(idx + 2, idx + 4);
        if (!/^\d{2}$/.test(lenStr)) return body;
        const len = parseInt(lenStr, 10);
        const end = idx + 4 + len;
        if (end > total) return body;
        if (tag !== targetTag) out += body.slice(idx, end);
        idx = end;
      }
      return idx === total ? out : body;
    }

    function generateExactKHQRPayload(baseKhqrOrId, merchantName, amountUsd, currency) {
      const isKhr = currency === 'KHR';
      const currCode = isKhr ? '116' : '840';
      const formattedAmount = isKhr ? Math.round(amountUsd * EXCHANGE_RATE).toString() : amountUsd.toFixed(2);
      const sourceQr = (baseKhqrOrId && baseKhqrOrId.startsWith('000201')) ? baseKhqrOrId.trim() : BASE_ABA_STATIC_KHQR;

      let body = sourceQr.replace(/6304[0-9A-Fa-f]{4}$/, '');
      if (body.includes('010211')) {
        body = body.replace('010211', '010212');
      }
      // Strip ABA-only Tag 40 & stale Tag 99 / 54 so all Cambodian banks (ABA, ACLEDA, Wing, Bakong) can scan
      body = stripEmvTlvTag(body, '40');
      body = stripEmvTlvTag(body, '99');
      body = stripEmvTlvTag(body, '54');
      body = body.replace(/5303(?:116|840)/, '5303' + currCode);
      const tag54 = tlv('54', formattedAmount);
      body = body.replace('5802KH', tag54 + '5802KH');

      // Mandatory NBC Bakong Tag 99 timestamps (ms created + 60m expiry)
      const nowMs = Date.now();
      const expMs = nowMs + 3600 * 1000;
      const tag99Val = `0013${nowMs}0113${expMs}`;
      body += tlv('99', tag99Val);

      const payloadForCrc = body + '6304';
      return payloadForCrc + calculateCRC16(payloadForCrc);
    }

    function extractKhqrAccountName(baseKhqr) {
      const s = String(baseKhqr || BASE_ABA_STATIC_KHQR);
      const m = s.match(/59(\d{2})([^\d]{2,30})/);
      if (m) {
        const len = parseInt(m[1], 10);
        const idx = s.indexOf(m[0]) + 4;
        const val = s.slice(idx, idx + len).trim();
        if (val) return val;
      }
      return 'THANUN ROM';
    }

    async function generateAbaReceiptPngBlob({ orderId, amountUsd, currency = 'USD', customerContact, productName, timestamp, trxId, toAccount, securityHash }) {
      try {
        if (typeof document === 'undefined' || !document.createElement) return null;
        const canvas = document.createElement('canvas');
        canvas.width = 720;
        canvas.height = 960;
        const ctx = canvas.getContext('2d');
        if (!ctx || typeof canvas.toBlob !== 'function') return null;

        const w = canvas.width;
        const h = canvas.height;
        const usdNum = Number(amountUsd || 0);
        const khrNum = Math.round(usdNum * EXCHANGE_RATE).toLocaleString('en-US');

        // Soft background
        ctx.fillStyle = '#EEF2F7';
        ctx.fillRect(0, 0, w, h);

        // White receipt card
        const cardX = 48, cardY = 48, cardW = w - 96, cardH = h - 96, r = 28;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.moveTo(cardX + r, cardY);
        ctx.lineTo(cardX + cardW - r, cardY);
        ctx.quadraticCurveTo(cardX + cardW, cardY, cardX + cardW, cardY + r);
        ctx.lineTo(cardX + cardW, cardY + cardH - r);
        ctx.quadraticCurveTo(cardX + cardW, cardY + cardH, cardX + cardW - r, cardY + cardH);
        ctx.lineTo(cardX + r, cardY + cardH);
        ctx.quadraticCurveTo(cardX, cardY + cardH, cardX, cardY + cardH - r);
        ctx.lineTo(cardX, cardY + r);
        ctx.quadraticCurveTo(cardX, cardY, cardX + r, cardY);
        ctx.closePath();
        ctx.fill();

        // Green checkmark circle
        ctx.fillStyle = '#10B981';
        ctx.beginPath();
        ctx.arc(w / 2, 132, 42, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(w / 2 - 18, 132);
        ctx.lineTo(w / 2 - 4, 146);
        ctx.lineTo(w / 2 + 20, 118);
        ctx.stroke();

        // Status & Store Label
        ctx.textAlign = 'center';
        ctx.fillStyle = '#059669';
        ctx.font = 'bold 20px Arial, sans-serif';
        ctx.fillText('PAYMENT CONFIRMED', w / 2, 206);

        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 54px Arial, sans-serif';
        ctx.fillText(currency === 'KHR' ? `${khrNum} KHR` : `$${usdNum.toFixed(2)} USD`, w / 2, 272);

        ctx.fillStyle = '#64748B';
        ctx.font = 'bold 21px Arial, sans-serif';
        ctx.fillText(currency === 'KHR' ? `≈ $${usdNum.toFixed(2)} USD` : `≈ ${khrNum} ៛ KHR`, w / 2, 308);

        // Received from box
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(80, 338, w - 160, 84);
        ctx.fillStyle = '#64748B';
        ctx.font = 'bold 16px Arial, sans-serif';
        ctx.fillText('RECEIVED FROM', w / 2, 368);
        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 24px Arial, sans-serif';
        ctx.fillText(String(customerContact || 'Customer').slice(0, 34), w / 2, 404);

        // Dashed divider
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.moveTo(80, 456);
        ctx.lineTo(w - 80, 456);
        ctx.stroke();
        ctx.setLineDash([]);

        // Detail rows
        const rows = [
          ['Trx. ID', trxId || '-'],
          ['Reference #', orderId || '-'],
          ['To Account', toAccount || 'THANUN ROM • ABA Bank'],
          ['Product', String(productName || 'Digital Plan').slice(0, 34)],
          ['Transaction Date', timestamp || new Date().toLocaleString('en-GB')],
          ['Verify Hash', securityHash || '-']
        ];
        let y = 512;
        rows.forEach(([k, v]) => {
          ctx.textAlign = 'left';
          ctx.fillStyle = '#64748B';
          ctx.font = 'bold 20px Arial, sans-serif';
          ctx.fillText(k, 84, y);
          ctx.textAlign = 'right';
          ctx.fillStyle = '#0F172A';
          ctx.font = 'bold 20px Arial, sans-serif';
          ctx.fillText(String(v), w - 84, y);
          y += 58;
        });

        // Footer
        ctx.textAlign = 'center';
        ctx.fillStyle = '#94A3B8';
        ctx.font = 'bold 17px Arial, sans-serif';
        ctx.fillText('Tubstore Official Digital Receipt • Support: @RomThanun', w / 2, h - 80);

        return await new Promise(resolve => canvas.toBlob(blob => resolve(blob || null), 'image/png'));
      } catch (e) {
        return null;
      }
    }

    function getAdminSupportHandleClean() {
      const raw = (state.walletCfg && state.walletCfg.supportHandle) || '@RomThanun';
      return raw.replace(/^@/, '').trim() || 'RomThanun';
    }

    async function checkoutViaAdminTelegram(orderDraft) {
      const handleClean = getAdminSupportHandleClean();
      const handleDisplay = '@' + handleClean;
      const isKm = state.lang === 'km';
      const orderId = 'ORD-' + Math.floor(100000 + Math.random() * 900000);
      const total = Number(orderDraft.total || 0);
      const totalKhr = Math.round(total * EXCHANGE_RATE).toLocaleString('en-US');
      const autoBuyer = getAutoTelegramBuyer();
      const noteVal = (orderDraft.orderNote || '').trim();
      const planName = (orderDraft.planName || '').trim();
      const couponVal = (orderDraft.couponCode || '').trim();

      const msgLines = [
        `🛒 ការបញ្ជាទិញថ្មី (New Order) — Tubstore`,
        `━━━━━━━━━━━━━━━━━━━━`,
        `🆔 Order ID: ${orderId}`,
        `👤 អ្នកទិញ (Buyer): ${autoBuyer.displayLine}`
      ];
      if (autoBuyer.id) msgLines.push(`🔢 Telegram ID: ${autoBuyer.id}`);
      msgLines.push(`📦 ផលិតផល & កញ្ចប់ (Product & Plan):`);
      msgLines.push(`${orderDraft.itemsSummary}`);
      msgLines.push(`💰 តម្លៃសរុប (Total): $${total.toFixed(2)} (${totalKhr} ៛)`);
      if (couponVal) msgLines.push(`🎟️ Promo Code: ${couponVal}`);
      if (noteVal) msgLines.push(`📝 Email / ចំណាំ (Note): ${noteVal}`);
      msgLines.push(`━━━━━━━━━━━━━━━━━━━━`);
      msgLines.push(`🙏 សូម Admin ផ្ញើ QR បង់ប្រាក់ជូនខ្ញុំផង! (Please send payment QR)`);

      const directOrderText = msgLines.join('\n');
      const tgUrl = `https://t.me/${handleClean}?text=${encodeURIComponent(directOrderText)}`;

      // Immediately open Telegram chat with Admin (synchronously inside user gesture so popup blockers never block it)
      if (tg && typeof tg.openTelegramLink === 'function') {
        try {
          tg.openTelegramLink(tgUrl);
        } catch (e) {
          window.open(tgUrl, '_blank', 'noopener,noreferrer');
        }
      } else {
        window.open(tgUrl, '_blank', 'noopener,noreferrer');
      }

      // Send text-only order record/notification to backend with auto-captured Telegram buyer info
      // (NO KHQR generation, NO ABA PayWay links, NO Bakong API)
      let serverManualSent = false;
      try {
        const resp = await fetch(apiUrl('/api/orders/manual-create'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            order_id: orderId,
            base_amount: total,
            buyer_name: autoBuyer.name,
            buyer_username: autoBuyer.username,
            buyer_tg_id: autoBuyer.id,
            customer_contact: autoBuyer.username || autoBuyer.name,
            product_name: (orderDraft.productTitle || orderDraft.itemsSummary || '').replace(/\n/g, ' | '),
            plan_name: planName,
            order_note: noteVal,
            source: autoBuyer.source,
            bot_token: (state.botConfig && state.botConfig.token) || '',
            chat_id: (state.botConfig && state.botConfig.chatId) || DEFAULT_ADMIN_CHAT_ID
          })
        });
        const data = await resp.json();
        serverManualSent = Boolean(resp.ok && data && data.telegram_sent);
      } catch (e) {}

      const actionLabel = isKm
        ? `✈️ បើក Telegram ផ្ញើសារទៅ Admin (${handleDisplay})`
        : `✈️ Open Telegram Chat with Admin (${handleDisplay})`;
      const statusText = isKm
        ? `✈️ បានបើក Telegram ជជែកផ្ទាល់ជាមួយ Admin (${handleDisplay})! សូមចុច Send ដើម្បីឱ្យ Admin ផ្ញើ QR បង់ប្រាក់ជូនអ្នក។`
        : `✈️ Opened Telegram chat with Admin (${handleDisplay})! Tap Send so Admin can send you the payment QR manually.`;
      const toastText = isKm
        ? `✈️ កំពុងបើក Telegram ទៅ Admin (${handleDisplay})...`
        : `✈️ Opening Telegram chat with Admin (${handleDisplay})...`;

      const ok = await finalizeOrderSubmission({
        ...orderDraft,
        customerContact: autoBuyer.displayLine,
        buyerTelegram: autoBuyer.username || autoBuyer.name,
        orderId,
        orderType: `Direct Admin (${handleDisplay})`,
        verifiedByBank: false,
        awaitingManualPayment: true,
        skipClientTelegramPush: serverManualSent,
        showAdminTgLink: true,
        adminTgUrl: tgUrl,
        adminHandleLabel: handleDisplay,
        adminTgBtnLabel: actionLabel,
        deliveryStatusOverride: statusText,
        customPreviewMessage: directOrderText
      });
      if (!ok) return;

      showToast(toastText, '✈️');
    }

    function buyNowWithKhqr() {
      if (!activeProduct) return;
      const qrOn = !(state.khqrConfig && state.khqrConfig.qrEnabled === false);
      const plan = activeProduct.plans[selectedPlanIndex] || activeProduct.plans[0];
      const qty = Math.max(1, modalQty || 1);
      const rawSubtotal = plan.price * qty;

      let discount = 0;
      if (state.appliedCoupon && rawSubtotal > 0) {
        discount = state.appliedCoupon.type === 'percent'
          ? rawSubtotal * (state.appliedCoupon.value / 100)
          : Math.min(rawSubtotal, state.appliedCoupon.value);
      }
      const total = Math.max(0.01, rawSubtotal - discount);

      const modalContact = document.getElementById('modal-contact-input');
      const modalNote = document.getElementById('modal-note-input');
      const rawNoteVal = (modalNote && modalNote.value.trim()) || (document.getElementById('customer-note') && document.getElementById('customer-note').value.trim()) || '';
      let contactVal = '';

      if (qrOn) {
        contactVal = (modalContact && modalContact.value.trim()) || (document.getElementById('customer-contact') && document.getElementById('customer-contact').value.trim()) || '';
        const contactCheck = validateDeliveryContact(contactVal);
        if (!contactCheck.ok) {
          if (modalContact) {
            modalContact.classList.add('border-rose-500', 'ring-2', 'ring-rose-300');
            if (typeof modalContact.scrollIntoView === 'function') modalContact.scrollIntoView({ behavior: 'smooth', block: 'center' });
            modalContact.focus();
          }
          const errEl = document.getElementById('modal-contact-error');
          if (errEl) {
            errEl.textContent = '⚠️ សូមបញ្ចូល Telegram @Username ឬ Email របស់អ្នកជាមុនសិន មុននឹងចុចបន្ត!';
            errEl.classList.remove('hidden');
          }
          showToast(contactCheck.msg, '⚠️');
          return;
        }
        if (contactVal && document.getElementById('customer-contact')) {
          document.getElementById('customer-contact').value = contactVal;
        }
      } else {
        contactVal = getAutoTelegramBuyer().displayLine;
      }

      const planLabel = (state.lang === 'km' ? (plan.labelKm || plan.shortKm) : (plan.labelEn || plan.shortEn)) || plan.labelEn || plan.shortEn || '';
      const itemsSummary = `1. ${formatOrderItemLine(activeProduct.name, planLabel, qty, total)}`;
      const draft = {
        total,
        itemsSummary,
        productTitle: `${activeProduct.name} x${qty}`,
        planName: planLabel,
        customerContact: contactVal,
        warrantyTag: activeProduct.warrantyTag || 'Full Warranty',
        couponCode: state.appliedCoupon ? state.appliedCoupon.code : '',
        orderNote: rawNoteVal,
        clearCart: false
      };

      closeProductModal();
      if (!qrOn) {
        checkoutViaAdminTelegram(draft);
      } else {
        openKhqrPaymentModal(draft);
      }
    }

    function openCartKhqrPayment() {
      if (state.cart.length === 0) return;
      const qrOn = !(state.khqrConfig && state.khqrConfig.qrEnabled === false);
      const { total } = calculateCartTotals();
      let contactVal = '';
      if (qrOn) {
        const contactInput = document.getElementById('customer-contact');
        contactVal = contactInput ? contactInput.value.trim() : '';
        const contactCheck = validateDeliveryContact(contactVal);
        if (!contactCheck.ok) {
          if (contactInput) contactInput.focus();
          showToast('⚠️ សូមបញ្ចូល Telegram @Username ឬ Email របស់អ្នកជាមុនសិន!', '⚠️');
          return;
        }
      } else {
        contactVal = getAutoTelegramBuyer().displayLine;
      }
      const noteVal = document.getElementById('customer-note') ? document.getElementById('customer-note').value.trim() : '';
      const itemsSummary = state.cart.map((item, i) => {
        const pLabel = state.lang === 'km' ? (item.planLabelKm || item.planLabelEn) : (item.planLabelEn || item.planLabelKm);
        return `${i + 1}. ${formatOrderItemLine(item.productName, pLabel, item.qty, item.price * item.qty)}`;
      }).join('\n');
      const planNames = state.cart.map(item => (state.lang === 'km' ? (item.planLabelKm || item.planLabelEn) : (item.planLabelEn || item.planLabelKm))).filter(Boolean).join(', ');

      const draft = {
        total: Math.max(0.01, total),
        itemsSummary,
        productTitle: itemsSummary.replace(/\n/g, ' | '),
        planName: planNames,
        customerContact: contactVal,
        couponCode: state.appliedCoupon ? state.appliedCoupon.code : '',
        orderNote: noteVal,
        clearCart: true
      };

      closeCartDrawer();
      if (!qrOn) {
        checkoutViaAdminTelegram(draft);
      } else {
        openKhqrPaymentModal(draft);
      }
    }

    function setKhqrVerifyStatus(type, message) {
      const box = document.getElementById('khqr-verify-status');
      if (!box) return;
      if (!message) {
        box.classList.add('hidden');
        box.textContent = '';
        return;
      }
      const clsMap = {
        loading: 'rounded-xl border border-sky-200 bg-sky-50 text-sky-800 px-3 py-2.5 text-xs font-bold text-center leading-relaxed',
        error: 'rounded-xl border border-rose-300 bg-rose-50 text-rose-700 px-3 py-2.5 text-xs font-bold text-center leading-relaxed',
        success: 'rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-700 px-3 py-2.5 text-xs font-bold text-center leading-relaxed'
      };
      box.className = clsMap[type] || clsMap.error;
      box.textContent = message;
    }

    function resetKhqrConfirmButton() {
      const btn = document.getElementById('khqr-confirm-btn');
      if (!btn) return;
      btn.disabled = false;
      btn.classList.remove('opacity-75', 'cursor-wait');
      const label = (I18N[state.lang] && I18N[state.lang].khqrConfirmBtn) || 'ខ្ញុំបានបង់ប្រាក់រួចរាល់ (I Have Paid — Confirm)';
      btn.innerHTML = `<i data-lucide="check-circle-2" class="w-4 h-4"></i><span>${escapeHtml(label)}</span>`;
      safeCreateIcons();
    }

    function stopKhqrAutoPoll() {
      if (khqrPollInterval) {
        clearInterval(khqrPollInterval);
        khqrPollInterval = null;
      }
    }

    function startKhqrAutoPoll() {
      stopKhqrAutoPoll();
      khqrPollInterval = setInterval(() => {
        if (!activeKhqrOrder || document.getElementById('khqr-modal').classList.contains('hidden')) {
          stopKhqrAutoPoll();
          return;
        }
        verifyKhqrPaymentStatus({ manual: false });
      }, 3000);
    }

    async function openKhqrPaymentModal(orderDraft) {
      if (state.khqrConfig && state.khqrConfig.qrEnabled === false) {
        return checkoutViaAdminTelegram(orderDraft);
      }
      khqrCurrency = 'USD';
      stopKhqrAutoPoll();
      khqrVerifyInFlight = false;
      const fallbackOrderId = 'ORD-' + Math.floor(100000 + Math.random() * 900000);
      activeKhqrOrder = {
        ...orderDraft,
        baseTotal: Number(orderDraft.total || 0),
        orderId: fallbackOrderId,
        md5Usd: '',
        md5Khr: '',
        khqrUsd: '',
        khqrKhr: '',
        khqrUsdImg: '',
        khqrKhrImg: ''
      };

      setKhqrVerifyStatus('', '');
      resetKhqrConfirmButton();

      const merchantName = state.khqrConfig.merchantName || 'Tubstore';
      const accHolder = extractKhqrAccountName(state.khqrConfig.baseKhqr);
      document.getElementById('khqr-store-title').textContent = merchantName;
      document.getElementById('khqr-merchant-name').textContent = merchantName;
      const accNameEl = document.getElementById('khqr-account-name');
      if (accNameEl) accNameEl.textContent = `👤 ${accHolder} • KHQR (All Banks)`;
      document.getElementById('khqr-ref-label').textContent = `Ref: ${activeKhqrOrder.orderId}`;
      document.getElementById('khqr-product-summary').textContent = activeKhqrOrder.itemsSummary.replace(/\n/g, ' • ');
      document.getElementById('khqr-contact-input').value = activeKhqrOrder.customerContact || '';

      const modal = document.getElementById('khqr-modal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      safeCreateIcons();
      renderKhqrQrCode();

      try {
        const resp = await fetch(apiUrl('/api/orders/create'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            order_id: fallbackOrderId,
            base_amount: Number(orderDraft.total || 0),
            currency: 'USD',
            customer_contact: orderDraft.customerContact || '',
            product_name: (orderDraft.itemsSummary || '').replace(/\n/g, ' | '),
            base_khqr: state.khqrConfig.baseKhqr || BASE_ABA_STATIC_KHQR
          })
        });
        const data = await resp.json();
        if (resp.ok && data && data.ok) {
          activeKhqrOrder.orderId = data.order_id;
          activeKhqrOrder.baseTotal = Number(data.base_amount);
          activeKhqrOrder.total = Number(data.payable_amount);
          activeKhqrOrder.md5Usd = data.md5_usd || data.md5 || '';
          activeKhqrOrder.md5Khr = data.md5_khr || '';
          activeKhqrOrder.khqrUsd = data.khqr_usd || '';
          activeKhqrOrder.khqrKhr = data.khqr_khr || '';
          activeKhqrOrder.khqrUsdImg = data.khqr_usd_img || '';
          activeKhqrOrder.khqrKhrImg = data.khqr_khr_img || '';
          document.getElementById('khqr-ref-label').textContent = `Ref: ${activeKhqrOrder.orderId}`;
          setKhqrVerifyStatus('loading', '🔄 កំពុងពិនិត្យការទូទាត់ Bakong KHQR ដោយស្វ័យប្រវត្តិ (រៀងរាល់ ៣ វិនាទី)...');
          startKhqrAutoPoll();
        } else {
          setKhqrVerifyStatus('error', (data && data.error) || '⚠️ មិនអាចតភ្ជាប់ប្រព័ន្ធផ្ទៀងផ្ទាត់បានទេ');
        }
      } catch (err) {
        setKhqrVerifyStatus('error', '⚠️ ប្រព័ន្ធផ្ទៀងផ្ទាត់ធនាគារមិនដំណើរការ — សូមបើក server.py ជាមុនសិន!');
      }

      renderKhqrQrCode();
      startKhqrTimer(30 * 60);
      if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred('medium');
    }

    function renderKhqrQrCode() {
      if (!activeKhqrOrder) return;
      const totalUsd = activeKhqrOrder.total;
      const totalKhr = Math.round(totalUsd * EXCHANGE_RATE);

      if (khqrCurrency === 'USD') {
        document.getElementById('khqr-amount-display').textContent = totalUsd.toFixed(2);
        document.getElementById('khqr-currency-display').textContent = 'USD';
        document.getElementById('khqr-equiv-display').textContent = `≈ ${totalKhr.toLocaleString('en-US')} ៛`;
      } else {
        document.getElementById('khqr-amount-display').textContent = totalKhr.toLocaleString('en-US');
        document.getElementById('khqr-currency-display').textContent = 'KHR';
        document.getElementById('khqr-equiv-display').textContent = `≈ $${totalUsd.toFixed(2)} USD`;
      }

      const container = document.getElementById('khqr-qr-container');
      container.innerHTML = '';
      const serverImg = khqrCurrency === 'USD' ? activeKhqrOrder.khqrUsdImg : activeKhqrOrder.khqrKhrImg;
      const serverPayload = khqrCurrency === 'USD' ? activeKhqrOrder.khqrUsd : activeKhqrOrder.khqrKhr;
      const validServerPayload = (serverPayload && String(serverPayload).startsWith('000201')) ? serverPayload : '';
      const payload = validServerPayload || generateExactKHQRPayload(
        state.khqrConfig.baseKhqr,
        state.khqrConfig.merchantName,
        totalUsd,
        khqrCurrency
      );

      const abaBtn = document.getElementById('khqr-open-aba-btn');
      if (abaBtn && payload && String(payload).startsWith('000201')) {
        abaBtn.href = `abamobilebank://ababank.com?type=payway&qrcode=${encodeURIComponent(payload)}`;
        const amtLabel = khqrCurrency === 'USD' ? `$${totalUsd.toFixed(2)}` : `${totalKhr.toLocaleString('en-US')} ៛`;
        abaBtn.textContent = `📱 បើក ABA Mobile បង់ភ្លាម (${amtLabel} Auto Pay)`;
      }

      if (serverImg && String(serverImg).startsWith('data:image/')) {
        const img = document.createElement('img');
        img.src = serverImg;
        img.alt = 'Dynamic KHQR Code';
        img.className = 'w-[205px] h-[205px] object-contain block';
        container.appendChild(img);
        return;
      }

      if (typeof QRCode !== 'undefined') {
        // Note: qrcodejs 1.0.0 overflows at ~192-220 chars under CorrectLevel.H; cascade levels cleanly
        const levels = [
          QRCode.CorrectLevel.Q,
          QRCode.CorrectLevel.M,
          QRCode.CorrectLevel.L,
          QRCode.CorrectLevel.H
        ];
        let rendered = false;
        for (const lvl of levels) {
          container.innerHTML = '';
          try {
            new QRCode(container, {
              text: payload,
              width: 205,
              height: 205,
              colorDark: '#0F172A',
              colorLight: '#FFFFFF',
              correctLevel: lvl
            });
            rendered = true;
            break;
          } catch (err) {}
        }
        if (!rendered) {
          container.innerHTML = `<div class="text-xs text-rose-500 font-semibold p-4 text-center">Unable to render KHQR</div>`;
        }
      } else {
        container.innerHTML = `<div class="text-xs text-rose-500 font-semibold p-4 text-center">QR library offline</div>`;
      }
    }

    function toggleKhqrCurrency() {
      khqrCurrency = khqrCurrency === 'USD' ? 'KHR' : 'USD';
      renderKhqrQrCode();
      if (tg && tg.HapticFeedback) tg.HapticFeedback.selectionChanged();
    }

    function startKhqrTimer(seconds) {
      clearInterval(khqrTimerInterval);
      let left = seconds;
      const el = document.getElementById('khqr-timer');
      function tick() {
        const m = String(Math.floor(left / 60)).padStart(2, '0');
        const s = String(left % 60).padStart(2, '0');
        if (el) el.textContent = `${m}:${s}`;
        if (left <= 0) {
          clearInterval(khqrTimerInterval);
          stopKhqrAutoPoll();
          if (el) el.textContent = '00:00';
          showToast('QR Code ផុតកំណត់ សូមបង្កើតម្តងទៀត!', '⏰');
        }
        left--;
      }
      tick();
      khqrTimerInterval = setInterval(tick, 1000);
    }

    function closeKhqrModal() {
      clearInterval(khqrTimerInterval);
      stopKhqrAutoPoll();
      khqrVerifyInFlight = false;
      const modal = document.getElementById('khqr-modal');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    function downloadKhqrCardPng() {
      const qrCanvas = document.querySelector('#khqr-qr-container canvas');
      const qrImg = document.querySelector('#khqr-qr-container img');
      const readyImg = (qrImg && qrImg.complete && qrImg.naturalWidth > 0) ? qrImg : null;
      const src = (qrCanvas && qrCanvas.width > 0 ? qrCanvas : null) || readyImg || qrImg;
      if (!src) {
        showToast('មិនអាចទាញយក QR បានទេ', '⚠️');
        return;
      }

      const out = document.createElement('canvas');
      out.width = 480;
      out.height = 620;
      const ctx = out.getContext('2d');

      // White card background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, out.width, out.height);

      // Red KHQR header
      ctx.fillStyle = '#E1232E';
      ctx.fillRect(0, 0, out.width, 84);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 34px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('KHQR', out.width / 2, 54);

      // Merchant, Account Holder & Amount
      const merchant = state.khqrConfig.merchantName || 'Tubstore';
      const accHolder = extractKhqrAccountName(state.khqrConfig.baseKhqr);
      const amtText = document.getElementById('khqr-amount-display').textContent + ' ' + document.getElementById('khqr-currency-display').textContent;
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 16px Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${merchant} • ${accHolder}`, 40, 124);

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 38px Arial, sans-serif';
      ctx.fillText(amtText, 40, 174);

      // Dashed divider
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(24, 204);
      ctx.lineTo(out.width - 24, 204);
      ctx.stroke();
      ctx.setLineDash([]);

      // QR Code
      ctx.drawImage(src, 80, 232, 320, 320);

      // Center Red Emblem
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(out.width / 2, 392, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E1232E';
      ctx.beginPath();
      ctx.arc(out.width / 2, 392, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 20px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('៛', out.width / 2, 399);

      // Footer Ref
      ctx.fillStyle = '#64748B';
      ctx.font = '15px Arial, sans-serif';
      ctx.fillText(`Ref: ${activeKhqrOrder ? activeKhqrOrder.orderId : ''}`, out.width / 2, 588);

      const link = document.createElement('a');
      link.download = `KHQR-${activeKhqrOrder ? activeKhqrOrder.orderId : 'payment'}.png`;
      link.href = out.toDataURL('image/png');
      link.click();
      showToast('បានទាញយក KHQR PNG ជោគជ័យ!', '📥');
    }

    async function verifyKhqrPaymentStatus({ manual = false } = {}) {
      if (state.khqrConfig && state.khqrConfig.qrEnabled === false) {
        stopKhqrAutoPoll();
        return;
      }
      if (!activeKhqrOrder || khqrVerifyInFlight) return;
      const contactInput = document.getElementById('khqr-contact-input');
      const rawContact = contactInput ? contactInput.value.trim() : (activeKhqrOrder.customerContact || '');

      if (manual) {
        const contactCheck = validateDeliveryContact(rawContact);
        if (!contactCheck.ok) {
          if (contactInput) contactInput.focus();
          showToast(contactCheck.msg, '⚠️');
          return;
        }
      }

      const contact = rawContact || activeKhqrOrder.customerContact || 'Customer';
      const btn = document.getElementById('khqr-confirm-btn');
      if (manual && btn) {
        btn.disabled = true;
        btn.classList.add('opacity-75', 'cursor-wait');
        btn.innerHTML = `<span class="inline-block w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin"></span><span>កំពុងផ្ទៀងផ្ទាត់ជាមួយធនាគារ...</span>`;
        setKhqrVerifyStatus('loading', '⏳ កំពុងផ្ទៀងផ្ទាត់ជាមួយ Bakong Open API...');
      }

      khqrVerifyInFlight = true;
      try {
        const resp = await fetch(apiUrl('/api/orders/verify'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            order_id: activeKhqrOrder.orderId,
            currency: khqrCurrency || 'USD',
            customer_contact: contact,
            source: tgUser ? 'Telegram Mini App' : 'Web Browser',
            bot_token: (state.botConfig && state.botConfig.token) || '',
            chat_id: (state.botConfig && state.botConfig.chatId) || DEFAULT_ADMIN_CHAT_ID,
            bakong_token: (state.botConfig && state.botConfig.bakongToken) || ''
          })
        });
        const data = await resp.json();

        if (!resp.ok || !data || !data.paid) {
          const errMsg = (data && data.error) || `❌ មិនទាន់រកឃើញប្រតិបត្តិការបង់ប្រាក់ចំនួន $${Number(activeKhqrOrder.total).toFixed(2)} នៅឡើយទេ! សូមស្កេន QR បង់ប្រាក់ជាមុនសិន។`;
          if (manual || (data && (data.config_missing || data.auth_error || data.expired))) {
            if (data && (data.config_missing || data.auth_error || data.expired)) {
              stopKhqrAutoPoll();
            }
            setKhqrVerifyStatus('error', errMsg);
          }
          if (manual) {
            resetKhqrConfirmButton();
            playSfx('error');
            triggerHaptic('error');
            showToast(errMsg, '❌');
          }
          return;
        }

        stopKhqrAutoPoll();
        setKhqrVerifyStatus('success', `✅ ផ្ទៀងផ្ទាត់ Bakong ជោគជ័យ! (${data.sender_name || 'Bakong'} • $${Number(data.payable_amount || activeKhqrOrder.total).toFixed(2)})`);
        document.getElementById('customer-contact').value = contact;
        const ok = await finalizeOrderSubmission({
          total: Number(data.payable_amount || activeKhqrOrder.total),
          itemsSummary: activeKhqrOrder.itemsSummary,
          customerContact: contact,
          warrantyTag: activeKhqrOrder.warrantyTag || '',
          couponCode: activeKhqrOrder.couponCode || '',
          orderNote: activeKhqrOrder.orderNote || '',
          orderType: 'KHQR Bakong',
          orderId: activeKhqrOrder.orderId,
          txRef: data.trx_id || '',
          clearCart: activeKhqrOrder.clearCart,
          verifiedByBank: true,
          realSenderName: data.sender_name || '',
          skipClientTelegramPush: Boolean(data.telegram_sent)
        });
        resetKhqrConfirmButton();
        if (ok) closeKhqrModal();
      } catch (err) {
        if (manual) {
          const netErr = '❌ មិនអាចតភ្ជាប់ទៅប្រព័ន្ធផ្ទៀងផ្ទាត់ធនាគារ (Backend Offline)! សូមព្យាយាមម្តងទៀត។';
          setKhqrVerifyStatus('error', netErr);
          resetKhqrConfirmButton();
          playSfx('error');
          showToast(netErr, '❌');
        }
      } finally {
        khqrVerifyInFlight = false;
      }
    }

    async function confirmKhqrPayment() {
      return verifyKhqrPaymentStatus({ manual: true });
    }

    // =========================================================================
    // 14. WALLET TOP-UP MODAL (KHQR / BINANCE PAY / USDT BEP-20)
    // =========================================================================
    let walletTimerInterval = null;

    function openWalletModal() {
      if (state.khqrConfig && state.khqrConfig.qrEnabled === false) {
        showToast(
          state.lang === 'km'
            ? '🔴 មុខងារបញ្ចូលប្រាក់ត្រូវបានបិទបណ្តោះអាសន្ន (QR ត្រូវបានបិទ)!'
            : '🔴 Wallet deposit is temporarily disabled while QR is closed!',
          '🔴'
        );
        return;
      }
      updateAllBalances();
      const bEl = document.getElementById('wallet-binance-id-display');
      if (bEl) bEl.textContent = state.walletCfg.binanceId || '123456789';
      const uEl = document.getElementById('wallet-usdt-addr-display');
      if (uEl) uEl.textContent = state.walletCfg.usdtAddress || '0x71C7656EC7ab88b098defB751B7401B5f6d8976F';
      const wContactInp = document.getElementById('wallet-manual-contact');
      if (wContactInp && !wContactInp.value.trim()) {
        const saved = document.getElementById('customer-contact')?.value?.trim() || (tgUser && tgUser.username ? `@${tgUser.username}` : '');
        if (saved) wContactInp.value = saved;
      }
      if (typeof applyQrModeUI === 'function') applyQrModeUI();
      renderDepositsList();
      const modal = document.getElementById('wallet-modal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      safeCreateIcons();
      playSfx('tap');
      triggerHaptic('light');
    }

    function closeWalletModal() {
      clearInterval(walletTimerInterval);
      const modal = document.getElementById('wallet-modal');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    function switchWalletTab(tab) {
      const qrOn = !(state.khqrConfig && state.khqrConfig.qrEnabled === false);
      ['khqr', 'binance', 'usdt'].forEach(t => {
        const panel = document.getElementById(`wpanel-${t}`);
        const btn = document.getElementById(`wtab-${t}`);
        if (panel) panel.classList.toggle('hidden', t !== tab);
        if (btn) {
          const activeCls = (t === 'khqr' && !qrOn)
            ? 'p-2.5 rounded-2xl border-2 border-sky-500 bg-sky-50 text-center transition'
            : 'p-2.5 rounded-2xl border-2 border-rose-500 bg-rose-50 text-center transition';
          btn.className = t === tab
            ? activeCls
            : 'p-2.5 rounded-2xl border border-stone-200 bg-white text-center transition';
        }
      });
      playSfx('tap');
    }

    function selectWalletAmount(usd) {
      const inp = document.getElementById('wallet-custom-amount');
      if (inp) inp.value = usd;
      document.querySelectorAll('.wamt-btn').forEach(btn => {
        const val = parseFloat(btn.textContent.replace('$', ''));
        btn.className = val === usd
          ? 'wamt-btn py-2 rounded-xl border border-transparent accent-gradient text-xs font-bold text-white tabular-nums transition'
          : 'wamt-btn py-2 rounded-xl modal-pill-btn text-xs font-bold tabular-nums transition';
      });
      playSfx('tap');
    }

    function generateWalletKhqr() {
      if (state.khqrConfig && state.khqrConfig.qrEnabled === false) {
        closeWalletModal();
        showToast(
          state.lang === 'km'
            ? '🔴 មុខងារបញ្ចូលប្រាក់ QR ត្រូវបានបិទ (Catalog Mode)!'
            : '🔴 Wallet QR top-up is disabled in Catalog Mode!',
          '🔴'
        );
        return;
      }
      const amt = parseFloat(document.getElementById('wallet-custom-amount').value);
      if (isNaN(amt) || amt < 1) {
        showToast(state.lang === 'km' ? 'ចំនួនតិចបំផុត $1.00!' : 'Minimum deposit is $1.00!', '⚠️');
        return;
      }

      const box = document.getElementById('wallet-khqr-box');
      box.classList.remove('hidden');
      const qrEl = document.getElementById('wallet-qr-canvas');
      qrEl.innerHTML = '';

      const payload = generateExactKHQRPayload(
        state.khqrConfig.baseKhqr,
        state.khqrConfig.merchantName,
        amt,
        state.currency
      );
      if (typeof QRCode !== 'undefined') {
        new QRCode(qrEl, {
          text: payload,
          width: 176,
          height: 176,
          colorDark: '#0F172A',
          colorLight: '#FFFFFF',
          correctLevel: QRCode.CorrectLevel.M
        });
      }
      document.getElementById('wallet-qr-pay-label').textContent = `Pay: ${formatMoney(amt)} (${formatAltMoney(amt)})`;

      clearInterval(walletTimerInterval);
      let left = 300;
      const timerEl = document.getElementById('wallet-khqr-timer');
      const tick = () => {
        const m = String(Math.floor(left / 60)).padStart(2, '0');
        const s = String(left % 60).padStart(2, '0');
        if (timerEl) timerEl.textContent = `${m}:${s}`;
        if (left <= 0) clearInterval(walletTimerInterval);
        left--;
      };
      tick();
      walletTimerInterval = setInterval(tick, 1000);
      playSfx('tap');
    }

    function copyWalletTarget(kind) {
      const val = kind === 'binance' ? (state.walletCfg.binanceId || '123456789') : (state.walletCfg.usdtAddress || '');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(val);
      playSfx('tap');
      showToast(kind === 'binance' ? 'Copied Binance Pay ID!' : 'Copied USDT BEP-20 Address!', '📋');
    }

    async function submitWalletDeposit(method) {
      let amt = 0;
      let ref = '';
      if (method === 'KHQR') {
        amt = parseFloat(document.getElementById('wallet-custom-amount').value);
        ref = document.getElementById('wallet-khqr-ref').value.trim();
      } else if (method === 'Binance') {
        amt = parseFloat(document.getElementById('wallet-binance-amt').value);
        ref = document.getElementById('wallet-binance-ref').value.trim();
      } else {
        amt = parseFloat(document.getElementById('wallet-usdt-amt').value);
        ref = document.getElementById('wallet-usdt-ref').value.trim();
      }

      if (isNaN(amt) || amt < 1) {
        showToast(state.lang === 'km' ? 'សូមបញ្ចូលចំនួនប្រាក់យ៉ាងតិច $1.00!' : 'Please enter at least $1.00!', '⚠️');
        return;
      }
      const refCheck = validateBankRef(ref);
      if (!refCheck.ok) {
        showToast(refCheck.msg, '⚠️');
        return;
      }

      const pendingDeps = state.deposits.filter(d => d.status === 'PENDING').length;
      if (pendingDeps >= 3) {
        showToast('អ្នកមានសំណើបញ្ចូលប្រាក់រង់ចាំ 3 រួចហើយ! សូមរង់ចាំ Admin ផ្ទៀងផ្ទាត់', '🛡️');
        return;
      }

      const deposit = {
        id: 'DEP-' + Math.floor(10000 + Math.random() * 90000),
        method,
        amount: amt,
        ref,
        status: 'PENDING',
        date: new Date().toLocaleTimeString('en-GB', { hour12: true, timeZone: 'Asia/Phnom_Penh' })
      };
      state.deposits.unshift(deposit);
      if (state.deposits.length > 20) state.deposits.pop();
      saveUserState();

      addAuditLog('DEPOSIT_PENDING', `${method} $${amt.toFixed(2)} (Ref: ${ref}) awaiting admin check`);
      updateAllBalances();
      renderDepositsList();
      renderCartItems();
      playSfx('tap');
      triggerHaptic('light');

      if (method === 'KHQR') document.getElementById('wallet-khqr-ref').value = '';
      if (method === 'Binance') document.getElementById('wallet-binance-ref').value = '';
      if (method === 'USDT') document.getElementById('wallet-usdt-ref').value = '';

      const depBuyer = getBuyerTelegramInfo();
      const depSafety = checkOrderSafetySignals({ total: amt, txRef: ref, orderType: method });
      if (ref) {
        let usedRefs = [];
        try { usedRefs = JSON.parse(localStorage.getItem('nexus_used_txrefs') || '[]'); } catch (e) {}
        const refUpper = ref.toUpperCase();
        if (!usedRefs.includes(refUpper)) {
          usedRefs.unshift(refUpper);
          localStorage.setItem('nexus_used_txrefs', JSON.stringify(usedRefs.slice(0, 100)));
        }
      }
      const depReplyMarkup = depBuyer.contactUrl
        ? { inline_keyboard: [[{ text: `💬 ទាក់ទងអ្នកបញ្ចូលប្រាក់ (${depBuyer.username || depBuyer.displayName})`, url: depBuyer.contactUrl }]] }
        : null;
      await sendTelegramAdminAlert(
        `💰 <b>NEW WALLET DEPOSIT REQUEST (${escapeHtml(method)})</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🆔 <b>Deposit ID:</b> <code>${escapeHtml(deposit.id)}</code>\n` +
        `⏳ <b>Status:</b> PENDING VERIFICATION\n` +
        `✈️ <b>Buyer TG:</b> ${depBuyer.nameHtml} (<code>${escapeHtml(depBuyer.handleText)}</code>)\n` +
        `💵 <b>Amount:</b> <b>$${amt.toFixed(2)}</b>\n` +
        `🧾 <b>Tx Ref:</b> <code>${escapeHtml(ref)}</code>\n` +
        `🛡️ <b>Safety Check:</b> ${escapeHtml(depSafety.label)}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `⚠️ <i>សូមពិនិត្យទឹកប្រាក់ចូលកុង មុនចូល Admin Panel ដើម្បីចុច Approve បញ្ចូលសមតុល្យ!</i>`,
        deposit,
        depReplyMarkup
      );

      showToast(state.lang === 'km' ? `⏳ បានផ្ញើសំណើបញ្ចូលប្រាក់ $${amt.toFixed(2)} ទៅ Admin ផ្ទៀងផ្ទាត់!` : `⏳ Deposit $${amt.toFixed(2)} submitted for Admin verification!`, '⏳');
    }

    function renderDepositsList() {
      const el = document.getElementById('wallet-deposits-list');
      if (!el) return;
      if (state.deposits.length === 0) {
        el.innerHTML = `<div class="text-center py-3 text-stone-400">${state.lang === 'km' ? 'មិនទាន់មានប្រវត្តិបញ្ចូលប្រាក់ទេ' : 'No deposits yet'}</div>`;
        return;
      }
      el.innerHTML = state.deposits.map(d => {
        const st = d.status || 'APPROVED';
        const badgeCls = st === 'APPROVED' ? 'text-emerald-600' : (st === 'REJECTED' ? 'text-rose-500' : 'text-amber-600');
        const stLabel = st === 'APPROVED' ? '✅' : (st === 'REJECTED' ? '❌' : '⏳');
        return `
          <div class="p-3 rounded-xl modal-inner-card flex items-center justify-between gap-2">
            <div class="min-w-0">
              <span class="font-semibold text-stone-800">${escapeHtml(d.method)}</span>
              <span class="text-stone-400 font-mono text-[10px] ml-1">${escapeHtml(d.ref)}</span>
            </div>
            <span class="font-bold ${badgeCls} shrink-0 tabular-nums">${stLabel} +${formatMoney(d.amount)}</span>
          </div>
        `;
      }).join('');
    }

    // =========================================================================
    // 15. CUSTOMER SUPPORT 24/7 & ACCOUNT VIEW
    // =========================================================================
    function syncSupportLinks() {
      const handle = (state.walletCfg.supportHandle || '@RomThanun').replace(/^@/, '');
      const chHandle = (state.walletCfg.channelHandle || '@RomThanun').replace(/^@/, '');
      const tgLink = document.getElementById('support-tg-link');
      if (tgLink) tgLink.href = `https://t.me/${handle}`;
      const floatAdminBtn = document.getElementById('floating-admin-contact-btn');
      if (floatAdminBtn) floatAdminBtn.href = `https://t.me/${handle}`;
      const chLink = document.getElementById('support-channel-link');
      if (chLink) chLink.href = `https://t.me/${chHandle}`;
      const lbl = document.getElementById('support-handle-label');
      if (lbl) lbl.textContent = `@${handle}`;
    }

    function openSupportModal() {
      syncSupportLinks();
      const modal = document.getElementById('support-modal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      safeCreateIcons();
      playSfx('tap');
    }

    function closeSupportModal() {
      const modal = document.getElementById('support-modal');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    function copySupportHandle() {
      const handle = '@' + (state.walletCfg.supportHandle || '@RomThanun').replace(/^@/, '');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(handle);
      showToast(`Copied ${handle}`, '📋');
    }

    function copyStoreId() {
      const el = document.getElementById('acc-store-id');
      const txt = el ? el.textContent.replace('ID: ', '').trim() : 'TB-8088';
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt);
      showToast(`Copied Store ID: ${txt}`, '📋');
    }

    function renderAccountView() {
      const name = tgUser
        ? (tgUser.first_name + (tgUser.last_name ? ' ' + tgUser.last_name : ''))
        : 'Tubstore Customer';
      const handle = tgUser && tgUser.username ? `@${tgUser.username}` : '@guest_user';
      const storeId = tgUser && tgUser.id ? `TB-${String(tgUser.id).slice(-6)}` : 'TB-808842';

      const nameEl = document.getElementById('acc-display-name');
      if (nameEl) nameEl.textContent = name;
      const avatarEl = document.getElementById('acc-avatar-letter');
      if (avatarEl) avatarEl.textContent = name.charAt(0).toUpperCase();
      const handleEl = document.getElementById('acc-handle');
      if (handleEl) handleEl.textContent = handle;
      const sidEl = document.getElementById('acc-store-id');
      if (sidEl) sidEl.textContent = `ID: ${storeId}`;

      const totalSpent = state.orders.reduce((s, o) => s + parseFloat(o.totalUsd || 0), 0);
      const oEl = document.getElementById('acc-stat-orders');
      if (oEl) oEl.textContent = state.orders.length;
      const sEl = document.getElementById('acc-stat-spent');
      if (sEl) sEl.textContent = formatMoney(totalSpent);
      const pEl = document.getElementById('acc-stat-points');
      if (pEl) pEl.textContent = state.points;
      const cEl = document.getElementById('acc-stat-coupons');
      if (cEl) cEl.textContent = state.coupons.length;
      const stEl = document.getElementById('acc-streak-days');
      if (stEl) stEl.textContent = state.streakDays;

      const chkBtn = document.getElementById('acc-checkin-btn');
      if (chkBtn) {
        if (state.checkedInToday) {
          chkBtn.textContent = '✓ Claimed';
          chkBtn.className = 'px-3.5 py-1.5 rounded-xl modal-pill-btn opacity-65 text-xs font-semibold shrink-0 cursor-default';
        } else {
          chkBtn.textContent = 'Claim +30';
          chkBtn.className = 'px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shrink-0 transition';
        }
      }
      updateAllBalances();
      updatePreferencesUI();
    }

    function copyCodeSnippet() {
      const text = document.getElementById('bot-code-snippet').textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast('Copied Python backend code!', '📋');
    }

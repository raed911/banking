// VAYRO Menu · the public table menu (/m/<slug>?t=<table>). Plain script on purpose: it loads fast on any phone.
// The page embeds the menu (#menu-data); orders, calls and order status go through /api/menu/*, where the server
// rate-limits and the database prices every order itself. Only the guest's choices travel ("size:l", "extras:burrata").
(function () {
  const post = async (url, body) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) { const e = new Error(j.error || 'error'); e.code = j.error; throw e; }
    return j;
  };
  window.API = {
    placeOrder: (slug, table, items, notes, lang) => post('/api/menu/order', { slug, table, items, notes: notes || null, lang }),
    async orderStatus(id) {
      const r = await fetch(`/api/menu/order/${encodeURIComponent(id)}`, { cache: 'no-store' });
      if (!r.ok) throw new Error('status');
      return r.json();
    },
    callStaff: (slug, table, kind) => post('/api/menu/call', { slug, table, kind }),
    // orders from home: the server prices the dishes and the delivery itself
    quote: (slug, lat, lng) => post('/api/menu/quote', { slug, lat, lng }),
    placeOnline: (body) => post('/api/menu/online-order', body),
  };
})();

// UI text and menu sections (the dishes come from the page, see #menu-data).
window.CATEGORIES = [
  { id: 'starters', ar: 'المقبلات', fr: 'Entrées', en: 'Starters' },
  { id: 'mains', ar: 'الأطباق الرئيسية', fr: 'Plats', en: 'Mains' },
  { id: 'desserts', ar: 'الحلويات', fr: 'Desserts', en: 'Desserts' },
  { id: 'drinks', ar: 'المشروبات', fr: 'Boissons', en: 'Drinks' },
];

window.I18N = {
  ar: {
    dir: 'rtl', welcome: 'أهلاً بكم', signature: 'توصية الشيف', details: 'التفاصيل', seeOnTable: 'شاهده على طاولتك',
    add: 'أضف', addToOrder: 'أضف إلى الطلب', added: 'أُضيف إلى طلبك', table: 'طاولة', yourOrder: 'طلبك', viewOrder: 'عرض الطلب',
    total: 'المجموع', send: 'أرسل الطلب', sending: 'جارٍ الإرسال…', empty: 'لم تختر أي طبق بعد', notes: 'ملاحظة للمطبخ (اختياري)',
    sentTitle: 'وصل طلبك', sentSub: 'سيأتي النادل ليؤكده معك', orderNo: 'رقم الطلب', eta: 'الوقت المتوقع', minutes: 'دقيقة',
    back: 'العودة إلى القائمة', kcal: 'سعرة', spicy: ['', 'حار قليلاً', 'حار'], allergens: 'مسببات الحساسية',
    required: 'إجباري', optional: 'اختياري', upTo: 'حتى {n}', maxReached: 'الحد الأقصى {n}', choose: 'اختر',
    pairsWith: 'يُطلب عادةً معه', completeMeal: 'أكمل وجبتك', arHint: 'وجّه الكاميرا نحو الطاولة وحرّك الهاتف ببطء',
    dragHint: 'اسحب لتدوير الطبق', realSize: 'بالحجم الحقيقي', noAr: 'الواقع المعزز غير متاح على هذا الجهاز، لكن يمكنك تدوير الطبق 360°',
    service: 'الخدمة', serviceTitle: 'كيف نخدمك؟', callWaiter: 'استدعاء النادل', callWaiterSub: 'يصل إلى طاولتك خلال لحظات',
    bill: 'طلب الحساب', billSub: 'نحضر لك الفاتورة', waiterCalled: 'النادل في الطريق إليك', billCalled: 'الفاتورة في الطريق إليك',
    orderLabel: 'طلب', step_new: 'استلمنا طلبك', step_confirmed: 'أكّده النادل', step_preparing: 'قيد التحضير', step_served: 'على طاولتك',
    st_paid: 'تم الدفع، شكراً لزيارتكم', st_cancelled: 'أُلغي الطلب', errorTry: 'حدث خطأ، حاول مرة أخرى',
    scanQr: 'امسح رمز QR على طاولتك لتتمكن من الطلب', notFound: 'لم نجد هذا المطعم', loadingMenu: 'جارٍ تحضير القائمة…',
    currency: 'الأسعار بالدينار التونسي', qty: 'الكمية', menu: 'القائمة',
    gluten: 'غلوتين', egg: 'بيض', fish: 'سمك', sesame: 'سمسم', nuts: 'مكسرات', milk: 'حليب', shellfish: 'قشريات', soy: 'صويا', peanuts: 'فول سوداني',
    noDishes: 'القائمة قيد التحضير', credits: 'مصادر النماذج ثلاثية الأبعاد',
    err: { too_many: 'طلبات كثيرة من هذه الطاولة، انتظر قليلاً', ordering_closed: 'الطلب من الطاولة غير متاح الآن، اطلب من النادل', dish_unavailable: 'أحد الأطباق لم يعد متوفرًا', invalid_table: 'امسح رمز QR على طاولتك من جديد', rate_limited: 'طلبات كثيرة، انتظر قليلاً' },
    designs: { noir: 'فاخر', trattoria: 'بيتزا', omakase: 'سوشي', blanc: 'أبيض' },
    onlineTitle: 'اطلب من الدار', onlineOrder: 'طلب أونلاين', pickup: 'نستلمها من المطعم', delivery: 'توصيل للدار', checkout: 'إتمام الطلب', continue: 'متابعة',
    yourName: 'الاسم', yourPhone: 'رقم الهاتف', phoneHint: 'المطعم يتصل بك إذا لزم الأمر', whereDeliver: 'وين نوصلولك؟',
    tapMap: 'المس الخريطة أو اسحب العلامة لباب الدار', useLocation: 'موقعي', locating: 'جارٍ تحديد موقعك…', address: 'العنوان (النهج، العمارة)',
    addressNotes: 'الطابق، الباب، علامة قريبة (اختياري)', subtotal: 'الأكلة', deliveryFee: 'التوصيل', placePin: 'حدّد موقعك على الخريطة', km: 'كم',
    pickupAt: 'تستلم طلبك من {name}', confirm: 'تأكيد الطلب', cashDelivery: 'الدفع نقداً عند التوصيل', cashPickup: 'الدفع نقداً عند الاستلام',
    minOrder: 'أقل طلب: {n}', onlineClosed: 'الطلب أونلاين غير متاح حالياً', trackMine: 'تابع طلبك', mapError: 'الخريطة لم تُحمّل، تحقق من الإنترنت',
    err2: { out_of_zone: 'هذا العنوان خارج منطقة التوصيل', location_required: 'حدّد موقعك على الخريطة', min_order: 'الطلب أقل من الحد الأدنى',
      too_many_phone: 'عندك طلبات جارية، تابعها قبل طلب جديد', online_closed: 'الطلب أونلاين غير متاح حالياً', delivery_closed: 'التوصيل غير متاح حالياً',
      pickup_closed: 'الاستلام من المطعم غير متاح حالياً', invalid_phone: 'رقم الهاتف غير صحيح', name_required: 'اكتب اسمك', locate_failed: 'ما لقيناش موقعك، حدّده على الخريطة' },
  },
  fr: {
    dir: 'ltr', welcome: 'Bienvenue', signature: 'Signature du chef', details: 'Détails', seeOnTable: 'Voir sur ma table',
    add: 'Ajouter', addToOrder: 'Ajouter', added: 'Ajouté à votre commande', table: 'Table', yourOrder: 'Votre commande', viewOrder: 'Voir la commande',
    total: 'Total', send: 'Envoyer la commande', sending: 'Envoi…', empty: 'Aucun plat pour l’instant', notes: 'Note pour la cuisine (facultatif)',
    sentTitle: 'Commande reçue', sentSub: 'Un serveur vient la confirmer avec vous', orderNo: 'Commande', eta: 'Temps estimé', minutes: 'min',
    back: 'Retour au menu', kcal: 'kcal', spicy: ['', 'Légèrement épicé', 'Épicé'], allergens: 'Allergènes',
    required: 'Obligatoire', optional: 'Facultatif', upTo: 'jusqu’à {n}', maxReached: '{n} maximum', choose: 'Choisissez',
    pairsWith: 'Souvent commandé avec', completeMeal: 'Complétez votre repas', arHint: 'Visez la table et bougez doucement le téléphone',
    dragHint: 'Glissez pour faire tourner', realSize: 'Taille réelle', noAr: 'La réalité augmentée n’est pas disponible ici, mais vous pouvez tourner le plat à 360°',
    service: 'Service', serviceTitle: 'Que pouvons-nous faire ?', callWaiter: 'Appeler le serveur', callWaiterSub: 'Il arrive à votre table',
    bill: 'Demander l’addition', billSub: 'Nous vous l’apportons', waiterCalled: 'Le serveur arrive', billCalled: 'L’addition arrive',
    orderLabel: 'Commande', step_new: 'Commande reçue', step_confirmed: 'Confirmée', step_preparing: 'En préparation', step_served: 'Servie',
    st_paid: 'Réglée. Merci de votre visite', st_cancelled: 'Commande annulée', errorTry: 'Une erreur est survenue, réessayez',
    scanQr: 'Scannez le QR de votre table pour commander', notFound: 'Restaurant introuvable', loadingMenu: 'Préparation du menu…',
    currency: 'Prix en dinars tunisiens', qty: 'Quantité', menu: 'Menu',
    gluten: 'Gluten', egg: 'Œuf', fish: 'Poisson', sesame: 'Sésame', nuts: 'Fruits à coque', milk: 'Lait', shellfish: 'Crustacés', soy: 'Soja', peanuts: 'Arachides',
    noDishes: 'Le menu est en préparation', credits: 'Crédits 3D',
    err: { too_many: 'Beaucoup de commandes depuis cette table, patientez un instant', ordering_closed: 'La commande à table n’est pas disponible, demandez au serveur', dish_unavailable: 'Un plat n’est plus disponible', invalid_table: 'Scannez à nouveau le QR de votre table', rate_limited: 'Trop de demandes, patientez un instant' },
    designs: { noir: 'Luxe', trattoria: 'Pizza', omakase: 'Sushi', blanc: 'Blanc' },
    onlineTitle: 'Commande en ligne', onlineOrder: 'Commande en ligne', pickup: 'À emporter', delivery: 'Livraison', checkout: 'Finaliser la commande', continue: 'Continuer',
    yourName: 'Votre nom', yourPhone: 'Votre téléphone', phoneHint: 'Le restaurant vous appelle si besoin', whereDeliver: 'Où livrer ?',
    tapMap: 'Touchez la carte ou glissez le repère jusqu’à votre porte', useLocation: 'Ma position', locating: 'Localisation…', address: 'Adresse (rue, immeuble)',
    addressNotes: 'Étage, porte, repère (facultatif)', subtotal: 'Sous-total', deliveryFee: 'Livraison', placePin: 'Placez votre position sur la carte', km: 'km',
    pickupAt: 'À récupérer chez {name}', confirm: 'Confirmer la commande', cashDelivery: 'Paiement en espèces à la livraison', cashPickup: 'Paiement en espèces au retrait',
    minOrder: 'Commande minimum : {n}', onlineClosed: 'La commande en ligne n’est pas disponible pour le moment', trackMine: 'Suivre ma commande', mapError: 'La carte ne s’affiche pas, vérifiez votre connexion',
    err2: { out_of_zone: 'Cette adresse est hors de la zone de livraison', location_required: 'Placez votre position sur la carte', min_order: 'Le minimum de commande n’est pas atteint',
      too_many_phone: 'Vous avez déjà des commandes en cours', online_closed: 'La commande en ligne n’est pas disponible pour le moment', delivery_closed: 'La livraison n’est pas disponible pour le moment',
      pickup_closed: 'La vente à emporter n’est pas disponible pour le moment', invalid_phone: 'Numéro de téléphone invalide', name_required: 'Indiquez votre nom', locate_failed: 'Position introuvable : placez-la sur la carte' },
  },
  en: {
    dir: 'ltr', welcome: 'Welcome', signature: 'Chef’s signature', details: 'Details', seeOnTable: 'See it on my table',
    add: 'Add', addToOrder: 'Add to order', added: 'Added to your order', table: 'Table', yourOrder: 'Your order', viewOrder: 'View order',
    total: 'Total', send: 'Send order', sending: 'Sending…', empty: 'No dishes yet', notes: 'Note for the kitchen (optional)',
    sentTitle: 'Order received', sentSub: 'A waiter is coming to confirm it with you', orderNo: 'Order', eta: 'Estimated time', minutes: 'min',
    back: 'Back to the menu', kcal: 'kcal', spicy: ['', 'Mildly spicy', 'Spicy'], allergens: 'Allergens',
    required: 'Required', optional: 'Optional', upTo: 'up to {n}', maxReached: 'Up to {n}', choose: 'Choose',
    pairsWith: 'Often ordered with', completeMeal: 'Complete your meal', arHint: 'Point at the table and move the phone slowly',
    dragHint: 'Drag to spin the dish', realSize: 'Real size', noAr: 'AR isn’t available on this device, but you can spin the dish 360°',
    service: 'Service', serviceTitle: 'How can we help?', callWaiter: 'Call the waiter', callWaiterSub: 'They’ll be at your table shortly',
    bill: 'Ask for the bill', billSub: 'We’ll bring it to you', waiterCalled: 'A waiter is on the way', billCalled: 'Your bill is on the way',
    orderLabel: 'Order', step_new: 'Received', step_confirmed: 'Confirmed', step_preparing: 'Being prepared', step_served: 'Served',
    st_paid: 'Paid. Thank you for visiting', st_cancelled: 'Order cancelled', errorTry: 'Something went wrong, try again',
    scanQr: 'Scan the QR code on your table to order', notFound: 'Restaurant not found', loadingMenu: 'Preparing the menu…',
    currency: 'Prices in Tunisian dinars', qty: 'Quantity', menu: 'Menu',
    gluten: 'Gluten', egg: 'Egg', fish: 'Fish', sesame: 'Sesame', nuts: 'Nuts', milk: 'Milk', shellfish: 'Shellfish', soy: 'Soy', peanuts: 'Peanuts',
    noDishes: 'The menu is being prepared', credits: '3D credits',
    err: { too_many: 'Many orders from this table, please wait a moment', ordering_closed: 'Ordering from the table is not available, please ask the waiter', dish_unavailable: 'A dish is no longer available', invalid_table: 'Scan your table’s QR code again', rate_limited: 'Too many requests, please wait a moment' },
    designs: { noir: 'Luxe', trattoria: 'Pizza', omakase: 'Sushi', blanc: 'Blanc' },
    onlineTitle: 'Order online', onlineOrder: 'Online order', pickup: 'Pickup', delivery: 'Delivery', checkout: 'Checkout', continue: 'Continue',
    yourName: 'Your name', yourPhone: 'Your phone', phoneHint: 'The restaurant calls you if needed', whereDeliver: 'Where should we deliver?',
    tapMap: 'Tap the map or drag the pin to your door', useLocation: 'My location', locating: 'Locating…', address: 'Address (street, building)',
    addressNotes: 'Floor, door, landmark (optional)', subtotal: 'Subtotal', deliveryFee: 'Delivery', placePin: 'Place your location on the map', km: 'km',
    pickupAt: 'Pick up at {name}', confirm: 'Confirm order', cashDelivery: 'Cash on delivery', cashPickup: 'Pay cash at pickup',
    minOrder: 'Minimum order: {n}', onlineClosed: 'Online ordering is not available right now', trackMine: 'Track my order', mapError: 'The map did not load, check your connection',
    err2: { out_of_zone: 'This address is outside the delivery area', location_required: 'Place your location on the map', min_order: 'The minimum order is not reached',
      too_many_phone: 'You already have orders in progress', online_closed: 'Online ordering is not available right now', delivery_closed: 'Delivery is not available right now',
      pickup_closed: 'Pickup is not available right now', invalid_phone: 'Invalid phone number', name_required: 'Enter your name', locate_failed: 'Location not found: place it on the map' },
  },
};

(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const DATA = JSON.parse(document.getElementById('menu-data').textContent);
  const params = new URLSearchParams(location.search);
  const slug = DATA.slug;
  const tableNo = parseInt(params.get('t') || params.get('table'), 10);
  // orders and calls only from a table that exists, while the business takes orders
  const ONLINE_MODE = DATA.mode === 'online', O = DATA.online || {};
  const hasTable = !ONLINE_MODE && !!DATA.ordering && Number.isInteger(tableNo) && DATA.tables.includes(tableNo);
  // from home (the link in the restaurant's bio): pickup or delivery, when the restaurant takes online orders
  const online = ONLINE_MODE && !!O.enabled;
  const canOrder = hasTable || online;
  const CART_KEY = `vm:cart2:${slug}${ONLINE_MODE ? ':online' : ''}`, ORDERS_KEY = `vm:orders:${slug}:${tableNo}`, ONLINE_KEY = `vm:online:${slug}`;
  const read = (k, d) => { try { return JSON.parse(sessionStorage.getItem(k)) || d; } catch { return d; } };
  const keep = (store, k, v) => { try { window[store].setItem(k, v); } catch { /* private mode: nothing kept */ } };
  const recall = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  let cart = read(CART_KEY, {}); // one line per dish + chosen options: {"pizza|extras:burrata,size:l": {id, opts, qty}}
  let myOrders = read(ORDERS_KEY, []); // [{id, number, status, eta}]
  let R = null, DISHES = [], CATS = [], current = null, qty = 1, curOpts = [], sig = 0, sigs = [], notesDraft = '', trackedId = null, demoOpen = false;

  // language: link > last choice > phone language > Arabic
  function detectLang() {
    const langs = (navigator.languages || [navigator.language || '']).map((l) => String(l).slice(0, 2).toLowerCase());
    if (langs.includes('ar')) return 'ar';
    return langs.find((l) => window.I18N[l]) || 'ar';
  }
  let lang = params.get('lang') || recall('vm:lang') || detectLang();
  if (!window.I18N[lang]) lang = 'ar';

  const T = () => window.I18N[lang];
  const L = (o) => (o && (o[lang] || o.ar || o.fr || o.en)) || '';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (n) => `<svg class="i"><use href="#i-${n}"/></svg>`;
  const dish = (id) => DISHES.find((d) => d.id === id);
  // server data -> the shape the menu UI uses (prices in millimes)
  const toDish = (r) => ({
    id: r.key, cat: r.category, price: Number(r.price), kcal: r.kcal, spicy: r.spicy, mins: r.prep_minutes,
    popular: r.popular, allergens: r.allergens || [], name: r.name || {}, desc: r.description || {},
    model: r.model_url, iosModel: r.ios_model_url, image: r.image_url, options: Array.isArray(r.options) ? r.options : [],
  });
  const toRestaurant = (x) => ({
    slug: x.slug, name: x.name, tagline: x.tagline || {}, theme: x.theme,
    currency: x.currency === 'TND' ? { ar: 'د.ت', fr: 'DT', en: 'TND' } : { ar: x.currency, fr: x.currency, en: x.currency },
  });
  const fmt = (n) => String(+(Number(n) / 1000).toFixed(3)); // millimes; menus without a currency sign lead guests to spend more; the total shows it
  const saveCart = () => keep('sessionStorage', CART_KEY, JSON.stringify(cart));

  // ---------- options: sizes, extras, doneness... (an option is "groupId:choiceId") ----------
  const groupsOf = (d) => (d && Array.isArray(d.options) ? d.options : []).filter((g) => g && g.id && Array.isArray(g.choices) && g.choices.length);
  const gMin = (g) => Math.max(0, +g.min || 0);
  const gMax = (g) => Math.max(1, +g.max || 1);
  const optKey = (g, c) => `${g.id}:${c.id}`;
  const lineSig = (id, opts) => `${id}|${[...opts].sort().join(',')}`;
  function defaultOpts(d) { // required groups start on their default choice, like the restaurant would serve it
    const out = [];
    groupsOf(d).forEach((g) => {
      g.choices.map((c, i) => ({ c, i })).sort((a, b) => (!!b.c.default - !!a.c.default) || a.i - b.i)
        .slice(0, gMin(g)).forEach(({ c }) => out.push(optKey(g, c)));
    });
    return out;
  }
  const picked = (d, opts) => groupsOf(d).flatMap((g) => g.choices.filter((c) => opts.includes(optKey(g, c))).map((c) => ({ g, c })));
  const unitPrice = (d, opts) => Math.max(0, d.price + picked(d, opts).reduce((s, x) => s + (Number(x.c.price) || 0), 0));
  const optLabel = (d, opts) => picked(d, opts).map((x) => L(x.c.name)).join(' · ');
  const lines = () => Object.entries(cart).filter(([, l]) => l && l.qty > 0 && dish(l.id)).map(([key, l]) => ({ key, ...l, opts: Array.isArray(l.opts) ? l.opts : [], d: dish(l.id) }));
  const shownPrice = (d) => unitPrice(d, defaultOpts(d)); // the price of the dish as it comes by default
  const saveOrders = () => keep('sessionStorage', ORDERS_KEY, JSON.stringify(myOrders));
  const isLive = (o) => !['paid', 'cancelled'].includes(o.status);
  const STEPS = ['new', 'confirmed', 'preparing', 'served'];
  const haptic = (p) => navigator.vibrate && navigator.vibrate(p);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // what the server answered, in the guest's words
  const errText = (e) => { const t = T(); return (e && e.code && ((t.err && t.err[e.code]) || (t.err2 && t.err2[e.code]))) || t.errorTry; };
  // what this phone ordered online here (kept so the customer finds the tracking page again)
  const onlineOrders = () => { try { return (JSON.parse(localStorage.getItem(ONLINE_KEY)) || []).filter((o) => Date.now() - o.at < 86400000); } catch { return []; } };
  const closedNote = () => (canOrder ? '' : ONLINE_MODE ? `<p class="scan-note">${T().onlineClosed}</p>` : DATA.ordering ? `<p class="scan-note">${T().scanQr}</p>` : '');

  function toast(msg, ic = 'check') {
    const t = $('#toast');
    t.innerHTML = `${icon(ic)}<span></span>`; t.lastChild.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2000);
  }

  // ---------- render ----------
  function renderChrome() {
    const t = T();
    document.documentElement.lang = lang; document.documentElement.dir = t.dir;
    document.title = `${L(R.name)} · ${t.menu}`;
    $('#welcome').textContent = t.welcome;
    $('#rName').textContent = L(R.name);
    fitNameSoon();
    $('#rTag').textContent = L(R.tagline);
    $('#tablePill').textContent = hasTable ? `${t.table} ${tableNo}` : online ? t.onlineTitle : '';
    $$('[data-action="service"]').forEach((b) => { b.hidden = !hasTable; b.setAttribute('aria-label', t.service); });
    $$('#langs button').forEach((b) => b.classList.toggle('on', b.dataset.l === lang));
    $('#currencyNote').textContent = R.currency.fr === 'DT' ? t.currency : '';
    $('#creditsLink').textContent = t.credits;
    $('#heroAr span').textContent = t.seeOnTable;
    $('#arBtn span').textContent = t.seeOnTable;
    $('#arHint').textContent = t.arHint;
    $('#sigLabel').textContent = t.signature;
    $('#sigOpen').textContent = t.details;
    $('#sizeTag').textContent = t.realSize;
    $('#dragHint').textContent = t.dragHint;
  }

  // the restaurant's name on one line, as large as it fits; very long names wrap instead
  function fitName() {
    const h = $('#rName');
    h.classList.remove('wrap'); h.style.fontSize = '';
    const max = parseFloat(getComputedStyle(h).fontSize), need = h.scrollWidth, room = h.clientWidth;
    if (need <= room || !need) return;
    const size = Math.floor((max * room) / need);
    if (size < 30) h.classList.add('wrap'); else h.style.fontSize = `${size}px`;
  }
  function fitNameSoon() {
    fitName();
    Promise.race([window.VMTheme.fontsReady(), sleep(1500)]).then(() => (document.fonts ? document.fonts.ready : null)).then(fitName);
  }
  window.addEventListener('resize', () => { clearTimeout(fitName._t); fitName._t = setTimeout(fitName, 150); });

  // attributes rather than properties, so this also works before <model-viewer> has finished loading
  function setModel(mv, d) {
    if (!d.model) { mv.removeAttribute('src'); mv.setAttribute('poster', d.image || ''); mv.dataset.key = ''; return; }
    if (mv.dataset.key === d.id) return;
    const swapping = !!mv.dataset.key && mv.loaded;
    mv.dataset.key = d.id;
    mv.setAttribute('poster', d.image || '');
    if (swapping && mv.showPoster) { mv.showPoster(); mv.addEventListener('load', () => mv.dismissPoster(), { once: true }); }
    if (d.iosModel) mv.setAttribute('ios-src', d.iosModel); else mv.removeAttribute('ios-src');
    mv.setAttribute('src', d.model);
    mv.setAttribute('alt', L(d.name));
  }

  function renderShowroom() {
    sigs = DISHES.filter((d) => d.popular && d.model);
    if (sigs.length < 2) sigs = sigs.concat(DISHES.filter((d) => d.model && !sigs.includes(d)));
    sigs = sigs.slice(0, 4);
    $('#showroom').hidden = !sigs.length;
    if (!sigs.length) return;
    sig = Math.min(sig, sigs.length - 1);
    const d = sigs[sig];
    setModel($('#heroMv'), d);
    $('#sigName').textContent = L(d.name);
    $('#sigDesc').textContent = L(d.desc);
    $('#sigPrice').textContent = fmt(shownPrice(d));
    $('#sigOpen').dataset.open = d.id;
    $('#sigThumbs').innerHTML = sigs.length > 1 ? sigs.map((s, i) =>
      `<button class="${i === sig ? 'on' : ''}" data-sig="${i}" aria-label="${esc(L(s.name))}"><img src="${esc(s.image)}" alt="" /></button>`).join('') : '';
  }

  const tags = (d) => {
    const t = T(), out = [];
    if (d.popular) out.push(`<span class="tag sig">${icon('star')}${t.signature}</span>`);
    if (d.spicy > 0) out.push(`<span class="tag hot">${icon('flame')}${t.spicy[d.spicy]}</span>`);
    return out.length ? `<div class="tags">${out.join('')}</div>` : '';
  };
  const addBtn = (d) => (canOrder ? `<button class="add" data-add="${esc(d.id)}" aria-label="${T().add}">${icon('plus')}</button>` : '');

  const card = (d) => `
    <article class="dish rv" data-open="${esc(d.id)}">
      <div class="media">${d.image ? `<img src="${esc(d.image)}" alt="" loading="lazy" decoding="async" />` : ''}${d.model ? `<span class="badge3d">${icon('cube')}3D</span>` : ''}</div>
      <div class="info">
        ${tags(d)}
        <h3>${esc(L(d.name))}</h3>
        <p>${esc(L(d.desc))}</p>
        <div class="row"><span class="price">${fmt(shownPrice(d))}</span>${addBtn(d)}</div>
      </div>
    </article>`;

  const pairCard = (d) => `
    <div class="pair" data-open="${esc(d.id)}">
      ${d.image ? `<img src="${esc(d.image)}" alt="" loading="lazy" decoding="async" />` : ''}
      <b>${esc(L(d.name))}</b><span class="price">${fmt(shownPrice(d))}</span>${addBtn(d)}
    </div>`;

  function renderTabs() {
    $('#tabsRow').innerHTML = CATS.map((c, i) => `<button data-jump="${c.id}" class="${i === 0 ? 'on' : ''}">${c[lang]}</button>`).join('');
  }

  function renderMenu() {
    $('#menu').innerHTML = closedNote() + CATS.map((c) => {
      const items = DISHES.filter((d) => d.cat === c.id);
      return `<section class="sec" id="sec-${c.id}" data-cat="${c.id}">
        <div class="sec-head"><h2>${c[lang]}</h2></div>
        <div class="list">${items.map(card).join('')}</div>
      </section>`;
    }).join('');
    watchSections(); watchReveal();
  }

  function renderCartBar() {
    const t = T(), ls = lines();
    const n = ls.reduce((a, l) => a + l.qty, 0);
    const total = ls.reduce((s, l) => s + unitPrice(l.d, l.opts) * l.qty, 0);
    $('#cCount').textContent = n;
    $('#cLabel').textContent = t.viewOrder;
    $('#cTotal').textContent = fmt(total);
    const show = n > 0 && canOrder;
    $('#cartbar').classList.toggle('show', show);
    $('#track').classList.toggle('up', show);
  }

  function renderTrack() {
    const t = T();
    if (ONLINE_MODE) {
      const last = onlineOrders().at(-1);
      $('#track').hidden = !last;
      if (!last) return;
      $('#track').innerHTML = `<span class="dot"></span><span></span>`;
      $('#track').lastChild.textContent = `${t.trackMine} #${last.number}`;
      $('#track').dataset.href = `/m/suivi/${last.token}`;
      return;
    }
    const o = [...myOrders].reverse().find(isLive);
    $('#track').hidden = !o;
    if (!o) return;
    $('#track').innerHTML = `<span class="dot"></span><span></span>`;
    $('#track').lastChild.textContent = `${t.orderLabel} #${o.number} · ${t['step_' + o.status] || ''}`;
    $('#track').dataset.id = o.id;
  }

  function renderAll() {
    renderChrome(); renderShowroom(); renderTabs(); renderMenu(); renderCartBar(); renderTrack();
    if (current) { renderDishBody(); renderDishBar(); }
    if ($('#cartSheet').classList.contains('open')) renderCart();
    if ($('#checkoutSheet').classList.contains('open')) { readInputs(); renderCheckout(); }
    if ($('#doneSheet').classList.contains('open') && trackedId) renderDone(myOrders.find((o) => o.id === trackedId));
    if ($('#serviceSheet').classList.contains('open')) renderService();
    if (params.has('demo')) renderDemo();
  }

  // ---------- scroll: section tabs follow the reader ----------
  let revObs = null, activeTab = null, spyLock = 0, spyRaf = 0;
  function setTab(id) {
    if (id === activeTab && $(`#tabsRow button.on[data-jump="${id}"]`)) return;
    activeTab = id;
    $$('#tabsRow button').forEach((b) => {
      const on = b.dataset.jump === id; b.classList.toggle('on', on);
      if (on) { const row = $('#tabsRow'); row.scrollTo({ left: b.offsetLeft - row.clientWidth / 2 + b.clientWidth / 2, behavior: reduced ? 'auto' : 'smooth' }); }
    });
  }
  // the section crossing 42% of the screen is the current one; at the very bottom, the last section is
  function spy() {
    spyRaf = 0;
    if (Date.now() < spyLock || document.body.classList.contains('locked')) return;
    const secs = $$('.sec');
    if (!secs.length) return;
    let cur = secs[0];
    if (scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 8) cur = secs[secs.length - 1];
    else { const line = innerHeight * 0.42; for (const sec of secs) if (sec.getBoundingClientRect().top <= line) cur = sec; }
    setTab(cur.dataset.cat);
  }
  window.addEventListener('scroll', () => { if (!spyRaf) spyRaf = requestAnimationFrame(spy); }, { passive: true });
  function watchSections() { activeTab = null; spy(); }
  function watchReveal() {
    if (revObs) revObs.disconnect();
    if (!document.documentElement.classList.contains('js-anim')) return;
    revObs = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); revObs.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    $$('.rv').forEach((el) => revObs.observe(el));
  }

  // ---------- dish ----------
  function pairings(d) {
    const others = DISHES.filter((x) => x.id !== d.id && x.cat !== d.cat);
    const rank = (x) => (x.popular ? 0 : 1) + (x.cat === 'desserts' || x.cat === 'drinks' ? 0 : 0.5);
    const list = others.sort((a, b) => rank(a) - rank(b)).slice(0, 3);
    return list.length >= 2 ? list : list.concat(DISHES.filter((x) => x.id !== d.id && !list.includes(x))).slice(0, 3);
  }

  function openDish(id) {
    current = dish(id);
    if (!current) return;
    qty = 1; curOpts = defaultOpts(current);
    const mv = $('#mv');
    setModel(mv, current);
    resetView(mv);
    $('#noAr').hidden = true;
    if (mv.loaded) checkAr();
    renderDishBody(); renderDishBar();
    $('#dishBody').scrollTop = 0;
    const hint = $('#dragHint'); hint.style.opacity = 1; clearTimeout(openDish._h); openDish._h = setTimeout(() => (hint.style.opacity = 0), 3500);
    if (!$('#dishSheet').classList.contains('open')) { open('#dishSheet'); history.pushState({ sheet: 'dish' }, ''); }
  }
  function renderDishBody() {
    const d = current, t = T();
    const facts = [d.mins && `${icon('clock')}${d.mins} ${t.minutes}`, d.kcal && `${d.kcal} ${t.kcal}`].filter(Boolean);
    const pairs = pairings(d);
    $('#dishBody').innerHTML = `
      ${tags(d)}
      <h2>${esc(L(d.name))}</h2>
      <p class="lead">${esc(L(d.desc))}</p>
      ${facts.length ? `<div class="facts">${facts.map((f) => `<span>${f}</span>`).join('')}</div>` : ''}
      ${d.allergens.length ? `<p class="allergens">${t.allergens}: ${d.allergens.map((a) => esc(t[a] || a)).join(' · ')}</p>` : ''}
      ${optsHtml(d)}
      ${closedNote()}
      ${pairs.length ? `<div class="pairs"><h4>${t.pairsWith}</h4><div class="hscroll">${pairs.map(pairCard).join('')}</div></div>` : ''}`;
  }
  // sizes, extras, doneness: one choice (round) or several (square), the price of each beside it, like the delivery apps
  function optsHtml(d) {
    const gs = groupsOf(d), t = T();
    if (!gs.length) return '';
    return `<div class="opts${canOrder ? '' : ' ro'}" id="opts">${gs.map((g) => {
      const min = gMin(g), max = gMax(g), single = max === 1;
      const n = g.choices.filter((c) => curOpts.includes(optKey(g, c))).length;
      const badge = [min > 0 ? t.required : t.optional, max > 1 ? t.upTo.replace('{n}', max) : ''].filter(Boolean).join(' · ');
      return `<div class="opt" role="${single ? 'radiogroup' : 'group'}" aria-label="${esc(L(g.title))}" data-g="${esc(g.id)}">
        <div class="oh"><b>${esc(L(g.title))}</b><span class="req${min > 0 ? ' must' : ''}">${badge}</span></div>
        ${g.choices.map((c) => {
          const k = optKey(g, c), on = curOpts.includes(k), off = !on && !single && n >= max, p = Number(c.price) || 0;
          const price = p ? `<span class="cp" dir="ltr">${p > 0 ? '+' : '−'}${fmt(Math.abs(p))}</span>` : '';
          if (!canOrder) return `<div class="choice"><span class="cn">${esc(L(c.name))}</span>${price}</div>`;
          return `<button class="choice ${single ? 'one' : 'many'}${on ? ' on' : ''}${off ? ' off' : ''}" data-opt="${esc(k)}" role="${single ? 'radio' : 'checkbox'}" aria-checked="${on}"><span class="mark"></span><span class="cn">${esc(L(c.name))}</span>${price}</button>`;
        }).join('')}
      </div>`;
    }).join('')}</div>`;
  }
  function toggleOpt(k) {
    const d = current;
    let g = null;
    groupsOf(d).forEach((x) => x.choices.forEach((c) => { if (optKey(x, c) === k) g = x; }));
    if (!g) return;
    const keys = g.choices.map((c) => optKey(g, c)), mine = curOpts.filter((x) => keys.includes(x));
    if (gMax(g) === 1) {
      if (mine.includes(k)) { if (gMin(g) > 0) return; curOpts = curOpts.filter((x) => x !== k); } // a required single choice stays picked
      else curOpts = curOpts.filter((x) => !keys.includes(x)).concat(k);
    } else if (mine.includes(k)) curOpts = curOpts.filter((x) => x !== k);
    else if (mine.length >= gMax(g)) { toast(T().maxReached.replace('{n}', gMax(g)), 'x'); return; }
    else curOpts = curOpts.concat(k);
    haptic(8);
    $('#opts').outerHTML = optsHtml(d);
    updateDishPrice();
  }
  // a required group left short: show it instead of adding
  function missingGroup() {
    const g = groupsOf(current).find((x) => x.choices.filter((c) => curOpts.includes(optKey(x, c))).length < gMin(x));
    if (!g) return false;
    const box = $(`#opts .opt[data-g="${CSS.escape(g.id)}"]`);
    if (box) { box.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' }); box.classList.remove('need'); void box.offsetWidth; box.classList.add('need'); }
    toast(`${T().choose} · ${L(g.title)}`, 'x');
    return true;
  }
  const updateDishPrice = () => { const p = $('#addPrice'); if (p && current) p.textContent = fmt(unitPrice(current, curOpts) * qty); };
  function renderDishBar() {
    const t = T(), d = current;
    $('#dishBar').hidden = !canOrder;
    if (!canOrder) return;
    $('#dishBar').innerHTML = `
      <div class="qty"><button data-q="-1" aria-label="-">${icon('minus')}</button><span id="qv">${qty}</span><button data-q="1" aria-label="+">${icon('plus')}</button></div>
      <button class="btn primary" id="addBtn"><span>${t.addToOrder}</span><b id="addPrice">${fmt(unitPrice(d, curOpts) * qty)}</b></button>`;
  }
  // every dish opens from the same angle, even after the last one was spun
  let orbitFlip = false;
  function resetView(mv) {
    orbitFlip = !orbitFlip;
    mv.setAttribute('camera-orbit', `20deg ${orbitFlip ? 58 : 58.01}deg auto`);
    if (mv.resetTurntableRotation) mv.resetTurntableRotation(0);
    if (mv.updateComplete) mv.updateComplete.then(() => mv.jumpCameraToGoal && mv.jumpCameraToGoal());
  }
  function checkAr() {
    const mv = $('#mv');
    if (!mv.canActivateAR && current && current.model) { $('#noAr').textContent = T().noAr; $('#noAr').hidden = false; }
  }
  $('#mv').addEventListener('load', checkAr);
  function closeDish() {
    if (history.state && history.state.sheet === 'dish') history.back(); else close('#dishSheet');
  }
  window.addEventListener('popstate', () => { if ($('#dishSheet').classList.contains('open')) close('#dishSheet'); });

  // ---------- cart ----------
  function fly(fromEl) {
    if (reduced || !fromEl) return;
    const img = fromEl.closest('.dish, .pair, .dstage, .showroom')?.querySelector('img, model-viewer');
    const src = img && (img.tagName === 'IMG' ? img.src : img.poster);
    if (!src) return;
    const r = img.getBoundingClientRect();
    const size = Math.min(r.width, r.height, 140);
    const f = document.createElement('img');
    f.src = src;
    Object.assign(f.style, { position: 'fixed', zIndex: 95, left: `${r.left + r.width / 2 - size / 2}px`, top: `${r.top + r.height / 2 - size / 2}px`, width: `${size}px`, height: `${size}px`, objectFit: 'contain', pointerEvents: 'none' });
    document.body.appendChild(f);
    const tx = innerWidth / 2 - (r.left + r.width / 2), ty = innerHeight - 50 - (r.top + r.height / 2);
    f.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${tx * 0.5}px, ${ty * 0.35}px) scale(.8)`, opacity: 1, offset: 0.45 }, { transform: `translate(${tx}px, ${ty}px) scale(.18)`, opacity: 0.2 }],
      { duration: 700, easing: 'cubic-bezier(.5,0,.75,0)' }).onfinish = () => f.remove();
  }
  // the same dish with other options is a line of its own (a large pizza and a medium one)
  function addToCart(id, n = 1, fromEl, opts) {
    const d = dish(id);
    if (!d) return;
    const o = [...(opts || defaultOpts(d))].sort(), key = lineSig(id, o);
    const l = cart[key] || { id, opts: o, qty: 0 };
    l.qty = Math.min(20, l.qty + n);
    if (l.qty <= 0) delete cart[key]; else cart[key] = l;
    saveCart(); renderCartBar();
    if (n > 0) {
      fly(fromEl); haptic(18);
      const bar = $('#cartbar'); bar.classList.remove('bump'); void bar.offsetWidth; bar.classList.add('bump');
      toast(`${T().added} · ${L(d.name)}`);
    }
  }
  function bumpLine(key, n) {
    const l = cart[key];
    if (!l) return;
    l.qty = Math.min(20, l.qty + n);
    if (l.qty <= 0) delete cart[key];
    saveCart(); renderCartBar(); renderCart();
  }
  function upsell(ls) {
    const cats = new Set(ls.map((l) => l.d.cat)), have = new Set(ls.map((l) => l.id));
    const want = ['desserts', 'drinks', 'starters'].filter((c) => !cats.has(c));
    const pool = DISHES.filter((d) => !have.has(d.id) && want.includes(d.cat));
    return (pool.length ? pool : DISHES.filter((d) => !have.has(d.id))).sort((a, b) => b.popular - a.popular).slice(0, 4);
  }
  function renderCart() {
    const t = T(), ls = lines();
    const total = ls.reduce((s, l) => s + unitPrice(l.d, l.opts) * l.qty, 0);
    const ups = ls.length ? upsell(ls) : [];
    $('#cartBody').innerHTML = `<h2>${t.yourOrder}</h2><p class="sub">${hasTable ? `${t.table} ${tableNo}` : t.onlineOrder}</p>` + (ls.length ? ls.map((l) => {
      const d = l.d, o = optLabel(d, l.opts), k = esc(l.key);
      return `<div class="line">${d.image ? `<img src="${esc(d.image)}" alt="" />` : '<span></span>'}
        <div><div class="n">${esc(L(d.name))}</div>${o ? `<div class="o">${esc(o)}</div>` : ''}<div class="p">${fmt(unitPrice(d, l.opts))} × ${l.qty}</div></div>
        <div class="qty"><button data-cq="${k}" data-d="-1" aria-label="-">${icon('minus')}</button><span>${l.qty}</span><button data-cq="${k}" data-d="1" aria-label="+">${icon('plus')}</button></div></div>`;
    }).join('') + (ups.length ? `<div class="pairs"><h4>${t.completeMeal}</h4><div class="hscroll">${ups.map(pairCard).join('')}</div></div>` : '') + `
      <textarea id="notes" rows="2" maxlength="300" placeholder="${t.notes}">${esc(notesDraft)}</textarea>
      <div class="sum"><span>${t.total}</span><b>${fmt(total)} <small>${esc(R.currency[lang])}</small></b></div>
      ${online ? `<button class="btn primary wide" id="checkoutBtn">${t.continue}</button>` : `<button class="btn primary wide" id="sendBtn">${t.send}</button>`}` : `<p class="empty">${t.empty}</p>`);
  }
  document.addEventListener('input', (e) => { if (e.target.id === 'notes') notesDraft = e.target.value; });

  async function sendOrder() {
    const t = T(), btn = $('#sendBtn');
    const ls = lines();
    if (!ls.length || btn.disabled) return;
    btn.disabled = true; btn.textContent = t.sending;
    try {
      // the server prices dishes and options itself; only the choices travel
      const res = await window.API.placeOrder(slug, tableNo, ls.map((l) => ({ key: l.id, qty: l.qty, opts: l.opts })), notesDraft, lang);
      const eta = Math.max(...ls.map((l) => l.d.mins || 10)) + 5;
      const o = { id: res.id, number: res.number, status: 'new', eta, total: res.total_millimes };
      myOrders.push(o); saveOrders();
      cart = {}; notesDraft = ''; saveCart(); renderCartBar(); renderTrack();
      close('#cartSheet');
      trackedId = o.id; renderDone(o, true); open('#doneSheet');
      haptic([20, 40, 20]);
      poll();
    } catch (e) {
      console.error(e); toast(errText(e), 'x');
      btn.disabled = false; btn.textContent = t.send;
    }
  }

  function renderDone(o, fresh) {
    if (!o) return;
    const t = T();
    const at = STEPS.indexOf(o.status);
    const steps = o.status === 'cancelled' ? `<p class="note">${t.st_cancelled}</p>`
      : `<ol class="steps">${STEPS.map((s, i) => `<li class="${o.status === 'paid' || i < at ? 'ok' : i === at ? 'now' : ''}">${t['step_' + s]}</li>`).join('')}</ol>${o.status === 'paid' ? `<p class="note">${t.st_paid}</p>` : ''}`;
    $('#doneBody').innerHTML = `
      ${fresh ? `<div class="check">${icon('check')}</div>` : ''}
      <h2>${fresh ? t.sentTitle : `${t.orderLabel} #${esc(o.number)}`}</h2>
      <p class="sub">${fresh ? t.sentSub : `${t.table} ${tableNo}`}</p>
      <div class="ticket"><div>${t.orderNo}<b>#${esc(o.number)}</b></div><div>${t.table}<b>${tableNo}</b></div><div>${t.eta}<b>${o.eta || 20}<small> ${t.minutes}</small></b></div></div>
      ${steps}
      <button class="btn ghost wide" data-close>${t.back}</button>`;
  }

  // follow my orders: waiter confirms -> kitchen -> served
  async function poll() {
    clearTimeout(poll._t);
    const live = myOrders.filter(isLive);
    if (!live.length) return;
    let changed = false;
    for (const o of live) {
      try {
        const s = await window.API.orderStatus(o.id);
        if (s && s.status !== o.status) {
          o.status = s.status; changed = true;
          const t = T();
          toast(`${t.orderLabel} #${o.number} · ${t['step_' + s.status] || (s.status === 'paid' ? t.st_paid : t.st_cancelled)}`, 'bell');
          haptic([30, 40, 30]);
        }
      } catch { /* offline: next round */ }
    }
    if (changed) {
      saveOrders(); renderTrack();
      if ($('#doneSheet').classList.contains('open') && trackedId) renderDone(myOrders.find((o) => o.id === trackedId));
    }
    poll._t = setTimeout(poll, 5000);
  }

  // ---------- online checkout: pickup or delivery to a pin on the map ----------
  const ME_KEY = 'vm:me';
  const me = (() => { try { return JSON.parse(localStorage.getItem(ME_KEY)) || {}; } catch { return {}; } })();
  const co = { kind: O.delivery ? 'delivery' : 'pickup', pin: Number.isFinite(me.lat) && Number.isFinite(me.lng) ? { lat: me.lat, lng: me.lng } : null, quote: null, map: null, sending: false, seq: 0 };
  const cartTotal = () => lines().reduce((s, l) => s + unitPrice(l.d, l.opts) * l.qty, 0);
  const money = (n) => `${fmt(n)} ${R.currency[lang]}`;
  const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
  function readInputs() {
    if (!$('#coName')) return;
    me.name = val('coName'); me.phone = val('coPhone');
    if ($('#coAddress')) { me.address = val('coAddress'); me.addressNotes = val('coAddrNotes'); }
  }
  function openCheckout() {
    close('#cartSheet');
    renderCheckout(); open('#checkoutSheet');
  }
  function renderCheckout() {
    const t = T(), kinds = [O.pickup && 'pickup', O.delivery && 'delivery'].filter(Boolean);
    if (!kinds.includes(co.kind)) co.kind = kinds[0];
    if (co.map) { co.map.remove(); co.map = null; }
    const del = co.kind === 'delivery';
    $('#checkoutBody').innerHTML = `<h2>${t.checkout}</h2>
      ${kinds.length > 1 ? `<div class="seg" role="radiogroup">${kinds.map((k) => `<button data-kind="${k}" role="radio" aria-checked="${co.kind === k}" class="${co.kind === k ? 'on' : ''}">${icon(k === 'delivery' ? 'bike' : 'bag')}<span>${t[k]}</span></button>`).join('')}</div>` : `<p class="sub">${t[kinds[0]]}</p>`}
      <label class="fld"><span>${t.yourName}</span><input id="coName" autocomplete="name" maxlength="80" value="${esc(me.name || '')}" /></label>
      <label class="fld"><span>${t.yourPhone}</span><input id="coPhone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" dir="ltr" value="${esc(me.phone || '')}" placeholder="20 123 456" /><small>${t.phoneHint}</small></label>
      ${del ? `<div class="fld"><span>${t.whereDeliver}</span></div>
        <div class="comap-wrap"><div id="coMap" class="comap"></div><button class="locate" id="locateBtn" type="button">${icon('locate')}<span>${t.useLocation}</span></button></div>
        <p class="hint" id="coHint">${t.tapMap}</p>
        <label class="fld"><span>${t.address}</span><input id="coAddress" autocomplete="street-address" maxlength="200" value="${esc(me.address || '')}" /></label>
        <label class="fld"><span>${t.addressNotes}</span><input id="coAddrNotes" maxlength="200" value="${esc(me.addressNotes || '')}" /></label>`
      : `<p class="hint pickup">${icon('pin')}<span>${esc(t.pickupAt.replace('{name}', L(R.name)))}</span></p>`}
      <div class="bill" id="coBill"></div>
      <button class="btn primary wide" id="confirmBtn">${t.confirm}</button>
      <p class="hint center">${del ? t.cashDelivery : t.cashPickup}</p>`;
    renderBill();
    if (del) setupMap();
  }
  async function setupMap() {
    const el = $('#coMap');
    if (!el || !O.store) return;
    try {
      const m = await window.VMMap.create(el, { center: co.pin || O.store, zoom: co.pin ? 16 : 13 });
      if (!el.isConnected) { m.remove(); return; }
      co.map = m;
      m.pin('store', O.store, { kind: 'store', title: L(R.name) });
      m.circle(O.store, Number(O.max_km) || 10);
      if (co.pin) { m.pin('home', co.pin, { kind: 'home', draggable: true, onMove: (a, b) => setPin(a, b) }); quote(); }
      m.onTap((a, b) => setPin(a, b));
      setTimeout(() => m.resize(), 350); // after the sheet has slid in
    } catch (e) { console.error(e); const h = $('#coHint'); if (h) h.textContent = T().mapError; }
  }
  function setPin(lat, lng, center) {
    co.pin = { lat, lng };
    if (co.map) { co.map.pin('home', co.pin, { kind: 'home', draggable: true, onMove: (a, b) => setPin(a, b) }); if (center) co.map.center(co.pin, 16); }
    quote();
  }
  async function locateMe(btn) {
    const t = T(), label = btn.querySelector('span');
    label.textContent = t.locating; btn.disabled = true;
    try { const p = await window.VMMap.locate(); setPin(p.lat, p.lng, true); }
    catch { toast(t.err2.locate_failed, 'x'); }
    label.textContent = t.useLocation; btn.disabled = false;
  }
  // the server's price for the pin (the phone's own estimate is never sent)
  function quote() {
    co.quote = null; renderBill();
    clearTimeout(quote._t);
    const seq = ++co.seq;
    quote._t = setTimeout(async () => {
      try { const q = await window.API.quote(slug, co.pin.lat, co.pin.lng); if (seq === co.seq) co.quote = q; }
      catch (e) { if (seq === co.seq) co.quote = { ok: false, error: e.code || 'error' }; }
      if (seq === co.seq) renderBill();
    }, 250);
  }
  function renderBill() {
    const box = $('#coBill');
    if (!box) return;
    const t = T(), food = cartTotal(), q = co.quote, del = co.kind === 'delivery';
    let fee = '', total = food, err = '';
    if (del) {
      if (!co.pin) fee = t.placePin;
      else if (!q) fee = '…';
      else if (q.ok) { fee = `${money(q.fee)} · ${q.km} ${t.km}`; total += q.fee; }
      else { fee = '—'; err = errText({ code: q.error }); }
    }
    const min = O.min_order && food < O.min_order ? t.minOrder.replace('{n}', money(O.min_order)) : '';
    box.innerHTML = `<div class="row"><span>${t.subtotal}</span><b>${money(food)}</b></div>
      ${del ? `<div class="row"><span>${t.deliveryFee}</span><b id="coFee">${esc(fee)}</b></div>` : ''}
      <div class="row total"><span>${t.total}</span><b id="coTotal">${money(total)}</b></div>
      ${err || min ? `<p class="warn">${esc(err || min)}</p>` : ''}`;
    const b = $('#confirmBtn');
    if (b) b.disabled = co.sending || !!min || (del && !(q && q.ok));
  }
  async function placeOnline() {
    const t = T(), btn = $('#confirmBtn'), ls = lines();
    readInputs();
    if (!ls.length || co.sending) return;
    if (!me.name) { toast(t.err2.name_required, 'x'); $('#coName').focus(); return; }
    if (!/^[+0-9 ().-]{8,20}$/.test(me.phone || '')) { toast(t.err2.invalid_phone, 'x'); $('#coPhone').focus(); return; }
    const del = co.kind === 'delivery';
    if (del && !co.pin) { toast(t.err2.location_required, 'x'); return; }
    co.sending = true; btn.disabled = true; btn.textContent = t.sending;
    try {
      const res = await window.API.placeOnline({
        slug, kind: co.kind, items: ls.map((l) => ({ key: l.id, qty: l.qty, opts: l.opts })), name: me.name, phone: me.phone,
        lat: del ? co.pin.lat : null, lng: del ? co.pin.lng : null, address: del ? me.address || null : null, address_notes: del ? me.addressNotes || null : null,
        notes: notesDraft || null, lang,
      });
      // remembered on this phone for the next order, and to find the tracking page again
      if (del) { me.lat = co.pin.lat; me.lng = co.pin.lng; }
      keep('localStorage', ME_KEY, JSON.stringify(me));
      keep('localStorage', ONLINE_KEY, JSON.stringify(onlineOrders().concat({ token: res.token, number: res.number, at: Date.now() }).slice(-5)));
      cart = {}; notesDraft = ''; saveCart();
      haptic([20, 40, 20]);
      // a plain page served by a Route Handler (this script is not part of the Next.js app)
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      location.assign(`/m/suivi/${res.token}`);
    } catch (e) {
      console.error(e); toast(errText(e), 'x');
      co.sending = false; btn.textContent = t.confirm; renderBill();
    }
  }

  // ---------- service ----------
  function renderService() {
    const t = T();
    $('#serviceBody').innerHTML = `<h2>${t.serviceTitle}</h2><p class="sub">${t.table} ${tableNo}</p>
      <button class="svc" data-call="waiter"><span class="ic">${icon('bell')}</span><span><b>${t.callWaiter}</b><small>${t.callWaiterSub}</small></span></button>
      <button class="svc" data-call="bill"><span class="ic">${icon('receipt')}</span><span><b>${t.bill}</b><small>${t.billSub}</small></span></button>`;
  }
  let calling = false;
  async function callStaff(kind) {
    if (calling) return; calling = true;
    try {
      await window.API.callStaff(slug, tableNo, kind);
      close('#serviceSheet'); haptic(20);
      toast(kind === 'waiter' ? T().waiterCalled : T().billCalled, kind === 'waiter' ? 'bell' : 'receipt');
    } catch (e) { console.error(e); toast(errText(e), 'x'); }
    calling = false;
  }

  // ---------- demo: switch designs live (?demo=1) ----------
  const SW = { noir: ['#0b0907', '#d4b072'], trattoria: ['#c8281b', '#fbf4e8'], omakase: ['#0e0f11', '#ff7d5c'], blanc: ['#f8f5ef', '#1a1612'] };
  function renderDemo() {
    const now = document.documentElement.dataset.theme, names = T().designs;
    $('#demo').hidden = false;
    $('#demo').classList.toggle('open', demoOpen);
    $('#demo').innerHTML = `<button class="dm-toggle" data-demo aria-label="${names[now]}">${icon('palette')}</button><div class="dm-list">` +
      window.VMTheme.DESIGNS.map((d) =>
        `<button data-design="${d}" class="${d === now ? 'on' : ''}" aria-label="${names[d]}" style="background:linear-gradient(135deg,${SW[d][0]} 50%,${SW[d][1]} 50%)"></button>`).join('') + '</div>';
  }

  // ---------- sheets ----------
  let lockY = 0;
  function lock(on) {
    const b = document.body;
    if (on && !b.classList.contains('locked')) { lockY = scrollY; b.style.top = `-${lockY}px`; b.classList.add('locked'); }
    if (!on && b.classList.contains('locked')) { b.classList.remove('locked'); b.style.top = ''; scrollTo(0, lockY); }
  }
  // only one live 3D view at a time: the showroom dish rests while a dish page is open (half the work for the phone's GPU)
  const heroRest = (on) => { $('#heroMv').style.display = on ? 'none' : ''; };
  function open(sel) {
    const s = $(sel); s.classList.add('open'); s.setAttribute('aria-hidden', 'false'); lock(true);
    if (sel === '#dishSheet') heroRest(true);
  }
  function close(sel) {
    const s = $(sel); s.classList.remove('open'); s.setAttribute('aria-hidden', 'true');
    if (!$('.sheet.open')) lock(false);
    if (sel === '#dishSheet') { current = null; heroRest(false); }
    if (sel === '#doneSheet') trackedId = null;
  }
  function jump(id) {
    const s = $(`#sec-${id}`); if (!s) return;
    spyLock = Date.now() + 1100; // the tab tapped stays lit while the page glides there
    setTab(id);
    s.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }

  // ---------- events ----------
  document.addEventListener('click', (e) => {
    const el = e.target.closest('button, [data-open], [data-close]');
    if (!el) return;
    const ds = el.dataset;
    if (ds.l) { lang = ds.l; keep('localStorage', 'vm:lang', lang); if (R) renderAll(); return; }
    if (!R) return;
    if (ds.opt) return toggleOpt(ds.opt);
    if (ds.add) {
      e.stopPropagation();
      // from the menu, a dish with sizes or extras opens its page to choose; suggestions add it as it comes
      if (el.closest('.dish') && groupsOf(dish(ds.add)).length) return openDish(ds.add);
      addToCart(ds.add, 1, el); if (el.closest('#cartSheet')) renderCart(); return;
    }
    if (ds.jump) return jump(ds.jump);
    if (ds.sig) { sig = +ds.sig; renderShowroom(); return; }
    if (ds.demo !== undefined) { demoOpen = !demoOpen; renderDemo(); return; }
    if (ds.design) { window.VMTheme.set(ds.design); renderDemo(); fitNameSoon(); toast(T().designs[ds.design], 'palette'); return; }
    if (ds.open) { if (el.closest('#cartSheet')) close('#cartSheet'); openDish(ds.open); return; }
    if (ds.q) { qty = Math.max(1, Math.min(20, qty + Number(ds.q))); $('#qv').textContent = qty; updateDishPrice(); return; }
    if (el.id === 'addBtn') { if (missingGroup()) return; addToCart(current.id, qty, $('#mv'), curOpts); closeDish(); return; }
    if (ds.cq) return bumpLine(ds.cq, Number(ds.d));
    if (el.id === 'sendBtn') return sendOrder();
    if (el.id === 'checkoutBtn') return openCheckout();
    if (ds.kind) { readInputs(); co.kind = ds.kind; renderCheckout(); return; }
    if (el.id === 'locateBtn') return locateMe(el);
    if (el.id === 'confirmBtn') return placeOnline();
    if (ds.action === 'service') { renderService(); open('#serviceSheet'); return; }
    if (ds.call) return callStaff(ds.call);
    if (el.id === 'track' && ds.href) { location.href = ds.href; return; }
    if (el.id === 'track') { trackedId = ds.id; renderDone(myOrders.find((o) => o.id === trackedId)); open('#doneSheet'); return; }
    if (el.id === 'cartbar') { renderCart(); open('#cartSheet'); return; }
    if (ds.close !== undefined) { const s = el.closest('.sheet'); if (!s) return; if (s.id === 'dishSheet') closeDish(); else close('#' + s.id); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const s = $('.sheet.open'); if (s) { if (s.id === 'dishSheet') closeDish(); else close('#' + s.id); }
  });

  // ---------- boot ----------
  (async function boot() {
    if ('IntersectionObserver' in window && !reduced) document.documentElement.classList.add('js-anim');
    try {
      R = toRestaurant(DATA); DISHES = DATA.dishes.map(toDish);
      CATS = window.CATEGORIES.filter((c) => DISHES.some((d) => d.cat === c.id));
      window.applyTheme(R.theme);
      renderAll();
      if (!DISHES.length) $('#menu').innerHTML = `<p class="empty">${T().noDishes}</p>`;
      // show the page once the design's fonts are in, so names don't jump from one typeface to another
      await Promise.race([window.VMTheme.fontsReady(), sleep(1500)]);
      void document.body.offsetHeight;
      await Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), sleep(900)]);
      poll();
      if (params.get('d') && dish(params.get('d'))) openDish(params.get('d'));
    } catch (e) {
      console.error(e);
      $('#menu').innerHTML = `<p class="empty">${T().errorTry}</p>`;
    } finally {
      $('#splash').classList.add('out');
    }
  })();
})();

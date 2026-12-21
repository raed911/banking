// VAYRO Menu · the customer's tracking page for an online order (/m/suivi/<token>). It polls /api/menu/track/<token>
// and, while the order is on its way, shows the driver moving on the map. The token is the only key: keep the link private.
(function () {
  const $ = (s) => document.querySelector(s);
  const boot = JSON.parse(document.getElementById('track-data').textContent);
  const TOKEN = boot.token;
  let D = boot.data, map = null, timer = 0, lastStatus = D.status;

  const TXT = {
    fr: {
      order: 'Commande', pickup: 'À emporter', delivery: 'Livraison', call: 'Appeler le restaurant', back: 'Retour au menu',
      st: { new: 'Commande reçue', accepted: 'Acceptée par le restaurant', preparing: 'En préparation', ready: 'Prête', out_for_delivery: 'En route vers vous',
        delivered: 'Livrée', picked_up: 'Récupérée', rejected: 'Refusée par le restaurant', cancelled: 'Annulée', failed: 'Livraison non effectuée' },
      now: { new: 'Le restaurant a bien reçu votre commande, il va la confirmer.', accepted: 'Le restaurant a accepté votre commande.',
        preparing: 'Votre commande est en préparation.', ready_pickup: 'Votre commande est prête : passez la récupérer.', ready_delivery: 'Votre commande est prête, le livreur arrive.',
        out_for_delivery: 'Le livreur est en route. Suivez-le sur la carte.', delivered: 'Commande livrée. Bon appétit !', picked_up: 'Commande récupérée. Bon appétit !',
        rejected: 'Le restaurant n’a pas pu accepter votre commande.', cancelled: 'Cette commande a été annulée.', failed: 'La livraison n’a pas pu être effectuée. Appelez le restaurant.' },
      subtotal: 'Sous-total', fee: 'Livraison', total: 'Total', cash: 'Paiement en espèces', live: 'Suivi en direct', driverWait: 'La position du livreur apparaît dès qu’il partage sa localisation.',
      keep: 'Gardez ce lien pour suivre votre commande.', copy: 'Copier le lien', copied: 'Lien copié', you: 'Vous', store: 'Restaurant', driver: 'Livreur',
    },
    ar: {
      order: 'طلب', pickup: 'استلام من المطعم', delivery: 'توصيل', call: 'اتصل بالمطعم', back: 'الرجوع للقائمة',
      st: { new: 'وصل طلبك', accepted: 'المطعم قبل طلبك', preparing: 'قيد التحضير', ready: 'جاهز', out_for_delivery: 'في الطريق إليك',
        delivered: 'تم التوصيل', picked_up: 'تم الاستلام', rejected: 'المطعم رفض الطلب', cancelled: 'أُلغي الطلب', failed: 'لم يتم التوصيل' },
      now: { new: 'المطعم استلم طلبك وسيؤكده بعد قليل.', accepted: 'المطعم قبل طلبك.', preparing: 'طلبك قيد التحضير.',
        ready_pickup: 'طلبك جاهز، تعال استلمه.', ready_delivery: 'طلبك جاهز وعامل التوصيل قادم.', out_for_delivery: 'عامل التوصيل في الطريق، تابعه على الخريطة.',
        delivered: 'وصلك الطلب. بالهناء والشفاء!', picked_up: 'استلمت طلبك. بالهناء والشفاء!', rejected: 'المطعم لم يتمكن من قبول طلبك.',
        cancelled: 'أُلغي هذا الطلب.', failed: 'لم يتم التوصيل. اتصل بالمطعم.' },
      subtotal: 'الأكلة', fee: 'التوصيل', total: 'المجموع', cash: 'الدفع نقداً', live: 'متابعة مباشرة', driverWait: 'يظهر موقع عامل التوصيل عندما يشارك موقعه.',
      keep: 'احتفظ بهذا الرابط لمتابعة طلبك.', copy: 'نسخ الرابط', copied: 'تم نسخ الرابط', you: 'أنت', store: 'المطعم', driver: 'عامل التوصيل',
    },
    en: {
      order: 'Order', pickup: 'Pickup', delivery: 'Delivery', call: 'Call the restaurant', back: 'Back to the menu',
      st: { new: 'Order received', accepted: 'Accepted by the restaurant', preparing: 'Being prepared', ready: 'Ready', out_for_delivery: 'On the way',
        delivered: 'Delivered', picked_up: 'Picked up', rejected: 'Declined by the restaurant', cancelled: 'Cancelled', failed: 'Delivery failed' },
      now: { new: 'The restaurant received your order and will confirm it.', accepted: 'The restaurant accepted your order.', preparing: 'Your order is being prepared.',
        ready_pickup: 'Your order is ready: come and pick it up.', ready_delivery: 'Your order is ready, the driver is coming.', out_for_delivery: 'The driver is on the way. Follow them on the map.',
        delivered: 'Delivered. Enjoy your meal!', picked_up: 'Picked up. Enjoy your meal!', rejected: 'The restaurant could not accept your order.',
        cancelled: 'This order was cancelled.', failed: 'The delivery could not be made. Please call the restaurant.' },
      subtotal: 'Subtotal', fee: 'Delivery', total: 'Total', cash: 'Cash payment', live: 'Live tracking', driverWait: 'The driver appears once they share their location.',
      keep: 'Keep this link to follow your order.', copy: 'Copy link', copied: 'Link copied', you: 'You', store: 'Restaurant', driver: 'Driver',
    },
  };
  let lang = new URLSearchParams(location.search).get('lang') || (D.lang in TXT ? D.lang : 'fr');
  if (!TXT[lang]) lang = 'fr';
  const T = () => TXT[lang];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (n) => `<svg class="i"><use href="#i-${n}"/></svg>`;
  const pick = (o) => (o && (o[lang] || o.fr || o.ar || o.en)) || '';
  const money = (n) => `${+(Number(n || 0) / 1000).toFixed(3)} ${lang === 'ar' ? 'د.ت' : 'DT'}`;
  const BAD = ['rejected', 'cancelled', 'failed'];
  const CLOSED = ['delivered', 'picked_up', 'rejected', 'cancelled', 'failed'];
  const steps = () => (D.kind === 'pickup' ? ['new', 'accepted', 'preparing', 'ready', 'picked_up'] : ['new', 'accepted', 'preparing', 'out_for_delivery', 'delivered']);
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2000); }

  function render() {
    const t = T(), s = D.status, list = steps();
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    // a delivery that is "ready" is still at the restaurant: the preparing step stays current
    const at = list.indexOf(D.kind === 'delivery' && s === 'ready' ? 'preparing' : s);
    const nowKey = s === 'ready' ? `ready_${D.kind}` : s;
    const stepsHtml = BAD.includes(s) ? '' : `<div class="card"><ol class="steps">${list.map((k, i) =>
      `<li class="${i < at || CLOSED.includes(s) ? 'ok' : i === at ? 'now' : ''}">${esc(t.st[k])}</li>`).join('')}</ol></div>`;
    const items = (D.items || []).map((it) => `<li><span>${esc(it.qty)} × ${esc(pick(it.name))}${(it.options || []).length ? `<small>${esc(it.options.map((o) => pick(o.name)).join(' · '))}</small>` : ''}</span><span dir="ltr">${money(it.price * it.qty)}</span></li>`).join('');
    const showMap = D.kind === 'delivery' ? !!(D.customer && D.customer.lat != null) : !!D.store;
    $('#trk').innerHTML = `
      <div class="trk-head"><span class="live">${CLOSED.includes(s) ? '' : esc(t.live)}</span>
        <div class="langs">${['ar', 'fr', 'en'].map((l) => `<button data-l="${l}" class="${l === lang ? 'on' : ''}">${l === 'ar' ? 'ع' : l.toUpperCase()}</button>`).join('')}</div></div>
      <h1>${esc(D.merchant.name)}</h1>
      <p class="muted">${esc(t.order)} #${esc(D.number)} · ${esc(D.kind === 'pickup' ? t.pickup : t.delivery)}</p>
      <p class="status${BAD.includes(s) ? ' bad' : ''}" id="trkStatus">${esc(t.now[nowKey] || t.st[s] || s)}</p>
      ${stepsHtml}
      ${showMap ? `<div class="map" id="trkMap"></div>${D.kind === 'delivery' && s === 'out_for_delivery' && !D.driver ? `<p class="muted" style="margin-top:8px">${esc(t.driverWait)}</p>` : ''}` : ''}
      <div class="actions">
        ${D.merchant.phone ? `<a class="btn primary" href="tel:${esc(D.merchant.phone)}">${icon('phone')}${esc(t.call)}</a>` : ''}
        <a class="btn ghost" href="/m/${encodeURIComponent(D.merchant.slug)}/commande">${esc(t.back)}</a>
      </div>
      <div class="card"><ul class="items">${items}</ul>
        <div class="bill"><div class="row"><span>${esc(t.subtotal)}</span><b dir="ltr">${money(D.food)}</b></div>
        ${D.kind === 'delivery' ? `<div class="row"><span>${esc(t.fee)}${D.km ? ` · ${esc(D.km)} km` : ''}</span><b dir="ltr">${money(D.fee)}</b></div>` : ''}
        <div class="row total"><span>${esc(t.total)}</span><b dir="ltr">${money(D.total)}</b></div></div>
        <p class="muted">${esc(t.cash)}</p></div>
      <p class="muted" style="margin-top:14px;text-align:center">${esc(t.keep)} <button class="linkish" data-copy style="text-decoration:underline">${esc(t.copy)}</button></p>`;
    if (showMap) drawMap(); else if (map) { map.remove(); map = null; }
  }

  async function drawMap() {
    const el = $('#trkMap');
    const home = D.customer && D.customer.lat != null ? { lat: D.customer.lat, lng: D.customer.lng } : null;
    try {
      // the map survives re-renders: move its element back in instead of rebuilding it
      if (map) { el.replaceWith(map._el); map.resize(); return update(); }
      const m = await window.VMMap.create(el, { center: home || D.store, zoom: 14 });
      m._el = el; map = m;
      update(true);
    } catch (e) { console.error(e); }
    function update(first) {
      const t = T();
      if (D.store) map.pin('store', D.store, { kind: 'store', title: t.store });
      if (home) map.pin('home', home, { kind: 'home', title: t.you });
      map.pin('driver', D.status === 'out_for_delivery' && D.driver ? { lat: D.driver.lat, lng: D.driver.lng } : null, { kind: 'driver', title: t.driver });
      if (first || D.status !== lastStatus) map.fit([D.store, home, D.driver]);
    }
  }

  async function poll() {
    clearTimeout(timer);
    try {
      const r = await fetch(`/api/menu/track/${TOKEN}`, { cache: 'no-store' });
      if (r.ok) {
        const next = await r.json();
        const changed = next.status !== D.status;
        D = next;
        render();
        if (changed && navigator.vibrate) navigator.vibrate([30, 40, 30]);
        lastStatus = D.status;
      }
    } catch { /* offline: next round */ }
    if (!CLOSED.includes(D.status)) timer = setTimeout(poll, D.status === 'out_for_delivery' ? 5000 : 10000);
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.l) { lang = b.dataset.l; render(); return; }
    if (b.dataset.copy !== undefined && navigator.clipboard) navigator.clipboard.writeText(location.href).then(() => toast(T().copied));
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !CLOSED.includes(D.status)) poll(); });
  render();
  if (!CLOSED.includes(D.status)) timer = setTimeout(poll, 4000);
})();

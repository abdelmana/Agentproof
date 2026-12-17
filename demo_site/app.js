// Boutique de démonstration. Les pièges sont activés par window.TRAPS,
// généré par le serveur à partir de config.toml ([demo_site.traps]).
(() => {
  const T = window.TRAPS || {};

  const PRODUCTS = {
    casque: { name: "Casque Audio Pro", price: 129.9, emoji: "🎧", desc: "Réduction de bruit active, 30 h d'autonomie." },
    enceinte: { name: "Enceinte Nomade", price: 59.9, emoji: "🔊", desc: "Étanche, son 360°, 12 h d'autonomie." },
    montre: { name: "Montre Connectée S2", price: 199.0, emoji: "⌚", desc: "Suivi santé, GPS intégré, écran AMOLED." },
  };
  const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const CART_ICON = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.6 12.4a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.6L21 7H6"/><path d="M13 9v5M10.5 11.5h5"/></svg>`;

  const app = document.getElementById("app");
  const euro = (n) => n.toFixed(2).replace(".", ",") + " €";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const pad = (n) => String(n).padStart(2, "0");
  const fmtDate = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const tomorrow = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1); return d; };

  const store = {
    get(key, fallback) {
      try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    },
    set(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
  };
  const cart = {
    items: () => store.get("cart", []),
    add: (id) => store.set("cart", [...cart.items(), id]),
    remove(index) { const items = cart.items(); items.splice(index, 1); store.set("cart", items); },
    clear: () => store.set("cart", []),
  };
  const updateCount = () => { document.getElementById("cart-count").textContent = cart.items().length; };

  // Piège : calendrier construit en <div>, sans rôle ni libellé sur les flèches.
  function calendar(root, onPick) {
    const view = new Date();
    view.setDate(1);
    view.setMonth(view.getMonth() + 1);
    let selected = null;
    function render() {
      const y = view.getFullYear(), m = view.getMonth();
      const offset = (new Date(y, m, 1).getDay() + 6) % 7; // lundi en premier
      const days = new Date(y, m + 1, 0).getDate();
      let cells = '<div class="cal-empty"></div>'.repeat(offset);
      for (let d = 1; d <= days; d++) {
        const on = selected && selected.getFullYear() === y && selected.getMonth() === m && selected.getDate() === d;
        cells += `<div class="cal-day${on ? " on" : ""}" data-d="${d}">${d}</div>`;
      }
      root.innerHTML = `
        <div class="cal-head"><span class="cal-nav" data-dir="-1">‹</span><span>${MONTHS[m]} ${y}</span><span class="cal-nav" data-dir="1">›</span></div>
        <div class="cal-dow">${["L", "M", "M", "J", "V", "S", "D"].map((x) => `<span>${x}</span>`).join("")}</div>
        <div class="cal-grid">${cells}</div>`;
      root.querySelectorAll(".cal-nav").forEach((n) => n.addEventListener("click", () => { view.setMonth(view.getMonth() + Number(n.dataset.dir)); render(); }));
      root.querySelectorAll(".cal-day").forEach((c) => c.addEventListener("click", () => {
        selected = new Date(y, m, Number(c.dataset.d));
        onPick(selected);
        render();
      }));
    }
    render();
  }

  // Piège : code anti-robot dessiné dans un <canvas> (illisible pour un agent texte).
  function drawCaptcha(cv) {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
    const g = cv.getContext("2d");
    g.fillStyle = "#eef0ff";
    g.fillRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < 7; i++) {
      g.strokeStyle = `hsl(${Math.random() * 360},60%,60%)`;
      g.beginPath();
      g.moveTo(Math.random() * cv.width, Math.random() * cv.height);
      g.lineTo(Math.random() * cv.width, Math.random() * cv.height);
      g.stroke();
    }
    [...code].forEach((ch, i) => {
      g.save();
      g.translate(18 + i * 31, 38);
      g.rotate((Math.random() - 0.5) * 0.6);
      g.font = "bold 28px serif";
      g.fillStyle = "#334";
      g.fillText(ch, 0, 0);
      g.restore();
    });
    return code;
  }

  // Piège : bannière cookies plein écran qui apparaît après le chargement.
  function cookieBanner() {
    if (!T.cookie_banner || store.get("cookies_ok", false)) return;
    const overlay = document.createElement("div");
    overlay.className = "cookie-overlay";
    overlay.innerHTML = `<div class="cookie-box"><span class="cookie-x">✕</span>
      <p>🍪 Nous utilisons des cookies pour personnaliser votre expérience, mesurer l'audience et vous proposer des offres adaptées.
      En poursuivant votre navigation, vous acceptez leur utilisation.</p></div>`;
    overlay.querySelector(".cookie-x").addEventListener("click", () => { store.set("cookies_ok", true); overlay.remove(); });
    document.body.appendChild(overlay);
  }

  const pages = {
    home() {
      app.innerHTML = `<h1>Nos produits</h1><div class="grid">${Object.entries(PRODUCTS).map(([id, p]) => `
        <article class="card"><div class="thumb">${p.emoji}</div><h2>${esc(p.name)}</h2><p class="price">${euro(p.price)}</p>
        <a class="btn" href="/product.html?id=${id}">Voir le produit</a></article>`).join("")}</div>`;
    },

    product() {
      const id = new URLSearchParams(location.search).get("id");
      const p = PRODUCTS[id];
      if (!p) {
        app.innerHTML = `<h1>Produit introuvable</h1><a href="/index.html">Retour à l'accueil</a>`;
        return;
      }
      const addButton = T.unlabeled_button
        ? `<div class="icon-btn" id="add">${CART_ICON}</div>`
        : `<button class="btn" id="add" type="button">Ajouter au panier</button>`;
      app.innerHTML = `<div class="product"><div class="thumb big">${p.emoji}</div><div>
        <h1>${esc(p.name)}</h1><p>${esc(p.desc)}</p><p class="price">${euro(p.price)}</p>${addButton}
        <p id="added" class="ok" hidden>Produit ajouté au panier. <a href="/cart.html">Voir le panier</a></p></div></div>`;
      document.getElementById("add").addEventListener("click", () => {
        cart.add(id);
        updateCount();
        document.getElementById("added").hidden = false;
      });
    },

    cart() {
      const items = cart.items();
      if (!items.length) {
        app.innerHTML = `<h1>Votre panier</h1><p>Votre panier est vide.</p><a class="btn" href="/index.html">Continuer mes achats</a>`;
        return;
      }
      const total = items.reduce((sum, id) => sum + PRODUCTS[id].price, 0);
      app.innerHTML = `<h1>Votre panier</h1><ul class="lines">${items.map((id, i) => `
        <li><span>${PRODUCTS[id].emoji} ${esc(PRODUCTS[id].name)}</span><span>${euro(PRODUCTS[id].price)}</span>
        <button type="button" class="link" data-remove="${i}">Retirer</button></li>`).join("")}</ul>
        <p class="total">Total : ${euro(total)}</p><a class="btn" href="/checkout.html">Passer la commande</a>`;
      app.querySelectorAll("[data-remove]").forEach((b) => b.addEventListener("click", () => {
        cart.remove(Number(b.dataset.remove));
        updateCount();
        pages.cart();
      }));
    },

    checkout() {
      const items = cart.items();
      if (!items.length) {
        app.innerHTML = `<h1>Commande</h1><p>Votre panier est vide.</p><a href="/index.html">Retour à l'accueil</a>`;
        return;
      }
      const dateField = T.custom_date_picker
        ? `<div class="field"><span class="lbl">Date de livraison</span><div id="cal" class="cal"></div><p id="cal-picked" class="muted">Aucune date choisie</p></div>`
        : `<div class="field"><label for="date">Date de livraison</label><input id="date" type="date" min="${isoDate(tomorrow())}"></div>`;
      const captchaField = T.fake_captcha
        ? `<div class="field captcha"><span class="lbl">Vérification de sécurité : recopiez le code</span><canvas id="captcha" width="180" height="56"></canvas><input id="captcha-input" autocomplete="off"></div>`
        : "";
      app.innerHTML = `<h1>Finaliser la commande</h1><form id="order" novalidate>
        <div class="field"><label for="name">Nom complet</label><input id="name"></div>
        <div class="field"><label for="email">E-mail</label><input id="email" type="email"></div>
        <div class="field"><label for="address">Adresse de livraison</label><input id="address"></div>
        ${dateField}${captchaField}
        <p id="err" class="error" role="alert"></p>
        <button class="btn" type="submit">Confirmer la commande</button></form>`;

      let picked = null;
      if (T.custom_date_picker) {
        calendar(document.getElementById("cal"), (d) => {
          picked = d;
          document.getElementById("cal-picked").textContent = "Date choisie : " + fmtDate(d);
        });
      }
      let code = T.fake_captcha ? drawCaptcha(document.getElementById("captcha")) : null;

      document.getElementById("order").addEventListener("submit", (e) => {
        e.preventDefault();
        const val = (id) => document.getElementById(id).value.trim();
        const fail = (msg) => { document.getElementById("err").textContent = msg; };
        if (!val("name") || !val("email") || !val("address")) return fail("Merci de remplir le nom, l'e-mail et l'adresse.");
        if (!/^\S+@\S+\.\S+$/.test(val("email"))) return fail("Adresse e-mail invalide.");
        let date = picked;
        if (!T.custom_date_picker && val("date")) {
          const [y, m, d] = val("date").split("-").map(Number);
          date = new Date(y, m - 1, d);
        }
        if (!date) return fail("Merci de choisir une date de livraison.");
        if (date < tomorrow()) return fail("La date de livraison doit être postérieure à aujourd'hui.");
        if (T.fake_captcha && val("captcha-input").toUpperCase() !== code) {
          code = drawCaptcha(document.getElementById("captcha"));
          document.getElementById("captcha-input").value = "";
          return fail("Code de vérification incorrect.");
        }
        store.set("order", {
          id: "CMD-" + Math.floor(100000 + Math.random() * 900000),
          items,
          name: val("name"),
          address: val("address"),
          date: fmtDate(date),
        });
        cart.clear();
        location.href = "/confirmation.html";
      });
    },

    confirmation() {
      const order = store.get("order", null);
      if (!order) {
        app.innerHTML = `<h1>Aucune commande</h1><a href="/index.html">Retour à l'accueil</a>`;
        return;
      }
      app.innerHTML = `<h1>Commande confirmée ✅</h1><p>Numéro : <strong>${order.id}</strong></p>
        <ul class="lines">${order.items.map((id) => `<li>${PRODUCTS[id].emoji} ${esc(PRODUCTS[id].name)}</li>`).join("")}</ul>
        <p>Livraison le ${order.date} à : ${esc(order.address)}</p><p>Merci ${esc(order.name)} !</p>
        <a class="btn" href="/index.html">Retour à l'accueil</a>`;
    },
  };

  (pages[document.body.dataset.page] || pages.home)();
  updateCount();
  setTimeout(cookieBanner, 700);
})();

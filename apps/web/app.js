/* StickerLab storefront: configurators, catalog, cart and checkout on the Medusa store API. */
(function(){
  "use strict";

  /* ---- Medusa store API ---- */
  var CFG = window.STICKERLAB_CONFIG || {};
  var API = String(CFG.medusaUrl || "").replace(/\/$/, "");

  function api(path, opts){
    opts = opts || {};
    return fetch(API + path, {
      method: opts.method || "GET",
      headers: { "content-type": "application/json", "x-publishable-api-key": CFG.publishableKey || "" },
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function(r){
      return r.json().catch(function(){ return {}; }).then(function(j){
        if (!r.ok) {
          var err = new Error(j.message || ("Помилка сервера (" + r.status + ")"));
          err.status = r.status;
          throw err;
        }
        return j;
      });
    });
  }

  var regionPromise = null;
  function getRegion(){
    if (!regionPromise) {
      regionPromise = api("/store/regions").then(function(r){
        if (!r.regions || !r.regions.length) throw new Error("Регіон магазину не налаштований");
        return r.regions[0];
      });
      regionPromise.catch(function(){ regionPromise = null; });
    }
    return regionPromise;
  }

  function escHtml(s){
    return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n){ return Math.round(Number(n) || 0) + " ₴"; }

  /* ---- catalog (moto + memes come from the admin) ---- */
  function renderGrid(container, products){
    if (!products.length) {
      container.innerHTML = '<p class="prod-empty">Скоро тут з’являться наліпки.</p>';
      return;
    }
    container.innerHTML = products.map(function(p){
      var v = (p.variants || [])[0];
      if (!v) return "";
      var price = v.calculated_price ? v.calculated_price.calculated_amount : null;
      var icon = (p.metadata && p.metadata.icon) || "🏷️";
      var art = p.thumbnail
        ? '<img src="' + escHtml(p.thumbnail) + '" alt="' + escHtml(p.title) + '" loading="lazy">'
        : escHtml(icon);
      return '<div class="prod-card">'
        + '<div class="prod-art">' + art + '</div>'
        + '<div class="prod-body"><h4>' + escHtml(p.title) + '</h4>'
        + (p.subtitle ? '<p>' + escHtml(p.subtitle) + '</p>' : "")
        + '<span class="price">' + (price == null ? "—" : money(price)) + '</span>'
        + '<button class="add-btn" type="button" data-variant="' + escHtml(v.id) + '" data-name="' + escHtml(p.title) + '">Додати в кошик</button></div>'
        + '</div>';
    }).join("");
  }

  function loadCatalog(){
    var grids = { moto: document.getElementById("motoGrid"), memes: document.getElementById("memeGrid") };
    Promise.all([getRegion(), api("/store/product-categories?fields=id,handle&limit=50")]).then(function(res){
      var region = res[0];
      var cats = res[1].product_categories || [];
      Object.keys(grids).forEach(function(handle){
        var cat = cats.find(function(c){ return c.handle === handle; });
        if (!cat) { renderGrid(grids[handle], []); return; }
        api("/store/products?limit=100&order=created_at&category_id[]=" + encodeURIComponent(cat.id)
          + "&region_id=" + encodeURIComponent(region.id)
          + "&fields=id,title,subtitle,thumbnail,metadata,*variants.calculated_price")
          .then(function(r){ renderGrid(grids[handle], r.products || []); })
          .catch(function(){ grids[handle].innerHTML = '<p class="prod-empty">Не вдалося завантажити товари.</p>'; });
      });
    }).catch(function(){
      Object.keys(grids).forEach(function(h){ grids[h].innerHTML = '<p class="prod-empty">Не вдалося з’єднатися з магазином.</p>'; });
    });
  }
  loadCatalog();

  /* ---- cart (stored in Medusa, id kept in the browser) ---- */
  var CART_KEY = "stickerlab_cart_id";
  var CART_FIELDS = "id,total,item_total,completed_at,email,*items,payment_collection.id";
  var cart = null;

  function storedCartId(){ try { return localStorage.getItem(CART_KEY); } catch(e) { return null; } }
  function storeCartId(id){ try { if (id) localStorage.setItem(CART_KEY, id); else localStorage.removeItem(CART_KEY); } catch(e) {} }

  function fetchCart(id){
    return api("/store/carts/" + encodeURIComponent(id) + "?fields=" + CART_FIELDS).then(function(r){ return r.cart; });
  }
  function loadCart(){
    var id = storedCartId();
    if (!id) { renderCart(); return Promise.resolve(null); }
    return fetchCart(id).then(function(c){
      if (c.completed_at) { storeCartId(null); cart = null; }
      else cart = c;
      renderCart();
      return cart;
    }).catch(function(){ storeCartId(null); cart = null; renderCart(); return null; });
  }
  function ensureCart(){
    if (cart && !cart.completed_at) return Promise.resolve(cart);
    return getRegion().then(function(region){
      return api("/store/carts", { method: "POST", body: { region_id: region.id } });
    }).then(function(r){ cart = r.cart; storeCartId(cart.id); return cart; });
  }
  function refreshCart(){
    if (!cart) return Promise.resolve(null);
    return fetchCart(cart.id).then(function(c){ cart = c; renderCart(); return c; });
  }

  var cartCountEl = document.getElementById("cartCount");
  var cartList = document.getElementById("cartList");
  var cartEmpty = document.getElementById("cartEmpty");
  var cartTotalSum = document.getElementById("cartTotalSum");
  var cartOverlay = document.getElementById("cartOverlay");
  var cartDrawer = document.getElementById("cartDrawer");
  var cartBtn = document.getElementById("cartBtn");
  var cartClose = document.getElementById("cartClose");
  var cartClear = document.getElementById("cartClear");
  var cartCheckout = document.getElementById("cartCheckout");

  function itemName(it){ return (it.metadata && it.metadata.label) || it.product_title || it.title; }
  function cartItemsList(){
    return (cart && cart.items ? cart.items.slice() : []).sort(function(a, b){
      return String(a.created_at).localeCompare(String(b.created_at));
    });
  }
  function cartTotal(){ return cart ? Number(cart.total) || 0 : 0; }
  function renderCart(){
    var items = cartItemsList();
    var count = items.reduce(function(sum, it){ return sum + Number(it.quantity); }, 0);
    cartCountEl.textContent = String(count);
    cartEmpty.hidden = items.length > 0;
    cartList.hidden = items.length === 0;
    cartList.innerHTML = items.map(function(it){
      var thumbs = (it.metadata && it.metadata.files || []).slice(0, 1).map(function(url){
        return '<img src="' + escHtml(url) + '" alt="" style="width:38px;height:38px;border-radius:8px;object-fit:cover;flex:none">';
      }).join("");
      return '<div class="cart-item">' + thumbs
        + '<div class="cart-item-info"><div class="cart-item-name">' + escHtml(itemName(it)) + '</div>'
        + '<div class="cart-item-meta">' + Number(it.quantity) + ' шт × ' + money(it.unit_price) + '</div></div>'
        + '<div class="cart-item-price">' + money(Number(it.unit_price) * Number(it.quantity)) + '</div>'
        + '<button type="button" class="cart-item-remove" data-id="' + escHtml(it.id) + '" aria-label="Видалити">×</button>'
        + '</div>';
    }).join("");
    cartTotalSum.textContent = money(cartTotal());
  }

  /** Adds a catalog variant. */
  function addVariant(variantId, qty){
    return ensureCart().then(function(c){
      return api("/store/carts/" + c.id + "/line-items", { method: "POST", body: { variant_id: variantId, quantity: qty } });
    }).then(refreshCart);
  }
  /** Adds a configurator item; the server calculates its price. */
  function addConfigured(config, qty, files){
    return ensureCart().then(function(c){
      return api("/store/stickerlab/carts/" + c.id + "/items", { method: "POST", body: { config: config, quantity: qty, files: files || [] } });
    }).then(refreshCart);
  }

  function openCart(){
    cartOverlay.hidden = false;
    cartDrawer.classList.add("open");
    cartDrawer.setAttribute("aria-hidden", "false");
  }
  function closeCart(){
    cartDrawer.classList.remove("open");
    cartDrawer.setAttribute("aria-hidden", "true");
    setTimeout(function(){ cartOverlay.hidden = true; }, 250);
  }

  renderCart();
  loadCart();

  var toast = document.getElementById("toast");
  var toastTimer = null;
  function showToast(msg, ms){
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ toast.classList.remove("show"); }, ms || 2200);
  }

  /** Disables a button while an async action runs. */
  function withBusy(btn, busyText, fn){
    if (btn.disabled) return;
    var old = btn.textContent;
    btn.disabled = true;
    btn.textContent = busyText;
    return Promise.resolve().then(fn).catch(function(e){
      showToast(e && e.message ? e.message : "Щось пішло не так, спробуйте ще раз", 3500);
    }).then(function(){
      btn.disabled = false;
      btn.textContent = old;
    });
  }

  document.body.addEventListener("click", function(ev){
    var btn = ev.target.closest(".add-btn");
    if (!btn) return;
    var name = btn.getAttribute("data-name") || "Товар";
    withBusy(btn, "Додаємо…", function(){
      return addVariant(btn.getAttribute("data-variant"), 1).then(function(){ showToast(name + " додано в кошик"); });
    });
  });

  cartBtn.addEventListener("click", openCart);
  cartClose.addEventListener("click", closeCart);
  cartOverlay.addEventListener("click", closeCart);
  document.addEventListener("keydown", function(ev){
    if (ev.key === "Escape" && cartDrawer.classList.contains("open")) closeCart();
  });
  cartList.addEventListener("click", function(ev){
    var btn = ev.target.closest(".cart-item-remove");
    if (!btn || !cart) return;
    btn.disabled = true;
    api("/store/carts/" + cart.id + "/line-items/" + encodeURIComponent(btn.getAttribute("data-id")), { method: "DELETE" })
      .then(refreshCart)
      .catch(function(e){ btn.disabled = false; showToast(e.message, 3500); });
  });
  cartClear.addEventListener("click", function(){
    if (!cart) return;
    var ids = cartItemsList().map(function(it){ return it.id; });
    ids.reduce(function(p, id){
      return p.then(function(){ return api("/store/carts/" + cart.id + "/line-items/" + encodeURIComponent(id), { method: "DELETE" }); });
    }, Promise.resolve()).then(refreshCart).catch(function(e){ showToast(e.message, 3500); refreshCart(); });
  });
  cartCheckout.addEventListener("click", function(){
    if (!cartItemsList().length) { showToast("Кошик порожній — обери наліпку на сайті"); return; }
    closeCart();
    openCheckout();
  });

  /* ---- photo helpers for configurator uploads ---- */
  function loadImage(src){
    return new Promise(function(resolve, reject){
      var img = new Image();
      img.onload = function(){ resolve(img); };
      img.onerror = function(){ reject(new Error("Не вдалося прочитати фото")); };
      img.src = src;
    });
  }
  /** Re-encodes a photo (max 2500 px side) so uploads stay small. */
  function shrinkPhoto(src){
    return loadImage(src).then(function(img){
      var max = 2500, w = img.naturalWidth, h = img.naturalHeight;
      var k = Math.min(1, max / Math.max(w, h));
      var c = document.createElement("canvas");
      c.width = Math.round(w * k); c.height = Math.round(h * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      var png = /^data:image\/png/.test(src);
      return { type: png ? "image/png" : "image/jpeg", data: c.toDataURL(png ? "image/png" : "image/jpeg", 0.9) };
    });
  }
  function uploadPhotos(files){
    if (!files.length) return Promise.resolve([]);
    return api("/store/stickerlab/uploads", { method: "POST", body: { files: files } }).then(function(r){
      return (r.files || []).map(function(f){ return f.url; });
    });
  }
  var menuToggle = document.getElementById("menuToggle");
  var siteNav = document.getElementById("siteNav");
  menuToggle.addEventListener("click", function(){
    var open = siteNav.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded", String(open));
  });
  siteNav.addEventListener("click", function(ev){
    if (ev.target.closest("a")) {
      siteNav.classList.remove("open");
      menuToggle.setAttribute("aria-expanded", "false");
    }
  });

  /* ---- custom sticker builder ---- */
  var preview = document.getElementById("stickerPreview");
  var layerContainer = document.getElementById("layerContainer");
  var layerPhotoInput = document.getElementById("layerPhotoInput");
  var clearLayersBtn = document.getElementById("clearLayers");
  var stickerSizeInput = document.getElementById("stickerSizeInput");
  var sizeLabel = document.getElementById("sizeLabel");
  var lamGroup = document.getElementById("lamGroup");
  var lamShine = document.getElementById("lamShine");
  var qtyVal = document.getElementById("qtyVal");
  var qtyMinus = document.getElementById("qtyMinus");
  var qtyPlus = document.getElementById("qtyPlus");
  var totalPrice = document.getElementById("totalPrice");
  var addCustom = document.getElementById("addCustom");

  var CANVAS_PX = 240;
  var state = { qty: 1, size: 5, lam: false, layers: [], selectedLayer: null };
  var BASE_PRICE = 29;
  var LAM_ADDON = 15;
  var layerSeq = 0;

  function sizeAddon(sizeCm){ return Math.max(0, (sizeCm - 3) * 6); }
  function sizeScale(sizeCm){ return Math.max(0.3, Math.min(1.6, sizeCm / 5)); }

  function escAttr2(s){ return String(s).replace(/'/g, "%27"); }

  function addImageLayer(src){
    var id = "l" + (++layerSeq);
    state.layers.push({ id: id, src: src, x: 0, y: 0, w: CANVAS_PX, h: CANVAS_PX });
    state.selectedLayer = id;
    renderLayers();
  }

  function currentScale(){ return sizeScale(state.size); }

  function onLayerPointerDown(ev){
    ev.preventDefault();
    var id = ev.currentTarget.getAttribute("data-id");
    var layer = state.layers.find(function(l){ return l.id === id; });
    if (!layer) return;
    state.selectedLayer = id;
    renderLayers();
    var startX = ev.clientX, startY = ev.clientY;
    var origX = layer.x, origY = layer.y;
    var scale = currentScale();
    function onMove(e){
      var dx = (e.clientX - startX) / scale;
      var dy = (e.clientY - startY) / scale;
      layer.x = Math.round(origX + dx);
      layer.y = Math.round(origY + dy);
      var el = layerContainer.querySelector('[data-id="' + id + '"]');
      if (el) { el.style.left = layer.x + "px"; el.style.top = layer.y + "px"; }
    }
    function onUp(){
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
    }
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
  }

  function onResizePointerDown(ev, layer){
    ev.stopPropagation();
    ev.preventDefault();
    var startX = ev.clientX;
    var origW = layer.w;
    var ratio = layer.h / layer.w;
    var scale = currentScale();
    function onMove(e){
      var dx = (e.clientX - startX) / scale;
      var newW = Math.max(24, Math.min(360, origW + dx));
      layer.w = Math.round(newW);
      layer.h = Math.round(newW * ratio);
      var el = layerContainer.querySelector('[data-id="' + layer.id + '"]');
      if (el) { el.style.width = layer.w + "px"; el.style.height = layer.h + "px"; }
    }
    function onUp(){
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
    }
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
  }

  function renderLayers(){
    layerContainer.innerHTML = "";
    state.layers.forEach(function(layer){
      var el = document.createElement("div");
      el.className = "layer" + (layer.id === state.selectedLayer ? " selected" : "");
      el.style.left = layer.x + "px";
      el.style.top = layer.y + "px";
      el.style.width = layer.w + "px";
      el.style.height = layer.h + "px";
      el.style.backgroundImage = "url('" + escAttr2(layer.src) + "')";
      el.setAttribute("data-id", layer.id);
      el.addEventListener("pointerdown", onLayerPointerDown);
      if (layer.id === state.selectedLayer) {
        var handle = document.createElement("div");
        handle.className = "layer-handle";
        handle.addEventListener("pointerdown", function(ev){ onResizePointerDown(ev, layer); });
        el.appendChild(handle);
        var del = document.createElement("div");
        del.className = "layer-del";
        del.textContent = "×";
        del.addEventListener("pointerdown", function(ev){ ev.stopPropagation(); });
        del.addEventListener("click", function(ev){
          ev.stopPropagation();
          state.layers = state.layers.filter(function(l){ return l.id !== layer.id; });
          if (state.selectedLayer === layer.id) state.selectedLayer = null;
          renderLayers();
          applyPreview();
        });
        el.appendChild(del);
      }
      layerContainer.appendChild(el);
    });
  }

  function applyPreview(){
    preview.style.transform = "scale(" + sizeScale(state.size) + ")";
    lamShine.hidden = !state.lam;
    sizeLabel.textContent = state.size + " × " + state.size + " см";
  }
  function applyPrice(){
    var unit = BASE_PRICE + sizeAddon(state.size) + (state.lam ? LAM_ADDON : 0);
    totalPrice.textContent = Math.round(unit * state.qty) + " ₴";
  }

  stickerSizeInput.addEventListener("input", function(){
    var v = parseFloat(stickerSizeInput.value);
    if (!v || v < 1) return;
    v = Math.min(30, v);
    state.size = v;
    applyPreview();
    applyPrice();
  });

  lamGroup.addEventListener("click", function(ev){
    var b = ev.target.closest(".toggle-btn");
    if (!b) return;
    lamGroup.querySelectorAll(".toggle-btn").forEach(function(x){ x.setAttribute("aria-pressed","false"); });
    b.setAttribute("aria-pressed","true");
    state.lam = b.getAttribute("data-lam") === "1";
    applyPreview();
    applyPrice();
  });

  layerPhotoInput.addEventListener("change", function(){
    var files = Array.prototype.slice.call(layerPhotoInput.files || []);
    files.forEach(function(file){
      var reader = new FileReader();
      reader.onload = function(e){
        addImageLayer(e.target.result);
        applyPreview();
      };
      reader.readAsDataURL(file);
    });
    layerPhotoInput.value = "";
  });
  clearLayersBtn.addEventListener("click", function(){
    state.layers = [];
    state.selectedLayer = null;
    renderLayers();
    applyPreview();
  });
  preview.addEventListener("pointerdown", function(ev){
    if (ev.target === preview) {
      state.selectedLayer = null;
      renderLayers();
    }
  });

  qtyMinus.addEventListener("click", function(){
    state.qty = Math.max(1, state.qty - 1);
    qtyVal.textContent = String(state.qty);
    applyPrice();
  });
  qtyPlus.addEventListener("click", function(){
    state.qty = Math.min(999, state.qty + 1);
    qtyVal.textContent = String(state.qty);
    applyPrice();
  });

  /** Renders the sticker field to a PNG layout (5x the preview size) for printing. */
  function renderLayout(){
    var K = 5, size = CANVAS_PX * K;
    var c = document.createElement("canvas");
    c.width = size; c.height = size;
    var ctx = c.getContext("2d");
    return state.layers.reduce(function(p, layer){
      return p.then(function(){
        return loadImage(layer.src).then(function(img){
          // same as background-size:cover; background-position:center
          var bw = layer.w * K, bh = layer.h * K;
          var k = Math.max(bw / img.naturalWidth, bh / img.naturalHeight);
          var sw = bw / k, sh = bh / k;
          var sx = (img.naturalWidth - sw) / 2, sy = (img.naturalHeight - sh) / 2;
          ctx.drawImage(img, sx, sy, sw, sh, layer.x * K, layer.y * K, bw, bh);
        });
      });
    }, Promise.resolve()).then(function(){ return { type: "image/png", data: c.toDataURL("image/png") }; });
  }

  addCustom.addEventListener("click", function(){
    if (!state.layers.length) { showToast("Спершу додай фото на наліпку"); return; }
    withBusy(addCustom, "Завантажуємо фото…", function(){
      var originals = state.layers.slice(0, 5).map(function(l){ return shrinkPhoto(l.src); });
      return Promise.all([renderLayout()].concat(originals))
        .then(uploadPhotos)
        .then(function(urls){
          return addConfigured({ kind: "custom", size_cm: state.size, laminated: state.lam }, state.qty, urls);
        })
        .then(function(){ showToast("Своя наліпка (" + state.qty + " шт.) додана в кошик"); });
    });
  });

  applyPreview();
  applyPrice();

  /* ---- nickname sticker builder ---- */
  var platformGroup = document.getElementById("platformGroup");
  var nickText = document.getElementById("nickText");
  var nickPreview = document.getElementById("nickPreview");
  var nickIconSlot = document.getElementById("nickIconSlot");
  var nickTextSlot = document.getElementById("nickTextSlot");
  var nickSizeGroup = document.getElementById("nickSizeGroup");
  var nickBgGroup = document.getElementById("nickBgGroup");
  var nickInkGroup = document.getElementById("nickInkGroup");
  var nickQtyVal = document.getElementById("nickQtyVal");
  var nickQtyMinus = document.getElementById("nickQtyMinus");
  var nickQtyPlus = document.getElementById("nickQtyPlus");
  var nickTotalPrice = document.getElementById("nickTotalPrice");
  var addNick = document.getElementById("addNick");

  var nickState = { size: 60, qty: 1, bg: "#8de81f", bgName: "салатовий фон", ink: "#111111", inkName: "чорний текст" };
  var NICK_PRICE = { 60: 29, 90: 39, 120: 49 };

  function applyNickText(){
    var v = nickText.value.trim().replace(/^@/, "");
    nickTextSlot.textContent = (v || "yournick").toLowerCase();
  }
  function applyNickSizeClass(){
    nickPreview.classList.remove("sz-90", "sz-120");
    if (nickState.size === 90) nickPreview.classList.add("sz-90");
    if (nickState.size === 120) nickPreview.classList.add("sz-120");
  }
  function applyNickPrice(){
    nickTotalPrice.textContent = (NICK_PRICE[nickState.size] * nickState.qty) + " ₴";
  }

  platformGroup.addEventListener("click", function(ev){
    var b = ev.target.closest(".platform-btn");
    if (!b) return;
    platformGroup.querySelectorAll(".platform-btn").forEach(function(x){ x.setAttribute("aria-pressed","false"); });
    b.setAttribute("aria-pressed","true");
    var svg = b.querySelector("svg");
    nickIconSlot.innerHTML = svg ? svg.outerHTML : "";
  });

  nickText.addEventListener("input", applyNickText);

  nickSizeGroup.addEventListener("click", function(ev){
    var b = ev.target.closest(".shape-btn");
    if (!b) return;
    nickSizeGroup.querySelectorAll(".shape-btn").forEach(function(x){ x.setAttribute("aria-pressed","false"); });
    b.setAttribute("aria-pressed","true");
    nickState.size = parseInt(b.getAttribute("data-size"), 10);
    applyNickSizeClass();
    applyNickPrice();
  });

  function pickSwatch(group, ev){
    var b = ev.target.closest(".swatch");
    if (!b) return null;
    group.querySelectorAll(".swatch").forEach(function(x){ x.setAttribute("aria-pressed","false"); });
    b.setAttribute("aria-pressed","true");
    return b;
  }
  function applyNickBg(){
    var clear = nickState.bg === "clear";
    nickPreview.classList.toggle("bg-clear", clear);
    nickPreview.style.background = clear ? "" : nickState.bg;
  }
  function applyNickInk(){
    var ig = nickState.ink === "ig";
    nickPreview.classList.toggle("ink-ig", ig);
    nickPreview.style.color = ig ? "#e1306c" : nickState.ink;
  }
  nickBgGroup.addEventListener("click", function(ev){
    var b = pickSwatch(nickBgGroup, ev);
    if (!b) return;
    nickState.bg = b.getAttribute("data-bg");
    nickState.bgName = b.getAttribute("data-name");
    applyNickBg();
  });
  nickInkGroup.addEventListener("click", function(ev){
    var b = pickSwatch(nickInkGroup, ev);
    if (!b) return;
    nickState.ink = b.getAttribute("data-ink");
    nickState.inkName = b.getAttribute("data-name");
    applyNickInk();
  });

  nickQtyMinus.addEventListener("click", function(){
    nickState.qty = Math.max(1, nickState.qty - 1);
    nickQtyVal.textContent = String(nickState.qty);
    applyNickPrice();
  });
  nickQtyPlus.addEventListener("click", function(){
    nickState.qty = Math.min(999, nickState.qty + 1);
    nickQtyVal.textContent = String(nickState.qty);
    applyNickPrice();
  });

  addNick.addEventListener("click", function(){
    var platBtn = platformGroup.querySelector('.platform-btn[aria-pressed="true"]');
    var platName = platBtn ? platBtn.getAttribute("data-platform") : "";
    var config = {
      kind: "nick", nick: nickTextSlot.textContent, platform: platName, size: nickState.size,
      background: nickState.bgName, ink: nickState.inkName
    };
    withBusy(addNick, "Додаємо…", function(){
      return addConfigured(config, nickState.qty).then(function(){
        showToast("Наліпка " + nickTextSlot.textContent + " (" + platName + ") додана в кошик");
      });
    });
  });

  var defaultPlatformBtn = platformGroup.querySelector('.platform-btn[aria-pressed="true"]');
  if (defaultPlatformBtn) {
    var svg0 = defaultPlatformBtn.querySelector("svg");
    nickIconSlot.innerHTML = svg0 ? svg0.outerHTML : "";
  }
  applyNickText();
  applyNickBg();
  applyNickInk();
  applyNickSizeClass();
  applyNickPrice();

  /* ---- round logo print builder ---- */
  var logoPhotoInput = document.getElementById("logoPhotoInput");
  var logoPhotoChip = document.getElementById("logoPhotoChip");
  var logoPhotoThumb = document.getElementById("logoPhotoThumb");
  var logoPhotoClear = document.getElementById("logoPhotoClear");
  var logoShapeGroup = document.getElementById("logoShapeGroup");
  var logoSizeGroup = document.getElementById("logoSizeGroup");
  var logoSizeLabel = document.getElementById("logoSizeLabel");
  var logoSizeCustom = document.getElementById("logoSizeCustom");
  var logoQtyVal = document.getElementById("logoQtyVal");
  var logoQtyMinus = document.getElementById("logoQtyMinus");
  var logoQtyPlus = document.getElementById("logoQtyPlus");
  var logoTotalPrice = document.getElementById("logoTotalPrice");
  var sheetGrid = document.getElementById("sheetGrid");
  var sheetMore = document.getElementById("sheetMore");
  var sheetCountLabel = document.getElementById("sheetCountLabel");
  var addLogo = document.getElementById("addLogo");

  var DEFAULT_LOGO_IMG = "assets/logo.jpg";
  var logoState = { shape: "circle", size: 30, qty: 50, photo: null };
  var SHEET_CAP = 48;

  function logoUnitPrice(){
    var size = logoState.size;
    var base = 3 + (size - 30) * 0.075;
    base = Math.max(1.5, base);
    if (logoState.shape === "square") base *= 1.12;
    if (logoState.qty >= 1000) base *= 0.55;
    else if (logoState.qty >= 500) base *= 0.65;
    else if (logoState.qty >= 200) base *= 0.8;
    return base;
  }
  function escAttr(s){ return String(s).replace(/'/g, "%27"); }
  function applyLogoSizeLabel(){
    logoSizeLabel.textContent = (logoState.shape === "square" ? "Сторона, мм" : "Діаметр, мм");
  }
  function renderSheet(){
    var img = logoState.photo || DEFAULT_LOGO_IMG;
    var px = Math.round(16 + (logoState.size / 100) * 44);
    var radius = logoState.shape === "square" ? "18%" : "50%";
    var count = Math.min(logoState.qty, SHEET_CAP);
    var html = "";
    for (var i = 0; i < count; i++){
      html += '<div class="sheet-dot" style="width:' + px + 'px;height:' + px + "px;border-radius:" + radius + ";background-image:url('" + escAttr(img) + "')\"></div>";
    }
    sheetGrid.innerHTML = html;
    var extra = logoState.qty - SHEET_CAP;
    if (extra > 0){
      sheetMore.hidden = false;
      sheetMore.textContent = "+ ще " + extra + " шт.";
    } else {
      sheetMore.hidden = true;
    }
    var dims = logoState.shape === "square" ? (logoState.size + "×" + logoState.size + " мм") : ("Ø" + logoState.size + " мм");
    sheetCountLabel.textContent = logoState.qty + " шт · " + dims;
  }
  function applyLogoPrice(){
    var total = Math.round(logoUnitPrice() * logoState.qty);
    logoTotalPrice.textContent = total + " ₴";
  }

  logoPhotoInput.addEventListener("change", function(){
    var file = logoPhotoInput.files && logoPhotoInput.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function(e){
      logoState.photo = e.target.result;
      logoPhotoThumb.src = logoState.photo;
      logoPhotoChip.hidden = false;
      renderSheet();
    };
    reader.readAsDataURL(file);
  });
  logoPhotoClear.addEventListener("click", function(){
    logoState.photo = null;
    logoPhotoInput.value = "";
    logoPhotoChip.hidden = true;
    renderSheet();
  });

  logoShapeGroup.addEventListener("click", function(ev){
    var b = ev.target.closest(".shape-btn");
    if (!b) return;
    logoShapeGroup.querySelectorAll(".shape-btn").forEach(function(x){ x.setAttribute("aria-pressed","false"); });
    b.setAttribute("aria-pressed","true");
    logoState.shape = b.getAttribute("data-shape");
    applyLogoSizeLabel();
    renderSheet();
    applyLogoPrice();
  });

  logoSizeGroup.addEventListener("click", function(ev){
    var b = ev.target.closest(".shape-btn");
    if (!b) return;
    logoSizeGroup.querySelectorAll(".shape-btn").forEach(function(x){ x.setAttribute("aria-pressed","false"); });
    b.setAttribute("aria-pressed","true");
    logoState.size = parseInt(b.getAttribute("data-size"), 10);
    logoSizeCustom.value = logoState.size;
    renderSheet();
    applyLogoPrice();
  });

  logoSizeCustom.addEventListener("input", function(){
    var v = parseInt(logoSizeCustom.value, 10);
    if (!v || v < 10) return;
    v = Math.min(200, v);
    logoState.size = v;
    logoSizeGroup.querySelectorAll(".shape-btn").forEach(function(x){ x.setAttribute("aria-pressed", String(parseInt(x.getAttribute("data-size"),10) === v)); });
    renderSheet();
    applyLogoPrice();
  });

  logoQtyMinus.addEventListener("click", function(){
    logoState.qty = Math.max(10, logoState.qty - 10);
    logoQtyVal.textContent = String(logoState.qty);
    renderSheet();
    applyLogoPrice();
  });
  logoQtyPlus.addEventListener("click", function(){
    logoState.qty = Math.min(5000, logoState.qty + 10);
    logoQtyVal.textContent = String(logoState.qty);
    renderSheet();
    applyLogoPrice();
  });

  addLogo.addEventListener("click", function(){
    var dims = logoState.shape === "square" ? (logoState.size + "×" + logoState.size + " мм") : ("Ø" + logoState.size + " мм");
    var config = { kind: "logo", shape: logoState.shape, size_mm: logoState.size, quantity: logoState.qty };
    withBusy(addLogo, logoState.photo ? "Завантажуємо лого…" : "Додаємо…", function(){
      var files = logoState.photo ? shrinkPhoto(logoState.photo).then(function(f){ return uploadPhotos([f]); }) : Promise.resolve([]);
      return files.then(function(urls){ return addConfigured(config, 1, urls); }).then(function(){
        showToast("Заявка на " + logoState.qty + " наліпок " + dims + " додана в кошик");
      });
    });
  });

  applyLogoSizeLabel();
  renderSheet();
  applyLogoPrice();

  /* ---- checkout ---- */
  var checkout = document.getElementById("checkout");
  var checkoutForm = document.getElementById("checkoutForm");
  var checkoutFormWrap = document.getElementById("checkoutFormWrap");
  var checkoutDone = document.getElementById("checkoutDone");
  var coLines = document.getElementById("coLines");
  var coTotal = document.getElementById("coTotal");
  var coSubmit = document.getElementById("coSubmit");
  var coError = document.getElementById("coError");
  var coViberSame = document.getElementById("coViberSame");
  var coViberField = document.getElementById("coViberField");
  var coCity = document.getElementById("coCity");
  var coCitySuggest = document.getElementById("coCitySuggest");
  var coWarehouse = document.getElementById("coWarehouse");
  var coWarehouseSuggest = document.getElementById("coWarehouseSuggest");
  var np = { configured: null, cityRef: null, cityName: "", warehouseRef: null, warehouseName: "", kind: "branch" };
  var coKind = document.getElementById("coKind");
  var coWarehouseLabel = document.getElementById("coWarehouseLabel");
  var KIND_TEXT = {
    branch: { label: "Відділення", placeholder: "Номер відділення або вулиця" },
    postomat: { label: "Поштомат", placeholder: "Номер поштомату, напр. 48446, або вулиця" }
  };
  coKind.addEventListener("click", function(ev){
    var b = ev.target.closest("button[data-kind]");
    if (!b) return;
    np.kind = b.getAttribute("data-kind");
    coKind.querySelectorAll("button").forEach(function(x){ x.setAttribute("aria-pressed", String(x === b)); });
    coWarehouseLabel.textContent = KIND_TEXT[np.kind].label;
    coWarehouse.placeholder = KIND_TEXT[np.kind].placeholder;
    np.warehouseRef = null;
    coWarehouse.value = "";
    if (np.cityRef) { coWarehouse.focus(); searchWarehouse(""); }
  });

  function renderSummary(){
    coLines.innerHTML = cartItemsList().map(function(it){
      return '<div class="co-line"><span>' + escHtml(itemName(it)) + '<small>' + Number(it.quantity) + ' шт × ' + money(it.unit_price) + '</small></span>'
        + '<span>' + money(Number(it.unit_price) * Number(it.quantity)) + '</span></div>';
    }).join("");
    coTotal.textContent = money(cartTotal());
  }
  function openCheckout(){
    checkoutFormWrap.hidden = false;
    checkoutDone.hidden = true;
    coError.hidden = true;
    renderSummary();
    checkout.hidden = false;
    document.body.style.overflow = "hidden";
    checkout.scrollTop = 0;
    if (np.configured === null) {
      api("/store/stickerlab/np/cities?q=").then(function(r){ np.configured = !!r.configured; }).catch(function(){ np.configured = false; });
    }
  }
  function closeCheckout(){
    checkout.hidden = true;
    document.body.style.overflow = "";
  }
  document.getElementById("checkoutClose").addEventListener("click", closeCheckout);
  document.getElementById("doneBack").addEventListener("click", closeCheckout);

  coViberSame.addEventListener("change", function(){ coViberField.hidden = coViberSame.checked; });

  /* Nova Poshta autocomplete; without an API key the fields stay free text. */
  function debounce(fn, ms){
    var t = null;
    return function(){ var args = arguments; clearTimeout(t); t = setTimeout(function(){ fn.apply(null, args); }, ms); };
  }
  function showSuggest(box, items, render, onPick){
    if (!items.length) { box.hidden = true; box.innerHTML = ""; return; }
    box.innerHTML = items.map(function(it, i){ return '<button type="button" data-i="' + i + '">' + render(it) + '</button>'; }).join("");
    box.hidden = false;
    box.onclick = function(ev){
      var b = ev.target.closest("button");
      if (!b) return;
      onPick(items[Number(b.getAttribute("data-i"))]);
      box.hidden = true;
    };
  }
  var searchCity = debounce(function(q){
    if (np.configured === false || q.length < 2) { coCitySuggest.hidden = true; return; }
    api("/store/stickerlab/np/cities?q=" + encodeURIComponent(q)).then(function(r){
      np.configured = !!r.configured;
      if (coCity.value.trim() !== q) return;
      showSuggest(coCitySuggest, r.cities || [], function(c){
        return escHtml(c.name) + '<small>' + escHtml([c.type, c.area ? c.area + " обл." : ""].filter(Boolean).join(", ")) + '</small>';
      }, function(c){
        np.cityRef = c.ref; np.cityName = c.name;
        coCity.value = c.name;
        np.warehouseRef = null; coWarehouse.value = "";
        markValid(coCity);
        coWarehouse.focus();
        searchWarehouse("");
      });
    }).catch(function(){});
  }, 250);
  var searchWarehouse = debounce(function(q){
    if (!np.configured || !np.cityRef) { coWarehouseSuggest.hidden = true; return; }
    var kind = np.kind;
    api("/store/stickerlab/np/warehouses?city_ref=" + encodeURIComponent(np.cityRef) + "&kind=" + kind + "&q=" + encodeURIComponent(q)).then(function(r){
      if (kind !== np.kind || coWarehouse.value.trim() !== q) return;
      var list = r.warehouses || [];
      if (!list.length && q) list = [{ empty: true }];
      showSuggest(coWarehouseSuggest, list, function(w){
        if (w.empty) return '<small>Нічого не знайдено' + (kind === "postomat" ? " — перевірте номер поштомату" : "") + '</small>';
        return escHtml(w.name);
      }, function(w){
        if (w.empty) return;
        np.warehouseRef = w.ref; np.warehouseName = w.name;
        coWarehouse.value = w.name;
        markValid(coWarehouse);
      });
    }).catch(function(){});
  }, 250);
  coCity.addEventListener("input", function(){ np.cityRef = null; np.warehouseRef = null; searchCity(coCity.value.trim()); });
  coWarehouse.addEventListener("input", function(){ np.warehouseRef = null; searchWarehouse(coWarehouse.value.trim()); });
  coWarehouse.addEventListener("focus", function(){ if (np.cityRef && !np.warehouseRef) searchWarehouse(coWarehouse.value.trim()); });
  document.addEventListener("click", function(ev){
    if (!ev.target.closest("#coCity, #coCitySuggest")) coCitySuggest.hidden = true;
    if (!ev.target.closest("#coWarehouse, #coWarehouseSuggest")) coWarehouseSuggest.hidden = true;
  });

  function markInvalid(input){ input.closest(".co-field").classList.add("invalid"); }
  function markValid(input){ input.closest(".co-field").classList.remove("invalid"); }
  checkoutForm.addEventListener("input", function(ev){ if (ev.target.closest(".co-field")) markValid(ev.target); });

  function normPhone(v){
    var d = String(v || "").replace(/\D/g, "");
    if (d.length === 10 && d.charAt(0) === "0") d = "38" + d;
    if (d.length === 9) d = "380" + d;
    return /^380\d{9}$/.test(d) ? "+" + d : null;
  }

  function validate(){
    var f = {
      last: document.getElementById("coLast"), first: document.getElementById("coFirst"),
      phone: document.getElementById("coPhone"), email: document.getElementById("coEmail"),
      viber: document.getElementById("coViber")
    };
    var ok = true, firstBad = null;
    function bad(input){ markInvalid(input); ok = false; firstBad = firstBad || input; }
    var nameRe = /^[A-Za-zА-Яа-яІіЇїЄєҐґ'’ʼ\- ]{2,40}$/;
    if (!nameRe.test(f.last.value.trim())) bad(f.last);
    if (!nameRe.test(f.first.value.trim())) bad(f.first);
    var phone = normPhone(f.phone.value);
    if (!phone) bad(f.phone);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.value.trim())) bad(f.email);
    var viber = coViberSame.checked ? phone : normPhone(f.viber.value);
    if (!coViberSame.checked && !viber) bad(f.viber);
    if (!coCity.value.trim() || (np.configured && !np.cityRef)) bad(coCity);
    if (!coWarehouse.value.trim() || (np.configured && !np.warehouseRef)) bad(coWarehouse);
    if (firstBad) firstBad.focus();
    return ok ? {
      last_name: f.last.value.trim(), first_name: f.first.value.trim(),
      phone: phone, email: f.email.value.trim(), viber: viber,
      city: np.cityRef ? np.cityName : coCity.value.trim(),
      warehouse: np.warehouseRef ? np.warehouseName : coWarehouse.value.trim(),
      payment: (checkoutForm.querySelector('input[name="payment"]:checked') || {}).value || "cod",
      comment: document.getElementById("coComment").value.trim()
    } : null;
  }

  checkoutForm.addEventListener("submit", function(ev){
    ev.preventDefault();
    coError.hidden = true;
    if (!cart || !cartItemsList().length) { coError.textContent = "Кошик порожній."; coError.hidden = false; return; }
    var d = validate();
    if (!d) { coError.textContent = "Перевірте виділені поля."; coError.hidden = false; return; }
    var cartId = cart.id;
    coSubmit.disabled = true;
    coSubmit.textContent = "Оформлюємо…";
    api("/store/carts/" + cartId, { method: "POST", body: {
      email: d.email,
      shipping_address: {
        first_name: d.first_name, last_name: d.last_name, phone: d.phone,
        city: d.city, address_1: d.warehouse, country_code: "ua"
      },
      metadata: {
        viber: d.viber, payment_method: d.payment, comment: d.comment || null,
        np_city_ref: np.cityRef, np_city_name: d.city,
        np_warehouse_ref: np.warehouseRef, np_warehouse_name: d.warehouse, np_warehouse_kind: np.kind
      }
    }}).then(function(){
      return api("/store/shipping-options?cart_id=" + cartId);
    }).then(function(r){
      var opt = (r.shipping_options || [])[0];
      if (!opt) throw new Error("Доставка недоступна, напишіть нам");
      return api("/store/carts/" + cartId + "/shipping-methods", { method: "POST", body: { option_id: opt.id } });
    }).then(function(){
      return fetchCart(cartId);
    }).then(function(c){
      if (c.payment_collection && c.payment_collection.id) return { payment_collection: c.payment_collection };
      return api("/store/payment-collections", { method: "POST", body: { cart_id: cartId } });
    }).then(function(r){
      return api("/store/payment-collections/" + r.payment_collection.id + "/payment-sessions", { method: "POST", body: { provider_id: "pp_system_default" } });
    }).then(function(){
      return api("/store/carts/" + cartId + "/complete", { method: "POST" });
    }).then(function(r){
      if (r.type !== "order" || !r.order) throw new Error((r.error && r.error.message) || "Не вдалося оформити замовлення");
      storeCartId(null);
      cart = null;
      renderCart();
      document.getElementById("doneTitle").textContent = "Замовлення №" + r.order.display_id + " прийнято";
      document.getElementById("doneText").textContent =
        "Дякуємо, " + d.first_name + "! Ми надіслали лист на " + d.email + " і найближчим часом напишемо у Viber (" + d.viber + "), щоб підтвердити замовлення"
        + (d.payment === "card" ? " і надіслати реквізити для оплати." : ". Оплата — при отриманні на Новій пошті.");
      checkoutFormWrap.hidden = true;
      checkoutDone.hidden = false;
      checkout.scrollTop = 0;
    }).catch(function(e){
      coError.textContent = e.message || "Не вдалося оформити замовлення. Спробуйте ще раз.";
      coError.hidden = false;
    }).then(function(){
      coSubmit.disabled = false;
      coSubmit.textContent = "Підтвердити замовлення";
    });
  });
})();

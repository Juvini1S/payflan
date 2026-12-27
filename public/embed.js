(function () {
  if (typeof window === "undefined" || window.__PAYFLAN_EMBED_LOADED__) return;
  window.__PAYFLAN_EMBED_LOADED__ = true;

  var activeBackdrop = null;
  var activeOrigin = null;

  function normalizeCheckoutUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return null;
    try {
      var parsed = new URL(rawUrl, window.location.href);
      var isLocal =
        parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
      if (parsed.protocol !== "https:" && !(isLocal && parsed.protocol === "http:")) {
        return null;
      }
      if (!parsed.pathname.startsWith("/buy/")) return null;
      parsed.searchParams.set("embed", "1");
      return parsed;
    } catch (_e) {
      return null;
    }
  }

  function closeModal() {
    if (activeBackdrop && activeBackdrop.parentNode) {
      activeBackdrop.parentNode.removeChild(activeBackdrop);
    }
    activeBackdrop = null;
    activeOrigin = null;
    document.body.style.overflow = "";
  }

  function openCheckout(rawUrl) {
    var parsed = normalizeCheckoutUrl(rawUrl);
    if (!parsed) {
      if (rawUrl) window.location.href = rawUrl;
      return;
    }

    closeModal();
    activeOrigin = parsed.origin;

    var backdrop = document.createElement("div");
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.style.cssText =
      "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,0.62);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);box-sizing:border-box;";

    var dialog = document.createElement("div");
    dialog.style.cssText =
      "position:relative;width:100%;max-width:980px;height:min(88vh,760px);background:#fafafa;border-radius:20px;overflow:hidden;box-shadow:0 24px 64px rgba(15,23,42,0.35);border:1px solid rgba(148,163,184,0.28);display:flex;flex-direction:column;";

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Close checkout");
    closeBtn.textContent = "✕";
    closeBtn.style.cssText =
      "position:absolute;top:12px;right:12px;z-index:2;width:32px;height:32px;border-radius:9999px;border:1px solid rgba(15,23,42,0.12);background:rgba(255,255,255,0.92);color:#0f172a;font-size:14px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(15,23,42,0.12);";
    closeBtn.addEventListener("click", closeModal);

    var loader = document.createElement("div");
    loader.textContent = "Loading secure checkout...";
    loader.style.cssText =
      "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;font-size:13px;font-weight:600;color:#64748b;background:#fafafa;z-index:1;";

    var iframe = document.createElement("iframe");
    iframe.src = parsed.toString();
    iframe.title = "PayFlan Secure Checkout";
    iframe.allow = "payment *";
    iframe.style.cssText =
      "width:100%;height:100%;border:0;background:transparent;position:relative;z-index:1;";
    iframe.addEventListener("load", function () {
      if (loader.parentNode) loader.parentNode.removeChild(loader);
    });

    dialog.appendChild(closeBtn);
    dialog.appendChild(loader);
    dialog.appendChild(iframe);
    backdrop.appendChild(dialog);

    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop) closeModal();
    });

    document.body.appendChild(backdrop);
    document.body.style.overflow = "hidden";
    activeBackdrop = backdrop;
  }

  document.addEventListener("click", function (ev) {
    var target = ev.target;
    if (!target || typeof target.closest !== "function") return;
    var trigger = target.closest("[data-payflan-overlay],[data-payflan-url]");
    if (!trigger) return;
    var href =
      trigger.getAttribute("data-payflan-url") || trigger.getAttribute("href");
    if (!href) return;
    ev.preventDefault();
    openCheckout(href);
  });

  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && activeBackdrop) {
      closeModal();
    }
  });

  window.addEventListener("message", function (ev) {
    if (!activeBackdrop || !activeOrigin || ev.origin !== activeOrigin) return;
    var data = ev.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "payflan:close") {
      closeModal();
    } else if (
      data.type === "payflan:redirect" &&
      typeof data.url === "string" &&
      /^https:\/\//i.test(data.url)
    ) {
      window.location.href = data.url;
    }
  });

  window.PayFlanEmbed = {
    open: openCheckout,
    close: closeModal,
  };
})();

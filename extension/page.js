(() => {
  const send = (m) => chrome.runtime.sendMessage(m);
  let cfg,
    observer,
    delay,
    seq = 0,
    stopPicker,
    stopVideo,
    seen = new WeakSet(),
    styled = new Map(),
    replaced = new Map(),
    tokens,
    queries;
  const host = location.hostname;
  const is = (h) => host === h || host.endsWith("." + h);
  const common =
    'ins.adsbygoogle,[id^="div-gpt-ad"],[data-ad-slot],.ad-banner,.ad-container,.advertisement,iframe[src*="doubleclick.net"],.adsbox,[aria-label="广告"]';
  const sites = {
    "bilibili.com":
      ".bili-video-card:has(.bili-video-card__info--ad),.ad-report,.video-page-special-card-small:has(.ad-icon)",
    "baidu.com":
      "#content_left > [data-tuiguang],#content_left > div:has([data-tuiguang]),.ec_wise_ad",
    "zhihu.com": ".Pc-card,.TopstoryItem--advertCard,.AdvertCard",
    "csdn.net":
      "#asideAd,.csdn-side-toolbar-ad,.blog-content-box + .recommend-ad-box,#blogColumnPayAdvert",
    "weibo.com": '[action-type="feed_list_item"][isad="1"],[data-adid]',
    "qq.com": ".txp_ad_link,.txp_ad_pause,.mod_ad",
    "iqiyi.com": ".iqp-ad-pause,.qy-player-ad-link",
    "youku.com": ".youku-ad-pause,.advertise-layer",
    "youtube.com":
      "ytd-ad-slot-renderer,ytd-promoted-sparkles-web-renderer,#masthead-ad,ytd-in-feed-ad-layout-renderer,.ytp-ad-overlay-container,ytd-display-ad-renderer",
  };

  // Site-specific ad containers. Keep the selector scoped to its own domain.
  Object.assign(sites, {
    "google.com":
      "#tads,#tadsb,#bottomads,[data-text-ad],.commercial-unit-desktop-top",
    "google.com.hk": "#tads,#tadsb,#bottomads,[data-text-ad]",
    "bing.com": "#b_results .b_ad,#b_context .b_ad,.b_adTop,.b_adBottom",
    "duckduckgo.com": '[data-testid="ad"],.results--ads,.result--ad',
    "yahoo.com": "#web .compAd,.searchCenterTopAds,.stream-ad",
    "sogou.com": ".biz-sponsored,.vr-ad,.ad-wrap",
    "so.com": "#e_idea_pp,#e_idea_pp_ab,#m-spread-left",
    "reddit.com":
      "shreddit-ad-post,shreddit-comments-page-ad,.promotedlink,[data-promoted=true]",
    "x.com": '[data-testid="placementTracking"]:has([data-testid="tweet"])',
    "twitter.com":
      '[data-testid="placementTracking"]:has([data-testid="tweet"])',
    "linkedin.com": ".ad-banner-container,.ad-banner,.right-rail-ad",
    "facebook.com": '[role="article"]:has(a[href*="/ads/acknowledgement/"])',
    "instagram.com": 'article:has(a[href*="/ads/whyamIseeingthis"])',
    "twitch.tv":
      '[data-a-target="video-ad-overlay"],[data-test-selector="sad-overlay"]',
    "amazon.com":
      '[data-component-type="sp-sponsored-result"],.AdHolder,#sponsoredProducts_feature_div',
    "ebay.com": ".s-item__ad-badge,.merch-module--sponsored",
    "stackoverflow.com":
      ".js-zone-container,.everyonelovesstackoverflow,#dfp-sidebar",
    "quora.com": '[data-testid="ad-unit"],.qu-display--block:has(> .AdUnit)',
    "imdb.com": '[data-testid="ad-slot"],.imdb-header__ad-slot',
    "nytimes.com": '[data-testid="ad-container"],.ad-story,.ad-top',
    "cnn.com": ".ad-slot,.ad-feedback-link,.ad-wrapper",
    "bbc.com":
      ".bbccom_advert,.bbccom_advert_placeholder,[data-component=advertisement]",
    "theguardian.com": ".ad-slot,.js-ad-slot,.ad-slot-container",
    "forbes.com": "fbs-ad,.fbs-ad,.ad-position",
    "163.com": ".ad-area,.gg-area,.post_ad,.adbox",
    "sina.com.cn": ".sinaads,.ad_blk,.ad_taobao",
    "sohu.com": ".sohuad,.ad-box,.adR",
    "douban.com": ".ad-placeholder,.dale_ad,.advert",
    "juejin.cn": ".sidebar-ad,.banner-block:has(.banner-ad),.advertisement",
    "jianshu.com": ".note-ad,.ad-container,.ad-pos",
    "cnblogs.com": "#cnblogs_ch,#cnblogs_c1,#cnblogs_c2,#ad_t2",
    "gitee.com": ".project-ad,.ad-widget",
    "segmentfault.com": ".sf-ad,.ad-wrapper",
    "douyin.com": '[data-e2e="feed-ad"],[data-e2e="video-ad"]',
    "kuaishou.com": ".ad-video-card,.ad-mark-wrap",
    "xiaohongshu.com": ".note-item:has(.ad-tag),.sponsor-card",
    "taobao.com": ".tb-p4p,.p4p-container,[data-spm=ad]",
    "tmall.com": ".p4p-container,.ald-ad",
    "jd.com": "#J_promGoodsWrap,#J_goodsList .gl-item:has(.p-promo-ad),#J_ad",
    "smzdm.com": ".feed-ad,.z-ad,.feed-block-ad",
    "hupu.com": ".ad-floor,.ad-post,.ad-wrap",
    "nga.cn": "#top_ad,.adblock-nga,.adfloor",
    "qidian.com": ".read-ad,.ad-wrap,.ad-box",
    "fanqienovel.com": ".reader-ad,.chapter-ad",
    "mgtv.com": ".mango-ad,.player-ad-pause",
    "huya.com": ".room-ad,.room-banner-ad",
    "douyu.com": ".layout-Player-ad,.PlayerToolbar-Ad,.room-ad",
    "eastmoney.com": ".em-ad,.adbox,.ggbox",
    "zol.com.cn": ".zol-ad,.ad-space,.ad-box",
    "ithome.com": ".adblock,.ad-box,.lapin",
    "weather.com": '[data-testid="Ad"],.adWrapper',
    "yandex.ru": ".serp-item:has(.Organic-Label_type_ad),.Direct",
    "naver.com": ".ad_area,.ad_banner,.power_link",
  });
  const protectedFields =
    'input[type=password],input[autocomplete="one-time-code"],input[autocomplete^="cc-"],iframe[src*="captcha"],iframe[src*="stripe.com"],[data-sitekey]';
  const protectedText =
    /验证码|安全验证|扫码登录|登录确认|确认支付|支付密码|确认订单|二次验证|captcha|verify your identity|two.factor|sign in to continue|confirm payment|checkout/i;
  const dialog =
    'dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true],.modal,.popup,.pop-up,.lightbox,.overlay,[class*="-popup"],[class*="-modal"],[id*="popup" i],[class*="Popup"],[class*="Modal"],[style*="position: fixed"],[style*="position:fixed"]';
  const obvious =
    '.ad-popup,.ad-modal,.ad-overlay,.popup-ad,.pop-ad,.advert-popup,.interstitial-ad,.ad-interstitial,.ads-popup,.ad-float,.float-ad,.floating-ad,.bottom-ad,.sticky-ad,.splash-ad,.ad-cover,.ad-mask,.ad-dialog,.ad-lightbox,.gg-popup,.hongbao-ad,[data-ad-unit],[data-ad-client],[data-advertisement],[id^="google_ads_iframe_"],iframe[src*="googlesyndication.com/"],iframe[src*="pos.baidu.com/"],iframe[src*="cpro.baidu.com/"]';
  const veil =
    ".modal-backdrop,.popup-mask,.modal-mask,.popup-backdrop,.overlay-mask,.v-modal,.van-overlay,.ant-modal-mask,.el-overlay,.mask,.backdrop";
  let popupHosts = new Set(),
    extraTokens,
    extraQueries,
    roots,
    watch,
    blockedLayers,
    unlocked;
  function guarded(el) {
    return (
      el.matches(protectedFields) ||
      !!el.querySelector(protectedFields) ||
      protectedText.test((el.textContent || "").slice(0, 1500))
    );
  }
  function popupHost(h) {
    if (!cfg?.enabled || !cfg.guard || typeof h !== "string" || h.length > 253)
      return false;
    h = h.toLowerCase().replace(/\.$/, "");
    while (h.includes(".")) {
      if (popupHosts.has(h) && !is(h)) return true;
      h = h.slice(h.indexOf(".") + 1);
    }
    return false;
  }
  document.addEventListener(
    "advoid:check-popup",
    (e) => {
      if (popupHost(e.detail)) e.preventDefault();
    },
    true,
  );
  document.addEventListener(
    "click",
    (e) => {
      const link = e.target.closest?.('a[target="_blank"][href]');
      if (link && popupHost(link.hostname)) e.preventDefault();
    },
    true,
  );
  function suppress(el) {
    if (guarded(el)) return;
    if (el.matches("dialog[open]") && el.matches(":modal")) return;
    const layer =
      el.matches(dialog) ||
      ["fixed", "absolute"].includes(getComputedStyle(el).position);
    if (layer) blockedLayers.add(el);
    hide(el);
  }
  function layers(root) {
    if (cfg.clean) root.querySelectorAll(obvious).forEach(suppress);
    if (cfg.distraction) root.querySelectorAll(noise).forEach(suppress);
    if (cfg.cookie !== "off") root.querySelectorAll(cookies).forEach(suppress);
    for (const q of extraQueries) root.querySelectorAll(q).forEach(suppress);
    if (!cfg.clean && !cfg.distraction && cfg.cookie === "off") return;
    for (const el of root.querySelectorAll(dialog)) {
      if (
        el === document.body ||
        el === document.documentElement ||
        el.matches(veil) ||
        guarded(el)
      )
        continue;
      if (el.matches("dialog[open]") && el.matches(":modal")) continue;
      const t = (el.textContent || "").trim().slice(0, 1000);
      if (
        !t ||
        el.childElementCount > 30 ||
        el.matches("header,nav,main,article,[role=navigation]")
      )
        continue;
      const ad =
        cfg.clean &&
        (/跳过广告|关闭广告|广告剩余|广告倒计时|广告将在|限时领券|领取优惠券|新人专享红包|推广广告|skip ad\b|close ad\b|advertisement closes|sponsored offer/i.test(
          t,
        ) ||
          el.querySelector(
            ':scope > .ad-banner,:scope > ins.adsbygoogle,:scope > iframe[src*="doubleclick.net"]',
          ));
      const promo =
        cfg.distraction &&
        /下载.{0,8}(?:客户端|app)|打开.{0,8}app|在.{0,8}app内打开|开启.{0,6}通知|订阅.{0,8}(?:周刊|邮件|资讯)|限时优惠|首单立减|新人礼包|参与问卷|enable notifications|allow push|sign up for (?:our|the) newsletter|subscribe to (?:our|the) newsletter|open in (?:the )?app|get \d+% off/i.test(
          t,
        );
      const consent =
        cfg.cookie !== "off" &&
        /cookie/i.test(t) &&
        /接受全部|拒绝全部|同意使用|accept all|reject all|manage preferences/i.test(
          t,
        );
      if (ad || promo || consent) suppress(el);
    }
  }
  function scrollFix() {
    for (const el of blockedLayers)
      if (!el.isConnected) blockedLayers.delete(el);
    if (!blockedLayers.size && !unlocked.size) return;
    const other = [
      ...document.querySelectorAll(
        "dialog[open],[aria-modal=true],[role=dialog],.modal,.popup",
      ),
    ].some(
      (e) =>
        !e.closest('[style*="display: none"]') &&
        getComputedStyle(e).display !== "none",
    );
    if (!blockedLayers.size || other) {
      for (const el of unlocked) {
        const fields = styled.get(el);
        if (!fields) continue;
        for (const k of ["display", "overflow-y"]) {
          const pair = fields.get(k);
          if (pair) {
            el.style.setProperty(k, ...pair);
            fields.delete(k);
          }
        }
        if (!fields.size) styled.delete(el);
      }
      unlocked.clear();
      return;
    }
    for (const el of blockedLayers) {
      for (const near of [el.previousElementSibling, el.nextElementSibling]) {
        if (
          near?.matches(veil) &&
          !near.children.length &&
          !near.textContent.trim()
        ) {
          change(near, "display", "none");
          unlocked.add(near);
        }
      }
    }
    for (const el of [document.body, document.documentElement]) {
      const st = getComputedStyle(el);
      if (
        st.overflowY === "hidden" ||
        (!st.overflowY && st.overflow === "hidden")
      ) {
        change(el, "overflow-y", "auto");
        unlocked.add(el);
      }
    }
  }
  const cookies =
    "#onetrust-banner-sdk,#onetrust-consent-sdk,#CybotCookiebotDialog,.cc-window,#cookie-banner,.cookie-banner,#cookie-law-info-bar,.qc-cmp2-container,#didomi-host,#cookie-consent,.cookie-notice,.osano-cm-window";
  const reject =
    "#onetrust-reject-all-handler,#CybotCookiebotDialogBodyButtonDecline,#didomi-notice-disagree-button,.cc-deny,.osano-cm-deny";
  const noise =
    ".newsletter-popup,#newsletter-modal,.newsletter-modal,.push-notification-popup,#onesignal-slidedown-container,.survey-popup,.floating-video,.sticky-video,.video-sticky,.download-ad,.fake-download,.app-download-popup,.open-app-banner";
  function change(el, key, v) {
    if (!styled.has(el)) styled.set(el, new Map());
    const prev = styled.get(el);
    if (!prev.has(key))
      prev.set(key, [
        el.style.getPropertyValue(key),
        el.style.getPropertyPriority(key),
      ]);
    if (
      el.style.getPropertyValue(key) !== v ||
      el.style.getPropertyPriority(key) !== "important"
    )
      el.style.setProperty(key, v, "important");
  }
  function hide(el, swap = false) {
    if (
      !el.style ||
      el === document.body ||
      el === document.documentElement ||
      el.closest("[data-advoid-art]")
    )
      return;
    if (el.matches("dialog[open]") && el.matches(":modal")) return;
    if (
      el.matches("main,html,body") ||
      el.querySelector(protectedFields) ||
      (el.matches(dialog) && guarded(el))
    )
      return;
    if (!seen.has(el)) {
      seen.add(el);
      found++;
    }
    if (!styled.has(el)) {
      const rect = swap && cfg.swap ? el.getBoundingClientRect() : null;
      if (
        rect &&
        rect.width >= 80 &&
        rect.height >= 35 &&
        rect.height < innerHeight
      ) {
        const box = document.createElement("div");
        box.dataset.advoidArt = "";
        box.style.cssText =
          "overflow:hidden;max-width:100%;width:" +
          rect.width +
          "px;height:" +
          rect.height +
          "px";
        const art = document.createElement("div");
        art.style.cssText = "height:100%;background:center/cover";
        art.style.backgroundImage = cfg.picture
          ? 'url("' + cfg.picture + '")'
          : "radial-gradient(circle at 60% 120%,#111 39%,transparent 40%),linear-gradient(140deg,#7abfc3,#ffdfad)";
        box.attachShadow({ mode: "closed" }).append(art);
        el.before(box);
        replaced.set(el, box);
      } else if (swap) {
        let p = el.parentElement;
        if (
          p &&
          p.childElementCount === 1 &&
          !p.textContent.trim() &&
          /^(ad[-_]|ads[-_]|advert|banner-ad)/i.test(p.id || p.className)
        )
          change(p, "display", "none");
      }
    }
    change(el, "display", "none");
  }
  let found = 0,
    accepted = new WeakSet();
  function scan() {
    if (!cfg?.enabled || !document.body) return;
    found = 0;
    const run = (q, swap = false) => {
      if (q) document.querySelectorAll(q).forEach((e) => hide(e, swap));
    };
    globalThis.advoidExtras?.scan(cfg, hide);
    layers(document);
    for (const root of roots)
      if (root.host.isConnected) {
        layers(root);
        if (cfg.clean)
          root.querySelectorAll(common).forEach((e) => hide(e, true));
      } else roots.delete(root);
    if (cfg.clean) {
      run(common, true);
      for (const [h, q] of Object.entries(sites)) if (is(h)) run(q, true);
      for (const q of queries) run(q, true);
    }
    if (cfg.cookie !== "off") {
      const btn = cfg.cookie === "reject" && document.querySelector(reject);
      if (
        btn &&
        !accepted.has(btn) &&
        !btn.form &&
        !btn.closest("a[href]") &&
        btn.matches('button,input[type="button"],[role="button"],.cc-deny') &&
        !/accept|allow|同意|允许/i.test(btn.textContent)
      ) {
        accepted.add(btn);
        btn.click();
      }
      if (document.querySelector(cookies)) {
        run(
          cookies +
            ",.onetrust-pc-dark-filter,#CybotCookiebotDialogBodyUnderlay",
        );
      }
    }
    scrollFix();
    if (cfg.guard) run(".fake-download,.download-ad,[data-fake-download]");
    if (found) send({ op: "hit", n: found });
    for (const [e, box] of replaced)
      if (!e.isConnected) {
        box.remove();
        replaced.delete(e);
      }
    for (const e of styled.keys()) if (!e.isConnected) styled.delete(e);
  }
  function generic(root) {
    if (!root?.matches) return;
    found = 0;
    function test(el) {
      if (
        extraTokens.has("#" + el.id) ||
        Array.from(el.classList).some((k) => extraTokens.has("." + k))
      )
        suppress(el);
      if (
        cfg.clean &&
        (tokens.has("#" + el.id) ||
          Array.from(el.classList).some((k) => tokens.has("." + k)))
      )
        hide(el, true);
    }
    function discover(el) {
      const shadow = el.shadowRoot;
      if (!shadow || roots.has(shadow)) return;
      roots.add(shadow);
      observer.observe(shadow, watch);
      shadow.querySelectorAll("*").forEach((e) => {
        test(e);
        discover(e);
      });
    }
    discover(root);
    test(root);
    root.querySelectorAll("*").forEach((el) => {
      discover(el);
      if (el.id || el.classList.length) test(el);
    });
    if (found) send({ op: "hit", n: found });
  }
  function video() {
    const clicked = new WeakSet();
    const tick = () => {
      const q = is("qq.com")
        ? ".txp_ad_skip"
        : is("iqiyi.com")
          ? ".iqp-ad-skip"
          : is("youku.com")
            ? ".youku-ad-skip"
            : null;
      const b = q && document.querySelector(q);
      if (
        b &&
        !clicked.has(b) &&
        b.getClientRects().length &&
        !/会员|VIP|购买|开通/i.test(b.textContent)
      ) {
        clicked.add(b);
        b.click();
      }
    };
    const id = setInterval(tick, 350);
    return () => {
      clearInterval(id);
    };
  }
  function start() {
    const n = ++seq;
    globalThis.advoidExtras?.stop();
    cfg = null;
    roots = new Set();
    blockedLayers = new Set();
    unlocked = new Set();
    observer?.disconnect();
    stopVideo?.();
    stopPicker?.();
    clearTimeout(delay);
    delay = null;
    for (const [el, fields] of styled)
      for (const [k, [v, p]] of fields) el.style.setProperty(k, v, p);
    for (const box of replaced.values()) box.remove();
    replaced.clear();
    styled.clear();
    send({ op: "page" }).then(({ data }) => {
      if (n !== seq || !data?.enabled) {
        if (n === seq) cfg = data;
        return;
      }
      cfg = data;
      globalThis.advoidExtras?.start(cfg);
      popupHosts = new Set(cfg.popup || []);
      const more = [...(cfg.cookieRules || []), ...(cfg.noiseRules || [])];
      extraTokens = new Set(more.filter((q) => /^[.#][\w-]+$/.test(q)));
      extraQueries = more.filter(
        (q) => !extraTokens.has(q) && CSS.supports("selector(" + q + ")"),
      );

      tokens = new Set(cfg.generic.filter((q) => /^[.#][\w-]+$/.test(q)));
      queries = [...cfg.selectors, ...cfg.generic.filter((q) => !tokens.has(q))]
        .filter((q) => CSS.supports("selector(:is(" + q + "))"))
        .map((q) => ":is(" + q + ")");
      queries = queries.length ? [queries.join(",")] : [];
      if (cfg.video && ["qq.com", "youku.com", "iqiyi.com"].some(is))
        stopVideo = video();
      let nodes = new Set();
      observer = new MutationObserver((changes) => {
        let relevant = false;
        for (const r of changes) {
          if (
            r.type === "characterData" &&
            !r.target.parentElement?.closest(dialog)
          )
            continue;
          if (r.attributeName === "style") {
            if (
              styled.get(r.target)?.has("display") &&
              r.target.style.display !== "none"
            ) {
              if (!guarded(r.target)) change(r.target, "display", "none");
            }
            if (!r.target.matches(dialog)) continue;
          }
          relevant = true;
          if (r.type === "attributes") {
            if (
              !seen.has(r.target) &&
              (extraTokens.has("#" + r.target.id) ||
                Array.from(r.target.classList).some((k) =>
                  extraTokens.has("." + k),
                ) ||
                tokens.has("#" + r.target.id) ||
                Array.from(r.target.classList).some((k) => tokens.has("." + k)))
            )
              nodes.add(r.target);
          } else
            for (const child of r.addedNodes)
              if (child.nodeType === 1) nodes.add(child);
        }
        if (relevant && !delay)
          delay = setTimeout(() => {
            delay = null;
            if (nodes.size > 80) generic(document.body);
            else for (const el of nodes) if (el.isConnected) generic(el);
            nodes.clear();
            scan();
          }, 180);
      });
      watch = {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
        attributeFilter: [
          "id",
          "class",
          "role",
          "aria-modal",
          "open",
          "data-ad-slot",
          "data-ad-unit",
          "style",
        ],
      };
      observer.observe(document, watch);
      generic(document.body);
      scan();
    });
  }
  function path(el) {
    let parts = [];
    while (el && el !== document.body) {
      if (
        el.id &&
        !/[\r\n]/.test(el.id) &&
        document.querySelectorAll("#" + CSS.escape(el.id)).length === 1
      ) {
        parts.unshift("#" + CSS.escape(el.id));
        break;
      }
      const k = [...el.parentElement.children].indexOf(el) + 1;
      parts.unshift(el.localName + ":nth-child(" + k + ")");
      el = el.parentElement;
    }
    if (el === document.body) parts.unshift("body");
    return parts.join(" > ");
  }
  function pick(temporary = false) {
    stopPicker?.();
    let el, old, priority;
    const info = document.createElement("div");
    info.style.cssText =
      "position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;padding:12px 18px;background:#111;color:white;pointer-events:none;font:14px sans-serif";
    info.textContent = temporary
      ? "AdVoid　点击临时移除　·　刷新后恢复"
      : "AdVoid　点击屏蔽元素　·　Esc 退出";
    document.documentElement.append(info);
    function clear() {
      if (el) el.style.setProperty("outline", old, priority);
      el = null;
    }
    function move(e) {
      clear();
      if (
        !e.target.style ||
        [document.body, document.documentElement].includes(e.target)
      )
        return;
      el = e.target;
      old = el.style.outline;
      priority = el.style.getPropertyPriority("outline");
      el.style.setProperty("outline", "3px solid #ff583a", "important");
    }
    function click(e) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!el || !e.isTrusted) return;
      if (temporary) {
        const target = el;
        stopPicker();
        change(target, "display", "none");
        return;
      }
      const q = path(el);
      stopPicker();
      send({ op: "pick", q }).then((r) => {
        if (r.error) alert(r.error);
      });
    }
    function key(e) {
      if (e.key === "Escape") stopPicker();
    }
    stopPicker = () => {
      clear();
      info.remove();
      removeEventListener("mouseover", move, true);
      removeEventListener("click", click, true);
      removeEventListener("keydown", key, true);
    };
    addEventListener("mouseover", move, true);
    addEventListener("click", click, true);
    addEventListener("keydown", key, true);
  }
  chrome.runtime.onMessage.addListener((m, s, reply) => {
    if (m.op === "picker" || m.op === "zap") {
      pick(m.op === "zap");
      reply(true);
    }
    if (m.op === "revision") {
      start();
      reply(true);
    }
  });
  start();
})();

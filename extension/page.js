(() => {
  const send = (m) => chrome.runtime.sendMessage(m);
  let cfg,
    observer,
    delay,
    seq = 0,
    stopPicker,
    skipControl,
    seen = new WeakSet(),
    styled = new Map(),
    replaced = new Map(),
    tokens,
    queries;
  // Same bucket hash as worker.js. Delimited equality keeps collisions exact.
  function lookup(rows, local = [], skip = []) {
    const direct = new Set(local);
    if (!rows.length) return direct;
    const tables = rows.map((text) => text.split("\n")),
      exclude = new Set(skip);
    return {
      has(key) {
        if (direct.size && direct.has(key)) return true;
        if (
          (exclude.size && exclude.has(key)) ||
          key.includes("|") ||
          key.includes("\n")
        )
          return false;
        let h = 0;
        for (let i = 0; i < key.length; i++)
          h = (Math.imul(h, 31) + key.charCodeAt(i)) | 0;
        const needle = "|" + key + "|";
        for (const table of tables)
          if (table[h & (table.length - 1)].includes(needle)) return true;
        return false;
      },
    };
  }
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

  // Resolve once per document. Scope each marker to a known ad slot or card.
  const moreSites = {
    "autohome.com.cn":
      '[data-home-ad-id],.adv_native_slider,[id$="-ad"]:has([data-adparent]),#op-video-ad,.koubei-ad:has([data-adparent]),#dealer-ad,#car-mall-ad,#usedcar-ad',
    "thepaper.cn": '.se_ad[id^="rt_ad"],[data-ad-position]',
    "weather.com":
      '.adContainer[aria-label="Advertisement"],[data-testid="AdSlot"]',
    "douban.com":
      '[id^="dale_"][id$="_ad"],[id^="dale_"][id*="_banner"],.douban-ad',
    "sina.com.cn":
      '.top-ads:has(ins.sinaads),div[id^="ad_"]:has(> ins.sinaads),.list-a-ad[data-sudaclick$="_tg"],#hot_list_ad',
    "smzdm.com":
      ".app-shell-ad-left,.app-shell-ad-right,.feed-row-wide:has(.feed-ad-mark)",
    "techradar.com": '.ad-unit,[data-component="ad-unit"],.ad-unit-wrapper',
    "tomshardware.com": '.ad-unit,.ad-unit-wrapper,[data-component="ad-unit"]',
    "cnet.com": ".c-adDisplay,.c-adContainer,[data-ad-unit-path]",
    "ifeng.com": '[id^="ifeng-ad-"],.ad_ifeng,.ad-phoenix',
    "pconline.com.cn": '.pc-ad,.pconline-ad,[id^="pconline_ad"]',
    "oschina.net": ".ad-wrap,.advertisement-box,.ad-item",
    "36kr.com": ".kr-ad,.kr-flow-bar-ad,.article-item-ad,.ad-banner-container",
    "msn.com": 'msft-article-ad,msn-ad,cs-native-ad,[data-t="nativead"]',
    "engadget.com": ".ad-placeholder,[data-ad-unit-path],.ad-slot",
    "speedtest.net": ".ad-space,.ad-container,.ad-vertical,.ad-horizontal",
    "fandom.com":
      ".top-ads-container,.bottom-ads-container,.gpt-ad,.incontent-ad,.rail-module.ad-slot",
    "wikia.com": ".gpt-ad,.incontent-ad",
    "espn.com": ".ad-slot,.AdWrapper,.ad-banner-wrapper",
    "reuters.com":
      '[data-testid="advertisement"],[data-testid="ad-container"],.ad-slot',
    "bloomberg.com": '[data-component="ad"],.ad-container,.ad-slot',
    "washingtonpost.com": '[data-qa="ad-slot"],[data-qa="inline-ad"],.ad-slot',
    "foxnews.com": ".ad-container,.ad-unit,.ad-section",
    "qunar.com": ".qunar-ad,.ad-float-box",
    "baidu.com":
      '#content_left > :is(.result,.c-container,.result-op):has(a[href^="https://www.baidu.com/baidu.php?"]),#content_left > [data-tuiguang],#content_left .ec-tuiguang,.ec-tuiguang-container,.ec-result,.ec-pc-ad',
    "tieba.baidu.com":
      '.j_thread_list:has(.threadlist_ad),.l_post:has(.j_ad_btn),.j_thread_list[data-is-ad="1"],.fengchao-wrap,.threadlist_bright .commercial',
    "bing.com":
      '#b_results > li:has(.b_adlabel),#b_results > li:has([data-bm="ad"]),.b_adSlug,.b_adTile,[data-tag="ads"]',
    "sogou.com": "#main .vrwrap:has(.ad-declare),.sponsored-result",
    "duckduckgo.com":
      '[data-testid="result"]:has([data-testid="ad-label"]),[data-testid="ad-result"]',
    "bilibili.com":
      '.feed-card:has(.bili-video-card__info--ad),.bili-video-card:has(.bili-video-card__info--ad-logo),.bili-video-card:has(a[href*="//cm.bilibili.com/"]),.bili-feed-card:has(.bili-video-card__info--ad),.video-page-card-small:has(.ad-badge),.bili-dyn-item:has(.bili-dyn-ads),.bpx-player-ad-wrap,.bpx-player-ad-pause,.bili-live-room-ad',
    "zhihu.com":
      ".TopstoryItem:has(.AdvertCard),.List-item:has(.Pc-word),.SearchResult-Card:has(.AdvertCard),.Question-sideColumn .Pc-card,.RichContent-ad,.Post-SideActions-ad",
    "csdn.net":
      '.recommend-item-box:has(.recommend-ad),.recommend-item-box[data-type="ad"],.csdn-ad-box,.article-ad-box,.blog-ad-box',
    "juejin.cn":
      ".entry-list .item:has(.advertisement),.entry-list .item:has(.advertisement-card),.sidebar-block:has(.banner-ad)",
    "qq.com":
      ".txp_ad_container,.txp_ad_pause_wrap,.txp_ad_suspended,.txp_ad_corner,.txp_ad_popup",
    "youku.com": ".youku-ad-layer,.youku-player-ad-overlay,.yk-ad-pause",
    "iqiyi.com": ".iqp-ad-overlay,.iqp-ad-corner,.iqp-ad-pause-container",
    "douyu.com": ".PlayerToolbar-Advert,.layout-Player-advert,.room-ad-banner",
    "huya.com": ".room-advert,.player-ad-pause,.room-ad-box",
    "youtube.com":
      "ytd-rich-item-renderer:has(ytd-promoted-video-renderer),ytd-rich-item-renderer:has(ytd-promoted-sparkles-web-renderer),ytd-rich-item-renderer:has(ytd-ad-slot-renderer),ytd-rich-item-renderer:has(ytd-in-feed-ad-layout-renderer),ytd-promoted-sparkles-text-search-renderer,ytm-promoted-video-renderer,ytd-action-companion-ad-renderer",
    "jd.com":
      '#J_goodsList .gl-item:has(.p-ad-icon),.gl-item[data-is-ad="1"],#J_promGoodsWrap,#J_sideAd',
    "taobao.com": "[data-p4p-id],.item:has(.icon-p4p),.p4p-item",
    "reddit.com":
      'shreddit-post[promoted="true"],shreddit-ad-post,shreddit-comment-ad,shreddit-display-ad',
    "linkedin.com":
      ".feed-shared-update-v2:has(.feed-shared-actor__sponsored),.feed-shared-update-v2:has([data-ad-tracking-id])",
    "x.com":
      'article[data-testid="tweet"]:has([data-testid="promotedIndicator"])',
    "weibo.com":
      'article:has([action-type="feed_list_ad"]),article:has(.woo-ad-icon)',
    "xiaohongshu.com":
      '.note-item:has(.sponsor-tag),.note-item:has([data-is-ad="true"])',
  };
  const siteQueries = [sites, moreSites].flatMap((map) =>
    Object.entries(map)
      .filter(([h]) => is(h))
      .map(([, q]) => q),
  );
  if (
    /(^|\.)google\.(?:com(?:\.hk|\.tw|\.au|\.sg|\.br|\.mx|\.tr)?|co\.(?:uk|jp|in|kr|nz|id)|ca|de|fr|it|es|nl|ch|at|pl)$/.test(
      host,
    )
  ) {
    siteQueries.push(
      '#tads,#tadsb,#bottomads,[data-text-ad],#search [data-ta-slot],#rso [data-text-ad],#center_col [data-pla-slot],.commercial-unit-desktop-top,.commercial-unit-desktop-rhs,[data-attrid="Ads"]',
    );
  }

  // Only consider short badges in site-specific metadata, never article text.
  const badgeRules = [
    [
      "techradar.com",
      ".wdn-listv2-item",
      ".listing__text--sponsored .listing__text--sponsorship-disclaimer",
    ],
    [
      "baidu.com",
      "#content_left > .result,#content_left > .c-container,#content_left > .result-op",
      ".c-color-gray,.c-color-gray2,.ec-ad-label,.c-label",
    ],
    ["bing.com", "#b_results > li", ".b_adSlug,.b_adlabel"],
    [
      "bilibili.com",
      ".bili-video-card,.bili-dyn-item,.video-page-card-small",
      ".bili-video-card__info--badge,.bili-video-card__info--tag,.bili-dyn-title__badge,.bili-video-card__info--icon",
    ],
    ["xiaohongshu.com", ".note-item", ".note-tag,.ad-tag,.sponsor-tag"],
    [
      "zhihu.com",
      ".TopstoryItem,.SearchResult-Card",
      ".ContentItem-meta,.ContentItem-label,.KfeCollection-Label",
    ],
    ["weibo.com", "article", ".woo-tag-main,.woo-box-label"],
    [
      "douyin.com",
      '[data-e2e="feed-active-video"],[data-e2e="feed-video"]',
      '[data-e2e="video-tag"],[data-e2e="ad-label"]',
    ],
    [
      "linkedin.com",
      ".feed-shared-update-v2",
      ".update-components-actor__sub-description,.feed-shared-actor__sub-description",
    ],
    [
      "tiktok.com",
      '[data-e2e="recommend-list-item-container"]',
      '[data-e2e="video-ad-label"]',
    ],
    ["ebay.com", ".s-item,.s-card", ".s-item__ad-badge,.s-card__ad-badge"],
    [
      "reddit.com",
      "shreddit-post",
      '[slot="promoted-label"],[data-testid="promoted-label"]',
    ],
    ["csdn.net", ".recommend-item-box", ".recommend-tag,.ad-label"],
    ["juejin.cn", ".entry-list .item", ".advertisement-label,.item-badge"],
    ["jd.com", ".gl-item", ".p-promo-flag,.p-ad-label"],
    ["taobao.com", ".item,[data-item-id]", ".p4p-tag,.ad-tag"],
  ].filter(([h]) => is(h));
  if (
    /(^|\.)amazon\.(?:com(?:\.au|\.br|\.mx|\.tr)?|co\.uk|co\.jp|co\.za|ca|in|de|fr|it|nl|es|pl|se|sg|ae|sa|ie|be|eg|cn)$/.test(
      host,
    )
  )
    badgeRules.push([
      host,
      '[data-component-type="s-search-result"],.s-result-item',
      ".a-color-secondary,.puis-sponsored-label-text,.s-sponsored-label-text",
    ]);
  const badgeText =
    /^(?:广告|廣告|推广|推廣|赞助|贊助|赞助内容|贊助內容|商业推广|品牌推广|ad|ads|advertisement|promoted|sponsored|gesponsert|sponsorisé|sponsorizzato|patrocinado|スポンサー)$/i;
  const badgeSelector = badgeRules.map(([, , q]) => q).join(",");
  function promotedCards(root) {
    for (const [, container, label] of badgeRules) {
      for (const badge of root.querySelectorAll(label)) {
        const raw = badge.getAttribute("aria-label") || badge.textContent;
        if (
          !raw ||
          raw.length > 60 ||
          (!(is("techradar.com") && /\bsponsored\b/i.test(raw)) &&
            !badgeText.test(
              raw.replace(/[\s\u200b-\u200f\ufeff]+/g, " ").trim(),
            ))
        )
          continue;
        const card = badge.closest(container);
        if (
          !card ||
          badge.closest(
            "h1,h2,h3,[contenteditable=true],.article-content,.comment-content",
          ) ||
          guarded(card)
        )
          continue;
        hide(card);
      }
    }
  }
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
  // Bilibili teleports the expanded card to body. The hover card and
  // collapsed ad icon stay in the toolbar. Leave adjacent controls intact.
  const biliHome = host === "www.bilibili.com" || host === "bilibili.com";
  function hideBiliPromo(el) {
    const wrapper = el.closest(".adcard, .fixed-card");
    const target =
      wrapper &&
      (wrapper.matches(".fixed-card") ||
        wrapper.querySelector(
          ":scope > .fixed-card-inner > .palette-button-adcard",
        ))
        ? wrapper
        : el;
    hide(target);
  }
  const biliPromoSelector =
    ".palette-button-adcard, .fixed-card .btn-ad:has(.ad-img)";
  function layers(root) {
    if (cfg.sponsored && badgeRules.length) promotedCards(root);
    if (cfg.clean)
      root
        .querySelectorAll(
          'iframe[title="Advertisement" i],iframe[title="广告"],iframe[id^="aswift_"],iframe[name^="google_ads_iframe_"],iframe[data-ad-slot],iframe[src*="//securepubads.g.doubleclick.net/"],iframe[src*="//tpc.googlesyndication.com/"],iframe[src*="//adservice.google.com/"],iframe[src*="//cpro.baidustatic.com/"],iframe[src*="//adclick.g.doubleclick.net/"],[data-ad-slot-id],[data-google-query-id][id^="div-gpt-"],[data-ad-format][data-ad-client]',
        )
        .forEach(suppress);
    if (biliHome && cfg.clean)
      root.querySelectorAll(biliPromoSelector).forEach(hideBiliPromo);
    if (cfg.clean) select(root, obvious, suppress);
    if (cfg.distraction) select(root, noise, suppress);
    if (cfg.cookie !== "off") select(root, cookies, suppress);
    for (const q of extraQueries) select(root, q, suppress);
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
      // Image-only overlays may expose the ad label only on the close button.
      // Hiding the layer avoids triggering a click or opening an ad link.
      if (
        cfg.clean &&
        !el.matches("header,nav,main,article,[role=navigation]")
      ) {
        const close = el.querySelector(
          '[aria-label="关闭广告"],[aria-label="關閉廣告"],[aria-label="Close ad" i],[aria-label="Dismiss ad" i],[title="关闭广告"],[title="Close ad" i]',
        );
        if (
          close?.closest(dialog) === el &&
          !el.querySelector(
            "form,input,textarea,video,[contenteditable=true]",
          ) &&
          el.querySelector("img,iframe,picture,[data-ad-slot]")
        ) {
          suppress(el);
          continue;
        }
      }
      const t = (el.textContent || "").trim().slice(0, 1000);
      if (
        !t ||
        el.childElementCount > 30 ||
        el.matches("header,nav,main,article,[role=navigation]")
      )
        continue;
      const ad =
        cfg.clean &&
        (/跳过广告|关闭广告|关闭此广告|关闭此推广|跳過廣告|關閉廣告|廣告倒數|广告剩余|广告倒计时|广告将在|限时领券|领取优惠券|新人专享红包|推广广告|skip ad\b|close (?:this )?ad(?:vertisement)?\b|dismiss (?:this )?ad\b|advertisement closes|sponsored offer/i.test(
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
  let matched = new Set(),
    temporaryHidden = new WeakSet();
  function change(el, key, v) {
    if (key === "display") matched.add(el);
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
      el.closest("svg defs, svg symbol") ||
      el === document.body ||
      el === document.documentElement ||
      el.closest("[data-advoid-art]")
    )
      return;
    if (el.matches("dialog[open]") && el.matches(":modal")) return;
    if (
      el.matches("main,html,body") ||
      el.matches(protectedFields) ||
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
      }
    }
    if (swap && !replaced.has(el)) {
      let p = el.parentElement;
      if (
        p &&
        p.childElementCount === 1 &&
        !p.textContent.trim() &&
        /^(ad[-_]|ads[-_]|advert|banner-ad)/i.test(p.id || p.className)
      )
        change(p, "display", "none");
    }
    change(el, "display", "none");
  }
  let found = 0,
    accepted = new WeakSet();
  // querySelectorAll excludes its scope element, which can itself be an ad.
  function select(root, q, fn) {
    if (root.matches?.(q)) fn(root);
    root.querySelectorAll(q).forEach(fn);
  }
  function scan(cards = null) {
    if (!cfg?.enabled || !document.body) return;
    found = 0;
    // A virtualized list may reuse the same node for a different item.
    // Re-evaluate existing hidden tokens without walking the full DOM again.
    matched.clear();
    const affected = (el) =>
      !cards || !el.isConnected || cards.some((card) => card.contains(el));
    if (!cards) blockedLayers.clear();
    for (const el of styled.keys())
      if (el.isConnected && !unlocked.has(el) && affected(el)) testToken(el);
    const run = (q) => document.querySelectorAll(q).forEach((e) => hide(e));
    const visit = (root) => {
      layers(root);
      if (cfg.clean)
        for (const q of [common, ...siteQueries, ...queries])
          select(root, q, (e) => hide(e, true));
      if (cfg.guard)
        select(root, ".fake-download,.download-ad,[data-fake-download]", (e) =>
          hide(e),
        );
    };
    if (cards) {
      for (const card of cards) visit(card);
    } else {
      skipControl?.refresh();
      globalThis.advoidExtras?.scan(cfg, hide);
      visit(document);
      for (const root of roots)
        if (root.host.isConnected) visit(root);
        else roots.delete(root);
    }
    if (!cards && cfg.cookie !== "off") {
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

    for (const [el, fields] of styled) {
      if (
        !fields.has("display") ||
        !affected(el) ||
        unlocked.has(el) ||
        (el.isConnected && (matched.has(el) || temporaryHidden.has(el)))
      )
        continue;
      if (
        el.style.display === "none" &&
        el.style.getPropertyPriority("display") === "important"
      )
        el.style.setProperty("display", ...fields.get("display"));
      fields.delete("display");
      if (!fields.size) styled.delete(el);
      replaced.get(el)?.remove();
      replaced.delete(el);
    }
    scrollFix();
    if (found) send({ op: "hit", n: found });
    for (const [e, box] of replaced)
      if (!e.isConnected) {
        box.remove();
        replaced.delete(e);
      }
    for (const e of styled.keys()) if (!e.isConnected) styled.delete(e);
  }
  // Feeds reuse the same classes thousands of times. Cache both hits and
  // misses, never DOM nodes or arbitrary long class strings.
  const classCache = new Map();
  function classBits(name) {
    const cached = classCache.get(name);
    if (cached !== undefined) return cached;
    const token = "." + name;
    const bits =
      (extraTokens.has(token) ? 1 : 0) |
      (cfg.clean && tokens.has(token) ? 2 : 0);
    if (name.length <= 96) {
      if (classCache.size >= 256) classCache.clear();
      classCache.set(name, bits);
    }
    return bits;
  }
  function testToken(el) {
    let mask = 0;
    if (el.id) {
      const id = "#" + el.id;
      if (extraTokens.has(id)) mask |= 1;
      if (cfg.clean && tokens.has(id)) mask |= 2;
    }
    const names = el.getAttribute("class");
    if (names) {
      // Avoid materializing DOMTokenList wrappers for repeated simple classes.
      if (!/[\t\n\f\r ]/.test(names)) mask |= classBits(names);
      else
        for (const name of el.classList) {
          mask |= classBits(name);
          if (mask === 3) break;
        }
    }
    if (mask & 1) suppress(el);
    if (mask & 2) hide(el, true);
  }
  function generic(root) {
    if (!root?.matches) return;
    found = 0;
    function discover(el) {
      const shadow = el.shadowRoot;
      if (!shadow || roots.has(shadow)) return;
      roots.add(shadow);
      observer.observe(shadow, watch);
      walk(shadow);
    }
    function walk(parent) {
      const walker = document.createTreeWalker(parent, NodeFilter.SHOW_ELEMENT);
      for (let el = walker.nextNode(); el; el = walker.nextNode()) {
        discover(el);
        if (el.id || el.hasAttribute("class")) testToken(el);
      }
    }
    discover(root);
    testToken(root);
    if (root.childElementCount) walk(root);
    if (found) send({ op: "hit", n: found });
  }
  function video() {
    const q = is("qq.com")
      ? ".txp_ad_skip"
      : is("iqiyi.com")
        ? ".iqp-ad-skip"
        : ".youku-ad-skip";
    let button = null,
      clicked = false;
    function attempt() {
      if (
        !button?.isConnected ||
        clicked ||
        button.disabled ||
        button.closest(
          "a,form,[hidden],[aria-disabled=true],[aria-hidden=true]",
        ) ||
        /会员|VIP|购买|开通|付费/i.test(button.textContent) ||
        !button.getClientRects().length ||
        getComputedStyle(button).visibility === "hidden"
      )
        return;
      clicked = true;
      button.click();
    }
    const size =
      typeof ResizeObserver === "function" ? new ResizeObserver(attempt) : null;
    const state = new MutationObserver(attempt);
    function stop() {
      size?.disconnect();
      state.disconnect();
      button = null;
      clicked = false;
    }
    return {
      stop,
      refresh() {
        const next = document.querySelector(q);
        if (next !== button) {
          stop();
          if (!next) return;
          button = next;
          size?.observe(button);
          state.observe(button, {
            attributes: true,
            attributeFilter: [
              "class",
              "hidden",
              "disabled",
              "aria-disabled",
              "aria-hidden",
              "style",
            ],
            characterData: true,
            childList: true,
            subtree: true,
          });
        }
        attempt();
      },
    };
  }
  function start() {
    const n = ++seq;
    globalThis.advoidExtras?.stop();
    cfg = null;
    classCache.clear();
    tokens = extraTokens = queries = extraQueries = null;
    popupHosts = new Set();
    matched.clear();
    temporaryHidden = new WeakSet();
    roots = new Set();
    blockedLayers = new Set();
    unlocked = new Set();
    observer?.disconnect();
    observer = null;
    skipControl?.stop();
    skipControl = null;
    stopPicker?.();
    stopPicker = null;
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
      cfg = { ...data };
      globalThis.advoidExtras?.start(cfg);
      popupHosts = lookup(cfg.popupKeys ? [cfg.popupKeys] : [], cfg.popup);
      const more = [...(cfg.cookieRules || []), ...(cfg.noiseRules || [])];
      extraTokens = lookup(
        cfg.extraKeys || [],
        more.filter((q) => /^[.#][\w-]+$/.test(q)),
        cfg.extraSkip,
      );
      extraQueries = more.filter(
        (q) => !extraTokens.has(q) && CSS.supports("selector(" + q + ")"),
      );

      tokens = lookup(
        cfg.tokenKeys ? [cfg.tokenKeys] : [],
        cfg.generic.filter((q) => /^[.#][\w-]+$/.test(q)),
        cfg.tokenSkip,
      );
      queries = [...cfg.selectors, ...cfg.generic.filter((q) => !tokens.has(q))]
        .filter((q) => CSS.supports("selector(:is(" + q + "))"))
        .map((q) => ":is(" + q + ")");
      queries = queries.length ? [queries.join(",")] : [];
      if (cfg.video && ["qq.com", "youku.com", "iqiyi.com"].some(is))
        skipControl = video();
      const nodes = new Set(),
        dirty = new Set(),
        attributes = new Set();
      // Local batches are limited to independent content cards. Keep the full
      // path for global actions, custom CSS and selectors spanning containers.
      // On sites without structural rules, ordinary list items are independent.
      // Let custom selectors, mailbox/player logic and popup recovery stay global.
      const independent =
        !siteQueries.length &&
        !badgeRules.length &&
        !cfg.selectors.length &&
        !extraQueries.length &&
        ![
          "mail.google.com",
          "mail.yahoo.com",
          "outlook.live.com",
          "outlook.office.com",
          "twitch.tv",
          "facebook.com",
          "instagram.com",
          "x.com",
          "twitter.com",
        ].some(is);
      const boundary =
        [
          [
            "bilibili.com",
            ".feed-card,.bili-feed-card,.bili-video-card,.bili-dyn-item,.video-page-card-small",
          ],
          ["csdn.net", ".recommend-item-box"],
          ["juejin.cn", ".entry-list .item"],
          ["techradar.com", ".wdn-listv2-item"],
          ["tiktok.com", '[data-e2e="recommend-list-item-container"]'],
          [
            "douyin.com",
            '[data-e2e="feed-active-video"],[data-e2e="feed-video"]',
          ],
        ].find(([site]) => is(site))?.[1] ||
        (independent ? "article,li,[role=article],[role=listitem]" : null);
      const local =
        boundary &&
        !cfg.hasCustom &&
        !cfg.social &&
        !cfg.swap &&
        cfg.cookie !== "reject" &&
        ![...cfg.selectors, ...extraQueries].some((q) =>
          /:has\(|:nth-|:last-|:first-|:only-|[~]/.test(q),
        );
      for (const key of [
        "tokenKeys",
        "extraKeys",
        "popupKeys",
        "tokenSkip",
        "extraSkip",
        "generic",
        "selectors",
        "cookieRules",
        "noiseRules",
        "popup",
      ])
        delete cfg[key];
      let full = false;
      function track(record) {
        if (full) return;
        if (
          !local ||
          roots.size ||
          blockedLayers.size ||
          unlocked.size ||
          dirty.size >= 16
        ) {
          full = true;
          return;
        }
        const target =
          record.target.nodeType === 1
            ? record.target
            : record.target.parentElement;
        let card = target?.closest(boundary);
        // Appending siblings changes the list, not the cards already rendered.
        // Mixed inserts, removals and moves still need the global recovery pass.
        if (
          !card &&
          record.type === "childList" &&
          !record.removedNodes.length &&
          !record.nextSibling &&
          record.addedNodes.length &&
          record.addedNodes.length + dirty.size <= 16 &&
          target?.isConnected &&
          !target.closest(dialog) &&
          !target.closest('[style*="display: none"]')
        ) {
          for (const node of record.addedNodes) {
            if (node.nodeType === 3 && !node.data.trim()) continue;
            if (
              node.nodeType !== 1 ||
              !node.isConnected ||
              !node.matches(boundary) ||
              node.matches(dialog) ||
              node.querySelector(dialog) ||
              styled.has(node)
            ) {
              full = true;
              return;
            }
            dirty.add(node);
          }
          return;
        }
        if (!card || !card.isConnected || card.closest(dialog)) {
          full = true;
          return;
        }
        if (dirty.has(card)) return;
        if (
          independent &&
          (card.closest(cookies) ||
            card.parentElement?.closest(
              "[data-advoid-art],.ad-container,.ad-banner,[data-ad-slot]",
            ))
        ) {
          full = true;
          return;
        }
        // A sponsored video can hide its enclosing feed slot.
        if (is("bilibili.com"))
          card = card.closest(".feed-card,.bili-feed-card") || card;
        if (
          card.parentElement?.closest(boundary) ||
          card.parentElement?.closest('[style*="display: none"]')
        ) {
          full = true;
          return;
        }
        dirty.add(card);
      }
      observer = new MutationObserver((changes) => {
        let relevant = false;
        if (biliHome && cfg.clean) {
          // Vue mounts the two cards independently. Catch inserts before the
          // normal 180 ms batch without rescanning the recommendation grid.
          found = 0;
          for (const record of changes) {
            if (record.type !== "childList") continue;
            for (const node of record.addedNodes) {
              if (node.nodeType !== 1 || !node.isConnected) continue;
              if (node.matches(biliPromoSelector)) hideBiliPromo(node);
              else if (node.childElementCount)
                node.querySelectorAll(biliPromoSelector).forEach(hideBiliPromo);
            }
          }
          if (found) send({ op: "hit", n: found });
        }
        let lastTextTarget = null;
        for (const r of changes) {
          // A text-for-text replacement (clocks, subtitles, counters) cannot
          // affect :empty. Preserve text-sensitive badge, guard and popup checks.
          if (
            r.type === "childList" &&
            r.addedNodes.length === 1 &&
            r.removedNodes.length === 1 &&
            r.addedNodes[0].nodeType === 3 &&
            r.removedNodes[0].nodeType === 3 &&
            r.addedNodes[0].length &&
            r.removedNodes[0].length &&
            !protectedText.test(r.removedNodes[0].data) &&
            !protectedText.test(r.addedNodes[0].data)
          ) {
            if (lastTextTarget === r.target) continue;
            if (
              !r.target.closest?.(dialog) &&
              !(badgeSelector && r.target.closest?.(badgeSelector)) &&
              !r.target.closest?.('[style*="display: none"]')
            ) {
              lastTextTarget = r.target;
              continue;
            }
          }
          if (
            r.type === "characterData" &&
            !r.target.parentElement?.closest(dialog) &&
            !(badgeSelector && r.target.parentElement?.closest(badgeSelector))
          )
            continue;
          if (
            (r.attributeName === "src" ||
              (r.attributeName === "title" && !r.target.closest(dialog)) ||
              r.attributeName === "name") &&
            r.target.localName !== "iframe"
          )
            continue;
          if (r.attributeName === "style") {
            if (
              styled.get(r.target)?.has("display") &&
              r.target.style.display !== "none"
            ) {
              const el = r.target;
              if (!guarded(el)) change(el, "display", "none");
              relevant = true;
              track(r);
            }
            if (!r.target.matches(dialog)) continue;
          }
          relevant = true;
          track(r);
          if (r.type === "attributes") {
            // Re-check the element once per batch, not its whole subtree.
            if (r.target.shadowRoot && !roots.has(r.target.shadowRoot))
              nodes.add(r.target);
            else if (r.attributeName === "class" || r.attributeName === "id")
              attributes.add(r.target);
          } else
            for (const child of r.addedNodes)
              if (child.nodeType === 1) nodes.add(child);
        }
        if (relevant && !delay)
          delay = setTimeout(() => {
            delay = null;
            found = 0;
            for (const el of attributes)
              if (el.isConnected && !nodes.has(el)) testToken(el);
            if (found) send({ op: "hit", n: found });
            attributes.clear();
            if (nodes.size > 80) {
              generic(document.body);
              for (const root of roots)
                if (root.host.isConnected)
                  for (const el of root.children) generic(el);
            } else
              for (const el of nodes) {
                if (!el.isConnected) continue;
                let parent = el.parentElement;
                while (parent && !nodes.has(parent))
                  parent = parent.parentElement;
                if (!parent) generic(el);
              }
            nodes.clear();
            scan(
              full || !dirty.size || roots.size || blockedLayers.size
                ? null
                : [...dirty],
            );
            dirty.clear();
            full = false;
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
          "type",
          "autocomplete",
          "data-ad-id",
          "data-google-query-id",
          "data-sitekey",
          "data-ad-cls",
          "data-ad-width",
          "data-desktop-ad-id",
          "data-mobile-ad-id",
          "data-dynamic-ads",
          "data-freestar-ad",
          "data-taboola-options",
          "data-revive-zoneid",
          "data-ad-slot",
          "src",
          "title",
          "name",
          "data-e2e",
          "data-ad-format",
          "data-ad-client",
          "data-advertisement",
          "data-ad-container",
          "data-ad-tracking-id",
          "data-ad-position",
          "data-ad-feedback-label-id",
          "data-ad-unit-path",
          "data-home-ad-id",
          "data-ad-pdps",
          "data-target-url",
          "data-loc-id",
          "data-ad-module",
          "data-p4p-id",
          "data-sudaclick",
          "data-component-type",
          "data-attrid",
          "data-ta-slot",
          "data-pla-slot",
          "data-bm",
          "data-type",
          "data-tag",
          "data-test-id",
          "data-qa",
          "data-component",
          "data-t",
          "isad",
          "action-type",
          "data-fake-download",
          "data-ad-unit",
          "data-ad-name",
          "data-ad-manager-id",
          "data-block-type",
          "data-template-type",
          "data-testid",
          "data-adparent",
          "data-tuiguang",
          "data-ad-feedback",
          "data-is-ad",
          "promoted",
          "data-promoted",
          "data-adid",
          "data-ad-slot-id",
          "aria-label",
          ...(is("baidu.com") || is("bilibili.com") ? ["href"] : []),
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
        temporaryHidden.add(target);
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
      stopPicker = null;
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

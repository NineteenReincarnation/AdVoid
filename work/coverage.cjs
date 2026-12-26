const fs = require("fs"),
  vm = require("vm"),
  assert = require("assert/strict"),
  { JSDOM } = require("jsdom");
const read = (n) => fs.readFileSync("extension/" + n, "utf8");
const { defaults, sources, compile, extras, filtersForHost } =
  vm.runInNewContext(
    read("engine.js") + "\n;({defaults,sources,compile,extras,filtersForHost})",
  );
const lists = Object.fromEntries(
  Object.keys(sources).map((n) => [n, read(n + ".txt")]),
);
const { css, except } = compile(defaults, lists),
  extra = extras(lists);
const count = (m) => [
  Object.keys(m).filter((h) => h !== "*" && m[h].length).length,
  Object.values(m).flat().length,
];
console.log(
  "indexed host keys / selectors",
  count(css),
  count(extra.cookie),
  count(extra.noise),
  "popups",
  extra.popup.length,
);
const wait = (n) => new Promise((r) => setTimeout(r, n));
const fixtures = {
  "bilibili.com": ".ad-report",
  "baidu.com": ".ec_wise_ad",
  "zhihu.com": ".AdvertCard",
  "csdn.net": "#asideAd",
  "weibo.com": "[data-adid]",
  "qq.com": ".txp_ad_pause",
  "iqiyi.com": ".iqp-ad-pause",
  "youku.com": ".youku-ad-pause",
  "youtube.com": "ytd-ad-slot-renderer",
  "google.com": "#tads",
  "google.com.hk": "#tadsb",
  "bing.com": ".b_adTop",
  "duckduckgo.com": ".result--ad",
  "yahoo.com": ".stream-ad",
  "sogou.com": ".vr-ad",
  "so.com": "#e_idea_pp",
  "reddit.com": "shreddit-ad-post",
  "x.com": '[data-testid="placementTracking"]|[data-testid="tweet"]',
  "twitter.com": '[data-testid="placementTracking"]|[data-testid="tweet"]',
  "linkedin.com": ".right-rail-ad",
  "facebook.com": '[role="article"]|a[href="/ads/acknowledgement/"]',
  "instagram.com": 'article|a[href="/ads/whyamIseeingthis"]',
  "twitch.tv": '[data-a-target="video-ad-overlay"]',
  "amazon.com": ".AdHolder",
  "ebay.com": ".s-item__ad-badge",
  "stackoverflow.com": "#dfp-sidebar",
  "quora.com": '[data-testid="ad-unit"]',
  "imdb.com": '[data-testid="ad-slot"]',
  "nytimes.com": ".ad-story",
  "cnn.com": ".ad-wrapper",
  "bbc.com": ".bbccom_advert",
  "theguardian.com": ".js-ad-slot",
  "forbes.com": "fbs-ad",
  "163.com": ".post_ad",
  "sina.com.cn": ".sinaads",
  "sohu.com": ".sohuad",
  "douban.com": ".dale_ad",
  "juejin.cn": ".sidebar-ad",
  "jianshu.com": ".note-ad",
  "cnblogs.com": "#cnblogs_c1",
  "gitee.com": ".project-ad",
  "segmentfault.com": ".sf-ad",
  "douyin.com": '[data-e2e="feed-ad"]',
  "kuaishou.com": ".ad-video-card",
  "xiaohongshu.com": ".sponsor-card",
  "taobao.com": ".tb-p4p",
  "tmall.com": ".ald-ad",
  "jd.com": "#J_promGoodsWrap",
  "smzdm.com": ".feed-ad",
  "hupu.com": ".ad-floor",
  "nga.cn": "#top_ad",
  "qidian.com": ".read-ad",
  "fanqienovel.com": ".chapter-ad",
  "mgtv.com": ".mango-ad",
  "huya.com": ".room-ad",
  "douyu.com": ".room-ad",
  "eastmoney.com": ".em-ad",
  "zol.com.cn": ".zol-ad",
  "ithome.com": ".ad-box",
  "weather.com": ".adWrapper",
  "yandex.ru": ".Direct",
  "naver.com": ".power_link",
};
function options(h) {
  const scoped = (m) => {
    const match = filtersForHost(m, extra.exceptions, h);
    return [...match.generic, ...match.selectors];
  };
  return {
    ...defaults,
    video: false,
    distraction: true,
    popup: extra.popup,
    ...filtersForHost(css, except, h),
    cookieRules: scoped(extra.cookie),
    noiseRules: scoped(extra.noise),
  };
}
function create(h, html, opts) {
  const w = new JSDOM(html, {
    url: "https://" + h + "/",
    runScripts: "outside-only",
  }).window;
  const d = w.document;
  w.chrome = {
    runtime: {
      onMessage: {
        addListener(f) {
          w.dispatch = f;
        },
      },
      sendMessage: async () => ({ data: opts }),
    },
  };
  w.CSS = {
    supports: (q) => {
      try {
        d.createElement("div").matches(q.slice(9, -1));
        return true;
      } catch {
        return false;
      }
    },
  };
  w.open = () => 42;
  w.eval(read("popup-guard.js"));
  w.eval(read("page.js"));
  return w;
}
function tag(q) {
  let [part, ...tail] = q.split("|"),
    name = part.match(/^[\w-]+/)?.[0] || "div";
  const attr = part.startsWith(".")
    ? 'class="' + part.slice(1) + '"'
    : part.startsWith("#")
      ? 'id="' + part.slice(1) + '"'
      : part.includes("[")
        ? part.split("[")[1].slice(0, -1)
        : "";
  return (
    "<" +
    name +
    " " +
    attr +
    ">" +
    (tail.length ? tag(tail.join("|")) : "") +
    "</" +
    name +
    ">"
  );
}
async function checkBiliPromo() {
  const promo =
    '<div class="adcard"><div class="fixed-card-inner"><div class="palette-button-adcard is-bottom translucent"><img class="ad-img"><i class="exit-icon"></i><div class="detail-button">查看详情</div></div></div></div>';
  const base =
    '<body><aside id="toolbar"><button class="palette-button">刷新</button></aside><div class="fixed-card" id="pip"><video></video></div><article class="bili-video-card">查看详情</article>';
  const opts = {
    ...defaults,
    swap: true,
    distraction: false,
    generic: [],
    selectors: [],
  };
  const w = create("www.bilibili.com", base + promo, opts);
  const d = w.document;
  await wait(25);
  assert.equal(d.querySelector(".adcard").style.display, "none");
  const toolbar = d.querySelector("#toolbar");
  toolbar.insertAdjacentHTML(
    "beforeend",
    '<div class="fixed-card" id="collapsed"><div><div class="btn-ad"><img class="ad-img"></div></div></div>',
  );
  const mount = d.createElement("div");
  const shadow = mount.attachShadow({ mode: "open" });
  shadow.innerHTML = promo;
  d.body.append(mount);
  await wait(300);
  assert.equal(shadow.querySelector(".adcard").style.display, "none");
  assert.equal(d.querySelector("#collapsed").style.display, "none");
  toolbar.insertAdjacentHTML(
    "beforeend",
    '<div class="palette-button-adcard pop-ad">查看详情</div>',
  );
  await wait(10);
  assert.equal(d.querySelector(".pop-ad").style.display, "none");
  d.querySelector(".adcard").style.display = "block";
  await wait(300);
  assert.equal(d.querySelector(".pop-ad").style.display, "none");
  assert.equal(d.querySelector(".adcard").style.display, "none");
  assert.equal(d.querySelector("[data-advoid-art]"), null);
  for (const item of d.querySelectorAll("#toolbar,button,#pip,video,article"))
    assert.equal(item.style.display, "");
  opts.clean = false;
  w.dispatch({ op: "revision" }, {}, () => {});
  await wait(25);
  assert.equal(d.querySelector(".adcard").style.display, "");
  assert.equal(d.querySelector("#collapsed").style.display, "");
  w.close();
  const other = create("example.org", base + promo, { ...opts, clean: true });
  await wait(20);
  assert.equal(other.document.querySelector(".adcard").style.display, "");
  other.close();
  console.log("Bilibili FixedAdCard and controls OK");
}

async function extended() {
  const testLists = {
    easylist:
      "##.custom-ad-slot\nsafe.example#@#.custom-ad-slot\n@@||plain.example^$generichide\namazon.*##.local-sponsored\nshop.example##.shop-promo",
    china: "",
    easyprivacy: "",
  };
  const sample = compile({ ...defaults, custom: "##.manual-block" }, testLists);
  const lookup = (h) => filtersForHost(sample.css, sample.except, h);
  assert.ok(lookup("example.org").generic.includes(".custom-ad-slot"));
  assert.ok(!lookup("sub.safe.example").generic.includes(".custom-ad-slot"));
  assert.ok(!lookup("plain.example").generic.length);
  assert.ok(lookup("plain.example").selectors.includes(".manual-block"));
  assert.ok(lookup("www.amazon.co.jp").selectors.includes(".local-sponsored"));
  assert.ok(
    !lookup("amazon.co.jp.example").selectors.includes(".local-sponsored"),
  );
  const cases = {
    "autohome.com.cn":
      '<div class="koubei-ad"><div data-adparent=".koubei-ad"></div></div>',
    "thepaper.cn": '<div class="se_ad" id="rt_ad1"></div>',
    "weather.com":
      '<section class="adContainer" aria-label="Advertisement"></section>',
    "douban.com": '<div id="dale_anonymous_homepage_top_for_crazy_ad"></div>',
    "sina.com.cn": '<ul class="list-a-ad" data-sudaclick="blk_auto_tg"></ul>',
    "smzdm.com": '<div class="app-shell-ad-left"></div>',
    "techradar.com": '<div class="ad-unit"></div>',
    "tomshardware.com": '<div class="ad-unit-wrapper"></div>',
    "cnet.com": '<div class="c-adContainer"></div>',
    "ifeng.com": '<div id="ifeng-ad-12"></div>',
    "pconline.com.cn": '<div class="pc-ad"></div>',
    "oschina.net": '<div class="ad-item"></div>',
    "36kr.com": '<div class="kr-flow-bar-ad"></div>',
    "msn.com": "<msft-article-ad></msft-article-ad>",
    "engadget.com": '<div class="ad-placeholder"></div>',
    "speedtest.net": '<div class="ad-space"></div>',
    "fandom.com": '<div class="gpt-ad"></div>',
    "wikia.com": '<div class="incontent-ad"></div>',
    "espn.com": '<div class="AdWrapper"></div>',
    "reuters.com": '<div data-testid="advertisement"></div>',
    "bloomberg.com": '<div data-component="ad"></div>',
    "washingtonpost.com": '<div data-qa="ad-slot"></div>',
    "foxnews.com": '<div class="ad-section"></div>',
    "qunar.com": '<div class="qunar-ad"></div>',
    "baidu.com": '<div class="ec-result"></div>',
    "tieba.baidu.com": '<li class="j_thread_list" data-is-ad="1"></li>',
    "bing.com": '<div class="b_adTile"></div>',
    "google.co.uk": '<div id="tads"></div>',
    "google.co.jp": '<div class="commercial-unit-desktop-rhs"></div>',
    "duckduckgo.com": '<div data-testid="ad-result"></div>',
    "jd.com": '<li class="gl-item" data-is-ad="1"></li>',
    "taobao.com": '<div data-p4p-id="1"></div>',
    "bilibili.com":
      '<div class="bili-video-card"><a href="https://cm.bilibili.com/track"></a></div>',
    "zhihu.com":
      '<div class="TopstoryItem"><div class="AdvertCard"></div></div>',
    "csdn.net": '<div class="recommend-item-box" data-type="ad"></div>',
    "juejin.cn":
      '<div class="sidebar-block"><div class="banner-ad"></div></div>',
    "qq.com": '<div class="txp_ad_pause_wrap"></div>',
    "youku.com": '<div class="yk-ad-pause"></div>',
    "iqiyi.com": '<div class="iqp-ad-corner"></div>',
    "douyu.com": '<div class="room-ad-banner"></div>',
    "huya.com": '<div class="player-ad-pause"></div>',
    "youtube.com":
      "<ytd-rich-item-renderer><ytd-ad-slot-renderer></ytd-ad-slot-renderer></ytd-rich-item-renderer>",
    "linkedin.com":
      '<div class="feed-shared-update-v2"><div data-ad-tracking-id="22"></div></div>',
    "weibo.com": '<article><span class="woo-ad-icon"></span></article>',
    "xiaohongshu.com":
      '<div class="note-item"><span class="sponsor-tag"></span></div>',
    "reddit.com": "<shreddit-display-ad></shreddit-display-ad>",
    "x.com":
      '<article data-testid="tweet"><span data-testid="promotedIndicator"></span></article>',
    "sogou.com": '<div class="sponsored-result"></div>',
    "amazon.co.jp":
      '<div class="s-result-item"><span class="puis-sponsored-label-text"></span></div>',
    "amazon.de":
      '<div class="s-result-item"><span data-ad-feedback></span></div>',
  };
  for (const [h, html] of Object.entries(cases)) {
    const w = create(
      h,
      "<body>" +
        html +
        '<article class="normal">如何识别广告和推广</article><div class="adContainer"><input type="password"></div><svg><defs><symbol id="advertise"></symbol></defs></svg>',
      options(h),
    );
    await wait(5);
    const d = w.document;
    assert.equal(d.body.firstElementChild.style.display, "none", h);
    for (const el of d.querySelectorAll(
      ".normal,.adContainer:not([aria-label]),symbol",
    ))
      assert.notEqual(el.style.display, "none", h);
    w.close();
  }
  const w = create(
    "jd.com",
    '<body><div class="gl-item"></div><aside></aside>',
    options("jd.com"),
  );
  await wait(10);
  const item = w.document.querySelector(".gl-item");
  assert.equal(item.style.display, "");
  item.dataset.isAd = "1";
  const root = w.document.createElement("div");
  root.attachShadow({ mode: "open" }).innerHTML =
    '<div class="gl-item" data-is-ad="1"></div>';
  w.document.body.append(root);
  await wait(300);
  assert.equal(item.style.display, "none");
  assert.equal(root.shadowRoot.firstChild.style.display, "none");
  w.close();
  console.log(
    "additional site cases",
    Object.keys(cases).length,
    "total distinct test hosts",
    new Set([...Object.keys(cases), ...Object.keys(fixtures)]).size,
  );
}

async function dynamicCases() {
  for (const sponsored of [true, false]) {
    const win = create(
      "www.techradar.com",
      '<body><ul><li class="wdn-listv2-item"><p class="listing__text--sponsored"><span class="listing__text--sponsorship-disclaimer">Sponsored Offer</span></p></li><li class="wdn-listv2-item"><img class="block-image-ads">News<p class="listing__text--sponsored"><span class="listing__text--sponsorship-disclaimer"> </span></p></li></ul>',
      { ...defaults, sponsored, generic: [], selectors: [] },
    );
    await wait(20);
    const [promo, news] = win.document.querySelectorAll("li");
    assert.equal(promo.style.display, sponsored ? "none" : "");
    assert.equal(news.style.display, "");
    win.close();
  }
  const host = "demo.example";
  const config = options(host);
  assert.ok(config.generic.includes('div[id^="adngin-"]'));
  const slots = create(
    host,
    '<body><div id="adngin-sidebar"></div><div class="Adstyled__AdWrapper-33"></div><div id="address"></div>',
    config,
  );
  await wait(20);
  const [side, wrap, ordinary] = slots.document.body.children;
  assert.equal(side.style.display, "none");
  assert.equal(wrap.style.display, "none");
  assert.equal(ordinary.style.display, "");
  side.id = "sidebar";
  ordinary.id = "dfp-ad-new";
  await wait(300);
  assert.equal(side.style.display, "");
  assert.equal(ordinary.style.display, "none");
  slots.close();
  const basic = {
    ...defaults,
    generic: [".fixture-ad"],
    selectors: [],
    video: false,
  };
  const w = create(
    "www.jd.com",
    '<body><div class="gl-item" data-is-ad="1" style="display:grid!important">推广</div><div class="fixture-ad"></div><div class="ad-popup">关闭广告</div>',
    basic,
  );
  const d = w.document,
    [card, banner, pop] = d.body.children;
  await wait(15);
  assert.equal(card.style.display, "none");
  card.dataset.isAd = "0";
  card.textContent = "正常商品";
  banner.className = "ordinary";
  pop.innerHTML = '<input type="password">登录';
  await wait(280);
  assert.equal(
    card.style.display,
    "grid",
    "recycled product should be visible",
  );
  assert.equal(card.style.getPropertyPriority("display"), "important");
  assert.equal(banner.style.display, "");
  assert.equal(pop.style.display, "");
  card.dataset.isAd = "1";
  banner.className = "fixture-ad";
  await wait(280);
  assert.equal(card.style.display, "none");
  assert.equal(banner.style.display, "none");
  card.style.display = "flex";
  await wait(30);
  assert.equal(card.style.display, "none");
  card.remove();
  await wait(270);
  assert.notEqual(card.style.display, "none");
  w.close();
  const samples = [
    [
      "www.baidu.com",
      '<div id="content_left"><div class="result" id="target"><span class="c-color-gray">广告</span></div></div>',
    ],
    [
      "www.bing.com",
      '<ol id="b_results"><li class="b_algo" id="target"><span class="b_adSlug">Ad</span></li></ol>',
    ],
    [
      "www.bilibili.com",
      '<div class="bili-video-card" id="target"><span class="bili-video-card__info--badge">推广</span></div>',
    ],
    [
      "www.xiaohongshu.com",
      '<section class="note-item" id="target"><span class="note-tag">赞助</span></section>',
    ],
    [
      "www.zhihu.com",
      '<div class="TopstoryItem" id="target"><span class="ContentItem-meta">广告</span></div>',
    ],
    [
      "www.weibo.com",
      '<article id="target"><span class="woo-tag-main">推广</span></article>',
    ],
    [
      "www.douyin.com",
      '<div data-e2e="feed-active-video" id="target"><span data-e2e="video-tag">广告</span></div>',
    ],
    [
      "www.linkedin.com",
      '<div class="feed-shared-update-v2" id="target"><span class="update-components-actor__sub-description">Promoted</span></div>',
    ],
    [
      "www.amazon.co.uk",
      '<div data-component-type="s-search-result" id="target"><span class="a-color-secondary">Sponsored</span></div>',
    ],
    [
      "www.ebay.com",
      '<li class="s-item" id="target"><span class="s-item__ad-badge">Sponsored</span></li>',
    ],
    ["www.google.com", '<div data-text-ad="1" id="target">ad</div>'],
    [
      "www.youtube.com",
      '<ytd-rich-item-renderer id="target"><ytd-promoted-video-renderer></ytd-promoted-video-renderer></ytd-rich-item-renderer>',
    ],
    [
      "www.tiktok.com",
      '<div data-e2e="recommend-list-item-container" id="target"><span data-e2e="video-ad-label">Sponsored</span></div>',
    ],
  ];
  for (const [h, html] of samples) {
    const normal = html
      .replace('id="target"', 'id="normal"')
      .replace(/(广告|推广|赞助|Sponsored|Promoted|>Ad<)/g, "谈谈广告投放")
      .replace("b_adSlug", "b_caption")
      .replace("s-item__ad-badge", "s-item__title")
      .replaceAll("ytd-promoted-video-renderer", "ytd-video-renderer")
      .replace("data-text-ad", "data-text");
    const win = create(h, "<body>" + html + normal, basic);
    await wait(15);
    const target = win.document.getElementById("target");
    assert.equal(target.style.display, "none", h);
    assert.equal(win.document.getElementById("normal").style.display, "", h);
    if (h === "www.bilibili.com") {
      target.firstChild.firstChild.data = "自制";
      await wait(260);
      assert.equal(target.style.display, "");
      target.firstChild.firstChild.data = "推广";
      await wait(260);
      assert.equal(target.style.display, "none");
    }
    win.close();
  }
  const a = create(
    "demo.example",
    '<body><iframe title="Advertisement"></iframe><iframe title="Payment" src="https://pay.example/"></iframe><div class="shell"></div><div data-ad-slot="999"><input autocomplete="one-time-code"></div>',
    basic,
  );
  await wait(15);
  const [ad, pay] = a.document.querySelectorAll("iframe");
  assert.equal(ad.style.display, "none");
  assert.equal(pay.style.display, "");
  assert.equal(a.document.querySelector("[data-ad-slot]").style.display, "");
  ad.title = "Embedded video";
  pay.src = "https://securepubads.g.doubleclick.net/pagead/ads";
  await wait(300);
  assert.equal(ad.style.display, "");
  assert.equal(pay.style.display, "none");
  const shadow = a.document
    .querySelector(".shell")
    .attachShadow({ mode: "open" });
  shadow.innerHTML = '<div class="fixture-ad"></div>';
  a.document.querySelector(".shell").classList.add("hydrated");
  await wait(300);
  assert.equal(shadow.firstChild.style.display, "none");
  a.close();
  console.log(
    "dynamic recycling, 13 site fixtures, iframe and late shadow controls OK",
  );
}

async function feedCases() {
  const cases = [
    [
      "www.bilibili.com",
      '<div class="feed-card"><div class="bili-video-card"><span class="bili-video-card__info--badge"></span></div></div>',
      ".bili-video-card",
    ],
    [
      "blog.csdn.net",
      '<div class="recommend-item-box"><span class="recommend-tag"></span></div>',
      ".recommend-item-box",
    ],
    [
      "juejin.cn",
      '<div class="entry-list"><div class="item"><span class="item-badge"></span></div></div>',
      ".item",
    ],
    [
      "www.tiktok.com",
      '<div data-e2e="recommend-list-item-container"><span data-e2e="video-ad-label"></span></div>',
      "div",
    ],
    [
      "www.douyin.com",
      '<div data-e2e="feed-video"><span data-e2e="video-tag"></span></div>',
      "div",
    ],
    [
      "www.techradar.com",
      '<div class="wdn-listv2-item"><p class="listing__text--sponsored"><span class="listing__text--sponsorship-disclaimer"></span></p></div>',
      "div",
    ],
  ];
  await Promise.all(
    cases.map(async ([h, html, selector]) => {
      const w = create(
        h,
        '<body><aside class="ad-banner"></aside>' + html.repeat(3),
        { ...defaults, video: false, selectors: [], generic: [".test-ad"] },
      );
      const d = w.document;
      await wait(30);
      const card = d.querySelector(selector),
        badge = card.querySelector("span");
      const all = d.querySelectorAll.bind(d);
      let count = 0;
      d.querySelectorAll = (...args) => {
        count++;
        return all(...args);
      };
      if (h === "www.bilibili.com") {
        const list = d.body;
        list.insertAdjacentHTML("beforeend", html.repeat(3));
        const appended = list.lastElementChild;
        appended.querySelector("span").textContent = "广告";
        await wait(300);
        assert.equal(appended.querySelector(selector).style.display, "none");
        assert.equal(
          appended.previousElementSibling.querySelector(selector).style.display,
          "",
        );
        assert.equal(count, 0, "append should stay local");
      }
      const counter = d.createElement("time");
      counter.textContent = "00:00";
      d.body.append(counter);
      await wait(310);
      count = 0;
      counter.textContent = "00:01";
      await wait(300);
      assert.equal(count, 0);
      badge.textContent = "Sponsored";
      await wait(310);
      assert.equal(card.style.display, "none", h);
      assert.equal(count, 0, h + " should not scan document");
      badge.textContent = "原创";
      await wait(310);
      assert.equal(card.style.display, "", h);
      assert.equal(d.querySelector("aside").style.display, "none");
      badge.classList.add("test-ad");
      await wait(310);
      assert.equal(badge.style.display, "none");
      badge.classList.remove("test-ad");
      await wait(310);
      assert.equal(badge.style.display, "");
      assert.equal(count, 0);
      d.body.insertAdjacentHTML(
        "beforeend",
        '<div class="popup"><img><button title="关闭广告"></button></div><div class="modal"><img><button aria-label="Close ad"></button><input type="password"></div><div class="overlay"><img><button title="关闭"></button></div>',
      );
      await wait(320);
      assert.ok(count > 0);
      assert.equal(d.querySelector(".popup").style.display, "none");
      assert.equal(d.querySelector(".modal").style.display, "");
      assert.equal(d.querySelector(".overlay").style.display, "");
      d.querySelector(".popup button").title = "关闭";
      await wait(300);
      assert.equal(d.querySelector(".popup").style.display, "");
      w.close();
    }),
  );
  console.log(
    "6 incremental feeds, generic tokens, popup fallback and form controls OK",
  );
}

async function skipCases() {
  for (const [h, cls] of [
    ["v.qq.com", "txp_ad_skip"],
    ["www.iqiyi.com", "iqp-ad-skip"],
    ["www.youku.com", "youku-ad-skip"],
  ]) {
    const opts = { ...defaults, selectors: [], generic: [] };
    const w = create(
      h,
      '<body><button disabled class="' + cls + '">跳过广告</button>',
      opts,
    );
    const button = w.document.querySelector("button");
    let hits = 0,
      timers = 0;
    w.setInterval = () => ++timers;
    button.onclick = () => hits++;
    button.getClientRects = () => [{}];
    await wait(20);
    assert.equal(timers, 0);
    assert.equal(hits, 0);
    button.textContent = "开通会员跳过广告";
    button.disabled = false;
    await wait(10);
    assert.equal(hits, 0);
    button.textContent = "跳过广告";
    await wait(10);
    assert.equal(hits, 1);
    button.classList.add("active");
    await wait(10);
    assert.equal(hits, 1);
    opts.enabled = false;
    w.dispatch({ op: "revision" }, {}, () => {});
    await wait(15);
    w.close();
  }
  console.log(
    "3 skip control observers, no idle polls, paid buttons preserved OK",
  );
}
async function genericItems() {
  const opts = {
    ...defaults,
    selectors: [],
    generic: [".simple-ad"],
    video: false,
  };
  const w = create(
    "news.example",
    '<body><main><article><i></i><div class="simple-ad"></div></article><article><span class="ad-container"></span></article></main>',
    opts,
  );
  const d = w.document,
    icon = d.querySelector("i");
  await wait(20);
  const q = d.querySelectorAll.bind(d);
  let calls = 0;
  d.querySelectorAll = (...args) => {
    calls++;
    return q(...args);
  };
  icon.className = "active";
  const ad = d.createElement("div");
  ad.className = "ad-container";
  icon.after(ad);
  await wait(280);
  assert.equal(ad.style.display, "none");
  assert.equal(calls, 0);
  ad.className = "regular";
  await wait(280);
  assert.equal(ad.style.display, "");
  assert.equal(d.querySelector("span").style.display, "none");
  assert.equal(calls, 0);
  opts.hasCustom = true;
  opts.selectors = ["main:has(.trigger) article:last-child"];
  w.dispatch({ op: "revision" }, {}, () => {});
  await wait(30);
  calls = 0;
  icon.className = "trigger";
  await wait(290);
  assert.ok(calls > 0, "custom rule must use full scan");
  w.close();
  console.log(
    "generic article local scans, recycled ads, sibling and custom fallback OK",
  );
}
async function test() {
  await genericItems();
  await skipCases();
  await feedCases();
  await dynamicCases();
  await extended();
  await checkBiliPromo();
  if (process.argv[2]) {
    const dir = process.argv[2];
    for (const name of fs.readdirSync(dir).filter((s) => s.endsWith(".html"))) {
      const h = name.slice(0, -5),
        html = fs.readFileSync(dir + "/" + name, "utf8");
      const w = create(h, html, options(h)),
        d = w.document;
      await wait(15);
      const hidden = [...d.querySelectorAll("[style]")].filter(
        (e) =>
          e.style.getPropertyValue("display") === "none" &&
          e.style.getPropertyPriority("display") === "important",
      );
      console.log(
        h,
        d.title.slice(0, 30),
        d.querySelectorAll("*").length,
        hidden.length,
        hidden
          .sort(
            (a, b) => b.textContent.trim().length - a.textContent.trim().length,
          )
          .slice(0, 3)
          .map(
            (e) =>
              e.tagName +
              "." +
              String(e.className).slice(0, 30) +
              " " +
              e.textContent.trim().slice(0, 45),
          ),
      );
      assert.ok(
        !hidden.some(
          (e) =>
            e.matches("main,body,html") ||
            e.querySelector('input[type="password"]'),
        ),
      );
      w.close();
    }
    return;
  }
  for (const [h, q] of Object.entries(fixtures)) {
    const w = create("www." + h, "<body>" + tag(q) + "<main>article</main>", {
      ...defaults,
      video: false,
      selectors: [],
      generic: [],
    });
    await wait(1);
    assert.equal(w.document.body.firstElementChild.style.display, "none", h);
    assert.equal(w.document.querySelector("main").style.display, "");
    w.close();
  }
  console.log("synthetic host fixtures OK", Object.keys(fixtures).length);
  const opts = options("demo.example");
  const w = create(
      "demo.example",
      '<body style="overflow:hidden"><div class="modal-backdrop"></div><div role="dialog">关闭广告</div><main>文章</main><div id="shadow"></div>',
      opts,
    ),
    d = w.document;
  await wait(20);
  assert.equal(d.body.style.overflowY, "auto");
  assert.equal(d.querySelector(".modal-backdrop").style.display, "none");
  assert.equal(w.open("https://cdn.popads.net/ad"), null);
  assert.equal(w.open("https://popads.net.example/"), 42);
  assert.equal(w.open("https://popads.net/", "_self"), 42);
  assert.equal(w.open("https://accounts.google.com/", "oauth"), 42);
  assert.equal(w.open("https://pay.example/", "_blank"), 42);
  const host = d.createElement("aside"),
    root = host.attachShadow({ mode: "open" });
  root.innerHTML = '<span class="ad-popup"></span>';
  d.body.append(host);
  d.body.insertAdjacentHTML(
    "beforeend",
    '<div role="dialog">登录<input type="password">领取优惠券</div><div class="modal">确认支付 新人礼包</div><div role="dialog">验证码 打开APP</div><div class="popup">订阅邮件</div><div class="modal">Manage preferences for cookies</div><div role="dialog">选择语言</div><div class="ad-popup">验证码</div>',
  );
  await wait(310);
  assert.equal(root.firstChild.style.display, "none");
  assert.deepEqual(
    [...d.querySelectorAll("[role=dialog],.modal,.popup,.ad-popup")].map(
      (el) => el.style.display,
    ),
    ["none", "", "", "", "none", "none", "", ""],
  );
  assert.equal(d.body.style.overflowY, "hidden");
  opts.enabled = false;
  w.dispatch({ op: "revision" }, {}, () => {});
  await wait(20);
  assert.equal(w.open("https://popads.net/"), 42);
  assert.equal(d.querySelector("[role=dialog]").style.display, "");
  assert.equal(root.firstChild.style.display, "");
  w.close();
  console.log("popup / shadow / recovery / controls OK");
}
test().catch((e) => {
  console.error(e);
  process.exit(1);
});

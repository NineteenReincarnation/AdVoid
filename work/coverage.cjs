const fs = require("fs"),
  vm = require("vm"),
  assert = require("assert/strict"),
  { JSDOM } = require("jsdom");
const read = (n) => fs.readFileSync("extension/" + n, "utf8");
const { defaults, sources, compile, extras } = vm.runInNewContext(
  read("engine.js") + "\n;({defaults,sources,compile,extras})",
);
const lists = Object.fromEntries(
  Object.keys(sources).map((n) => [n, read(n + ".txt")]),
);
const { css } = compile(defaults, lists),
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
  const scoped = (m) =>
    Object.keys(m)
      .filter((k) => h === k || h.endsWith("." + k))
      .flatMap((k) => m[k]);
  return {
    ...defaults,
    video: false,
    distraction: true,
    popup: extra.popup,
    generic: css["*"],
    selectors: scoped(css),
    cookieRules: [...extra.cookie["*"], ...scoped(extra.cookie)],
    noiseRules: [...extra.noise["*"], ...scoped(extra.noise)],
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
async function test() {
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

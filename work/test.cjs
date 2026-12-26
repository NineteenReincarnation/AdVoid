const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom");
const read = (n) => fs.readFileSync("extension/" + n, "utf8");
const wait = (n = 15) => new Promise((r) => setTimeout(r, n));
const ev = () => ({
  addListener(fn) {
    this.fire = fn;
  },
});
function area() {
  const store = {};
  return {
    store,
    setAccessLevel() {},
    async get(keys) {
      return structuredClone(
        Object.fromEntries(
          [keys]
            .flat()
            .filter((k) => k in store)
            .map((k) => [k, store[k]]),
        ),
      );
    },
    async set(data) {
      Object.assign(store, structuredClone(data));
    },
  };
}
let rules = [],
  fail = false;
const local = area(),
  sync = area(),
  chrome = {
    storage: { local, sync, onChanged: ev() },
    runtime: {
      onStartup: ev(),
      onInstalled: ev(),
      onMessage: ev(),
      getURL: (s) => "chrome-extension://test/" + s,
    },
    tabs: {
      query: async () => [{ url: "https://example.org", id: 1 }],
      sendMessage: async () => true,
    },
    alarms: { onAlarm: ev(), create: async () => {}, get: async () => null },
    action: { setBadgeText: async () => {} },
    declarativeNetRequest: {
      onRuleMatchedDebug: ev(),
      getDynamicRules: async () => rules,
      updateDynamicRules: async ({ removeRuleIds, addRules }) => {
        assert.equal(removeRuleIds.length, rules.length);
        assert.equal(new Set(addRules.map((r) => r.id)).size, addRules.length);
        for (const r of addRules) {
          assert.ok(
            r.condition.requestDomains?.length ||
              r.condition.urlFilter ||
              r.condition.initiatorDomains,
          );
          assert.ok(
            !r.condition.resourceTypes || r.condition.resourceTypes.length,
          );
          assert.ok(r.id < 100000 === (r.action.type === "block"));
        }
        rules = addRules;
      },
    },
  };
const ctx = vm.createContext({
  chrome,
  URL,
  AbortSignal,
  TextEncoder,
  setTimeout,
  clearTimeout,
  console,
  importScripts() {},
  fetch: async (url) => ({
    ok: !fail,
    status: 503,
    text: () => read(url.split("/").pop().replace("easylistchina", "china")),
  }),
});
const run = (code) => vm.runInContext(code, ctx);
run(read("engine.js") + "\n" + read("worker.js"));
const call = (
  op,
  opts = {},
  sender = { url: "chrome-extension://test/options.html" },
) =>
  new Promise((resolve) =>
    chrome.runtime.onMessage.fire({ op, ...opts }, sender, resolve),
  );
async function test() {
  const manifest = JSON.parse(read("manifest.json"));
  for (const name of Object.values(manifest.icons))
    assert.ok(fs.existsSync("extension/" + name));
  await chrome.runtime.onInstalled.fire();
  assert.equal(local.store.versions.length, 4);
  assert.ok(local.store.extra.popup.length > 2000);
  delete local.store.lists["fanboy-annoyance"];
  await chrome.runtime.onInstalled.fire();
  assert.ok(local.store.lists["fanboy-annoyance"]);
  const installed = rules;
  await chrome.runtime.onStartup.fire();
  assert.equal(
    rules,
    installed,
    "ordinary startup should reuse installed DNR rules",
  );
  assert.equal(
    Object.keys(local.store).filter((k) => k.startsWith("siteIndex")).length,
    128,
  );
  const first = rules.length;
  assert.ok(first > 10000 && first < 30000);
  console.log("network", local.store.count, first);
  assert.ok(
    rules.some((r) =>
      r.condition.requestDomains?.includes("ad.doubleclick.net"),
    ),
  );
  const raw = structuredClone(local.store.c);
  const config = {
    ...raw,
    sites: { "example.org": { enabled: false } },
    custom: "||bad.example^\n@@||good.example^\ntest.org##.promo",
  };
  await call("save", { c: config });
  assert.ok(rules.some((r) => r.action.type === "allowAllRequests"));
  const page = (h) => call("page", {}, { url: "https://" + h, tab: { id: 1 } });
  assert.equal((await page("www.example.org")).data.enabled, false);
  assert.equal(
    run("memory.css"),
    undefined,
    "disabled site should not read global rules",
  );
  const generic = await page("www.bilibili.com");
  assert.ok(generic.data.selectors.includes(".ad-report"));
  assert.ok(generic.data.tokenKeys.length > 10000);
  assert.ok(generic.data.popupKeys.includes("|popads.net|"));
  for (let i = 0; i < 16; i++) await page("site" + i + ".test");
  assert.ok(run("recentShards.size") <= 8);
  assert.ok((await page("sub.test.org")).data.selectors.includes(".promo"));
  const fake = run('packKeys([".Aa",".only","#sample"],8)');
  assert.equal(run('hashKey(".Aa")===hashKey(".BB")'), true);
  const optsPacked = {
    ...generic.data,
    selectors: [],
    generic: [],
    tokenKeys: fake,
    tokenSkip: [".only"],
    extraKeys: [],
    cookieRules: [],
  };
  const wPacked = new JSDOM(
    '<body><div class="Aa"></div><div class="BB"></div><div class="only"></div><div id="sample"></div>',
    { runScripts: "outside-only", url: "https://test.org" },
  ).window;
  wPacked.chrome = {
    runtime: {
      onMessage: ev(),
      sendMessage: async () => ({ data: optsPacked }),
    },
  };
  wPacked.CSS = { supports: () => true };
  wPacked.eval(read("page.js"));
  await wait();
  const displays = () =>
    [...wPacked.document.body.children].map((el) => el.style.display);
  assert.deepEqual(displays(), ["none", "", "", "none"]);
  optsPacked.tokenSkip = [".Aa", "#sample"];
  wPacked.chrome.runtime.onMessage.fire({ op: "revision" }, {}, () => {});
  await wait();
  assert.deepEqual(displays(), ["", "", "none", ""]);
  wPacked.close();
  console.log(
    "startup, bounded shards, packed collisions, exceptions and revision OK",
  );
  const embed = async (outer) =>
    (
      await call(
        "youtube",
        {},
        {
          url: "https://www.youtube-nocookie.com/embed/demo",
          frameId: 1,
          tab: { id: 1, url: outer },
        },
      )
    ).data;
  assert.equal((await embed("https://example.org")).enabled, false);
  assert.equal((await embed("https://other.org")).video, true);
  assert.equal((await embed("https://other.org")).annotations, false);
  assert.ok((await page("test.org")).data.selectors.includes(".promo"));
  assert.equal(
    (await call("page", {}, { url: "https://test.org" })).data.custom,
    undefined,
  );
  await call("save", { c: { ...config, enabled: false } });
  assert.equal(rules.length, 0);
  await call("save", { c: raw });
  assert.equal(rules.length, first);
  fail = true;
  assert.match((await call("refresh")).error, /503/);
  assert.equal(rules.length, first);
  fail = false;
  await call("refresh");
  assert.ok(local.store.updated);
  await call("sync", { on: true });
  assert.equal(sync.store.config.theme, "light");
  let notifications = 0;
  const send = chrome.tabs.sendMessage;
  chrome.tabs.sendMessage = async () => {
    notifications++;
  };
  await call("save", { c: { ...raw, theme: "dark" } });
  assert.equal(notifications, 0);
  chrome.tabs.sendMessage = send;
  await call("image", { data: "data:image/png;base64,YWJj" });
  assert.equal((await call("state")).data.picture, true);
  assert.equal((await call("state", { popup: true })).data.picture, undefined);
  assert.equal((await page("test.org")).data.picture, null);
  await call("image", { data: null });
  assert.equal(sync.store.config.theme, "dark");
  chrome.declarativeNetRequest.onRuleMatchedDebug.fire({
    rule: { ruleId: 1 },
    request: { tabId: 1 },
  });
  assert.equal((await call("state")).data.stats.total, 1);
  await call("pause");
  assert.equal(rules.length, 0);
  assert.equal((await page("www.example.org")).data.enabled, false);
  assert.equal(
    run("memory.css"),
    undefined,
    "disabled site should not read global rules",
  );
  local.store.until = Date.now() - 1;
  await chrome.alarms.onAlarm.fire({ name: "resume" });
  assert.equal(rules.length, first);
  assert.ok(local.store.c.enabled);
  chrome.declarativeNetRequest.onRuleMatchedDebug.fire({
    rule: { ruleId: 2 },
    request: { tabId: 1, url: "https://ads.example/path?q=private" },
  });
  assert.equal((await call("domains", { tabId: 1 })).data[0][0], "ads.example");
  const source = {
    tab: { id: 1 },
    url: "https://www.youtube.com/watch?v=abcdefghijk",
  };
  let urls = [];
  ctx.crypto = require("node:crypto").webcrypto;
  ctx.fetch = async (url) => {
    urls.push(url);
    return {
      ok: true,
      json: async () => [
        {
          videoID: "abcdefghijk",
          segments: [
            { category: "sponsor", segment: [1, 4] },
            { category: "intro", segment: [4, 8] },
            { category: "sponsor", segment: [2, 1] },
          ],
        },
      ],
    };
  };
  await call("segments", { id: "abcdefghijk" }, source);
  assert.equal(urls.length, 0);
  local.store.c.sponsors = true;
  const ranges = (await call("segments", { id: "abcdefghijk" }, source)).data;
  assert.equal(ranges.length, 1);
  assert.ok(
    !urls[0].includes("abcdefghijk") &&
      /skipSegments\/[0-9a-f]{4}\?/.test(urls[0]),
  );
  local.store.c.sponsors = false;
  assert.ok((await call("manual", { value: "bad 11 9" })).error);
  await call("manual", { value: "BV14741127BN:2 10 20" });
  assert.equal(
    (
      await call(
        "localRanges",
        { id: "BV14741127BN:2" },
        { tab: { id: 1 }, url: "https://www.bilibili.com/" },
      )
    ).data[0][1],
    20,
  );
  await call("save", { c: local.store.c });
  console.log("worker OK");
  for (const name of ["popup", "options"]) {
    const dom = new JSDOM(read(name + ".html"), {
      runScripts: "outside-only",
      url: "https://extension.invalid/",
    });
    const w = dom.window,
      d = w.document;
    w.chrome = {
      tabs: chrome.tabs,
      runtime: {
        getManifest: () => manifest,
        sendMessage: ({ op, ...m }) => call(op, m),
      },
    };
    w.structuredClone = structuredClone;
    const style = d.createElement("style");
    style.textContent = read("hydrogen.css") + read("ui.css");
    d.head.append(style);
    w.eval(read("engine.js") + "\n" + read("ui.js"));
    await wait();
    assert.equal(
      d.querySelector("#version").textContent,
      "v" + manifest.version,
    );
    assert.equal(d.body.dataset.theme, "dark");
    if (name === "popup") {
      assert.equal(
        d.querySelector(".logo span").nextElementSibling.id,
        "version",
      );
      assert.equal(
        w.getComputedStyle(d.querySelector("#version")).fontSize,
        "11px",
      );
    }
    const click = async (id) => {
      d.getElementById(id).click();
      await wait(30);
    };
    if (name === "popup") {
      assert.equal(w.getComputedStyle(d.body).width, "364px");
      assert.equal(
        w.getComputedStyle(d.querySelector("h2")).textOverflow,
        "ellipsis",
      );
      d.getElementById("more").focus();
      assert.equal(d.activeElement.id, "more");
      assert.match(d.querySelector("h2").textContent, /example.org/);
      await click("more");
      await click("s_distraction");
      assert.equal(
        local.store.c.sites["example.org"].distraction,
        !raw.distraction,
      );
    } else {
      assert.ok(
        [...style.sheet.cssRules].some((rule) =>
          rule.media?.mediaText.includes("570px"),
        ),
      );
      assert.equal(w.getComputedStyle(d.querySelector("main")).width, "920px");
      assert.ok(style.textContent.includes("90vw"));
      assert.equal(w.getComputedStyle(d.querySelector("nav")).flexWrap, "wrap");
      for (let i = 0; i < 7; i++) {
        await click("nav" + i);
        assert.ok(d.querySelector("h1"));
      }
      await click("nav4");
      const t = d.querySelector("#theme");
      t.value = "sand";
      t.dispatchEvent(new w.Event("change", { bubbles: true }));
      await wait();
      assert.equal(d.body.dataset.theme, "sand");
      await click("nav2");
      d.querySelector("textarea").value = "bad rule";
      await click("save");
      assert.match(d.querySelector("#notice").textContent, /第 1 行/);
    }
    dom.window.close();
  }
  console.log("UI OK");
  const dom = new JSDOM(
    '<body><div class="ad-banner" style="display:flex"></div><div id="cookie-banner"></div><article>story</article><div class="newsletter-popup"></div><button id="onetrust-reject-all-handler"></button><div class="html5-video-player ad-showing"><video></video></div></body>',
    { url: "https://www.youtube.com/", runScripts: "outside-only" },
  );
  const w = dom.window,
    d = w.document,
    v = d.querySelector("video");
  Object.defineProperty(v, "duration", { value: 10 });
  let opts = {
      ...raw,
      selectors: [],
      generic: [".advert"],
      cookie: "reject",
      distraction: true,
    },
    rejects = 0;
  d.querySelector("button").onclick = () => rejects++;
  w.chrome = {
    runtime: { onMessage: ev(), sendMessage: async () => ({ data: opts }) },
  };
  w.HTMLElement.prototype.getBoundingClientRect = () => ({
    height: 90,
    width: 200,
  });
  opts.swap = true;
  w.CSS = { supports: () => true };
  w.eval(read("page.js"));
  const pageListener = w.chrome.runtime.onMessage.fire;
  w.eval(read("youtube.js"));
  const youtubeListener = w.chrome.runtime.onMessage.fire;
  w.chrome.runtime.onMessage.fire = (...args) => {
    pageListener(...args);
    youtubeListener(...args);
  };
  await wait();
  for (const q of [".ad-banner", "#cookie-banner", ".newsletter-popup"])
    assert.equal(d.querySelector(q).style.display, "none");
  assert.equal(rejects, 1);
  assert.equal(d.querySelectorAll("[data-advoid-art]").length, 1);
  w.chrome.runtime.onMessage.fire({ op: "picker" }, {}, () => {});
  w.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape" }));
  assert.ok(!d.body.parentElement.textContent.includes("Esc"));
  d.body.insertAdjacentHTML("beforeend", '<div class="advert"></div>');
  await wait(410);
  assert.equal(d.querySelector(".advert").style.display, "none");
  assert.equal(v.playbackRate, 16);
  opts = { enabled: false };
  w.chrome.runtime.onMessage.fire({ op: "revision" }, {}, () => {});
  await wait();
  assert.equal(v.playbackRate, 1);
  assert.equal(v.muted, false);
  assert.equal(d.querySelectorAll("[data-advoid-art]").length, 0);
  assert.equal(d.querySelector(".ad-banner").style.display, "flex");
  assert.equal(d.querySelector("article").style.display, "");
  dom.window.close();
  console.log("DOM OK");
}
// Run separately so forced garbage collection cannot affect the regression suite.
// Storage bytes are JSON size estimates. CPU and heap include Node and jsdom.
async function profile() {
  if (!global.gc) throw Error("Run node --expose-gc work/test.cjs --profile");
  let bytes = 0,
    reads = 0;
  chrome.declarativeNetRequest.getDynamicRules = async () =>
    structuredClone(rules);
  const prev = local.get;
  local.get = async (keys) => {
    const v = await prev(keys);
    reads++;
    bytes += Buffer.byteLength(JSON.stringify(v));
    return v;
  };
  async function measure(label, fn) {
    global.gc();
    let start = process.cpuUsage(),
      t = performance.now(),
      mem = process.memoryUsage().heapUsed;
    bytes = reads = 0;
    await fn();
    const cpu = process.cpuUsage(start);
    const elapsed = performance.now() - t;
    global.gc();
    console.log(
      label,
      JSON.stringify({
        cpuMs: Math.round((cpu.user + cpu.system) / 1000),
        ms: Math.round(elapsed),
        heapKiB: Math.round((process.memoryUsage().heapUsed - mem) / 1024),
        storageKiB: Math.round(bytes / 1024),
        reads,
      }),
    );
  }
  await measure("install", () => chrome.runtime.onInstalled.fire());
  await measure("startup", () => chrome.runtime.onStartup.fire());
  const page = (h) => call("page", {}, { tab: { id: 1 }, url: "https://" + h });
  await measure("cold", async () => {
    const r = await page("www.bilibili.com");
    if (r.error) throw Error(r.error);
    console.log("payload bytes", Buffer.byteLength(JSON.stringify(r.data)));
  });
  await measure("warm x50", async () => {
    for (let i = 0; i < 50; i++) await page("www.bilibili.com");
  });
  await measure("theme", () =>
    call("save", { c: { ...local.store.c, theme: "dark" } }),
  );
  const data = (await page("www.bilibili.com")).data;
  const windows = [];
  await measure("12 pages", async () => {
    for (let i = 0; i < 12; i++) {
      const w = new JSDOM(
        '<body><a><em>0</em></a><div class="ad-banner">ad</div><div class="bili-video-card"><span class="bili-video-card__info--badge">推广</span></div>',
        { url: "https://www.bilibili.com", runScripts: "outside-only" },
      ).window;
      windows.push(w);
      w.chrome = {
        runtime: {
          onMessage: ev(),
          sendMessage: async (m) =>
            m.op === "page" ? { data: JSON.parse(JSON.stringify(data)) } : {},
        },
      };
      w.CSS = { supports: () => true };
      w.eval(read("extras.js"));
      w.eval(read("page.js"));
      await wait(2);
      assert.equal(
        w.document.querySelector(".bili-video-card").style.display,
        "none",
      );
    }
  });

  await measure("1200 text changes", async () => {
    for (const w of windows) {
      const label = w.document.querySelector("em");
      for (let n = 0; n < 100; n++) label.textContent = String(n);
    }
    await wait(450);
  });
  for (const w of windows) w.close();
}

(process.argv.includes("--profile") ? profile() : test()).catch((e) => {
  console.error(e);
  process.exit(1);
});

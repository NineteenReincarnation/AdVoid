const fs = require("fs"),
  assert = require("node:assert/strict"),
  vm = require("vm"),
  { JSDOM } = require("jsdom");
const read = (n) => fs.readFileSync("extension/" + n, "utf8");
const { defaults, sources, hostSources, compile, validate } =
  vm.runInNewContext(
    read("engine.js") + "\n;({defaults,sources,hostSources,compile,validate})",
  );
const wait = (n) => new Promise((r) => setTimeout(r, n));
async function run() {
  const lists = Object.fromEntries(
    Object.keys(sources).map((n) => [n, read(n + ".txt")]),
  );
  for (const [k, n] of Object.entries(hostSources)) {
    lists[k] = process.argv[2]
      ? fs.readFileSync(process.argv[2] + "/" + n + ".txt", "utf8")
      : Array.from({ length: 1100 }, (_, i) => k + i + ".test").join("\n");
  }
  const cfg = validate({
    ...defaults,
    signals: true,
    fonts: true,
    scripts: true,
    ping: true,
    widgets: true,
    threat: true,
    poplist: true,
    fake: true,
    sites: { "docs.example": { enabled: false } },
  });
  const { rules, count } = compile(cfg, lists);
  for (const type of ["script", "ping", "font"])
    assert.ok(
      rules.find(
        (r) =>
          r.condition.domainType === "thirdParty" &&
          r.condition.resourceTypes?.length === 1 &&
          r.condition.resourceTypes[0] === type,
      ),
    );
  assert.ok(
    rules.some((r) =>
      r.action.requestHeaders?.some((h) => h.header === "Sec-GPC"),
    ),
  );
  assert.ok(rules.length < 30000);
  assert.ok(
    rules.some(
      (r) =>
        r.condition.requestDomains?.length > 500 &&
        r.condition.resourceTypes?.includes("main_frame"),
    ),
  );
  console.log("extra list compile", count, rules.length);
  for (const [host, html] of [
    [
      "mail.google.com",
      '<table><tr class="zA" id="ad"><td data-ad-id="1">ad</td></tr><tr id="normal"><td>Sponsored</td></tr></table>',
    ],
    [
      "www.reddit.com",
      '<shreddit-post id="ad" promoted></shreddit-post><shreddit-post id="normal" promoted="false"></shreddit-post>',
    ],
    [
      "x.com",
      '<article data-testid="tweet" id="ad"><span aria-label="Promoted"></span></article><article id="normal">Promoted</article>',
    ],
    [
      "www.twitch.tv",
      '<div data-a-target="video-player"><video></video><div data-a-target="video-ad-overlay"></div></div>',
    ],
  ]) {
    const w = new JSDOM(
        "<body>" + html + '<div class="a2a_floating_style"></div>',
        { url: "https://" + host, runScripts: "outside-only" },
      ).window,
      d = w.document;
    w.eval(read("extras.js"));
    const x = w.advoidExtras;
    assert.equal(
      x.clean("https://docs.example/?id=4&utm_source=abc&gclid=8#answer"),
      "https://docs.example/?id=4#answer",
    );
    assert.equal(
      x.clean("https://pay.example/?sig=xx&utm_source=y"),
      "https://pay.example/?sig=xx&utm_source=y",
    );
    assert.equal(
      x.clean(
        "https://www.google.com/url?q=https%3A%2F%2Fblog.example%2F%3Ffbclid%3D1",
      ),
      "https://blog.example/",
    );
    const v = { ...defaults, social: true, autoplay: true };
    x.start(v);
    x.scan(v, (el) => (el.hidden = true));
    assert.ok(d.querySelector(".a2a_floating_style").hidden);
    if (d.querySelector("video")) {
      const video = d.querySelector("video");
      assert.equal(video.muted, true);
      d.querySelector("[data-a-target=video-ad-overlay]").remove();
      x.scan(v, () => {});
      assert.equal(video.muted, false);
      let paused = 0;
      video.pause = () => paused++;
      video.dispatchEvent(new w.Event("play"));
      assert.equal(paused, 1);
      x.stop();
      video.dispatchEvent(new w.Event("play"));
      assert.equal(paused, 1);
    } else {
      assert.equal(d.querySelector("#ad").hidden, true);
      assert.equal(d.querySelector("#normal").hidden, false);
    }
    w.close();
  }
  const w = new JSDOM(
    '<body><div class="html5-video-player" id="movie_player"><video class="html5-main-video"></video></div><ytd-comments></ytd-comments><ytd-reel-shelf-renderer></ytd-reel-shelf-renderer><ytd-video-renderer><span id="video-title">Sponsored channel</span></ytd-video-renderer>',
    {
      url: "https://www.youtube.com/watch?v=abcdefghijk",
      runScripts: "outside-only",
    },
  ).window;
  const video = w.document.querySelector("video");
  Object.defineProperties(video, {
    paused: { value: false },
    duration: { value: 100 },
  });
  video.currentTime = 5;
  let revision,
    settings = {
      enabled: true,
      shorts: true,
      comments: true,
      keywords: "sponsored",
      categories: ["sponsor"],
    };
  w.chrome = {
    runtime: {
      onMessage: { addListener: (f) => (revision = f) },
      sendMessage: async (m) => ({
        data: m.op === "youtube" ? settings : [[2, 10]],
      }),
    },
  };
  w.eval(read("youtube.js"));
  await wait(30);
  assert.equal(video.currentTime, 10);
  video.currentTime = 4;
  video.dispatchEvent(new w.Event("timeupdate"));
  await wait(20);
  assert.equal(video.currentTime, 4);
  for (const el of w.document.querySelectorAll(
    "ytd-comments,ytd-video-renderer,ytd-reel-shelf-renderer",
  ))
    assert.equal(el.style.display, "none");
  settings = { enabled: false };
  revision({ op: "revision" });
  await wait(20);
  assert.equal(w.document.querySelector("ytd-comments").style.display, "");
  w.close();
  const bw = new JSDOM(
    '<body><div class="bpx-player-video-wrap"><video></video></div>',
    {
      url: "https://www.bilibili.com/video/BV14741127BN?p=2",
      runScripts: "outside-only",
    },
  ).window;
  const bv = bw.document.querySelector("video");
  Object.defineProperties(bv, {
    paused: { value: false },
    duration: { value: 100 },
  });
  bw.chrome = {
    runtime: {
      sendMessage: async (m) => ({
        data: m.id === "BV14741127BN:2" ? [[2, 15]] : [],
      }),
    },
  };
  bv.currentTime = 4;
  bw.eval(read("extras.js"));
  bw.advoidExtras.start({ video: true });
  await wait(30);
  assert.equal(bv.currentTime, 15);
  bw.history.pushState({}, "", "?p=3");
  bv.currentTime = 4;
  bv.dispatchEvent(new bw.Event("timeupdate"));
  await wait(20);
  assert.equal(bv.currentTime, 4);
  bw.history.pushState({}, "", "?p=2");
  bv.currentTime = 1;
  bv.dispatchEvent(new bw.Event("playing"));
  await wait(20);
  bv.currentTime = 5;
  bv.dispatchEvent(new bw.Event("timeupdate"));
  assert.equal(bv.currentTime, 15);
  bw.advoidExtras.stop();
  bw.close();
  console.log(
    "links, social, mail, autoplay, Twitch, YouTube focus and sponsor replay OK",
  );
}
run().catch((e) => {
  console.error(e);
  process.exit(1);
});

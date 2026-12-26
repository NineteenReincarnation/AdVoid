const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  { JSDOM } = require("jsdom");
const read = (n) => fs.readFileSync("extension/" + n, "utf8");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function test() {
  const script = JSON.parse(read("manifest.json")).content_scripts.find((x) =>
    x.js.includes("youtube.js"),
  );
  assert.ok(script.all_frames);
  for (const site of [
    "www.youtube.com",
    "music.youtube.com",
    "www.youtube-nocookie.com",
  ]) {
    const w = new JSDOM(
      '<body><div class="html5-video-player"><video></video><button disabled class="ytp-skip-ad-button">Skip</button><div class="ytp-ce-element" style="display:flex"></div><div class="ytp-caption-window-container"></div><div class="ytp-ad-overlay-slot"></div></div><div class="html5-video-player"><video></video></div>',
      { url: "https://" + site + "/embed/demo", runScripts: "outside-only" },
    ).window;
    let settings = { enabled: true, video: true, annotations: false },
      clicks = 0,
      notify;
    w.chrome = {
      runtime: {
        sendMessage: async () => ({ data: settings }),
        onMessage: { addListener: (f) => (notify = f) },
      },
    };
    const d = w.document,
      [a, b] = d.querySelectorAll("video"),
      btn = d.querySelector("button"),
      note = d.querySelector(".ytp-ce-element");
    for (const v of [a, b]) Object.defineProperty(v, "duration", { value: 20 });
    a.playbackRate = 1.5;
    b.playbackRate = 0.75;
    b.muted = true;
    btn.getClientRects = () => [{}];
    btn.onclick = () => clicks++;
    const timers = new Set();
    const interval = w.setInterval.bind(w),
      clear = w.clearInterval.bind(w);
    w.setInterval = (cb, ms) => {
      const id = interval(cb, ms);
      timers.add(id);
      return id;
    };
    w.clearInterval = (id) => {
      timers.delete(id);
      clear(id);
    };
    w.eval(read("youtube.js"));
    await wait(10);
    assert.equal(timers.size, 0);
    assert.equal(d.querySelector(".ytp-ad-overlay-slot").style.display, "none");
    assert.equal(note.style.display, "flex");
    a.parentElement.classList.add("ad-showing");
    await wait(20);
    assert.equal(timers.size, 1);
    assert.equal(a.muted, true);
    assert.equal(a.playbackRate, 16);
    assert.equal(b.playbackRate, 0.75);
    assert.equal(clicks, 0);
    btn.disabled = false;
    await wait(150);
    assert.equal(clicks, 1);
    a.parentElement.classList.remove("ad-showing");
    await wait(15);
    assert.equal(timers.size, 0);
    assert.equal(a.playbackRate, 1.5);
    assert.equal(a.muted, false);
    for (const v of [a, b]) v.parentElement.classList.add("ad-interrupting");
    await wait(15);
    assert.equal(clicks, 2);
    assert.equal(b.playbackRate, 16);
    settings = { enabled: true, video: false, annotations: true };
    notify({ op: "revision" });
    await wait(15);
    assert.equal(timers.size, 0);
    assert.equal(a.playbackRate, 1.5);
    assert.equal(b.playbackRate, 0.75);
    assert.equal(b.muted, true);
    assert.equal(note.style.display, "none");
    assert.equal(
      d.querySelector(".ytp-caption-window-container").style.display,
      "",
    );
    settings.enabled = false;
    notify({ op: "revision" });
    await wait(10);
    assert.equal(note.style.display, "flex");
    assert.equal(d.querySelector(".ytp-ad-overlay-slot").style.display, "");
    w.close();
    console.log(site, "OK");
  }
}
test().catch((e) => {
  console.error(e);
  process.exit(1);
});

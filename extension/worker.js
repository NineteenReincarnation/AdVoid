importScripts("engine.js");
const db = chrome.storage.local,
  dnr = chrome.declarativeNetRequest;
db.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
chrome.storage.sync.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
let memory,
  chain = Promise.resolve();
function queue(fn) {
  const res = chain.then(fn);
  chain = res.catch((e) => {
    console.warn(e.message);
    return db.set({ error: e.message });
  });
  return res;
}
async function readLists(remote) {
  const lists = {};
  await Promise.all(
    Object.entries(sources).map(async ([name, url]) => {
      const r = await fetch(
        remote ? url : chrome.runtime.getURL(name + ".txt"),
        {
          credentials: "omit",
          cache: "no-store",
          signal: AbortSignal.timeout(25000),
        },
      );
      if (!r.ok) throw Error(name + " 下载失败 " + r.status);
      const body = await r.text();
      if (
        !body.startsWith("[Adblock") ||
        !body.includes("! Version:") ||
        body.length < 100000 ||
        body.length > 9000000
      )
        throw Error(name + " 规则格式异常");
      lists[name] = body;
    }),
  );
  return lists;
}
// Versioned storage layout. Global exact tokens and site selectors never share
// a bucket. Hashes select candidates only; lookup always compares full keys.
const indexVersion = 1;
function hashKey(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++)
    h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return h;
}
function shardName(host) {
  return "siteIndex" + (hashKey(host) & 127);
}
function packKeys(keys, size) {
  if (!keys.length) return null;
  const rows = Array(size).fill("");
  for (const key of keys) rows[hashKey(key) & (size - 1)] += "|" + key;
  return rows.map((row) => (row ? row + "|" : "")).join("\n");
}
function buildIndex(css, except, extra) {
  const shards = Array.from({ length: 128 }, () => Object.create(null));
  const global = {},
    packed = {};
  for (const [group, map] of Object.entries({
    css,
    except,
    cookie: extra.cookie,
    noise: extra.noise,
    exceptions: extra.exceptions,
  })) {
    const common = (global[group] = Object.create(null));
    for (const [host, values] of Object.entries(map)) {
      if (host === "*" || host === "!user") {
        common[host] = values;
        continue;
      }
      const bucket = shards[hashKey(host) & 127];
      (bucket[host] ??= {})[group] = values;
    }
    if (["css", "cookie", "noise"].includes(group)) {
      const simple = [],
        rest = [];
      for (const q of common["*"] || [])
        (/^[.#][\w-]+$/.test(q) ? simple : rest).push(q);
      common["*"] = rest;
      packed[group] = packKeys(simple, group === "css" ? 2048 : 512);
    }
  }
  return {
    indexVersion,
    css: global.css,
    except: global.except,
    extra: {
      cookie: global.cookie,
      noise: global.noise,
      exceptions: global.exceptions,
      popup: packKeys(extra.popup, 512),
      packed,
    },
    // One string per shard avoids cloning thousands of small nested objects
    // across the storage boundary at install and update time.
    ...Object.fromEntries(
      shards.map((v, i) => ["siteIndex" + i, JSON.stringify(v)]),
    ),
  };
}
const recentShards = new Map();
async function siteIndex(h, base) {
  const hosts = [];
  for (
    let name = h;
    name.includes(".");
    name = name.slice(name.indexOf(".") + 1)
  )
    hosts.push(name);
  const names = [...new Set(hosts.map(shardName))];
  const missing = names.filter((key) => !recentShards.has(key));
  const fresh = missing.length ? await db.get(missing) : {};
  const result = {
    css: { ...base.css },
    except: { ...base.except },
    cookie: { ...base.extra.cookie },
    noise: { ...base.extra.noise },
    exceptions: { ...base.extra.exceptions },
  };
  for (const host of hosts) {
    const key = shardName(host),
      bucket = recentShards.get(key) || (fresh[key] && JSON.parse(fresh[key]));
    if (!bucket) continue;
    recentShards.delete(key);
    recentShards.set(key, bucket);
    const row = bucket[host];
    if (row)
      for (const group of Object.keys(row)) result[group][host] = row[group];
  }
  while (recentShards.size > 8)
    recentShards.delete(recentShards.keys().next().value);
  return result;
}
function forPage(index, group, except, h) {
  const { selectors, generic } = filtersForHost(index[group], index[except], h);
  const skip = Object.values(index[except]).flat();
  return {
    selectors,
    generic,
    skip,
    keys: skip.includes("$generichide") ? null : memory.extra.packed[group],
  };
}
async function pageConfig(h) {
  memory ??= await db.get(["c", "until", "indexVersion"]);
  if (!memory.c) {
    memory = null;
    return { enabled: false };
  }
  if (memory.indexVersion !== indexVersion) {
    await apply(memory.c, false, true);
    return pageConfig(h);
  }
  if (memory.until > Date.now() || !memory.c.enabled) return { enabled: false };
  const v = effective(memory.c, h);
  if (!v.enabled) return { enabled: false };
  if (!memory.css)
    Object.assign(memory, await db.get(["css", "except", "extra"]));
  if (v.swap && !("picture" in memory))
    memory.picture = (await db.get("picture")).picture || null;
  const index = await siteIndex(h, memory);
  const main = v.clean
    ? forPage(index, "css", "except", h)
    : { selectors: [], generic: [] };
  const more = [],
    extras = [];
  for (const group of ["cookie", "noise"]) {
    if (group === "cookie" ? v.cookie === "off" : !v.distraction) continue;
    const scoped = forPage(index, group, "exceptions", h);
    more.push(...scoped.generic, ...scoped.selectors);
    if (scoped.keys) extras.push(scoped.keys);
  }
  const { sites, custom, keywords, ...opts } = v;
  return {
    ...opts,
    selectors: main.selectors,
    generic: main.generic,
    tokenKeys: main.keys,
    tokenSkip: main.skip,
    cookieRules: more,
    extraKeys: extras,
    extraSkip: Object.values(index.exceptions).flat(),
    hasCustom: Boolean(custom?.trim()),
    popupKeys: v.guard ? memory.extra.popup : null,
    picture: v.swap ? memory.picture : null,
  };
}

async function broadcast(values) {
  if (values.indexVersion) recentShards.clear();
  memory = null;
  await db.set(values);
  const tabs = await chrome.tabs.query({});
  for (const t of tabs)
    if (t.id && !t.discarded)
      chrome.tabs.sendMessage(t.id, { op: "revision" }).catch(() => {});
}
async function apply(raw, remote = false, force = false) {
  const c = validate(raw);
  const prior = await db.get(["c", "size", "until", "indexVersion"]);
  const paused = prior.until > Date.now();
  const networkKey = (v) =>
    JSON.stringify([
      v.enabled,
      v.signals,
      v.poplist,
      v.fake,
      v.threat,
      v.ads,
      v.china,
      v.privacy,
      v.custom,
      v.guard,
      v.scripts,
      v.fonts,
      v.ping,
      v.widgets,
      Object.keys(v.sites)
        .filter((k) => v.sites[k].enabled === false)
        .sort(),
    ]);
  if (
    !force &&
    !remote &&
    prior.c &&
    prior.size != null &&
    prior.indexVersion === indexVersion &&
    networkKey(c) === networkKey(prior.c)
  ) {
    const behavior = ({ theme, accent, auto, ...rest }) => JSON.stringify(rest);
    if (behavior(c) === behavior(prior.c)) {
      await db.set({ c, error: "" });
      if (memory) memory.c = c;
      return;
    }
    await broadcast({ c, error: "" });
    return;
  }
  const lists = remote
    ? await readLists(true)
    : (await db.get("lists")).lists || (await readLists(false));
  await Promise.all(
    Object.entries(hostSources).map(async ([key, name]) => {
      if (!c[key]) {
        delete lists[key];
        return;
      }
      if (!lists[key] || remote) {
        const r = await fetch(
          "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/" +
            name +
            "-onlydomains.txt",
          {
            credentials: "omit",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.timeout(19000),
          },
        );
        if (!r.ok) throw Error("HaGeZi 下载失败 " + r.status);
        const body = await r.text();
        if (
          !body.startsWith("# Title: HaGeZi") ||
          body.length > 14000000 ||
          !body.includes("# Version:")
        )
          throw Error("HaGeZi 数据不完整");
        lists[key] = body;
      }
    }),
  );
  if (!lists["fanboy-annoyance"])
    lists["fanboy-annoyance"] = await (
      await fetch(chrome.runtime.getURL("fanboy-annoyance.txt"))
    ).text();
  const { rules, css, except, count } = compile(
    paused ? { ...c, enabled: false } : c,
    lists,
  );
  const extra = extras(lists);
  const index = buildIndex(css, except, extra);
  const old = await dnr.getDynamicRules();
  await dnr.updateDynamicRules({
    removeRuleIds: old.map((r) => r.id),
    addRules: rules,
  });
  const versions = Object.keys(sources).map(
    (n) => lists[n].match(/! Version: *(\d+)/)?.[1],
  );
  const hostVersions = Object.fromEntries(
    Object.keys(hostSources)
      .filter((k) => lists[k])
      .map((k) => [k, lists[k].match(/# Version: ([\d.]+)/)?.[1]]),
  );
  await broadcast({
    c,
    hostVersions,
    ...index,
    lists,
    count,
    versions,
    size: rules.length,
    error: "",
    ...(remote ? { updated: Date.now() } : {}),
  });
  await chrome.action.setBadgeText({
    text: paused ? "Ⅱ" : c.enabled ? "" : "OFF",
  });
}
async function pause(until) {
  const { c, until: old } = await db.get(["c", "until"]);
  await db.set({ until });
  try {
    if (until) await chrome.alarms.create("resume", { when: until });
    await apply(c || defaults, false, true);
  } catch (e) {
    await db.set({ until: old || 0 });
    throw e;
  }
}
async function initialize(installed) {
  const {
    until,
    c,
    indexVersion: version,
    size,
  } = await db.get(["until", "c", "indexVersion", "size"]);
  if (installed)
    await db.set({ hasPicture: Boolean((await db.get("picture")).picture) });
  if (until > Date.now()) await chrome.alarms.create("resume", { when: until });
  else if (until) await db.set({ until: 0 });
  if (!(await chrome.alarms.get("refresh")))
    await chrome.alarms.create("refresh", { periodInMinutes: 1440 });
  if (
    !installed &&
    c &&
    version === indexVersion &&
    (!until || until > Date.now()) &&
    (await dnr.getDynamicRules()).length === size
  ) {
    await chrome.action.setBadgeText({
      text: until > Date.now() ? "Ⅱ" : c.enabled ? "" : "OFF",
    });
    return;
  }
  await apply(c || defaults, false, true);
}
chrome.runtime.onInstalled.addListener(() => queue(() => initialize(true)));
chrome.runtime.onStartup.addListener(() => queue(initialize));
chrome.alarms.onAlarm.addListener((alarm) =>
  queue(async () => {
    if (alarm.name === "resume") {
      const { until } = await db.get("until");
      if (until && until <= Date.now()) await pause(0);
      else if (until) await chrome.alarms.create("resume", { when: until });
      return;
    }
    const { c, updated } = await db.get(["c", "updated"]);
    if (c?.auto && Date.now() - (updated || 0) > 3 * 86400000)
      await apply(c, true);
  }),
);
function dateKey(d = new Date()) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
}
let pending = 0,
  timer,
  writing = Promise.resolve();
function hit(n = 1) {
  pending += n;
  if (!timer) timer = setTimeout(flush, 900);
}
function flush() {
  clearTimeout(timer);
  timer = null;
  const delta = pending;
  pending = 0;
  if (delta)
    writing = writing
      .catch(() => {})
      .then(async () => {
        const { stats = { total: 0, days: {} } } = await db.get("stats");
        const day = dateKey();
        stats.total += delta;
        stats.days[day] = (stats.days[day] || 0) + delta;
        for (const k of Object.keys(stats.days))
          if (
            Date.now() - new Date(k.replaceAll("-", "/")).getTime() >
            32 * 86400000
          )
            delete stats.days[k];
        await db.set({ stats });
      });
  return writing;
}
const byTab = new Map();
chrome.tabs.onRemoved?.addListener((id) => byTab.delete(id));
chrome.tabs.onUpdated?.addListener((id, change) => {
  if (change.status === "loading") byTab.delete(id);
});
dnr.onRuleMatchedDebug?.addListener((e) => {
  if (e.rule.ruleId >= 100000 || e.request.tabId < 0) return;
  hit();
  if (!e.request.url) return;
  try {
    const id = e.request.tabId,
      h = new URL(e.request.url).hostname;
    if (!byTab.has(id)) byTab.set(id, new Map());
    const map = byTab.get(id);
    if (map.size < 150 || map.has(h)) map.set(h, 1 + (map.get(h) || 0));
  } catch {}
});
function syncable(c) {
  if (new TextEncoder().encode(JSON.stringify({ config: c })).length > 8000)
    throw Error("同步设置超过 8 KB，请使用文件备份");
}
async function save(c) {
  const { sync } = await db.get("sync");
  if (sync) syncable(c);
  await apply(c);
  if (sync) await chrome.storage.sync.set({ config: c });
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.config?.newValue)
    queue(async () => {
      const { sync, c } = await db.get(["sync", "c"]);
      if (sync && JSON.stringify(c) !== JSON.stringify(changes.config.newValue))
        await apply(changes.config.newValue);
    });
});
async function handle(m, s) {
  if (m.op === "youtube" || m.op === "segments") {
    const { c, until } = await db.get(["c", "until"]);
    if (until > Date.now()) return { enabled: false };
    if (!c || !s.tab) return { enabled: false };
    const host = new URL(s.url).hostname;
    if (!/(^|\.)youtube(?:-nocookie)?\.com$/.test(host))
      return { enabled: false };
    const origin = effective(c, host);
    const outer =
      s.frameId && s.tab.url
        ? effective(c, new URL(s.tab.url).hostname)
        : origin;
    const categories = [
      ...(c.sponsors ? ["sponsor"] : []),
      ...(c.intros ? ["intro", "outro"] : []),
      ...(c.selfpromo ? ["selfpromo", "interaction"] : []),
    ];
    if (m.op === "segments") {
      if (
        !origin.enabled ||
        !outer.enabled ||
        !categories.length ||
        !/^[-_a-zA-Z0-9]{11}$/.test(m.id)
      )
        return [];
      const hash = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(m.id),
      );
      const prefix = Array.from(new Uint8Array(hash).slice(0, 2), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
      try {
        const url =
          "https://sponsor.ajay.app/api/skipSegments/" +
          prefix +
          "?categories=" +
          encodeURIComponent(JSON.stringify(categories));
        const res = await fetch(url, {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) return [];
        const row = (await res.json()).find((x) => x.videoID === m.id);
        return (row?.segments || [])
          .filter(
            (x) =>
              categories.includes(x.category) &&
              (!x.actionType || x.actionType === "skip") &&
              Array.isArray(x.segment) &&
              x.segment.length === 2 &&
              x.segment.every(Number.isFinite) &&
              x.segment[0] >= 0 &&
              x.segment[1] > x.segment[0],
          )
          .map((x) => x.segment)
          .slice(0, 100);
      } catch {
        return [];
      }
    }
    return {
      categories,
      keywords: c.keywords || "",
      shorts: c.shorts,
      recommendations: c.recommendations,
      comments: c.comments,
      chat: c.chat,
      merch: c.merch,
      homeFeed: c.homeFeed,
      mixes: c.mixes,
      enabled: origin.enabled && outer.enabled,
      video: origin.video && outer.video,
      annotations: !!c.annotations,
    };
  }
  if (m.op === "localRanges" && s.tab) {
    const h = new URL(s.url).hostname;
    if (!/(^|\.)(bilibili\.com|youtube\.com|youtube-nocookie\.com)$/.test(h))
      return [];
    const { c, until, manual } = await db.get(["c", "until", "manual"]);
    if (!manual) return [];
    const v = c && effective(c, h);
    if (!c || until > Date.now() || !v.enabled || !v.video) return [];
    return (
      manual
        ?.split("\n")
        .filter((x) => x.split(" ")[0] === m.id)
        .map((x) => x.split(" ").slice(1).map(Number)) || []
    );
  }
  if (m.op === "page") return pageConfig(new URL(s.url).hostname);
  if (m.op === "pick" && s.tab) {
    const h = new URL(s.url).hostname;
    if (!domain.test(h) || typeof m.q !== "string" || /[\r\n]/.test(m.q))
      throw Error("不支持该页面");
    const { c } = await db.get("c");
    c.custom = (c.custom + "\n" + h + "##" + m.q).trim();
    await save(c);
    return;
  }
  if (!s.url?.startsWith(chrome.runtime.getURL(""))) throw Error("无权限");
  if (m.op === "domains")
    return [...(byTab.get(m.tabId) || [])].sort((a, b) => b[1] - a[1]);
  if (m.op === "state") await flush();
  if (m.op === "state" && m.popup) {
    const {
      c = defaults,
      stats,
      until,
      error,
    } = await db.get(["c", "stats", "until", "error"]);
    return { c: validate(c), stats, until, error };
  }
  const state =
    m.op !== "state"
      ? await db.get("c")
      : await db.get([
          "c",
          "size",
          "until",
          "manual",
          "count",
          "versions",
          "hostVersions",
          "sync",
          "stats",
          "error",
          "updated",
          "hasPicture",
        ]);
  const c = state.c || defaults;
  switch (m.op) {
    case "manual": {
      if (typeof m.value !== "string" || m.value.length > 30000)
        throw Error("片段数据过长");
      const lines = m.value
        .split(/\r?\n/)
        .map((x) => x.trim().replace(/\s+/g, " "))
        .filter(Boolean);
      for (const [i, x] of lines.entries()) {
        const [key, a, b, ...more] = x.split(" ");
        if (
          !/^(?:BV[\w]{10}(?::[1-9]\d*)?|[\w-]{11})$/.test(key) ||
          !/^\d+(\.\d+)?$/.test(a) ||
          !/^\d+(\.\d+)?$/.test(b) ||
          +b <= +a ||
          +b > 172800 ||
          more.length
        )
          throw Error("第 " + (i + 1) + " 行视频编号或起止时间无效");
      }
      return broadcast({ manual: lines.join("\n") });
    }
    case "pause":
      return pause(Date.now() + 600000);
    case "resume":
      return pause(0);

    case "state":
      return {
        ...state,
        c: validate(c),
        picture: state.hasPicture ?? Boolean((await db.get("picture")).picture),
      };
    case "save":
      return save(m.c);
    case "refresh":
      return apply(c, true);
    case "sync":
      if (m.on) {
        const remote = (await chrome.storage.sync.get("config")).config;
        if (remote && m.pull) await apply(remote);
        else {
          syncable(c);
          await chrome.storage.sync.set({ config: c });
        }
      }
      return db.set({ sync: m.on });
    case "image":
      if (m.data && !/^data:image\/(png|jpeg|webp);base64,/.test(m.data))
        throw Error("图片格式不支持");
      if (!c.swap && !Object.values(c.sites).some((site) => site.swap)) {
        if (memory) delete memory.picture;
        return db.set({ picture: m.data, hasPicture: !!m.data });
      }
      return broadcast({ picture: m.data, hasPicture: !!m.data });
  }
}
chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (m.op === "hit") {
    if (s.tab && Number.isInteger(m.n) && m.n > 0) hit(m.n);
    reply({});
    return;
  }
  (m.op === "segments" ? handle(m, s) : queue(() => handle(m, s))).then(
    (data) => reply({ data }),
    (e) => reply({ error: e.message }),
  );
  return true;
});

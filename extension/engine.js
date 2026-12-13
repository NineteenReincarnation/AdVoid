const sources = {
  easylist: "https://easylist.to/easylist/easylist.txt",
  china: "https://easylist-downloads.adblockplus.org/easylistchina.txt",
  easyprivacy: "https://easylist.to/easylist/easyprivacy.txt",
  "fanboy-annoyance": "https://easylist.to/easylist/fanboy-annoyance.txt",
};
const hostSources = { poplist: "popupads", fake: "fake", threat: "tif.mini" };
const defaults = {
  signals: false,
  poplist: false,
  fake: false,
  threat: false,
  enabled: true,
  mode: "strong",
  ads: true,
  privacy: true,
  china: true,
  video: true,
  annotations: false,
  links: true,
  social: false,
  autoplay: false,
  mail: true,
  sponsored: true,
  twitch: true,
  fonts: false,
  scripts: false,
  ping: false,
  widgets: false,
  shorts: false,
  recommendations: false,
  comments: false,
  chat: false,
  merch: false,
  homeFeed: false,
  mixes: false,
  sponsors: false,
  intros: false,
  selfpromo: false,
  keywords: "",
  clean: true,
  cookie: "hide",
  distraction: true,
  guard: true,
  swap: false,
  theme: "light",
  accent: "#00745c",
  auto: true,
  sites: {},
  custom: "",
};
const domain =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{1,63}$/;
function validate(raw) {
  const c = { ...defaults };
  if (!raw || typeof raw !== "object" || !("mode" in raw))
    throw Error("无效的设置文件");
  for (const k in c)
    if (Object.hasOwn(raw, k)) {
      if (typeof c[k] !== typeof raw[k]) throw Error("设置类型错误 " + k);
      c[k] = raw[k];
    }
  if (
    !["normal", "strong", "custom"].includes(c.mode) ||
    !["light", "dark", "auto", "sand"].includes(c.theme) ||
    !/^#[\da-f]{6}$/i.test(c.accent) ||
    !["off", "hide", "reject"].includes(c.cookie) ||
    c.keywords.length > 2000 ||
    c.custom.length > 100000 ||
    !c.sites ||
    Array.isArray(c.sites)
  )
    throw Error("设置值无效或规则过长");
  for (const [h, v] of Object.entries(c.sites)) {
    if (
      !domain.test(h) ||
      !v ||
      Object.keys(v).some(
        (k) =>
          ![
            "enabled",
            "clean",
            "video",
            "links",
            "social",
            "autoplay",
            "sponsored",
            "mail",
            "twitch",
            "distraction",
            "guard",
            "cookie",
            "swap",
          ].includes(k) || typeof v[k] !== "boolean",
      )
    )
      throw Error("站点配置无效 " + h);
  }
  return c;
}
function disabledParent(c, h) {
  return Object.keys(c.sites).find(
    (k) => h.endsWith("." + k) && c.sites[k].enabled === false,
  );
}
function effective(c, h) {
  let s = {};
  for (const k of Object.keys(c.sites).sort((a, b) => a.length - b.length))
    if (h === k || h.endsWith("." + k)) Object.assign(s, c.sites[k]);
  return {
    ...c,
    ...s,
    enabled: c.enabled && s.enabled !== false && !disabledParent(c, h),
    cookie:
      s.cookie === false
        ? "off"
        : s.cookie === true && c.cookie === "off"
          ? "hide"
          : c.cookie,
  };
}
const resources = [
  "sub_frame",
  "stylesheet",
  "script",
  "image",
  "font",
  "object",
  "xmlhttprequest",
  "ping",
  "media",
  "websocket",
  "other",
];

// Keep consent, opt-in annoyances and advertising independent of one another.
function extras(lists) {
  const popup = new Set([
    "popads.net",
    "popcash.net",
    "onclickads.net",
    "propellerads.com",
    "popunder.net",
  ]);
  const excluded = new Set();
  for (const list of [lists.easylist, lists.china]) {
    for (const line of list.split(/\r?\n/)) {
      const match = /^(@@)?\|\|([\w.-]+)\^\$popup$/.exec(line);
      if (match && domain.test(match[2]))
        (match[1] ? excluded : popup).add(match[2]);
    }
  }
  for (const h of excluded) popup.delete(h);
  const index = { cookie: Object.create(null), noise: Object.create(null) };
  let group;
  const exceptions = new Set();
  for (const line of (lists["fanboy-annoyance"] || "").split(/\r?\n/)) {
    if (line.startsWith("! ***")) {
      group = line.includes("easylist_cookie")
        ? "cookie"
        : /fanboy_(annoyance|newsletter|notifications)_/.test(line)
          ? "noise"
          : null;
      continue;
    }
    if (!group || line.startsWith("!")) continue;
    if (line.includes("#@#")) {
      exceptions.add(line.split("#@#")[1]);
      continue;
    }
    const [hosts, q] = line.split("##");
    if (!q || q.length > 260 || /[{}]|:style|:xpath|:has-text|\+js\(/.test(q))
      continue;
    if (!hosts && !/^[.#][\w-]+$/.test(q)) continue;
    if (
      group === "noise" &&
      !/popup|pop-up|modal|overlay|newsletter|push[-_]?notif|interstitial|app[-_]?banner|subscribe[-_]?(box|prompt|wall)|slidedown|lightbox|webpush/i.test(
        q,
      )
    )
      continue;
    if (
      !hosts &&
      !/cookie|consent|gdpr|cmp[-_]|onetrust|newsletter|pushnotif|push[-_]|subscribe|interstitial|webpush|app[-_]?banner/i.test(
        q,
      )
    )
      continue;
    if (
      /^(?:[.#])?(?:modal|popup|overlay|dialog|body|html|main|form|div|section|aside|header|footer|\*)$/i.test(
        q,
      )
    )
      continue;
    for (const h of hosts.split(","))
      if (!h || domain.test(h)) (index[group][h || "*"] ??= []).push(q);
  }
  for (const map of Object.values(index))
    for (const h in map)
      map[h] = [...new Set(map[h])].filter((q) => !exceptions.has(q));
  return { ...index, popup: [...popup] };
}
function compile(c, lists) {
  const rules = [],
    groups = new Map(),
    css = Object.create(null),
    except = new Set(),
    seen = new Set();
  let id = 1,
    count = 0;
  function add(condition, allow = false, priority = 1) {
    rules.push({
      id: allow ? 100000 + id++ : id++,
      priority,
      action: { type: allow ? "allow" : "block" },
      condition,
    });
  }
  function parse(line, user) {
    if (!line || line.startsWith("!") || line.startsWith("[")) return true;
    if (line.includes("#@#")) {
      except.add(line.split("#@#")[1]);
      return true;
    }
    if (line.includes("##")) {
      let [hosts, q] = line.split("##");
      if (
        !q ||
        q.length > 500 ||
        /[{}]|:style\(|:has-text\(|:matches-css|:xpath|\+js\(/.test(q)
      )
        return false;
      if (!user && !hosts && !/^[.#][\w-]+$/.test(q)) return false;
      for (const h of hosts.split(",")) {
        if (h && !domain.test(h)) return false;
      }
      for (const h of hosts.split(",")) (css[h || "*"] ??= []).push(q);
      return true;
    }
    const allow = line.startsWith("@@");
    let [urlFilter, opts, ...extra] = line.slice(allow ? 2 : 0).split("$");
    if (
      extra.length ||
      !urlFilter ||
      urlFilter.length > 500 ||
      /[^!-~]|#|^\/.*\/$|^\|\|[*^]|^\*+$/.test(urlFilter)
    )
      return false;
    if (
      user &&
      !/^(\|\|[\w.-]+\.[\w-]+\^|[|]https?:\/\/.+|\/.{2,}|[\w-]+\.[\w.-]+)$/.test(
        urlFilter,
      )
    )
      return false;
    let cond = {},
      types = [],
      omit = [];
    for (let opt of opts ? opts.split(",") : []) {
      if (opt === "third-party" || opt === "~third-party")
        cond.domainType = opt === "third-party" ? "thirdParty" : "firstParty";
      else if (opt.startsWith("domain=")) {
        for (const name of opt.slice(7).split("|")) {
          let h = name.replace(/^~/, "");
          if (!domain.test(h)) return false;
          (cond[
            name === h ? "initiatorDomains" : "excludedInitiatorDomains"
          ] ??= []).push(h);
        }
      } else {
        const name = opt
          .replace(/^~/, "")
          .replace(/^subdocument$/, "sub_frame")
          .replace(/^xhr$/, "xmlhttprequest");
        if (!resources.includes(name)) return false;
        (opt.startsWith("~") ? omit : types).push(name);
      }
    }
    if (types.length || omit.length) {
      cond.resourceTypes = [
        ...new Set(types.length ? types : resources),
      ].filter((x) => !omit.includes(x));
      if (!cond.resourceTypes.length) return false;
    }
    if (seen.has(line) && !user) return true;
    seen.add(line);
    const priority = (user ? 10 : 1) + (allow ? 1 : 0);
    const host = urlFilter.slice(2, -1);
    if (
      urlFilter.startsWith("||") &&
      urlFilter.endsWith("^") &&
      domain.test(host)
    ) {
      const key = JSON.stringify([cond, allow, priority]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(host);
    } else add({ ...cond, urlFilter }, allow, priority);
    count++;
    return true;
  }
  c.custom.split(/\r?\n/).forEach((s, i) => {
    if (!parse(s.trim(), true))
      throw Error("不支持的规则，第 " + (i + 1) + " 行");
  });
  for (const name of ["easylist", "china", "easyprivacy"])
    if (c[{ easylist: "ads", china: "china", easyprivacy: "privacy" }[name]])
      for (const s of lists[name].split("\n")) parse(s.trim(), false);
  for (const [key, hosts] of groups) {
    const [cond, a, p] = JSON.parse(key);
    for (let i = 0; i < hosts.length; i += 800)
      add({ ...cond, requestDomains: hosts.slice(i, i + 800) }, a, p);
  }
  if (c.guard)
    add({
      requestDomains: [
        "popads.net",
        "popcash.net",
        "onclickads.net",
        "adfoc.us",
        "propellerads.com",
      ],
      resourceTypes: ["main_frame", "sub_frame"],
    });
  if (c.fonts) add({ resourceTypes: ["font"], domainType: "thirdParty" });
  if (c.scripts) add({ resourceTypes: ["script"], domainType: "thirdParty" });
  if (c.ping) add({ resourceTypes: ["ping"], domainType: "thirdParty" });
  if (c.widgets) {
    for (const urlFilter of [
      "||facebook.com/plugins/",
      "||platform.twitter.com/widgets",
      "||platform.linkedin.com/in.js",
      "||assets.pinterest.com/js/pinit",
      "||connect.facebook.net/*/sdk.js",
    ])
      add({
        urlFilter,
        domainType: "thirdParty",
        resourceTypes: ["sub_frame", "script"],
      });
  }
  for (const name of Object.keys(hostSources)) {
    if (!c[name]) continue;
    const hosts = [
      ...new Set(
        (lists[name] || "").split(/\r?\n/).filter((h) => domain.test(h)),
      ),
    ];
    if (hosts.length < 1000 || hosts.length > 450000)
      throw Error("域名订阅异常 " + name);
    count += hosts.length;
    for (let i = 0; i < hosts.length; i += 800) {
      const requestDomains = hosts.slice(i, i + 800);
      if (name === "poplist")
        add({
          requestDomains,
          domainType: "thirdParty",
          resourceTypes: [
            "main_frame",
            "sub_frame",
            "script",
            "xmlhttprequest",
            "image",
          ],
        });
      else add({ requestDomains, resourceTypes: ["main_frame", ...resources] });
    }
  }
  const white = Object.keys(c.sites).filter(
    (h) => c.sites[h].enabled === false,
  );
  if (c.signals) {
    rules.push({
      id: 300000,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [
          { header: "DNT", operation: "set", value: "1" },
          { header: "Sec-GPC", operation: "set", value: "1" },
        ],
      },
      condition: {
        resourceTypes: ["main_frame", ...resources],
        ...(white.length
          ? { excludedInitiatorDomains: white, excludedRequestDomains: white }
          : {}),
      },
    });
  }
  if (white.length) {
    add({ initiatorDomains: white }, true, 100);
    rules.push({
      id: 200000,
      priority: 100,
      action: { type: "allowAllRequests" },
      condition: {
        requestDomains: white,
        resourceTypes: ["main_frame", "sub_frame"],
      },
    });
  }
  for (const h of Object.keys(css))
    css[h] = css[h].filter((q) => !except.has(q));
  if (rules.length > 30000) throw Error("超出 Chrome 规则配额，请减少订阅");
  return { rules: c.enabled ? rules : [], css, count };
}

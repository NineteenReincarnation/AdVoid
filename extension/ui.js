const $ = (id) => document.getElementById(id),
  popup = !!$("open");
$("version").textContent = "v" + chrome.runtime.getManifest().version;
let state,
  c,
  tab,
  host = "",
  view = 0,
  busy = false;
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
async function api(op, args = {}) {
  const r = await chrome.runtime.sendMessage({ op, ...args });
  if (r.error) throw Error(r.error);
  return r.data;
}
function button(id, label, primary = false, disabled = false) {
  return (
    '<button id="' +
    id +
    '" class="' +
    (primary ? "primary" : "") +
    '" ' +
    (disabled ? "disabled" : "") +
    ">" +
    label +
    "</button>"
  );
}
function row(title, note, control) {
  return (
    '<div class="line"><div><b>' +
    title +
    "</b>" +
    (note ? "<p>" + note + "</p>" : "") +
    "</div>" +
    control +
    "</div>"
  );
}
function toggle(k, label, note = "", v = c[k], disabled = false) {
  return row(
    label,
    note,
    '<button class="toggle" id="' +
      k +
      '" aria-pressed="' +
      !!v +
      '" ' +
      (disabled ? "disabled" : "") +
      ">" +
      (v ? "已开启" : "已关闭") +
      "</button>",
  );
}
function select(k, label, note, choices) {
  return row(
    label,
    note,
    '<select aria-label="' +
      label +
      '" id="' +
      k +
      '">' +
      Object.entries(choices)
        .map(
          ([v, l]) =>
            '<option value="' +
            v +
            '" ' +
            (v === c[k] ? "selected" : "") +
            ">" +
            l +
            "</option>",
        )
        .join("") +
      "</select>",
  );
}
function metrics() {
  const now = new Date(),
    days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(now);
      d.setDate(now.getDate() - 6 + i);
      const key = [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
      return [key, state.stats?.days[key] || 0];
    });
  const max = Math.max(1, ...days.map((d) => d[1]));
  return (
    '<div class="metric"><div><span class="tag">今日拦截</span><strong>' +
    days[6][1].toLocaleString() +
    '</strong><small>请求与页面元素</small></div><div class="chart" aria-label="近七天">' +
    days
      .map(
        ([d, n]) =>
          '<i title="' +
          d +
          " · " +
          n +
          '" style="height:' +
          (100 * n) / max +
          '%"></i>',
      )
      .join("") +
    '</div></div><div class="totals"><div><small>近七天</small><b>' +
    days.reduce((a, d) => a + d[1], 0).toLocaleString() +
    "</b></div><div><small>累计拦截</small><b>" +
    (state.stats?.total || 0).toLocaleString() +
    "</b></div></div>"
  );
}
const mode = () =>
  select("mode", "过滤模式", "", {
    normal: "普通",
    strong: "增强",
    custom: "自定义",
  });
const filters = {
  ads: ["广告请求", "EasyList · 阻止广告资源加载"],
  china: ["中文网站", "EasyList China · 补充国内网站规则"],
  privacy: ["隐私保护", "EasyPrivacy · 拦截追踪请求"],
  clean: ["页面净化", "隐藏广告位并清理空白，启用个人元素规则"],
  video: [
    "视频增强",
    "支持 YouTube、Music 和外站嵌入视频，尝试跳过、静音和加速广告。兼容部分国内播放器。",
  ],
  guard: ["跳转与诱导下载", "识别广告新窗口、恶意跳转域名和诱导下载按钮"],
  distraction: [
    "减少干扰",
    "隐藏订阅、通知、促销弹层、打开 App 提示和悬浮视频",
  ],
};
const siteKeys = {
  clean: "页面净化",
  video: "视频增强",
  cookie: "Cookie 处理",
  distraction: "减少干扰",
  guard: "诱导下载防护",
  swap: "图片替换",
  links: "链接净化",
  social: "分享浮条",
  autoplay: "阻止自动播放",
  sponsored: "推广信息流",
  mail: "邮箱广告",
  twitch: "Twitch 广告静音",
};
function panel() {
  const v = effective(c, host);
  const parent = disabledParent(c, host);
  return (
    '<h2 title="' +
    esc(host) +
    '">' +
    esc(host || "当前页面不可操作") +
    "</h2>" +
    metrics() +
    toggle("enabled", "全局防护") +
    toggle(
      "site",
      "本站防护",
      parent ? "继承 " + esc(parent) + " 白名单" : "",
      !!host && v.enabled,
      !host || !c.enabled || !!parent,
    ) +
    mode() +
    '<div class="buttons">' +
    button("picker", "＋ 点选屏蔽", true, !host || !v.enabled || !v.clean) +
    button("more", "本站选项", false, !host) +
    '</div><div id="extra" hidden>' +
    Object.entries(siteKeys)
      .map(([k, t]) =>
        toggle("s_" + k, t, "", k === "cookie" ? v.cookie !== "off" : v[k]),
      )
      .join("") +
    '<div class="buttons">' +
    button("zap", "临时移除元素", false, !v.enabled) +
    button("reset", "恢复本站默认") +
    "</div>" +
    '<details class="domains"><summary>本标签页拦截域名</summary><p id="domains">展开后读取，仅解压版支持</p></details>' +
    "</div>"
  );
}
const tabs = [
  "防护概览",
  "过滤设置",
  "个人规则",
  "网站管理",
  "外观",
  "备份同步",
  "增强工具",
];
function options() {
  const tools = () =>
    [
      ["页面与隐私"],
      [
        "links",
        "链接净化",
        "点击链接时去除常见广告参数和部分中转页，跳过签名及授权链接。",
      ],
      ["sponsored", "推广信息流", "识别社交动态中的赞助标签。"],
      [
        "mail",
        "邮箱广告",
        "隐藏 Gmail、Outlook 和 Yahoo 邮箱中明确标注的广告位。",
      ],
      ["social", "分享浮条", "隐藏悬浮分享按钮与第三方分享栏。"],
      [
        "autoplay",
        "阻止自动播放",
        "尝试暂停没有用户操作的音视频。可在本站选项中单独关闭。",
      ],
      [
        "twitch",
        "Twitch 广告静音",
        "检测到直播广告标记时静音，标记消失后恢复。",
      ],
      ["可选域名订阅"],
      [
        "poplist",
        "弹窗广告域名",
        "HaGeZi Pop-Up Ads · 阻止列入名单的跨站广告与跳转。",
      ],
      [
        "fake",
        "虚假网站",
        "HaGeZi Fake · 阻止已收录的仿冒商店、订阅陷阱等域名。",
      ],
      [
        "threat",
        "威胁域名",
        "HaGeZi TIF Mini · 可辅助拦截恶意域名，无法识别所有风险。",
      ],
      ["网络限制"],
      [
        "signals",
        "发送隐私偏好",
        "为请求添加 DNT 和 Sec-GPC 请求头。网站是否响应取决于其自身实现。",
      ],
      ["ping", "访问回报", "阻止跨站 ping 请求，可能影响访问统计。"],
      ["widgets", "社交组件", "阻止部分第三方社交嵌入和 SDK，可能影响登录。"],
      ["fonts", "第三方字体", "减少远程字体请求，可能影响图标显示。"],
      [
        "scripts",
        "第三方脚本",
        "严格模式，可能影响登录、支付及播放器。修改后刷新网页。",
      ],
      ["YouTube 专注模式"],
      ["shorts", "Shorts 短视频"],
      ["homeFeed", "首页信息流"],
      ["recommendations", "侧栏推荐和片尾视频墙"],
      ["comments", "评论区"],
      ["chat", "直播聊天"],
      ["merch", "商品和票务"],
      ["mixes", "自动合辑"],
      ["YouTube 片段跳过"],
      [
        "sponsors",
        "赞助口播",
        "开启任一片段开关后，将向 SponsorBlock 发送视频 ID 的 SHA-256 前四位十六进制字符。服务方可见 IP。只读查询，不提交观看记录。",
      ],
      ["intros", "片头与片尾"],
      ["selfpromo", "自我推广与订阅提醒"],
    ]
      .map(([k, t, d]) =>
        t
          ? toggle(
              k,
              t,
              (d || "") +
                (state.hostVersions?.[k]
                  ? " · " + esc(state.hostVersions[k])
                  : ""),
            )
          : "<h2>" + k + "</h2>",
      )
      .join("") +
    '<p>片段数据由 <a href="https://sponsor.ajay.app/" target="_blank" rel="noreferrer">SponsorBlock 社区</a> 提供，按 CC BY-NC-SA 4.0 使用。回退到片段起点可重看。</p><h2>YouTube 关键词</h2><p>每行一个标题关键词或频道名，匹配后隐藏对应视频卡片，最多 2000 字。</p><textarea maxlength="2000" aria-label="视频关键词" id="keywords">' +
    esc(c.keywords) +
    "</textarea>" +
    button("saveWords", "保存关键词", true) +
    '<h2>本地跳过片段</h2><p>每行填写视频编号、开始秒数、结束秒数，用空格分隔。支持 B 站 BV 号和 YouTube 视频 ID。多 P 可写 BV14741127BN:2。只存在本机，开启视频增强后生效。</p><textarea id="manual" maxlength="30000" aria-label="本地跳过片段" placeholder="BV14741127BN 10 25">' +
    esc(state.manual || "") +
    "</textarea>" +
    button("saveManual", "保存片段", true);
  const page = [
    () =>
      metrics() +
      toggle("enabled", "全局防护", "修改网络规则后，请刷新目标网页。") +
      row(
        "定时暂停",
        state.until
          ? "预计 " + new Date(state.until).toLocaleTimeString() + " 恢复"
          : "只暂停本机的过滤，不同步到其他设备。",
        state.until
          ? button("resume", "立即恢复")
          : button("pause", "暂停 10 分钟", false, !c.enabled),
      ) +
      mode() +
      row(
        "网络规则",
        state.count
          ? state.count.toLocaleString() +
              " 条来源规则 · 合并后启用 " +
              state.size.toLocaleString() +
              " 条"
          : "规则尚未初始化",
        button("update", "立即更新", true),
      ) +
      toggle(
        "auto",
        "自动更新",
        "每天检查，间隔至少三天下载一次，失败保留旧规则。",
      ) +
      "<h2>订阅版本</h2>" +
      ["EasyList", "EasyList China", "EasyPrivacy", "Fanboy 反干扰"]
        .map((n, i) =>
          row(n, "", "<code>" + esc(state.versions?.[i] || "—") + "</code>"),
        )
        .join("") +
      "<p>统计包括本地解压安装时匹配的网络阻止规则、隐藏元素及识别的视频广告，可能重复计数。</p>",
    () =>
      mode() +
      Object.entries(filters)
        .map(([k, [t, d]]) => toggle(k, t, d))
        .join("") +
      toggle(
        "annotations",
        "隐藏 YouTube 注释",
        "隐藏视频提示卡和片尾推荐，保留字幕、播放控件和章节。",
      ) +
      select(
        "cookie",
        "Cookie 弹窗",
        "隐藏不会替你同意。自动拒绝仅点击已识别的拒绝按钮。",
        { off: "关闭", hide: "仅隐藏", reject: "尝试拒绝并隐藏" },
      ),
    () =>
      '<p>每行一条。删除对应行并保存即可撤销点选屏蔽。网页元素规则需要开启页面净化。</p><p>阻止域名　||ads.example.com^<br>放行域名　@@||safe.example.com^<br>隐藏元素　example.com##.ad-banner</p><textarea spellcheck="false" aria-label="个人规则" id="rules">' +
      esc(c.custom) +
      '</textarea><div class="buttons">' +
      button("save", "保存规则", true) +
      button("undo", "移除最后一条并保存") +
      "</div>",
    () =>
      '<p>填写域名以暂停该站及子域的防护。可在插件弹窗调整本站选项。</p><div class="buttons"><input type="text" aria-label="域名" id="domain" placeholder="example.com">' +
      button("add", "加入白名单", true) +
      "</div><h2>站点例外</h2>" +
      (Object.entries(c.sites)
        .map(([h, v], i) =>
          row(
            esc(h),
            Object.entries(v)
              .map(([k, b]) => (siteKeys[k] || "防护") + (b ? "开" : "关"))
              .join(" · "),
            button("del" + i, "恢复默认"),
          ),
        )
        .join("") || "<p>还没有网站例外。</p>"),
    () =>
      select("theme", "界面主题", "弹窗和设置页共用。", {
        light: "浅青灰",
        dark: "中性黑",
        auto: "跟随系统",
        sand: "暖沙",
      }) +
      row(
        "图表强调色",
        "",
        '<input aria-label="强调色" id="accent" type="color" value="' +
          c.accent +
          '">',
      ) +
      toggle(
        "swap",
        "用图片替换广告",
        "仅替换识别到尺寸的广告位，默认使用抽象图案。",
      ) +
      row(
        "本地图片",
        state.picture ? "正在使用自选图片" : "支持 PNG、JPEG、WebP，最大 2 MB",
        button("choose", "选择图片") + button("clear", "还原"),
      ) +
      '<input hidden id="image" type="file" accept="image/png,image/jpeg,image/webp">',
    () =>
      toggle(
        "sync",
        "Chrome 设置同步",
        "默认关闭。同步包含白名单、主题和个人规则，限 8 KB。开启前请确认浏览器已启用同步。",
        state.sync,
      ) +
      row(
        "文件备份",
        "包含设置和个人规则，不含图片、统计、同步开关及订阅缓存。",
        button("export", "导出") + button("import", "导入"),
      ) +
      '<input hidden id="backup" type="file" accept=".json"><h2>数据与权限</h2><p>过滤在本地执行。规则更新连接订阅源。启用片段跳过后会向 SponsorBlock 查询片段。开启同步后，设置将写入 Chrome 同步存储。网页访问权限用于识别广告元素和应用站点例外。</p>',
    tools,
  ];
  return (
    "<nav>" +
    tabs
      .map(
        (t, i) =>
          '<button id="nav' +
          i +
          '" aria-current="' +
          (view === i) +
          '">' +
          t +
          "</button>",
      )
      .join("") +
    "</nav><h1>" +
    tabs[view] +
    "</h1>" +
    page[view]()
  );
}
function render() {
  document.body.dataset.theme =
    c.theme === "auto"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : c.theme;
  document.body.style.setProperty("--accent", c.accent);
  $("app").innerHTML = popup ? panel() : options();
}
async function load(msg = "") {
  state = await api("state", { popup });
  c = structuredClone(state.c);
  render();
  if (state.until) {
    for (const k of ["enabled", "site", "picker", "zap"])
      if ($(k)) $(k).disabled = true;
  }
  if (popup && state.until) {
    $("notice").innerHTML = button("resume", "已暂停 · 立即恢复");
    return;
  }
  if (popup && $("domains"))
    $("domains").parentElement.ontoggle = async (e) => {
      if (!e.target.open) return;
      const list = await api("domains", { tabId: tab.id });
      if ($("domains"))
        $("domains").textContent =
          list.map(([h, n]) => h + " × " + n).join(" · ") ||
          "暂无记录（仅解压版）";
    };
  $("notice").textContent = state.error || msg;
}
async function action(e) {
  const el = e.target,
    id = el.id;
  if (
    !id ||
    busy ||
    (e.type === "click" && el.tagName !== "BUTTON") ||
    (e.type === "change" && el.tagName === "TEXTAREA")
  )
    return;
  const pendingWords = $("keywords")?.value,
    pendingManual = $("manual")?.value;
  if (
    id.startsWith("nav") &&
    $("manual") &&
    (pendingWords !== c.keywords || pendingManual !== (state.manual || "")) &&
    !confirm("放弃尚未保存的关键词或片段？")
  )
    return;
  busy = true;
  const expanded = $("extra") && !$("extra").hidden;
  try {
    let msg = "已保存",
      save = true;
    if (id.startsWith("nav")) {
      view = Number(id.slice(3));
      await load();
      $(id).focus();
      return;
    }
    if (id === "open") return await chrome.runtime.openOptionsPage();

    if (id === "pause" || id === "resume") {
      await api(id);
      await load();
      return;
    }
    if (id === "saveManual") {
      await api("manual", { value: $("manual").value });
      await load("片段已保存");
      return;
    }
    if (id === "saveWords") {
      c.keywords = $("keywords").value.trim();
      await api("save", { c });
      await load("关键词已保存");
      return;
    }
    if (id === "more") {
      $("extra").hidden = !expanded;
      return;
    }
    if (id === "picker" || id === "zap") {
      try {
        await chrome.tabs.sendMessage(tab.id, { op: id });
        window.close();
      } catch {
        throw Error("请刷新普通网页后重试。");
      }
      return;
    }
    if (id === "choose" || id === "import") {
      $(id === "choose" ? "image" : "backup").click();
      return;
    }
    if (id === "export") {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(c, null, 2)], { type: "application/json" }),
      );
      a.download = "AdVoid.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      return;
    }
    if (id === "update") {
      save = false;
      $("notice").textContent = "正在更新规则…";
      await api("refresh");
      msg = "已更新";
    } else if (id === "sync") {
      save = false;
      if (state.sync) await api("sync", { on: false });
      else {
        const pull = confirm(
          "确定：优先使用云端配置（如有）。取消：选择上传本地配置。",
        );
        if (!pull && !confirm("用本地配置覆盖云端并开启同步？")) return;
        await api("sync", { on: true, pull });
      }
    } else if (id === "image" || id === "clear") {
      save = false;
      let data = "";
      if (id === "image") {
        const f = el.files[0];
        if (!f) return;
        if (f.size > 2097152) throw Error("图片超过 2 MB");
        data = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = reject;
          r.readAsDataURL(f);
        });
      }
      await api("image", { data });
    } else if (id === "backup") {
      if (!el.files[0] || !confirm("覆盖当前设置和个人规则？")) return;
      c = validate(JSON.parse(await el.files[0].text()));
    } else if (id === "save" || id === "undo") {
      c.custom = $("rules").value.trim();
      if (id === "undo")
        c.custom = c.custom.split("\n").slice(0, -1).join("\n");
      for (const [i, line] of c.custom.split("\n").entries())
        if (line.includes("##"))
          try {
            document.querySelector(line.split("##")[1]);
          } catch {
            throw Error("选择器无效，第 " + (i + 1) + " 行");
          }
    } else if (id === "add") {
      const h = new URL("https://" + $("domain").value.trim()).hostname;
      if (!domain.test(h)) throw Error("请输入有效域名");
      c.sites[h] = { ...c.sites[h], enabled: false };
    } else if (id.startsWith("del"))
      delete c.sites[Object.keys(c.sites)[Number(id.slice(3))]];
    else if (id === "reset") delete c.sites[host];
    else if (id === "site" || id.startsWith("s_")) {
      const k = id === "site" ? "enabled" : id.slice(2);
      (c.sites[host] ??= {})[k] = el.getAttribute("aria-pressed") !== "true";
    } else if (Object.hasOwn(c, id)) {
      c[id] = typeof c[id] === "boolean" ? !c[id] : el.value;
      if (id === "mode" && c.mode !== "custom") {
        for (const k in filters)
          c[k] = k !== "distraction" || c.mode === "strong";
        c.cookie = "hide";
      } else if (id in filters || id === "cookie") c.mode = "custom";
    } else return;
    if (save && Object.hasOwn(hostSources, id) && c[id])
      $("notice").textContent = "正在从 GitHub 下载 HaGeZi 域名订阅…";
    if (save) await api("save", { c });
    await load(msg);
    if (expanded) $("extra").hidden = false;
    $(id)?.focus();
  } catch (err) {
    $("notice").textContent = err.message;
    c = structuredClone(state.c);
  } finally {
    if ($("keywords") && pendingWords != null && id !== "saveWords")
      $("keywords").value = pendingWords;
    if ($("manual") && pendingManual != null && id !== "saveManual")
      $("manual").value = pendingManual;
    busy = false;
  }
}
document.addEventListener("click", action);
document.addEventListener("change", action);
async function init() {
  if (popup) {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (/^https?:/.test(tab?.url)) {
      const h = new URL(tab.url).hostname;
      if (domain.test(h) && h !== "chromewebstore.google.com") host = h;
    }
  }
  await load();
}
init().catch((e) => ($("notice").textContent = e.message));

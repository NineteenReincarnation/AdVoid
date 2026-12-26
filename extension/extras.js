// Helpers live in the extension's isolated world, never in the site's JS context.
globalThis.advoidExtras = (() => {
  const is = (h) =>
    location.hostname === h || location.hostname.endsWith("." + h);
  let events,
    muted = new Map(),
    lastGesture = -Infinity;
  const signed =
    /^(signature|sig|token|code|state|key|access_token|auth|expires|x-amz-.+|x-goog-.+|policy|redirect_uri|samlrequest)$/i;
  const tracking =
    /^(utm_.+|fbclid|gclid|gclsrc|dclid|msclkid|twclid|ttclid|igshid|igsh|mc_cid|mc_eid|yclid|gbraid|wbraid|_hsenc|_hsmi|hsCtaTracking|vero_id|mkt_tok|oly_anon_id|srsltid|spm|scm|from_source|share_source|share_medium|share_plat|share_session_id|share_tag|vd_source)$/i;
  function clean(value) {
    try {
      let u = new URL(value);
      if (
        !/^https?:$/.test(u.protocol) ||
        u.username ||
        u.password ||
        [...u.searchParams.keys()].some((k) => signed.test(k))
      )
        return value;
      const param = {
        "www.google.com/url": "q",
        "www.google.com.hk/url": "q",
        "l.facebook.com/l.php": "u",
        "lm.facebook.com/l.php": "u",
        "out.reddit.com/": "url",
      }[u.host + u.pathname];
      if (param && u.searchParams.has(param)) {
        const next = new URL(u.searchParams.get(param));
        if (
          next.protocol === "https:" &&
          !next.username &&
          !next.password &&
          !next.port &&
          next.hostname.includes(".") &&
          !/^[\d.]+$/.test(next.hostname)
        )
          u = next;
      }
      if ([...u.searchParams.keys()].some((k) => signed.test(k))) return value;
      const fields = u.search
        .slice(1)
        .split("&")
        .filter((f) => {
          const k = decodeURIComponent(f.split("=")[0]);
          return (
            !tracking.test(k) &&
            !(k === "si" && /(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname))
          );
        });
      if (fields.length !== u.search.slice(1).split("&").length)
        u.search = fields.join("&");
      return u.href;
    } catch {
      return value;
    }
  }
  function link(e) {
    const a = e.target.closest?.("a[href]");
    if (
      !a ||
      a.hasAttribute("download") ||
      (a.hasAttribute("ping") && a.closest("form")) ||
      !/^https?:/.test(a.href)
    )
      return;
    const before = a.getAttribute("href"),
      after = clean(a.href);
    if (after === a.href) return;
    a.setAttribute("href", after);
    setTimeout(() => {
      if (a.getAttribute("href") === after) a.setAttribute("href", before);
    }, 1000);
  }
  function start(cfg) {
    stop();
    events = new AbortController();
    const on = (name, f) =>
      document.addEventListener(name, f, {
        capture: true,
        signal: events.signal,
      });
    if (
      cfg.video &&
      (is("youtube.com") || is("youtube-nocookie.com") || is("bilibili.com"))
    ) {
      let current = "",
        ranges = [],
        done = new Set();
      const signal = events.signal;
      let lastURL,
        request = 0;
      const check = () => {
        if (lastURL !== location.href) {
          lastURL = location.href;
          const url = new URL(lastURL);
          const p = url.searchParams.get("p");
          const bv = url.pathname.match(/^\/video\/(BV\w{10})/)?.[1];
          const id = is("bilibili.com")
            ? bv
              ? bv + (p && +p > 1 ? ":" + p : "")
              : ""
            : url.pathname === "/watch"
              ? url.searchParams.get("v")
              : url.pathname.match(
                  /^\/(?:embed|shorts|live)\/([-\w]{11})/,
                )?.[1];
          if (id !== current) {
            current = id;
            done.clear();
            ranges = [];
            const token = ++request;
            if (id)
              chrome.runtime
                .sendMessage({ op: "localRanges", id })
                .then((r) => {
                  if (
                    !signal.aborted &&
                    token === request &&
                    Array.isArray(r.data)
                  ) {
                    ranges = r.data;
                    check();
                  }
                })
                .catch(() => {});
          }
        }
        if (!ranges.length || done.size === ranges.length) return;
        const v = document.querySelector(
          ".bpx-player-video-wrap video,.html5-video-player video,.bilibili-player-video video",
        );
        if (
          !v ||
          v.seeking ||
          v.paused ||
          v.closest(".ad-showing,.ad-interrupting") ||
          !Number.isFinite(v.duration)
        )
          return;
        for (const pair of ranges)
          if (
            !done.has(pair) &&
            v.currentTime >= pair[0] &&
            v.currentTime < pair[1] &&
            pair[1] <= v.duration
          ) {
            done.add(pair);
            v.currentTime = pair[1];
            break;
          }
      };
      check();
      for (const type of [
        "timeupdate",
        "playing",
        "loadedmetadata",
        "seeked",
        "yt-navigate-finish",
      ])
        on(type, check);
    }
    if (cfg.links)
      for (const k of ["click", "auxclick", "contextmenu"]) on(k, link);
    if (cfg.autoplay) {
      const allowed = new WeakMap();
      const gesture = (e) => {
        if (e.isTrusted) lastGesture = performance.now();
      };
      for (const name of ["pointerdown", "keydown", "click"]) on(name, gesture);
      on("play", (e) => {
        const v = e.target;
        if (
          !v.matches?.("video,audio") ||
          v.srcObject ||
          v.closest(".ad-showing,.ad-interrupting") ||
          document.pictureInPictureElement === v
        )
          return;
        if (performance.now() - lastGesture < 1600)
          allowed.set(v, v.currentSrc || v.src);
        if (allowed.get(v) !== (v.currentSrc || v.src)) v.pause();
      });
    }
  }
  function unmute() {
    for (const [v, m] of muted) if (v.muted) v.muted = m;
    muted.clear();
  }
  function stop() {
    events?.abort();
    unmute();
    lastGesture = -Infinity;
  }
  function scan(cfg, hide) {
    const remove = (q) =>
      document.querySelectorAll(q).forEach((el) => hide(el));
    if (cfg.social)
      remove(
        ".addthis_toolbox,.addthis-smartlayers,.sharethis-inline-share-buttons,.sharethis-sticky-share-buttons,.a2a_floating_style,.bdsharebuttonbox,.shareaholic-canvas,.jiathis_style,.social-share-bar,.sticky-share-buttons",
      );
    if (cfg.mail) {
      if (is("mail.google.com"))
        remove(
          'tr.zA:has([data-ad-id]),tr.zA:has([data-ad-slot]),[role="main"] [data-advertiser-id],.aKB:has([aria-label="Ad"])',
        );
      if (is("outlook.live.com") || is("outlook.office.com"))
        remove(
          '[data-app-section="AdPane"],[data-testid="ad-banner"],[data-ad-container],#adContainer',
        );
      if (is("mail.yahoo.com"))
        remove(
          '[data-test-id="native-ad"],[data-test-id="right-rail-ad"],[data-test-id="ad-slot"]',
        );
    }
    if (cfg.sponsored) {
      const selector =
        is("x.com") || is("twitter.com")
          ? 'article[data-testid="tweet"]'
          : is("facebook.com") || is("instagram.com")
            ? 'article,[role="article"]'
            : is("linkedin.com")
              ? ".feed-shared-update-v2"
              : is("weibo.com")
                ? "article"
                : is("reddit.com")
                  ? "shreddit-post"
                  : is("zhihu.com")
                    ? ".TopstoryItem"
                    : is("xiaohongshu.com")
                      ? ".note-item"
                      : null;
      if (selector)
        for (const post of document.querySelectorAll(selector)) {
          if (
            post.matches(
              '[promoted=""],[promoted="true" i],[promoted="1"],[data-promoted=true]',
            ) ||
            post.querySelector(
              '[aria-label="Sponsored"],[aria-label="Promoted"],[aria-label="赞助内容"],[aria-label="推广"],[data-testid="promotedIndicator"],.sponsored-label,.ad-badge',
            )
          )
            hide(post);
        }
    }
    if (is("twitch.tv") && cfg.twitch) {
      const player = document.querySelector(
        '[data-a-target="video-player"],.video-player',
      );
      const v = player?.querySelector("video");
      if (
        v &&
        player.querySelector(
          '[data-a-target="video-ad-overlay"],[data-test-selector="ad-banner-default-text"],[data-a-target="video-ad-countdown"]',
        )
      ) {
        if (!muted.has(v)) muted.set(v, v.muted);
        v.muted = true;
      } else unmute();
    }
  }
  return { clean, start, stop, scan };
})();

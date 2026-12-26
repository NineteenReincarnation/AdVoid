// Runs only on YouTube documents, including third-party embeds.
(() => {
  const adPlayer =
    ".html5-video-player.ad-showing,.html5-video-player.ad-interrupting";
  const ads = [
    ".ytp-ad-overlay-container",
    ".ytp-ad-image-overlay",
    ".ytp-ad-overlay-slot",
    ".ytp-ad-survey",
    "ytd-companion-slot-renderer",
    "ytd-action-companion-ad-renderer",
    "ytd-promoted-video-renderer",
    "ytd-ad-slot-renderer",
    "ytd-banner-promo-renderer",
    "ytd-in-feed-ad-layout-renderer",
    "ytd-promoted-sparkles-web-renderer",
    "ytd-display-ad-renderer",
    "ytd-promoted-sparkles-text-search-renderer",
    "ytm-promoted-video-renderer",
    "ytm-ad-slot-renderer",
    "ytmusic-mealbar-promo-renderer",
    "#player-ads",
    "#masthead-ad",
    ".ytp-ad-player-overlay-flyout-cta",
  ].join(",");
  const notes =
    ".ytp-cards-teaser,.ytp-ce-element,.ytp-iv-video-content,.annotation.annotation-type-text,.ytp-cards-button";
  const skip =
    ".ytp-skip-ad-button,.ytp-ad-skip-button,.ytp-ad-skip-button-modern,.ytp-skip-ad-button-modern";
  const active = new Map(),
    hidden = new Map();
  let generation = 0,
    scheduled,
    interval,
    observer,
    options = {};
  function restore(v, state) {
    if (v.playbackRate === state.applied) v.playbackRate = state.rate;
    if (v.muted) v.muted = state.mute;
    active.delete(v);
  }
  function playback() {
    if (!options.video) return;
    const playing = new Set();
    const players = document.querySelectorAll(adPlayer);
    // Only active ad players need retries while the skip control loads.
    if (players.length && interval == null)
      interval = setInterval(playback, 300);
    if (!players.length && interval != null) {
      clearInterval(interval);
      interval = null;
    }
    for (const player of players) {
      const v =
        player.querySelector("video.html5-main-video") ||
        player.querySelector("video");
      if (v) playing.add(v);
      if (v && Number.isFinite(v.duration) && v.duration > 0) {
        let state = active.get(v);
        if (!state) {
          state = { rate: v.playbackRate, mute: v.muted, applied: 16 };
          active.set(v, state);
          chrome.runtime.sendMessage({ op: "hit", n: 1 }).catch(() => {});
        }
        if (!v.muted) v.muted = true;
        if (v.playbackRate !== state.applied) {
          try {
            v.playbackRate = state.applied;
          } catch {
            state.applied = 4;
            try {
              v.playbackRate = 4;
            } catch {}
          }
        }
      }
      for (const button of player.querySelectorAll(skip)) {
        if (
          button.disabled ||
          button.matches("[aria-disabled=true], [hidden]") ||
          button.closest("a,form,[hidden],[aria-hidden=true]") ||
          !button.getClientRects().length ||
          getComputedStyle(button).visibility === "hidden"
        )
          continue;
        if (/premium|subscribe|会员|购买|付费/i.test(button.textContent))
          continue;
        const state = active.get(v);
        if (state && Date.now() - state.last < 1000) break;
        if (state) state.last = Date.now();
        button.click();
        break;
      }
    }
    for (const [v, state] of active) if (!playing.has(v)) restore(v, state);
  }

  const focus = {
    shorts:
      'ytd-reel-shelf-renderer,ytd-reel-item-renderer,ytm-shorts-lockup-view-model,ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts]),ytd-guide-entry-renderer:has(a[href="/shorts"])',
    recommendations:
      "#related,ytd-watch-next-secondary-results-renderer,.ytp-endscreen-content",
    comments:
      "ytd-comments,#comments.ytd-watch-flexy,ytm-comment-section-renderer",
    chat: "ytd-live-chat-frame,#chat-container",
    merch:
      "ytd-merch-shelf-renderer,ytd-ticket-shelf-renderer,ytd-product-list-renderer",
    homeFeed: 'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer',
    mixes:
      'ytd-radio-renderer,ytd-compact-radio-renderer,ytd-rich-item-renderer:has(a[href*="list=RD"])',
  };
  let previous = "",
    ranges = [],
    done = new Set(),
    segmentEvents,
    lastURL,
    segmentRequest = 0;
  function segments() {
    if (lastURL !== location.href) {
      lastURL = location.href;
      const url = new URL(lastURL);
      const id =
        url.pathname === "/watch"
          ? url.searchParams.get("v")
          : url.pathname.match(/^\/(?:embed|shorts|live)\/([-\w]{11})/)?.[1];
      if (id !== previous) {
        previous = id;
        ranges = [];
        done.clear();
        const n = ++segmentRequest;
        if (/^[-\w]{11}$/.test(id || ""))
          chrome.runtime
            .sendMessage({ op: "segments", id })
            .then((r) => {
              if (
                previous === id &&
                segmentRequest === n &&
                Array.isArray(r.data)
              ) {
                ranges = r.data;
                segments();
              }
            })
            .catch(() => {});
      }
    }
    if (!ranges.length || done.size === ranges.length) return;
    const v = document.querySelector(
      "#movie_player video.html5-main-video,.html5-video-player video",
    );
    if (
      !v ||
      v.paused ||
      v.seeking ||
      v.closest(adPlayer) ||
      !Number.isFinite(v.duration)
    )
      return;
    for (const pair of ranges) {
      const [start, end] = pair;
      if (
        !done.has(pair) &&
        start <= v.currentTime &&
        v.currentTime < end - 0.2 &&
        end <= v.duration + 0.3 &&
        end - start < v.duration * 0.95
      ) {
        done.add(pair);
        v.currentTime = Math.min(end, v.duration);
        break;
      }
    }
  }
  let query = "",
    words = [];
  function scan() {
    scheduled = null;
    playback();
    const targets = new Set(query ? document.querySelectorAll(query) : []);
    if (words.length)
      for (const card of document.querySelectorAll(
        "ytd-video-renderer,ytd-compact-video-renderer,ytd-rich-item-renderer,yt-lockup-view-model",
      )) {
        const title = Array.from(
          card.querySelectorAll(
            "#video-title,#channel-name,.yt-lockup-metadata-view-model__title,yt-content-metadata-view-model a",
          ),
        )
          .map((el) => el.textContent)
          .join(" ")
          .toLowerCase();
        if (words.some((w) => title.includes(w))) targets.add(card);
      }
    let hits = 0;
    for (const [el, prev] of hidden) {
      if (!el.isConnected || !targets.has(el)) {
        if (el.style.display === "none")
          el.style.setProperty("display", ...prev);
        hidden.delete(el);
      }
    }
    for (const el of targets) {
      if (!hidden.has(el)) {
        hidden.set(el, [
          el.style.display,
          el.style.getPropertyPriority("display"),
        ]);
        if (el.matches(ads)) hits++;
      }
      if (el.style.display !== "none")
        el.style.setProperty("display", "none", "important");
    }
    if (hits)
      chrome.runtime.sendMessage({ op: "hit", n: hits }).catch(() => {});
  }
  function stop() {
    ++generation;
    clearInterval(interval);
    interval = null;
    segmentEvents?.abort();
    segmentRequest++;
    lastURL = null;
    previous = "";
    ranges = [];
    done.clear();
    clearTimeout(scheduled);
    scheduled = null;
    observer?.disconnect();
    for (const [v, state] of active) restore(v, state);
    for (const [el, prev] of hidden)
      if (el.style.display === "none") el.style.setProperty("display", ...prev);
    hidden.clear();
    options = {};
    query = "";
    words = [];
  }
  async function start() {
    stop();
    const n = generation;
    const response = await chrome.runtime.sendMessage({ op: "youtube" });
    if (n !== generation || !response?.data?.enabled) return;
    options = response.data;
    query = [
      options.video && ads,
      options.annotations && notes,
      ...Object.entries(focus)
        .filter(([k]) => options[k])
        .map(([, q]) => q),
    ]
      .filter(Boolean)
      .join(",");
    words = (options.keywords || "")
      .toLowerCase()
      .split("\n")
      .map((w) => w.trim())
      .filter(Boolean);

    if (options.categories?.length) {
      segments();
      segmentEvents = new AbortController();
      for (const type of [
        "timeupdate",
        "playing",
        "loadedmetadata",
        "seeked",
        "yt-navigate-finish",
      ])
        document.addEventListener(type, segments, {
          capture: true,
          signal: segmentEvents.signal,
        });
    }
    if (
      !options.video &&
      !options.annotations &&
      !options.keywords &&
      !Object.keys(focus).some((k) => options[k])
    )
      return;
    observer = new MutationObserver((records) => {
      // Time counters and subtitle text cannot change CSS matches.
      if (
        records.every(
          (r) =>
            r.type === "childList" &&
            r.addedNodes.length === 1 &&
            r.removedNodes.length === 1 &&
            r.addedNodes[0].nodeType === 3 &&
            r.removedNodes[0].nodeType === 3 &&
            (!words.length ||
              !r.target.closest?.(
                "ytd-video-renderer,ytd-compact-video-renderer,ytd-rich-item-renderer,yt-lockup-view-model",
              )),
        )
      )
        return;
      if (
        records.some((r) => r.target.classList?.contains("html5-video-player"))
      )
        playback();
      if (
        records.every(
          (r) =>
            r.type === "attributes" &&
            r.attributeName === "class" &&
            !r.target.closest?.(".html5-video-player") &&
            !r.target.matches?.(ads),
        )
      )
        return;
      if (!scheduled) scheduled = setTimeout(scan, 100);
    });
    observer.observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "hidden", "disabled", "aria-disabled"],
    });
    scan();
  }
  chrome.runtime.onMessage.addListener((m) => {
    if (m.op === "revision") start();
  });
  addEventListener("pagehide", stop);
  addEventListener("pageshow", (e) => {
    if (e.persisted) start();
  });
  start();
})();

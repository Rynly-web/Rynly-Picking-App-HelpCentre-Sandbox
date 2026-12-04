/* Rynly Help Centre – dependency-free, hash-routed, data-driven application.
 * All route/heading/body content is rendered using DOM APIs and textContent.
 * No server rewrite rules required: bookmarked routes work with GitHub Pages.
 */
(function () {
  "use strict";
  const data = window.RYNLY_CONTENT;
  const config = window.RYNLY_CONFIG;
  const site = data.site || {};
  const supportSettings = data.supportSettings || {};
  const guidesVisible = site.home?.showGuides !== false;
  const imageVariants = window.RYNLY_IMAGE_VARIANTS || {};
  const mediaSettings = window.RYNLY_MEDIA_SETTINGS || {};
  const faqSections = window.RYNLY_FAQ_SECTIONS || [];
  // Cache resolved FAQ image paths within the session so navigation does not
  // repeatedly request the same missing URL before finding a legacy asset.
  const resolvedImagePaths = new Map();
  const unavailableImagePaths = new Set();
  const app = document.getElementById("app");
  // A top-level guide can be a single video or a selector containing videos.
  // Child videos use stable URLs: #/guides/<section-id>/<video-id>.
  const videosById = new Map();
  data.guides.forEach(guide => {
    if (Array.isArray(guide.videos)) {
      // Keep old links to a guide when it becomes a video group.
      videosById.set(guide.id, {video:guide, parent:null, route:"guides/" + guide.id});
      guide.videos.forEach(video => videosById.set(video.id, {
        video, parent: guide, route: "guides/" + guide.id + "/" + video.id
      }));
    } else {
      videosById.set(guide.id, {video: guide, parent: null, route: "guides/" + guide.id});
    }
  });

  const byId = (items, id) => items.find(item => item.id === id);
  const href = route => "#/" + (route || "");

  function n(tag, cls, txt) {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (txt !== undefined && txt !== null) element.textContent = String(txt);
    return element;
  }
  function append(parent, ...children) {
    for (const child of children.flat()) {
      if (child !== undefined && child !== null) parent.append(child);
    }
    return parent;
  }
  function svg(name, cls = "") {
    const element = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    element.setAttribute("class", "icon" + (cls ? " " + cls : ""));
    element.setAttribute("aria-hidden", "true");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "#i-" + name);
    element.append(use);
    return element;
  }
  function a(route, className, label) {
    const link = n("a", className, label);
    link.href = href(route);
    return link;
  }
  function back(route, label) {
    const link = a(route, "back-link");
    append(link, svg("arrow-left"), n("span", "", label));
    return link;
  }
  function head(kicker, title, intro) {
    const box = n("header", "page-head");
    if (kicker) box.append(n("p", "page-kicker", kicker));
    box.append(n("h1", "page-title", title));
    if (cleanText(intro)) box.append(formattedGuidance("page-intro editorial-intro", intro));
    return box;
  }
  function crumbs(items) {
    const nav = n("nav", "breadcrumbs");
    nav.setAttribute("aria-label", "Breadcrumb");
    items.forEach((item, index) => {
      if (index > 0) nav.append(svg("chevron-right"));
      nav.append(item.route === null ? n("span", "", item.label) : a(item.route, "", item.label));
    });
    return nav;
  }
  // V32: optional editorial bullet lists.
  function noticePoints(values) {
    return Array.isArray(values) ? values.map(value => typeof value === "string" ? value.trim() : "").filter(Boolean) : [];
  }
  function appendNoticePoints(parent, values) {
    const points = noticePoints(values);
    if (!points.length) return;
    const list = n("ul", "editorial-bullets");
    points.forEach(point => list.append(n("li", "", point)));
    parent.append(list);
  }
  // V33: preserve CMS guidance structure as safe plain text.
  function guidanceBlocks(value) {
    if (typeof value !== "string" || !value.trim()) return [];
    const blocks = [];
    let gap = false;
    for (const line of value.replace(/\r\n?/g, "\n").split("\n")) {
      if (!line.trim()) {
        if (blocks.length) gap = true;
        continue;
      }
      // Recognise ordinary typed bullets; do not interpret HTML or Markdown.
      const bullet = line.match(/^\s*[-*•]\s+(\S.*)$/);
      const previous = blocks[blocks.length - 1];
      if (bullet) {
        if (previous && previous.kind === "list") {
          previous.items.push({ text: bullet[1], gap });
        } else {
          blocks.push({ kind: "list", items: [{ text: bullet[1], gap: false }], gap });
        }
      } else if (previous && previous.kind === "paragraph" && !gap) {
        previous.lines.push(line);
      } else {
        blocks.push({ kind: "paragraph", lines: [line], gap });
      }
      gap = false;
    }
    return blocks;
  }
  function appendFormattedGuidance(parent, value, bullets = []) {
    for (const block of guidanceBlocks(value)) {
      const spacing = block.gap ? " editorial-gap" : "";
      if (block.kind === "paragraph") {
        parent.append(n("p", "editorial-paragraph" + spacing, block.lines.join("\n")));
      } else {
        const list = n("ul", "editorial-bullets" + spacing);
        block.items.forEach(item => list.append(n("li", item.gap ? "editorial-gap" : "", item.text)));
        parent.append(list);
      }
    }
    // Existing CMS bullet fields remain separate, in their original order.
    appendNoticePoints(parent, bullets);
    return parent;
  }
  function formattedGuidance(className, value, bullets = []) {
    const copy = appendFormattedGuidance(n("div", className + " editorial-guidance"), value, bullets);
    return copy;
  }
  function notice(title, message, neutral = false, bullets = []) {
    const box = n("aside", "notice" + (neutral ? " neutral" : ""));
    const copy = n("div");
    if (cleanText(title)) copy.append(n("h3", "", title));
    appendFormattedGuidance(copy, message, bullets);
    append(box, svg(neutral ? "help" : "alert"), copy);
    return box;
  }
  function rowList() { return n("div", "row-list"); }
  // V26 brand icon palette: only named, allowlisted brand colours are applied.
  const brandIconColours = new Set(["orange", "orange-accent", "orange-outline", "teal-100", "teal-200", "teal-300", "teal-500", "teal-700", "teal-800", "teal-900", "white", "black"]);
  function iconTile(className, icon, colour, fallback, size = "") {
    const tile = n("span", className);
    tile.dataset.iconColour = brandIconColours.has(colour) ? colour : fallback;
    tile.append(svg(icon, size));
    return tile;
  }
  function row(route, title, desc, icon, meta, colour) {
    const link = a(route, "row-link");
    const copy = append(n("div", "row-copy"), n("span", "row-title", title));
    if (cleanText(desc)) copy.append(formattedGuidance("row-description editorial-summary", desc));
    if (meta) copy.append(n("span", "row-meta", meta));
    if (icon) append(link, iconTile("row-icon", icon, colour, "teal-700"));
    append(link, copy, svg("chevron-right", "row-chevron"));
    return link;
  }
  function homeLink() {
    const link = a("", "home-link");
    append(link, svg("home", "small"), "Back to Help Centre");
    return link;
  }
  function relatedSection(title, items) {
    if (!items.length) return null;
    const section = n("section", "after-content");
    section.append(n("h2", "section-title", title));
    const list = rowList();
    items.forEach(item => list.append(row(item.route, item.title, null, null, null)));
    append(section, list);
    return section;
  }
  function renderHome() {
    // The visual page title is the clickable site header. Keep an accessible H1.
    app.append(n("h1", "sr-only", "Help Centre"));
    const cards = n("div", "feature-list");
    const features = [
      {route:"support",style:"feature-contact",icon:"headset",title:site.home?.contactTitle || "Contact support",desc:site.home?.contactSubtitle || "Partner support numbers"},
      ...(guidesVisible ? [{route:"guides",style:"feature-guides",icon:"book",title:site.home?.guidesTitle || "Guided videos",desc:site.home?.guidesSubtitle || "Build confidence using the picking app"}] : []),
      {route:"faq",style:"feature-faq",icon:"help",title:site.home?.faqTitle || "Help centre and FAQs",desc:site.home?.faqSubtitle || "Answers and managing issues"}
    ];
    // V27: use the saved card order, ignore duplicates/unknown keys, append missing cards.
    const requested = Array.isArray(site.home?.cardOrder) ? site.home.cardOrder : [];
    const ordered = [...new Set([...requested, "support", "guides", "faq"])].map(key => features.find(f => f.route === key)).filter(Boolean);
    const allowedHomeIcons = new Set(["headset", "phone", "book", "play", "help", "file", "list", "bag"]);
    ordered.forEach(item => {
      const key = item.route === "support" ? "contact" : item.route;
      const shape = site.home?.[key + "Icon"];
      if (allowedHomeIcons.has(shape)) item.icon = shape;
      const card = a(item.route, "feature-card " + item.style);
      append(card,
        iconTile("feature-icon", item.icon, site.home?.[item.route === "support" ? "contactIconColour" : item.route === "guides" ? "guidesIconColour" : "faqIconColour"], item.route === "support" ? "orange-accent" : "white", "large"),
        append(n("div", "feature-copy"), n("span", "feature-title", item.title), cleanText(item.desc) ? formattedGuidance("feature-subtitle editorial-summary", item.desc) : null),
        svg("chevron-right", "feature-arrow")
      );
      cards.append(card);
    });
    app.append(cards);
  }
  // V22 enhancements: optional editorial text, image states and footer exit.
  const cleanText = value => typeof value === "string" ? value.trim() : "";
  function mediaText(parent, value) {
    const text = cleanText(value);
    if (text) parent.append(formattedGuidance("media-explanation editorial-media-copy", value));
  }
  function mediaBullets(parent, values) {
    const points = Array.isArray(values) ? values.map(cleanText).filter(Boolean) : [];
    if (!points.length) return;
    const list = n("ul", "media-bullets editorial-structured-list");
    points.forEach(point => list.append(n("li", "", point)));
    parent.append(list);
  }
  function imageLoadingState(container, img) {
    const indicator = n("span", "image-load-status");
    indicator.setAttribute("role", "status");
    const spinner = n("span", "image-load-spinner");
    spinner.setAttribute("aria-hidden", "true");
    indicator.append(spinner, n("span", "", "Loading image…"));
    container.append(indicator);
    const done = () => {container.classList.remove("image-is-loading", "image-load-failed"); container.removeAttribute("aria-busy"); indicator.hidden = true;};
    const pending = () => {container.classList.remove("image-load-failed"); container.classList.add("image-is-loading"); container.setAttribute("aria-busy", "true"); indicator.hidden = false;};
    pending();
    img.addEventListener("load", done);
    img.addEventListener("error", () => {
      // Earlier handlers may have selected another source. Let that request finish.
      if (!img.complete) return;
      done();
      if (container.isConnected) { indicator.replaceChildren(n("span", "", "Image unavailable")); indicator.hidden = false; container.classList.add("image-load-failed"); }
    });
    if (img.complete && img.naturalWidth > 0) done();
  }
  function installFooterExit() {
    const footer = document.querySelector(".site-footer");
    const brand = footer?.querySelector(".footer-brand");
    if (!brand) return;
    const button = n("button", "footer-brand footer-exit");
    button.type = "button";
    button.setAttribute("aria-label", "Return to Rynly Picking App");
    button.append(...brand.childNodes);
    brand.replaceWith(button);
    const status = n("p", "footer-exit-status");
    status.setAttribute("role", "status");
    status.hidden = true;
    footer.insertAdjacentElement("afterend", status);
    button.addEventListener("click", () => {
      // Native Custom Tab/WebView closure is controlled by the host app.
      // Do not blindly navigate history (hash routes are internal pages).
      try { window.close(); } catch (_) { /* browser may disallow closure */ }
      status.textContent = "Use the browser’s close (×) button to return to the Rynly Picking App.";
      status.hidden = false;
    });
  }
  function renderSupport() {
    append(app, back("", "Help Centre"), head(null, cleanText(supportSettings.supportPageTitle) || "Contact support"));
    const grid = n("div", "support-grid");
    data.support.forEach(item => {
      // Optional support notice; ordinary contact cards are unchanged.
      if (item.asNotice === true) {
        const hasGuidance = Boolean(cleanText(item.description));
        const box = notice(hasGuidance ? item.name : "", hasGuidance ? item.description : item.name, false, item.bullets);
        box.style.gridColumn = "1 / -1";
        const copy = box.lastElementChild;
        if (!hasGuidance) copy.querySelector("h3")?.remove();
        if (cleanText(item.phone)) {
          copy.append(append(n("div", "support-actions"), n("span", "support-phone", item.phone)));
        }
        grid.append(box);
        return;
      }
      const card = n("section", "support-card");
      append(card,
        n("h2", "support-name", item.name),
        formattedGuidance("support-description", item.description, item.bullets),
        append(n("div", "support-actions"), n("span", "support-phone", item.phone)));
      grid.append(card);
    });

    const email = n("section", "media-card after-content");
    email.append(n("h2", "media-title", "Rynly support email"));
    // Display the support email as plain text: no mailto link or arrow.
    const emailRow = n("div", "support-email-row");
    append(emailRow, svg("mail"), n("span", "support-email-address", config.supportEmail));
    append(email,
      emailRow,
      formattedGuidance("support-email-note", supportSettings.supportEmailNote || site.supportEmailNote || "Please CC ondemand@sainsburys.co.uk when contacting support.", supportSettings.supportEmailBullets));

    const reminder = notice(supportSettings.operationalReminderTitle || site.operationalReminderTitle || "Operational reminder", (noticePoints(supportSettings.operationalReminderBullets).length ? cleanText(supportSettings.operationalReminderText ?? site.operationalReminderText) : (supportSettings.operationalReminderText || site.operationalReminderText || "For extra drivers or taking a store offline, use the dedicated marketplace support contacts and approved procedures; Rynly support cannot take the store offline.")), false, supportSettings.operationalReminderBullets);
    const sections = {contacts: grid, email, reminder};
    // V31: independent, opt-in support notice. Reuse the existing notice style.
    const customNotice = supportSettings.supportNotice;
    if (customNotice?.published === true) {
      const title = cleanText(customNotice.title);
      const text = cleanText(customNotice.text);
      const bullets = noticePoints(customNotice.bullets);
      if (title || text || bullets.length) {
        const allowedIcons = new Set(["alert", "help", "check", "phone", "headset", "book", "file", "clock"]);
        const icon = allowedIcons.has(customNotice.icon) ? customNotice.icon : "alert";
        const box = notice(title, text, false, bullets);
        box.firstElementChild.replaceWith(svg(icon));
        const copy = box.lastElementChild;
        if (!title) copy.querySelector("h3")?.remove();
        if (!text) copy.querySelector("p")?.remove();
        sections.supportNotice = box;
      }
    }
    const requested = Array.isArray(supportSettings.sectionOrder) ? supportSettings.sectionOrder : [];
    const order = [...new Set([...requested, "contacts", "email", "reminder", "supportNotice"])];
    const stack = n("div", "support-section-stack");
    for (const key of order) {
      if (typeof key === "string" && Object.prototype.hasOwnProperty.call(sections, key)) stack.append(sections[key]);
    }
    app.append(stack);
    app.append(append(n("div", "after-content"), homeLink()));
  }
  function renderGuides() {
    append(app, back("", "Help Centre"), head(null, site.home?.guidesTitle || "Guided videos"));
    const list = rowList();
    data.guides.forEach(guide => {
      list.append(row("guides/" + guide.id, guide.title, guide.description, guide.icon, null, guide.iconColour));
    });
    append(app, list, append(n("div", "after-content"), homeLink()));
  }
  function mediaUrl(path, kind) {
    if (typeof path !== "string") return "";
    const allowed = kind === "pdf"
      ? /^assets\/(?:pdf|uploads)\/[a-zA-Z0-9_./-]+\.pdf(?:#page=\d+)?$/i
      : kind === "slide-image"
      ? /^assets\/(?:images\/slides|uploads)\/[a-zA-Z0-9_./-]+\.(?:png|jpg|jpeg|webp)$/i
      : /^assets\/(?:videos|images\/posters|uploads)\/[a-zA-Z0-9_./-]+\.(?:mp4|webm|jpg|jpeg|png|webp)$/i;
    return path.indexOf("..") === -1 && allowed.test(path) ? path : "";
  }
  // V28: captions are configured only for YouTube. No API request on non-video routes.
  function youtubeCaptionSize() {
    const value = site.youtubeCaptionSize;
    return ['-1','0','1','2','3'].includes(String(value)) ? Number(value) : 2;
  }
  function youtubeEmbedUrl(id) {
    const url = new URL('https://www.youtube-nocookie.com/embed/' + id);
    url.searchParams.set('rel', '0');
    url.searchParams.set('enablejsapi', '1');
    if (site.youtubeCaptionsDefault !== false) url.searchParams.set('cc_load_policy', '1');
    if (/^https?:$/.test(location.protocol)) url.searchParams.set('origin', location.origin);
    return url.href;
  }
  let youtubeAPIRequest;
  const youtubePlayers = new Set();
  function youtubeAPI() {
    if (window.YT && typeof window.YT.Player === 'function') return Promise.resolve(window.YT);
    if (!youtubeAPIRequest) {
      youtubeAPIRequest = new Promise((resolve, reject) => {
        const previous = window.onYouTubeIframeAPIReady;
        let settled = false;
        const finish = (error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          if (error) reject(error); else resolve(window.YT);
        };
        const timeout = setTimeout(() => finish(new Error('YouTube API unavailable')), 15000);
        window.onYouTubeIframeAPIReady = function () {
          if (typeof previous === 'function') { try { previous(); } catch (_) {} }
          if (window.YT && typeof window.YT.Player === 'function') finish();
        };
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        script.onerror = () => finish(new Error('YouTube API blocked'));
        document.head.append(script);
      });
    }
    return youtubeAPIRequest;
  }
  function attachYoutubeCaptions(iframe) {
    // Wait for the iframe to be attached by the synchronous route renderer.
    Promise.resolve().then(() => {
      if (!iframe.isConnected) return;
      return youtubeAPI().then(YT => {
        if (!iframe.isConnected) return;
        let applied = false;
        function setSize(event) {
          if (applied || !iframe.isConnected) return;
          const player = event.target;
          try {
            const modules = player.getOptions();
            if (!Array.isArray(modules) || !modules.includes('captions')) return;
            const options = player.getOptions('captions');
            if (!Array.isArray(options) || !options.includes('fontSize')) return;
            // Set once, so the picker can still change size or turn captions off.
            applied = true;
            player.setOption('captions', 'fontSize', youtubeCaptionSize());
          } catch (_) { applied = false; }
        }
        // V35: initial mute only; never override the viewer after readiness.
        const muteByDefault = site.youtubeMuteDefault !== false;
        let initialAudioApplied = false;
        function onReady(event) {
          if (!iframe.isConnected) return;
          if (!initialAudioApplied) {
            initialAudioApplied = true;
            if (muteByDefault) {
              try { event.target.mute(); } catch (_) { /* Keep the embed usable. */ }
            }
          }
          setSize(event);
        }
        const player = new YT.Player(iframe, {events:{onReady,onApiChange:setSize}});
        youtubePlayers.add(player);
      });
    }).catch(() => { /* Existing embed/direct link still work if API is blocked. */ });
  }
  function disposeYoutubePlayers() {
    for (const player of youtubePlayers) { try { player.destroy(); } catch (_) {} }
    youtubePlayers.clear();
  }
  // End V28 captions.

  // V34: format public editorial text without changing CMS data.
  function formattedPlaybackGuidance(value, url) {
    const copy = formattedGuidance("video-fallback editorial-playback", value);
    // Preserve the existing V23 link wording and fallback behavior. Only text
    // nodes produced by the safe formatter are inspected; no HTML is parsed.
    for (const line of copy.querySelectorAll("p, li")) {
      const text = line.textContent;
      const match = /open the video directly/i.exec(text);
      if (!match) continue;
      const link = n("a", "", match[0]);
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      line.replaceChildren(text.slice(0, match.index), link,
        text.slice(match.index + match[0].length));
      return copy;
    }
    const link = n("a", "", "Open the video directly");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    copy.append(append(n("p", "editorial-paragraph editorial-direct-link"), link, "."));
    return copy;
  }
  function videoMedia(guide) {
    const media = guide.video || {type:"none"};
    const settings = mediaSettings[guide.id] || {};
    // Explicit video orientation takes precedence over the optional settings file.
    const portrait = (media.orientation || settings.orientation) === "portrait";
    let player = null;
    let openUrl = "";
    if (media.type === "local") {
      const src = mediaUrl(media.src, "video");
      if (src && /\.(mp4|webm)$/i.test(src)) {
        const video = document.createElement("video");
        video.setAttribute("controls", "");
        video.setAttribute("playsinline", "");
        video.setAttribute("preload", "metadata");
        video.setAttribute("controlsList", "nodownload"); // UI hint only, not content protection.
        video.src = src;
        const poster = mediaUrl(media.poster, "video");
        if (poster) video.poster = poster;
        player = video;
        openUrl = src;
      }
    } else if (media.type === "youtube" && /^[a-zA-Z0-9_-]{11}$/.test(media.id || "")) {
      openUrl = "https://www.youtube.com/watch?v=" + media.id;
      player = makeFrame(youtubeEmbedUrl(media.id), guide.title + " video (YouTube)");
      attachYoutubeCaptions(player);
    } else if (media.type === "vimeo" && /^\d{6,15}$/.test(media.id || "")) {
      const hash = /^[0-9a-f]{8,40}$/i.test(media.hash || "") ? "?h=" + media.hash : "";
      openUrl = "https://player.vimeo.com/video/" + media.id + hash;
      player = makeFrame(openUrl, guide.title + " video (Vimeo)");
    }
    if (!player) return null; // Unpublished videos do not render a placeholder.
    const card = n("section", "media-card");
    if (player) {
      // The remote iframe cannot reliably report its dimensions, so portrait
      // orientation is configured per video (or detected from local MP4 metadata).
      const frame = n("div", "video-frame" + (portrait ? " video-frame--portrait" : ""));
      if (media.type === "local" && !media.orientation && !settings.orientation) {
        player.addEventListener("loadedmetadata", () => {
          frame.classList.toggle("video-frame--portrait", player.videoHeight > player.videoWidth);
        });
      }
      card.append(append(frame, player));
      // V23: one shared, plain-text playback note for all video players.
      const guidance = typeof site.videoPlaybackGuidance === "string"
        ? site.videoPlaybackGuidance.trim()
        : "If playback is blocked on your device, open the video directly.";
      card.append(formattedPlaybackGuidance(guidance, openUrl));
    }
    // A description is optional. Whitespace alone must not create a paragraph.
    const description = typeof guide.videoText === "string" ? guide.videoText.trim() : "";
    if (description) card.append(formattedGuidance("video-description editorial-video-copy", description));
    return card;
  }
  function makeFrame(src, title) {
    const iframe = document.createElement("iframe");
    iframe.src = src;
    iframe.title = title;
    iframe.loading = "lazy";
    iframe.allow = "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.allowFullscreen = true;
    return iframe;
  }
  // Zoomable full-screen image viewer. Local DOM only; no CDN dependencies.
  // Close via a persistent 48px button, Escape / Android back, or the backdrop.
  // Supports touch pinch-to-zoom, drag to pan, double-tap, and +/- controls.
  let activeLightbox = null;
  function openImageViewer(source, alt, opener) {
    if (activeLightbox) activeLightbox.close();
    const dialog = n("dialog", "image-lightbox");
    dialog.setAttribute("aria-label", "Enlarged instructional image");
    const header = n("div", "lightbox-toolbar");
    const title = n("span", "lightbox-title", alt || "Image");
    const zoomOut = n("button", "lightbox-control", "−");
    const zoomIn = n("button", "lightbox-control", "+");
    const close = n("button", "lightbox-control lightbox-close", "×");
    zoomOut.type = zoomIn.type = close.type = "button";
    zoomOut.setAttribute("aria-label", "Zoom out");
    zoomIn.setAttribute("aria-label", "Zoom in");
    close.setAttribute("aria-label", "Close image");
    append(header, title, zoomOut, zoomIn, close);
    const stage = n("div", "lightbox-stage");
    const img = n("img", "lightbox-image");
    img.alt = alt || "Enlarged instructional image";
    img.draggable = false;
    const hint = n("span", "lightbox-hint", "Pinch or use + / − to zoom");
    stage.append(img, hint);
    imageLoadingState(stage, img);
    img.src = source;
    dialog.append(header, stage);
    document.body.append(dialog);
    activeLightbox = dialog;

    let scale = 1, x = 0, y = 0;
    const pointers = new Map();
    let gesture = null;
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    function clampPan() {
      const overflowX = Math.max(0, (img.offsetWidth * scale - stage.clientWidth) / 2);
      const overflowY = Math.max(0, (img.offsetHeight * scale - stage.clientHeight) / 2);
      x = Math.max(-overflowX, Math.min(overflowX, x));
      y = Math.max(-overflowY, Math.min(overflowY, y));
    }
    function paint() {
      clampPan();
      img.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
      hint.hidden = scale > 1.05;
      zoomOut.disabled = scale <= 1;
      zoomIn.disabled = scale >= 5;
    }
    function setZoom(nextScale) {
      scale = Math.min(5, Math.max(1, nextScale));
      if (scale === 1) x = y = 0;
      paint();
    }
    zoomOut.addEventListener("click", () => setZoom(scale / 1.6));
    zoomIn.addEventListener("click", () => setZoom(scale * 1.6));
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
    stage.addEventListener("click", e => {
      if (scale !== 1) return;
      const bounds = img.getBoundingClientRect();
      // Only taps on the empty dark surround close the viewer, not the image.
      if (e.clientX < bounds.left || e.clientX > bounds.right ||
          e.clientY < bounds.top || e.clientY > bounds.bottom) dialog.close();
    });
    let lastTap = 0;
    stage.addEventListener("pointerdown", e => {
      if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
      pointers.set(e.pointerId, {x:e.clientX,y:e.clientY});
      stage.setPointerCapture(e.pointerId);
      if (pointers.size === 2) {
        const [a,b] = [...pointers.values()];
        gesture = {type:"pinch", distance:distance(a,b), scale};
      } else if (pointers.size === 1) {
        gesture = {type:"pan", startX:e.clientX, startY:e.clientY, x, y};
      }
    });
    stage.addEventListener("pointermove", e => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, {x:e.clientX, y:e.clientY});
      if (pointers.size === 2) {
        const [a,b] = [...pointers.values()];
        if (!gesture || gesture.type !== "pinch") gesture = {type:"pinch", distance:distance(a,b), scale};
        setZoom(gesture.scale * (distance(a,b) / Math.max(1, gesture.distance)));
      } else if (pointers.size === 1 && scale > 1 && gesture?.type === "pan") {
        x = gesture.x + e.clientX - gesture.startX;
        y = gesture.y + e.clientY - gesture.startY;
        paint();
      }
    });
    function endPointer(e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      gesture = null;
      if (pointers.size === 1) {
        const one = [...pointers.values()][0];
        gesture = {type:"pan", startX:one.x, startY:one.y, x, y};
      } else if (e.type === "pointerup" && e.pointerType === "touch") {
        const time = Date.now();
        if (time - lastTap < 310) { setZoom(scale > 1 ? 1 : 2.5); lastTap = 0; }
        else lastTap = time;
      }
    }
    stage.addEventListener("pointerup", endPointer);
    stage.addEventListener("pointercancel", endPointer);
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (activeLightbox === dialog) activeLightbox = null;
      if (opener?.isConnected) opener.focus({preventScroll:true});
    }, {once:true});
    dialog.showModal();
    close.focus();
    paint();
  }
  // Smaller WebP previews are optional. All original PNG/JPEG files stay intact,
  // and tapping an image still opens its full-resolution original for zoom.
  function setImageSource(img, path) {
    const source = img.parentElement?.querySelector('source[data-optimized]');
    const webp = Object.prototype.hasOwnProperty.call(imageVariants, path) ? imageVariants[path] : '';
    if (source) {
      if (webp && /^((?:assets|images)\/)[a-zA-Z0-9_./-]+\.webp$/i.test(webp) && !webp.includes('..')) {
        source.srcset = webp;
      } else source.removeAttribute('srcset');
    }
    img.dataset.originalPath = path;
    img.src = path;
  }
  function zoomableImage(img, label, imageDisplaySize) {
    const button = n("button", "zoomable-image");
    // V36: opt-in image display size; legacy sizing is untouched.
    if (["compact", "standard", "large", "full"].includes(imageDisplaySize)) {
      button.dataset.imageDisplaySize = imageDisplaySize;
    }
    button.type = "button";
    button.setAttribute("aria-label", "Enlarge image: " + (label || "Instruction screenshot"));
    const picture = n('picture');
    const source = n('source');
    source.type = 'image/webp';
    source.dataset.optimized = 'true';
    picture.append(source, img);
    img.addEventListener("error", event => {
      if (source.hasAttribute("srcset") && img.dataset.originalPath &&
          img.currentSrc && img.currentSrc.endsWith(source.getAttribute("srcset"))) {
        event.stopImmediatePropagation();
        source.removeAttribute("srcset");
        img.src = img.dataset.originalPath;
      }
    }, true);
    append(button, picture, n("span", "zoom-indicator", "Tap to enlarge"));
    imageLoadingState(button, img);
    // Deck images may have been assigned a path before the picture existed.
    if (img.dataset.originalPath) setImageSource(img, img.dataset.originalPath);
    button.addEventListener("click", () => {
      if (img.complete && img.naturalWidth > 0) openImageViewer(img.dataset.originalPath || img.src, img.alt, button);
    });
    return button;
  }
  // Supporting resources can be a PDF, a configured slide image, or the same
  // PNG already shown inside an FAQ. Reusing the FAQ ID means a single image
  // file is shared between the article and its related training video.
  function slideMedia(item, isFaq = false) {
    const settings = isFaq ? {} : (mediaSettings[item.id] || {});
    // A CMS-selected image/PDF takes precedence over a selected FAQ screenshot;
    // that in turn takes precedence over legacy PDF settings and hard-coded
    // FAQ image fallbacks. Existing stored PDFs remain readable even though
    // the old, duplicate PDF field is no longer shown in Pages CMS.
    const slideSource = typeof item.slide?.src === "string" ? item.slide.src.trim() : "";
    const chosenFaqId = typeof item.slide?.faqId === "string" ? item.slide.faqId : "";
    const legacyPdfSource = typeof item.pdf?.src === "string" ? item.pdf.src.trim() : "";
    const faqId = !slideSource
      ? (chosenFaqId || (!legacyPdfSource ? settings.supportingFaqImage : ""))
      : "";
    const media = isFaq ? item.slide : slideSource ? item.slide
      : chosenFaqId ? item.slide : legacyPdfSource ? item.pdf : item.slide;
    const relatedFaq = faqId ? byId(data.faqs, faqId) : null;
    const imageBlocks = relatedFaq?.blocks?.filter(block => block.type === "image" && typeof block.src === "string" && /\.(png|jpe?g|webp)$/i.test(block.src)) || [];
    const imageIndex = Number.isInteger(settings.supportingFaqImageIndex)
      ? settings.supportingFaqImageIndex : 0;
    const referencedImage = imageBlocks[imageIndex];
    const card = n("section", "media-card supporting-resource");
    const raw = media && media.src;
    const pdf = mediaUrl(raw, "pdf");
    const slideImage = mediaUrl(raw, "slide-image");
    const imageCandidates = referencedImage
      ? faqImageCandidates(referencedImage.src)
      : (slideImage ? [slideImage] : faqImageCandidates(raw));
    const isImage = imageCandidates.length > 0;
    if (!pdf && !isImage) return null;
    if (isFaq) mediaText(card, media?.textAbove);
    card.setAttribute("aria-label", isFaq || isImage ? "Supporting slide" : "PDF slides");
    if (pdf) {
      const link = n("a", "resource-link");
      link.href = pdf;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      append(link, svg("file"), n("span", "", isFaq ? "View supporting slide (PDF)" : "View PDF slides"), svg("external", "small"));
      card.append(link);
      card.append(n("p", "video-fallback", "Opens in a separate tab so you can return to this article."));
    } else if (isImage) {
      const figure = n("figure", "slide-figure");
      const img = n("img", "slide-image");
      img.alt = referencedImage?.alt || media?.alt || "Supporting slide";
      // A video page has at most one supporting image: start it early rather
      // than delaying until it nearly scrolls into view. FAQ images stay lazy.
      img.loading = isFaq ? "lazy" : "eager";
      img.decoding = "async";
      let attempt = 0;
      img.addEventListener("load", () => {
        const match = img.currentSrc.match(/\/([^/]+\.(?:png|jpe?g|webp))$/i);
        if (match) resolvedImagePaths.set(match[1], imageCandidates[attempt]);
      });
      img.addEventListener("error", () => {
        unavailableImagePaths.add(imageCandidates[attempt]);
        attempt++;
        if (attempt < imageCandidates.length) {
          setImageSource(img, imageCandidates[attempt]);
        } else {
          const fallback = n("div", "figure-placeholder");
          append(fallback, svg("file"), n("strong", "", "Supporting slide unavailable"),
            n("span", "", "Restore " + imageCandidates[0] + " or use the FAQ image folder."));
          figure.replaceChildren(fallback);
        }
      });
      figure.append(zoomableImage(img, img.alt, item.slide?.imageDisplaySize));
      setImageSource(img, imageCandidates[0]);
      card.append(figure);
    }
    if (isFaq) {
      mediaText(card, media?.textBelow);
      mediaBullets(card, media?.bullets);
    }
    return card;
  }
  // FAQ-only placeholder. Empty video/PDF resources are intentionally hidden.
  function resourcePlaceholder() {
    const placeholder = n("div", "pdf-placeholder");
    append(placeholder,
      append(n("div", "pdf-symbol"), svg("file", "large")),
      append(n("div"), n("strong", "", "Supporting slide coming soon"),
        n("span", "", "An approved slide will appear here once it has been added.")));
    return placeholder;
  }
  function renderGuide(id, videoId = null) {
    const guide = byId(data.guides, id);
    if (!guide) return renderNotFound();
    const isGroup = Array.isArray(guide.videos);
    if (isGroup && !videoId) {
      // Video selector: the parent row has no player, only the chosen child does.
      append(app, back("guides", "All guided videos"),
        crumbs([{route:"",label:"Home"},{route:"guides",label:"Guided videos"}]),
        head(null, guide.title));
      const list = rowList();
      guide.videos.forEach(video => list.append(row(
        "guides/" + guide.id + "/" + video.id, video.title, video.description,
        video.icon || guide.icon, null, video.iconColour || guide.iconColour
      )));
      append(app, list, append(n("div", "after-content"), homeLink()));
      return;
    }
    const video = isGroup ? byId(guide.videos, videoId) : (!videoId ? guide : null);
    if (!video) return renderNotFound();
    const backRoute = isGroup ? "guides/" + guide.id : "guides";
    const breadcrumbItems = [
      {route:"", label:"Home"}, {route:"guides", label:"Guided videos"}
    ];
    if (isGroup) breadcrumbItems.push({route:backRoute,label:guide.title});
    append(app, back(backRoute, isGroup ? "All " + guide.title.toLowerCase() + " videos" : "All guided videos"),
      crumbs(breadcrumbItems), head("Training guide", video.title));
    // The teaching sequence is video -> explanatory bullet -> supporting slide/PDF.
    // Keep the slide separate from the video grid so it always appears below
    // "What this video covers" on both narrow and wide screens.
    const playerCard = videoMedia(video);
    if (playerCard) app.append(append(n("div", "media-grid"), playerCard));
    // CMS fields are genuinely optional: no section and no site-wide fallback
    // when an editor leaves "What this video covers" empty. Existing search
    // topic phrases remain available for indexing without becoming page copy.
    const extraInfo = typeof video.extraInfo === "string" ? video.extraInfo.trim() : "";
    if (extraInfo) {
      const outline = n("section", "media-card guide-outline");
      outline.append(n("h2", "media-title", "What this video covers"));
      // This is editable free text, not a forced single-item bullet list.
      outline.append(formattedGuidance("video-description editorial-video-copy", extraInfo));
      app.append(outline);
    }
    const supportingCard = slideMedia(video);
    if (supportingCard) app.append(supportingCard);
    const related = (video.relatedFaq || []).map(key => byId(data.faqs,key)).filter(Boolean)
      .map(faq => ({route:"faq/"+faq.id,title:faq.title}));
    append(app, relatedSection("Related questions", related));
    app.append(append(n("div", "after-content"), homeLink()));
  }
  // FAQ sections are presentation-only; pages keep their stable IDs and links.
  // Manage section labels and memberships in assets/js/faq-sections.js.
  function renderFaqList() {
    append(app, back("", "Help Centre"), head(null, site.home?.faqTitle || "Help centre and FAQs"));
    const shown = new Set();
    const groups = faqSections.length ? faqSections : [
      {title:"Questions", ids:data.faqs.map(faq => faq.id)}
    ];
    groups.forEach(group => {
      const faqs = (group.ids || []).map(id => byId(data.faqs, id)).filter(Boolean);
      if (!faqs.length) return;
      const section = n("section", "faq-group");
      section.setAttribute("aria-label", group.title);
      section.append(n("h2", "faq-group-title", group.title));
      const list = rowList();
      faqs.forEach(faq => {
        if (shown.has(faq.id)) return;
        shown.add(faq.id);
        list.append(row("faq/" + faq.id, faq.title, null, faq.icon || "help", null, faq.iconColour));
      });
      section.append(list);
      app.append(section);
    });
    // Authors can add a FAQ to content.js before choosing a section for it.
    const ungrouped = data.faqs.filter(faq => !shown.has(faq.id));
    if (ungrouped.length) {
      const section = n("section", "faq-group");
      section.append(n("h2", "faq-group-title", "More questions"));
      const list = rowList();
      ungrouped.forEach(faq => list.append(row("faq/" + faq.id, faq.title, null, faq.icon || "help", null, faq.iconColour)));
      section.append(list);
      app.append(section);
    }
    app.append(append(n("div", "after-content"), homeLink()));
  }
  /**
   * Backwards-compatible paths for screenshots from the original Help Centre.
   * The original GitHub Pages site used images/FAQ/FAQ1.png etc.
   * The redesign uses assets/images/faq/FAQ1.png. Both are supported so that
   * existing images do not need to be moved or renamed.
   *
   * GitHub Pages is case-sensitive: FAQ and faq are different directories.
   */
  function faqImageCandidates(src) {
    if (typeof src !== "string") return [];
    const match = src.match(/^(?:assets\/images\/faq|assets\/images\/slides|assets\/uploads|images\/FAQ|images\/faq)\/([a-zA-Z0-9_-]+\.(?:png|jpe?g|webp))$/i);
    if (!match) return [];
    const filename = match[1];
    // Only legacy FAQ paths need alternate directories. For CMS uploads and
    // slide images, trying unrelated FAQ directories creates unnecessary 404s
    // and slows down error recovery on mobile connections.
    const legacyFaq = /^(?:assets\/images\/faq|images\/FAQ|images\/faq)\//i.test(src)
      || (/^assets\/images\/slides\//i.test(src) && /^FAQ\d+\./i.test(filename));
    const candidates = legacyFaq ? [...new Set([
      src,
      "images/FAQ/" + filename,
      "assets/images/faq/" + filename,
      "images/faq/" + filename
    ])] : [src];
    const preferred = legacyFaq ? resolvedImagePaths.get(filename) : null;
    if (preferred && !unavailableImagePaths.has(preferred)) {
      return [preferred, ...candidates.filter(path => path !== preferred && !unavailableImagePaths.has(path))];
    }
    return candidates.filter(path => !unavailableImagePaths.has(path));
  }
  function blockElement(block) {
    switch (block.type) {
      case "paragraph": return cleanText(block.text) ? formattedGuidance("editorial-article-copy", block.text) : null;
      case "heading": return n("h2", "editorial-label", block.text);
      case "notice": return notice(block.title, block.text, false, block.bullets);
      case "list": {
        const list = n("ul", "editorial-structured-list");
        (block.items || []).forEach(item => list.append(n("li", "", item)));
        return list;
      }
      case "link": {
        // Only allow HTTPS external links; arbitrary JavaScript URLs are not accepted.
        if (typeof block.url !== "string" || !block.url.startsWith("https://")) return null;
        const wrapper = n("p");
        const link = n("a", "", block.label);
        link.href = block.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        append(wrapper, link, " ", svg("external", "small"));
        return wrapper;
      }
      case "image": {
        // V26: one reorderable block; direct image > PDF > reused screenshot.
        const source = cleanText(block.src);
        const pdfSource = cleanText(block.pdfSrc);
        if ((!source && (pdfSource || cleanText(block.faqId))) || mediaUrl(source, "pdf")) {
          const resource = slideMedia({slide: {...block, src: source || pdfSource}}, true);
          if (resource) return resource;
          const unavailable = n("div", "faq-image-block");
          mediaText(unavailable, block.textAbove);
          unavailable.append(n("p", "figure-placeholder", "Supporting material unavailable"));
          mediaText(unavailable, block.textBelow);
          mediaBullets(unavailable, block.bullets);
          return unavailable;
        }
        if (!source) return null;
        const group = n("div", "faq-image-block");
        const figure = n("figure", "figure");
        mediaText(group, block.textAbove);
        const image = n("img", "article-image");
        image.alt = block.alt || "Instruction screenshot";
        image.loading = "lazy";
        image.decoding = "async";
        const sources = faqImageCandidates(block.src);
        if (!sources.length && mediaUrl(source, "slide-image")) sources.push(mediaUrl(source, "slide-image"));
        let candidateIndex = 0;
        image.addEventListener("load", () => {
          const match = image.currentSrc.match(/\/([^/]+\.(?:png|jpe?g|webp))$/i);
          if (match) resolvedImagePaths.set(match[1], sources[candidateIndex]);
        });
        image.addEventListener("error", () => {
          unavailableImagePaths.add(sources[candidateIndex]);
          candidateIndex++;
          if (candidateIndex < sources.length) {
            setImageSource(image, sources[candidateIndex]);
            return;
          }
          // If neither directory contains the screenshot, make the missing
          // file explicit rather than displaying a broken-image icon.
          const fallback = n("div", "figure-placeholder");
          append(fallback, svg("file"),
            n("strong", "", "Screenshot unavailable"),
            n("span", "", "Restore " + (sources[0] || String(block.src)) + " to the repository."));
          figure.replaceChildren(fallback);
        });
        if (sources.length) {
          setImageSource(image, sources[0]);
          figure.append(zoomableImage(image, image.alt, block.imageDisplaySize));
        } else {
          const fallback = n("div", "figure-placeholder");
          append(fallback, svg("file"), n("strong", "", "Screenshot unavailable"));
          figure.append(fallback);
        }
        group.append(figure);
        mediaText(group, block.textBelow);
        mediaBullets(group, block.bullets);
        return group;
      }
      default: return null;
    }
  }
  // Full 41-slide reference guide from the original picking.html.
  // This deliberately uses the original images/Picking/SlideN.png file names:
  // no renaming or image duplication is required. Slide 2 was skipped in the
  // source guide. When a file is absent, show a small useful message instead
  // of a broken-image icon; restoring that image automatically fixes the slide.
  function renderFullSlideDeck(deck) {
    const first = Number(deck.first);
    const last = Number(deck.last);
    const skip = new Set(Array.isArray(deck.skip) ? deck.skip : []);
    const page = n("section", "full-slide-guide");
    page.setAttribute("aria-label", "Full picking app slide guide");
    const numbers = [];
    for (let slide = first; slide <= last; slide++) {
      if (!skip.has(slide)) numbers.push(slide);
    }
    page.append(n("p", "full-slide-guide-intro", numbers.length +
      " slides. Tap an image to enlarge it, then pinch to zoom."));
    const list = n("div", "full-slide-list");
    numbers.forEach(slide => {
      const figure = n("figure", "full-slide-item");
      figure.id = "picking-slide-" + slide;
      const img = n("img", "slide-image");
      img.alt = "Picking app guide — slide " + slide;
      img.loading = slide === first ? "eager" : "lazy";
      img.decoding = "async";
      if (slide === first) img.fetchPriority = "high";
      // Use relative paths so this works on GitHub Pages project sites.
      setImageSource(img, "images/Picking/Slide" + slide + ".png");
      const caption = n("figcaption", "full-slide-caption", "Slide " + slide);
      img.addEventListener("error", () => {
        const unavailable = n("div", "full-slide-unavailable",
          "Slide " + slide + " image not available — add Slide" + slide +
          ".png to images/Picking/.");
        figure.replaceChildren(unavailable);
      }, {once:true});
      append(figure, zoomableImage(img, img.alt), caption);
      list.append(figure);
    });
    page.append(list);
    const returnLink = a("faq", "home-link");
    append(returnLink, svg("arrow-left", "small"), "Back to all FAQs");
    page.append(append(n("div", "after-content"), returnLink));
    return page;
  }
  function renderFaqArticle(id, legacyCategoryId = null) {
    const faq = byId(data.faqs, id);
    if (!faq || (legacyCategoryId && faq.category !== legacyCategoryId)) return renderNotFound();
    append(app, back("faq", "All FAQs"),
      crumbs([{route:"",label:"Home"},{route:"faq",label:"FAQs"}]),
      head("Help article", faq.title));
    // V24: Pages CMS may materialise an empty slideDeck object on every FAQ.
    // Only the original full picking guide uses numbered legacy slides.
    if (faq.id === "complete-picking-guide") {
      const deck = faq.slideDeck || {};
      const first = deck.first, last = deck.last;
      const valid = Number.isInteger(first) && Number.isInteger(last) &&
        first >= 1 && last >= first && last <= 42 &&
        (deck.skip === undefined || (Array.isArray(deck.skip) && deck.skip.every(Number.isInteger))) &&
        Array.from({length: last - first + 1}, (_, i) => first + i).some(i => !(deck.skip || []).includes(i));
      app.append(renderFullSlideDeck(valid ? deck : {first:1, last:42, skip:[2]}));
      app.append(append(n("div", "after-content"), homeLink()));
      return;
    }
    const body = n("article", "prose-card");
    (faq.blocks || []).forEach(block => {
      const element = blockElement(block);
      if (element) body.append(element);
    });
    if (faq.supportLink) {
      const link = a("support", "resource-link");
      append(link, svg("headset"), n("span", "", "See all support numbers"), svg("chevron-right"));
      body.append(link);
    }
    app.append(body);
    const hasArticleImages = (faq.blocks || []).some(block => block.type === "image");
    // Do not show a second 'Supporting slide coming soon' when the article
    // already contains a screenshot/slide. A configured PDF/image still shows.
    if (faq.id !== "contact-support-faq" && (!hasArticleImages || faq.slide?.src || faq.slide?.faqId)) {
      append(app, slideMedia(faq, true));
    }
    const relatedGuides = (faq.relatedGuides || [])
      .map(key => videosById.get(key)).filter(Boolean)
      .map(item => ({route:item.route,title:item.video.title}));
    if (relatedGuides.length) {
      const related = n("div", "faq-related-video-block");
      mediaText(related, faq.relatedVideosIntro);
      append(related, relatedSection("Related videos", relatedGuides));
      mediaText(related, faq.relatedVideosOutro);
      app.append(related);
    }
    app.append(append(n("div", "after-content"), homeLink()));
  }
  function renderNotFound() {
    append(app,back("", "Help Centre"),head("Not found", "We couldn't find that page",
      "The page may have moved or its link may be incorrect."), homeLink());
  }
  let lastRenderedHash = null;
  function route() {
    if (activeLightbox?.open) activeLightbox.close();
    const navigating = lastRenderedHash !== null && lastRenderedHash !== location.hash;
    lastRenderedHash = location.hash;
    // All navigation is anchored within index.html; GitHub Pages needs no rewrites.
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    const safe = parts.length <= 3 && parts.every(part => /^[a-z0-9-]+$/.test(part));
    disposeYoutubePlayers();
    app.replaceChildren();
    if (!safe) renderNotFound();
    else if (parts.length === 0) renderHome();
    else if (parts.length === 1 && parts[0] === "support") renderSupport();
    else if (parts[0] === "guides" && !guidesVisible) renderNotFound();
    else if (parts.length === 1 && parts[0] === "guides") renderGuides();
    else if (parts.length === 2 && parts[0] === "guides") renderGuide(parts[1]);
    else if (parts.length === 3 && parts[0] === "guides") renderGuide(parts[1], parts[2]);
    else if (parts.length === 1 && parts[0] === "faq") renderFaqList();
    else if (parts.length === 2 && parts[0] === "faq") {
      // Support old FAQ category bookmarks while keeping a flat UI.
      if (byId(data.faqs, parts[1])) renderFaqArticle(parts[1]);
      else if (data.faqs.some(faq => faq.category === parts[1])) location.replace(href("faq"));
      else renderNotFound();
    }
    else if (parts.length === 3 && parts[0] === "faq") renderFaqArticle(parts[2],parts[1]);
    else renderNotFound();
    const title = app.querySelector("h1");
    document.title = (title ? title.textContent + " | " : "") + "Rynly Help Centre";
    window.scrollTo(0,0);
    if (navigating && !document.querySelector("dialog[open]")) {
      app.focus({preventScroll:true});
    }
  }
  const toolbarTitle = cleanText(site.home?.toolbarTitle);
  const toolbar = document.querySelector(".site-title");
  if (toolbar && toolbarTitle) toolbar.textContent = toolbarTitle;
  const search = document.getElementById("site-search");
  const placeholder = cleanText(site.home?.searchPlaceholder);
  if (search && placeholder) search.placeholder = placeholder;
  installFooterExit();
  window.addEventListener("hashchange",route);
  window.addEventListener("pageshow", event => {
    if (event.persisted) route();
  });
  route();
})();

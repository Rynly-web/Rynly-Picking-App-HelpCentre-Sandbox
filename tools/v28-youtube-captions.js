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
        const player = new YT.Player(iframe, {events:{onReady:setSize,onApiChange:setSize}});
        youtubePlayers.add(player);
      });
    }).catch(() => { /* Existing embed/direct link still work if API is blocked. */ });
  }
  function disposeYoutubePlayers() {
    for (const player of youtubePlayers) { try { player.destroy(); } catch (_) {} }
    youtubePlayers.clear();
  }
  // End V28 captions.

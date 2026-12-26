    const DISCORD_HANDLE = "bluzor.";
    const STORAGE_KEY_GAMES = "bluzordev_tracked_games_v1.2";
    const STORAGE_KEY_BASELINE = "bluzordev_visits_baseline_v1.2";
    const STORAGE_KEY_OWNER_SESSION = "bluzordev_owner_session_v1";
    const STORAGE_KEY_OWNER_PASS = "bluzordev_owner_pass_v2";

    // The owner passcode is checked on the server (window.__bluzorCloud); it is never stored in this file.
    const bluzorCloud = window.__bluzorCloud || null;
    let ownerPass = sessionStorage.getItem(STORAGE_KEY_OWNER_PASS) || "";
    let cloudPublished = false;
    let cloudUpdatedAt = null;
    let privateCommunities = [];
    let privateCommunityMembers = 0;
    let refreshInProgress = false;
    const communityCache = new Map();
    let communitySearch = '';
    let communityPage = 1;
    let websiteStyle = 'normal';
    let styleSaving = false;

    function normalizeWebsiteStyle(style) {
      return ['normal', 'christmas', 'halloween', 'epic'].includes(style) ? style : 'normal';
    }

    function applyWebsiteStyle(style) {
      const builder = window.__bluzorThemeBuilder;
      const config = builder?.config() || {};
      const changed = websiteStyle !== normalizeWebsiteStyle(style);
      websiteStyle = normalizeWebsiteStyle(style);
      document.body.dataset.websiteStyle = websiteStyle;
      syncStyleMusic();
      document.querySelectorAll('[data-style]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.style === websiteStyle));
      });
      const names = { normal: 'Normal', christmas: 'Christmas', halloween: 'Halloween', epic: 'Epic Face' };
      const status = document.getElementById('website-style-status');
      if (status && !styleSaving) status.textContent = 'Current style: ' + names[websiteStyle];
      const decor = document.getElementById('seasonal-decor');
      if (!decor) return;
      if (websiteStyle === 'normal') { decor.innerHTML = ''; return; }
      if (!changed && decor.innerHTML) return;
      const particles = (symbols, count) => Array.from({ length: config.particles ?? count }, (_, i) => '<span class="season-particle" style="--i:' + i + ';--x:' + ((i * 37) % 100) + '%">' + (config.symbols ? config.symbols.split(/\s+/).filter(Boolean)[i % config.symbols.split(/\s+/).filter(Boolean).length] || '' : symbols[i % symbols.length]) + '</span>').join('');
      const images = window.__bluzorDecorImages || {};
      const image = (name, className, width, height) => '<img class="' + className + '" src="' + escapeHtml(images[name] || '') + '" width="' + width + '" height="' + height + '" alt="">';
      if (websiteStyle === 'christmas') {
        decor.innerHTML = '<div class="winter-snow-cap"></div>' + particles(['❄', '✦', '❅'], 40) + '<div class="winter-corner">🎄' + image('present', 'winter-present', 400, 414) + '</div><div class="snow-bank"></div><div class="season-stamp">❄ MERRY CHRISTMAS</div>';
      } else if (websiteStyle === 'halloween') {
        decor.innerHTML = '<div class="haunted-moon"></div><div class="haunted-web web-left"></div><div class="haunted-web web-right"></div>' + particles(['🦇', '🦇', '✧'], 9) + '<div class="haunted-pumpkins">' + image('pumpkin', 'haunted-pumpkin', 400, 400) + image('pumpkin', 'haunted-pumpkin pumpkin-small', 400, 400) + '</div><div class="haunted-fog"></div><div class="season-stamp">☾ HAPPY HALLOWEEN</div>';
      } else {
        const face = escapeHtml(window.__bluzorEpicFace || '');
        decor.innerHTML = '<img class="epic-sticker epic-main" src="' + face + '" width="718" height="718" alt=""><img class="epic-sticker epic-small" src="' + face + '" width="718" height="718" alt="">' + particles(['✦', '★', '✧'], 12) + '<div class="season-stamp">★ EPIC MODE ★</div>';
      }
      builder?.paint();
    }

    async function changeWebsiteStyle(style) {
      if (!isOwnerUnlocked || !bluzorCloud || styleSaving) return false;
      style = normalizeWebsiteStyle(style);
      styleSaving = true;
      const buttons = document.querySelectorAll('[data-style]');
      buttons.forEach(button => button.disabled = true);
      const status = document.getElementById('website-style-status');
      status.textContent = 'Saving style for everyone…';
      try {
        if (!await bluzorCloud.setStyle(ownerPass, style)) throw new Error('Style not saved');
        if (window.__bluzorThemeBuilder) window.__bluzorThemeBuilder.builtinSelected(style);
        else applyWebsiteStyle(style);
        status.textContent = 'Saved for everyone. Open pages update within 10 seconds.';
        return true;
      } catch (error) {
        status.textContent = 'Could not save the style. Your previous style is unchanged. Try again.';
        return false;
      } finally {
        styleSaving = false;
        buttons.forEach(button => button.disabled = false);
      }
    }

    /**
     * =========================================================================
     * DEFAULT_TRACKED_GAMES
     * Categories supported:
     *   category: "managed"  -> Appears under "Managed Roblox Games"
     *   category: "personal" -> Appears under "My Games"
     * =========================================================================
     */
    const DEFAULT_TRACKED_GAMES = [];

    const INITIAL_EMPTY_BASELINE = 450_000_000;
    let legacyVisitsOffset = localStorage.getItem(STORAGE_KEY_BASELINE) !== null
      ? Number(localStorage.getItem(STORAGE_KEY_BASELINE))
      : 0;

    // Active portfolio state
    let trackedGames = loadGamesFromStorage();
    let isOwnerUnlocked = sessionStorage.getItem(STORAGE_KEY_OWNER_SESSION) === "true" && !!ownerPass;
    let isEditMode = false;
    const HOME_GAMES_LIMIT = 4;
    let isAllGamesView = false;
    let autoRefreshTimer = null;

    const SECTION_PATHS = [
      { id: 'hero-section', path: '/home' },
      { id: 'games', path: '/list' },
      { id: 'my-games', path: '/projects' },
      { id: 'operations', path: '/operations' },
      { id: 'contact', path: '/contact' },
    ];
    const SECTION_ID_TO_PATH = {
      'hero-section': '/home',
      'games': '/list',
      'my-games': '/projects',
      'operations': '/operations',
      'contact': '/contact',
    };
    const PATH_TO_SECTION_ID = {
      '/home': 'hero-section',
      '/list': 'games',
      '/projects': 'my-games',
      '/operations': 'operations',
      '/contact': 'contact',
    };
    let programmaticScrollActive = false;
    let pendingRoutePath = null;
    let pendingRoutePush = false;
    let scrollSpyIdleTimer = null;
    let scrollSpyMaxTimer = null;
    let scrollSpyRafPending = false;
    let pathRoutingBound = false;

    const nativePushState = History.prototype.pushState;
    const nativeReplaceState = History.prototype.replaceState;

    function normalizeRoutePath(rawPath) {
      const cleaned = (rawPath || '/').replace(/\/+$/, '');
      return cleaned || '/';
    }

    function setRoutePath(targetPath, push = false) {
      const normalized = normalizeRoutePath(targetPath);
      const nextUrl = normalized + location.search;
      if (normalizeRoutePath(location.pathname) === normalized && !location.hash) return;
      // Call the native browser History method so SPA routers (like TanStack Router)
      // don't intercept the URL update and flash/remount the whole page.
      if (push) {
        nativePushState.call(window.history, window.history.state, '', nextUrl);
      } else {
        nativeReplaceState.call(window.history, window.history.state, '', nextUrl);
      }
    }

    function releaseScrollSpyLock(commitPending = true) {
      programmaticScrollActive = false;
      if (scrollSpyIdleTimer) {
        clearTimeout(scrollSpyIdleTimer);
        scrollSpyIdleTimer = null;
      }
      if (scrollSpyMaxTimer) {
        clearTimeout(scrollSpyMaxTimer);
        scrollSpyMaxTimer = null;
      }
      const nextPath = pendingRoutePath;
      const shouldPush = pendingRoutePush;
      pendingRoutePath = null;
      pendingRoutePush = false;
      if (commitPending && nextPath) {
        setRoutePath(nextPath, shouldPush);
      }
    }

    function lockScrollSpy(targetPath = null, push = false, maxMs = 2500) {
      releaseScrollSpyLock(false);
      programmaticScrollActive = true;
      pendingRoutePath = targetPath;
      pendingRoutePush = push;
      scrollSpyIdleTimer = setTimeout(() => releaseScrollSpyLock(true), 320);
      scrollSpyMaxTimer = setTimeout(() => releaseScrollSpyLock(true), maxMs);
    }

    function bumpScrollSpyIdle() {
      if (!programmaticScrollActive) return;
      if (scrollSpyIdleTimer) clearTimeout(scrollSpyIdleTimer);
      scrollSpyIdleTimer = setTimeout(() => releaseScrollSpyLock(true), 180);
    }

    function stripUrlHash() {
      if (location.hash) {
        const path = normalizeRoutePath(location.pathname);
        const safePath = path === '/games' || PATH_TO_SECTION_ID[path] ? path : '/home';
        nativeReplaceState.call(window.history, window.history.state, '', safePath + location.search);
      }
    }

    function getCurrentScrollPath() {
      if (isAllGamesView) return '/games';
      if (window.scrollY < 100) return '/home';
      const docHeight = document.documentElement.scrollHeight;
      if (window.innerHeight + window.scrollY >= docHeight - 40) return '/contact';

      const anchorY = Math.min(window.innerHeight * 0.35, 280);
      let activePath = '/home';
      for (const entry of SECTION_PATHS) {
        const el = document.getElementById(entry.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= anchorY) {
          activePath = entry.path;
        }
      }
      return activePath;
    }

    function syncPathFromScroll() {
      scrollSpyRafPending = false;
      if (isAllGamesView) return;
      if (programmaticScrollActive) {
        bumpScrollSpyIdle();
        return;
      }
      setRoutePath(getCurrentScrollPath(), false);
    }

    function initPathRouting() {
      const currentPath = normalizeRoutePath(location.pathname);
      if (currentPath === '/games') {
        openAllGamesView(false);
      } else if (PATH_TO_SECTION_ID[currentPath] && currentPath !== '/home') {
        const targetId = PATH_TO_SECTION_ID[currentPath];
        lockScrollSpy(currentPath, false, 1200);
        requestAnimationFrame(() => {
          const el = document.getElementById(targetId);
          if (el) el.scrollIntoView({ behavior: 'auto', block: 'start' });
        });
      } else {
        setRoutePath('/home', false);
      }

      if (pathRoutingBound) return;
      pathRoutingBound = true;

      window.addEventListener('scroll', () => {
        if (programmaticScrollActive) {
          bumpScrollSpyIdle();
          return;
        }
        if (scrollSpyRafPending) return;
        scrollSpyRafPending = true;
        requestAnimationFrame(syncPathFromScroll);
      }, { passive: true });

      window.addEventListener('scrollend', () => {
        if (programmaticScrollActive) releaseScrollSpyLock(true);
      }, { passive: true });

      // Cancel programmatic lock immediately if the visitor manually takes over scrolling.
      ['wheel', 'touchstart'].forEach((evt) => {
        window.addEventListener(evt, () => {
          if (programmaticScrollActive) releaseScrollSpyLock(false);
        }, { passive: true });
      });
      window.addEventListener('keydown', (e) => {
        if (!programmaticScrollActive) return;
        if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
          releaseScrollSpyLock(false);
        }
      }, { passive: true });

      window.addEventListener('popstate', () => {
        const path = normalizeRoutePath(location.pathname);
        if (path === '/games') {
          openAllGamesView(false);
          return;
        }
        const sectionId = PATH_TO_SECTION_ID[path];
        if (!sectionId || sectionId === 'hero-section') {
          returnToHome(true, false);
        } else {
          navigateToSection(sectionId, false);
        }
      });
    }

    function closeMobileNav() {
      const mobileNav = document.getElementById('mobile-nav');
      if (mobileNav && !mobileNav.classList.contains('hidden')) {
        mobileNav.classList.add('hidden');
        const icon = document.querySelector('#mobile-nav-toggle i');
        if (icon) {
          icon.classList.add('fa-bars');
          icon.classList.remove('fa-xmark');
        }
      }
    }

    function scrollPageToTop() {
      window.scrollTo({ top: 0, behavior: shouldReduceMotion() ? 'auto' : 'smooth' });
    }

    function openAllGamesView(updateHistory = true) {
      closeMobileNav();
      releaseScrollSpyLock(false);
      isAllGamesView = true;
      document.body.classList.add('all-games-mode');
      renderGamesGrid();
      window.scrollTo({ top: 0, behavior: 'auto' });
      setRoutePath('/games', updateHistory);
    }

    function returnToHome(scrollTop = true, updateHistory = true) {
      closeMobileNav();
      const wasAllGames = isAllGamesView;
      isAllGamesView = false;
      document.body.classList.remove('all-games-mode');
      if (wasAllGames) renderGamesGrid();
      if (scrollTop) {
        lockScrollSpy('/home', updateHistory, 2500);
        if (wasAllGames) {
          requestAnimationFrame(scrollPageToTop);
        } else {
          scrollPageToTop();
        }
      } else {
        releaseScrollSpyLock(false);
        setRoutePath('/home', updateHistory);
      }
    }

    function navigateToSection(sectionId, updateHistory = true) {
      closeMobileNav();
      const wasAllGames = isAllGamesView;
      if (wasAllGames) {
        isAllGamesView = false;
        document.body.classList.remove('all-games-mode');
        renderGamesGrid();
      }
      const targetPath = SECTION_ID_TO_PATH[sectionId] || '/home';
      // Update URL only AFTER the smooth slide finishes so routers never interrupt the scroll.
      lockScrollSpy(targetPath, updateHistory, 2500);
      const target = document.getElementById(sectionId);
      if (target) {
        target.querySelectorAll(".reveal-up").forEach((el) => el.classList.add("is-visible"));
      }
      const performScroll = () => {
        if (sectionId === 'hero-section') {
          scrollPageToTop();
          return;
        }
        const scrollTarget = document.getElementById(sectionId);
        if (scrollTarget) {
          scrollTarget.scrollIntoView({ behavior: shouldReduceMotion() ? 'auto' : 'smooth', block: 'start' });
        }
        revealVisibleElements();
      };
      if (wasAllGames) {
        requestAnimationFrame(performScroll);
      } else {
        performScroll();
      }
    }
    const AUTO_REFRESH_MS = 10000;
    let autoRefreshDeadline = 0;
    let autoRefreshRemainingMs = AUTO_REFRESH_MS;
    let autoRefreshLifecycleBound = false;

    // Smooth stat counter animation registry
    const previousStatValues = new Map();
    const displayedStatValues = new Map();
    const activeStatAnimations = new Map();
    const activeGlowTimers = new Map();
    const STAT_ANIM_DURATION_MS = 650;
    const STAT_GLOW_DURATION_MS = 780;

    function shouldReduceMotion() {
      return typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function triggerStatGlow(el, key, glowClass = 'stat-glow') {
      if (!el || shouldReduceMotion()) return;
      el.classList.remove('stat-glow', 'stat-glow-emerald');
      // Force reflow so rapid consecutive changes restart the glow pulse cleanly.
      void el.offsetWidth;
      el.classList.add(glowClass);
      const prevTimer = activeGlowTimers.get(key);
      if (prevTimer) clearTimeout(prevTimer);
      activeGlowTimers.set(key, setTimeout(() => {
        el.classList.remove('stat-glow', 'stat-glow-emerald');
        activeGlowTimers.delete(key);
      }, STAT_GLOW_DURATION_MS));
    }

    function animateStatNumber(el, key, targetVal, formatter, glowClass = 'stat-glow') {
      if (!el) return;
      const numericTarget = Number(targetVal);
      if (!Number.isFinite(numericTarget)) {
        el.textContent = formatter(0);
        return;
      }

      const prevTarget = previousStatValues.get(key);
      const startVal = displayedStatValues.has(key) ? displayedStatValues.get(key) : prevTarget;
      el.classList.add('stat-num');

      // First render or reduced motion: snap immediately with no glow flash.
      if (prevTarget === undefined || startVal === undefined || shouldReduceMotion()) {
        const prevRaf = activeStatAnimations.get(key);
        if (prevRaf) {
          cancelAnimationFrame(prevRaf);
          activeStatAnimations.delete(key);
        }
        el.textContent = formatter(numericTarget);
        previousStatValues.set(key, numericTarget);
        displayedStatValues.set(key, numericTarget);
        return;
      }

      // Unchanged value: ensure formatted text matches and skip animation/glow.
      if (Math.abs(numericTarget - prevTarget) < 0.0001 && !activeStatAnimations.has(key)) {
        el.textContent = formatter(numericTarget);
        displayedStatValues.set(key, numericTarget);
        return;
      }

      if (Math.abs(numericTarget - prevTarget) < 0.0001 && activeStatAnimations.has(key)) {
        return;
      }

      const prevRaf = activeStatAnimations.get(key);
      if (prevRaf) cancelAnimationFrame(prevRaf);

      previousStatValues.set(key, numericTarget);
      const isInteger = Number.isInteger(numericTarget) && Number.isInteger(startVal);
      const startedAt = performance.now();

      triggerStatGlow(el, key, glowClass);

      function step(now) {
        const elapsed = now - startedAt;
        const progress = Math.min(1, Math.max(0, elapsed / STAT_ANIM_DURATION_MS));
        const eased = 1 - Math.pow(1 - progress, 3);
        const rawVal = startVal + (numericTarget - startVal) * eased;
        const current = progress >= 1
          ? numericTarget
          : (isInteger ? Math.round(rawVal) : rawVal);

        displayedStatValues.set(key, current);
        if (el.isConnected) {
          el.textContent = formatter(current);
        }

        if (progress < 1 && el.isConnected) {
          activeStatAnimations.set(key, requestAnimationFrame(step));
        } else {
          displayedStatValues.set(key, numericTarget);
          activeStatAnimations.delete(key);
        }
      }

      activeStatAnimations.set(key, requestAnimationFrame(step));
    }

    function clearAutoRefresh() {
      if (autoRefreshTimer !== null) {
        clearTimeout(autoRefreshTimer);
        autoRefreshTimer = null;
      }
      autoRefreshDeadline = 0;
    }

    function scheduleNextAutoRefresh(delayMs = AUTO_REFRESH_MS) {
      clearAutoRefresh();
      const safeDelay = Math.max(250, Number(delayMs) || AUTO_REFRESH_MS);
      if (document.hidden) {
        autoRefreshRemainingMs = safeDelay;
        return;
      }
      autoRefreshRemainingMs = safeDelay;
      autoRefreshDeadline = Date.now() + safeDelay;
      autoRefreshTimer = setTimeout(() => {
        autoRefreshTimer = null;
        autoRefreshDeadline = 0;
        if (document.hidden) {
          autoRefreshRemainingMs = 500;
          return;
        }
        if (refreshInProgress) return;
        refreshAllTrackedGames(false, { syncCloud: true });
      }, safeDelay);
    }

    function initAutoRefreshLifecycle() {
      if (autoRefreshLifecycleBound) return;
      autoRefreshLifecycleBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          if (autoRefreshTimer !== null && autoRefreshDeadline > 0) {
            autoRefreshRemainingMs = Math.max(0, autoRefreshDeadline - Date.now());
            clearAutoRefresh();
          }
        } else {
          if (!refreshInProgress && autoRefreshTimer === null) {
            scheduleNextAutoRefresh(autoRefreshRemainingMs <= 0 ? 500 : autoRefreshRemainingMs);
          }
        }
      });
    }

    // CORS-friendly Roblox API mirrors with automatic fallback
    const ROBLOX_PROXIES = [
      {
        name: "RoProxy",
        placeToUniverse: (placeId) => "https://apis.roproxy.com/universes/v1/places/" + placeId + "/universe",
        gamesInfo: (universeIds) => "https://games.roproxy.com/v1/games?universeIds=" + universeIds + "&languageCode=en",
        gamesVotes: (universeIds) => "https://games.roproxy.com/v1/games/votes?universeIds=" + universeIds,
        gamesIcons: (universeIds) => "https://thumbnails.roproxy.com/v1/games/icons?universeIds=" + universeIds + "&returnPolicy=PlaceHolder&size=512x512&format=Png&isCircular=false",
        gamesThumbnails: (universeIds) => "https://thumbnails.roproxy.com/v1/games/multiget/thumbnails?universeIds=" + universeIds + "&countPerUniverse=1&defaults=true&size=768x432&format=Png"
      },
      {
        name: "CorsProxy",
        placeToUniverse: (placeId) => "https://corsproxy.io/?" + encodeURIComponent("https://apis.roblox.com/universes/v1/places/" + placeId + "/universe"),
        gamesInfo: (universeIds) => "https://corsproxy.io/?" + encodeURIComponent("https://games.roblox.com/v1/games?universeIds=" + universeIds + "&languageCode=en"),
        gamesVotes: (universeIds) => "https://corsproxy.io/?" + encodeURIComponent("https://games.roblox.com/v1/games/votes?universeIds=" + universeIds),
        gamesIcons: (universeIds) => "https://corsproxy.io/?" + encodeURIComponent("https://thumbnails.roblox.com/v1/games/icons?universeIds=" + universeIds + "&returnPolicy=PlaceHolder&size=512x512&format=Png&isCircular=false"),
        gamesThumbnails: (universeIds) => "https://corsproxy.io/?" + encodeURIComponent("https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=" + universeIds + "&countPerUniverse=1&defaults=true&size=768x432&format=Png")
      },
      {
        name: "AllOrigins",
        placeToUniverse: (placeId) => "https://api.allorigins.win/raw?url=" + encodeURIComponent("https://apis.roblox.com/universes/v1/places/" + placeId + "/universe"),
        gamesInfo: (universeIds) => "https://api.allorigins.win/raw?url=" + encodeURIComponent("https://games.roblox.com/v1/games?universeIds=" + universeIds + "&languageCode=en"),
        gamesVotes: (universeIds) => "https://api.allorigins.win/raw?url=" + encodeURIComponent("https://games.roblox.com/v1/games/votes?universeIds=" + universeIds),
        gamesIcons: (universeIds) => "https://api.allorigins.win/raw?url=" + encodeURIComponent("https://thumbnails.roblox.com/v1/games/icons?universeIds=" + universeIds + "&returnPolicy=PlaceHolder&size=512x512&format=Png&isCircular=false"),
        gamesThumbnails: (universeIds) => "https://api.allorigins.win/raw?url=" + encodeURIComponent("https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=" + universeIds + "&countPerUniverse=1&defaults=true&size=768x432&format=Png")
      },
      {
        name: "CodeTabs",
        placeToUniverse: (placeId) => "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent("https://apis.roblox.com/universes/v1/places/" + placeId + "/universe"),
        gamesInfo: (universeIds) => "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent("https://games.roblox.com/v1/games?universeIds=" + universeIds + "&languageCode=en"),
        gamesVotes: (universeIds) => "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent("https://games.roblox.com/v1/games/votes?universeIds=" + universeIds),
        gamesIcons: (universeIds) => "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent("https://thumbnails.roblox.com/v1/games/icons?universeIds=" + universeIds + "&returnPolicy=PlaceHolder&size=512x512&format=Png&isCircular=false"),
        gamesThumbnails: (universeIds) => "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent("https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=" + universeIds + "&countPerUniverse=1&defaults=true&size=768x432&format=Png")
      }
    ];


    // -------------------------------------------------------------------------
    // OWNER LOCK & ACCESS CONTROL
    // -------------------------------------------------------------------------
    function syncOwnerLockUI() {
      const lockIcon = document.getElementById("owner-lock-icon");
      const lockLabel = document.getElementById("owner-lock-label");
      const authBtn = document.getElementById("owner-auth-btn");

      if (isOwnerUnlocked) {
        document.body.classList.add("owner-unlocked");
        lockIcon.className = "fa-solid fa-unlock text-[11px] text-emerald-400";
        lockLabel.textContent = "Lock";
        authBtn.classList.add("border-emerald-500/40", "text-emerald-300");
        authBtn.title = "Lock Owner Controls";
      } else {
        document.body.classList.remove("owner-unlocked");
        privateCommunities = [];
        renderPrivateCommunities();
        isEditMode = false;
        window.__bluzorThemeBuilder?.locked();
        lockIcon.className = "fa-solid fa-lock text-[11px] text-zinc-500";
        lockLabel.textContent = "Owner";
        authBtn.classList.remove("border-emerald-500/40", "text-emerald-300");
        authBtn.title = "Unlock Owner Controls (Alt+L)";
      }
    }

    function handleOwnerAuthClick() {
      if (isOwnerUnlocked) {
        isOwnerUnlocked = false;
        isEditMode = false;
        sessionStorage.removeItem(STORAGE_KEY_OWNER_SESSION);
        sessionStorage.removeItem(STORAGE_KEY_OWNER_PASS);
        ownerPass = "";
        privateCommunities = [];
        renderPrivateCommunities();
        syncOwnerLockUI();
        renderGamesGrid();
        showToast("Portfolio Locked", "Admin controls are now hidden (Public Visitor View).");
      } else {
        document.getElementById("owner-passcode-input").value = "";
        document.getElementById("owner-auth-modal").classList.add("open");
        document.body.style.overflow = "hidden";
        setTimeout(() => document.getElementById("owner-passcode-input").focus(), 100);
      }
    }

    function closeOwnerAuthModal() {
      document.getElementById("owner-auth-modal").classList.remove("open");
      document.body.style.overflow = "";
    }

    async function submitOwnerPasscode(e) {
      e.preventDefault();
      const entered = document.getElementById("owner-passcode-input").value;
      let ok = false;
      try {
        ok = !!(bluzorCloud && entered && (await bluzorCloud.verify(entered)));
      } catch (err) {
        console.warn("Passcode check failed:", err);
      }
      if (ok) {
        isOwnerUnlocked = true;
        ownerPass = entered;
        sessionStorage.setItem(STORAGE_KEY_OWNER_SESSION, "true");
        sessionStorage.setItem(STORAGE_KEY_OWNER_PASS, entered);
        closeOwnerAuthModal();
        syncOwnerLockUI();
        renderGamesGrid();
        showToast("Owner Mode Unlocked", "You can now add, edit, and organize games.");
        publishLocalGamesIfNeeded();
        loadPrivateCommunities();
      } else {
        showToast("Access Denied", "Incorrect owner passcode.");
        document.getElementById("owner-passcode-input").value = "";
        document.getElementById("owner-passcode-input").focus();
      }
    }

    async function updateOwnerPasscode() {
      if (!isOwnerUnlocked) return;
      const next = document.getElementById("new-passcode-input").value.trim();
      if (next.length < 4) {
        showToast("Passcode Too Short", "Use at least 4 characters.");
        return;
      }
      let ok = false;
      try {
        ok = !!(bluzorCloud && (await bluzorCloud.changePasscode(ownerPass, next)));
      } catch (err) {
        console.warn("Passcode change failed:", err);
      }
      if (!ok) {
        showToast("Passcode Not Changed", "Could not save the new passcode. Try again.");
        return;
      }
      ownerPass = next;
      sessionStorage.setItem(STORAGE_KEY_OWNER_PASS, next);
      document.getElementById("new-passcode-input").value = "";
      showToast("Passcode Updated", "New owner passcode saved.");
    }

    function requireOwnerAccess() {
      if (!isOwnerUnlocked) {
        handleOwnerAuthClick();
        return false;
      }
      return true;
    }

    // -------------------------------------------------------------------------
    // STORAGE & DATA PERSISTENCE
    // -------------------------------------------------------------------------
    function loadGamesFromStorage() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_GAMES);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch (e) {
        console.warn("Storage load failed:", e);
      }
      return JSON.parse(JSON.stringify(DEFAULT_TRACKED_GAMES));
    }

    function cacheGamesLocally() {
      try {
        localStorage.setItem(STORAGE_KEY_GAMES, JSON.stringify(trackedGames));
      } catch (e) {
        console.warn("Storage save failed:", e);
      }
    }

    // Owner edits are published online so every visitor sees the same games.
    function saveGamesToStorage(publish = true) {
      if (!isOwnerUnlocked) return;
      cacheGamesLocally();
      if (publish) publishPortfolio({ games: trackedGames });
    }

    async function publishPortfolio(payload) {
      if (!bluzorCloud || !isOwnerUnlocked) return false;
      try {
        const res = await bluzorCloud.save(ownerPass, payload);
        if (res && res.ok) {
          cloudPublished = true;
          if (res.updatedAt) cloudUpdatedAt = res.updatedAt;
          return true;
        }
        if (res && res.error === "unauthorized") {
          showToast("Owner Session Expired", "Unlock again to keep saving changes.");
          isOwnerUnlocked = false;
          sessionStorage.removeItem(STORAGE_KEY_OWNER_SESSION);
          sessionStorage.removeItem(STORAGE_KEY_OWNER_PASS);
          ownerPass = "";
          syncOwnerLockUI();
          renderGamesGrid();
          return false;
        }
      } catch (e) {
        console.warn("Online save failed:", e);
      }
      showToast("Not Saved Online", "Your change is saved on this device only. Try again in a moment.");
      return false;
    }

    // Games added before online saving existed only live on the owner's device: publish them once.
    async function publishLocalGamesIfNeeded() {
      if (!isOwnerUnlocked || cloudPublished || trackedGames.length === 0) return;
      const ok = await publishPortfolio({ games: trackedGames, baselineVisits: legacyVisitsOffset });
      if (ok) showToast("Games Published", "Your games are now visible to every visitor.");
    }

    // Loads the shared games everyone sees. Returns true when the list changed.
    async function loadPortfolioFromCloud() {
      if (!bluzorCloud) return false;
      try {
        const row = await bluzorCloud.load();
        if (!row) return false;
        if (!styleSaving) {
          if (window.__bluzorThemeBuilder) window.__bluzorThemeBuilder.load(row.themeSettings, row.websiteStyle);
          else applyWebsiteStyle(row.websiteStyle);
        }
        if (typeof row.baselineVisits === "number" && row.baselineVisits !== legacyVisitsOffset) {
          legacyVisitsOffset = row.baselineVisits;
          try { localStorage.setItem(STORAGE_KEY_BASELINE, String(legacyVisitsOffset)); } catch (e) {}
        }
        if (!Array.isArray(row.games)) return false;
        cloudPublished = true;
        if (row.updatedAt && row.updatedAt === cloudUpdatedAt) return false;
        cloudUpdatedAt = row.updatedAt || null;
        trackedGames = row.games;
        cacheGamesLocally();
        return true;
      } catch (e) {
        console.warn("Could not load shared games:", e);
        return false;
      }
    }

    // -------------------------------------------------------------------------
    // ROBLOX ID PARSER & MULTI-PROXY API FETCHER
    // -------------------------------------------------------------------------
    function extractNumericId(input) {
      const cleaned = String(input || "").trim();
      const urlMatch = cleaned.match(/roblox\.com\/games\/(\d+)/i);
      if (urlMatch) return { id: urlMatch[1], isUrl: true };
      const digitsMatch = cleaned.match(/^(\d+)$/);
      if (digitsMatch) return { id: digitsMatch[1], isUrl: false };
      const anyDigits = cleaned.match(/(\d{5,})/);
      if (anyDigits) return { id: anyDigits[1], isUrl: false };
      return null;
    }

    async function fetchWithFallback(endpointBuilder) {
      let lastError = null;
      for (const proxy of ROBLOX_PROXIES) {
        try {
          const res = await fetch(endpointBuilder(proxy), { signal: AbortSignal.timeout(1800) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return await res.json();
        } catch (err) {
          lastError = err;
        }
      }
      throw lastError || new Error("All Roblox API proxies unreachable");
    }

    async function resolveToUniverseId(rawInput) {
      const parsed = extractNumericId(rawInput);
      if (!parsed) throw new Error("Please enter a valid Roblox Game URL, Place ID, or Universe ID.");

      const candidateId = parsed.id;

      try {
        const placeRes = await fetchWithFallback((p) => p.placeToUniverse(candidateId));
        if (placeRes && placeRes.universeId) {
          return {
            universeId: String(placeRes.universeId),
            placeId: candidateId
          };
        }
      } catch (_) {}

      const gameCheck = await fetchWithFallback((p) => p.gamesInfo(candidateId));
      if (gameCheck && Array.isArray(gameCheck.data) && gameCheck.data.length > 0) {
        const found = gameCheck.data[0];
        return {
          universeId: String(found.id),
          placeId: String(found.rootPlaceId || candidateId)
        };
      }

      throw new Error("Could not find a Roblox game matching that URL or ID.");
    }

    async function fetchBatchRobloxTelemetry(universeIds, onCore = null) {
      if (!universeIds || universeIds.length === 0) return {};
      const joined = universeIds.join(",");

      const [gamesJson, votesJson, iconsJson, thumbsJson] = await Promise.all([
        fetchRobloxBatch('games', joined, (p) => p.gamesInfo(joined)).then((json) => {
          if (onCore) onCore((json.data || []).map(gameTelemetry));
          return json;
        }),
        fetchRobloxBatch('votes', joined, (p) => p.gamesVotes(joined)).catch(() => ({ data: [] })),
        fetchRobloxBatch('icons', joined, (p) => p.gamesIcons(joined)).catch(() => ({ data: [] })),
        fetchRobloxBatch('thumbnails', joined, (p) => p.gamesThumbnails(joined)).catch(() => ({ data: [] }))
      ]);

      const telemetryMap = {};

      (gamesJson.data || []).forEach((g) => {
        const uid = String(g.id);
        telemetryMap[uid] = {
          universeId: uid,
          rootPlaceId: String(g.rootPlaceId || ""),
          name: g.name || "Untitled Roblox Experience",
          description: g.description || "",
          creatorName: g.creator?.name || "Roblox Creator",
          creatorId: String(g.creator?.id || ""),
          creatorType: g.creator?.type || "User",
          creatorVerified: g.creator?.hasVerifiedBadge === true,
          playing: Number(g.playing || 0),
          visits: Number(g.visits || 0),
          favorites: Number(g.favoritedCount || 0),
          maxPlayers: Number(g.maxPlayers || 0),
          upVotes: 0,
          downVotes: 0,
          iconUrl: "",
          thumbnailUrl: ""
        };
      });

      (votesJson.data || []).forEach((v) => {
        const uid = String(v.id);
        if (telemetryMap[uid]) {
          telemetryMap[uid].upVotes = Number(v.upVotes || 0);
          telemetryMap[uid].downVotes = Number(v.downVotes || 0);
          telemetryMap[uid].votesFetched = true;
        }
      });

      (iconsJson.data || []).forEach((ic) => {
        const uid = String(ic.targetId);
        if (telemetryMap[uid] && ic.imageUrl) {
          telemetryMap[uid].iconUrl = ic.imageUrl;
        }
      });

      (thumbsJson.data || []).forEach((th) => {
        const uid = String(th.universeId);
        if (telemetryMap[uid] && Array.isArray(th.thumbnails) && th.thumbnails[0]?.imageUrl) {
          telemetryMap[uid].thumbnailUrl = th.thumbnails[0].imageUrl;
        }
      });

      return telemetryMap;
    }

    async function fetchRobloxBatch(kind, ids, fallback) {
      try {
        const response = await fetch('/api/roblox-batch?kind=' + kind + '&ids=' + encodeURIComponent(ids), { signal: AbortSignal.timeout(6000) });
        if (!response.ok) throw new Error('Lookup unavailable');
        return await response.json();
      } catch (_) { return fetchWithFallback(fallback); }
    }

    function gameTelemetry(g) {
      return { universeId: String(g.id), rootPlaceId: String(g.rootPlaceId || ""), name: g.name,
        description: g.description, creatorName: g.creator?.name, creatorId: String(g.creator?.id || ""),
        creatorType: g.creator?.type || "User", creatorVerified: g.creator?.hasVerifiedBadge === true,
        playing: Number(g.playing || 0), visits: Number(g.visits || 0), favorites: Number(g.favoritedCount || 0) };
    }

    function applyGameTelemetry(live, snapshot) {
      const game = snapshot.find((g) => String(g.universeId) === live.universeId);
      if (!game || !trackedGames.includes(game)) return;
      Object.assign(game, { name: live.name, description: live.description, creatorName: live.creatorName,
        creatorId: live.creatorId, creatorType: live.creatorType, creatorVerified: live.creatorVerified,
        rootPlaceId: live.rootPlaceId || game.placeId, currentCCU: live.playing, visits: live.visits,
        favorites: live.favorites, peakCCU: Math.max(Number(game.peakCCU || 0), Number(game.manualPeakCcu || 0), live.playing) });
      if (live.votesFetched) Object.assign(game, { upVotes: live.upVotes, downVotes: live.downVotes });
      if (live.iconUrl) game.iconUrl = live.iconUrl;
      if (live.thumbnailUrl) game.thumbnailUrl = live.thumbnailUrl;
    }

    function uniqueCommunityMembers(games) {
      const groups = new Map();
      games.forEach((g) => {
        if (g.creatorType === "Group" && g.creatorId) groups.set(String(g.creatorId), Math.max(groups.get(String(g.creatorId)) || 0, Number(g.communityMembers || 0)));
      });
      return [...groups.values()].reduce((sum, count) => sum + count, 0);
    }

    function escapeHtml(value) {
      return String(value || "").replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    }

    function verifiedBadge(verified) {
      return verified === true ? '<img src="/verified.png" alt="Verified by Roblox" title="Verified by Roblox" class="inline-block w-4 h-4 align-middle" />' : '';
    }

    async function fetchCommunity(id) {
      const key = String(id);
      const cached = communityCache.get(key);
      if (cached && Date.now() - cached.at < 10000) return cached.value;
      const value = fetch('/api/community?id=' + encodeURIComponent(key), { signal: AbortSignal.timeout(6000) }).then(async (response) => {
        if (!response.ok) throw new Error('Community lookup unavailable');
        const community = await response.json();
        if (String(community.id) !== key || typeof community.memberCount !== 'number') throw new Error('Community ID mismatch');
        return community;
      }).catch(() => fetchWithFallback((proxy) => {
        const url = 'https://groups.roblox.com/v1/groups/' + key;
        if (proxy.name === 'RoProxy') return 'https://groups.roproxy.com/v1/groups/' + key;
        if (proxy.name === 'CorsProxy') return 'https://corsproxy.io/?' + encodeURIComponent(url);
        if (proxy.name === 'AllOrigins') return 'https://api.allorigins.win/raw?url=' + encodeURIComponent(url);
        return 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(url);
      }).then((g) => {
        if (String(g.id) !== key || typeof g.memberCount !== 'number') throw new Error('Community not found');
        return { id: String(g.id), name: g.name, memberCount: g.memberCount, verified: g.hasVerifiedBadge === true };
      }));
      communityCache.set(key, { at: Date.now(), value });
      try { return await value; } catch (error) { communityCache.delete(key); throw error; }
    }

    async function refreshGameCommunities(games, shouldRender = true) {
      const ids = [...new Set(games.filter((g) => g.creatorType === 'Group' && g.creatorId).map((g) => String(g.creatorId)))];
      let updatedAny = false;
      await Promise.all(ids.map(async (id) => {
        try {
          const community = await fetchCommunity(id);
          games.filter((g) => String(g.creatorId) === id && trackedGames.includes(g)).forEach((g) => {
            if (g.communityMembers !== community.memberCount || g.creatorVerified !== community.verified) {
              g.communityMembers = community.memberCount;
              g.creatorVerified = community.verified;
              updatedAny = true;
            }
          });
        } catch (_) {}
      }));
      if (shouldRender && updatedAny) renderGamesGrid();
      return updatedAny;
    }

    async function loadCommunityTotal(shouldUpdateHero = true) {
      if (!bluzorCloud) return;
      try {
        privateCommunityMembers = await bluzorCloud.communityTotal();
        if (shouldUpdateHero) updateAggregateHeroStats();
      } catch (_) {}
    }

    function renderPrivateCommunities() {
      const list = document.getElementById('private-community-list');
      if (!list) return;
      if (!isOwnerUnlocked) {
        list.innerHTML = '';
        return;
      }
      const page = communityPageData(privateCommunities, communitySearch, communityPage);
      communityPage = page.page;
      document.getElementById('community-page-label').textContent = `Page ${page.page} of ${page.pages} · ${page.total} communities`;
      document.getElementById('community-prev').disabled = page.page === 1;
      document.getElementById('community-next').disabled = page.page === page.pages;
      if (!page.total) {
        list.innerHTML = '';
        list.textContent = communitySearch ? 'No matching communities.' : 'No communities added yet.';
        return;
      }

      const existingRows = new Map();
      list.querySelectorAll('[data-community-id]').forEach((el) => {
        existingRows.set(el.dataset.communityId, el);
      });
      const expectedIds = page.items.map(({ community }) => String(community.id));
      const sameStructure =
        existingRows.size === expectedIds.length &&
        expectedIds.every((id, idx) => list.children[idx]?.dataset?.communityId === id);

      if (!sameStructure) {
        list.innerHTML = '';
      }

      page.items.forEach(({ community, rank }) => {
        const cid = String(community.id);
        let row = sameStructure ? existingRows.get(cid) : null;
        if (!row) {
          row = document.createElement('div');
          row.dataset.communityId = cid;
          row.className = 'flex items-center justify-between gap-3 rounded-lg border border-white/10 p-3 text-zinc-200';
          const label = document.createElement('span');
          label.dataset.role = 'label';
          label.className = 'min-w-0 break-words';
          label.innerHTML = `<span data-role="title"></span> — <span class="stat-num" data-stat="community-members"></span> members`;
          const button = document.createElement('button');
          button.textContent = 'Remove';
          button.className = 'text-crimson-400 text-sm shrink-0';
          button.onclick = async () => {
            if (!requireOwnerAccess()) return;
            if (await bluzorCloud.saveCommunity(ownerPass, community, true)) {
              await loadPrivateCommunities();
              await loadCommunityTotal();
            } else {
              showToast('Not Saved', 'Could not remove community. Unlock Owner mode and try again.');
            }
          };
          row.append(label, button);
          list.appendChild(row);
        }
        const titleEl = row.querySelector('[data-role="title"]');
        const nextTitleHtml = `#${rank} ${escapeHtml(community.name)} ${verifiedBadge(community.verified)}`;
        if (titleEl && titleEl.innerHTML !== nextTitleHtml) {
          titleEl.innerHTML = nextTitleHtml;
        }
        const countEl = row.querySelector('[data-stat="community-members"]');
        if (countEl) {
          animateStatNumber(
            countEl,
            `community:${cid}:members`,
            Number(community.memberCount || 0),
            (v) => Math.round(v).toLocaleString('en-US')
          );
        }
      });
    }

    function communityPageData(communities, search, requestedPage) {
      const query = String(search || '').trim().toLowerCase();
      const ranked = [...communities].sort((a, b) => Number(b.memberCount || 0) - Number(a.memberCount || 0) || String(a.id).localeCompare(String(b.id)))
        .map((community, index) => ({ community, rank: index + 1 }))
        .filter(({ community }) => !query || String(community.name).toLowerCase().includes(query) || String(community.id).includes(query));
      const pages = Math.max(1, Math.ceil(ranked.length / 5));
      const page = Math.max(1, Math.min(pages, requestedPage || 1));
      return { items: ranked.slice((page - 1) * 5, page * 5), page, pages, total: ranked.length };
    }

    function setCommunitySearch(value) {
      communitySearch = value;
      communityPage = 1;
      const url = new URL(location.href);
      if (value) url.searchParams.set('communitySearch', value); else url.searchParams.delete('communitySearch');
      url.searchParams.delete('communityPage');
      nativeReplaceState.call(window.history, window.history.state, '', url);
      renderPrivateCommunities();
    }

    function changeCommunityPage(delta) {
      communityPage += delta;
      renderPrivateCommunities();
      const url = new URL(location.href);
      url.searchParams.set('communityPage', communityPage);
      nativeReplaceState.call(window.history, window.history.state, '', url);
    }

    async function loadPrivateCommunities() {
      if (!isOwnerUnlocked || !bluzorCloud) return;
      try {
        const communities = await bluzorCloud.loadCommunities(ownerPass);
        if (!isOwnerUnlocked) return;
        privateCommunities = communities;
        renderPrivateCommunities();
      } catch (_) { showToast('Communities Unavailable', 'Unlock Owner mode again to load private communities.'); }
    }

    async function addContributedCommunity(event) {
      event.preventDefault();
      if (!requireOwnerAccess()) return;
      const input = document.getElementById('community-input');
      const match = input.value.trim().match(/^(?:https?:\/\/(?:www\.)?roblox\.com\/(?:communities|groups)\/)?(\d+)(?:[\/?#].*)?$/i);
      if (!match) { showToast('Invalid Community', 'Enter a Roblox community URL or numeric ID.'); return; }
      const button = document.getElementById('add-community-btn');
      button.disabled = true; button.textContent = 'Adding...';
      try {
        const community = await fetchCommunity(match[1]);
        if (!isOwnerUnlocked || !await bluzorCloud.saveCommunity(ownerPass, community)) throw new Error('Save failed');
        input.value = '';
        await loadPrivateCommunities(); await loadCommunityTotal();
        showToast('Community Added', 'Saved privately. Only its member count is public.');
      } catch (_) { showToast('Community Not Added', 'Roblox lookup or saving is temporarily unavailable. Your ID may be correct; try again shortly.'); }
      finally { button.disabled = false; button.textContent = 'Add Community'; }
    }

    async function refreshPrivateCommunityCounts(shouldRender = true) {
      if (!isOwnerUnlocked || !bluzorCloud) return;
      await Promise.all(privateCommunities.map(async (community) => {
        try {
          const fresh = await fetchCommunity(community.id);
          if (isOwnerUnlocked && await bluzorCloud.saveCommunity(ownerPass, fresh)) Object.assign(community, fresh);
        } catch (_) {}
      }));
      if (shouldRender) renderPrivateCommunities();
    }

    // -------------------------------------------------------------------------
    // LIVE DISCORD INVITE API TRACKER
    // -------------------------------------------------------------------------
    function parseDiscordInviteInput(rawInput) {
      const cleaned = String(rawInput || "").trim();
      if (!cleaned) return { code: "", url: "" };
      const match = cleaned.match(/(?:discord\.gg\/|discord(?:app)?\.com\/invite\/)([a-zA-Z0-9-]+)/i);
      if (match) {
        return { code: match[1], url: `https://discord.gg/${match[1]}` };
      }
      if (/^[a-zA-Z0-9-]{2,32}$/.test(cleaned)) {
        return { code: cleaned, url: `https://discord.gg/${cleaned}` };
      }
      return { code: "", url: cleaned };
    }

    const discordInviteCache = new Map();

    async function fetchDiscordInviteCounts(rawDiscordInput, force = false) {
      const parsed = parseDiscordInviteInput(rawDiscordInput);
      if (!parsed.code) return null;

      const cacheKey = parsed.code;
      const cached = discordInviteCache.get(cacheKey);
      if (!force && cached && Date.now() < cached.expiresAt) {
        return cached.data;
      }

      const directUrl = `https://discord.com/api/v9/invites/${encodeURIComponent(parsed.code)}?with_counts=true&with_expiration=true`;
      const endpoints = [
        directUrl,
        `https://api.allorigins.win/raw?url=${encodeURIComponent(directUrl)}`
      ];

      for (const endpoint of endpoints) {
        try {
          const res = await fetch(endpoint, { signal: AbortSignal.timeout(1800) });
          if (res.status === 404) {
            // Cache expired/invalid invites for 30 minutes to stop console spam
            discordInviteCache.set(cacheKey, { data: null, expiresAt: Date.now() + 30 * 60 * 1000 });
            return null;
          }
          if (res.status === 429) {
            const retryAfterSec = Number(res.headers.get("retry-after"));
            const backoffMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
              ? Math.max(retryAfterSec * 1000, 60000)
              : 120000;
            discordInviteCache.set(cacheKey, { data: cached ? cached.data : null, expiresAt: Date.now() + backoffMs });
            return cached ? cached.data : null;
          }
          if (!res.ok) continue;
          const data = await res.json();
          if (data && typeof data.approximate_member_count === "number") {
            const result = {
              inviteCode: parsed.code,
              inviteUrl: parsed.url,
              guildName: data.guild?.name || "",
              memberCount: Number(data.approximate_member_count || 0),
              onlineCount: Number(data.approximate_presence_count || 0)
            };
            discordInviteCache.set(cacheKey, { data: result, expiresAt: Date.now() + 5 * 60 * 1000 });
            return result;
          }
        } catch (_) {}
      }
      discordInviteCache.set(cacheKey, { data: cached ? cached.data : null, expiresAt: Date.now() + 60 * 1000 });
      return cached ? cached.data : null;
    }

    async function refreshAllTrackedGames(showFeedback = false, options = {}) {
      if (refreshInProgress) return;
      clearAutoRefresh();
      refreshInProgress = true;
      const syncIcon = document.getElementById("sync-icon");
      const syncLabel = document.getElementById("sync-label");
      const statusDot = document.getElementById("telemetry-status-dot");
      const statusText = document.getElementById("telemetry-status-text");

      syncIcon.classList.add("fa-spin");
      syncLabel.textContent = "Syncing...";

      try {
        // Optional cloud check runs inside the single refresh cycle so the 10s timer starts after everything finishes.
        if (options.syncCloud) {
          if (!isOwnerUnlocked) {
            await loadPortfolioFromCloud();
          } else if (!styleSaving) {
            try {
              const row = await bluzorCloud?.load();
              if (row) {
                if (window.__bluzorThemeBuilder) window.__bluzorThemeBuilder.load(row.themeSettings, row.websiteStyle);
                else applyWebsiteStyle(row.websiteStyle);
              }
            } catch (_) {}
          }
        }

        if (trackedGames.length === 0) {
          await Promise.all([
            refreshPrivateCommunityCounts(false),
            loadCommunityTotal(false),
          ]);
          renderPrivateCommunities();
          renderGamesGrid();
          const nowEmpty = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          document.getElementById("last-updated-label").textContent = `Synced ${nowEmpty}`;
          statusDot.className = "w-2 h-2 rounded-full bg-emerald-400";
          statusText.textContent = "Live Roblox & Discord APIs Connected • 10s after each refresh";
          return;
        }

        const snapshot = [...trackedGames];
        const universeIds = [...new Set(snapshot.map((g) => String(g.universeId)))];

        const discordWork = Promise.all(snapshot.map(async (game) => {
          if (!(game.discordUrl || game.discordInviteCode)) return;
          const stats = await fetchDiscordInviteCounts(game.discordInviteCode || game.discordUrl);
          if (stats && trackedGames.includes(game)) {
            Object.assign(game, {
              discordInviteCode: stats.inviteCode,
              discordUrl: stats.inviteUrl,
              discordLiveMembers: stats.memberCount,
              discordLiveOnline: stats.onlineCount,
              discordGuildName: stats.guildName,
            });
          }
        }));

        let groupWork = Promise.resolve();
        const liveMap = await fetchBatchRobloxTelemetry(universeIds, (core) => {
          core.forEach((live) => applyGameTelemetry(live, snapshot));
          groupWork = refreshGameCommunities(snapshot, false);
        });
        Object.values(liveMap).forEach((live) => applyGameTelemetry(live, snapshot));

        await Promise.all([discordWork, groupWork, refreshPrivateCommunityCounts(false)]);
        if (isOwnerUnlocked) await publishPortfolio({ games: trackedGames });
        await loadCommunityTotal(false);

        // Single batched commit: save once, update communities & game cards in place once.
        saveGamesToStorage(false);
        renderPrivateCommunities();
        renderGamesGrid();
        const currentGameModal = getGameModalEl();
        if (activeModalGameIndex !== null && currentGameModal && currentGameModal.classList.contains("open")) {
          populateGameModal(activeModalGameIndex, true);
        }

        const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        document.getElementById("last-updated-label").textContent = `Synced ${now}`;
        statusDot.className = "w-2 h-2 rounded-full bg-emerald-400";
        statusText.textContent = "Live Roblox & Discord APIs Connected • 10s after each refresh";

        if (showFeedback) {
          showToast("Live Telemetry Updated", `Refreshed live CCU, visits, votes & Discord counts for ${trackedGames.length} game(s).`);
        }
      } catch (err) {
        statusDot.className = "w-2 h-2 rounded-full bg-amber-400";
        statusText.textContent = "Cached Telemetry Active (Retrying 10s after sync)";
        if (showFeedback) {
          showToast("API Notice", "Could not reach API proxy right now; displaying cached stats.");
        }
      } finally {
        refreshInProgress = false;
        syncIcon.classList.remove("fa-spin");
        syncLabel.textContent = "Refresh Live Data";
        scheduleNextAutoRefresh(AUTO_REFRESH_MS);
      }
    }

    // -------------------------------------------------------------------------
    // FORMATTING HELPERS
    // -------------------------------------------------------------------------
    function formatCompactNumber(num) {
      const n = Number(num || 0);
      if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(2).replace(/\.00$/, '') + 'B';
      if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
      if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, '') + 'K';
      return n.toLocaleString('en-US');
    }

    function calculateLikeRatio(likes, dislikes) {
      const l = Number(likes || 0);
      const d = Number(dislikes || 0);
      const total = l + d;
      if (total <= 0) return null;
      return Number(((l / total) * 100).toFixed(1));
    }

    function parseMemberCountNumber(game) {
      if (typeof game.discordLiveMembers === "number" && game.discordLiveMembers > 0) {
        return game.discordLiveMembers;
      }
      const raw = String(game.discordMembers || "").replace(/,/g, "").trim();
      const match = raw.match(/([\d.]+)\s*([kKmM]?)/);
      if (!match) return 0;
      let val = parseFloat(match[1]);
      if (isNaN(val)) return 0;
      const suffix = match[2].toLowerCase();
      if (suffix === "k") val *= 1_000;
      if (suffix === "m") val *= 1_000_000;
      return Math.round(val);
    }

    // -------------------------------------------------------------------------
    // RENDER MANAGED GAMES & MY GAMES GRIDS
    // -------------------------------------------------------------------------
    function ratioColorClassFor(ratioVal) {
      return ratioVal === null
        ? "text-zinc-300"
        : ratioVal >= 85
          ? "text-emerald-400"
          : ratioVal >= 70
            ? "text-amber-400"
            : "text-crimson-400";
    }

    function updateGameCardDiscord(card, game) {
      const wrap = card.querySelector('[data-stat-wrap="discord"]');
      if (!wrap) return;
      const uid = String(game.universeId);
      const hasLiveDiscord = typeof game.discordLiveMembers === "number" && game.discordLiveMembers > 0;

      if (hasLiveDiscord) {
        if (wrap.dataset.mode !== 'live') {
          wrap.dataset.mode = 'live';
          wrap.innerHTML = `<i class="fa-brands fa-discord text-indigo-400 mr-1.5"></i><span class="stat-num" data-stat="discord-members"></span> Members (<span class="stat-num" data-stat="discord-online"></span> online)`;
        }
        animateStatNumber(
          wrap.querySelector('[data-stat="discord-members"]'),
          `card:${uid}:discord-members`,
          Number(game.discordLiveMembers || 0),
          (v) => Math.round(v).toLocaleString('en-US')
        );
        animateStatNumber(
          wrap.querySelector('[data-stat="discord-online"]'),
          `card:${uid}:discord-online`,
          Number(game.discordLiveOnline || 0),
          (v) => Math.round(v).toLocaleString('en-US'),
          'stat-glow-emerald'
        );
      } else {
        wrap.dataset.mode = 'static';
        const text = game.discordMembers ? `${escapeHtml(game.discordMembers)} Members` : `Universe #${escapeHtml(uid)}`;
        const nextHtml = `<i class="fa-brands fa-discord text-zinc-400 mr-1.5"></i>${text}`;
        if (wrap.innerHTML !== nextHtml) wrap.innerHTML = nextHtml;
      }
    }

    function updateGameCardInPlace(card, game, globalIndex, categoryList, localIndex) {
      const uid = String(game.universeId);
      card.dataset.globalIndex = String(globalIndex);
      card.setAttribute("aria-label", `Inspect live stats for ${game.name}`);

      const titleEl = card.querySelector('[data-field="name"]');
      if (titleEl && titleEl.textContent !== game.name) titleEl.textContent = game.name;

      const roleEl = card.querySelector('[data-field="role"]');
      const nextRole = game.role || "Community Manager";
      if (roleEl && roleEl.textContent !== nextRole) roleEl.textContent = nextRole;

      const creatorEl = card.querySelector('[data-field="creator"]');
      if (creatorEl) {
        const nextCreatorHtml = `By ${escapeHtml(game.creatorName || "Roblox Studio")} ${verifiedBadge(game.creatorVerified)}`;
        if (creatorEl.innerHTML !== nextCreatorHtml) creatorEl.innerHTML = nextCreatorHtml;
      }

      const highlightEl = card.querySelector('[data-field="highlight"]');
      const firstHighlight = (game.highlights && game.highlights[0])
        ? game.highlights[0]
        : (game.description || "Click to inspect full Roblox telemetry and community management stats.");
      if (highlightEl && highlightEl.textContent !== firstHighlight) highlightEl.textContent = firstHighlight;

      const bannerWrap = card.querySelector('[data-field="banner-wrap"]');
      const bannerEl = card.querySelector('[data-field="banner"]');
      if (game.thumbnailUrl) {
        if (bannerEl) {
          if (bannerEl.getAttribute('src') !== game.thumbnailUrl) {
            bannerEl.setAttribute('src', game.thumbnailUrl);
            bannerEl.style.display = '';
          }
        } else if (bannerWrap) {
          const img = document.createElement('img');
          img.dataset.field = 'banner';
          img.src = game.thumbnailUrl;
          img.alt = game.name;
          img.className = 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out';
          img.onerror = function() { this.style.display = 'none'; };
          bannerWrap.prepend(img);
        }
      }

      const iconEl = card.querySelector('[data-field="icon"]');
      if (game.iconUrl) {
        if (iconEl && iconEl.tagName === 'IMG') {
          if (iconEl.getAttribute('src') !== game.iconUrl) iconEl.setAttribute('src', game.iconUrl);
        } else if (iconEl) {
          const img = document.createElement('img');
          img.dataset.field = 'icon';
          img.src = game.iconUrl;
          img.alt = `${game.name} Icon`;
          img.className = 'w-14 h-14 rounded-xl border border-white/20 bg-base object-cover shadow-lg shrink-0 group-hover:scale-105 transition-transform duration-300';
          iconEl.replaceWith(img);
        }
      }

      // Edit-mode action button indices stay synced when games reorder
      const moveUpBtn = card.querySelector('[data-edit-btn="up"]');
      const moveDownBtn = card.querySelector('[data-edit-btn="down"]');
      if (moveUpBtn) moveUpBtn.disabled = localIndex === 0;
      if (moveDownBtn) moveDownBtn.disabled = localIndex === categoryList.length - 1;

      const currentCCU = Number(game.currentCCU || 0);
      const peakCCU = Math.max(Number(game.peakCCU || 0), currentCCU);
      const visits = Number(game.visits || 0);
      const ratioVal = calculateLikeRatio(game.upVotes, game.downVotes);

      animateStatNumber(
        card.querySelector('[data-stat="ccu"]'),
        `card:${uid}:ccu`,
        currentCCU,
        (v) => `${Math.round(v).toLocaleString('en-US')} CCU`,
        'stat-glow-emerald'
      );
      animateStatNumber(
        card.querySelector('[data-stat="peak"]'),
        `card:${uid}:peak`,
        peakCCU,
        (v) => Math.round(v).toLocaleString('en-US')
      );
      animateStatNumber(
        card.querySelector('[data-stat="visits"]'),
        `card:${uid}:visits`,
        visits,
        (v) => formatCompactNumber(Math.round(v))
      );

      const ratioEl = card.querySelector('[data-stat="ratio"]');
      if (ratioEl) {
        ratioEl.className = `stat-num font-mono font-bold text-sm sm:text-[1rem]/6 ${ratioColorClassFor(ratioVal)} mt-0.5`;
        if (ratioVal !== null) {
          animateStatNumber(
            ratioEl,
            `card:${uid}:ratio`,
            ratioVal,
            (v) => `${Number(v.toFixed(1))}%`
          );
        } else {
          ratioEl.textContent = "N/A";
        }
      }

      updateGameCardDiscord(card, game);
    }

    function buildGameCardElement(game, globalIndex, categoryList, localIndex) {
      const uid = String(game.universeId);
      const ratioVal = calculateLikeRatio(game.upVotes, game.downVotes);
      const ratioColorClass = ratioColorClassFor(ratioVal);

      const card = document.createElement("article");
      card.dataset.universeId = uid;
      card.dataset.globalIndex = String(globalIndex);
      card.dataset.modeKey = (isOwnerUnlocked && isEditMode) ? 'edit' : 'view';
      card.className = "game-card rounded-xl overflow-hidden cursor-pointer group flex flex-col justify-between relative text-slate-50";
      card.style.animation = `heroFadeUp 0.6s var(--ease-out-expo) ${Math.min(localIndex * 0.08, 0.4)}s both`;
      card.setAttribute("tabindex", "0");
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", `Inspect live stats for ${game.name}`);

      card.addEventListener("click", (e) => {
        if (e.target.closest("[data-card-action]")) return;
        const idxByUid = trackedGames.findIndex((g) => String(g.universeId) === String(card.dataset.universeId));
        openGameModal(idxByUid >= 0 ? idxByUid : Number(card.dataset.globalIndex));
      });
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          const idxByUid = trackedGames.findIndex((g) => String(g.universeId) === String(card.dataset.universeId));
          openGameModal(idxByUid >= 0 ? idxByUid : Number(card.dataset.globalIndex));
        }
      });

      const bannerImg = game.thumbnailUrl
        ? `<img data-field="banner" src="${game.thumbnailUrl}" alt="${escapeHtml(game.name)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out" onerror="this.style.display='none'" />`
        : "";

      const iconHtml = game.iconUrl
        ? `<img data-field="icon" src="${game.iconUrl}" alt="${escapeHtml(game.name)} Icon" class="w-14 h-14 rounded-xl border border-white/20 bg-base object-cover shadow-lg shrink-0 group-hover:scale-105 transition-transform duration-300" />`
        : `<div data-field="icon" class="w-14 h-14 rounded-xl border border-crimson-500/40 bg-crimson-950/70 flex items-center justify-center font-display font-bold text-lg text-crimson-400 shrink-0">${escapeHtml((game.name || "G").slice(0, 2).toUpperCase())}</div>`;

      const editControlsHtml = (isOwnerUnlocked && isEditMode)
        ? `<div data-card-action="true" class="px-4 py-2.5 bg-crimson-950/90 border-b border-crimson-500/40 flex items-center justify-between gap-2 text-xs font-mono">
             <span class="text-crimson-200">ID: ${escapeHtml(uid)}</span>
             <div class="flex items-center gap-1.5">
               <button data-edit-btn="up" type="button" onclick="moveGame(Number(this.closest('article').dataset.globalIndex), -1)" ${localIndex === 0 ? 'disabled' : ''} class="px-2 py-1 rounded bg-base/90 hover:bg-base disabled:opacity-30 text-white" title="Move Up">&uarr;</button>
               <button data-edit-btn="down" type="button" onclick="moveGame(Number(this.closest('article').dataset.globalIndex), 1)" ${localIndex === categoryList.length - 1 ? 'disabled' : ''} class="px-2 py-1 rounded bg-base/90 hover:bg-base disabled:opacity-30 text-white" title="Move Down">&darr;</button>
               <button type="button" onclick="openEditGameModal(Number(this.closest('article').dataset.globalIndex))" class="px-2.5 py-1 rounded bg-base/90 hover:bg-crimson-600 text-white">Edit</button>
               <button type="button" onclick="removeTrackedGame(Number(this.closest('article').dataset.globalIndex))" class="px-2.5 py-1 rounded bg-red-950 hover:bg-red-600 text-red-100">Remove</button>
             </div>
           </div>`
        : "";

      const firstHighlight = (game.highlights && game.highlights[0])
        ? game.highlights[0]
        : (game.description || "Click to inspect full Roblox telemetry and community management stats.");

      card.innerHTML = `
        <div>
          ${editControlsHtml}
          <!-- Wide 16:9 Thumbnail Banner -->
          <div data-field="banner-wrap" class="relative h-44 overflow-hidden border-b border-white/[0.1] bg-gradient-to-br from-crimson-950/70 via-zinc-900 to-base">
            ${bannerImg}
            <div class="absolute inset-0 bg-gradient-to-t from-surface via-surface/35 to-black/25"></div>

            <!-- Top Badges -->
            <div class="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between gap-2">
              <span data-field="creator" class="px-2.5 py-1 rounded bg-base/90 border border-white/15 font-mono text-[11px] text-zinc-200 truncate max-w-[55%]">
                By ${escapeHtml(game.creatorName || "Roblox Studio")} ${verifiedBadge(game.creatorVerified)}
              </span>
              <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-base/90 border border-emerald-500/40 font-mono text-[11px] text-emerald-400 shrink-0">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                <span class="stat-num" data-stat="ccu"></span>
              </span>
            </div>

            <!-- Bottom Icon + Title Overlay -->
            <div class="absolute bottom-3.5 left-4 right-4 flex items-end gap-3.5">
              ${iconHtml}
              <div class="min-w-0 flex-1">
                <div data-field="role" class="font-mono text-[11px] text-crimson-400 font-semibold truncate">${escapeHtml(game.role || "Community Manager")}</div>
                <h3 data-field="name" class="font-display font-bold text-xl sm:text-2xl text-white group-hover:text-crimson-400 transition-colors truncate">
                  ${escapeHtml(game.name)}
                </h3>
              </div>
            </div>
          </div>

          <!-- Live Telemetry Strip -->
          <div class="grid grid-cols-3 divide-x divide-white/[0.1] border-b border-white/[0.1] bg-[#0e0e13]">
            <div class="p-3.5">
              <div class="font-mono text-[10px] uppercase tracking-wider text-zinc-400">Peak CCU</div>
              <div class="stat-num font-mono font-bold text-sm sm:text-[1rem]/6 text-white mt-0.5" data-stat="peak"></div>
            </div>
            <div class="p-3.5">
              <div class="font-mono text-[10px] uppercase tracking-wider text-zinc-400">Total Visits</div>
              <div class="stat-num font-mono font-bold text-sm sm:text-[1rem]/6 text-white mt-0.5" data-stat="visits"></div>
            </div>
            <div class="p-3.5">
              <div class="font-mono text-[10px] uppercase tracking-wider text-zinc-400">Like Ratio</div>
              <div class="stat-num font-mono font-bold text-sm sm:text-[1rem]/6 ${ratioColorClass} mt-0.5" data-stat="ratio"></div>
            </div>
          </div>

          <!-- Summary Snippet -->
          <div class="p-5">
            <p data-field="highlight" class="text-sm text-zinc-300 line-clamp-2 leading-relaxed">
              ${escapeHtml(firstHighlight)}
            </p>
          </div>
        </div>

        <!-- Card Footer Action -->
        <div class="px-5 pb-5 pt-1 flex items-center justify-between gap-2 text-xs font-mono">
          <span data-stat-wrap="discord" class="text-zinc-300 truncate"></span>
          <span class="inline-flex items-center gap-1.5 text-crimson-400 group-hover:translate-x-1 transition-transform font-semibold shrink-0">
            <span>Inspect Stats</span>
            <i class="fa-solid fa-arrow-right text-[10px]"></i>
          </span>
        </div>
      `;

      updateGameCardInPlace(card, game, globalIndex, categoryList, localIndex);
      return card;
    }

    function reconcileGrid(grid, emptyState, entries) {
      if (entries.length === 0) {
        grid.classList.add("hidden");
        emptyState.classList.remove("hidden");
        grid.innerHTML = "";
        return;
      }

      grid.classList.remove("hidden");
      emptyState.classList.add("hidden");

      const modeKey = (isOwnerUnlocked && isEditMode) ? 'edit' : 'view';
      const existingById = new Map();
      Array.from(grid.children).forEach((el) => {
        if (el.dataset && el.dataset.universeId) {
          existingById.set(el.dataset.universeId, el);
        }
      });

      const activeIds = new Set();
      let rebuiltAny = false;

      entries.forEach(({ game, globalIndex }, localIndex) => {
        const uid = String(game.universeId);
        activeIds.add(uid);
        let card = existingById.get(uid);
        if (!card || card.dataset.modeKey !== modeKey) {
          if (card) card.remove();
          card = buildGameCardElement(game, globalIndex, entries, localIndex);
          rebuiltAny = true;
        } else {
          updateGameCardInPlace(card, game, globalIndex, entries, localIndex);
        }

        const currentAtPos = grid.children[localIndex];
        if (currentAtPos !== card) {
          grid.insertBefore(card, currentAtPos || null);
        }
      });

      existingById.forEach((el, uid) => {
        if (!activeIds.has(uid)) el.remove();
      });

      if (rebuiltAny) {
        attachCardSpotlightListeners();
      }
    }

    function renderGamesGrid() {
      const managedGrid = document.getElementById("games-grid");
      const emptyManagedState = document.getElementById("empty-roster-state");

      const myGamesGrid = document.getElementById("my-games-grid");
      const emptyMyGamesState = document.getElementById("empty-my-games-state");

      const managedEntries = [];
      const personalEntries = [];

      trackedGames.forEach((game, globalIndex) => {
        if ((game.category || "managed") === "personal") {
          personalEntries.push({ game, globalIndex });
        } else {
          managedEntries.push({ game, globalIndex });
        }
      });

      managedEntries.sort(compareGameCCU);
      personalEntries.sort(compareGameCCU);

      const visibleManagedEntries = isAllGamesView
        ? managedEntries
        : managedEntries.slice(0, HOME_GAMES_LIMIT);

      reconcileGrid(managedGrid, emptyManagedState, visibleManagedEntries);
      reconcileGrid(myGamesGrid, emptyMyGamesState, personalEntries);

      const viewAllWrap = document.getElementById("view-all-games-wrap");
      const viewAllLabel = document.getElementById("view-all-games-label");
      if (viewAllWrap && viewAllLabel) {
        const hasMoreGames = managedEntries.length > HOME_GAMES_LIMIT;
        viewAllWrap.classList.toggle("hidden", !hasMoreGames);
        viewAllLabel.textContent = hasMoreGames
          ? `View All Games (${managedEntries.length})`
          : "View All Games";
      }

      updateAggregateHeroStats();
    }

    function compareGameCCU(a, b) {
      return Number(b.game.currentCCU || 0) - Number(a.game.currentCCU || 0) || String(a.game.universeId).localeCompare(String(b.game.universeId));
    }

    function updateAggregateHeroStats() {
      const trackedVisitsSum = trackedGames.reduce((sum, g) => sum + Number(g.visits || 0), 0);
      const totalCurrentCCU = trackedGames.reduce((sum, g) => sum + Number(g.currentCCU || 0), 0);
      const highestPeakCCU = trackedGames.reduce((max, g) => Math.max(max, Number(g.peakCCU || 0), Number(g.currentCCU || 0)), 0);

      const totalDiscordMembers = trackedGames.reduce((sum, g) => sum + parseMemberCountNumber(g), 0);
      const totalDiscordOnline = trackedGames.reduce((sum, g) => sum + Number(g.discordLiveOnline || 0), 0);

      const visitsEl = document.getElementById("agg-visits");
      const visitsSubEl = document.getElementById("agg-visits-sub");
      if (trackedGames.length > 0) {
        const exactContributed = trackedVisitsSum + Number(legacyVisitsOffset || 0);
        animateStatNumber(
          visitsEl,
          "hero:visits",
          exactContributed,
          (v) => Math.round(v).toLocaleString('en-US')
        );
        animateStatNumber(
          visitsSubEl,
          "hero:visits-sub",
          exactContributed,
          (v) => `${formatCompactNumber(Math.round(v))} Across ${trackedGames.length} Connected ${trackedGames.length === 1 ? 'Game' : 'Games'}`
        );
      } else {
        visitsEl.textContent = INITIAL_EMPTY_BASELINE.toLocaleString('en-US') + "+";
        visitsSubEl.textContent = "Career Managed • Add Games to Live-Sum";
      }

      animateStatNumber(
        document.getElementById("agg-current-ccu"),
        "hero:ccu",
        totalCurrentCCU,
        (v) => Math.round(v).toLocaleString('en-US'),
        "stat-glow-emerald"
      );

      const peakSubEl = document.getElementById("agg-peak-ccu-sub");
      if (highestPeakCCU > 0) {
        animateStatNumber(
          peakSubEl,
          "hero:peak-ccu",
          highestPeakCCU,
          (v) => `Highest Peak: ${Math.round(v).toLocaleString('en-US')} CCU`
        );
      } else {
        peakSubEl.textContent = "Recorded Peak: 0";
      }

      animateStatNumber(
        document.getElementById("agg-discord-members"),
        "hero:discord-members",
        totalDiscordMembers,
        (v) => Math.round(v).toLocaleString('en-US')
      );

      const discordOnlineEl = document.getElementById("agg-discord-online");
      if (totalDiscordOnline > 0) {
        animateStatNumber(
          discordOnlineEl,
          "hero:discord-online",
          totalDiscordOnline,
          (v) => `${Math.round(v).toLocaleString('en-US')} Online Now`,
          "stat-glow-emerald"
        );
      } else {
        discordOnlineEl.textContent = "Add Discord Invite to Track";
      }

      animateStatNumber(
        document.getElementById("agg-community-members"),
        "hero:community-members",
        uniqueCommunityMembers(trackedGames) + privateCommunityMembers,
        (v) => Math.round(v).toLocaleString('en-US')
      );

      document.getElementById("agg-games-count").textContent = `${trackedGames.length} ${trackedGames.length === 1 ? 'Game' : 'Games'} Tracked`;
    }

    // -------------------------------------------------------------------------
    // ADD / EDIT / REMOVE TRACKED GAMES (OWNER PROTECTED)
    // -------------------------------------------------------------------------
    function toggleEditMode() {
      if (!requireOwnerAccess()) return;
      isEditMode = !isEditMode;
      const btn = document.getElementById("edit-mode-toggle");
      const label = document.getElementById("edit-mode-label");
      const hint = document.getElementById("inline-edit-hint");

      if (isEditMode) {
        btn.classList.add("border-crimson-500", "bg-crimson-950/60", "text-white");
        label.textContent = "Done Editing";
        hint.textContent = "Exit Edit Mode";
      } else {
        btn.classList.remove("border-crimson-500", "bg-crimson-950/60", "text-white");
        label.textContent = "Manage Games";
        hint.textContent = "Edit / Reorder Roster";
      }
      renderGamesGrid();
    }

    function openAddGameModal(defaultCategory = "managed") {
      if (!requireOwnerAccess()) return;

      document.getElementById("add-modal-title").textContent =
        defaultCategory === "personal" ? "Add Game to My Games" : "Add Managed Roblox Game";
      document.getElementById("form-edit-index").value = "-1";
      document.getElementById("form-category").value = defaultCategory;
      document.getElementById("form-roblox-input").value = "";
      document.getElementById("form-roblox-input").disabled = false;
      
      const roleInput = document.getElementById("form-role");
      if (roleInput) {
        roleInput.value = defaultCategory === "personal" ? "Creator & Lead Developer" : "Lead Community Manager";
      }
      
      const peakInput = document.getElementById("form-peak-ccu");
      if (peakInput) peakInput.value = "";
      
      document.getElementById("form-discord-members").value = "";
      document.getElementById("form-discord-url").value = "";
      document.getElementById("form-highlights").value = "";
      document.getElementById("form-submit-btn").innerHTML = `<i class="fa-solid fa-satellite-dish"></i><span>Fetch Live Stats &amp; Add</span>`;

      document.getElementById("add-game-modal").classList.add("open");
      document.body.style.overflow = "hidden";
    }

    function openEditGameModal(index) {
      if (!requireOwnerAccess()) return;
      const game = trackedGames[index];
      if (!game) return;

      closeGameModal();
      document.getElementById("add-modal-title").textContent = `Edit: ${game.name}`;
      document.getElementById("form-edit-index").value = String(index);
      document.getElementById("form-category").value = game.category || "managed";
      document.getElementById("form-roblox-input").value = game.rootPlaceId || game.universeId;
      document.getElementById("form-roblox-input").disabled = true;
      
      const roleInput = document.getElementById("form-role");
      if (roleInput) roleInput.value = game.role || "";
      
      const peakInput = document.getElementById("form-peak-ccu");
      if (peakInput) peakInput.value = game.peakCCU || "";
      
      document.getElementById("form-discord-members").value = game.discordMembers || "";
      document.getElementById("form-discord-url").value = game.discordUrl || game.discordInviteCode || "";
      document.getElementById("form-highlights").value = (game.highlights || []).join("\n");
      document.getElementById("form-submit-btn").innerHTML = `<i class="fa-solid fa-check"></i><span>Save Changes</span>`;

      document.getElementById("add-game-modal").classList.add("open");
      document.body.style.overflow = "hidden";
    }

    function closeAddGameModal() {
      document.getElementById("add-game-modal").classList.remove("open");
      document.body.style.overflow = "";
    }

    async function handleAddGameSubmit(e) {
      e.preventDefault();
      if (!requireOwnerAccess()) return;

      const editIndex = Number(document.getElementById("form-edit-index").value);
      const category = document.getElementById("form-category").value || "managed";
      const rawInput = document.getElementById("form-roblox-input").value.trim();
      
      const roleInput = document.getElementById("form-role");
      const role = roleInput ? roleInput.value.trim() : "Community Manager";
      
      const peakInput = document.getElementById("form-peak-ccu");
      const manualPeak = peakInput ? Number(peakInput.value || 0) : 0;
      
      const discordMembers = document.getElementById("form-discord-members").value.trim();
      const rawDiscordUrl = document.getElementById("form-discord-url").value.trim();
      const parsedDiscord = parseDiscordInviteInput(rawDiscordUrl);
      const highlights = document.getElementById("form-highlights").value
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      const submitBtn = document.getElementById("form-submit-btn");
      const originalBtnHtml = submitBtn.innerHTML;
      submitBtn.disabled = true;
      submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>Connecting to APIs...</span>`;

      try {
        const liveDiscord = parsedDiscord.code ? await fetchDiscordInviteCounts(parsedDiscord.code) : null;

        if (editIndex >= 0 && trackedGames[editIndex]) {
          const g = trackedGames[editIndex];
          g.category = category;
          g.role = role;
          g.manualPeakCcu = manualPeak;
          g.peakCCU = Math.max(manualPeak, Number(g.currentCCU || 0));
          g.discordMembers = discordMembers;
          g.discordUrl = liveDiscord ? liveDiscord.inviteUrl : parsedDiscord.url;
          g.discordInviteCode = liveDiscord ? liveDiscord.inviteCode : parsedDiscord.code;
          if (liveDiscord) {
            g.discordLiveMembers = liveDiscord.memberCount;
            g.discordLiveOnline = liveDiscord.onlineCount;
            g.discordGuildName = liveDiscord.guildName;
          } else if (!rawDiscordUrl) {
            delete g.discordLiveMembers;
            delete g.discordLiveOnline;
          }
          g.highlights = highlights;

          saveGamesToStorage();
          renderGamesGrid();
          closeAddGameModal();
          showToast("Updated Game", `Saved changes for ${g.name}.`);
          return;
        }

        const resolved = await resolveToUniverseId(rawInput);

        if (trackedGames.some((g) => String(g.universeId) === String(resolved.universeId))) {
          throw new Error("That Roblox game is already in your portfolio.");
        }

        const liveMap = await fetchBatchRobloxTelemetry([resolved.universeId]);
        const live = liveMap[resolved.universeId];
        if (!live) throw new Error("Unable to fetch game telemetry from Roblox.");

        const newGameEntry = {
          category,
          universeId: resolved.universeId,
          placeId: resolved.placeId,
          rootPlaceId: live.rootPlaceId || resolved.placeId,
          name: live.name,
          description: live.description,
          creatorName: live.creatorName,
          creatorId: live.creatorId, creatorType: live.creatorType, creatorVerified: live.creatorVerified,
          role,
          currentCCU: live.playing,
          manualPeakCcu: manualPeak,
          peakCCU: Math.max(manualPeak, live.playing),
          visits: live.visits,
          favorites: live.favorites,
          upVotes: live.upVotes,
          downVotes: live.downVotes,
          iconUrl: live.iconUrl,
          thumbnailUrl: live.thumbnailUrl,
          discordMembers,
          discordUrl: liveDiscord ? liveDiscord.inviteUrl : parsedDiscord.url,
          discordInviteCode: liveDiscord ? liveDiscord.inviteCode : parsedDiscord.code,
          discordLiveMembers: liveDiscord ? liveDiscord.memberCount : null,
          discordLiveOnline: liveDiscord ? liveDiscord.onlineCount : null,
          discordGuildName: liveDiscord ? liveDiscord.guildName : "",
          highlights
        };

        trackedGames.unshift(newGameEntry);
        saveGamesToStorage();
        renderGamesGrid();
        closeAddGameModal();

        document.getElementById("last-updated-label").textContent = `Synced ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        const sectionLabel = category === "personal" ? "My Games" : "Managed Roblox Games";
        showToast("Roblox Game Connected", `Added "${live.name}" to ${sectionLabel}.`);
      } catch (err) {
        showToast("Could Not Add Game", err.message || "Verify the Roblox URL or ID and try again.");
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalBtnHtml;
      }
    }

    function removeTrackedGame(index) {
      if (!requireOwnerAccess()) return;
      const removed = trackedGames.splice(index, 1)[0];
      saveGamesToStorage();
      renderGamesGrid();
      if (removed) {
        showToast("Removed Game", `Removed "${removed.name}" from your portfolio.`);
      }
    }

    function moveGame(index, direction) {
      if (!requireOwnerAccess()) return;
      const game = trackedGames[index];
      if (!game) return;
      const cat = game.category || "managed";

      // Find adjacent game within the same category
      let targetIndex = index + direction;
      while (targetIndex >= 0 && targetIndex < trackedGames.length) {
        if ((trackedGames[targetIndex].category || "managed") === cat) {
          break;
        }
        targetIndex += direction;
      }

      if (targetIndex < 0 || targetIndex >= trackedGames.length) return;
      const temp = trackedGames[index];
      trackedGames[index] = trackedGames[targetIndex];
      trackedGames[targetIndex] = temp;
      saveGamesToStorage();
      renderGamesGrid();
    }

    async function loadDemoPlaceholders() {
      if (!requireOwnerAccess()) return;
      showToast("Fetching Live Test Games", "Pulling live Roblox telemetry...");
      const sampleUniverseIds = ["601130232", "1686885941"];
      try {
        const liveMap = await fetchBatchRobloxTelemetry(sampleUniverseIds);
        Object.values(liveMap).forEach((live) => {
          if (!trackedGames.some((g) => String(g.universeId) === String(live.universeId))) {
            trackedGames.push({
              category: "managed",
              universeId: live.universeId,
              placeId: live.rootPlaceId,
              rootPlaceId: live.rootPlaceId,
              name: live.name,
              description: live.description,
              creatorName: live.creatorName,
          creatorId: live.creatorId, creatorType: live.creatorType, creatorVerified: live.creatorVerified,
              role: "Sample Live API Test (Replace With Yours)",
              currentCCU: live.playing,
              manualPeakCcu: live.playing,
              peakCCU: live.playing,
              visits: live.visits,
              favorites: live.favorites,
              upVotes: live.upVotes,
              downVotes: live.downVotes,
              iconUrl: live.iconUrl,
              thumbnailUrl: live.thumbnailUrl,
              discordMembers: "Demo Slot",
              discordUrl: "",
              highlights: [
                "Live API test slot — enable 'Manage Games' at the top to remove and add your own Roblox games."
              ]
            });
          }
        });
        saveGamesToStorage();
        renderGamesGrid();
      } catch (e) {
        showToast("API Error", "Could not connect to Roblox proxy right now.");
      }
    }

    // -------------------------------------------------------------------------
    // TELEMETRY POP-UP MODAL LOGIC
    // -------------------------------------------------------------------------
    const gameModal = document.getElementById("game-modal");
    let activeModalGameIndex = null;

    function getGameModalEl() {
      return document.getElementById("game-modal") || gameModal;
    }

    function resetModalStatKeys() {
      ["modal:live", "modal:ccu", "modal:peak", "modal:visits", "modal:favs", "modal:likes", "modal:dislikes"].forEach((key) => {
        const prevRaf = activeStatAnimations.get(key);
        if (prevRaf) {
          cancelAnimationFrame(prevRaf);
          activeStatAnimations.delete(key);
        }
        previousStatValues.delete(key);
        displayedStatValues.delete(key);
      });
    }

    function populateGameModal(index, isLiveUpdate = false) {
      const game = trackedGames[index];
      if (!game) {
        if (isLiveUpdate) closeGameModal();
        return;
      }

      if (!isLiveUpdate) {
        resetModalStatKeys();
      }
      activeModalGameIndex = index;

      const ratio = calculateLikeRatio(game.upVotes, game.downVotes);
      const currentCCU = Number(game.currentCCU || 0);
      const peakCCU = Math.max(Number(game.peakCCU || 0), currentCCU);
      const visits = Number(game.visits || 0);
      const favorites = Number(game.favorites || 0);
      const upVotes = Number(game.upVotes || 0);
      const downVotes = Number(game.downVotes || 0);

      const thumbEl = document.getElementById("modal-thumb");
      if (thumbEl) {
        if (game.thumbnailUrl) {
          if (thumbEl.src !== game.thumbnailUrl) thumbEl.src = game.thumbnailUrl;
          thumbEl.classList.remove("hidden");
        } else {
          thumbEl.classList.add("hidden");
        }
      }

      const iconEl = document.getElementById("modal-icon");
      if (iconEl) {
        if (game.iconUrl) {
          if (iconEl.src !== game.iconUrl) iconEl.src = game.iconUrl;
          iconEl.classList.remove("hidden");
        } else {
          iconEl.classList.add("hidden");
        }
      }

      const roleEl = document.getElementById("modal-role");
      if (roleEl) roleEl.textContent = game.role || "Community Manager";
      const titleEl = document.getElementById("modal-game-title");
      if (titleEl) titleEl.textContent = game.name;
      const creatorEl = document.getElementById("modal-creator");
      if (creatorEl) {
        creatorEl.innerHTML = `By ${escapeHtml(game.creatorName || "Roblox Studio")} ${verifiedBadge(game.creatorVerified)}`;
      }

      const fmtComma = (v) => Math.round(Number(v || 0)).toLocaleString('en-US');
      const fmtCompact = (v) => formatCompactNumber(Math.round(Number(v || 0)));

      animateStatNumber(document.getElementById("modal-current-ccu"), "modal:live", currentCCU, fmtComma, "stat-glow-emerald");
      animateStatNumber(document.getElementById("stat-current-ccu"), "modal:ccu", currentCCU, fmtComma, "stat-glow-emerald");
      animateStatNumber(document.getElementById("stat-peak-ccu"), "modal:peak", peakCCU, fmtComma);

      const visitsEl = document.getElementById("stat-visits");
      if (visitsEl) {
        visitsEl.title = `${visits.toLocaleString('en-US')} total visits`;
        animateStatNumber(visitsEl, "modal:visits", visits, fmtCompact);
      }

      const favsEl = document.getElementById("stat-favorites");
      if (favsEl) {
        favsEl.title = `${favorites.toLocaleString('en-US')} favorites`;
        animateStatNumber(favsEl, "modal:favs", favorites, fmtCompact);
      }

      const ratioEl = document.getElementById("stat-like-ratio");
      if (ratioEl) ratioEl.textContent = ratio !== null ? `${ratio}%` : "N/A";
      const likesEl = document.getElementById("stat-likes-count");
      if (likesEl) {
        likesEl.title = `${upVotes.toLocaleString('en-US')} likes`;
        animateStatNumber(likesEl, "modal:likes", upVotes, fmtCompact, "stat-glow-emerald");
      }
      const dislikesEl = document.getElementById("stat-dislikes-count");
      if (dislikesEl) {
        dislikesEl.title = `${downVotes.toLocaleString('en-US')} dislikes`;
        animateStatNumber(dislikesEl, "modal:dislikes", downVotes, fmtCompact);
      }
      const likeBarEl = document.getElementById("stat-like-bar");
      if (likeBarEl) likeBarEl.style.width = `${ratio !== null ? ratio : 0}%`;

      const discordBadge = document.getElementById("modal-discord-members");
      if (discordBadge) {
        if (typeof game.discordLiveMembers === "number" && game.discordLiveMembers > 0) {
          discordBadge.innerHTML = `<i class="fa-brands fa-discord text-indigo-400 mr-1"></i>${game.discordLiveMembers.toLocaleString('en-US')} (${(game.discordLiveOnline || 0).toLocaleString('en-US')} online)`;
        } else if (game.discordMembers) {
          discordBadge.innerHTML = `<i class="fa-brands fa-discord mr-1"></i>${escapeHtml(game.discordMembers)}`;
        } else {
          discordBadge.innerHTML = `<i class="fa-brands fa-discord mr-1"></i>Discord Managed`;
        }
      }

      const descEl = document.getElementById("modal-description");
      if (descEl) {
        const cleanDesc = (game.description || "").trim();
        descEl.textContent = cleanDesc;
        descEl.classList.toggle("hidden", !cleanDesc);
      }

      const highlightsList = document.getElementById("modal-highlights");
      if (highlightsList) {
        highlightsList.innerHTML = "";
        const highlights = Array.isArray(game.highlights) ? game.highlights.filter((item) => String(item || "").trim()) : [];
        highlights.forEach((item) => {
          const li = document.createElement("li");
          li.className = "flex items-start gap-2";
          li.innerHTML = `<i class="fa-solid fa-check text-crimson-500 mt-0.5 text-[10px] shrink-0"></i><span>${escapeHtml(item)}</span>`;
          highlightsList.appendChild(li);
        });
        highlightsList.classList.toggle("hidden", highlights.length === 0);
      }

      const placeIdForLink = game.rootPlaceId || game.placeId;
      const robloxLink = document.getElementById("modal-roblox-link");
      if (robloxLink) {
        robloxLink.href = placeIdForLink ? `https://www.roblox.com/games/${placeIdForLink}` : "https://www.roblox.com";
      }

      const discordLink = document.getElementById("modal-discord-link");
      if (discordLink) {
        if (game.discordUrl) {
          discordLink.href = game.discordUrl;
          discordLink.classList.remove("hidden");
        } else {
          discordLink.classList.add("hidden");
        }
      }

      const editBtn = document.getElementById("modal-edit-btn");
      if (editBtn) editBtn.onclick = () => openEditGameModal(index);
    }

    function openGameModal(index) {
      const modal = getGameModalEl();
      if (!modal || !trackedGames[index]) return;
      populateGameModal(index, false);
      modal.classList.add("open");
      document.body.style.overflow = "hidden";
    }

    function closeGameModal() {
      const modal = getGameModalEl();
      if (modal) modal.classList.remove("open");
      document.body.style.overflow = "";
      activeModalGameIndex = null;
    }

    // -------------------------------------------------------------------------
    // EXPORT / PERMANENT SAVE & DOWNLOAD HTML FOR LOVABLE
    // -------------------------------------------------------------------------
    function buildCleanExportArray() {
      return trackedGames.map((g) => ({
        category: g.category || "managed",
        placeId: g.placeId || g.rootPlaceId,
        universeId: g.universeId,
        role: g.role,
        manualPeakCcu: g.peakCCU,
        discordMembers: g.discordMembers,
        discordUrl: g.discordUrl,
        discordInviteCode: g.discordInviteCode || "",
        highlights: g.highlights
      }));
    }

    function openExportModal() {
      if (!requireOwnerAccess()) return;
      document.getElementById("baseline-visits-input").value = legacyVisitsOffset;
      const cleanExport = buildCleanExportArray();

      document.getElementById("export-code-box").value =
        `const DEFAULT_TRACKED_GAMES = ${JSON.stringify(cleanExport, null, 2)};`;

      document.getElementById("export-modal").classList.add("open");
      document.body.style.overflow = "hidden";
    }

    function closeExportModal() {
      document.getElementById("export-modal").classList.remove("open");
      document.body.style.overflow = "";
    }

    function saveBaselineVisits() {
      if (!requireOwnerAccess()) return;
      const val = Number(document.getElementById("baseline-visits-input").value);
      if (!isNaN(val) && val >= 0) {
        legacyVisitsOffset = val;
        localStorage.setItem(STORAGE_KEY_BASELINE, String(val));
        publishPortfolio({ baselineVisits: val });
        updateAggregateHeroStats();
        showToast("Offset Saved", `Legacy visits offset set to ${val.toLocaleString('en-US')}.`);
      }
    }

    function copyExportCode() {
      const box = document.getElementById("export-code-box");
      box.select();
      try {
        document.execCommand("copy");
        showToast("Copied Config Snippet", "Paste it into DEFAULT_TRACKED_GAMES to publish permanently.");
      } catch (e) {
        showToast("Copy Failed", "Select the text in the box and copy manually.");
      }
    }

    function downloadUpdatedHtml() {
      if (!requireOwnerAccess()) return;
      const cleanExportJson = JSON.stringify(buildCleanExportArray(), null, 2);
      const rawDoc = "<!DOCTYPE html>\n" + document.documentElement.outerHTML;
      const updatedDoc = rawDoc
        .replace(/const DEFAULT_TRACKED_GAMES = \[[\s\S]*?\];/, `const DEFAULT_TRACKED_GAMES = ${cleanExportJson};`)
        .replace(/class="([^"]*?)owner-unlocked([^"]*?)"/, `class="$1$2"`);

      const blob = new Blob([updatedDoc], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "index.html";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showToast("Downloaded index.html", "Upload this file to Lovable so all visitors see your updated games.");
    }

    function resetStoredPortfolio() {
      if (!requireOwnerAccess()) return;
      localStorage.removeItem(STORAGE_KEY_GAMES);
      trackedGames = JSON.parse(JSON.stringify(DEFAULT_TRACKED_GAMES));
      publishPortfolio({ games: trackedGames });
      renderGamesGrid();
      closeExportModal();
      showToast("Storage Cleared", "Reset tracked games to default.");
    }

    // Backdrop & Keyboard shortcuts
    [
      gameModal,
      document.getElementById("add-game-modal"),
      document.getElementById("export-modal"),
      document.getElementById("owner-auth-modal")
    ].forEach((m) => {
      if (!m) return;
      m.addEventListener("click", (e) => {
        if (e.target === m) {
          m.classList.remove("open");
          document.body.style.overflow = "";
        }
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeGameModal();
        closeAddGameModal();
        closeExportModal();
        closeOwnerAuthModal();
      }
      // Shortcut Alt+L to toggle Owner Lock modal
      if (e.altKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        handleOwnerAuthClick();
      }
    });

    // -------------------------------------------------------------------------
    // ONE-CLICK DISCORD HANDLE COPY + TOAST
    // -------------------------------------------------------------------------
    function copyDiscordHandle() {
      copyTextToClipboard(
        DISCORD_HANDLE,
        () => showToast("Copied Discord Tag", `"${DISCORD_HANDLE}" copied to clipboard.`),
        () => showToast("Discord Handle", `Add "${DISCORD_HANDLE}" on Discord.`)
      );
    }

    function copyTextToClipboard(text, onSuccess, onFail) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(onSuccess).catch(() => {
          fallbackCopyText(text, onSuccess, onFail);
        });
        return;
      }
      fallbackCopyText(text, onSuccess, onFail);
    }

    function fallbackCopyText(text, onSuccess, onFail) {
      const temp = document.createElement("textarea");
      temp.value = text;
      temp.style.position = "fixed";
      temp.style.opacity = "0";
      document.body.appendChild(temp);
      temp.select();
      try {
        document.execCommand("copy");
        if (onSuccess) onSuccess();
      } catch (e) {
        if (onFail) onFail();
      } finally {
        document.body.removeChild(temp);
      }
    }

    const INQUIRY_COOLDOWN_KEY = "bluzor_contact_cooldown_until";
    const INQUIRY_COOLDOWN_MS = 60000;
    let inquiryCooldownTimer = null;
    let inquirySending = false;

    function getInquiryCooldownRemainingSec() {
      try {
        const until = Number(localStorage.getItem(INQUIRY_COOLDOWN_KEY) || 0);
        const remaining = Math.ceil((until - Date.now()) / 1000);
        return remaining > 0 ? remaining : 0;
      } catch (_) {
        return 0;
      }
    }

    function syncInquiryCooldownUI() {
      const btn = document.getElementById("inq-submit-btn");
      const label = document.getElementById("inq-submit-label");
      const icon = document.getElementById("inq-submit-icon");
      if (!btn || !label || !icon) return;

      if (inquirySending) {
        btn.disabled = true;
        icon.className = "fa-solid fa-spinner fa-spin text-xs";
        label.textContent = "Sending...";
        return;
      }

      const remaining = getInquiryCooldownRemainingSec();
      if (remaining > 0) {
        btn.disabled = true;
        icon.className = "fa-solid fa-clock text-xs";
        label.textContent = `Wait ${remaining}s`;
      } else {
        btn.disabled = false;
        icon.className = "fa-solid fa-paper-plane text-xs";
        label.textContent = "Send Request";
        if (inquiryCooldownTimer) {
          clearInterval(inquiryCooldownTimer);
          inquiryCooldownTimer = null;
        }
      }
    }

    function startInquiryCooldown(seconds = 60) {
      const ms = Math.max(1, Number(seconds) || 60) * 1000;
      try {
        localStorage.setItem(INQUIRY_COOLDOWN_KEY, String(Date.now() + ms));
      } catch (_) {}
      if (inquiryCooldownTimer) clearInterval(inquiryCooldownTimer);
      syncInquiryCooldownUI();
      inquiryCooldownTimer = setInterval(syncInquiryCooldownUI, 1000);
    }

    function initInquiryCooldown() {
      if (getInquiryCooldownRemainingSec() > 0) {
        if (inquiryCooldownTimer) clearInterval(inquiryCooldownTimer);
        inquiryCooldownTimer = setInterval(syncInquiryCooldownUI, 1000);
      }
      updateInquiryRatePlaceholder();
      syncInquiryCooldownUI();
    }

    function updateInquiryRatePlaceholder() {
      const payment = document.getElementById("inq-payment")?.value || "Free Plan";
      const labelEl = document.getElementById("inq-rate-label");
      const rateEl = document.getElementById("inq-rate");
      if (!labelEl || !rateEl) return;
      if (payment === "Robux (Weekly/Monthly)") {
        labelEl.textContent = "Robux Offer";
        rateEl.disabled = false;
        rateEl.placeholder = "e.g. 15,000 R$/week or 60,000 R$/month";
      } else if (payment === "% of the game") {
        labelEl.textContent = "Percentage Offer";
        rateEl.disabled = false;
        rateEl.placeholder = "e.g. 10%";
      } else {
        labelEl.textContent = "Offer (Optional)";
        rateEl.value = "";
        rateEl.disabled = true;
        rateEl.placeholder = "No payment required";
      }
    }

    async function handleInquirySubmit(event) {
      event.preventDefault();
      if (inquirySending) return;

      const remaining = getInquiryCooldownRemainingSec();
      if (remaining > 0) {
        showToast("Please Wait", `You can send another request in ${remaining}s.`);
        syncInquiryCooldownUI();
        return;
      }

      const selectedPayment = (document.getElementById("inq-payment")?.value || "Free Plan").trim();
      const payload = {
        game: (document.getElementById("inq-game")?.value || "").trim(),
        discord: (document.getElementById("inq-discord")?.value || "").trim(),
        mau: (document.getElementById("inq-mau")?.value || "").trim(),
        ccu: (document.getElementById("inq-ccu")?.value || "").trim(),
        payment: selectedPayment,
        rate: selectedPayment === "Free Plan" ? "" : (document.getElementById("inq-rate")?.value || "").trim(),
        notes: (document.getElementById("inq-notes")?.value || "").trim(),
      };

      const lines = [
        "Hey Bluzor! I'd like to request Community Management:",
        "",
        `Game: ${payload.game}`,
        `Discord: ${payload.discord}`,
        `Monthly Active Users (MAU): ${payload.mau}`,
        `Avg Daily CCU: ${payload.ccu}`,
        `Payment: ${payload.payment}${payload.rate ? ` — ${payload.rate}` : ""}`,
      ];
      if (payload.notes) {
        lines.push(`Details: ${payload.notes}`);
      }
      const message = lines.join("\n");

      const formEl = document.getElementById("contact-inquiry-form");
      const previewWrap = document.getElementById("inq-preview-wrap");
      const previewText = document.getElementById("inq-preview-text");
      const statusBadge = document.getElementById("inq-status-badge");
      const statusTitle = document.getElementById("inq-status-title");

      inquirySending = true;
      syncInquiryCooldownUI();

      try {
        const res = await fetch("/api/contact-request", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));

        if (res.status === 429 && data.retryAfterSec) {
          startInquiryCooldown(data.retryAfterSec);
          showToast("Cooldown Active", `Please wait ${data.retryAfterSec}s before sending again.`);
          return;
        }

        if (!res.ok) {
          if (previewText) previewText.value = message;
          if (previewWrap) {
            previewWrap.classList.remove("hidden", "border-emerald-500/35");
            previewWrap.classList.add("border-amber-500/40");
          }
          if (statusBadge) statusBadge.className = "inline-flex items-center gap-2 font-mono text-xs text-amber-400";
          if (statusTitle) statusTitle.textContent = "Could not auto-send — copy & DM bluzor. on Discord";
          if (formEl) formEl.classList.add("hidden");
          showToast("Send Notice", escapeHtml(data.message || "Please copy the summary and DM bluzor. on Discord."));
          return;
        }

        startInquiryCooldown(data.cooldownSec || Math.ceil(INQUIRY_COOLDOWN_MS / 1000));
        if (previewText) previewText.value = message;
        if (previewWrap) {
          previewWrap.classList.remove("hidden", "border-amber-500/40");
          previewWrap.classList.add("border-emerald-500/35");
        }
        if (statusBadge) statusBadge.className = "inline-flex items-center gap-2 font-mono text-xs text-emerald-400";
        if (statusTitle) statusTitle.textContent = "Request sent to Bluzor on Discord!";
        if (formEl) formEl.classList.add("hidden");
        showToast("Request Sent!", "Your details were delivered to Bluzor on Discord.");
      } catch (_) {
        if (previewText) previewText.value = message;
        if (previewWrap) {
          previewWrap.classList.remove("hidden", "border-emerald-500/35");
          previewWrap.classList.add("border-amber-500/40");
        }
        if (statusBadge) statusBadge.className = "inline-flex items-center gap-2 font-mono text-xs text-amber-400";
        if (statusTitle) statusTitle.textContent = "Connection issue — copy & DM bluzor. on Discord";
        if (formEl) formEl.classList.add("hidden");
        showToast("Network Error", "Please copy the summary and DM bluzor. on Discord.");
      } finally {
        inquirySending = false;
        syncInquiryCooldownUI();
      }
    }

    function copyInquirySummary() {
      const text = document.getElementById("inq-preview-text")?.value || "";
      if (!text) return;
      copyTextToClipboard(
        text,
        () => showToast("Copied Summary", `Ready to paste into a DM to "${DISCORD_HANDLE}".`),
        () => showToast("Copy Manually", "Select the message box to copy it.")
      );
    }

    function editInquiryDetails() {
      const formEl = document.getElementById("contact-inquiry-form");
      const previewWrap = document.getElementById("inq-preview-wrap");
      if (previewWrap) previewWrap.classList.add("hidden");
      if (formEl) formEl.classList.remove("hidden");
      syncInquiryCooldownUI();
      document.getElementById("inq-game")?.focus();
    }

    function showToast(title, message) {
      const container = document.getElementById("toast-container");
      const toast = document.createElement("div");
      toast.className = "pointer-events-auto bg-surface/95 backdrop-blur-md border border-crimson-600/60 rounded-xl px-4 py-3.5 shadow-2xl max-w-xs transform translate-y-4 opacity-0 transition-all duration-300";
      toast.innerHTML = `
        <div class="font-mono text-xs font-bold text-crimson-400">${title}</div>
        <div class="text-xs text-zinc-300 mt-0.5 leading-relaxed">${message}</div>
      `;
      container.appendChild(toast);

      requestAnimationFrame(() => {
        toast.classList.remove("translate-y-4", "opacity-0");
      });

      setTimeout(() => {
        toast.classList.add("translate-y-4", "opacity-0");
        setTimeout(() => toast.remove(), 260);
      }, 3600);
    }

    // -------------------------------------------------------------------------
    // SMOOTH SCROLL REVEALS & INTERACTIVE CARD SPOTLIGHT
    // -------------------------------------------------------------------------
    function revealVisibleElements() {
      const vh = window.innerHeight || document.documentElement.clientHeight || 800;
      document.querySelectorAll(".reveal-up:not(.is-visible)").forEach((el) => {
        const rect = el.getBoundingClientRect();
        // Skip elements that are currently display:none (e.g. hidden in all-games-mode).
        if (rect.width === 0 && rect.height === 0) return;
        if (rect.top <= vh + 60) {
          el.classList.add("is-visible");
        }
      });
    }

    function initScrollReveals() {
      if (typeof IntersectionObserver !== "function" || shouldReduceMotion()) {
        document.querySelectorAll(".reveal-up").forEach((el) => el.classList.add("is-visible"));
        return;
      }

      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.01, rootMargin: "0px 0px 40px 0px" }
      );

      document.querySelectorAll(".reveal-up").forEach((el) => observer.observe(el));

      // Catch elements that were jumped past or unhidden after leaving View All Games.
      revealVisibleElements();
      let revealRaf = false;
      window.addEventListener(
        "scroll",
        () => {
          if (revealRaf) return;
          revealRaf = true;
          requestAnimationFrame(() => {
            revealRaf = false;
            revealVisibleElements();
          });
        },
        { passive: true }
      );
      window.addEventListener("resize", revealVisibleElements, { passive: true });
    }

    function attachCardSpotlightListeners() {
      document.querySelectorAll(".game-card, .ops-card").forEach((card) => {
        card.onmousemove = (e) => {
          const rect = card.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          card.style.setProperty("--mouse-x", `${x}px`);
          card.style.setProperty("--mouse-y", `${y}px`);
        };
      });
    }

    // -------------------------------------------------------------------------
    // SUBTLE CRIMSON AMBIENT GLOW CANVAS
    // -------------------------------------------------------------------------
    function initAmbientCanvas() {
      const canvas = document.getElementById("crimson-ambient-canvas");
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      let width = (canvas.width = window.innerWidth);
      let height = (canvas.height = window.innerHeight);

      window.addEventListener("resize", () => {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;
      });

      const embers = Array.from({ length: 34 }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.8 + 0.5,
        vy: -(Math.random() * 0.28 + 0.08),
        vx: (Math.random() - 0.5) * 0.18,
        alpha: Math.random() * 0.45 + 0.12
      }));

      function draw() {
        ctx.clearRect(0, 0, width, height);
        for (const p of embers) {
          p.y += p.vy;
          p.x += p.vx;
          if (p.y < -10) {
            p.y = height + 10;
            p.x = Math.random() * width;
          }
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(239, 68, 68, ${p.alpha})`;
          ctx.fill();
        }
        requestAnimationFrame(draw);
      }
      draw();
    }

    // -------------------------------------------------------------------------
    // BOOTSTRAP & AUTO-REFRESH LOOP
    // -------------------------------------------------------------------------
    // -------------------------------------------------------------------------
    // BUTTON SOUNDS (hover + click)
    // -------------------------------------------------------------------------
    function initUiSounds() {
      const sources = window.__bluzorSounds || {};
      if (!sources.hover || !sources.click) return;
      const makePool = (src, volume) => {
        const pool = Array.from({ length: 4 }, () => {
          const a = new Audio(src);
          a.preload = "auto";
          a.volume = volume;
          return a;
        });
        let i = 0;
        return () => {
          const a = pool[i];
          i = (i + 1) % pool.length;
          try {
            a.currentTime = 0;
            const p = a.play();
            if (p && p.catch) p.catch(() => {});
          } catch (e) {}
        };
      };
      const playHover = makePool(sources.hover, 0.35);
      const playClick = makePool(sources.click, 0.55);
      const selector = 'a, button, [onclick], [role="button"], select, input[type="checkbox"], input[type="submit"]';
      let lastHovered = null;

      document.addEventListener("mouseover", (e) => {
        const target = e.target.closest && e.target.closest(selector);
        if (!target || target === lastHovered || target.disabled) return;
        lastHovered = target;
        playHover();
      });
      document.addEventListener("mouseout", (e) => {
        const target = e.target.closest && e.target.closest(selector);
        if (target && target === lastHovered && !target.contains(e.relatedTarget)) lastHovered = null;
      });
      document.addEventListener("click", (e) => {
        const target = e.target.closest && e.target.closest(selector);
        if (!target || target.disabled) return;
        if (websiteStyle !== 'normal' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          target.classList.remove('style-click');
          void target.offsetWidth;
          target.classList.add('style-click');
          setTimeout(() => target.classList.remove('style-click'), 550);
        }
        playClick();
      }, true);
    }

    // -------------------------------------------------------------------------
    // BACKGROUND MUSIC (looping, with on/off button)
    // -------------------------------------------------------------------------
    const MUSIC_PREF_KEY = "bluzor_music_enabled";
    let backgroundMusic = null;
    let musicEnabled = true;
    let currentMusicSource = '';

    function styleMusicSource(style) {
      const sounds = window.__bluzorSounds || {};
      return window.__bluzorThemeBuilder?.music() || (sounds.styles || {})[normalizeWebsiteStyle(style)] || sounds.music || '';
    }

    function syncStyleMusic() {
      if (!backgroundMusic) return;
      const src = styleMusicSource(websiteStyle);
      if (!src || currentMusicSource === src) return;
      backgroundMusic.pause();
      currentMusicSource = src;
      backgroundMusic.src = src;
      backgroundMusic.load();
      playBackgroundMusic();
    }

    function syncMusicToggleUI() {
      const btn = document.getElementById("music-toggle");
      const icon = document.getElementById("music-toggle-icon");
      if (!btn || !icon) return;
      const label = musicEnabled ? "Turn background music off" : "Turn background music on";
      btn.title = label;
      btn.setAttribute("aria-label", label);
      btn.setAttribute("aria-pressed", musicEnabled ? "true" : "false");
      icon.className = musicEnabled
        ? "fa-solid fa-volume-high text-sm text-crimson-400"
        : "fa-solid fa-volume-xmark text-sm text-zinc-500";
    }

    function playBackgroundMusic() {
      if (!backgroundMusic || !musicEnabled) return;
      const p = backgroundMusic.play();
      if (p && p.catch) p.catch(() => {});
    }

    function toggleBackgroundMusic() {
      musicEnabled = !musicEnabled;
      try { localStorage.setItem(MUSIC_PREF_KEY, musicEnabled ? "1" : "0"); } catch (e) {}
      if (musicEnabled) playBackgroundMusic();
      else if (backgroundMusic) backgroundMusic.pause();
      syncMusicToggleUI();
    }

    function initBackgroundMusic() {
      const src = styleMusicSource(websiteStyle);
      try { musicEnabled = localStorage.getItem(MUSIC_PREF_KEY) !== "0"; } catch (e) {}
      syncMusicToggleUI();
      if (!src) return;
      backgroundMusic = new Audio(src);
      currentMusicSource = src;
      backgroundMusic.loop = true;
      backgroundMusic.preload = "auto";
      backgroundMusic.volume = 0.25;
      // Browsers block sound until the visitor interacts, so try now and again on first interaction.
      playBackgroundMusic();
      const startOnInteraction = (e) => {
        if (e && e.target && e.target.closest && e.target.closest("#music-toggle")) return;
        playBackgroundMusic();
        if (!backgroundMusic.paused || !musicEnabled) {
          ["pointerdown", "keydown", "touchstart"].forEach((t) => document.removeEventListener(t, startOnInteraction, true));
        }
      };
      ["pointerdown", "keydown", "touchstart"].forEach((t) => document.addEventListener(t, startOnInteraction, true));
    }

    function bootBluzorPortfolio() {
      stripUrlHash();
      window.addEventListener('hashchange', stripUrlHash);
      const search = new URL(location.href).searchParams;
      communitySearch = search.get('communitySearch') || '';
      communityPage = Number(search.get('communityPage')) || 1;
      document.getElementById('community-search').value = communitySearch;
      document.getElementById("year").textContent = new Date().getFullYear();
      window.__bluzorThemeBuilder?.init();
      syncOwnerLockUI();
      initAmbientCanvas();
      initScrollReveals();
      initUiSounds();
      initBackgroundMusic();
      initInquiryCooldown();
      applyWebsiteStyle('normal');
      renderGamesGrid();
      initPathRouting();
      loadPrivateCommunities();
      loadCommunityTotal();

      initAutoRefreshLifecycle();
      loadPortfolioFromCloud().then((changed) => {
        if (changed) {
          renderGamesGrid();
        }
        publishLocalGamesIfNeeded();
        refreshAllTrackedGames(false);
      });
    }

    // Runs right away when the page has already finished loading (React mounts after "load").
    if (document.readyState === "complete") {
      bootBluzorPortfolio();
    } else {
      window.addEventListener("load", bootBluzorPortfolio);
    }

  

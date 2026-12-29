/*
 * Unified AmbientCanvas particle engine for Chaperone.
 * Drives both seasonal backdrops (Winter multi-depth snowflakes) and route-specific
 * ambient fields (404 raining protein SVG silhouettes) from one declarative config.
 * Zero animated backdrop-filter, 60fps safe, respects prefers-reduced-motion.
 */
(() => {
  function parseHexRgb(hex, fallback = [148, 163, 184]) {
    if (Array.isArray(hex) && hex.length >= 3) {
      return [Number(hex[0]) || 0, Number(hex[1]) || 0, Number(hex[2]) || 0];
    }
    const raw = String(hex || "").trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{3}$/.test(raw)) {
      return [
        parseInt(raw[0] + raw[0], 16),
        parseInt(raw[1] + raw[1], 16),
        parseInt(raw[2] + raw[2], 16),
      ];
    }
    if (/^[0-9a-fA-F]{6}$/.test(raw)) {
      return [
        parseInt(raw.slice(0, 2), 16),
        parseInt(raw.slice(2, 4), 16),
        parseInt(raw.slice(4, 6), 16),
      ];
    }
    return fallback.slice(0, 3);
  }

  function prefersReducedMotion() {
    try {
      return Boolean(
        typeof window !== "undefined" &&
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    } catch {
      return false;
    }
  }

  function computeDensity(density, viewportWidth) {
    if (typeof density === "number" && Number.isFinite(density)) {
      return Math.max(0, Math.round(density));
    }
    const cfg = density || {};
    const width = Number(viewportWidth) || 1024;
    if (width <= 640) return Number(cfg.mobile) || 24;
    if (width <= 1100) return Number(cfg.tablet) || 34;
    return Number(cfg.desktop) || 44;
  }

  function resolveThemePalette(config, theme) {
    const isLight = theme === "light";
    const primary = parseHexRgb(
      isLight ? config.lightColor || "#94a3b8" : config.darkColor || "#eef4fa",
      isLight ? [148, 163, 184] : [238, 244, 250]
    );
    const secondary = parseHexRgb(
      isLight
        ? config.lightSecondaryColor || config.lightColor || "#64748b"
        : config.darkSecondaryColor || config.darkColor || "#cbd5e1",
      primary
    );
    const alphaRange = isLight
      ? Array.isArray(config.lightAlpha)
        ? config.lightAlpha
        : [0.42, 0.82]
      : Array.isArray(config.darkAlpha)
        ? config.darkAlpha
        : [0.2, 0.52];
    return {
      primary,
      secondary,
      minAlpha: Number(alphaRange[0]) || 0.2,
      maxAlpha: Number(alphaRange[1]) || 0.6,
    };
  }

  function pickSpriteIndex(sprites, randValue = Math.random()) {
    if (!Array.isArray(sprites) || !sprites.length) return 0;
    let total = 0;
    for (let i = 0; i < sprites.length; i++) {
      total += Number(sprites[i]?.weight) > 0 ? Number(sprites[i].weight) : 1;
    }
    let threshold = randValue * total;
    for (let i = 0; i < sprites.length; i++) {
      threshold -= Number(sprites[i]?.weight) > 0 ? Number(sprites[i].weight) : 1;
      if (threshold <= 0) return i;
    }
    return sprites.length - 1;
  }

  function buildSvgImageCache(sprites) {
    const cache = new Map();
    if (typeof Image === "undefined" || !Array.isArray(sprites)) return cache;

    function getStamp(spriteIdx, hexColor) {
      const sprite = sprites[spriteIdx];
      if (!sprite || sprite.type !== "svg" || !sprite.svg) return null;
      const key = `${spriteIdx}::${hexColor}`;
      if (cache.has(key)) return cache.get(key);
      const tinted = String(sprite.svg).replace(/currentColor/g, hexColor);
      const img = new Image();
      img.decoding = "async";
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(tinted)}`;
      const entry = { img, loaded: false };
      img.onload = () => {
        entry.loaded = true;
      };
      cache.set(key, entry);
      return entry;
    }

    return { getStamp };
  }

  function rgbToHex(rgb) {
    return (
      "#" +
      rgb
        .slice(0, 3)
        .map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0"))
        .join("")
    );
  }

  function drawVectorSprite(ctx, sprite, size, rgba, rgb, alpha) {
    const type = sprite?.type || "dot";
    if (type === "puff") {
      const r = size * 0.78;
      if (typeof ctx.createRadialGradient === "function" && Array.isArray(rgb) && typeof alpha === "number") {
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        grad.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(alpha * 0.42).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = rgba;
      }
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (type === "dot") {
      ctx.fillStyle = rgba;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.5, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (type === "star4") {
      const r = size * 0.62;
      const inner = r * 0.24;
      ctx.fillStyle = rgba;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(inner, -inner);
      ctx.lineTo(r, 0);
      ctx.lineTo(inner, inner);
      ctx.lineTo(0, r);
      ctx.lineTo(-inner, inner);
      ctx.lineTo(-r, 0);
      ctx.lineTo(-inner, -inner);
      ctx.closePath();
      ctx.fill();
      return;
    }
    if (type === "crystal6") {
      const r = size * 0.68;
      ctx.strokeStyle = rgba;
      ctx.lineWidth = Math.max(0.85, size * 0.16);
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let arm = 0; arm < 3; arm++) {
        const angle = (arm * Math.PI) / 3;
        const dx = Math.cos(angle) * r;
        const dy = Math.sin(angle) * r;
        ctx.moveTo(-dx, -dy);
        ctx.lineTo(dx, dy);
      }
      ctx.stroke();
      return;
    }
    // Fallback dot
    ctx.fillStyle = rgba;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  function mount(initialConfig = {}, options = {}) {
    if (typeof document === "undefined" || typeof window === "undefined") {
      return null;
    }

    let config = initialConfig || null;
    const container = options.container || document.body;
    const canvasId = (config && config.id) || options.id || "gsi-ambient-canvas";
    const className = (config && config.className) || options.className || "gsi-ambient-canvas";
    const testId = (config && config.testId) || options.testId || "ambient-canvas";

    let canvas = document.getElementById(canvasId);
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.id = canvasId;
      canvas.className = className;
      canvas.setAttribute("aria-hidden", "true");
      canvas.setAttribute("data-testid", testId);
      if (options.placement === "append") {
        container.append(canvas);
      } else {
        container.prepend(canvas);
      }
    } else {
      canvas.className = className;
    }

    const ctx = canvas.getContext("2d");
    let width = 0;
    let height = 0;
    let particles = [];
    let rafId = 0;
    let lastRender = 0;
    let elapsed = 0;
    let enabled = options.enabled !== undefined ? Boolean(options.enabled) : !prefersReducedMotion();
    let svgCache = buildSvgImageCache(config?.sprites || []);

    function seedParticles(count) {
      const list = [];
      if (!config || !count) return list;
      const sprites = Array.isArray(config.sprites) && config.sprites.length ? config.sprites : [{ type: "dot" }];
      const minVy = Number(config.velocity?.min) || 14;
      const maxVy = Number(config.velocity?.max) || 30;
      const baseWind = Number(config.wind?.base) || 0;
      const swayAmp = Number(config.wind?.sway) || 8;
      const minSize = Number(config.sizeRange?.[0]) || 2;
      const maxSize = Number(config.sizeRange?.[1]) || 5.5;
      const minSpin = Number(config.spin?.min) || -0.35;
      const maxSpin = Number(config.spin?.max) || 0.35;
      const useDepth = config.depthLayers !== false;

      for (let i = 0; i < count; i++) {
        const depth = useDepth ? 0.48 + Math.random() * 0.52 : 1;
        const size = (minSize + Math.random() * Math.max(0.2, maxSize - minSize)) * (useDepth ? 0.65 + depth * 0.45 : 1);
        list.push({
          x: Math.random() * Math.max(width, 320),
          y: Math.random() * Math.max(height, 480),
          size,
          depth,
          vy: (minVy + Math.random() * Math.max(1, maxVy - minVy)) * (useDepth ? 0.6 + depth * 0.55 : 1),
          vx: baseWind + (Math.random() - 0.5) * 6,
          phase: Math.random() * Math.PI * 2,
          sway: swayAmp * (0.55 + Math.random() * 0.75),
          rotation: Math.random() * Math.PI * 2,
          vRot: minSpin + Math.random() * (maxSpin - minSpin),
          alphaFrac: Math.random(),
          spriteIndex: pickSpriteIndex(sprites),
          useSecondary: i % 3 === 0,
        });
      }
      return list;
    }

    function resize() {
      if (!canvas || !ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth || 390;
      height = window.innerHeight || 844;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      if (typeof ctx.setTransform === "function") {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      const targetCount = config ? computeDensity(config.density, width) : 0;
      if (particles.length !== targetCount) {
        particles = seedParticles(targetCount);
      }
    }

    function clear() {
      if (ctx && width && height) {
        ctx.clearRect(0, 0, width, height);
      }
    }

    function stop() {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastRender = 0;
    }

    function renderFrame(dt) {
      if (!ctx || !config) return;
      elapsed += dt;
      const theme = document.documentElement?.dataset?.gsiTheme === "light" ? "light" : "dark";
      const palette = resolveThemePalette(config, theme);
      const sprites = Array.isArray(config.sprites) && config.sprites.length ? config.sprites : [{ type: "dot" }];
      const primaryHex = rgbToHex(palette.primary);
      const secondaryHex = rgbToHex(palette.secondary);
      const gustAmp = Number(config.wind?.gustAmp) || 0;
      const gustPeriod = Number(config.wind?.gustPeriod) > 0 ? Number(config.wind.gustPeriod) : 9;
      const gustWave = gustAmp > 0 ? Math.sin((elapsed * Math.PI * 2) / gustPeriod) * gustAmp : 0;

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.phase += dt * 0.72;
        p.y += p.vy * dt;
        p.x += (p.vx + gustWave * (0.4 + p.depth * 0.6) + Math.sin(p.phase) * p.sway) * dt;
        p.rotation += p.vRot * dt;

        const pad = Math.max(16, p.size * 1.4);
        if (p.y > height + pad) {
          p.y = -pad;
          p.x = Math.random() * width;
        }
        if (p.x > width + pad) p.x = -pad;
        else if (p.x < -pad) p.x = width + pad;

        const rgb = p.useSecondary ? palette.secondary : palette.primary;
        const depthScale = config.depthLayers !== false ? 0.55 + p.depth * 0.45 : 1;
        const alpha = Math.min(
          1,
          (palette.minAlpha + p.alphaFrac * (palette.maxAlpha - palette.minAlpha)) * depthScale
        );
        const sprite = sprites[p.spriteIndex] || sprites[0];

        if (typeof ctx.save === "function") ctx.save();
        if (typeof ctx.translate === "function") ctx.translate(p.x, p.y);
        if (typeof ctx.rotate === "function" && p.rotation) ctx.rotate(p.rotation);

        if (sprite && sprite.type === "svg") {
          const hex = p.useSecondary ? secondaryHex : primaryHex;
          const stamp = svgCache.getStamp(p.spriteIndex, hex);
          if (stamp && stamp.loaded) {
            ctx.globalAlpha = alpha;
            ctx.drawImage(stamp.img, -p.size / 2, -p.size / 2, p.size, p.size);
            ctx.globalAlpha = 1;
          }
        } else {
          const rgba = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(3)})`;
          drawVectorSprite(ctx, sprite, p.size, rgba, rgb, alpha);
        }

        if (typeof ctx.restore === "function") ctx.restore();
      }
    }

    function tick(now) {
      if (!enabled || !config || document.hidden || !ctx) {
        stop();
        return;
      }
      const targetFps = Number(config.targetFps) > 0 ? Number(config.targetFps) : 0;
      if (lastRender && targetFps && now - lastRender < 1000 / targetFps) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      const dt = lastRender ? Math.min(0.08, Math.max(0, (now - lastRender) / 1000)) : 0.016;
      lastRender = now;
      renderFrame(dt);
      rafId = window.requestAnimationFrame(tick);
    }

    function start() {
      if (!enabled || !config || document.hidden) return;
      resize();
      // Paint one frame immediately so first paint and disabled-animation captures show particles cleanly.
      renderFrame(0.016);
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    function setEnabled(next) {
      enabled = Boolean(next);
      canvas.dataset.ambientState = enabled && config ? "active" : "paused";
      if (enabled && config) {
        start();
      } else {
        stop();
        clear();
      }
    }

    function updateConfig(nextConfig) {
      config = nextConfig || null;
      svgCache = buildSvgImageCache(config?.sprites || []);
      particles = [];
      if (!config) {
        stop();
        clear();
        canvas.dataset.ambientState = "idle";
        return;
      }
      resize();
      if (enabled) start();
    }

    function onResize() {
      if (config) resize();
    }

    function onVisibility() {
      if (document.hidden) {
        stop();
      } else if (enabled && config && !rafId) {
        start();
      }
    }

    function onThemeChange() {
      if (enabled && config) {
        renderFrame(0);
      }
    }

    window.addEventListener("resize", onResize, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("gsi-theme-change", onThemeChange);

    if (enabled && config) {
      start();
    } else {
      canvas.dataset.ambientState = "paused";
    }

    function destroy() {
      stop();
      clear();
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("gsi-theme-change", onThemeChange);
      if (canvas && canvas.parentNode) {
        canvas.parentNode.removeChild(canvas);
      }
    }

    return {
      canvas,
      start,
      stop,
      setEnabled,
      updateConfig,
      isEnabled: () => enabled,
      destroy,
    };
  }

  const api = Object.freeze({
    parseHexRgb,
    prefersReducedMotion,
    computeDensity,
    resolveThemePalette,
    pickSpriteIndex,
    mount,
  });

  if (typeof window !== "undefined") {
    window.GSIAmbientCanvas = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();

/* CMXR renderer registry + shared renderer lifecycle. */
(function () {
	'use strict';

	var Core = window.CMXRCore;
	if (!Core) return;

	var factories = {};
	var scheduledFrames = [];
	var schedulerRaf = 0;
	var rendererId = 0;
	var raf = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : null;
	var caf = window.cancelAnimationFrame ? window.cancelAnimationFrame.bind(window) : null;
	var nowTime = window.performance && window.performance.now ? window.performance.now.bind(window.performance) : Date.now;

	// Cached viewport size. Reading window.innerWidth/innerHeight inside the render loop
	// forces a style/layout flush whenever the document is dirty; these only change on
	// resize, so read them there instead. One module-level listener serves every renderer.
	var viewportW = window.innerWidth || 0;
	var viewportH = window.innerHeight || 0;
	function refreshViewport() {
		viewportW = window.innerWidth || 0;
		viewportH = window.innerHeight || 0;
	}
	window.addEventListener('resize', refreshViewport, { passive: true });
	window.addEventListener('orientationchange', refreshViewport, { passive: true });

	function report(options, message, error) {
		if (!options || !options.debug) return;
		if (window.CMXRDebug && typeof window.CMXRDebug.log === 'function') {
			window.CMXRDebug.log('[CMXR renderer] ' + message, error || {});
		} else if (window.console && console.warn) {
			console.warn('[CMXR] ' + message, error || '');
		}
	}

	function schedulerTick(now) {
		schedulerRaf = 0;
		for (var i = 0; i < scheduledFrames.length;) {
			var frame = scheduledFrames[i];
			try { frame(now); } catch (e) { schedulerRemove(frame); }
			if (scheduledFrames[i] === frame) i++;
		}
		if (scheduledFrames.length && !schedulerRaf && raf) schedulerRaf = raf(schedulerTick);
	}

	function schedulerAdd(frame) {
		if (!raf) return false;
		if (scheduledFrames.indexOf(frame) === -1) scheduledFrames.push(frame);
		if (!schedulerRaf) schedulerRaf = raf(schedulerTick);
		return true;
	}

	function schedulerRemove(frame) {
		var index = scheduledFrames.indexOf(frame);
		if (index !== -1) scheduledFrames.splice(index, 1);
		if (!scheduledFrames.length && schedulerRaf) {
			if (caf) caf(schedulerRaf);
			schedulerRaf = 0;
		}
	}

	function register(effectType, factory) {
		if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(effectType) || typeof factory !== 'function' || factories[effectType]) {
			return false;
		}
		factories[effectType] = factory;
		return true;
	}

	function create(effectType, surface, config, options) {
		var factory = factories[effectType];
		if (!factory) throw new Error('Unknown CMXR renderer: ' + effectType);
		return factory(surface, config, options || {});
	}

	function createHost(surface, effect, options) {
		var externalCanvas = !!options.canvas;
		var canvas = options.canvas || document.createElement('canvas');
		var ctx = canvas.getContext('2d', { alpha: true });
		if (!ctx) throw new Error('Canvas 2D context unavailable.');
		var environment = options.environment || 'frontend';
		var state = {
			w: 0,
			h: 0,
			dpr: 1,
			running: false,
			visible: true,
			destroyed: false,
			lastTime: 0,
			lastPaint: 0,
			lastTick: 0,
			tickDelta: 0,
			overBudget: 0,
			underBudget: 0,
			renderErrors: 0,
			frameRate: 60,
			quality: 1,
			averageWork: 0,
			contextLost: false,
			allocationFailed: false,
		};
		var io = null;
		var ro = null;
		var resizeRaf = 0;
		var owner = 'cmxr-renderer-' + (++rendererId);
		var media = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
		var reducedOverride = null;

		if (!externalCanvas) {
			canvas.className = 'cmxr-canvas';
			canvas.setAttribute('aria-hidden', 'true');
			surface.insertBefore(canvas, surface.firstChild);
		} else {
			canvas.setAttribute('aria-hidden', 'true');
		}
		surface.classList.add('cmxr-ready');

		function isReduced() {
			return reducedOverride === null ? !!(media && media.matches) : !!reducedOverride;
		}

		function effectiveDpr(w, h) {
			var effectCap = effect.dprCap ? effect.dprCap() : Infinity;
			var globalCap = options.dprCap || 1.75;
			var pixelCap = Math.sqrt(4000000 / Math.max(1, w * h));
			return Math.max(0.1, Math.min(window.devicePixelRatio || 1, globalCap, effectCap, pixelCap) * state.quality);
		}

		function applyResize() {
			if (state.destroyed || state.contextLost) return;
			var recoveringAllocation = state.allocationFailed;
			resizeRaf = 0;
			var rect = surface.getBoundingClientRect();
			var rawW = rect.width || surface.clientWidth || surface.offsetWidth || 0;
			var rawH = rect.height || surface.clientHeight || surface.offsetHeight || 0;
			var computed = window.getComputedStyle ? window.getComputedStyle(surface) : null;
			var minW = computed ? parseInt(computed.minWidth, 10) || 0 : 0;
			var minH = computed ? parseInt(computed.minHeight, 10) || 0 : 0;
			var minimum = effect.minimumSize ? effect.minimumSize() : 0;
			var nextW = Math.max(rawW, minW, minimum) || 300;
			var nextH = Math.max(rawH, minH, minimum) || 200;
			var nextDpr = effectiveDpr(nextW, nextH);
			var backingW = Math.max(1, Math.round(nextW * nextDpr));
			var backingH = Math.max(1, Math.round(nextH * nextDpr));
			var sizeChanged = nextW !== state.w || nextH !== state.h;
			var allocationChanged = canvas.width !== backingW || canvas.height !== backingH;
			state.w = nextW;
			state.h = nextH;
			state.dpr = nextDpr;
			if (allocationChanged) {
				try {
					canvas.width = backingW;
					canvas.height = backingH;
				} catch (e) {
					state.quality = 0.65;
					state.dpr = effectiveDpr(nextW, nextH);
					try {
						canvas.width = Math.max(1, Math.round(nextW * state.dpr));
						canvas.height = Math.max(1, Math.round(nextH * state.dpr));
						report(options, 'canvas allocation reduced', e);
					} catch (fallbackError) {
						state.allocationFailed = true;
						pause();
						report(options, 'canvas allocation failed', fallbackError);
						return;
					}
				}
			}
			state.allocationFailed = false;
			if (externalCanvas) {
				canvas.style.width = '100%';
				canvas.style.height = '100%';
			}
			if ((sizeChanged || allocationChanged) && effect.resize) effect.resize(state.w, state.h, state.dpr);
			// Skip when the rAF loop is already running — it will paint this frame anyway,
			// and drawing here would render the same frame twice.
			if (!state.running) drawOnce();
			if (recoveringAllocation && !isReduced() && state.visible) resume();
		}

		function resize(immediate) {
			if (state.destroyed) return;
			if (resizeRaf && caf) caf(resizeRaf);
			resizeRaf = 0;
			if (immediate || !raf) applyResize();
			else resizeRaf = raf(applyResize);
		}

		function setQuality(frameRate, quality) {
			if (state.frameRate === frameRate && state.quality === quality) return;
			state.frameRate = frameRate;
			state.quality = quality;
			state.overBudget = 0;
			state.underBudget = 0;
			Core.releaseSprites(owner);
			resize(false);
		}

		function adapt(work) {
			state.averageWork = state.averageWork ? state.averageWork * 0.9 + work * 0.1 : work;
			var over = (state.frameRate === 60 && state.averageWork > 12) || (state.frameRate === 45 && state.averageWork > 15);
			var under = state.averageWork < (state.frameRate === 30 ? 8 : 7);
			state.overBudget = over ? (state.overBudget || 0) + 1 : 0;
			state.underBudget = under ? (state.underBudget || 0) + 1 : 0;
			if (state.overBudget >= 45) {
				if (state.frameRate === 60) setQuality(45, 0.8);
				else if (state.frameRate === 45) setQuality(30, 0.65);
			} else if (state.underBudget >= 240) {
				if (state.frameRate === 30) setQuality(45, 0.8);
				else if (state.frameRate === 45) setQuality(60, 1);
			}
		}

		function frame(now) {
			if (!state.running || state.destroyed) return;
			var interval = 1000 / state.frameRate;
			// Track how far apart rAF ticks actually are, so the throttle can decide
			// whether *this* tick or the next one lands closer to the target interval.
			if (state.lastTick) {
				var tick = now - state.lastTick;
				if (tick > 0 && tick < 100) {
					state.tickDelta = state.tickDelta ? state.tickDelta * 0.8 + tick * 0.2 : tick;
				}
			}
			state.lastTick = now;
			if (state.lastPaint) {
				// Tolerance of half a tick. A fixed `interval - 1` made displays whose
				// refresh doesn't divide the interval quantize *down* to the next tick
				// boundary — 144Hz rendered at 48fps and 90Hz at 45fps while asking for 60.
				var tolerance = Math.min((state.tickDelta || 0) / 2, interval / 2);
				if (now - state.lastPaint < interval - tolerance) return;
				// Advance by whole intervals rather than snapping to `now`, so the error
				// doesn't accumulate; resync after a long stall (tab hidden, jank).
				state.lastPaint += interval;
				if (now - state.lastPaint > interval) state.lastPaint = now;
			} else {
				state.lastPaint = now;
			}
			var delta = Math.min(80, Math.max(0, now - (state.lastTime || now)));
			state.lastTime = now;
			var started = nowTime();
			try {
				effect.render(now, delta, isReduced());
				adapt(nowTime() - started);
				state.renderErrors = 0;
			} catch (e) {
				// A single bad frame (a mistimed event, a transient context failure) must
				// not kill the animation for the life of the page — only give up if it
				// keeps failing.
				state.renderErrors = (state.renderErrors || 0) + 1;
				if (state.renderErrors >= 10) {
					pause();
					report(options, 'renderer stopped after repeated exceptions', e);
				} else {
					report(options, 'renderer frame failed', e);
				}
				return;
			}
			if (isReduced()) {
				state.running = false;
				schedulerRemove(frame);
				return;
			}
		}

		function resume() {
			if (state.destroyed || state.running || !state.visible || state.contextLost || state.allocationFailed) return;
			if (!schedulerAdd(frame)) {
				drawOnce();
				return;
			}
			state.running = true;
			state.lastTime = 0;
			state.lastTick = 0;
			state.lastPaint = 0;
		}

		function pause() {
			state.running = false;
			schedulerRemove(frame);
		}

		function drawOnce() {
			if (state.destroyed || !state.w || !state.h) return;
			if (state.contextLost || state.allocationFailed) return;
			try { effect.render(nowTime(), 0, isReduced()); }
			catch (e) { report(options, 'static render failed', e); }
		}

		function onReducedChange() {
			pause();
			if (isReduced()) drawOnce();
			else resume();
		}

		function onVisibility() {
			if (document.hidden) pause();
			else if (state.visible) resume();
		}

		function onPageHide() { pause(); }
		function onPageShow() { if (!document.hidden && state.visible && !isReduced()) resume(); else drawOnce(); }
		function onContextLost(event) {
			state.contextLost = true;
			pause();
			if (event && event.preventDefault) event.preventDefault();
			report(options, 'canvas context lost');
		}
		function onContextRestored() {
			state.contextLost = false;
			resize(true);
			if (!isReduced() && state.visible) resume();
		}

		var hostApi = {
			context: ctx,
			state: state,
			resume: resume,
			isReduced: isReduced,
			owner: owner,
		};
		try {
			effect.init(hostApi);
		} catch (initError) {
			// The canvas was appended and 'cmxr-ready' set before init ran. Undo both so a
			// caller that retries can't stack a second canvas onto the same surface.
			if (!externalCanvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
			surface.classList.remove('cmxr-ready');
			state.destroyed = true;
			throw initError;
		}

		if (environment === 'frontend' && 'IntersectionObserver' in window) {
			io = new IntersectionObserver(function (entries) {
				state.visible = !!(entries[0] && entries[0].isIntersecting);
				if (state.visible) resume();
				else pause();
			}, { threshold: options.ioThreshold === undefined || options.ioThreshold === null ? 0.01 : options.ioThreshold });
			io.observe(surface);
		}
		// vw/vh orbs are keyed to the browser viewport, which can change without the
		// surface box changing — so watch window resize on the frontend regardless of
		// ResizeObserver support. onWindowResize is also the no-RO surface fallback.
		function onWindowResize() { resize(false); }
		if ('ResizeObserver' in window) {
			ro = new ResizeObserver(function () { resize(false); });
			ro.observe(surface);
			if (environment === 'frontend') window.addEventListener('resize', onWindowResize, { passive: true });
		} else {
			window.addEventListener('resize', onWindowResize, { passive: true });
		}
		if (media) {
			if (media.addEventListener) media.addEventListener('change', onReducedChange);
			else if (media.addListener) media.addListener(onReducedChange);
		}
		document.addEventListener('visibilitychange', onVisibility);
		window.addEventListener('pagehide', onPageHide);
		window.addEventListener('pageshow', onPageShow);
		canvas.addEventListener('contextlost', onContextLost);
		canvas.addEventListener('contextrestored', onContextRestored);

		resize(true);
		if (!isReduced()) resume();

		return {
			resize: function () { resize(true); },
			pause: pause,
			resume: resume,
			previewPatch: function (settings) {
				var invalidation = effect.previewPatch ? effect.previewPatch(settings) : null;
				if (invalidation && invalidation.resize) resize(true);
				// Only paint directly when paused/reduced; otherwise the running loop covers it
				// (this fires on every slider input, ~60x/s while dragging).
				else if (!state.running) drawOnce();
			},
			setReducedMotion: function (enabled) {
				reducedOverride = enabled === null ? null : !!enabled;
				onReducedChange();
			},
			destroy: function () {
				if (state.destroyed) return;
				state.destroyed = true;
				pause();
				if (resizeRaf && caf) caf(resizeRaf);
				if (io) io.disconnect();
				if (ro) ro.disconnect();
				window.removeEventListener('resize', onWindowResize);
				document.removeEventListener('visibilitychange', onVisibility);
				window.removeEventListener('pagehide', onPageHide);
				window.removeEventListener('pageshow', onPageShow);
				canvas.removeEventListener('contextlost', onContextLost);
				canvas.removeEventListener('contextrestored', onContextRestored);
				if (media) {
					if (media.removeEventListener) media.removeEventListener('change', onReducedChange);
					else if (media.removeListener) media.removeListener(onReducedChange);
				}
				effect.destroy();
				Core.releaseSprites(owner);
				if (!externalCanvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
				surface.classList.remove('cmxr-ready');
			},
		};
	}

	function layeredShapesFactory(surface, config, options) {
		var pointer;
		var time = 0;
		// cfg is swapped by previewPatch so the configurator can adopt a fresh
		// config object (e.g. after save) without stranding this renderer.
		var cfg = config;
		// Preview surfaces (configurator, dashboard modal) simulate the viewport
		// with their own frame so vw/vh is WYSIWYG; only the frontend uses the
		// real browser viewport.
		var isPreview = options.environment && options.environment !== 'frontend';

		function seedSignature() {
			var orbs = cfg.orbs || [];
			var signature = '';
			for (var i = 0; i < orbs.length; i++) signature += '|' + (orbs[i].id || orbs[i].color || i);
			return signature;
		}
		function reseed() {
			var orbs = cfg.orbs || [];
			orbSeeds.length = orbs.length;
			for (var i = 0; i < orbs.length; i++) orbSeeds[i] = Core.hashSeed(orbs[i].id || orbs[i].color);
			seedKey = seedSignature();
		}
		var orbSeeds = [];
		var seedKey = '';
		var drawOptions = { owner: '', quality: 1 };
		reseed();
		var host;

		var effect = {
			init: function (hostApi) {
				host = hostApi;
				drawOptions.owner = host.owner;
				pointer = Core.createPointerTracker(surface, host.resume, {
					debug: !!options.debug,
					scope: options.environment || 'frontend',
					label: cfg.animation_id || 'layered-shapes',
				});
			},
			render: function (now, delta) {
				var state = host.state;
				var ctx = host.context;
				var speed = (cfg.global && cfg.global.speed) || 1;
				time += delta * 0.001 * speed * (1 + pointer.hover * 0.35);
				pointer.update(delta);
				ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
				ctx.clearRect(0, 0, state.w, state.h);

				// Viewport basis for vw/vh: the preview frame stands in for the
				// viewport in the configurator (WYSIWYG); the real window elsewhere.
				var vpW = isPreview ? state.w : viewportW;
				var vpH = isPreview ? state.h : viewportH;

				var global = cfg.global || {};
				var interact = global.interactivity || {};
				var enabled = interact.enabled !== false && interact.mode !== 'none';
				if ('filter' in ctx) ctx.filter = 'none';
				ctx.globalCompositeOperation = Core.blendOp(ctx, global.blend_mode || 'normal');
				drawOptions.quality = state.quality;
				var orbs = cfg.orbs || [];
				for (var i = orbs.length - 1; i >= 0; i--) {
					var orb = orbs[i];
					var seed = orbSeeds[i] || 0;
					var scale = Core.computeOrbScale(orb, time);
					var pos = Core.computeOrbPos(
						orb,
						seed,
						time,
						state.w,
						state.h,
						global.safe_margin || 0,
						pointer.mx,
						pointer.my,
						pointer.hover,
						enabled ? interact.mode : 'none',
						interact.strength === undefined || interact.strength === null ? 0.5 : interact.strength,
						interact.radius || 30,
						vpW,
						vpH,
						global.anchor
					);
					Core.drawOrb(ctx, orb, pos, scale, time, seed, drawOptions);
				}
				ctx.globalCompositeOperation = 'source-over';
			},
			previewPatch: function (next) {
				if (next) cfg = next;
				if (seedSignature() !== seedKey) reseed();
			},
			destroy: function () {
				if (pointer) pointer.dispose();
			},
			minimumSize: function () { return 0; },
			dprCap: function () { return options.dprCap || 1.75; },
		};
		return createHost(surface, effect, options);
	}

	function proceduralOrbsFactory(surface, sourceConfig, options) {
		// Only `settings` is ever read from the source config here, and the full clone went
		// stale as soon as previewPatch replaced settings. Clone just what we use.
		var settings = sourceConfig && sourceConfig.settings
			? JSON.parse(JSON.stringify(sourceConfig.settings))
			: {};
		var interactive = !!settings.physics;
		var configuredSeed = settings.seed;
		var seed = settings.seed === null || settings.seed === undefined
			? String(Math.random()) + ':' + String(Date.now())
			: String(settings.seed);
		var random = Core.createPRNG(seed);
		var noise = new Core.SimplexNoise(seed + ':noise');
		var orbs = [];
		var rings = [];
		var burst = null;
		var input = null;
		var host = null;
		var width = 0;
		var height = 0;
		var structureKey = '';
		var spriteOptions = { owner: '', quality: 1, id: '' };

		function rand(min, max) {
			return random() * (max - min) + min;
		}

		function map(value, inMin, inMax, outMin, outMax) {
			return ((value - inMin) / (inMax - inMin)) * (outMax - outMin) + outMin;
		}

		function key() {
			return Core.responsiveKey(width, settings.breakpoints);
		}

		function basisValue(name) {
			if (name === 'width') return width;
			if (name === 'height') return height;
			return Math.min(width, height);
		}

		function palette() {
			var p = settings.palette || {};
			if (p.mode === 'fixed' && p.fixed_colors && p.fixed_colors.length) return p.fixed_colors.slice();
			var hueMin = p.hue_min === undefined ? 0 : p.hue_min;
			var hueMax = p.hue_max === undefined ? 360 : p.hue_max;
			var base = Math.floor(rand(hueMin, hueMax));
			return (p.hue_offsets || [0, 30, 60]).map(function (offset) {
				var saturation = p.saturation === undefined ? 95 : p.saturation;
				var lightness = p.lightness === undefined ? 50 : p.lightness;
				return 'hsl(' + (base + offset) + ', ' + saturation + '%, ' + lightness + '%)';
			});
		}

		function boundsFor(mode) {
			if (interactive) {
				var padding = settings.bounds && settings.bounds.padding !== undefined ? settings.bounds.padding : 60;
				return { minX: padding, maxX: width - padding, minY: padding, maxY: height - padding };
			}
			// Fall back rather than throw: a legacy or hand-edited template definition that
			// lacks this breakpoint would otherwise fail inside the render loop.
			var b = (settings.bounds && settings.bounds[mode]) || {
				distance_basis: 'min', distance_divisor: 2, origin_x: 0.5, origin_y: 0.5,
			};
			var distance = basisValue(b.distance_basis) / b.distance_divisor;
			var originX = width * b.origin_x;
			var originY = height * b.origin_y;
			return { minX: originX - distance, maxX: originX + distance, minY: originY - distance, maxY: originY + distance };
		}

		function radiusFor(mode) {
			var r = settings.radius[mode];
			var basis = basisValue(r[2]);
			return { min: basis * r[0], max: basis * r[1] };
		}

		function createOrbs() {
			if (host) Core.releaseSprites(host.owner);
			random = Core.createPRNG(seed + ':' + width + 'x' + height);
			noise = new Core.SimplexNoise(seed + ':noise');
			orbs = [];
			var mode = key();
			var bounds = boundsFor(mode);
			var radius = radiusFor(mode);
			var colors = palette();
			var count = Math.min(20, Math.max(1, settings.counts[mode]));
			for (var i = 0; i < count; i++) {
				orbs.push({
					id: 'procedural-' + i,
					x: rand(bounds.minX, bounds.maxX),
					y: rand(bounds.minY, bounds.maxY),
					vx: 0,
					vy: 0,
					radius: rand(radius.min, radius.max),
					scale: 1,
					color: colors[Math.floor(rand(0, colors.length))],
					xOff: rand(0, 1000),
					yOff: rand(0, 1000),
					bounds: bounds,
				});
			}
			structureKey = structuralSignature();
		}

		function structuralSignature() {
			return JSON.stringify([
				settings.seed, settings.counts, settings.breakpoints, settings.radius,
				settings.bounds, settings.palette, interactive, width, height
			]);
		}

		function trigger(x, y, now) {
			if (!interactive || host.isReduced()) return;
			if (input && input.pointerType === 'touch' && settings.touch && !settings.touch.enabled) return;
			if (settings.burst && settings.burst.enabled) burst = { x: x, y: y, createdAt: now };
			if (settings.ripple && settings.ripple.enabled) {
				rings.push({ x: x, y: y, createdAt: now });
				if (rings.length > 16) rings.shift();
			}
		}

		function updateOrb(orb, now, step, reduced) {
			if (reduced) return;
			var nx = noise.noise2D(orb.xOff, orb.xOff);
			var ny = noise.noise2D(orb.yOff, orb.yOff);
			var sn = noise.noise2D(orb.xOff, orb.yOff);
			orb.scale = map(sn, -1, 1, settings.scale.min, settings.scale.max);
			orb.xOff += settings.simplex_increment * step;
			orb.yOff += settings.simplex_increment * step;

			if (!interactive) {
				orb.x = map(nx, -1, 1, orb.bounds.minX, orb.bounds.maxX);
				orb.y = map(ny, -1, 1, orb.bounds.minY, orb.bounds.maxY);
				return;
			}

			var physics = settings.physics;
			orb.vx += nx * physics.wander_force * step;
			orb.vy += ny * physics.wander_force * step;

			if (input && input.active && !(input.pointerType === 'touch' && settings.touch && !settings.touch.enabled)) {
				var dx = input.x - orb.x;
				var dy = input.y - orb.y;
				var dist = Math.sqrt(dx * dx + dy * dy) || 1;
				var pull = Math.min(dist, physics.attraction_radius) / physics.attraction_radius;
				var attraction = physics.attraction * pull * step;
				orb.vx += (dx / dist) * attraction;
				orb.vy += (dy / dist) * attraction;
			}

			if (burst) {
				var burstSettings = settings.burst;
				var age = Math.max(0, (now - burst.createdAt) / burstSettings.duration_ms);
				if (age >= 1) {
					burst = null;
				} else {
					var bx = orb.x - burst.x;
					var by = orb.y - burst.y;
					var bd = Math.sqrt(bx * bx + by * by) || 1;
					var force = (1 - age) * burstSettings.force * step;
					orb.vx += (bx / bd) * force;
					orb.vy += (by / bd) * force;
				}
			}

			var damping = Math.pow(physics.damping, step);
			orb.vx *= damping;
			orb.vy *= damping;
			orb.x += orb.vx * step;
			orb.y += orb.vy * step;

			var margin = physics.boundary_margin;
			var spring = physics.boundary_spring * step;
			if (orb.x < orb.bounds.minX - margin) orb.vx += spring;
			if (orb.x > orb.bounds.maxX + margin) orb.vx -= spring;
			if (orb.y < orb.bounds.minY - margin) orb.vy += spring;
			if (orb.y > orb.bounds.maxY + margin) orb.vy -= spring;
		}

		function drawProceduralOrb(ctx, orb, blur) {
			spriteOptions.id = orb.id;
			Core.drawSoftOrb(ctx, orb.x, orb.y, orb.radius, orb.color, blur, settings.alpha, orb.scale, spriteOptions);
		}

		var effect = {
			init: function (hostApi) {
				host = hostApi;
				spriteOptions.owner = host.owner;
				if (interactive) input = Core.createLocalInputTracker(surface, host.resume, trigger);
			},
			resize: function (w, h) {
				var changed = width !== w || height !== h;
				width = w;
				height = h;
				if (changed || !orbs.length) {
					createOrbs();
				}
			},
			render: function (now, delta, reduced) {
				var ctx = host.context;
				var dpr = host.state.dpr;
				var mode = key();
				var blur = settings.blur && settings.blur[mode] !== undefined ? settings.blur[mode] : 0;
				var step = delta ? Math.min(2.4, delta / 16.667) : 1;
				ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
				ctx.clearRect(0, 0, width, height);
				if ('filter' in ctx) ctx.filter = 'none';
				ctx.globalCompositeOperation = 'source-over';
				spriteOptions.quality = host.state.quality;

				if (interactive && input && input.active && !reduced && settings.aura && settings.aura.enabled) {
					spriteOptions.id = 'aura';
					Core.drawSoftOrb(ctx, input.x, input.y, settings.aura.radius, settings.aura.color, 0, 1, 1, spriteOptions);
				}

				for (var i = 0; i < orbs.length; i++) {
					updateOrb(orbs[i], now, step, reduced);
					drawProceduralOrb(ctx, orbs[i], blur);
				}

				if (interactive && !reduced) {
					var write = 0;
					for (var ringIndex = 0; ringIndex < rings.length; ringIndex++) {
						var ring = rings[ringIndex];
						// Clamp: rAF timestamps are frame-start times, so an event dispatched
						// after this frame began yields now < createdAt. A negative age passes
						// the >= 1 guard and makes ctx.arc() throw IndexSizeError.
						var age = Math.max(0, (now - ring.createdAt) / settings.ripple.duration_ms);
						if (age >= 1) continue;
						ctx.save();
						ctx.globalAlpha = (1 - age) * settings.ripple.alpha;
						ctx.strokeStyle = settings.ripple.color;
						ctx.lineWidth = settings.ripple.line_width * (1 - age * 0.6);
						ctx.beginPath();
						ctx.arc(ring.x, ring.y, age * settings.ripple.max_radius, 0, Math.PI * 2);
						ctx.stroke();
						ctx.restore();
						rings[write++] = ring;
					}
					rings.length = write;
				}
			},
			previewPatch: function (nextSettings) {
				var previousBlur = settings.blur;
				var wasInteractive = interactive;
				var previousDprCap = settings.dpr_cap;
				var previousMinimum = settings.minimum_size;
				settings = JSON.parse(JSON.stringify(nextSettings));
				interactive = !!settings.physics;
				if (wasInteractive !== interactive) {
					if (input) input.dispose();
					input = interactive ? Core.createLocalInputTracker(surface, host.resume, trigger) : null;
				}
				if (settings.seed !== configuredSeed) {
					configuredSeed = settings.seed;
					seed = settings.seed === null || settings.seed === undefined || settings.seed === ''
						? String(Math.random()) + ':' + String(Date.now())
						: String(settings.seed);
				}
				var nextStructure = structuralSignature();
				if (nextStructure !== structureKey) createOrbs();
				else if (JSON.stringify(previousBlur) !== JSON.stringify(settings.blur)) Core.releaseSprites(host.owner);
				return { resize: previousDprCap !== settings.dpr_cap || previousMinimum !== settings.minimum_size };
			},
			destroy: function () {
				if (input) input.dispose();
				input = null;
				orbs = [];
				rings = [];
				burst = null;
			},
			minimumSize: function () { return settings.minimum_size || 200; },
			dprCap: function () {
				var templateCap = settings.dpr_cap === undefined || settings.dpr_cap === null ? 1.5 : settings.dpr_cap;
				return Math.min(templateCap, options.dprCap || templateCap);
			},
		};

		return createHost(surface, effect, options);
	}

	register('layered-shapes', layeredShapesFactory);
	register('procedural-orbs', proceduralOrbsFactory);

	window.CMXRRenderers = {
		register: register,
		create: create,
		has: function (effectType) { return !!factories[effectType]; },
	};
})();

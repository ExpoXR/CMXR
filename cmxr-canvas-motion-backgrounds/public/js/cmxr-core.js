/* CMXR Core v1.3.1 — Shared animation math + canvas rendering.
   Single source of truth used by the public engine, the configurator preview
   and the dashboard modal preview. Exposed as window.CMXRCore. */
(function () {
	'use strict';

	var TWO_PI = Math.PI * 2;
	var SPRITE_EDGE_MAX = 512;
	var SPRITE_PIXELS_MAX = 8000000;
	var spriteCache = {};
	var spritePixels = 0;
	var spriteTick = 0;

	/* Math constants (from child theme orb system) */
	var PHI = 1.61803; // Golden ratio — irrational harmonic secondary
	var E   = 2.71828; // Euler's number — secondary harmonic mixing

	/* ------------------------------------------------------------------ */
	/* Utilities                                                            */
	/* ------------------------------------------------------------------ */

	function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

	function createPointerTracker(surfaceEl, onActivity, options) {
		options = options || {};
		var debug = !!options.debug;
		var label = options.label || 'pointer';
		var scope = options.scope || 'core';
		var lastMoveLog = 0;
		var pointer = {
			mx: 0,
			my: 0,
			tx: 0,
			ty: 0,
			hover: 0,
			targetHover: 0,
			lastPX: -1,
			lastPY: -1,
		};

		function debugData(extra) {
			var data = {
				mx: pointer.mx,
				my: pointer.my,
				tx: pointer.tx,
				ty: pointer.ty,
				hover: pointer.hover,
				targetHover: pointer.targetHover,
			};
			if (typeof options.getState === 'function') {
				data.state = options.getState() || {};
			}
			if (extra) {
				for (var key in extra) {
					if (Object.prototype.hasOwnProperty.call(extra, key)) data[key] = extra[key];
				}
			}
			return data;
		}

		function debugLog(eventName, extra) {
			if (!debug) return;
			if (window.CMXRDebug && typeof window.CMXRDebug.log === 'function') {
				window.CMXRDebug.log('[CMXR ' + scope + '] ' + label + ' ' + eventName, debugData(extra));
				return;
			}
		}

		function setPosition(e) {
			var rect = surfaceEl.getBoundingClientRect();
			if (!rect.width || !rect.height) {
				debugLog('blocked: empty pointer surface', { width: rect.width, height: rect.height });
				return false;
			}
			pointer.tx = (e.clientX - rect.left) / rect.width - 0.5;
			pointer.ty = (e.clientY - rect.top) / rect.height - 0.5;
			return true;
		}

		function activity() {
			if (typeof onActivity === 'function') onActivity();
		}

		function onPointerEnter(e) {
			setPosition(e);
			pointer.targetHover = 0.72;
			debugLog('pointerenter');
			activity();
		}

		function onPointerMove(e) {
			if (!setPosition(e)) return;
			var vel = 0;
			if (pointer.lastPX >= 0) {
				var dx = e.clientX - pointer.lastPX;
				var dy = e.clientY - pointer.lastPY;
				vel = Math.min(Math.sqrt(dx * dx + dy * dy) / 30, 1);
				pointer.targetHover = 0.72 + vel * 0.28;
			}
			pointer.lastPX = e.clientX;
			pointer.lastPY = e.clientY;
			if (debug) {
				var now = Date.now();
				if (now - lastMoveLog > 250) {
					lastMoveLog = now;
					debugLog('pointermove', { velocity: vel });
				}
			}
			activity();
		}

		function onPointerLeave() {
			pointer.targetHover = 0;
			pointer.tx = 0;
			pointer.ty = 0;
			pointer.lastPX = -1;
			pointer.lastPY = -1;
			debugLog('pointerleave');
		}

		// Delta-corrected exponential smoothing. A fixed per-frame factor made the pointer
		// lag double whenever the adaptive quality ladder dropped to 45 or 30fps; the
		// coefficients below are the original 60fps rates, held constant in real time.
		pointer.update = function (delta) {
			var frames = validNumber(delta, 16.667) / 16.667;
			if (!(frames > 0)) frames = 1;
			if (frames > 8) frames = 8;
			var posRate = 1 - Math.pow(1 - 0.055, frames);
			var hoverRate = 1 - Math.pow(1 - 0.045, frames);
			pointer.mx += (pointer.tx - pointer.mx) * posRate;
			pointer.my += (pointer.ty - pointer.my) * posRate;
			pointer.hover += (pointer.targetHover - pointer.hover) * hoverRate;
		};

		pointer.dispose = function () {
			surfaceEl.removeEventListener('pointerenter', onPointerEnter);
			surfaceEl.removeEventListener('pointermove', onPointerMove);
			surfaceEl.removeEventListener('pointerleave', onPointerLeave);
		};

		surfaceEl.addEventListener('pointerenter', onPointerEnter, { passive: true });
		surfaceEl.addEventListener('pointermove', onPointerMove, { passive: true });
		surfaceEl.addEventListener('pointerleave', onPointerLeave, { passive: true });
		debugLog('bound', {
			tagName: surfaceEl.tagName,
			id: surfaceEl.id || '',
			pointerEvents: window.getComputedStyle ? window.getComputedStyle(surfaceEl).pointerEvents : '',
		});

		return pointer;
	}

	// Memoised hex → rgba string (colours/alpha repeat heavily across frames).
	// Bounded so long-lived pages with many distinct alpha values can't grow it
	// without limit — a finite palette stays well under the cap.
	var RGBA_CACHE_MAX = 512;
	var rgbaCache = {};
	var rgbaCacheSize = 0;
	function hexToRgba(hex, alpha) {
		var key = hex + '|' + alpha;
		var cached = rgbaCache[key];
		if (cached !== undefined) return cached;
		var r = parseInt(hex.slice(1, 3), 16) || 0;
		var g = parseInt(hex.slice(3, 5), 16) || 0;
		var b = parseInt(hex.slice(5, 7), 16) || 0;
		var out = 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
		if (rgbaCacheSize >= RGBA_CACHE_MAX) { rgbaCache = {}; rgbaCacheSize = 0; }
		rgbaCache[key] = out;
		rgbaCacheSize++;
		return out;
	}

	// Deterministic seed from string id (prevents sync between orbs)
	function hashSeed(str) {
		str = str || '';
		var h = 0;
		for (var i = 0; i < str.length; i++) { h = ((h << 5) - h + str.charCodeAt(i)) | 0; }
		return (h & 0xffff) / 0xffff * Math.PI * 6;
	}

	function seedUint32(value) {
		var str = String(value === null || value === undefined ? '' : value);
		var h = 2166136261 >>> 0;
		for (var i = 0; i < str.length; i++) {
			h ^= str.charCodeAt(i);
			h = Math.imul(h, 16777619);
		}
		return h >>> 0;
	}

	function createPRNG(seed) {
		var state = seedUint32(seed || 'cmxr-seed') || 0x6d2b79f5;
		return function () {
			state += 0x6d2b79f5;
			var t = state;
			t = Math.imul(t ^ (t >>> 15), t | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}

	function SimplexNoise(seed) {
		var random = createPRNG(seed);
		this.grad3 = [
			[1, 1], [-1, 1], [1, -1], [-1, -1],
			[1, 0], [-1, 0], [1, 0], [-1, 0],
			[0, 1], [0, -1], [0, 1], [0, -1],
		];
		var p = [];
		for (var i = 0; i < 256; i++) p[i] = i;
		for (var j = 255; j > 0; j--) {
			var k = Math.floor(random() * (j + 1));
			var temp = p[j];
			p[j] = p[k];
			p[k] = temp;
		}
		this.perm = [];
		for (var n = 0; n < 512; n++) this.perm[n] = p[n & 255];
	}

	// Hoisted out of noise2D: these are constants, and the procedural renderer calls
	// noise2D three times per orb per frame. Recomputing two Math.sqrt(3) calls and
	// allocating a `corner` closure on every call was pure overhead in the hot path.
	var SIMPLEX_F2 = 0.5 * (Math.sqrt(3) - 1);
	var SIMPLEX_G2 = (3 - Math.sqrt(3)) / 6;

	function simplexCorner(tt, grad, x, y) {
		if (tt < 0) return 0;
		tt *= tt;
		return tt * tt * (grad[0] * x + grad[1] * y);
	}

	SimplexNoise.prototype.noise2D = function (xin, yin) {
		var F2 = SIMPLEX_F2;
		var G2 = SIMPLEX_G2;
		var s = (xin + yin) * F2;
		var i = Math.floor(xin + s);
		var j = Math.floor(yin + s);
		var t = (i + j) * G2;
		var x0 = xin - (i - t);
		var y0 = yin - (j - t);
		var i1 = x0 > y0 ? 1 : 0;
		var j1 = x0 > y0 ? 0 : 1;
		var x1 = x0 - i1 + G2;
		var y1 = y0 - j1 + G2;
		var x2 = x0 - 1 + 2 * G2;
		var y2 = y0 - 1 + 2 * G2;
		var ii = i & 255;
		var jj = j & 255;
		var gi0 = this.perm[ii + this.perm[jj]] % 12;
		var gi1 = this.perm[ii + i1 + this.perm[jj + j1]] % 12;
		var gi2 = this.perm[ii + 1 + this.perm[jj + 1]] % 12;

		return 70 * (
			simplexCorner(0.5 - x0 * x0 - y0 * y0, this.grad3[gi0], x0, y0) +
			simplexCorner(0.5 - x1 * x1 - y1 * y1, this.grad3[gi1], x1, y1) +
			simplexCorner(0.5 - x2 * x2 - y2 * y2, this.grad3[gi2], x2, y2)
		);
	};

	function responsiveKey(width, breakpoints) {
		breakpoints = breakpoints || {};
		if (width < (breakpoints.tablet || 768)) return 'mobile';
		if (width < (breakpoints.desktop || 1024)) return 'tablet';
		return 'desktop';
	}

	function createLocalInputTracker(surfaceEl, onActivity, onTrigger) {
		var input = { x: 0, y: 0, active: false, pointerType: '', lastTouchAt: 0 };

		function position(clientX, clientY) {
			var rect = surfaceEl.getBoundingClientRect();
			if (!rect.width || !rect.height) return false;
			input.x = clientX - rect.left;
			input.y = clientY - rect.top;
			return true;
		}

		function activity() {
			if (typeof onActivity === 'function') onActivity();
		}

		function onPointerMove(e) {
			if (e.pointerType === 'touch') return;
			if (!position(e.clientX, e.clientY)) return;
			input.pointerType = e.pointerType || 'mouse';
			input.active = true;
			activity();
		}

		function onPointerLeave(e) {
			if (!e.pointerType || e.pointerType !== 'touch') input.active = false;
		}

		function onClick(e) {
			if (Date.now() - input.lastTouchAt < 700) return;
			if (!position(e.clientX, e.clientY)) return;
			input.pointerType = 'mouse';
			input.active = true;
			if (typeof onTrigger === 'function') onTrigger(input.x, input.y, window.performance && window.performance.now ? window.performance.now() : Date.now());
			activity();
		}

		function onTouchStart(e) {
			if (!e.touches || !e.touches[0]) return;
			if (!position(e.touches[0].clientX, e.touches[0].clientY)) return;
			input.lastTouchAt = Date.now();
			input.pointerType = 'touch';
			input.active = true;
			if (typeof onTrigger === 'function') onTrigger(input.x, input.y, window.performance && window.performance.now ? window.performance.now() : Date.now());
			activity();
		}

		function onTouchMove(e) {
			if (!e.touches || !e.touches[0]) return;
			if (!position(e.touches[0].clientX, e.touches[0].clientY)) return;
			input.active = true;
			activity();
		}

		function onTouchEnd() {
			input.active = false;
		}

		surfaceEl.addEventListener('pointermove', onPointerMove, { passive: true });
		surfaceEl.addEventListener('pointerleave', onPointerLeave, { passive: true });
		surfaceEl.addEventListener('click', onClick, { passive: true });
		surfaceEl.addEventListener('touchstart', onTouchStart, { passive: true });
		surfaceEl.addEventListener('touchmove', onTouchMove, { passive: true });
		surfaceEl.addEventListener('touchend', onTouchEnd, { passive: true });
		surfaceEl.addEventListener('touchcancel', onTouchEnd, { passive: true });

		input.dispose = function () {
			surfaceEl.removeEventListener('pointermove', onPointerMove);
			surfaceEl.removeEventListener('pointerleave', onPointerLeave);
			surfaceEl.removeEventListener('click', onClick);
			surfaceEl.removeEventListener('touchstart', onTouchStart);
			surfaceEl.removeEventListener('touchmove', onTouchMove);
			surfaceEl.removeEventListener('touchend', onTouchEnd);
			surfaceEl.removeEventListener('touchcancel', onTouchEnd);
		};
		return input;
	}

	// Resolve a sized value with unit to px within a container.
	// vpW/vpH is the viewport basis for vw/vh — the browser window on the
	// frontend, the (device-sized) preview frame in the configurator. Falls
	// back to the real window so existing frontend callers are unchanged.
	function resolvePx(val, unit, containerW, containerH, axis, vpW, vpH) {
		if (unit === 'percent') return (val / 100) * (axis === 'x' ? containerW : containerH);
		if (unit === 'vw')      return (val / 100) * (vpW || window.innerWidth);
		if (unit === 'vh')      return (val / 100) * (vpH || window.innerHeight);
		return parseFloat(val); // px — use raw
	}

	// Grid factors for a per-animation anchor point. x/y in {0, 0.5, 1} map to
	// left/center/right and top/center/bottom of the container. Unknown/missing
	// anchors fall back to top-left, which reproduces the original origin (0,0).
	var ANCHOR_FACTORS = {
		'top-left': { x: 0, y: 0 }, 'top-center': { x: 0.5, y: 0 }, 'top-right': { x: 1, y: 0 },
		'center-left': { x: 0, y: 0.5 }, 'center-center': { x: 0.5, y: 0.5 }, 'center-right': { x: 1, y: 0.5 },
		'bottom-left': { x: 0, y: 1 }, 'bottom-center': { x: 0.5, y: 1 }, 'bottom-right': { x: 1, y: 1 }
	};
	function anchorFactors(anchor) { return ANCHOR_FACTORS[anchor] || ANCHOR_FACTORS['top-left']; }

	// Inverse of resolvePx: convert a px measurement back into unit space.
	// Used when switching an orb's unit so the visual size/position is kept.
	function pxToUnit(px, unit, containerW, containerH, axis, vpW, vpH) {
		if (unit === 'percent') {
			var basis = axis === 'x' ? containerW : containerH;
			return basis ? (px / basis) * 100 : 0;
		}
		if (unit === 'vw') { var w = vpW || window.innerWidth;  return w ? (px / w) * 100 : 0; }
		if (unit === 'vh') { var h = vpH || window.innerHeight; return h ? (px / h) * 100 : 0; }
		return px; // px — raw
	}

	/* ------------------------------------------------------------------ */
	/* Gradient cache (per-context)                                         */
	/*                                                                      */
	/* A unit-radius gradient (0..1) is created once per colour/alpha/core  */
	/* combination and re-used every frame. Canvas paints gradients under   */
	/* the current transform, so a single unit gradient scales to any orb   */
	/* size — eliminating per-frame createRadialGradient() calls.           */
	/* ------------------------------------------------------------------ */

	// Bounded per-context gradient memo. Without a cap, dragging a colour picker (which
	// fires 'change' continuously) retains one CanvasGradient per intermediate colour for
	// the life of the context — the same hazard RGBA_CACHE_MAX guards against above.
	var GRAD_CACHE_MAX = 256;
	var gradCaches = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;

	function getGradient(ctx, color, alpha, coreStop) {
		var entry = gradCaches ? gradCaches.get(ctx) : null;
		if (!entry) { entry = { map: {}, size: 0 }; if (gradCaches) gradCaches.set(ctx, entry); }
		var cache = entry.map;

		var key = color + '|' + alpha + '|' + coreStop;
		var grad = cache[key];
		if (!grad) {
			grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
			grad.addColorStop(0, hexToRgba(color, alpha));
			grad.addColorStop(coreStop + 0.46, hexToRgba(color, alpha * 0.68));
			grad.addColorStop(1, hexToRgba(color, 0));
			if (entry.size >= GRAD_CACHE_MAX) { cache = entry.map = {}; entry.size = 0; }
			cache[key] = grad;
			entry.size++;
		}
		return grad;
	}

	/* Draw a single radial gradient blob with a soft falloff core */
	function drawBlob(ctx, x, y, rx, ry, color, alpha, core) {
		var maxR = Math.max(rx, ry);
		if (maxR <= 0) return;
		var a = (alpha !== undefined) ? alpha : 1;
		var coreStop = (core !== undefined) ? core : 0.08;
		ctx.save();
		ctx.translate(x, y);
		ctx.scale(rx, ry); // unit circle → ellipse (rx, ry); gradient scales with it
		ctx.fillStyle = getGradient(ctx, color, a, coreStop);
		ctx.beginPath();
		ctx.arc(0, 0, 1, 0, TWO_PI);
		ctx.fill();
		ctx.restore();
	}

	var colorCaches = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
	function paintColors(orb) {
		var colorA = orb.color || '#38a3d7';
		var colorB = orb.color_b || colorA;
		var mode = orb.color_mode || 'solid';
		var colorKey = mode + '|' + colorA + '|' + colorB + '|' + (Array.isArray(orb.color_stops) ? orb.color_stops.join(',') : '');
		var cached = colorCaches ? colorCaches.get(orb) : null;
		if (cached && cached.key === colorKey) return cached.colors;
		var stops = [];

		if (mode === 'gradient' && Array.isArray(orb.color_stops) && orb.color_stops.length) {
			stops = orb.color_stops.slice(0, 5);
		} else if (mode === 'dual' || mode === 'gradient') {
			stops = [colorA, colorB];
		} else {
			stops = [colorA];
		}

		var colors = [];
		for (var i = 0; i < stops.length && colors.length < 5; i++) {
			if (/^#[0-9a-f]{6}$/i.test(stops[i])) colors.push(stops[i]);
		}
		if (colorCaches) colorCaches.set(orb, { key: colorKey, colors: colors });
		return colors;
	}

	var gradientCoords = { x1: 0, y1: 0, x2: 0, y2: 0 };
	function animatedGradientCoords(x1, y1, x2, y2, animation, t) {
		var minX = Math.min(x1, x2);
		var maxX = Math.max(x1, x2);
		var minY = Math.min(y1, y2);
		var maxY = Math.max(y1, y2);
		var w = Math.max(1, maxX - minX);
		var h = Math.max(1, maxY - minY);
		var phase = Math.sin((t || 0) * 0.8) * 0.32;
		var ox = 0;
		var oy = 0;
		var gx1 = minX, gy1 = minY, gx2 = maxX, gy2 = minY;

		if (animation === 'right-left') {
			gx1 = maxX; gx2 = minX;
			ox = -phase * w;
		} else if (animation === 'top-bottom') {
			gx2 = minX; gy2 = maxY;
			oy = phase * h;
		} else if (animation === 'bottom-top') {
			gy1 = maxY; gx2 = minX; gy2 = minY;
			oy = -phase * h;
		} else if (animation === 'both') {
			gy2 = maxY;
			ox = phase * w;
			oy = phase * h;
		} else {
			if (animation === 'left-right') ox = phase * w;
		}

		gradientCoords.x1 = gx1 + ox;
		gradientCoords.y1 = gy1 + oy;
		gradientCoords.x2 = gx2 + ox;
		gradientCoords.y2 = gy2 + oy;
		return gradientCoords;
	}

	// Bounded per-context linear-gradient memo. Orbs are drawn at the origin, so the stop
	// coordinates are local to the shape and stable frame to frame — only animated
	// gradients sweep, and those bypass the cache. Previously every non-solid orb built a
	// fresh CanvasGradient plus N addColorStop() calls on every frame.
	var LINEAR_GRAD_CACHE_MAX = 256;
	var linearGradCaches = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;

	function buildLinearGradient(ctx, coords, colors) {
		var grad = ctx.createLinearGradient(coords.x1, coords.y1, coords.x2, coords.y2);
		var last = colors.length - 1;
		for (var idx = 0; idx < colors.length; idx++) {
			grad.addColorStop(last ? idx / last : 0, hexToRgba(colors[idx], 1));
		}
		return grad;
	}

	function shapePaint(ctx, orb, x1, y1, x2, y2, t) {
		var colors = paintColors(orb);
		var mode = orb.color_mode || 'solid';

		if ((mode === 'dual' || mode === 'gradient') && colors.length > 1) {
			var animation = orb.color_animation || 'none';
			var coords = animatedGradientCoords(x1, y1, x2, y2, animation, t);
			if ('none' !== animation) return buildLinearGradient(ctx, coords, colors);

			var entry = linearGradCaches ? linearGradCaches.get(ctx) : null;
			if (!entry) { entry = { map: {}, size: 0 }; if (linearGradCaches) linearGradCaches.set(ctx, entry); }
			var key = Math.round(coords.x1) + ',' + Math.round(coords.y1) + ','
				+ Math.round(coords.x2) + ',' + Math.round(coords.y2) + '|' + colors.join(',');
			var cached = entry.map[key];
			if (!cached) {
				cached = buildLinearGradient(ctx, coords, colors);
				if (entry.size >= LINEAR_GRAD_CACHE_MAX) { entry.map = {}; entry.size = 0; }
				entry.map[key] = cached;
				entry.size++;
			}
			return cached;
		}

		return hexToRgba(colors[0] || '#38a3d7', 1);
	}

	function drawPaintedEllipse(ctx, x, y, rx, ry, orb, t) {
		ctx.fillStyle = shapePaint(ctx, orb, x - rx, y - ry, x + rx, y + ry, t);
		ctx.beginPath();
		ctx.ellipse(x, y, rx, ry, 0, 0, TWO_PI);
		ctx.fill();
	}

	function strokeWidth(rx, ry, factor) {
		return Math.max(1, Math.min(rx, ry) * (factor || 0.16));
	}

	function roundedRectPath(ctx, x, y, w, h, r) {
		var rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
		var x2 = x + w;
		var y2 = y + h;
		ctx.beginPath();
		ctx.moveTo(x + rr, y);
		ctx.lineTo(x2 - rr, y);
		ctx.quadraticCurveTo(x2, y, x2, y + rr);
		ctx.lineTo(x2, y2 - rr);
		ctx.quadraticCurveTo(x2, y2, x2 - rr, y2);
		ctx.lineTo(x + rr, y2);
		ctx.quadraticCurveTo(x, y2, x, y2 - rr);
		ctx.lineTo(x, y + rr);
		ctx.quadraticCurveTo(x, y, x + rr, y);
		ctx.closePath();
	}

	function drawEllipseOutline(ctx, x, y, rx, ry, orb, t) {
		var lw = strokeWidth(rx, ry, 0.16);
		ctx.strokeStyle = shapePaint(ctx, orb, x - rx, y - ry, x + rx, y + ry, t);
		ctx.lineWidth = lw;
		ctx.beginPath();
		ctx.ellipse(x, y, Math.max(1, rx - lw * 0.5), Math.max(1, ry - lw * 0.5), 0, 0, TWO_PI);
		ctx.stroke();
	}

	function drawRing(ctx, x, y, rx, ry, orb, t) {
		ctx.fillStyle = shapePaint(ctx, orb, x - rx, y - ry, x + rx, y + ry, t);
		ctx.beginPath();
		ctx.ellipse(x, y, rx, ry, 0, 0, TWO_PI);
		ctx.ellipse(x, y, Math.max(1, rx * 0.54), Math.max(1, ry * 0.54), 0, 0, TWO_PI, true);
		ctx.fill('evenodd');
	}

	function drawLineShape(ctx, x, y, rx, ry, orb, t) {
		ctx.strokeStyle = shapePaint(ctx, orb, x - rx, y - ry, x + rx, y + ry, t);
		ctx.lineWidth = Math.max(1, ry * 2);
		ctx.lineCap = 'round';
		ctx.beginPath();
		ctx.moveTo(x - rx, y);
		ctx.lineTo(x + rx, y);
		ctx.stroke();
	}

	function drawWaveLine(ctx, x, y, rx, ry, orb, t, seed) {
		var segments = 36;
		var amp = Math.max(1, ry * 0.8);
		var phase = t * 0.9 + seed;
		ctx.strokeStyle = shapePaint(ctx, orb, x - rx, y - ry, x + rx, y + ry, t);
		ctx.lineWidth = Math.max(1, Math.min(ry * 0.45, rx * 0.16));
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.beginPath();
		for (var i = 0; i <= segments; i++) {
			var p = i / segments;
			var px = x - rx + p * rx * 2;
			var py = y + Math.sin(p * TWO_PI * 2 + phase) * amp;
			if (i === 0) ctx.moveTo(px, py);
			else ctx.lineTo(px, py);
		}
		ctx.stroke();
	}

	function drawRectShape(ctx, x, y, rx, ry, orb, outline, rounded, t) {
		var left = x - rx;
		var top = y - ry;
		var w = rx * 2;
		var h = ry * 2;
		var r = rounded ? Math.min(rx, ry) : 0;
		var paint = shapePaint(ctx, orb, left, top, left + w, top + h, t);

		if (rounded) {
			roundedRectPath(ctx, left, top, w, h, r);
		} else {
			ctx.beginPath();
			ctx.rect(left, top, w, h);
		}

		if (outline) {
			ctx.strokeStyle = paint;
			ctx.lineWidth = strokeWidth(rx, ry, 0.14);
			ctx.stroke();
		} else {
			ctx.fillStyle = paint;
			ctx.fill();
		}
	}

	/* ------------------------------------------------------------------ */
	/* Animation math                                                       */
	/* ------------------------------------------------------------------ */

	function computeOrbScale(orb, t) {
		if (orb.animation.type !== 'pulse') return 1;
		return 1 + Math.sin(t * orb.animation.frequency_x + (orb.animation.phase || 0)) * (orb.animation.amplitude_x / 100);
	}

	var positionCaches = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
	function computeOrbPos(orb, seed, t, w, h, safeMarginPct, mx, my, hover, interMode, interStrength, interRadius, vpW, vpH, anchor) {
		var ax = resolvePx(orb.animation.amplitude_x, 'percent', w, h, 'x');
		var ay = resolvePx(orb.animation.amplitude_y, 'percent', w, h, 'y');
		var fx = orb.animation.frequency_x;
		var fy = orb.animation.frequency_y;
		var ph = orb.animation.phase || 0;

		// Anchor moves the origin the shape center is measured from. top-left
		// (default) keeps the original (0,0) origin so legacy configs are
		// unchanged; edge/corner anchors inset the position inward.
		var af = anchorFactors(anchor);
		var anchorX = af.x, anchorY = af.y;
		var dirX = anchorX <= 0.5 ? 1 : -1;
		var dirY = anchorY <= 0.5 ? 1 : -1;

		var baseX = anchorX * w + dirX * resolvePx(orb.position.x, orb.position.unit, w, h, 'x', vpW, vpH);
		var baseY = anchorY * h + dirY * resolvePx(orb.position.y, orb.position.unit, w, h, 'y', vpW, vpH);
		var bw    = resolvePx(orb.size.w, orb.size.unit, w, h, 'x', vpW, vpH) * 0.5; // half-width radius
		var bh    = resolvePx(orb.size.h, orb.size.unit, w, h, 'y', vpW, vpH) * 0.5; // half-height radius

		var ox = 0, oy = 0;
		var type = orb.animation.type;

		if (type === 'drift') {
			// Compound harmonic — primary wave plus an irrational-frequency secondary for organic drift
			ox = (Math.sin(t * fx + ph) * 0.68 + Math.sin(t * fx * E + seed) * 0.32) * ax;
			oy = (Math.cos(t * fy + ph) * 0.68 + Math.cos(t * fy * PHI + seed + 1.4) * 0.32) * ay;
		} else if (type === 'orbit') {
			ox = Math.cos(t * fx + ph) * ax;
			oy = Math.sin(t * fy + ph) * ay;
		} else if (type === 'wave') {
			oy = Math.sin(t * fy + ph) * ay;
		} else if (type === 'figure8') {
			ox = Math.sin(t * fx + ph) * ax;
			oy = Math.sin(t * fy * 2 + ph) * ay * 0.5;
		}
		// 'pulse' and 'fixed' use no positional offset

		// Safe margin clamp — bounds the animation drift, but honors an explicitly
		// placed base even when it sits outside the margin (negative / off-edge
		// positions). A base inside the normal window keeps the original behavior.
		var smX  = w * (safeMarginPct / 100);
		var smY  = h * (safeMarginPct / 100);
		var loX  = Math.min(smX, baseX), hiX = Math.max(w - smX, baseX);
		var loY  = Math.min(smY, baseY), hiY = Math.max(h - smY, baseY);
		var posX = clamp(baseX + ox, loX, hiX);
		var posY = clamp(baseY + oy, loY, hiY);

		// Interactivity offset
		var direction = orb.interaction_direction === 'reverse' ? -1 : 1;
		var parallax = orb.parallax === undefined || orb.parallax === null ? 0.5 : Number(orb.parallax);
		var strength = interStrength === undefined || interStrength === null ? 0 : Number(interStrength);
		var depth = parallax * strength * direction;

		if (interMode === 'parallax') {
			posX += mx * depth * w * 0.08;
			posY += my * depth * h * 0.06;
		} else if (interMode === 'repel' || interMode === 'attract') {
			// Gaussian force field — falloff strongest near the pointer, fading with distance
			var pointerX = (mx + 0.5) * w;
			var pointerY = (my + 0.5) * h;
			var dx = posX - pointerX;
			var dy = posY - pointerY;
			var r2 = (interRadius / 100) * Math.max(w, h);
			var force = Math.exp(-(dx * dx + dy * dy) / (r2 * r2)) * hover * depth;
			var dir = interMode === 'repel' ? 1 : -1;
			posX += dx * force * 0.08 * dir;
			posY += dy * force * 0.06 * dir;
		}

		var result = positionCaches ? positionCaches.get(orb) : null;
		if (!result) {
			result = { x: 0, y: 0, rx: 0, ry: 0 };
			if (positionCaches) positionCaches.set(orb, result);
		}
		result.x = posX;
		result.y = posY;
		result.rx = bw;
		result.ry = bh;
		return result;
	}

	/* ------------------------------------------------------------------ */
	/* Composite orb draw. Blurred artwork is rasterized off the visible    */
	/* canvas so filter and blend compositing never share a context.        */
	/* ------------------------------------------------------------------ */

	function drawOrbArtwork(ctx, orb, x, y, rx, ry, t, seed) {
		switch (orb.shape) {
			case 'procedural-soft':
				var soft = ctx.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
				soft.addColorStop(0, orb.color);
				soft.addColorStop(1, 'transparent');
				ctx.fillStyle = soft;
				ctx.beginPath();
				ctx.ellipse(x, y, rx, ry, 0, 0, TWO_PI);
				ctx.fill();
				break;
			case 'double':
				if ((orb.color_mode || 'solid') === 'solid') {
					drawBlob(ctx, x - rx * 0.25, y, rx * 0.85, ry * 0.85, orb.color, 1, 0.12);
					drawBlob(ctx, x + rx * 0.25, y, rx * 0.85, ry * 0.85, orb.color_b || orb.color, 1, 0.12);
				} else {
					drawPaintedEllipse(ctx, x - rx * 0.25, y, rx * 0.85, ry * 0.85, orb, t);
					drawPaintedEllipse(ctx, x + rx * 0.25, y, rx * 0.85, ry * 0.85, orb, t);
				}
				break;
			case 'triple':
				if ((orb.color_mode || 'solid') === 'solid') {
					drawBlob(ctx, x,            y - ry * 0.3, rx * 0.75, ry * 0.75, orb.color, 1, 0.10);
					drawBlob(ctx, x - rx * 0.3, y + ry * 0.2, rx * 0.75, ry * 0.75, orb.color_b || orb.color, 1, 0.10);
					drawBlob(ctx, x + rx * 0.3, y + ry * 0.2, rx * 0.75, ry * 0.75, orb.color_b || orb.color, 1, 0.10);
				} else {
					drawPaintedEllipse(ctx, x,            y - ry * 0.3, rx * 0.75, ry * 0.75, orb, t);
					drawPaintedEllipse(ctx, x - rx * 0.3, y + ry * 0.2, rx * 0.75, ry * 0.75, orb, t);
					drawPaintedEllipse(ctx, x + rx * 0.3, y + ry * 0.2, rx * 0.75, ry * 0.75, orb, t);
				}
				break;
			case 'blob':
				// Morphing blob — slightly irregular ellipse with time-based deformation
				var brx = rx * (1 + Math.sin(t * 0.38 + seed) * 0.15);
				var bry = ry * (1 + Math.cos(t * 0.31 + seed + 1.2) * 0.15);
				if ((orb.color_mode || 'solid') === 'solid') drawBlob(ctx, x, y, brx, bry, orb.color, 1, 0.14);
				else drawPaintedEllipse(ctx, x, y, brx, bry, orb, t);
				break;
			case 'circle-outline':
				drawEllipseOutline(ctx, x, y, rx, ry, orb, t);
				break;
			case 'ring':
				drawRing(ctx, x, y, rx, ry, orb, t);
				break;
			case 'line':
				drawLineShape(ctx, x, y, rx, ry, orb, t);
				break;
			case 'wave-line':
				drawWaveLine(ctx, x, y, rx, ry, orb, t, seed);
				break;
			case 'rect':
				drawRectShape(ctx, x, y, rx, ry, orb, false, false, t);
				break;
			case 'rect-outline':
				drawRectShape(ctx, x, y, rx, ry, orb, true, false, t);
				break;
			case 'capsule':
				drawRectShape(ctx, x, y, rx, ry, orb, false, true, t);
				break;
			case 'capsule-outline':
				drawRectShape(ctx, x, y, rx, ry, orb, true, true, t);
				break;
			default: // circle
				if ((orb.color_mode || 'solid') === 'solid') drawBlob(ctx, x, y, rx, ry, orb.color, 1, 0.08);
				else drawPaintedEllipse(ctx, x, y, rx, ry, orb, t);
		}

	}

	function validNumber(value, fallback) {
		value = Number(value);
		return isFinite(value) ? value : fallback;
	}

	var filterCaches = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
	function filterSupported(ctx) {
		if (filterCaches && filterCaches.has(ctx)) return filterCaches.get(ctx);
		if (!('filter' in ctx)) {
			if (filterCaches) filterCaches.set(ctx, false);
			return false;
		}
		var previous = ctx.filter;
		var supported = false;
		try {
			ctx.filter = 'blur(1px)';
			supported = ctx.filter === 'blur(1px)';
			ctx.filter = previous || 'none';
		} catch (e) { supported = false; }
		if (filterCaches) filterCaches.set(ctx, supported);
		return supported;
	}

	function spriteKey(orb, rx, ry, quality, owner) {
		var stops = Array.isArray(orb.color_stops) ? orb.color_stops.join(',') : '';
		return [
			owner || 'global', orb.id || '', orb.shape || 'circle', Math.round(rx * 10), Math.round(ry * 10),
			Math.round(validNumber(orb.blur, 0) * 10), orb.color || '', orb.color_b || '',
			orb.color_mode || 'solid', orb.color_animation || 'none', stops,
			Math.round(quality * 100)
		].join('|');
	}

	function evictSprites(requiredPixels) {
		while (spritePixels + requiredPixels > SPRITE_PIXELS_MAX) {
			var oldestKey = '';
			var oldestTick = Infinity;
			for (var key in spriteCache) {
				if (Object.prototype.hasOwnProperty.call(spriteCache, key) && spriteCache[key].used < oldestTick) {
					oldestKey = key;
					oldestTick = spriteCache[key].used;
				}
			}
			if (!oldestKey) break;
			spritePixels -= spriteCache[oldestKey].pixels;
			spriteCache[oldestKey].canvas.width = 1;
			spriteCache[oldestKey].canvas.height = 1;
			delete spriteCache[oldestKey];
		}
	}

	function renderFeathered(ctx, orb, cx, cy, rx, ry, t, seed, blur) {
		var passes = 10;
		var radius = Math.max(1, blur * 0.55);
		ctx.save();
		for (var i = passes; i > 0; i--) {
			var angle = (i / passes) * TWO_PI;
			ctx.globalAlpha = 0.055;
			drawOrbArtwork(ctx, orb, cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius, rx, ry, t, seed);
		}
		ctx.globalAlpha = 0.45;
		drawOrbArtwork(ctx, orb, cx, cy, rx, ry, t, seed);
		ctx.restore();
	}

	// How often a shape-animated sprite is re-rasterized, in buckets per second. A flat 15
	// made blobs, wave-lines and animated gradients morph visibly in steps while their
	// position updated at 60fps. Tie it to the adaptive quality level so the 60/45/30 ladder
	// controls raster cost instead of a hardcoded floor.
	function spriteBucketRate(quality) {
		return Math.max(12, Math.round(30 * clamp(validNumber(quality, 1), 0.25, 1)));
	}

	function createOrbSprite(orb, rx, ry, t, seed, options, key, existing) {
		var blur = Math.max(0, validNumber(orb.blur, 0));
		var extentX = rx * 1.2 + blur * 3;
		var extentY = ry * 1.2 + blur * 3;
		var logicalW = Math.max(2, extentX * 2);
		var logicalH = Math.max(2, extentY * 2);
		var quality = clamp(validNumber(options.quality, 1), 0.25, 1);
		var rasterScale = Math.min(quality, SPRITE_EDGE_MAX / Math.max(logicalW, logicalH));
		var width = Math.min(SPRITE_EDGE_MAX, Math.max(1, Math.ceil(logicalW * rasterScale)));
		var height = Math.min(SPRITE_EDGE_MAX, Math.max(1, Math.ceil(logicalH * rasterScale)));
		var pixels = width * height;
		var canvas = existing ? existing.canvas : document.createElement('canvas');

		if (existing) {
			spritePixels -= existing.pixels;
			delete spriteCache[key];
		}
		evictSprites(pixels);
		canvas.width = width;
		canvas.height = height;
		var spriteCtx = canvas.getContext('2d', { alpha: true });
		if (!spriteCtx) return null;
		spriteCtx.setTransform(rasterScale, 0, 0, rasterScale, 0, 0);
		spriteCtx.globalCompositeOperation = 'source-over';
		var cx = logicalW / 2;
		var cy = logicalH / 2;

		if (blur <= 0) {
			drawOrbArtwork(spriteCtx, orb, cx, cy, rx, ry, t, seed);
		} else if (filterSupported(spriteCtx)) {
			spriteCtx.filter = 'blur(' + (blur * rasterScale) + 'px)';
			drawOrbArtwork(spriteCtx, orb, cx, cy, rx, ry, t, seed);
			spriteCtx.filter = 'none';
		} else {
			renderFeathered(spriteCtx, orb, cx, cy, rx, ry, t, seed, blur);
		}

		var entry = existing || {};
		entry.canvas = canvas;
		entry.logicalW = logicalW;
		entry.logicalH = logicalH;
		entry.pixels = pixels;
		entry.used = ++spriteTick;
		entry.bucket = Math.floor(t * spriteBucketRate(quality));
		entry.dynamic = orb.shape === 'blob' || orb.shape === 'wave-line' || (orb.color_animation && orb.color_animation !== 'none');
		spritePixels += pixels;
		spriteCache[key] = entry;
		return entry;
	}

	function getOrbSprite(orb, rx, ry, t, seed, options) {
		var quality = clamp(validNumber(options.quality, 1), 0.25, 1);
		var key = spriteKey(orb, rx, ry, quality, options.owner);
		var entry = spriteCache[key];
		var bucket = Math.floor(t * spriteBucketRate(quality));
		if (!entry || (entry.dynamic && entry.bucket !== bucket)) {
			entry = createOrbSprite(orb, rx, ry, t, seed, options, key, entry);
		}
		if (entry) entry.used = ++spriteTick;
		return entry;
	}

	function drawOrb(ctx, orb, pos, scale, t, seed, options) {
		options = options || {};
		var rx = Math.max(0, pos.rx);
		var ry = Math.max(0, pos.ry);
		var x = pos.x;
		var y = pos.y;
		var blur = Math.max(0, validNumber(orb.blur, 0));
		var rotRad = (validNumber(orb.rotation, 0) * Math.PI) / 180;

		ctx.save();
		// Per-orb, per-frame: assigning ctx.filter re-runs the CSS filter parser even when
		// the value is unchanged. Blur lives in the sprites, so this is only a safety reset.
		if ('filter' in ctx && ctx.filter !== 'none') ctx.filter = 'none';
		ctx.globalAlpha = clamp(validNumber(orb.opacity, 1), 0, 1);
		ctx.translate(x, y);
		if (rotRad) ctx.rotate(rotRad);

		if (blur > 0 || orb.shape === 'procedural-soft') {
			var sprite = getOrbSprite(orb, rx, ry, t, seed, options);
			if (sprite) {
				ctx.drawImage(sprite.canvas, -sprite.logicalW * scale / 2, -sprite.logicalH * scale / 2, sprite.logicalW * scale, sprite.logicalH * scale);
			}
		} else {
			drawOrbArtwork(ctx, orb, 0, 0, rx * scale, ry * scale, t, seed);
		}

		ctx.restore();
	}

	function drawSoftOrb(ctx, x, y, radius, color, blur, alpha, scale, options) {
		options = options || {};
		var synthetic = options._softOrb || (options._softOrb = {
			shape: 'procedural-soft', color_mode: 'solid', color_animation: 'none', color_stops: [], rotation: 0
		});
		synthetic.id = options.id || 'soft';
		synthetic.color = color;
		synthetic.color_b = color;
		synthetic.blur = blur;
		synthetic.opacity = alpha;
		drawOrb(ctx, synthetic, { x: x, y: y, rx: radius, ry: radius }, scale || 1, 0, 0, options);
	}

	function releaseSprites(owner) {
		if (!owner) return;
		var prefix = owner + '|';
		for (var key in spriteCache) {
			if (Object.prototype.hasOwnProperty.call(spriteCache, key) && key.indexOf(prefix) === 0) {
				spritePixels -= spriteCache[key].pixels;
				spriteCache[key].canvas.width = 1;
				spriteCache[key].canvas.height = 1;
				delete spriteCache[key];
			}
		}
	}

	// Map a config blend mode to a valid canvas globalCompositeOperation.
	// 'normal' is a CSS keyword, not a canvas op — assigning it is silently
	// ignored by the browser, so translate it to 'source-over' (standard alpha
	// compositing: an opaque upper orb fully covers lower ones, partial opacity
	// blends proportionally). Unknown values fall back to 'source-over'.
	var CANVAS_BLEND_OPS = {
		'normal': 'source-over',
		'source-over': 'source-over',
		'screen': 'screen',
		'multiply': 'multiply',
		'overlay': 'overlay',
		'lighten': 'lighten',
		'darken': 'darken',
		'hard-light': 'hard-light',
		'soft-light': 'soft-light',
		'color-dodge': 'color-dodge',
		'color-burn': 'color-burn',
	};

	var blendSupport = {};
	function blendOp(ctx, mode) {
		var op = CANVAS_BLEND_OPS[mode] || 'source-over';
		if (!ctx || op === 'source-over') return op;
		if (blendSupport[op] !== undefined) return blendSupport[op] ? op : 'source-over';
		var previous = ctx.globalCompositeOperation;
		try {
			ctx.globalCompositeOperation = op;
			blendSupport[op] = ctx.globalCompositeOperation === op;
			ctx.globalCompositeOperation = previous;
		} catch (e) {
			blendSupport[op] = false;
		}
		return blendSupport[op] ? op : 'source-over';
	}

	window.CMXRCore = {
		blendOp: blendOp,
		createPointerTracker: createPointerTracker,
		createLocalInputTracker: createLocalInputTracker,
		createPRNG: createPRNG,
		SimplexNoise: SimplexNoise,
		responsiveKey: responsiveKey,
		hashSeed: hashSeed,
		resolvePx: resolvePx,
		pxToUnit: pxToUnit,
		computeOrbScale: computeOrbScale,
		computeOrbPos: computeOrbPos,
		drawOrb: drawOrb,
		drawSoftOrb: drawSoftOrb,
		releaseSprites: releaseSprites,
		anchorFactors: anchorFactors,
	};
})();

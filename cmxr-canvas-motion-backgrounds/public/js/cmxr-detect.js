/* CMXR — Lazy asset detection and ordered runtime loading. */
(function () {
	'use strict';

	if (window.__cmxrDetectRan) return;
	window.__cmxrDetectRan = true;

	var cfgEl = document.getElementById('cmxr-config');
	if (!cfgEl) return;

	var cfg;
	try { cfg = JSON.parse(cfgEl.textContent || cfgEl.innerHTML); } catch (e) { return; }
	if (!cfg || !cfg.animations || !cfg.animations.length) return;

	var debug = !!(cfg.settings && (cfg.settings.debugMode || cfg.settings.wpDebug || cfg.settings.scriptDebug));
	window.CMXRDebug = window.CMXRDebug || {
		enabled: debug,
		log: function () { if (this.enabled && window.console) console.log.apply(console, arguments); },
		warn: function () { if (this.enabled && window.console) console.warn.apply(console, arguments); },
		error: function () { if (this.enabled && window.console) console.error.apply(console, arguments); },
	};

	window.CMXRAnimations = cfg.animations;
	window.CMXRSettings = cfg.settings || {};

	function targetFor(animation) {
		return Number(animation.config_version || 1) === 2
			? (animation.target && animation.target.mode === 'id' ? animation.target.selector : '')
			: animation.animation_id;
	}

	function matchedAnimations() {
		var matches = [];
		for (var i = 0; i < cfg.animations.length; i++) {
			var target = targetFor(cfg.animations[i]);
			if (target && document.getElementById(target)) matches.push(cfg.animations[i]);
		}
		return matches;
	}

	function hasStylesheet(url) {
		var resolver = document.createElement('a');
		resolver.href = url;
		var absolute = resolver.href;
		var links = document.getElementsByTagName('link');
		for (var i = 0; i < links.length; i++) if (links[i].href === absolute) return true;
		return false;
	}

	if (cfg.cssUrl && !hasStylesheet(cfg.cssUrl)) {
		var link = document.createElement('link');
		link.rel = 'stylesheet';
		link.href = cfg.cssUrl;
		link.setAttribute('data-cmxr-asset', 'styles');
		link.onerror = function () { window.CMXRDebug.error('[CMXR] Failed to load CSS:', cfg.cssUrl); };
		document.head.appendChild(link);
	}

	function existingScript(src) {
		var resolver = document.createElement('a');
		resolver.href = src;
		var absolute = resolver.href;
		var scripts = document.getElementsByTagName('script');
		for (var i = 0; i < scripts.length; i++) if (scripts[i].src === absolute) return scripts[i];
		return null;
	}

	function loadScript(src, label, isReady, next) {
		if (isReady()) { next(); return; }
		if (!src) {
			window.CMXRDebug.error('[CMXR] Missing ' + label + ' asset URL.');
			return;
		}
		var script = existingScript(src);
		var created = false;
		if (!script) {
			script = document.createElement('script');
			script.src = src;
			script.async = true;
			script.setAttribute('data-cmxr-asset', label);
			created = true;
		}
		function loaded() {
			script.setAttribute('data-cmxr-loaded', '1');
			if (isReady()) next();
			else window.CMXRDebug.error('[CMXR] ' + label + ' loaded without its runtime API.');
		}
		function failed() { window.CMXRDebug.error('[CMXR] Failed to load ' + label + ':', src); }
		if (script.getAttribute('data-cmxr-loaded') === '1') loaded();
		else {
			script.addEventListener('load', loaded, { once: true });
			script.addEventListener('error', failed, { once: true });
			if (created) document.head.appendChild(script);
		}
	}

	var injected = false;
	function injectEngine() {
		if (injected) return;
		injected = true;
		loadScript(cfg.coreUrl, 'core', function () { return !!window.CMXRCore; }, function () {
			loadScript(cfg.renderersUrl, 'renderers', function () { return !!window.CMXRRenderers; }, function () {
				loadScript(cfg.engineUrl, 'engine', function () { return !!(window.CMXR && window.CMXR.refresh); }, function () {
					window.CMXRDebug.log('[CMXR] Runtime ready for ' + matchedAnimations().length + ' animation(s).');
				});
			});
		});
	}

	// Bind rAF to window: a detached reference is called with `this === undefined` under
	// strict mode. Modern engines substitute the global per WebIDL, but legacy WebKit
	// throws — and cmxr-renderers.js already uses the bound form.
	var scheduleFrame = window.requestAnimationFrame
		? window.requestAnimationFrame.bind(window)
		: function (callback) { return setTimeout(callback, 50); };

	function waitForTarget() {
		if (!('MutationObserver' in window) || !document.body) { injectEngine(); return; }
		var pending = false;
		var attempts = 0;
		// A mistyped CSS ID means the target never appears. Without a cap this observer
		// would run getElementById per animation on every DOM mutation for the life of
		// the page.
		var MAX_ATTEMPTS = 600;
		var waiting = new MutationObserver(function () {
			if (pending) return;
			pending = true;
			scheduleFrame(function () {
				pending = false;
				if (++attempts > MAX_ATTEMPTS) {
					waiting.disconnect();
					window.CMXRDebug.warn('[CMXR] Gave up waiting for animation target(s) to appear.');
					return;
				}
				if (matchedAnimations().length) {
					waiting.disconnect();
					injectEngine();
				}
			});
		});
		waiting.observe(document.body, { childList: true, subtree: true });
	}

	function start() {
		var found = matchedAnimations();
		if (!found.length) { waitForTarget(); return; }
		if (!('IntersectionObserver' in window)) { injectEngine(); return; }
		var io = new IntersectionObserver(function (entries) {
			for (var i = 0; i < entries.length; i++) {
				if (entries[i].isIntersecting) {
					io.disconnect();
					injectEngine();
					return;
				}
			}
		}, { rootMargin: '200px' });
		for (var i = 0; i < found.length; i++) {
			var element = document.getElementById(targetFor(found[i]));
			if (element) io.observe(element);
		}
	}

	if (document.body) start();
	else document.addEventListener('DOMContentLoaded', start, { once: true });
})();

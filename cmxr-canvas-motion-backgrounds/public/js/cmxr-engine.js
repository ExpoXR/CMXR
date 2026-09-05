/* CMXR Engine — renderer bootstrap and dynamic DOM lifecycle. */
(function () {
	'use strict';

	var animations = window.CMXRAnimations || [];
	var settings = window.CMXRSettings || {};
	var Renderers = window.CMXRRenderers;
	var Debug = window.CMXRDebug || { log: function () {}, error: function () {} };
	if (!Renderers) {
		Debug.error('[CMXR] Renderer registry not loaded.');
		return;
	}

	var live = [];
	var observer = null;
	var scanTimer = 0;
	var destroyed = false;

	function targetFor(config) {
		if (Number(config.config_version || 1) === 2) {
			if (!config.target || config.target.mode !== 'id') return '';
			return config.target.selector || '';
		}
		return config.animation_id || '';
	}

	function effectFor(config) {
		return Number(config.config_version || 1) === 2 ? config.effect_type : 'layered-shapes';
	}

	function initAnimation(element, config) {
		if (element.__cmxrReady || element.__cmxrFailed) return;
		var effectType = effectFor(config);
		if (!Renderers.has(effectType)) return;
		try {
			var instance = Renderers.create(effectType, element, config, {
				environment: 'frontend',
				dprCap: settings.dprCap === undefined || settings.dprCap === null ? 1.75 : settings.dprCap,
				ioThreshold: settings.ioThresh === undefined || settings.ioThresh === null ? 0.01 : settings.ioThresh,
				debug: !!(settings.debugMode || settings.wpDebug || settings.scriptDebug),
			});
			element.__cmxrReady = true;
			element.__cmxrDispose = function () {
				if (instance) instance.destroy();
				instance = null;
				element.__cmxrReady = false;
				delete element.__cmxrDispose;
			};
			live.push(element);
			Debug.log('[CMXR] Initialized #' + targetFor(config), { effect: effectType });
		} catch (error) {
			// Mark the element permanently failed. scan() runs on every DOM mutation, so
			// without this a renderer that always throws would be retried indefinitely.
			element.__cmxrReady = false;
			element.__cmxrFailed = true;
			Debug.error('[CMXR] Renderer failed:', effectType, error);
		}
	}

	function scan() {
		if (destroyed) return;
		for (var i = live.length - 1; i >= 0; i--) {
			if (!document.documentElement.contains(live[i])) {
				if (typeof live[i].__cmxrDispose === 'function') live[i].__cmxrDispose();
				live.splice(i, 1);
			}
		}
		for (var animationIndex = 0; animationIndex < animations.length; animationIndex++) {
			var config = animations[animationIndex];
			var target = targetFor(config);
			if (!target) continue;
			var element = document.getElementById(target);
			if (element) initAnimation(element, config);
		}
	}

	function scheduleScan() {
		if (destroyed || scanTimer) return;
		scanTimer = setTimeout(function () {
			scanTimer = 0;
			scan();
		}, 100);
	}

	function destroyAll() {
		if (destroyed) return;
		destroyed = true;
		if (scanTimer) clearTimeout(scanTimer);
		scanTimer = 0;
		if (observer) observer.disconnect();
		observer = null;
		for (var i = live.length - 1; i >= 0; i--) {
			if (typeof live[i].__cmxrDispose === 'function') live[i].__cmxrDispose();
		}
		live.length = 0;
		window.removeEventListener('pagehide', onPageHide);
		window.removeEventListener('pageshow', onPageShow);
	}

	function onPageHide(event) {
		if (!event.persisted) destroyAll();
	}

	function onPageShow() {
		if (!destroyed) scheduleScan();
	}

	function init() {
		if (destroyed) return;
		scan();
		if ('MutationObserver' in window && document.body) {
			observer = new MutationObserver(function (mutations) {
				for (var i = 0; i < mutations.length; i++) {
					if (mutations[i].addedNodes.length || mutations[i].removedNodes.length) {
						scheduleScan();
						return;
					}
				}
			});
			observer.observe(document.body, { childList: true, subtree: true });
		}
		window.addEventListener('pagehide', onPageHide);
		window.addEventListener('pageshow', onPageShow);
	}

	window.CMXR = window.CMXR || {};
	window.CMXR.refresh = scheduleScan;

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
	else init();
})();

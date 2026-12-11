/* CMXR — Admin Dashboard JS */
(function () {
	'use strict';

	var api = window.CMXRAdmin || {};
	var restUrl = api.restUrl || '';
	var nonce = api.nonce || '';
	var strings = api.strings || {};
	var DEBUG = !!api.debugMode;
	var Renderers = window.CMXRRenderers;

	window.CMXRDebug = window.CMXRDebug || {
		enabled: DEBUG,
		log: function () {
			if (!this.enabled || !window.console) return;
			console.log.apply(console, arguments);
		},
		warn: function () {
			if (!this.enabled || !window.console) return;
			console.warn.apply(console, arguments);
		},
		error: function () {
			if (!this.enabled || !window.console) return;
			console.error.apply(console, arguments);
		},
	};

	function cmxrText(key, fallback) {
		return strings[key] || fallback;
	}

	function apiFetch(path, method, body, requestOptions) {
		requestOptions = requestOptions || {};
		return fetch(restUrl + path, {
			method: method || 'GET',
			headers: {
				'Content-Type': 'application/json',
				'X-WP-Nonce': nonce,
			},
			body: body ? JSON.stringify(body) : undefined,
			signal: requestOptions.signal,
		}).then(function (response) {
			return response.text().then(function (text) {
				var data = {};
				try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { message: text }; }
				if (!response.ok) {
					data.status = response.status;
					throw data;
				}
				return data;
			});
		});
	}

	function showRequestError(error) {
		if (error && error.name === 'AbortError') return;
		showNotice((error && error.message) || cmxrText('requestFailed', 'Request failed.'), true);
	}

	function showNotice(msg, isError) {
		var el = document.createElement('div');
		el.className = 'cmxr-notice' + (isError ? ' error' : '');
		el.textContent = msg;
		document.body.appendChild(el);
		requestAnimationFrame(function () { el.classList.add('show'); });
		setTimeout(function () {
			el.classList.remove('show');
			setTimeout(function () { el.remove(); }, 300);
		}, 2600);
	}

	function init() {
		initTemplateLibrary();

		// Copy ID buttons
		document.querySelectorAll('.cmxr-copy-btn').forEach(function (btn) {
			btn.addEventListener('click', function () {
				var text = btn.getAttribute('data-copy');
				if (navigator.clipboard) {
					navigator.clipboard.writeText(text).then(function () {
						showNotice(cmxrText('copied', 'Copied:') + ' ' + text);
					});
				} else {
					var ta = document.createElement('textarea');
					ta.value = text;
					document.body.appendChild(ta);
					ta.select();
					document.execCommand('copy');
					ta.remove();
					showNotice(cmxrText('copied', 'Copied:') + ' ' + text);
				}
			});
		});

		// Toggle active
		document.querySelectorAll('.cmxr-toggle-btn').forEach(function (btn) {
			btn.addEventListener('click', function () {
				var postId = btn.getAttribute('data-post-id');
				apiFetch('/animations/' + postId + '/toggle', 'POST').then(function (data) {
					if (data.id) {
						btn.classList.toggle('is-active', data.active);
						btn.textContent = data.active ? cmxrText('active', 'Active') : cmxrText('inactive', 'Inactive');
						showNotice(data.active ? cmxrText('animationActivated', 'Animation activated.') : cmxrText('animationDeactivated', 'Animation deactivated.'));
					}
				}).catch(showRequestError);
			});
		});

		// Duplicate
		document.querySelectorAll('.cmxr-duplicate-btn').forEach(function (btn) {
			btn.addEventListener('click', function () {
				var postId = btn.getAttribute('data-post-id');
				apiFetch('/animations/' + postId + '/duplicate', 'POST').then(function (data) {
					if (data.id) {
						showNotice(data.status === 'draft'
							? cmxrText('duplicatedDraft', 'Duplicated as an inactive draft: you cannot publish. Reloading...')
							: cmxrText('duplicatedReloading', 'Duplicated as inactive. Reloading...'));
						setTimeout(function () { location.reload(); }, data.status === 'draft' ? 2500 : 800);
					}
				}).catch(showRequestError);
			});
		});

		// Delete
		document.querySelectorAll('.cmxr-delete-btn').forEach(function (btn) {
			btn.addEventListener('click', function () {
				var msg = btn.getAttribute('data-confirm') || 'Delete this animation?';
				if (!confirm(msg)) return;
				var postId = btn.getAttribute('data-post-id');
				apiFetch('/animations/' + postId, 'DELETE').then(function (data) {
					if (data.deleted) {
						var row = btn.closest('tr');
						if (row) row.remove();
						showNotice(cmxrText('animationDeleted', 'Animation deleted.'));
					}
				}).catch(showRequestError);
			});
		});

		// Debug page — toggle JSON blocks
		document.querySelectorAll('.cmxr-debug-toggle-json').forEach(function (btn) {
			btn.addEventListener('click', function () {
				var targetId = btn.getAttribute('data-target');
				var target = document.getElementById(targetId);
				if (!target) return;
				var isHidden = target.classList.contains('is-hidden');
				target.classList.toggle('is-hidden', !isHidden);
				btn.textContent = isHidden ? cmxrText('hideConfig', 'Hide Config') : cmxrText('showConfig', 'Show Config');
			});
		});

		// Preview buttons
		document.querySelectorAll('.cmxr-preview-btn').forEach(function (btn) {
			btn.addEventListener('click', function () {
				var postId = btn.getAttribute('data-post-id');
				var title  = btn.getAttribute('data-title') || 'Preview';
				openPreviewModal(postId, title);
			});
		});
	}

	// Canonical slug rule, shared with configurator.js via window.CMXRAdminUtils so the
	// two screens cannot drift apart on what a valid animation ID looks like.
	function slugify(value, fallback) {
		var slug = String(value == null ? '' : value)
			.toLowerCase()
			.trim()
			.replace(/[^a-z0-9\-_]+/g, '-')   // non-alphanumerics -> hyphen
			.replace(/-+/g, '-')              // collapse repeats
			.replace(/^[-_]+|[-_]+$/g, '');   // trim leading/trailing separators
		return slug || (fallback || '');
	}

	window.CMXRAdminUtils = window.CMXRAdminUtils || {};
	window.CMXRAdminUtils.slugify = slugify;

	function initTemplateLibrary() {
		var library = document.getElementById('cmxr-template-library');
		if (!library) return;
		var dialog = document.getElementById('cmxr-template-dialog');
		var title = document.getElementById('cmxr-template-title');
		var target = document.getElementById('cmxr-template-target');
		var create = document.getElementById('cmxr-template-create');
		var cancel = document.getElementById('cmxr-template-cancel');
		var error = dialog.querySelector('.cmxr-template-dialog-error');
		var selected = '';
		var targetOwned = false;
		var opener = null;

		function close() {
			dialog.hidden = true;
			selected = '';
			error.textContent = '';
			if (opener) opener.focus();
		}

		document.querySelectorAll('.cmxr-use-template').forEach(function (button) {
			button.addEventListener('click', function () {
				opener = button;
				selected = button.getAttribute('data-template-slug');
				var templateTitle = button.getAttribute('data-template-title') || 'New Animation';
				title.value = templateTitle;
				target.value = slugify(selected, 'cmxr-animation');
				targetOwned = false;
				dialog.hidden = false;
				title.focus();
				title.select();
			});
		});

		title.addEventListener('input', function () {
			if (!targetOwned) target.value = slugify(title.value, 'cmxr-animation');
		});
		target.addEventListener('input', function () { targetOwned = true; });
		cancel.addEventListener('click', close);
		dialog.querySelector('.cmxr-template-dialog-backdrop').addEventListener('click', close);
		document.addEventListener('keydown', function (event) {
			if (!dialog.hidden && event.key === 'Escape') close();
		});

		create.addEventListener('click', function () {
			var name = title.value.trim();
			var token = target.value.trim();
			if (!name || !/^[A-Za-z][A-Za-z0-9_-]{0,99}$/.test(token)) {
				error.textContent = cmxrText('enterNameTarget', 'Enter a name and a CSS ID beginning with a letter.');
				return;
			}
			create.disabled = true;
			error.textContent = '';
			apiFetch('/animations', 'POST', { title: name, template_slug: selected, target: token })
				.then(function (data) {
					if (!data || !data.id) throw data || {};
					window.location.href = 'admin.php?page=cmxr-edit&id=' + data.id;
				})
				.catch(function (data) {
					create.disabled = false;
					error.textContent = (data && data.message) || cmxrText('createFailed', 'Could not create animation.');
				});
		});
	}

	/* ------------------------------------------------------------------ */
	/* Preview Modal                                                        */
	/* ------------------------------------------------------------------ */

	var _modalRenderer = null;
	var _modalRequestId = 0;
	var _modalController = null;

	function injectPreviewModal() {
		if (document.getElementById('cmxr-dash-modal')) return;
		var el = document.createElement('div');
		el.id = 'cmxr-dash-modal';
		el.innerHTML =
			'<div id="cmxr-dash-modal-backdrop"></div>' +
			'<div id="cmxr-dash-modal-inner" role="dialog" aria-modal="true" aria-labelledby="cmxr-dash-modal-title">' +
				'<div id="cmxr-dash-modal-header">' +
					'<span id="cmxr-dash-modal-title"></span>' +
					'<div id="cmxr-dash-modal-bg-row">' +
						'<input type="color" id="cmxr-dash-modal-bg-hex" value="#ffffff" title="Background color">' +
						'<input type="text"  id="cmxr-dash-modal-bg-text" value="transparent" placeholder="rgba()">' +
						'<button id="cmxr-dash-modal-bg-transparent" class="button button-small cmxr-preview-btn" title="Transparent">Reset</button>' +
					'</div>' +
					'<button id="cmxr-dash-modal-close" title="Close">&times;</button>' +
				'</div>' +
				'<div id="cmxr-dash-modal-canvas-wrap">' +
					'<canvas id="cmxr-dash-modal-canvas" aria-hidden="true"></canvas>' +
					'<div id="cmxr-dash-modal-loading">Loading&hellip;</div>' +
				'</div>' +
			'</div>';
		document.body.appendChild(el);

		document.getElementById('cmxr-dash-modal-close').addEventListener('click', closePreviewModal);
		document.getElementById('cmxr-dash-modal-backdrop').addEventListener('click', closePreviewModal);
		document.addEventListener('keydown', function (e) {
			if (e.key === 'Escape') closePreviewModal();
		});

		var bgHex   = document.getElementById('cmxr-dash-modal-bg-hex');
		var bgText  = document.getElementById('cmxr-dash-modal-bg-text');
		var bgTransp = document.getElementById('cmxr-dash-modal-bg-transparent');
		bgHex.addEventListener('input', function () {
			bgText.value = bgHex.value;
			applyModalBg(bgHex.value);
		});
		bgText.addEventListener('input', function () {
			var v = bgText.value.trim() || 'transparent';
			applyModalBg(v);
			if (/^#[0-9a-f]{6}$/i.test(v)) bgHex.value = v;
		});
		if (bgTransp) {
			bgTransp.addEventListener('click', function () {
				bgText.value = 'transparent';
				applyModalBg('transparent');
			});
		}
	}

	function applyModalBg(val) {
		var wrap = document.getElementById('cmxr-dash-modal-canvas-wrap');
		if (wrap) wrap.style.background = val;
	}

	function closePreviewModal() {
		_modalRequestId++;
		if (_modalController) _modalController.abort();
		_modalController = null;
		var modal = document.getElementById('cmxr-dash-modal');
		if (modal) modal.style.display = 'none';
		if (_modalRenderer) { _modalRenderer.destroy(); _modalRenderer = null; }
	}

	function openPreviewModal(postId, title) {
		injectPreviewModal();
		var requestId = ++_modalRequestId;
		if (_modalController) _modalController.abort();
		_modalController = typeof AbortController !== 'undefined' ? new AbortController() : null;
		if (_modalRenderer) { _modalRenderer.destroy(); _modalRenderer = null; }
		var modal   = document.getElementById('cmxr-dash-modal');
		var titleEl = document.getElementById('cmxr-dash-modal-title');
		var loading = document.getElementById('cmxr-dash-modal-loading');
		if (titleEl) titleEl.textContent = title;
		if (loading) {
			loading.style.display = 'flex';
			loading.textContent = cmxrText('loading', 'Loading…');
		}
		modal.style.display = 'flex';

		apiFetch('/animations/' + postId, 'GET', null, { signal: _modalController ? _modalController.signal : undefined }).then(function (data) {
			if (requestId !== _modalRequestId || modal.style.display === 'none') return;
			if (!data || !data.config) return;
			var cfg = data.config;
			var bg  = (cfg.global && cfg.global.preview_bg) || 'transparent';
			applyModalBg(bg);
			var bgHex  = document.getElementById('cmxr-dash-modal-bg-hex');
			var bgText = document.getElementById('cmxr-dash-modal-bg-text');
			if (bgText) bgText.value = bg;
			if (bgHex && /^#[0-9a-f]{6}$/i.test(bg)) bgHex.value = bg;
			if (loading) loading.style.display = 'none';
			startModalPreview(cfg, requestId);
		}).catch(function (error) {
			if (requestId !== _modalRequestId || (error && error.name === 'AbortError')) return;
			if (loading) {
				loading.style.display = 'flex';
				loading.textContent = (error && error.message) || cmxrText('previewFailed', 'Preview failed.');
			}
		});
	}

	/* ---- Mini preview (shared CMXRCore rendering, with interactivity) ---- */

	function startModalPreview(config, requestId) {
		if (requestId !== _modalRequestId) return;
		if (_modalRenderer) { _modalRenderer.destroy(); _modalRenderer = null; }

		var canvas = document.getElementById('cmxr-dash-modal-canvas');
		var wrap = document.getElementById('cmxr-dash-modal-canvas-wrap');
		if (!canvas || !wrap || !Renderers) return;

		// cmxr-admin depends on cmxr-renderers, so the shared engine is always
		// present; it owns the rAF loop, canvas sizing, DPR and pointer tracking.
		var effectType = Number(config.config_version || 1) === 2 ? config.effect_type : 'layered-shapes';
		if (!Renderers.has(effectType)) return;
		_modalRenderer = Renderers.create(effectType, wrap, config, {
			environment: 'dashboard',
			canvas: canvas,
			dprCap: 1.75,
			debug: DEBUG,
		});
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	} else {
		init();
	}
})();

<?php
if ( ! defined( 'ABSPATH' ) ) exit;

class CMXR_Admin {

	const ICON = 'cmxr/motion';

	/** Icon API exists from WP 7.1; older versions skip this and use the data URI. */
	public function register_icons() {
		if ( ! function_exists( 'wp_register_icon_collection' ) ) return;
		wp_register_icon_collection( 'cmxr', array(
			'label' => __( 'CMXR', 'cmxr-canvas-motion-backgrounds' ),
		) );
		wp_register_icon( self::ICON, array(
			'label'     => __( 'Motion Background', 'cmxr-canvas-motion-backgrounds' ),
			'file_path' => CMXR_PLUGIN_DIR . 'assets/icons/motion.svg',
		) );
	}

	private static function menu_icon() {
		// add_menu_page() accepts icon names only from 7.2, the release that added
		// wp_is_valid_icon_name(). 7.1 can register an icon but not show it here.
		if ( function_exists( 'wp_is_valid_icon_name' ) && WP_Icons_Registry::get_instance()->is_registered( self::ICON ) ) {
			return self::ICON;
		}
		// Core's svg-painter rewrites fill="…" to match the admin colour scheme.
		$svg = file_get_contents( CMXR_PLUGIN_DIR . 'assets/icons/motion.svg' );
		return 'data:image/svg+xml;base64,' . base64_encode( str_replace( 'currentColor', '#a7aaad', $svg ) );
	}

	public function add_menu_pages() {
		add_menu_page(
			__( 'CMXR', 'cmxr-canvas-motion-backgrounds' ),
			__( 'CMXR', 'cmxr-canvas-motion-backgrounds' ),
			'edit_posts',
			'cmxr',
			array( new CMXR_Dashboard(), 'render' ),
			self::menu_icon(),
			30
		);

		add_submenu_page(
			'cmxr',
			__( 'Animations', 'cmxr-canvas-motion-backgrounds' ),
			__( 'Animations', 'cmxr-canvas-motion-backgrounds' ),
			'edit_posts',
			'cmxr'
			// No callback — same slug as parent, parent's callback handles rendering
		);

		add_submenu_page(
			'cmxr',
			__( 'New Animation', 'cmxr-canvas-motion-backgrounds' ),
			__( 'New Animation', 'cmxr-canvas-motion-backgrounds' ),
			'edit_posts',
			'cmxr-new',
			array( new CMXR_Configurator(), 'render' )
		);

		add_submenu_page(
			'cmxr',
			__( 'Settings', 'cmxr-canvas-motion-backgrounds' ),
			__( 'Settings', 'cmxr-canvas-motion-backgrounds' ),
			'manage_options',
			'cmxr-settings',
			array( new CMXR_Settings(), 'render' )
		);

		// Diagnostics page — only registered when the plugin's Debug Mode is on.
		$settings = get_option( 'cmxr_settings', array() );
		if ( ! empty( $settings['debug_mode'] ) ) {
			add_submenu_page(
				'cmxr',
				__( 'Debug', 'cmxr-canvas-motion-backgrounds' ),
				__( 'Debug', 'cmxr-canvas-motion-backgrounds' ),
				'manage_options',
				'cmxr-debug',
				array( new CMXR_Debug(), 'render' )
			);
		}

		add_submenu_page(
			'cmxr',
			__( 'ExploreXR', 'cmxr-canvas-motion-backgrounds' ),
			__( 'ExploreXR', 'cmxr-canvas-motion-backgrounds' ),
			'edit_posts',
			'cmxr-explorexr',
			array( new CMXR_ExploreXR(), 'render' )
		);

		// Hidden page for editing an existing animation (no submenu entry)
		add_submenu_page(
			'',
			__( 'Edit Animation', 'cmxr-canvas-motion-backgrounds' ),
			'',
			'edit_posts',
			'cmxr-edit',
			array( new CMXR_Configurator(), 'render' )
		);
	}

	/**
	 * Admin page hook suffixes (= current_screen IDs) owned by CMXR.
	 */
	private static function page_hooks() {
		return array(
			'toplevel_page_cmxr',
			'cmxr_page_cmxr-new',
			'cmxr_page_cmxr-settings',
			'cmxr_page_cmxr-debug',
			'cmxr_page_cmxr-explorexr',
			'admin_page_cmxr-edit',
		);
	}

	/**
	 * Screens that actually render a canvas, and therefore need the ~1.7k lines of
	 * cmxr-core.js + cmxr-renderers.js: the dashboard (preview modal) and the two
	 * configurator screens. Settings, Debug and the ExploreXR promo page do not.
	 */
	private static function canvas_page_hooks() {
		return array(
			'toplevel_page_cmxr',
			'cmxr_page_cmxr-new',
			'admin_page_cmxr-edit',
		);
	}

	public function enqueue_assets( $hook ) {
		if ( ! in_array( $hook, self::page_hooks(), true ) ) return;

		// The canvas bundle is only needed where something actually renders; admin.js
		// guards its window.CMXRRenderers use, so it loads fine without it elsewhere.
		$needs_canvas = in_array( $hook, self::canvas_page_hooks(), true );

		wp_enqueue_style(
			'cmxr-admin',
			CMXR_PLUGIN_URL . 'admin/css/admin.css',
			array(),
			CMXR_VERSION
		);

		if ( $needs_canvas ) {
			// Shared rendering core (math + canvas helpers) used by previews
			wp_register_script(
				'cmxr-core',
				CMXR_PLUGIN_URL . 'public/js/cmxr-core.js',
				array(),
				CMXR_VERSION,
				true
			);

			wp_register_script(
				'cmxr-renderers',
				CMXR_PLUGIN_URL . 'public/js/cmxr-renderers.js',
				array( 'cmxr-core' ),
				CMXR_VERSION,
				true
			);
		}

		wp_enqueue_script(
			'cmxr-admin',
			CMXR_PLUGIN_URL . 'admin/js/admin.js',
			$needs_canvas ? array( 'cmxr-renderers' ) : array(),
			CMXR_VERSION,
			true
		);

		$settings = get_option( 'cmxr_settings', array() );
		wp_localize_script( 'cmxr-admin', 'CMXRAdmin', array(
			'restUrl'   => esc_url_raw( rest_url( 'cmxr/v1' ) ),
			'nonce'     => wp_create_nonce( 'wp_rest' ),
			'version'   => CMXR_VERSION,
			// Keeps configurator.js from hardcoding the schema's px position limits.
			'posPxMax'  => array(
				'center' => CMXR_Schema::POS_PX_MAX_CENTER,
				'edge'   => CMXR_Schema::POS_PX_MAX_EDGE,
			),
			'debugMode' => ! empty( $settings['debug_mode'] ),
			'strings'   => array(
				'save'                  => __( 'Save', 'cmxr-canvas-motion-backgrounds' ),
				'saving'                => __( 'Saving...', 'cmxr-canvas-motion-backgrounds' ),
				'saved'                 => __( 'Saved', 'cmxr-canvas-motion-backgrounds' ),
				'savedStatus'           => __( 'Saved!', 'cmxr-canvas-motion-backgrounds' ),
				'error'                 => __( 'Error', 'cmxr-canvas-motion-backgrounds' ),
				'errorSaving'           => __( 'Error saving.', 'cmxr-canvas-motion-backgrounds' ),
				'newAnimation'          => __( 'New Animation', 'cmxr-canvas-motion-backgrounds' ),
				'copied'                => __( 'Copied:', 'cmxr-canvas-motion-backgrounds' ),
				'animationActivated'    => __( 'Animation activated.', 'cmxr-canvas-motion-backgrounds' ),
				'animationDeactivated'  => __( 'Animation deactivated.', 'cmxr-canvas-motion-backgrounds' ),
				'active'                => __( 'Active', 'cmxr-canvas-motion-backgrounds' ),
				'inactive'              => __( 'Inactive', 'cmxr-canvas-motion-backgrounds' ),
				'duplicatedReloading'   => __( 'Duplicated as inactive. Reloading...', 'cmxr-canvas-motion-backgrounds' ),
				'duplicatedDraft'       => __( 'Duplicated as an inactive draft: you cannot publish. Reloading...', 'cmxr-canvas-motion-backgrounds' ),
				'animationDeleted'      => __( 'Animation deleted.', 'cmxr-canvas-motion-backgrounds' ),
				'hideConfig'            => __( 'Hide Config', 'cmxr-canvas-motion-backgrounds' ),
				'showConfig'            => __( 'Show Config', 'cmxr-canvas-motion-backgrounds' ),
				'custom'                => __( 'Custom', 'cmxr-canvas-motion-backgrounds' ),
				'fill'                  => __( 'Fill', 'cmxr-canvas-motion-backgrounds' ),
				'enterNameTarget'       => __( 'Enter a name and a CSS ID beginning with a letter.', 'cmxr-canvas-motion-backgrounds' ),
				'createFailed'          => __( 'Could not create animation.', 'cmxr-canvas-motion-backgrounds' ),
				'resetTemplateConfirm'  => __( 'Reset all template settings? Name, target, and active status stay unchanged.', 'cmxr-canvas-motion-backgrounds' ),
				'defaultsRestored'      => __( 'Template defaults restored. Save to apply.', 'cmxr-canvas-motion-backgrounds' ),
				'defaultsLoadFailed'    => __( 'Could not load template defaults.', 'cmxr-canvas-motion-backgrounds' ),
				'pause'                 => __( 'Pause', 'cmxr-canvas-motion-backgrounds' ),
				'resume'                => __( 'Resume', 'cmxr-canvas-motion-backgrounds' ),
				'loading'               => __( 'Loading…', 'cmxr-canvas-motion-backgrounds' ),
				'requestFailed'         => __( 'Request failed.', 'cmxr-canvas-motion-backgrounds' ),
				'previewFailed'         => __( 'Preview failed.', 'cmxr-canvas-motion-backgrounds' ),
			),
		) );

		// Configurator pages get extra assets
		if ( in_array( $hook, array( 'cmxr_page_cmxr-new', 'admin_page_cmxr-edit' ), true ) ) {
			wp_enqueue_style(
				'cmxr-configurator',
				CMXR_PLUGIN_URL . 'admin/css/configurator.css',
				array( 'cmxr-admin', 'wp-color-picker' ),
				CMXR_VERSION
			);

			wp_enqueue_script(
				'cmxr-configurator',
				CMXR_PLUGIN_URL . 'admin/js/configurator.js',
				// configurator.js reads window.CMXRRenderers as well as CMXRCore; declare the
				// renderers handle explicitly instead of relying on cmxr-admin's dep chain.
				array( 'cmxr-admin', 'cmxr-renderers', 'wp-color-picker', 'jquery-ui-sortable' ),
				CMXR_VERSION,
				true
			);
		}
	}
}

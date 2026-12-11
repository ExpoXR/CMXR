<?php
if ( ! defined( 'ABSPATH' ) ) exit;

class CMXR_Settings {

	const OPTION_KEY = 'cmxr_settings';

	private static $hooked = false;

	public function __construct() {
		if ( ! self::$hooked ) {
			self::$hooked = true;
			add_action( 'admin_init', array( $this, 'register_settings' ) );
			add_action( 'admin_post_cmxr_clear_cache', array( $this, 'handle_clear_cache' ) );
			add_action( 'admin_post_cmxr_export',      array( $this, 'handle_export' ) );
			add_action( 'admin_post_cmxr_import',      array( $this, 'handle_import' ) );
		}
	}

	public function register_settings() {
		register_setting(
			'cmxr_settings_group',
			self::OPTION_KEY,
			array(
				'sanitize_callback' => array( $this, 'sanitize' ),
			)
		);

		add_settings_section(
			'cmxr_performance',
			__( 'Performance', 'cmxr-canvas-motion-backgrounds' ),
			null,
			'cmxr-settings'
		);

		add_settings_field(
			'dpr_cap',
			__( 'Device Pixel Ratio Cap', 'cmxr-canvas-motion-backgrounds' ),
			array( $this, 'field_dpr_cap' ),
			'cmxr-settings',
			'cmxr_performance'
		);

		add_settings_field(
			'intersection_threshold',
			__( 'IntersectionObserver Threshold', 'cmxr-canvas-motion-backgrounds' ),
			array( $this, 'field_io_threshold' ),
			'cmxr-settings',
			'cmxr_performance'
		);

		add_settings_section(
			'cmxr_defaults',
			__( 'Default Animation Values', 'cmxr-canvas-motion-backgrounds' ),
			null,
			'cmxr-settings'
		);

		add_settings_field(
			'default_speed',
			__( 'Default Speed', 'cmxr-canvas-motion-backgrounds' ),
			array( $this, 'field_default_speed' ),
			'cmxr-settings',
			'cmxr_defaults'
		);

		add_settings_field(
			'default_safe_margin',
			__( 'Default Safe Margin (%)', 'cmxr-canvas-motion-backgrounds' ),
			array( $this, 'field_default_safe_margin' ),
			'cmxr-settings',
			'cmxr_defaults'
		);

		add_settings_field(
			'default_blend_mode',
			__( 'Default Blend Mode', 'cmxr-canvas-motion-backgrounds' ),
			array( $this, 'field_default_blend_mode' ),
			'cmxr-settings',
			'cmxr_defaults'
		);

		add_settings_section(
			'cmxr_debug_section',
			__( 'Developer', 'cmxr-canvas-motion-backgrounds' ),
			null,
			'cmxr-settings'
		);

		add_settings_field(
			'debug_mode',
			__( 'Debug Mode', 'cmxr-canvas-motion-backgrounds' ),
			array( $this, 'field_debug_mode' ),
			'cmxr-settings',
			'cmxr_debug_section'
		);
	}

	public function sanitize( $input ) {
		$allowed_blend = CMXR_Schema::BLEND_MODES;
		$blend_mode    = $input['default_blend_mode'] ?? 'normal';

		return array(
			'dpr_cap'                => max( 1.0, min( 3.0, (float) ( $input['dpr_cap'] ?? 1.75 ) ) ),
			'intersection_threshold' => max( 0.01, min( 1.0, (float) ( $input['intersection_threshold'] ?? 0.01 ) ) ),
			'debug_mode'             => ! empty( $input['debug_mode'] ),
			'default_speed'          => max( 0.1, min( 10.0, (float) ( $input['default_speed'] ?? 1.0 ) ) ),
			'default_safe_margin'    => max( 0, min( 30, (int) ( $input['default_safe_margin'] ?? 5 ) ) ),
			'default_blend_mode'     => in_array( $blend_mode, $allowed_blend, true ) ? $blend_mode : 'normal',
		);
	}

	public function render() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You do not have permission to access this page.', 'cmxr-canvas-motion-backgrounds' ) );
		}
		include CMXR_PLUGIN_DIR . 'templates/admin/settings.php';
	}

	// -------------------------------------------------------------------------
	// Tool handlers
	// -------------------------------------------------------------------------

	public function handle_clear_cache() {
		check_admin_referer( 'cmxr_clear_cache' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You do not have permission to perform this action.', 'cmxr-canvas-motion-backgrounds' ) );
		}

		delete_transient( 'cmxr_active_configs' );

		wp_safe_redirect( add_query_arg( 'cmxr_notice', 'cache_cleared', admin_url( 'admin.php?page=cmxr-settings' ) ) );
		exit;
	}

	public function handle_export() {
		check_admin_referer( 'cmxr_export' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You do not have permission to perform this action.', 'cmxr-canvas-motion-backgrounds' ) );
		}

		$posts = get_posts( array(
			'post_type'   => 'cmxr_animation',
			'post_status' => array( 'publish', 'draft' ),
			'numberposts' => -1,
		) );

		$animations = array();
		foreach ( $posts as $post ) {
			$raw    = get_post_meta( $post->ID, '_cmxr_config', true );
			$config = $raw ? json_decode( $raw, true ) : array();
			$animations[] = array(
				'title'  => $post->post_title,
				'status' => $post->post_status,
				'config' => $config,
			);
		}

		$payload  = array(
			'plugin'      => 'cmxr',
			'version'     => CMXR_VERSION,
			'export_version' => 2,
			'exported_at' => gmdate( 'Y-m-d\TH:i:s\Z' ),
			'animations'  => $animations,
		);
		$filename = 'cmxr-export-' . gmdate( 'Y-m-d' ) . '.json';

		header( 'Content-Type: application/json; charset=utf-8' );
		header( 'Content-Disposition: attachment; filename="' . $filename . '"' );
		header( 'Cache-Control: no-cache, no-store, must-revalidate' );
		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- JSON encoded data, binary download, exit follows.
		echo wp_json_encode( $payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE );
		exit;
	}

	public function handle_import() {
		check_admin_referer( 'cmxr_import' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You do not have permission to perform this action.', 'cmxr-canvas-motion-backgrounds' ) );
		}

		$redirect_base = admin_url( 'admin.php?page=cmxr-settings' );

		// Read each $_FILES member individually so every value is sanitized at the point of
		// use — assigning the raw array would leave unsanitized input in a variable.
		// Reject anything that isn't a clean, plausibly-sized JSON upload before reading it:
		// file_get_contents() would otherwise pull an arbitrarily large file into memory.
		$max_bytes = 5 * MB_IN_BYTES;
		$error     = isset( $_FILES['cmxr_import_file']['error'] ) ? (int) $_FILES['cmxr_import_file']['error'] : UPLOAD_ERR_NO_FILE;
		$size      = isset( $_FILES['cmxr_import_file']['size'] ) ? (int) $_FILES['cmxr_import_file']['size'] : 0;
		$name      = isset( $_FILES['cmxr_import_file']['name'] )
			? sanitize_file_name( wp_unslash( $_FILES['cmxr_import_file']['name'] ) )
			: '';
		$extension = strtolower( pathinfo( $name, PATHINFO_EXTENSION ) );

		// tmp_name is a PHP-generated temp path, not user content. It must not be passed
		// through wp_unslash()/sanitize_*(), which would corrupt a Windows path; it is
		// validated with is_uploaded_file() instead.
		// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized, WordPress.Security.ValidatedSanitizedInput.MissingUnslash
		$tmp = isset( $_FILES['cmxr_import_file']['tmp_name'] ) ? $_FILES['cmxr_import_file']['tmp_name'] : '';

		if ( UPLOAD_ERR_OK !== $error || ! $tmp || ! is_uploaded_file( $tmp )
			|| $size <= 0 || $size > $max_bytes || 'json' !== $extension ) {
			wp_safe_redirect( add_query_arg( 'cmxr_notice', 'import_error', $redirect_base ) );
			exit;
		}

		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- reading uploaded tmp file.
		$raw = file_get_contents( $tmp );
		if ( ! $raw ) {
			wp_safe_redirect( add_query_arg( 'cmxr_notice', 'import_error', $redirect_base ) );
			exit;
		}

		$data = json_decode( $raw, true );
		if ( ! is_array( $data ) ) {
			wp_safe_redirect( add_query_arg( 'cmxr_notice', 'import_error', $redirect_base ) );
			exit;
		}
		if ( isset( $data['export_version'] ) && ! in_array( (int) $data['export_version'], array( 1, 2 ), true ) ) {
			wp_safe_redirect( add_query_arg( 'cmxr_notice', 'import_error', $redirect_base ) );
			exit;
		}

		// Accept both the export bundle format { animations: [...] } and a bare array.
		$animations = isset( $data['animations'] ) && is_array( $data['animations'] ) ? $data['animations'] : $data;

		$imported = 0;
		$failed   = 0;
		foreach ( $animations as $item ) {
			if ( ! is_array( $item ) || empty( $item['config'] ) ) {
				$failed++;
				continue;
			}
			$incoming = $item['config'];
			// A scalar config (or a scalar 'target' inside a v2 config) would fatal on the
			// array writes below, so reject/normalise the shape before touching it.
			if ( ! is_array( $incoming ) ) {
				$failed++;
				continue;
			}
			if ( 2 === (int) ( $incoming['config_version'] ?? 1 ) ) {
				if ( ! is_array( $incoming['target'] ?? null ) ) $incoming['target'] = array();
				$incoming['target']['selector'] = CMXR_CPT::unique_target_token( CMXR_CPT::config_target( $incoming ) );
			} else {
				$incoming['animation_id'] = CMXR_CPT::unique_target_token( CMXR_CPT::config_target( $incoming ) );
			}
			$clean = CMXR_CPT::sanitize_config( $incoming );
			if ( ! $clean ) {
				$failed++;
				continue;
			}
			$title   = sanitize_text_field( $item['title'] ?? __( 'Imported Animation', 'cmxr-canvas-motion-backgrounds' ) );
			$status  = ( isset( $item['status'] ) && 'draft' === $item['status'] ) ? 'draft' : 'publish';
			$post_id = wp_insert_post( array(
				'post_title'  => $title,
				'post_type'   => 'cmxr_animation',
				'post_status' => $status,
			), true );
			if ( is_wp_error( $post_id ) ) {
				$failed++;
				continue;
			}
			$encoded = wp_json_encode( $clean );
			$saved   = is_string( $encoded ) ? update_post_meta( $post_id, '_cmxr_config', $encoded ) : false;
			if ( false === $saved && get_post_meta( $post_id, '_cmxr_config', true ) !== $encoded ) {
				wp_delete_post( $post_id, true );
				$failed++;
				continue;
			}
			$imported++;
		}

		wp_safe_redirect( add_query_arg( array(
			'cmxr_notice'       => 'imported',
			'cmxr_import_count' => $imported,
			'cmxr_fail_count'   => $failed,
		), $redirect_base ) );
		exit;
	}

	// -------------------------------------------------------------------------
	// Field renderers
	// -------------------------------------------------------------------------

	public function field_dpr_cap() {
		$opts = get_option( self::OPTION_KEY, array() );
		$val  = $opts['dpr_cap'] ?? 1.75;
		printf(
			'<input type="number" name="%s[dpr_cap]" value="%s" min="1" max="3" step="0.25" class="small-text">
			<p class="description">%s</p>',
			esc_attr( self::OPTION_KEY ),
			esc_attr( $val ),
			esc_html__( 'Cap device pixel ratio to limit canvas size on high-density screens. Recommended: 1.75.', 'cmxr-canvas-motion-backgrounds' )
		);
	}

	public function field_io_threshold() {
		$opts = get_option( self::OPTION_KEY, array() );
		$val  = $opts['intersection_threshold'] ?? 0.01;
		printf(
			'<input type="number" name="%s[intersection_threshold]" value="%s" min="0.01" max="1" step="0.01" class="small-text">
			<p class="description">%s</p>',
			esc_attr( self::OPTION_KEY ),
			esc_attr( $val ),
			esc_html__( 'Visibility fraction required before animation starts. 0.01 = start when 1% visible.', 'cmxr-canvas-motion-backgrounds' )
		);
	}

	public function field_default_speed() {
		$opts = get_option( self::OPTION_KEY, array() );
		$val  = $opts['default_speed'] ?? 1.0;
		printf(
			'<input type="number" name="%s[default_speed]" value="%s" min="0.1" max="10" step="0.1" class="small-text">',
			esc_attr( self::OPTION_KEY ),
			esc_attr( $val )
		);
	}

	public function field_default_safe_margin() {
		$opts = get_option( self::OPTION_KEY, array() );
		$val  = $opts['default_safe_margin'] ?? 5;
		printf(
			'<input type="number" name="%s[default_safe_margin]" value="%s" min="0" max="30" step="1" class="small-text"> %%',
			esc_attr( self::OPTION_KEY ),
			esc_attr( $val )
		);
	}

	public function field_default_blend_mode() {
		$opts    = get_option( self::OPTION_KEY, array() );
		$current = $opts['default_blend_mode'] ?? 'normal';
		$modes   = CMXR_Schema::BLEND_MODES;
		echo '<select name="' . esc_attr( self::OPTION_KEY ) . '[default_blend_mode]">';
		foreach ( $modes as $mode ) {
			printf(
				'<option value="%s" %s>%s</option>',
				esc_attr( $mode ),
				selected( $current, $mode, false ),
				esc_html( $mode )
			);
		}
		echo '</select>';
	}

	public function field_debug_mode() {
		$opts = get_option( self::OPTION_KEY, array() );
		$val  = ! empty( $opts['debug_mode'] );
		printf(
			'<input type="checkbox" name="%s[debug_mode]" value="1" %s>
			<label>%s</label>',
			esc_attr( self::OPTION_KEY ),
			checked( $val, true, false ),
			esc_html__( 'Log engine debug info to the browser console and show the Debug page. WP_DEBUG does not affect this.', 'cmxr-canvas-motion-backgrounds' )
		);
	}
}

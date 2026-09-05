<?php
if ( ! defined( 'ABSPATH' ) ) exit;

class CMXR_Configurator {

	public function render() {
		if ( ! current_user_can( 'edit_posts' ) ) {
			wp_die( esc_html__( 'You do not have permission to access this page.', 'cmxr-canvas-motion-backgrounds' ) );
		}

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only display param, absint sanitizes.
		$post_id = isset( $_GET['id'] ) ? absint( $_GET['id'] ) : 0;
		$post    = $post_id ? get_post( $post_id ) : null;
		if ( $post_id && ( ! $post || 'cmxr_animation' !== $post->post_type ) ) {
			wp_die( esc_html__( 'Animation not found.', 'cmxr-canvas-motion-backgrounds' ), '', array( 'response' => 404 ) );
		}
		if ( $post && ! current_user_can( 'edit_post', $post->ID ) ) {
			wp_die( esc_html__( 'You do not have permission to edit this animation.', 'cmxr-canvas-motion-backgrounds' ), '', array( 'response' => 403 ) );
		}
		// A wrong post_type already died with a 404 above, so $post alone decides this.
		$is_new  = ! $post;
		$config  = array();
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only screen choice.
		$legacy_new = ! empty( $_GET['legacy'] );

		if ( $is_new && ! $legacy_new ) {
			$templates = CMXR_Template_Registry::metadata();
			include CMXR_PLUGIN_DIR . 'templates/admin/template-library.php';
			return;
		}

		if ( ! $is_new ) {
			$raw    = get_post_meta( $post->ID, '_cmxr_config', true );
			$config = $raw ? json_decode( $raw, true ) : array();
		}

		$settings = get_option( 'cmxr_settings', array() );

		if ( $is_new ) {
			$config = array(
				'animation_id' => '',
				'active'       => true,
				'global'       => array(
					'speed'       => (float) ( $settings['default_speed'] ?? 1.0 ),
					'safe_margin' => (int) ( $settings['default_safe_margin'] ?? 5 ),
					'blend_mode'  => $settings['default_blend_mode'] ?? 'normal',
					'interactivity' => array(
						'enabled'  => true,
						'mode'     => 'parallax',
						'strength' => 0.5,
						'radius'   => 30,
					),
				),
				'orbs' => array(),
			);
		}

		if ( ! $is_new && 2 === (int) ( $config['config_version'] ?? 1 ) ) {
			$template_definition = CMXR_Template_Registry::definition( $config['template_slug'] ?? '' );
			include CMXR_PLUGIN_DIR . 'templates/admin/configurator-procedural.php';
			return;
		}

		// Only the legacy layered-shapes editor renders a device frame, so build the
		// breakpoint list after the procedural screen has already returned.
		$breakpoints = array(
			array( 'key' => 'mobile',  'label' => 'Mobile',  'w' => 375,  'h' => 667  ),
			array( 'key' => 'tablet',  'label' => 'Tablet',  'w' => 768,  'h' => 1024 ),
			array( 'key' => 'desktop', 'label' => 'Desktop', 'w' => 1440, 'h' => 900  ),
		);
		if ( defined( 'ELEMENTOR_VERSION' ) ) {
			$bp_lg = (int) get_option( 'elementor_viewport_lg', 1025 );
			$bp_md = (int) get_option( 'elementor_viewport_md', 768  );
			$breakpoints[2]['w'] = $bp_lg;
			$breakpoints[1]['w'] = $bp_md;
		}

		include CMXR_PLUGIN_DIR . 'templates/admin/configurator.php';
	}
}

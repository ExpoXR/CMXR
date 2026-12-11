<?php
if ( ! defined( 'ABSPATH' ) ) exit;

class CMXR_REST {

	const NAMESPACE = 'cmxr/v1';

	public function register_routes() {
		register_rest_route( self::NAMESPACE, '/templates', array(
			'methods'             => WP_REST_Server::READABLE,
			'callback'            => array( $this, 'get_templates' ),
			'permission_callback' => array( $this, 'check_collection_permission' ),
		) );

		register_rest_route( self::NAMESPACE, '/templates/(?P<slug>[a-z0-9-]+)', array(
			'methods'             => WP_REST_Server::READABLE,
			'callback'            => array( $this, 'get_template' ),
			'permission_callback' => array( $this, 'check_collection_permission' ),
		) );

		register_rest_route( self::NAMESPACE, '/animations', array(
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_animations' ),
				'permission_callback' => array( $this, 'check_collection_permission' ),
			),
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'create_animation' ),
				'permission_callback' => array( $this, 'check_collection_permission' ),
			),
		) );

		register_rest_route( self::NAMESPACE, '/animations/(?P<id>\d+)', array(
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_animation' ),
				'permission_callback' => array( $this, 'check_read_item_permission' ),
			),
			array(
				'methods'             => WP_REST_Server::EDITABLE,
				'callback'            => array( $this, 'update_animation' ),
				'permission_callback' => array( $this, 'check_edit_item_permission' ),
			),
			array(
				'methods'             => WP_REST_Server::DELETABLE,
				'callback'            => array( $this, 'delete_animation' ),
				'permission_callback' => array( $this, 'check_delete_item_permission' ),
			),
		) );

		register_rest_route( self::NAMESPACE, '/animations/(?P<id>\d+)/duplicate', array(
			'methods'             => WP_REST_Server::CREATABLE,
			'callback'            => array( $this, 'duplicate_animation' ),
			// Duplicating reads the source post, so require edit access to it.
			'permission_callback' => array( $this, 'check_edit_item_permission' ),
		) );

		register_rest_route( self::NAMESPACE, '/animations/(?P<id>\d+)/toggle', array(
			'methods'             => WP_REST_Server::EDITABLE,
			'callback'            => array( $this, 'toggle_active' ),
			'permission_callback' => array( $this, 'check_edit_item_permission' ),
		) );
	}

	/**
	 * Collection routes (list / create): require the post type's management cap.
	 */
	public function check_collection_permission() {
		return current_user_can( 'edit_posts' );
	}

	public function check_read_item_permission( $request ) {
		return $this->current_user_can_for_item( (int) $request['id'], 'read_post' );
	}

	public function check_edit_item_permission( $request ) {
		return $this->current_user_can_for_item( (int) $request['id'], 'edit_post' );
	}

	public function check_delete_item_permission( $request ) {
		return $this->current_user_can_for_item( (int) $request['id'], 'delete_post' );
	}

	/**
	 * Enforce an object-level (meta) capability on a specific animation post.
	 * If the ID is missing or not a cmxr_animation, defer to the base management
	 * cap so the route handler can return a clean 404 rather than a 403.
	 */
	private function current_user_can_for_item( $id, $meta_cap ) {
		$post = get_post( $id );
		if ( ! $post || $post->post_type !== 'cmxr_animation' ) {
			return current_user_can( 'edit_posts' );
		}
		return current_user_can( $meta_cap, $id );
	}

	public function get_templates() {
		return rest_ensure_response( CMXR_Template_Registry::metadata() );
	}

	public function get_template( $request ) {
		$definition = CMXR_Template_Registry::definition( $request['slug'] );
		if ( ! $definition ) {
			return new WP_Error( 'not_found', __( 'Template not found.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 404 ) );
		}
		return rest_ensure_response( $definition );
	}

	public function get_animations( $request ) {
		$posts = get_posts( array(
			'post_type'              => 'cmxr_animation',
			'post_status'            => array( 'publish', 'draft' ),
			'numberposts'            => -1,
			'orderby'                => 'date',
			'order'                  => 'DESC',
			'no_found_rows'          => true,
			'update_post_term_cache' => false,
		) );

		$data = array();
		foreach ( $posts as $post ) {
			if ( ! current_user_can( 'edit_post', $post->ID ) ) continue;
			$data[] = $this->format_list_item( $post );
		}

		return rest_ensure_response( $data );
	}

	public function get_animation( $request ) {
		$post = get_post( (int) $request['id'] );
		if ( ! $post || $post->post_type !== 'cmxr_animation' ) {
			return new WP_Error( 'not_found', __( 'Animation not found.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 404 ) );
		}

		$raw    = get_post_meta( $post->ID, '_cmxr_config', true );
		$config = $raw ? json_decode( $raw, true ) : array();

		return rest_ensure_response( array(
			'id'     => $post->ID,
			'title'  => $post->post_title,
			'status' => $post->post_status,
			'config' => $config ?: new stdClass(),
		) );
	}

	public function create_animation( $request ) {
		$params = $request->get_json_params();
		$title  = sanitize_text_field( $params['title'] ?? '' );
		if ( ! $title ) {
			return new WP_Error( 'missing_title', __( 'Title is required.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 400 ) );
		}

		if ( ! empty( $params['template_slug'] ) ) {
			$default_config = CMXR_Template_Registry::instantiate(
				$params['template_slug'],
				$params['target'] ?? '',
				is_array( $params['overrides'] ?? null ) ? $params['overrides'] : array()
			);
			if ( is_wp_error( $default_config ) ) return $default_config;
		} else {
			$settings = get_option( 'cmxr_settings', array() );
			$default_config = array(
				'animation_id' => CMXR_CPT::unique_target_token( sanitize_title( $title ) ),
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
		$default_config = CMXR_CPT::sanitize_config( $default_config );
		if ( ! $default_config ) {
			return new WP_Error( 'invalid_config', __( 'Invalid default configuration.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 500 ) );
		}

		// wp_insert_post() performs no capability check, so gate publishing explicitly:
		// an active animation renders on every front-end page, and 'edit_posts' alone
		// (a Contributor) must not be enough to put one live.
		$status = current_user_can( 'publish_posts' ) ? 'publish' : 'draft';

		$post_id = wp_insert_post( array(
			'post_title'  => $title,
			'post_type'   => 'cmxr_animation',
			'post_status' => $status,
		), true );

		if ( is_wp_error( $post_id ) ) {
			return $post_id;
		}

		$saved = $this->save_config( $post_id, $default_config );
		if ( is_wp_error( $saved ) ) {
			wp_delete_post( $post_id, true );
			return $saved;
		}

		return rest_ensure_response( array(
			'id'     => $post_id,
			'title'  => $title,
			'status' => $status,
			'config' => $default_config,
		) );
	}

	public function update_animation( $request ) {
		$post = get_post( (int) $request['id'] );
		if ( ! $post || $post->post_type !== 'cmxr_animation' ) {
			return new WP_Error( 'not_found', __( 'Animation not found.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 404 ) );
		}

		$params = $request->get_json_params();

		$clean = null;
		if ( isset( $params['config'] ) ) {
			$clean = CMXR_CPT::sanitize_config( $params['config'] );
			if ( ! $clean ) {
				return new WP_Error( 'invalid_config', __( 'Invalid configuration.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 400 ) );
			}
			$target = CMXR_CPT::config_target( $clean );
			if ( CMXR_CPT::target_in_use( $target, $post->ID ) ) {
				return new WP_Error( 'target_conflict', __( 'Another animation already uses this target.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 400 ) );
			}
		}

		if ( isset( $params['title'] ) ) {
			$updated = wp_update_post( array(
				'ID'         => $post->ID,
				'post_title' => sanitize_text_field( $params['title'] ),
			), true );
			if ( is_wp_error( $updated ) ) return $updated;
		}
		if ( null !== $clean ) {
			$saved = $this->save_config( $post->ID, $clean );
			if ( is_wp_error( $saved ) ) return $saved;
		}

		return $this->get_animation( $request );
	}

	public function delete_animation( $request ) {
		$post = get_post( (int) $request['id'] );
		if ( ! $post || $post->post_type !== 'cmxr_animation' ) {
			return new WP_Error( 'not_found', __( 'Animation not found.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 404 ) );
		}

		$deleted = wp_delete_post( $post->ID, true );
		if ( ! $deleted ) {
			return new WP_Error( 'delete_failed', __( 'Animation could not be deleted.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 500 ) );
		}

		return rest_ensure_response( array( 'deleted' => true, 'id' => (int) $request['id'] ) );
	}

	public function duplicate_animation( $request ) {
		$post = get_post( (int) $request['id'] );
		if ( ! $post || $post->post_type !== 'cmxr_animation' ) {
			return new WP_Error( 'not_found', __( 'Animation not found.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 404 ) );
		}

		$raw    = get_post_meta( $post->ID, '_cmxr_config', true );
		$config = $raw ? json_decode( $raw, true ) : array();

		if ( ! is_array( $config ) || ! $config ) {
			return new WP_Error( 'invalid_config', __( 'Source animation configuration is invalid.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 400 ) );
		}

		// Same gate as create_animation(): wp_insert_post() checks no capability itself.
		$status = current_user_can( 'publish_posts' ) ? 'publish' : 'draft';
		// The copy's new target exists on no page yet, so it must not start out live.
		$config['active'] = false;

		/* translators: %s: title of the animation being duplicated. */
		$new_title = sprintf( __( '%s (Copy)', 'cmxr-canvas-motion-backgrounds' ), $post->post_title );
		$new_id    = wp_insert_post( array(
			'post_title'  => $new_title,
			'post_type'   => 'cmxr_animation',
			'post_status' => $status,
		), true );

		if ( is_wp_error( $new_id ) ) {
			return $new_id;
		}

		if ( 2 === (int) ( $config['config_version'] ?? 1 ) ) {
			// Guard the array write: a scalar 'target' in stored meta would fatal on PHP 8.
			if ( ! is_array( $config['target'] ?? null ) ) $config['target'] = array();
			$config['target']['selector'] = CMXR_CPT::unique_target_token( CMXR_CPT::config_target( $config ) . '-copy-' . $new_id );
		} else {
			// Suffix with the new post ID so repeated duplicates get unique IDs.
			$config['animation_id'] = CMXR_CPT::unique_target_token( sanitize_title( $post->post_title ) . '-copy-' . $new_id );
		}
		// Re-validate the copied config so stale/invalid data can't propagate.
		$clean = CMXR_CPT::sanitize_config( $config );
		if ( ! $clean ) {
			wp_delete_post( $new_id, true );
			return new WP_Error( 'invalid_config', __( 'Source animation configuration is invalid.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 400 ) );
		}
		$saved = $this->save_config( $new_id, $clean );
		if ( is_wp_error( $saved ) ) {
			wp_delete_post( $new_id, true );
			return $saved;
		}

		return rest_ensure_response( array(
			'id'     => $new_id,
			'title'  => $new_title,
			'status' => $status,
			'active' => false,
		) );
	}

	public function toggle_active( $request ) {
		$post = get_post( (int) $request['id'] );
		if ( ! $post || $post->post_type !== 'cmxr_animation' ) {
			return new WP_Error( 'not_found', __( 'Animation not found.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 404 ) );
		}

		$raw    = get_post_meta( $post->ID, '_cmxr_config', true );
		$config = $raw ? json_decode( $raw, true ) : array();
		if ( ! is_array( $config ) || ! $config ) {
			return new WP_Error( 'invalid_config', __( 'Animation configuration is invalid.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 400 ) );
		}

		$config['active'] = empty( $config['active'] );
		// Reject malformed stored data instead of writing it back.
		$clean = CMXR_CPT::sanitize_config( $config );
		if ( ! $clean ) {
			return new WP_Error( 'invalid_config', __( 'Animation configuration is invalid.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 400 ) );
		}
		$saved = $this->save_config( $post->ID, $clean );
		if ( is_wp_error( $saved ) ) return $saved;

		return rest_ensure_response( array(
			'id'     => $post->ID,
			'active' => $clean['active'],
		) );
	}

	private function save_config( $post_id, $config ) {
		$encoded = wp_json_encode( $config );
		if ( ! is_string( $encoded ) ) {
			return new WP_Error( 'encode_failed', __( 'Animation configuration could not be encoded.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 500 ) );
		}
		if ( get_post_meta( $post_id, '_cmxr_config', true ) === $encoded ) return true;
		$result = update_post_meta( $post_id, '_cmxr_config', $encoded );
		if ( false === $result && get_post_meta( $post_id, '_cmxr_config', true ) !== $encoded ) {
			return new WP_Error( 'save_failed', __( 'Animation configuration could not be saved.', 'cmxr-canvas-motion-backgrounds' ), array( 'status' => 500 ) );
		}
		return true;
	}

	private function format_list_item( $post ) {
		$raw    = get_post_meta( $post->ID, '_cmxr_config', true );
		$config = $raw ? json_decode( $raw, true ) : array();

		$is_v2 = 2 === (int) ( $config['config_version'] ?? 1 );
		$counts = $is_v2 ? ( $config['settings']['counts'] ?? array() ) : array();
		return array(
			'id'           => $post->ID,
			'title'        => $post->post_title,
			'animation_id' => CMXR_CPT::config_target( $config ),
			'active'       => ! empty( $config['active'] ),
			'orb_count'    => $is_v2 ? (int) ( $counts['desktop'] ?? 0 ) : count( is_array( $config['orbs'] ?? null ) ? $config['orbs'] : array() ),
			'counts'       => $counts,
			'config_version' => $is_v2 ? 2 : 1,
			'template_slug'  => $is_v2 ? ( $config['template_slug'] ?? '' ) : '',
			'effect_type'    => $is_v2 ? ( $config['effect_type'] ?? '' ) : 'layered-shapes',
			'status'       => $post->post_status,
		);
	}
}

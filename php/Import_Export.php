<?php
/**
 * For the import/export of custom plugin data.
 *
 * @package WPPIC
 */

namespace MediaRon\WPPIC;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Helper class for for plugin's options.
 */
class Import_Export {

	/**
	 * Fields for the custom plugin.
	 *
	 * @var array $fields Valid field types used for import/export.
	 */
	protected static $fields = array(
		'pluginIconUrl',
		'pluginBannerUrl',
		'name',
		'slug',
		'shortDescription',
		'url',
		'homepage',
		'downloadLink',
		'reviewsUrl',
		'version',
		'author',
		'authorProfile',
		'contributors',
		'requires',
		'requiresPHP',
		'tested',
		'rating',
		'numRatings',
		'downloaded',
		'activeInstalls',
		'lastUpdated',
		'screenshots',
	);

	/**
	 * Published screenshot attachments. Each item is id and url.
	 */
	const SCREENSHOTS_META = 'wppic_plugin_screenshots';

	/**
	 * Remote screenshot URLs still waiting to download.
	 */
	const SCREENSHOTS_PENDING_META = 'wppic_plugin_screenshots_pending';

	/**
	 * Screenshots downloaded for a replacement set, not yet published.
	 */
	const SCREENSHOTS_INCOMING_META = 'wppic_plugin_screenshots_incoming';

	/**
	 * Cron hook that continues a screenshot download queue.
	 */
	const SCREENSHOT_CRON_HOOK = 'wppic_sideload_plugin_screenshots';

	/**
	 * Maximum screenshots stored for one custom plugin.
	 */
	const SCREENSHOT_LIMIT = 16;

	/**
	 * Download attempts for one screenshot URL before it is marked failed.
	 */
	const SCREENSHOT_MAX_ATTEMPTS = 3;

	/**
	 * Seconds kept free so a worker can save the queue before PHP stops.
	 */
	const SCREENSHOT_TIME_RESERVE = 5;

	/**
	 * Identity of the screenshot queue currently allowed to write.
	 */
	const SCREENSHOTS_QUEUE_META = 'wppic_plugin_screenshots_queue';

	/**
	 * Screenshot URLs that used their download attempts.
	 */
	const SCREENSHOTS_FAILED_META = 'wppic_plugin_screenshots_failed';

	/**
	 * Increments when the published screenshot list changes.
	 */
	const SCREENSHOTS_REV_META = 'wppic_plugin_screenshots_rev';

	/**
	 * Setup the REST routes for the import/export.
	 */
	public static function setup_rest_routes() {
		add_action(
			'rest_api_init',
			function () {
				$options = Options::get_options();

				// Setup rest route for handling the import of custom plugin json.
				register_rest_route(
					'wppic/v1',
					'custom-plugins/import',
					array(
						'methods'             => 'POST',
						'callback'            => array( __CLASS__, 'rest_handle_import' ),
						'permission_callback' => array( __CLASS__, 'rest_check_permissions' ),
					)
				);

				// Setup rest route for handling the import of custom plugin from REST API URL.
				register_rest_route(
					'wppic/v1',
					'custom-plugins/import-from-rest',
					array(
						'methods'             => 'POST',
						'callback'            => array( __CLASS__, 'rest_handle_import_from_rest' ),
						'permission_callback' => array( __CLASS__, 'rest_check_permissions' ),
					)
				);

				// Setup rest route for handling the import of custom plugin from REST API URL.
				register_rest_route(
					'wppic/v1',
					'custom-plugins/import-from-rest/refresh',
					array(
						'methods'             => 'POST',
						'callback'            => array( __CLASS__, 'rest_handle_import_from_rest_refresh' ),
						'permission_callback' => array( __CLASS__, 'rest_check_permissions' ),
					)
				);

				if ( ! isset( $options['enable_rest_api'] ) || ! (bool) $options['enable_rest_api'] ) {
					return;
				}

				$slug_arg = array(
					'required'          => true,
					'validate_callback' => function ( $param ) {
						return ! empty( $param ) && preg_match( '/^[a-zA-Z0-9\-_]+$/', $param );
					},
					'sanitize_callback' => 'sanitize_text_field',
				);

				// Path passcode stays supported for URLs already copied to other sites.
				register_rest_route(
					'wppic/v1',
					'plugins/(?P<slug>[-_a-zA-Z0-9]+)/(?P<passcode>[-_a-zA-Z0-9]+)',
					array(
						'methods'             => 'GET',
						'callback'            => array( __CLASS__, 'rest_handle_get_plugin_json' ),
						'permission_callback' => array( __CLASS__, 'rest_check_get_plugin_json_permissions' ),
						'args'                => array(
							'slug'     => $slug_arg,
							'passcode' => $slug_arg,
						),
					)
				);

				// Same export, with the passcode in the X-WPPIC-Passcode header instead of the path.
				register_rest_route(
					'wppic/v1',
					'plugins/(?P<slug>[-_a-zA-Z0-9]+)',
					array(
						'methods'             => 'GET',
						'callback'            => array( __CLASS__, 'rest_handle_get_plugin_json' ),
						'permission_callback' => array( __CLASS__, 'rest_check_get_plugin_json_permissions' ),
						'args'                => array(
							'slug' => $slug_arg,
						),
					)
				);
			}
		);
	}

	/**
	 * Setup actions and filters.
	 */
	public static function setup_actions_and_filters() {
		// For adding custom plugin data (if enabled).
		add_filter( 'wppic_plugin_info', array( __CLASS__, 'maybe_add_custom_plugin_data' ), 10, 4 );

		// For updating plugin data from REST API.
		add_action( 'wppic_rest_api_update_plugin_data', array( __CLASS__, 'cron_rest_api_update_plugin_data' ) );
		add_action( self::SCREENSHOT_CRON_HOOK, array( __CLASS__, 'cron_sideload_plugin_screenshots' ) );
	}

	/**
	 * Cron job for updating plugin data from REST API.
	 *
	 * @param int $plugin_id The plugin ID.
	 */
	public static function cron_rest_api_update_plugin_data( $plugin_id ) {
		$post_id  = $plugin_id;
		$rest_url = get_post_meta( $post_id, 'restApiUrl', true );

		// Get the number of tries.
		$num_tries = absint( get_post_meta( $post_id, 'numTries', true ) );
		if ( $num_tries >= 3 ) {
			wp_clear_scheduled_hook( 'wppic_rest_api_update_plugin_data', array( $post_id ) );
			return;
		}

		// Get local post.
		$post = get_post( $post_id );
		if ( ! $post ) {
			return;
		}

		$response = wp_safe_remote_get( esc_url_raw( $rest_url ) );
		if ( is_wp_error( $response ) ) {
			return;
		}

		// Check error status code.
		if ( wp_remote_retrieve_response_code( $response ) !== 200 ) {
			return;
		}

		$payload = json_decode( $response['body'], true );

		$checksum         = $payload['checksum'];
		$items            = $payload['items'];
		$payload_checksum = 'sha256:' . hash( 'sha256', wp_json_encode( $items ) );

		if ( $checksum !== $payload_checksum ) {
			return new \WP_REST_Response( array( 'message' => 'Checksum mismatch' ), 400 );
		}

		// Store all errors here that are non-fatal and can be returned to the user.
		$errors       = array();
		$total_items  = count( $items );
		$current_item = 0;

		foreach ( $items as $item ) {
			$slug = $item['slug'];
			if ( ! self::check_plugin_slug( $slug ) || $slug !== $post->post_name ) {
				// translators: %s is the plugin slug.
				$errors[] = sprintf( __( 'Could not find plugin %s', 'wp-plugin-info-card' ), $slug );
				continue;
			}

			list( $item, $raw_screenshots, $remote_plugin_image_version ) = self::prepare_import_item( $item );

			// Exported data version, or the release version when an older export omits it.
			$custom_plugin_image_version = absint( get_post_meta( $post_id, 'restApiDataVersion', true ) );
			if ( $remote_plugin_image_version !== $custom_plugin_image_version ) { // very loose check.
				// Get the image vars.
				$plugin_icon_url   = $item['pluginIconUrl'];
				$plugin_banner_url = $item['pluginBannerUrl'];

				// Validate the URLs.
				$plugin_icon_url    = esc_url_raw( wp_http_validate_url( $plugin_icon_url ) );
				$plugin_banner_url  = esc_url_raw( wp_http_validate_url( $plugin_banner_url ) );
				$plugin_icon_url_id = null;
				if ( $plugin_icon_url ) {
					$plugin_icon_url_id = self::sideload_image( $plugin_icon_url );
					if ( ! is_wp_error( $plugin_icon_url_id ) ) {
						$item['pluginIconUrl']   = wp_get_attachment_url( $plugin_icon_url_id );
						$item['pluginIconUrlId'] = $plugin_icon_url_id;
					} else {
						$item['pluginIconUrl'] = '';
						// translators: %s is the plugin icon URL.
						$errors[] = sprintf( __( 'Error sideloading plugin icon: %s', 'wp-plugin-info-card' ), $plugin_icon_url_id->get_error_message() );
					}
				}

				if ( $plugin_banner_url ) {
					$plugin_banner_url_id = self::sideload_image( $plugin_banner_url );
					if ( ! is_wp_error( $plugin_banner_url_id ) ) {
						$item['pluginBannerUrl']   = wp_get_attachment_url( $plugin_banner_url_id );
						$item['pluginBannerUrlId'] = $plugin_banner_url_id;
					} else {
						$item['pluginBannerUrl'] = '';
						// translators: %s is the plugin banner URL.
						$errors[] = sprintf( __( 'Error sideloading plugin banner: %s', 'wp-plugin-info-card' ), $plugin_banner_url_id->get_error_message() );
					}
				}
				update_post_meta( $post_id, 'restApiDataVersion', $remote_plugin_image_version );
				// Try to set featured image.
				if ( ! is_wp_error( $plugin_icon_url_id ) && $plugin_icon_url_id ) {
					set_post_thumbnail( $post_id, $plugin_icon_url_id );
				}
				$screenshot_errors = self::queue_plugin_screenshots( $post_id, $raw_screenshots );
				if ( ! empty( $screenshot_errors ) ) {
					// phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log -- Cron has no admin UI, so download failures are written to the error log.
					error_log( 'WPPIC screenshot sideload: ' . implode( ' ', $screenshot_errors ) );
				}
			}

			++$current_item;

			// Screenshots are stored as attachment meta, not in the plugin JSON.
			unset( $item['screenshots'] );

			// Reconcile with fields.
			$item = array_intersect_key( $item, array_flip( self::$fields ) );

			/**
			 * Filter: wppic_import_custom_plugin_item.
			 *
			 * Filters the item prior to encoding. Use this to dynamically update ratings, downloads, etc.
			 *
			 * @param array $item The item to be imported.
			 *
			 * @return array The filtered item.
			 *
			 * @see self::$fields
			 */
			$item = apply_filters( 'wppic_import_custom_plugin_item', $item );

			$post_item_args = array(
				'ID'            => $post_id,
				'post_title'    => sanitize_text_field( $item['name'] ),
				'post_content'  => wp_json_encode( $item ),
				'post_modified' => gmdate( 'Y-m-d H:i:s', strtotime( $item['lastUpdated'] ) ),
			);

			$post_update_status = wp_update_post( $post_item_args );
			if ( is_wp_error( $post_update_status ) ) {
				// translators: %s is the error message.
				$errors[] = sprintf( __( 'Error updating custom plugin: %s', 'wp-plugin-info-card' ), $post_update_status->get_error_message() );
				continue;
			}
		}

		// If there are no errors, then we can update the plugin's last updated date.
		if ( empty( $errors ) ) {
			update_post_meta( $post_id, 'lastUpdated', gmdate( 'Y-m-d', time() ) );
			update_post_meta( $post_id, 'numTries', 0 );

			// Clear WPPIC Transient for plugin.
			delete_transient( sanitize_key( 'wppic_plugin_' . preg_replace( '/\-/', '_', $slug ) ) );
		} else {
			update_post_meta( $post_id, 'numTries', absint( get_post_meta( $post_id, 'numTries', true ) ) + 1 );
		}

		return null;
	}

	/**
	 * Maybe add custom plugin data.
	 *
	 * @param array  $wppic_data The existing plugin data.
	 * @param string $slug The plugin slug.
	 * @return array The plugin data.
	 */
	public static function maybe_add_custom_plugin_data( $wppic_data, $slug ) {
		$options = Options::get_options();
		if ( ! isset( $options['enable_custom_plugins'] ) || ! (bool) $options['enable_custom_plugins'] ) {
			return $wppic_data;
		}

		$custom_plugin = get_posts(
			array(
				'post_type'     => 'wppic_custom_plugins',
				'post_name__in' => array( sanitize_title( $slug ) ),
				'post_status'   => 'publish',
			)
		);
		if ( ! $custom_plugin ) {
			return $wppic_data;
		}
		$custom_plugin = $custom_plugin[0];

		$custom_plugin_data = Functions::sanitize_array_recursive( json_decode( $custom_plugin->post_content, true ) );

		// Get plugin name.
		$existing_data['name'] = esc_attr( $custom_plugin_data['name'] );

		// Get slug.
		$existing_data['slug'] = esc_attr( sanitize_title( $slug ) );

		// Get plugin version.
		$existing_data['version'] = esc_attr( $custom_plugin_data['version'] );

		// Get the required versions.
		$existing_data['requires']     = esc_attr( $custom_plugin_data['requires'] );
		$existing_data['requires_php'] = esc_attr( $custom_plugin_data['requiresPHP'] );

		// Get the short description from excerpt. Overwrite with readme later if needed.
		$existing_data['short_description'] = esc_attr( wp_kses_post( $custom_plugin_data['shortDescription'] ) );

		// Get the author and link to the download page for the plugin.
		$existing_data['author'] = esc_attr( $custom_plugin_data['author'] );

		// Get the author profile.
		$existing_data['author_profile'] = esc_url_raw( $custom_plugin_data['authorProfile'] );

		// Author/Download URL.
		$existing_data['homepage'] = esc_url_raw( $custom_plugin_data['homepage'] );

		// Set the download link to the download page.
		$existing_data['download_link'] = esc_url_raw( $custom_plugin_data['downloadLink'] );

		// Get the URL for the download.
		$existing_data['url'] = esc_url_raw( $custom_plugin_data['url'] );

		// Set last updated and mk.
		$last_updated_timestamp                   = strtotime( $custom_plugin_data['lastUpdated'] );
		$existing_data['last_updated']            = esc_attr( gmdate( 'Y-m-d', $last_updated_timestamp ) );
		$existing_data['last_updated_mk']         = esc_attr( gmdate( 'Y-m-d', $last_updated_timestamp ) );
		$existing_data['last_updated_human_time'] = human_time_diff( $last_updated_timestamp, current_datetime()->getTimestamp() );

		// Set the plugin added date.
		$existing_data['added'] = esc_attr( gmdate( 'Y-m-d', strtotime( $custom_plugin_data['lastUpdated'] ) ) );

		// Get total number of downloads for the plugin.
		$existing_data['downloaded'] = absint( $custom_plugin_data['downloaded'] );

		// Get the total number of active installs (active licenses) for the download.
		$existing_data['active_installs'] = absint( $custom_plugin_data['activeInstalls'] );

		// Get tested WordPress version.
		$existing_data['tested'] = esc_attr( $custom_plugin_data['tested'] );

		// Get contributors.
		$existing_data['contributors'] = esc_attr( $custom_plugin_data['contributors'] );

		// Get rating.
		$existing_data['rating'] = esc_attr( $custom_plugin_data['rating'] );

		// Get number of ratings.
		$existing_data['num_ratings'] = absint( $custom_plugin_data['numRatings'] );

		// Get the featured image URL which will be used for the icons. Format in array is 1x, 2x.
		$existing_data['icons'] = array(
			'1x' => Functions::get_plugin_url( 'assets/img/default-plugin-icon.png' ),
			'2x' => Functions::get_plugin_url( 'assets/img/default-plugin-icon.png' ),
		);
		$post_thumbnail_id      = get_post_thumbnail_id( $custom_plugin->ID );
		if ( $post_thumbnail_id ) {
			$featured_image = wp_get_attachment_image_src( $post_thumbnail_id );
			if ( $featured_image ) {
				$existing_data['icons'] = array(
					'1x' => esc_url_raw( $featured_image[0] ),
					'2x' => esc_url_raw( $featured_image[0] ),
				);
			}
		}

		// Get the plugin banners.
		$banner_high = $custom_plugin_data['pluginBannerUrl'] ?? Functions::get_plugin_url( 'assets/img/default-banner.png' );
		$banner_low  = $custom_plugin_data['pluginBannerUrl'] ?? Functions::get_plugin_url( 'assets/img/default-banner.png' );
		if ( $banner_high && $banner_low ) {
			$existing_data['banners'] = array(
				'high' => esc_url_raw( $banner_high ),
				'low'  => esc_url_raw( $banner_low ),
			);
		}

		// Set screenshots. An empty list keeps the carousel hidden.
		$existing_data['screenshots'] = self::get_screenshot_api_list( $custom_plugin->ID );
		$existing_data['ratings']     = esc_attr( $custom_plugin_data['rating'] );

		// Set reviews url.
		$existing_data['reviews_url'] = esc_url_raw( $custom_plugin_data['reviewsUrl'] ?? '' );

		// Set custom plugin flag.
		$existing_data['is_custom_plugin'] = true;
		$existing_data['is_edd']           = true; // Added in for legacy purposes.

		// Administrators may enqueue a refresh. Public lookups return the stored card and do not schedule cron.
		if ( current_user_can( 'manage_options' ) && isset( $options['ping_rest_api_interval'] ) ) {
			$ping_rest_api_interval = absint( $options['ping_rest_api_interval'] );

			// Get the post's last update date.
			$last_updated = get_post_field( 'post_modified', $custom_plugin->ID );

			// Get the days between now and last updated.
			$days_since_last_updated = absint( ( time() - strtotime( $last_updated ) ) / ( 60 * 60 * 24 ) );

			// If the days since last updated is greater than the ping interval, then we need to ping the REST API.
			if ( $days_since_last_updated > $ping_rest_api_interval ) {
				// Make sure there are no other cron jobs for this plugin.
				wp_clear_scheduled_hook( 'wppic_rest_api_update_plugin_data', array( $custom_plugin->ID ) );

				// Schedule the cron job.
				wp_schedule_single_event( time() + 10, 'wppic_rest_api_update_plugin_data', array( $custom_plugin->ID ) );
			}
		}

		return $existing_data;
	}

	/**
	 * Handle the export of a plugin's JSON.
	 *
	 * The permission callback is the gate. This repeats it so a later edit cannot
	 * serve the payload just because the callback ran.
	 *
	 * @param WP_REST_Request $request The request object.
	 * @return WP_REST_Response|\WP_Error The export payload, or a denial.
	 */
	public static function rest_handle_get_plugin_json( $request ) {
		$authorized = self::rest_check_get_plugin_json_permissions( $request );
		if ( true !== $authorized ) {
			if ( is_wp_error( $authorized ) ) {
				return $authorized;
			}
			return self::plugin_json_unavailable_error();
		}

		$slug   = sanitize_title( (string) $request->get_param( 'slug' ) );
		$plugin = self::get_published_custom_plugin( $slug );
		if ( ! $plugin ) {
			return self::plugin_json_unavailable_error();
		}

		$payload = self::generate_export_payload( array( $plugin->ID ) );
		if ( is_wp_error( $payload ) ) {
			return $payload;
		}

		return rest_ensure_response( $payload );
	}

	/**
	 * Authorize a public plugin JSON request.
	 *
	 * Unknown slugs, disabled plugins, bad passcodes, and callers over the
	 * failure limit for this slug all receive the same error.
	 *
	 * @param WP_REST_Request $request The request object.
	 * @return true|\WP_Error True when the passcode matches an enabled plugin.
	 */
	public static function rest_check_get_plugin_json_permissions( $request ) {
		$slug     = sanitize_title( (string) $request->get_param( 'slug' ) );
		$passcode = self::plugin_json_request_passcode( $request );

		// Reserve the attempt before comparing. A full bucket never reaches the passcode.
		if ( ! self::plugin_json_admit_attempt( $slug ) ) {
			return self::plugin_json_unavailable_error();
		}

		$plugin = self::get_published_custom_plugin( $slug );
		if ( ! $plugin ) {
			return self::plugin_json_unavailable_error();
		}

		$enabled_for_rest = sanitize_text_field( (string) get_post_meta( $plugin->ID, 'enableRestApi', true ) );
		$stored_passcode  = sanitize_text_field( (string) get_post_meta( $plugin->ID, 'restApiPasscode', true ) );
		$passcode_matches = '' !== $stored_passcode
			&& strlen( $stored_passcode ) === strlen( $passcode )
			&& hash_equals( $stored_passcode, $passcode );

		if ( 'true' !== $enabled_for_rest || ! $passcode_matches ) {
			return self::plugin_json_unavailable_error();
		}

		// A correct passcode does not consume the failure budget.
		self::plugin_json_release_attempt( $slug );

		return true;
	}

	/**
	 * Generic denial for the public plugin JSON route.
	 *
	 * @return \WP_Error Always the same code, message, and status.
	 */
	private static function plugin_json_unavailable_error() {
		return new \WP_Error(
			'wppic_plugin_json_unavailable',
			__( 'Plugin not found or not enabled for REST API', 'wp-plugin-info-card' ),
			array( 'status' => 404 )
		);
	}

	/**
	 * Passcode from the header when it is non-empty, otherwise from the path.
	 *
	 * @param WP_REST_Request $request The request object.
	 * @return string Sanitized passcode, or an empty string when none was sent.
	 */
	private static function plugin_json_request_passcode( $request ) {
		$header = $request->get_header( 'x_wppic_passcode' );
		if ( is_string( $header ) && '' !== $header ) {
			return sanitize_text_field( $header );
		}

		$path = $request->get_param( 'passcode' );
		if ( ! is_string( $path ) ) {
			return '';
		}

		return sanitize_text_field( $path );
	}

	/**
	 * Load one published custom plugin by slug.
	 *
	 * @param string $slug Post name.
	 * @return \WP_Post|null The plugin post, or null when it does not exist.
	 */
	private static function get_published_custom_plugin( $slug ) {
		if ( '' === $slug ) {
			return null;
		}

		$posts = get_posts(
			array(
				'post_type'              => 'wppic_custom_plugins',
				'name'                   => $slug,
				'post_status'            => 'publish',
				'posts_per_page'         => 1,
				'no_found_rows'          => true,
				'update_post_term_cache' => false,
			)
		);

		if ( empty( $posts ) ) {
			return null;
		}

		return $posts[0];
	}

	/**
	 * Reserve one passcode attempt for this caller and slug.
	 *
	 * The option value is a count. The 15-minute window is part of the option
	 * name, so an expired window is simply a different row. The increment is
	 * one statement, so concurrent requests cannot share a count.
	 *
	 * @param string $slug Sanitized plugin slug.
	 * @return bool True when this request may test a passcode.
	 */
	private static function plugin_json_admit_attempt( $slug ) {
		global $wpdb;

		self::plugin_json_delete_expired_attempts();

		$name = self::plugin_json_failure_key( $slug );

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- Atomic reservation in the options table. An object-cache read-modify-write would lose updates.
		$result = $wpdb->query(
			$wpdb->prepare(
				"INSERT INTO {$wpdb->options} (option_name, option_value, autoload) VALUES (%s, '1', 'no')
				ON DUPLICATE KEY UPDATE option_value = IF( option_value < %d, option_value + 1, option_value )",
				$name,
				5
			)
		);

		if ( false === $result ) {
			return false;
		}

		// 1 = inserted, 2 = updated, 0 = budget already full.
		return (int) $wpdb->rows_affected > 0;
	}

	/**
	 * Give back an attempt when the passcode matched.
	 *
	 * @param string $slug Sanitized plugin slug.
	 * @return void
	 */
	private static function plugin_json_release_attempt( $slug ) {
		global $wpdb;

		$name = self::plugin_json_failure_key( $slug );

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- Atomic rollback of one reserved attempt in the current window.
		$wpdb->query(
			$wpdb->prepare(
				"UPDATE {$wpdb->options} SET option_value = option_value - 1 WHERE option_name = %s AND option_value > 0",
				$name
			)
		);
	}

	/**
	 * Remove failure counters from windows that have already ended.
	 *
	 * @return void
	 */
	private static function plugin_json_delete_expired_attempts() {
		global $wpdb;

		$current_prefix = self::plugin_json_failure_prefix();

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- Deletes only this feature's expired counter rows.
		$wpdb->query(
			$wpdb->prepare(
				"DELETE FROM {$wpdb->options} WHERE option_name LIKE %s AND option_name < %s",
				$wpdb->esc_like( 'wppic_json_fail_' ) . '%',
				$current_prefix
			)
		);
	}

	/**
	 * Option name for one caller's failures against one slug in the current window.
	 *
	 * @param string $slug Sanitized plugin slug.
	 * @return string Option name.
	 */
	private static function plugin_json_failure_key( $slug ) {
		return self::plugin_json_failure_prefix() . md5( self::plugin_json_client_ip() . '|' . (string) $slug );
	}

	/**
	 * Name prefix for the current 15-minute failure window.
	 *
	 * The window number is zero-padded so older windows sort first and can be deleted by name.
	 *
	 * @return string Option name prefix, including the trailing underscore before the caller hash.
	 */
	private static function plugin_json_failure_prefix() {
		$window = (int) floor( time() / ( 15 * MINUTE_IN_SECONDS ) );

		return 'wppic_json_fail_' . sprintf( '%010d', $window ) . '_';
	}

	/**
	 * Connection address used only to separate failure counters.
	 *
	 * Forwarded-for headers are ignored. A missing address shares one bucket
	 * so those requests cannot skip the limit.
	 *
	 * @return string Validated IP, or an empty string when none was provided.
	 */
	private static function plugin_json_client_ip() {
		$remote_addr = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '';
		$ip          = filter_var( $remote_addr, FILTER_VALIDATE_IP );

		return is_string( $ip ) ? $ip : '';
	}

	/**
	 * Explain a failed request for a remote plugin export.
	 *
	 * @param array|\WP_Error $response Response from wp_safe_remote_get().
	 * @return \WP_REST_Response Error response for the import screen.
	 */
	private static function remote_rest_failure_response( $response ) {
		if ( is_wp_error( $response ) ) {
			return new \WP_REST_Response(
				array(
					'message' => sprintf(
						/* translators: %s: transport error message. */
						__( 'Could not reach the remote REST API: %s', 'wp-plugin-info-card' ),
						$response->get_error_message()
					),
				),
				400
			);
		}

		$code           = (int) wp_remote_retrieve_response_code( $response );
		$body           = json_decode( (string) wp_remote_retrieve_body( $response ), true );
		$remote_code    = '';
		$remote_message = '';
		if ( is_array( $body ) ) {
			if ( isset( $body['code'] ) && is_string( $body['code'] ) ) {
				$remote_code = sanitize_key( $body['code'] );
			}
			if ( isset( $body['message'] ) && is_string( $body['message'] ) ) {
				$remote_message = sanitize_text_field( $body['message'] );
			}
		}

		if ( 'rest_no_route' === $remote_code ) {
			$message = __( 'That URL is not a plugin export endpoint. On the source site, open Custom Plugin Cards, then Advanced Settings, and turn on Enable REST API. Then enable REST for this plugin and copy the URL again.', 'wp-plugin-info-card' );
		} elseif ( 'wppic_plugin_json_unavailable' === $remote_code ) {
			$message = __( 'The source site refused this plugin export. Check the passcode, and confirm REST is enabled for this plugin.', 'wp-plugin-info-card' );
		} elseif ( $remote_message ) {
			$message = sprintf(
				/* translators: 1: HTTP status code, 2: message from the remote site. */
				__( 'The remote REST API returned HTTP %1$d: %2$s', 'wp-plugin-info-card' ),
				$code,
				$remote_message
			);
		} else {
			$message = sprintf(
				/* translators: %d: HTTP status code. */
				__( 'The remote REST API returned HTTP %d.', 'wp-plugin-info-card' ),
				$code
			);
		}

		return new \WP_REST_Response( array( 'message' => $message ), 400 );
	}

	/**
	 * Read a remote plugin export, or return an error response.
	 *
	 * @param array|\WP_Error $response Response from wp_safe_remote_get().
	 * @return array|\WP_REST_Response Export payload, or an error response.
	 */
	private static function remote_plugin_export_payload( $response ) {
		if ( is_wp_error( $response ) || 200 !== (int) wp_remote_retrieve_response_code( $response ) ) {
			return self::remote_rest_failure_response( $response );
		}

		$payload = json_decode( (string) wp_remote_retrieve_body( $response ), true );
		if ( ! is_array( $payload ) || ! isset( $payload['checksum'], $payload['items'] ) || ! is_array( $payload['items'] ) ) {
			return new \WP_REST_Response(
				array(
					'message' => __( 'The remote URL did not return a plugin export.', 'wp-plugin-info-card' ),
				),
				400
			);
		}

		$payload_checksum = 'sha256:' . hash( 'sha256', wp_json_encode( $payload['items'] ) );
		if ( ! is_string( $payload['checksum'] ) || ! hash_equals( $payload_checksum, $payload['checksum'] ) ) {
			return new \WP_REST_Response(
				array(
					'message' => __( 'The remote plugin export failed its checksum check.', 'wp-plugin-info-card' ),
				),
				400
			);
		}

		return $payload;
	}

	/**
	 * Handle the import of custom plugins from a REST API URL.
	 *
	 * @param WP_REST_Request $request The request object.
	 * @return WP_REST_Response The response object.
	 */
	public static function rest_handle_import_from_rest( $request ) {
		$params   = $request->get_params();
		$rest_url = $params['restUrl'];

		$response = wp_safe_remote_get( esc_url_raw( $rest_url ) );
		$payload  = self::remote_plugin_export_payload( $response );
		if ( $payload instanceof \WP_REST_Response ) {
			return $payload;
		}

		$items = $payload['items'];

		// Store all errors here that are non-fatal and can be returned to the user.
		$errors       = array();
		$total_items  = count( $items );
		$current_item = 0;

		foreach ( $items as $item ) {
			$slug = $item['slug'];
			if ( self::check_plugin_slug( $slug ) ) {
				// translators: %s is the plugin slug.
				$errors[] = sprintf( __( 'Plugin slug %s already in use', 'wp-plugin-info-card' ), $slug );
				continue;
			}

			// Sanitize item fields and get into format.
			list( $item, $raw_screenshots, $data_version ) = self::prepare_import_item( $item );

			// Get the image vars.
			$plugin_icon_url   = $item['pluginIconUrl'];
			$plugin_banner_url = $item['pluginBannerUrl'];

			// Validate the URLs.
			$plugin_icon_url   = esc_url_raw( wp_http_validate_url( $plugin_icon_url ) );
			$plugin_banner_url = esc_url_raw( wp_http_validate_url( $plugin_banner_url ) );

			$plugin_icon_url_id = null;
			if ( $plugin_icon_url ) {
				$plugin_icon_url_id = self::sideload_image( $plugin_icon_url );
				if ( ! is_wp_error( $plugin_icon_url_id ) ) {
					$item['pluginIconUrl']   = wp_get_attachment_url( $plugin_icon_url_id );
					$item['pluginIconUrlId'] = $plugin_icon_url_id;
				} else {
					$item['pluginIconUrl'] = '';
					// translators: %s is the plugin icon URL.
					$errors[] = sprintf( __( 'Error sideloading plugin icon: %s', 'wp-plugin-info-card' ), $plugin_icon_url_id->get_error_message() );
				}
			}

			if ( $plugin_banner_url ) {
				$plugin_banner_url_id = self::sideload_image( $plugin_banner_url );
				if ( ! is_wp_error( $plugin_banner_url_id ) ) {
					$item['pluginBannerUrl']   = wp_get_attachment_url( $plugin_banner_url_id );
					$item['pluginBannerUrlId'] = $plugin_banner_url_id;
				} else {
					$item['pluginBannerUrl'] = '';
					// translators: %s is the plugin banner URL.
					$errors[] = sprintf( __( 'Error sideloading plugin banner: %s', 'wp-plugin-info-card' ), $plugin_banner_url_id->get_error_message() );
				}
			}

			++$current_item;

			// Reconcile with fields.
			$item = array_intersect_key( $item, array_flip( self::$fields ) );

			/**
			 * Filter: wppic_import_custom_plugin_item.
			 *
			 * Filters the item prior to encoding. Use this to dynamically update ratings, downloads, etc.
			 *
			 * @param array $item The item to be imported.
			 *
			 * @return array The filtered item.
			 *
			 * @see self::$fields
			 */
			$item = apply_filters( 'wppic_import_custom_plugin_item', $item );

			$post_item_args = array(
				'post_type'    => 'wppic_custom_plugins',
				'post_title'   => sanitize_text_field( $item['name'] ),
				'post_name'    => sanitize_title( $item['slug'] ),
				'post_status'  => 'publish',
				'post_content' => wp_json_encode( $item ),
			);

			$post_id = wp_insert_post( $post_item_args );
			if ( is_wp_error( $post_id ) ) {
				// translators: %s is the error message.
				$errors[] = sprintf( __( 'Error creating custom plugin: %s', 'wp-plugin-info-card' ), $post_id->get_error_message() );
				continue;
			} else {
				// Try to set featured image.
				if ( ! is_wp_error( $plugin_icon_url_id ) && $plugin_icon_url_id ) {
					set_post_thumbnail( $post_id, $plugin_icon_url_id );
				}

				// Set post as being from rest.
				update_post_meta( $post_id, 'isFromRest', true );
				update_post_meta( $post_id, 'restApiUrl', esc_url_raw( $rest_url ) );
				update_post_meta( $post_id, 'restApiDataVersion', $data_version );
				$errors = array_merge( $errors, self::queue_plugin_screenshots( $post_id, $raw_screenshots ) );
			}
		}

		return new \WP_REST_Response(
			array(
				'errors'       => $errors,
				'total_items'  => $total_items,
				'current_item' => $current_item,
			)
		);
	}

	/**
	 * Handle the refresh of custom plugins from a REST API URL.
	 *
	 * @param WP_REST_Request $request The request object.
	 * @return WP_REST_Response The response object.
	 */
	public static function rest_handle_import_from_rest_refresh( $request ) {
		$params   = $request->get_params();
		$post_id  = $params['postId'];
		$rest_url = get_post_meta( $post_id, 'restApiUrl', true );

		// Get local post.
		$post = get_post( $post_id );
		if ( ! $post ) {
			return new \WP_REST_Response( array( 'message' => 'Local Plugin not found' ), 404 );
		}

		$response = wp_safe_remote_get( esc_url_raw( $rest_url ) );
		$payload  = self::remote_plugin_export_payload( $response );
		if ( $payload instanceof \WP_REST_Response ) {
			return $payload;
		}

		$items = $payload['items'];

		// Store all errors here that are non-fatal and can be returned to the user.
		$errors       = array();
		$total_items  = count( $items );
		$current_item = 0;

		foreach ( $items as $item ) {
			$slug = $item['slug'];
			if ( ! self::check_plugin_slug( $slug ) || $slug !== $post->post_name ) {
				// translators: %s is the plugin slug.
				$errors[] = sprintf( __( 'Could not find plugin %s', 'wp-plugin-info-card' ), $slug );
				continue;
			}

			list( $item, $raw_screenshots, $data_version ) = self::prepare_import_item( $item );

			// Get the image vars.
			$plugin_icon_url   = $item['pluginIconUrl'];
			$plugin_banner_url = $item['pluginBannerUrl'];

			// Validate the URLs.
			$plugin_icon_url   = esc_url_raw( wp_http_validate_url( $plugin_icon_url ) );
			$plugin_banner_url = esc_url_raw( wp_http_validate_url( $plugin_banner_url ) );

			$plugin_icon_url_id = null;
			if ( $plugin_icon_url ) {
				$plugin_icon_url_id = self::sideload_image( $plugin_icon_url );
				if ( ! is_wp_error( $plugin_icon_url_id ) ) {
					$item['pluginIconUrl']   = wp_get_attachment_url( $plugin_icon_url_id );
					$item['pluginIconUrlId'] = $plugin_icon_url_id;
				} else {
					$item['pluginIconUrl'] = '';
					// translators: %s is the plugin icon URL.
					$errors[] = sprintf( __( 'Error sideloading plugin icon: %s', 'wp-plugin-info-card' ), $plugin_icon_url_id->get_error_message() );
				}
			}

			if ( $plugin_banner_url ) {
				$plugin_banner_url_id = self::sideload_image( $plugin_banner_url );
				if ( ! is_wp_error( $plugin_banner_url_id ) ) {
					$item['pluginBannerUrl']   = wp_get_attachment_url( $plugin_banner_url_id );
					$item['pluginBannerUrlId'] = $plugin_banner_url_id;
				} else {
					$item['pluginBannerUrl'] = '';
					// translators: %s is the plugin banner URL.
					$errors[] = sprintf( __( 'Error sideloading plugin banner: %s', 'wp-plugin-info-card' ), $plugin_banner_url_id->get_error_message() );
				}
			}

			++$current_item;

			// Reconcile with fields.
			$item = array_intersect_key( $item, array_flip( self::$fields ) );

			/**
			 * Filter: wppic_import_custom_plugin_item.
			 *
			 * Filters the item prior to encoding. Use this to dynamically update ratings, downloads, etc.
			 *
			 * @param array $item The item to be imported.
			 *
			 * @return array The filtered item.
			 *
			 * @see self::$fields
			 */
			$item = apply_filters( 'wppic_import_custom_plugin_item', $item );

			$post_item_args = array(
				'ID'            => $post_id,
				'post_title'    => sanitize_text_field( $item['name'] ),
				'post_content'  => wp_json_encode( $item ),
				'post_modified' => gmdate( 'Y-m-d H:i:s', strtotime( $item['lastUpdated'] ) ),
			);

			$post_update_status = wp_update_post( $post_item_args );
			if ( is_wp_error( $post_update_status ) ) {
				// translators: %s is the error message.
				$errors[] = sprintf( __( 'Error updating custom plugin: %s', 'wp-plugin-info-card' ), $post_update_status->get_error_message() );
				continue;
			} else {
				// Try to set featured image.
				if ( ! is_wp_error( $plugin_icon_url_id ) && $plugin_icon_url_id ) {
					set_post_thumbnail( $post_id, $plugin_icon_url_id );
				}

				// Reset the number of tries.
				update_post_meta( $post_id, 'numTries', 0 );
				update_post_meta( $post_id, 'restApiDataVersion', $data_version );

				// Clear WPPIC Transient for plugin.
				delete_transient( sanitize_key( 'wppic_plugin_' . preg_replace( '/\-/', '_', $slug ) ) );
				$errors = array_merge( $errors, self::queue_plugin_screenshots( $post_id, $raw_screenshots ) );
			}
		}

		return new \WP_REST_Response(
			array(
				'errors'       => $errors,
				'total_items'  => $total_items,
				'current_item' => $current_item,
			)
		);
	}

	/**
	 * Handle the import of custom plugins.
	 *
	 * @param WP_REST_Request $request The request object.
	 * @return WP_REST_Response The response object.
	 */
	public static function rest_handle_import( $request ) {
		$params    = $request->get_file_params();
		$json_file = $params['jsonFile'];

		$payload = json_decode( file_get_contents( $json_file['tmp_name'] ), true );

		$checksum         = $payload['checksum'];
		$items            = $payload['items'];
		$payload_checksum = 'sha256:' . hash( 'sha256', wp_json_encode( $items ) );

		if ( $checksum !== $payload_checksum ) {
			return new \WP_REST_Response( array( 'message' => 'Checksum mismatch' ), 400 );
		}

		// Store all errors here that are non-fatal and can be returned to the user.
		$errors       = array();
		$total_items  = count( $items );
		$current_item = 0;

		foreach ( $items as $item ) {
			$slug = $item['slug'];
			if ( self::check_plugin_slug( $slug ) ) {
				// translators: %s is the plugin slug.
				$errors[] = sprintf( __( 'Plugin slug %s already in use', 'wp-plugin-info-card' ), $slug );
				continue;
			}

			// Sanitize item fields and get into format.
			list( $item, $raw_screenshots, $data_version ) = self::prepare_import_item( $item );

			// Get the image vars.
			$plugin_icon_url   = $item['pluginIconUrl'];
			$plugin_banner_url = $item['pluginBannerUrl'];

			// Validate the URLs.
			$plugin_icon_url   = esc_url_raw( wp_http_validate_url( $plugin_icon_url ) );
			$plugin_banner_url = esc_url_raw( wp_http_validate_url( $plugin_banner_url ) );

			$plugin_icon_url_id = null;
			if ( $plugin_icon_url ) {
				$plugin_icon_url_id = self::sideload_image( $plugin_icon_url );
				if ( ! is_wp_error( $plugin_icon_url_id ) ) {
					$item['pluginIconUrl']   = wp_get_attachment_url( $plugin_icon_url_id );
					$item['pluginIconUrlId'] = $plugin_icon_url_id;
				} else {
					$item['pluginIconUrl'] = '';
					// translators: %s is the plugin icon URL.
					$errors[] = sprintf( __( 'Error sideloading plugin icon: %s', 'wp-plugin-info-card' ), $plugin_icon_url_id->get_error_message() );
				}
			}

			if ( $plugin_banner_url ) {
				$plugin_banner_url_id = self::sideload_image( $plugin_banner_url );
				if ( ! is_wp_error( $plugin_banner_url_id ) ) {
					$item['pluginBannerUrl']   = wp_get_attachment_url( $plugin_banner_url_id );
					$item['pluginBannerUrlId'] = $plugin_banner_url_id;
				} else {
					$item['pluginBannerUrl'] = '';
					// translators: %s is the plugin banner URL.
					$errors[] = sprintf( __( 'Error sideloading plugin banner: %s', 'wp-plugin-info-card' ), $plugin_banner_url_id->get_error_message() );
				}
			}

			++$current_item;

			// Reconcile with fields.
			$item = array_intersect_key( $item, array_flip( self::$fields ) );

			$post_item_args = array(
				'post_type'    => 'wppic_custom_plugins',
				'post_title'   => sanitize_text_field( $item['name'] ),
				'post_name'    => sanitize_title( $item['slug'] ),
				'post_status'  => 'publish',
				'post_content' => wp_json_encode( $item ),
			);

			$post_id = wp_insert_post( $post_item_args );
			if ( is_wp_error( $post_id ) ) {
				// translators: %s is the error message.
				$errors[] = sprintf( __( 'Error creating custom plugin: %s', 'wp-plugin-info-card' ), $post_id->get_error_message() );
				continue;
			} else {
				// Try to set featured image.
				if ( ! is_wp_error( $plugin_icon_url_id ) && $plugin_icon_url_id ) {
					set_post_thumbnail( $post_id, $plugin_icon_url_id );
				}
				update_post_meta( $post_id, 'restApiDataVersion', $data_version );
				$errors = array_merge( $errors, self::queue_plugin_screenshots( $post_id, $raw_screenshots ) );
			}
		}

		return new \WP_REST_Response(
			array(
				'errors'       => $errors,
				'total_items'  => $total_items,
				'current_item' => $current_item,
			)
		);
	}

	/**
	 * Sideload an image from a URL.
	 *
	 * @param string $url The URL of the image to sideload.
	 *
	 * @return int|WP_Error The attachment ID or WP_Error.
	 */
	private static function sideload_image( $url ) {
		$path      = (string) wp_parse_url( $url, PHP_URL_PATH );
		$extension = strtolower( (string) pathinfo( $path, PATHINFO_EXTENSION ) );

		if ( ! $extension ) {
			return new \WP_Error( 'invalid_url', __( 'File extension not found.', 'wp-plugin-info-card' ), array( 'status' => 400 ) );
		}
		$valid_extensions = Functions::get_supported_file_extensions();
		if ( ! in_array( $extension, $valid_extensions, true ) ) {
			return new \WP_Error(
				'invalid_url',
				sprintf(
					/* translators: %s is the file extension. */
					__( 'Invalid file extension: %s.', 'wp-plugin-info-card' ),
					$extension
				),
				array( 'status' => 400 )
			);
		}

		// Get the file.
		// Save the image to the media library.
		if ( ! function_exists( 'media_sideload_image' ) ) {
			require_once ABSPATH . 'wp-admin/includes/image.php';
			require_once ABSPATH . 'wp-admin/includes/file.php';
			require_once ABSPATH . 'wp-admin/includes/media.php';
		}
		$attachment_id = media_sideload_image( $url, 0, '', 'id' );

		return $attachment_id; // Returns the attachment ID or WP_Error.
	}

	/**
	 * Check if the plugin slug is already in use.
	 *
	 * @param string $slug The plugin slug to check.
	 *
	 * @return bool True if the plugin slug is already in use, false otherwise.
	 */
	private static function check_plugin_slug( $slug ) {
		// Try to get local slug from custom plugins post type.
		$maybe_custom_plugin_post = get_posts(
			array(
				'post_type' => 'wppic_custom_plugins',
				'name'      => sanitize_title( $slug ),
			)
		);
		$maybe_custom_slug        = '';
		if ( $maybe_custom_plugin_post ) {
			$maybe_custom_slug = $maybe_custom_plugin_post[0]->post_name;
		}

		return (bool) $maybe_custom_slug;
	}

	/**
	 * Check the permissions for the import/export.
	 *
	 * @return bool True if the user has the required permissions, false otherwise.
	 */
	public static function rest_check_permissions() {
		return current_user_can( 'manage_options' );
	}

	/**
	 * Generate the export payload for custom plugins.
	 *
	 * @param array $plugin_ids Array of plugin IDs to export.
	 *
	 * @return array|\WP_Error Payload data, or an error when a plugin cannot be exported.
	 */
	public static function generate_export_payload( $plugin_ids ) {

		$items_for_export = array();
		foreach ( $plugin_ids as $plugin_id ) {
			$custom_plugin = get_post( $plugin_id );
			if ( ! $custom_plugin ) {
				return new \WP_Error(
					'wppic_custom_plugin_not_found',
					__( 'Custom plugin not found', 'wp-plugin-info-card' ),
					array( 'status' => 404 )
				);
			}

			$custom_plugin_data = json_decode( $custom_plugin->post_content, true );
			if ( ! $custom_plugin_data ) {
				return new \WP_Error(
					'wppic_custom_plugin_data_not_found',
					__( 'Custom plugin data not found', 'wp-plugin-info-card' ),
					array( 'status' => 404 )
				);
			}

			$custom_plugin_data = Functions::sanitize_array_recursive( $custom_plugin_data );

			// Force fields as strings.
			$fields_to_ints = array(
				'numRatings',
				'downloaded',
				'activeInstalls',
			);
			foreach ( $fields_to_ints as $field ) {
				$custom_plugin_data[ $field ] = (int) $custom_plugin_data[ $field ];
			}

			// Reconcile with fields.
			$custom_plugin_data                       = array_intersect_key( $custom_plugin_data, array_flip( self::$fields ) );
			$custom_plugin_data['screenshots']        = self::get_screenshot_export_urls( $plugin_id );
			$custom_plugin_data['restApiDataVersion'] = absint( get_post_meta( $plugin_id, 'restApiDataVersion', true ) );

			$items_for_export[] = $custom_plugin_data;
		}

		$payload = array(
			'schema_version' => 1,
			'exported_by'    => 'wppic',
			'exported_at'    => gmdate( 'c' ),
			'items'          => $items_for_export,
		);

		$payload['checksum'] = 'sha256:' . hash( 'sha256', wp_json_encode( $payload['items'] ) );

		return $payload;
	}

	/**
	 * Published screenshot attachments for a custom plugin.
	 *
	 * @param int $post_id Custom plugin post ID.
	 *
	 * @return array List of id and url pairs.
	 */
	public static function get_stored_screenshots( $post_id ) {
		return self::sanitize_stored_screenshots( self::get_meta_list( $post_id, self::SCREENSHOTS_META ) );
	}

	/**
	 * How many remote screenshots are still queued.
	 *
	 * @param int $post_id Custom plugin post ID.
	 *
	 * @return int Pending URL count.
	 */
	public static function get_pending_screenshot_count( $post_id ) {
		return count( self::normalize_screenshot_urls( self::get_meta_list( $post_id, self::SCREENSHOTS_PENDING_META ) ) );
	}

	/**
	 * Screenshot list for the plugin info payload.
	 *
	 * @param int $post_id Custom plugin post ID.
	 *
	 * @return array Screenshot src and caption pairs, keyed from 1.
	 */
	public static function get_screenshot_api_list( $post_id ) {
		$list = array();
		foreach ( self::get_stored_screenshots( $post_id ) as $shot ) {
			$attachment_id = absint( $shot['id'] );
			$caption       = $attachment_id ? (string) get_post_field( 'post_excerpt', $attachment_id ) : '';
			$list[]        = array(
				'src'     => esc_url_raw( $shot['url'] ),
				'caption' => sanitize_text_field( $caption ),
			);
		}
		if ( empty( $list ) ) {
			return array();
		}
		return $list;
	}

	/**
	 * Image URLs exported with a custom plugin.
	 *
	 * @param int $post_id Custom plugin post ID.
	 *
	 * @return array Ordered URL list.
	 */
	public static function get_screenshot_export_urls( $post_id ) {
		$urls = array();
		foreach ( self::get_stored_screenshots( $post_id ) as $shot ) {
			if ( ! empty( $shot['url'] ) ) {
				$urls[] = esc_url_raw( $shot['url'] );
			}
		}
		return $urls;
	}

	/**
	 * Screenshot downloads that used every attempt.
	 *
	 * @param int $post_id Custom plugin post ID.
	 *
	 * @return array URL and message pairs.
	 */
	public static function get_failed_screenshots( $post_id ) {
		$clean = array();
		foreach ( self::get_meta_list( $post_id, self::SCREENSHOTS_FAILED_META ) as $item ) {
			if ( count( $clean ) >= self::SCREENSHOT_LIMIT ) {
				break;
			}
			if ( ! is_array( $item ) ) {
				continue;
			}
			$url = self::sanitize_screenshot_source( $item['url'] ?? '' );
			if ( ! $url ) {
				continue;
			}
			$clean[] = array(
				'url'     => $url,
				'message' => sanitize_text_field( (string) ( $item['message'] ?? '' ) ),
			);
		}
		return $clean;
	}

	/**
	 * Save screenshots chosen in the plugin editor.
	 *
	 * A local screenshot edit replaces the published list and cancels any download queue.
	 *
	 * @param int   $post_id Custom plugin post ID.
	 * @param mixed $raw     Submitted screenshot rows.
	 */
	public static function save_local_plugin_screenshots( $post_id, $raw ) {
		$post_id = absint( $post_id );
		if ( ! $post_id ) {
			return;
		}
		self::replace_screenshot_queue( $post_id );
		update_post_meta( $post_id, self::SCREENSHOTS_META, self::sanitize_stored_screenshots( $raw ) );
		delete_post_meta( $post_id, self::SCREENSHOTS_PENDING_META );
		delete_post_meta( $post_id, self::SCREENSHOTS_INCOMING_META );
		delete_post_meta( $post_id, self::SCREENSHOTS_FAILED_META );
		wp_clear_scheduled_hook( self::SCREENSHOT_CRON_HOOK, array( $post_id ) );
		self::clear_screenshot_transient( $post_id, true );
	}

	/**
	 * Queue remote screenshot URLs and download what fits in this request.
	 *
	 * A null list leaves stored screenshots alone. An explicit empty list clears them.
	 * A non-empty list that contains no valid image URLs leaves stored screenshots,
	 * pending work, and the cron event alone and returns a validation error.
	 * An unchanged importer-owned list is left in place, including any pending queue.
	 * Otherwise the published list stays in place until the queue finishes.
	 *
	 * @param int        $post_id Custom plugin post ID.
	 * @param array|null $raw     Remote screenshot URLs, rows with a url key, or null when the payload has no screenshot list.
	 *
	 * @return array Error messages for downloads that failed in this request.
	 */
	public static function queue_plugin_screenshots( $post_id, $raw ) {
		$post_id = absint( $post_id );
		if ( ! $post_id || ! is_array( $raw ) ) {
			return array();
		}
		if ( array() === $raw ) {
			self::clear_published_screenshots( $post_id );
			return array();
		}
		$urls = self::normalize_screenshot_urls( $raw );
		if ( empty( $urls ) ) {
			return array(
				__( 'Screenshot list did not include any valid image URLs. Stored screenshots were left unchanged.', 'wp-plugin-info-card' ),
			);
		}

		$stored         = self::get_stored_screenshots( $post_id );
		$stored_sources = array();
		$importer_owned = true;
		foreach ( $stored as $shot ) {
			if ( empty( $shot['source'] ) ) {
				$importer_owned = false;
				break;
			}
			$stored_sources[] = $shot['source'];
		}
		if ( $importer_owned && $urls === $stored_sources ) {
			delete_post_meta( $post_id, self::SCREENSHOTS_FAILED_META );
			return array();
		}

		$reusable = array();
		foreach ( $stored as $shot ) {
			if ( ! empty( $shot['source'] ) ) {
				$reusable[ $shot['source'] ] = $shot;
			}
		}
		$revision = absint( get_post_meta( $post_id, 'restApiDataVersion', true ) );
		$plan     = array();
		$pending  = array();
		foreach ( $urls as $url ) {
			if ( isset( $reusable[ $url ] ) ) {
				$row             = $reusable[ $url ];
				$row['revision'] = $revision;
				$plan[]          = $row;
				continue;
			}
			$plan[]    = array(
				'id'       => 0,
				'url'      => '',
				'source'   => $url,
				'revision' => $revision,
			);
			$pending[] = array(
				'url'      => $url,
				'attempts' => 0,
			);
		}

		$token = self::install_screenshot_queue( $post_id, $plan, $pending );
		if ( empty( $pending ) ) {
			self::publish_screenshot_plan( $post_id, $token );
			return array();
		}
		return self::sideload_pending_screenshots( $post_id );
	}

	/**
	 * Download failed screenshots again for an existing plugin.
	 *
	 * Does not import a file and does not reject an existing slug.
	 *
	 * @param int $post_id Custom plugin post ID.
	 *
	 * @return array Error messages from this attempt.
	 */
	public static function retry_failed_screenshots( $post_id ) {
		$post_id = absint( $post_id );
		$failed  = self::get_failed_screenshots( $post_id );
		if ( ! $post_id || empty( $failed ) ) {
			return array();
		}

		$stored   = self::get_stored_screenshots( $post_id );
		$existing = array();
		foreach ( $stored as $shot ) {
			if ( ! empty( $shot['source'] ) ) {
				$existing[] = $shot['source'];
			}
		}
		$revision = absint( get_post_meta( $post_id, 'restApiDataVersion', true ) );
		$plan     = $stored;
		$pending  = array();
		$errors   = array();
		foreach ( $failed as $item ) {
			$url = $item['url'];
			if ( in_array( $url, $existing, true ) ) {
				continue;
			}
			if ( count( $plan ) >= self::SCREENSHOT_LIMIT ) {
				// translators: %s is the screenshot URL.
				$errors[] = sprintf( __( 'Error sideloading screenshot: %s', 'wp-plugin-info-card' ), $url );
				continue;
			}
			$plan[]    = array(
				'id'       => 0,
				'url'      => '',
				'source'   => $url,
				'revision' => $revision,
			);
			$pending[] = array(
				'url'      => $url,
				'attempts' => 0,
			);
		}
		if ( empty( $pending ) ) {
			delete_post_meta( $post_id, self::SCREENSHOTS_FAILED_META );
			return $errors;
		}
		$token       = self::install_screenshot_queue( $post_id, $plan, $pending );
		$queued_urls = array();
		foreach ( $pending as $row ) {
			$queued_urls[] = $row['url'];
		}
		foreach ( $failed as $item ) {
			if ( in_array( $item['url'], $existing, true ) || in_array( $item['url'], $queued_urls, true ) ) {
				continue;
			}
			self::record_screenshot_failure( $post_id, $token, $item['url'], $item['message'] );
		}
		return array_merge( $errors, self::sideload_pending_screenshots( $post_id ) );
	}

	/**
	 * Continue a screenshot download queue from cron.
	 *
	 * @param int $post_id Custom plugin post ID.
	 */
	public static function cron_sideload_plugin_screenshots( $post_id ) {
		$errors = self::sideload_pending_screenshots( absint( $post_id ) );
		if ( empty( $errors ) ) {
			return;
		}
		// phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log -- Cron has no admin UI, so download failures are written to the error log.
		error_log( 'WPPIC screenshot sideload: ' . implode( ' ', $errors ) );
	}

	/**
	 * Cache key for one custom plugin's screenshot list.
	 *
	 * The post ID and revision keep a replaced card, or a newer save, from
	 * reading another list.
	 *
	 * @param int $post_id  Custom plugin post ID.
	 * @param int $revision Published screenshot revision.
	 *
	 * @return string Transient name.
	 */
	public static function custom_screenshot_transient_key( $post_id, $revision ) {
		return 'wppic_screenshots_c_' . absint( $post_id ) . '_' . absint( $revision );
	}

	/**
	 * Delete the cached screenshot list for a custom plugin.
	 *
	 * @param int  $post_id   Custom plugin post ID.
	 * @param bool $published Whether the published screenshot list changed.
	 */
	public static function clear_screenshot_transient( $post_id, $published = false ) {
		$post = get_post( absint( $post_id ) );
		if ( ! $post ) {
			return;
		}
		$revision = absint( get_post_meta( $post->ID, self::SCREENSHOTS_REV_META, true ) );
		delete_transient( self::custom_screenshot_transient_key( $post->ID, $revision ) );
		delete_transient( 'wppic_screenshots_' . $post->post_name );
		if ( ! $published ) {
			return;
		}
		update_post_meta( $post->ID, self::SCREENSHOTS_REV_META, $revision + 1 );
		delete_transient( sanitize_key( 'wppic_plugin_' . preg_replace( '/\-/', '_', $post->post_name ) ) );
	}

	/**
	 * Download queued screenshots until time or the queue runs out.
	 *
	 * Each finished image is stored before the next download starts. Progress is
	 * written only when the queue identity still matches.
	 *
	 * @param int $post_id Custom plugin post ID.
	 *
	 * @return array Error messages from this batch.
	 */
	private static function sideload_pending_screenshots( $post_id ) {
		$errors  = array();
		$post_id = absint( $post_id );
		if ( ! $post_id ) {
			return $errors;
		}
		$token    = (string) get_post_meta( $post_id, self::SCREENSHOTS_QUEUE_META, true );
		$pending  = self::get_pending_screenshot_items( $post_id );
		$deferred = array();
		if ( empty( $pending ) ) {
			return $errors;
		}

		while ( ! empty( $pending ) ) {
			if ( ! self::screenshot_queue_current( $post_id, $token ) ) {
				return $errors;
			}
			$timeout = self::screenshot_download_timeout();
			if ( $timeout < 1 ) {
				return self::defer_screenshot_queue( $post_id, $token, array_merge( $pending, $deferred ), $errors );
			}

			$item   = array_shift( $pending );
			$result = self::sideload_image_with_timeout( $item['url'], $timeout );
			if ( is_wp_error( $result ) || ! $result ) {
				$message = is_wp_error( $result ) ? $result->get_error_message() : __( 'Could not download screenshot.', 'wp-plugin-info-card' );
				// translators: %s is the screenshot URL or error message.
				$errors[]         = sprintf( __( 'Error sideloading screenshot: %s', 'wp-plugin-info-card' ), $message );
				$item['attempts'] = absint( $item['attempts'] ) + 1;
				$remaining        = array_merge( $pending, $deferred );
				if ( $item['attempts'] >= self::SCREENSHOT_MAX_ATTEMPTS ) {
					self::record_screenshot_failure( $post_id, $token, $item['url'], $message );
				} else {
					$deferred[] = $item;
					$remaining  = array_merge( $pending, $deferred );
				}
				if ( ! self::commit_screenshot_progress( $post_id, $token, $remaining, null ) ) {
					return $errors;
				}
				continue;
			}

			$attachment_url = wp_get_attachment_url( $result );
			if ( ! $attachment_url ) {
				$message = __( 'Could not download screenshot.', 'wp-plugin-info-card' );
				// translators: %s is the screenshot URL.
				$errors[]         = sprintf( __( 'Error sideloading screenshot: %s', 'wp-plugin-info-card' ), $item['url'] );
				$item['attempts'] = absint( $item['attempts'] ) + 1;
				$remaining        = array_merge( $pending, $deferred );
				if ( $item['attempts'] >= self::SCREENSHOT_MAX_ATTEMPTS ) {
					self::record_screenshot_failure( $post_id, $token, $item['url'], $message );
				} else {
					$deferred[] = $item;
					$remaining  = array_merge( $pending, $deferred );
				}
				if ( ! self::commit_screenshot_progress( $post_id, $token, $remaining, null ) ) {
					return $errors;
				}
				continue;
			}

			$plan = self::fill_screenshot_plan_slot(
				self::sanitize_screenshot_plan( self::get_meta_list( $post_id, self::SCREENSHOTS_INCOMING_META ) ),
				$item['url'],
				$result,
				$attachment_url
			);
			if ( ! self::commit_screenshot_progress( $post_id, $token, array_merge( $pending, $deferred ), $plan ) ) {
				return $errors;
			}
			self::clear_screenshot_transient( $post_id, false );
		}

		$pending = array_merge( $pending, $deferred );
		if ( ! empty( $pending ) ) {
			return self::defer_screenshot_queue( $post_id, $token, $pending, $errors );
		}
		self::publish_screenshot_plan( $post_id, $token );
		return $errors;
	}

	/**
	 * HTTP timeout that still leaves time to save the queue.
	 *
	 * A disabled limit keeps the previous 15 second timeout. A limit too small
	 * to leave the reserve returns 0 so the caller can report that and stop.
	 *
	 * @return int Timeout in seconds, or 0 when no download fits.
	 */
	private static function screenshot_download_timeout() {
		$limit = (int) ini_get( 'max_execution_time' );
		if ( $limit <= 0 ) {
			return 15;
		}
		if ( $limit <= self::SCREENSHOT_TIME_RESERVE ) {
			return 0;
		}
		$budget = (int) floor( $limit - self::screenshot_request_elapsed() - self::SCREENSHOT_TIME_RESERVE );
		if ( $budget < 1 ) {
			return 0;
		}
		return (int) min( 15, $budget );
	}

	/**
	 * Whether the configured limit can never fit a download plus the reserve.
	 *
	 * @return bool True when this host cannot run the worker.
	 */
	private static function screenshot_host_limit_blocks_worker() {
		$limit = (int) ini_get( 'max_execution_time' );
		return $limit > 0 && $limit <= self::SCREENSHOT_TIME_RESERVE;
	}

	/**
	 * Seconds elapsed since the request started.
	 *
	 * @return float Elapsed seconds.
	 */
	private static function screenshot_request_elapsed() {
		$request_time = isset( $_SERVER['REQUEST_TIME_FLOAT'] ) ? filter_var( wp_unslash( $_SERVER['REQUEST_TIME_FLOAT'] ), FILTER_VALIDATE_FLOAT ) : false;
		$started      = ( false === $request_time || $request_time <= 0 ) ? microtime( true ) : (float) $request_time;
		return microtime( true ) - $started;
	}

	/**
	 * Sideload one image with a short HTTP timeout.
	 *
	 * @param string $url     Image URL.
	 * @param int    $timeout HTTP timeout in seconds.
	 *
	 * @return int|\WP_Error Attachment ID, or an error.
	 */
	private static function sideload_image_with_timeout( $url, $timeout ) {
		$timeout = max( 1, (int) $timeout );
		$filter  = static function ( $args ) use ( $timeout ) {
			$args['timeout'] = $timeout;
			return $args;
		};
		add_filter( 'http_request_args', $filter );
		$result = self::sideload_image( $url );
		remove_filter( 'http_request_args', $filter );
		return $result;
	}

	/**
	 * Schedule one follow-up download when URLs remain.
	 *
	 * @param int $post_id Custom plugin post ID.
	 */
	private static function schedule_screenshot_sideload( $post_id ) {
		$args = array( absint( $post_id ) );
		if ( wp_next_scheduled( self::SCREENSHOT_CRON_HOOK, $args ) ) {
			return;
		}
		wp_schedule_single_event( time() + 15, self::SCREENSHOT_CRON_HOOK, $args );
	}

	/**
	 * Read a post-meta list.
	 *
	 * @param int    $post_id Custom plugin post ID.
	 * @param string $key     Meta key.
	 *
	 * @return array Meta value, or an empty array.
	 */
	private static function get_meta_list( $post_id, $key ) {
		$value = get_post_meta( absint( $post_id ), $key, true );
		return is_array( $value ) ? $value : array();
	}

	/**
	 * Keep at most 16 image attachments.
	 *
	 * @param mixed $raw Submitted rows.
	 *
	 * @return array Sanitized id and url pairs.
	 */
	private static function sanitize_stored_screenshots( $raw ) {
		if ( ! is_array( $raw ) ) {
			return array();
		}
		$clean = array();
		foreach ( $raw as $item ) {
			if ( count( $clean ) >= self::SCREENSHOT_LIMIT ) {
				break;
			}
			if ( ! is_array( $item ) ) {
				continue;
			}
			$attachment_id = absint( $item['id'] ?? 0 );
			if ( ! $attachment_id || ! wp_attachment_is_image( $attachment_id ) ) {
				continue;
			}
			$attachment_url = wp_get_attachment_url( $attachment_id );
			if ( ! $attachment_url ) {
				continue;
			}
			$row    = array(
				'id'  => $attachment_id,
				'url' => esc_url_raw( $attachment_url ),
			);
			$source = self::sanitize_screenshot_source( $item['source'] ?? '' );
			if ( $source ) {
				$row['source']   = $source;
				$row['revision'] = absint( $item['revision'] ?? 0 );
			}
			$clean[] = $row;
		}
		return $clean;
	}

	/**
	 * Keep at most 16 valid remote image URLs.
	 *
	 * @param mixed $raw URLs, or rows with a url key.
	 *
	 * @return array URL list.
	 */
	private static function normalize_screenshot_urls( $raw ) {
		if ( ! is_array( $raw ) ) {
			return array();
		}
		$urls = array();
		foreach ( $raw as $item ) {
			if ( count( $urls ) >= self::SCREENSHOT_LIMIT ) {
				break;
			}
			$url = '';
			if ( is_string( $item ) ) {
				$url = $item;
			} elseif ( is_array( $item ) && isset( $item['url'] ) ) {
				$url = $item['url'];
			}
			$url = esc_url_raw( wp_http_validate_url( $url ) );
			if ( $url ) {
				$urls[] = $url;
			}
		}
		return $urls;
	}

	/**
	 * Separate screenshots from the other fields, then sanitize those fields.
	 *
	 * Screenshot values keep their original form so URL checks can reject bad
	 * rows without the generic text sanitizer changing them first.
	 *
	 * @param array $item Import item.
	 *
	 * @return array Sanitized item, original screenshot list, and data version.
	 */
	private static function prepare_import_item( array $item ) {
		$raw_screenshots = null;
		if ( array_key_exists( 'screenshots', $item ) ) {
			$raw_screenshots = $item['screenshots'];
			unset( $item['screenshots'] );
		}
		if ( array_key_exists( 'restApiDataVersion', $item ) ) {
			$data_version = absint( $item['restApiDataVersion'] );
		} else {
			$data_version = absint( $item['version'] ?? 0 );
		}
		$item = Functions::sanitize_array_recursive( $item );
		return array( $item, $raw_screenshots, $data_version );
	}

	/**
	 * Replace the queue identity.
	 *
	 * An in-flight worker that captured the previous identity must not commit.
	 *
	 * @param int $post_id Custom plugin post ID.
	 *
	 * @return string New queue identity.
	 */
	private static function replace_screenshot_queue( $post_id ) {
		$token = wp_generate_password( 12, false, false );
		update_post_meta( absint( $post_id ), self::SCREENSHOTS_QUEUE_META, $token );
		return $token;
	}

	/**
	 * Whether this worker still owns the queue.
	 *
	 * @param int    $post_id Custom plugin post ID.
	 * @param string $token   Identity captured when the worker started.
	 *
	 * @return bool True when the stored identity matches.
	 */
	private static function screenshot_queue_current( $post_id, $token ) {
		$current = (string) get_post_meta( absint( $post_id ), self::SCREENSHOTS_QUEUE_META, true );
		return hash_equals( $current, (string) $token );
	}

	/**
	 * Install a replacement queue and cancel the previous cron event.
	 *
	 * @param int   $post_id Custom plugin post ID.
	 * @param array $plan    Ordered rows, including slots that still need a download.
	 * @param array $pending URLs still to download.
	 *
	 * @return string Queue identity.
	 */
	private static function install_screenshot_queue( $post_id, $plan, $pending ) {
		$post_id = absint( $post_id );
		wp_clear_scheduled_hook( self::SCREENSHOT_CRON_HOOK, array( $post_id ) );
		$token = self::replace_screenshot_queue( $post_id );
		delete_post_meta( $post_id, self::SCREENSHOTS_FAILED_META );
		update_post_meta( $post_id, self::SCREENSHOTS_INCOMING_META, self::sanitize_screenshot_plan( $plan ) );
		update_post_meta( $post_id, self::SCREENSHOTS_PENDING_META, self::sanitize_pending_screenshots( $pending ) );
		return $token;
	}

	/**
	 * Clear the published list, the queue, and both caches.
	 *
	 * @param int $post_id Custom plugin post ID.
	 */
	private static function clear_published_screenshots( $post_id ) {
		$post_id = absint( $post_id );
		self::replace_screenshot_queue( $post_id );
		update_post_meta( $post_id, self::SCREENSHOTS_META, array() );
		delete_post_meta( $post_id, self::SCREENSHOTS_PENDING_META );
		delete_post_meta( $post_id, self::SCREENSHOTS_INCOMING_META );
		delete_post_meta( $post_id, self::SCREENSHOTS_FAILED_META );
		wp_clear_scheduled_hook( self::SCREENSHOT_CRON_HOOK, array( $post_id ) );
		self::clear_screenshot_transient( $post_id, true );
	}

	/**
	 * Save the queue, then either schedule another run or report that the host limit is too small.
	 *
	 * @param int    $post_id Custom plugin post ID.
	 * @param string $token   Queue identity for this worker.
	 * @param array  $pending URLs still waiting.
	 * @param array  $errors  Errors already collected.
	 *
	 * @return array Error messages.
	 */
	private static function defer_screenshot_queue( $post_id, $token, $pending, $errors ) {
		if ( ! self::commit_screenshot_progress( $post_id, $token, $pending, null ) ) {
			return $errors;
		}
		if ( self::screenshot_host_limit_blocks_worker() ) {
			$errors[] = __( 'Screenshot downloads cannot run under the current PHP time limit.', 'wp-plugin-info-card' );
			return $errors;
		}
		self::schedule_screenshot_sideload( $post_id );
		return $errors;
	}

	/**
	 * Write queue progress when this worker still owns it.
	 *
	 * The identity is read immediately before each meta write.
	 *
	 * @param int        $post_id Custom plugin post ID.
	 * @param string     $token   Queue identity for this worker.
	 * @param array      $pending URLs still waiting.
	 * @param array|null $plan    Replacement plan, or null to leave it unchanged.
	 *
	 * @return bool False when a newer queue owns the plugin.
	 */
	private static function commit_screenshot_progress( $post_id, $token, $pending, $plan ) {
		if ( ! self::screenshot_queue_current( $post_id, $token ) ) {
			return false;
		}
		update_post_meta( $post_id, self::SCREENSHOTS_PENDING_META, self::sanitize_pending_screenshots( $pending ) );
		if ( null === $plan ) {
			return self::screenshot_queue_current( $post_id, $token );
		}
		if ( ! self::screenshot_queue_current( $post_id, $token ) ) {
			return false;
		}
		update_post_meta( $post_id, self::SCREENSHOTS_INCOMING_META, self::sanitize_screenshot_plan( $plan ) );
		return self::screenshot_queue_current( $post_id, $token );
	}

	/**
	 * Publish the finished plan and drop the queue.
	 *
	 * @param int    $post_id Custom plugin post ID.
	 * @param string $token   Queue identity for this worker.
	 */
	private static function publish_screenshot_plan( $post_id, $token ) {
		if ( ! self::screenshot_queue_current( $post_id, $token ) ) {
			return;
		}
		$ready = array();
		foreach ( self::sanitize_screenshot_plan( self::get_meta_list( $post_id, self::SCREENSHOTS_INCOMING_META ) ) as $row ) {
			if ( ! empty( $row['id'] ) ) {
				$ready[] = $row;
			}
		}
		$ready = self::sanitize_stored_screenshots( $ready );
		if ( ! empty( $ready ) ) {
			if ( ! self::screenshot_queue_current( $post_id, $token ) ) {
				return;
			}
			update_post_meta( $post_id, self::SCREENSHOTS_META, $ready );
			self::clear_screenshot_transient( $post_id, true );
		}
		if ( ! self::screenshot_queue_current( $post_id, $token ) ) {
			return;
		}
		delete_post_meta( $post_id, self::SCREENSHOTS_INCOMING_META );
		delete_post_meta( $post_id, self::SCREENSHOTS_PENDING_META );
	}

	/**
	 * Remember a screenshot that will not be retried automatically.
	 *
	 * @param int    $post_id Custom plugin post ID.
	 * @param string $token   Queue identity for this worker.
	 * @param string $url     Screenshot URL.
	 * @param string $message Failure message.
	 */
	private static function record_screenshot_failure( $post_id, $token, $url, $message ) {
		if ( ! self::screenshot_queue_current( $post_id, $token ) ) {
			return;
		}
		$url = self::sanitize_screenshot_source( $url );
		if ( ! $url ) {
			return;
		}
		$failed = array();
		foreach ( self::get_failed_screenshots( $post_id ) as $item ) {
			if ( $item['url'] !== $url ) {
				$failed[] = $item;
			}
		}
		$failed[] = array(
			'url'     => $url,
			'message' => sanitize_text_field( $message ),
		);
		if ( count( $failed ) > self::SCREENSHOT_LIMIT ) {
			$failed = array_slice( $failed, -1 * self::SCREENSHOT_LIMIT );
		}
		if ( ! self::screenshot_queue_current( $post_id, $token ) ) {
			return;
		}
		update_post_meta( $post_id, self::SCREENSHOTS_FAILED_META, $failed );
	}

	/**
	 * Put a downloaded attachment into the first open slot for its source URL.
	 *
	 * @param array  $plan           Ordered plan rows.
	 * @param string $source         Remote screenshot URL.
	 * @param int    $attachment_id  New attachment ID.
	 * @param string $attachment_url Local attachment URL.
	 *
	 * @return array Updated plan.
	 */
	private static function fill_screenshot_plan_slot( $plan, $source, $attachment_id, $attachment_url ) {
		foreach ( $plan as $index => $row ) {
			if ( ! empty( $row['source'] ) && $row['source'] === $source && empty( $row['id'] ) ) {
				$plan[ $index ]['id']  = absint( $attachment_id );
				$plan[ $index ]['url'] = esc_url_raw( $attachment_url );
				break;
			}
		}
		return $plan;
	}

	/**
	 * Keep ordered plan rows, including slots that have not downloaded yet.
	 *
	 * @param mixed $raw Plan rows.
	 *
	 * @return array Sanitized plan.
	 */
	private static function sanitize_screenshot_plan( $raw ) {
		if ( ! is_array( $raw ) ) {
			return array();
		}
		$clean = array();
		foreach ( $raw as $item ) {
			if ( count( $clean ) >= self::SCREENSHOT_LIMIT ) {
				break;
			}
			if ( ! is_array( $item ) ) {
				continue;
			}
			$source         = self::sanitize_screenshot_source( $item['source'] ?? '' );
			$attachment_id  = absint( $item['id'] ?? 0 );
			$attachment_url = '';
			if ( $attachment_id && wp_attachment_is_image( $attachment_id ) ) {
				$attachment_url = (string) wp_get_attachment_url( $attachment_id );
			}
			if ( ! $attachment_url ) {
				$attachment_id = 0;
			}
			if ( ! $attachment_id && ! $source ) {
				continue;
			}
			$row = array(
				'id'  => $attachment_id,
				'url' => $attachment_id ? esc_url_raw( $attachment_url ) : '',
			);
			if ( $source ) {
				$row['source']   = $source;
				$row['revision'] = absint( $item['revision'] ?? 0 );
			}
			$clean[] = $row;
		}
		return $clean;
	}

	/**
	 * Pending download rows with a URL and an attempt count.
	 *
	 * @param mixed $raw Pending rows or URL strings.
	 *
	 * @return array Sanitized pending rows.
	 */
	private static function sanitize_pending_screenshots( $raw ) {
		if ( ! is_array( $raw ) ) {
			return array();
		}
		$items = array();
		foreach ( $raw as $item ) {
			if ( count( $items ) >= self::SCREENSHOT_LIMIT ) {
				break;
			}
			$url      = '';
			$attempts = 0;
			if ( is_string( $item ) ) {
				$url = $item;
			} elseif ( is_array( $item ) ) {
				$url      = (string) ( $item['url'] ?? '' );
				$attempts = absint( $item['attempts'] ?? 0 );
			}
			$url = self::sanitize_screenshot_source( $url );
			if ( ! $url ) {
				continue;
			}
			$items[] = array(
				'url'      => $url,
				'attempts' => $attempts,
			);
		}
		return $items;
	}

	/**
	 * Read the pending download queue.
	 *
	 * @param int $post_id Custom plugin post ID.
	 *
	 * @return array Pending rows.
	 */
	private static function get_pending_screenshot_items( $post_id ) {
		return self::sanitize_pending_screenshots( self::get_meta_list( $post_id, self::SCREENSHOTS_PENDING_META ) );
	}

	/**
	 * Validate one remote screenshot URL.
	 *
	 * @param mixed $url Raw URL.
	 *
	 * @return string Valid URL, or an empty string.
	 */
	private static function sanitize_screenshot_source( $url ) {
		if ( ! is_string( $url ) || '' === $url ) {
			return '';
		}
		$valid = esc_url_raw( wp_http_validate_url( $url ) );
		return is_string( $valid ) ? $valid : '';
	}
}

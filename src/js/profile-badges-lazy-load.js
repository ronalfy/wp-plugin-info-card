'use strict';
/**
 * Lazy load and queue the profile badges.
 *
 * @since 5.0.0
 */
import { __ } from '@wordpress/i18n';
import lozad from 'lozad';

( () => {
	const DEFAULTS = {
		selector: '[data-is-loading="true"]',
		endpoint: wppicProfileBadgesLazyLoad.restUrl,
	};
	const ready = ( fn ) => {
		if ( document.readyState === 'loading' ) {
			document.addEventListener( 'DOMContentLoaded', fn, { once: true } );
		} else {
			fn();
		}
	};

	// Global state.
	let badges = [];
	let initialized = false;
	let observer = null;

	const fetchBadges = async ( element ) => {
		const authorSlug = element.dataset.authorSlug;
		const token = element.dataset.token;
		const data = {
			authorSlug,
			token,
		};
		// Older cached skeletons omit this attribute. Leave hideHeading unset so
		// a still-valid legacy token can keep the stored heading setting.
		if ( 'hideHeading' in element.dataset ) {
			data.hideHeading = element.dataset.hideHeading === '1' || element.dataset.hideHeading === 'true';
		}
		try {
			// Native fetch does not attach a session nonce. Cached guest markup can
			// carry a nonce that is invalid for a signed-in visitor, and WordPress
			// rejects that header before the badge token is checked.
			const httpResponse = await fetch( DEFAULTS.endpoint, {
				method: 'POST',
				credentials: 'same-origin',
				headers: {
					Accept: 'application/json',
					'Content-Type': 'application/json',
				},
				body: JSON.stringify( data ),
			} );
			if ( ! httpResponse.ok ) {
				const errorElement = document.createElement( 'div' );
				errorElement.className = 'wppic-profile-badges-error';
				errorElement.textContent = __( 'Profile badges could not be loaded.', 'wp-plugin-info-card' );
				element.replaceWith( errorElement );
				return;
			}
			const response = await httpResponse.json();
			if ( ! response.html ) {
				const errorElement = document.createElement( 'div' );
				errorElement.className = 'wppic-profile-badges-error';
				errorElement.textContent = __( 'Profile badges could not be loaded.', 'wp-plugin-info-card' );
				element.replaceWith( errorElement );
				return;
			}
			// Replace the entire skeleton div with the badge HTML.
			// The wrapper (with styles, classes, etc.) remains intact.
			element.outerHTML = response.html;
			return response.html;
		} catch ( error ) {
			const errorElement = document.createElement( 'div' );
			errorElement.className = 'wppic-profile-badges-error';
			errorElement.textContent = __( 'Profile badges could not be loaded.', 'wp-plugin-info-card' );
			element.replaceWith( errorElement );
		}
	};

	const init = () => {
		if ( initialized ) {
			return;
		}
		const maybeBadges = document.querySelectorAll( DEFAULTS.selector );
		if ( maybeBadges.length === 0 ) {
			return;
		}
		badges = Array.from( maybeBadges );
		if ( badges.length > 0 && ! initialized ) {
			initialized = true;
		}
		initialized = true;
		observer = lozad( maybeBadges, {
			load: ( element ) => {
				fetchBadges( element );
			},
		} );
		observer.observe();
	};

	ready( init );
} )();

import React, { useState, useEffect } from 'react';
import classnames from 'classnames';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { Link } from '@tanstack/react-router';
import { __ } from '@wordpress/i18n';
import { ToggleControl, Button, Spinner, TextControl } from '@wordpress/components';
import { Cog, BookText, ExternalLink, TriangleAlert, DatabaseZap, Star } from 'lucide-react';
import { GitHubIcon } from '../../../blocks/components/GitHubIcons';
import SendCommand from '../../utils/SendCommand';
import SnackStatus from '../../components/SnackStatus';
import Notice from '../../components/Notice';
import CacheButton from '../../components/CacheButton';

const GitHubInfoCards = () => {
	const [ advancedOptions, setAdvancedOptions ] = useState( null );
	const [ loading, setLoading ] = useState( true );
	const [ saving, setSaving ] = useState( false );
	const [ revoking, setRevoking ] = useState( false );
	const [ apiValid, setApiValid ] = useState( false );
	const [ unauthenticatedActive, setUnauthenticatedActive ] = useState( false );
	const [ rateLimit, setRateLimit ] = useState( null );
	const [ rateRemaining, setRateRemaining ] = useState( null );
	const [ rateReset, setRateReset ] = useState( null );
	const [ reviewNagDismissed, setReviewNagDismissed ] = useState( Boolean( wppicAdminGitHubInfoCards.reviewNagDismissed ) );

	const [ snackbarOptions, setSnackbarOptions ] = useState( {
		isVisible: false,
		type: 'info',
		message: '',
		title: '',
		politeness: 'polite',
	} );

	const {
		control,
		handleSubmit,
		formState: { errors },
		getValues,
		setError,
		clearErrors,
		reset,
	} = useForm( {
		defaultValues: {
			enable_github_info_cards: true,
			github_info_cards_token: '',
			github_info_cards_cache_expiration: 720,
			nonce: wppicAdminGitHubInfoCards.saveAdvancedNonce,
		},
	} );

	const formValues = useWatch( { control } );

	/**
	 * Apply a saved options payload to the form and rate-limit table.
	 *
	 * @param {Object} data Options returned by the admin Ajax handlers.
	 */
	const applySavedOptions = ( data ) => {
		const hasToken = ( data.github_info_cards_token || '' ).length > 0;
		const rateResetValue = data.github_info_cards_rate_reset ? String( data.github_info_cards_rate_reset ) : '';
		const cardsEnabled = !! data.enable_github_info_cards;
		const cacheExpiration = parseInt( data.github_info_cards_cache_expiration, 10 );
		reset( {
			enable_github_info_cards: cardsEnabled,
			github_info_cards_token: data.github_info_cards_token,
			github_info_cards_cache_expiration: cacheExpiration >= 1 ? cacheExpiration : 720,
		} );
		if ( cardsEnabled && hasToken && rateResetValue.length > 0 ) {
			setApiValid( true );
			setUnauthenticatedActive( false );
		} else if ( cardsEnabled && ! hasToken && rateResetValue.length > 0 ) {
			setApiValid( false );
			setUnauthenticatedActive( true );
		} else {
			setApiValid( false );
			setUnauthenticatedActive( false );
		}
		setRateLimit( data.github_info_cards_rate_limit );
		setRateRemaining( data.github_info_cards_rate_remaining );
		setRateReset( data.github_info_cards_rate_reset );
		setAdvancedOptions( data );
	};

	useEffect( () => {
		if ( advancedOptions ) {
			return;
		}

		setLoading( true );

		const fetchOptions = async () => {
			const response = await SendCommand( 'wppic_get_github_info_cards_options', {
				nonce: wppicAdminGitHubInfoCards.getNonce,
			} );
			const { success, data } = response.data;
			if ( success ) {
				applySavedOptions( data );
			} else {
				setError( 'github_info_cards_token', {
					message: data.message,
				} );
				setLoading( false );
			}
			setLoading( false );
		};
		// Fetch options.
		fetchOptions();
	}, [] );

	/**
	 * Save the advanced settings.
	 *
	 * @param {Object} formData Form data to save.
	 */
	const onSubmit = async ( formData ) => {
		setSaving( true );
		try {
			const tokenValue = ( formData.github_info_cards_token || '' ).trim();
			const response = await SendCommand( 'wppic_authenticate_with_github', {
				nonce: wppicAdminGitHubInfoCards.saveNonce,
				enable_github_info_cards: formData.enable_github_info_cards,
				github_info_cards_token: tokenValue,
				github_info_cards_cache_expiration: formData.github_info_cards_cache_expiration,
			} );

			const { success, data } = response.data;
			if ( success ) {
				setSnackbarOptions( {
					isVisible: true,
					type: 'success',
					message: __( 'Settings saved', 'wp-plugin-info-card' ),
					title: __( 'Success', 'wp-plugin-info-card' ),
				} );
				applySavedOptions( data );
			} else {
				setError( 'github_info_cards_token', {
					message: data.message,
				} );
			}
		} catch ( e ) {
			setError( 'github_info_cards_token', {
				message: e.message,
			} );
			setSaving( false );
		}
		setSaving( false );
	};

	/**
	 * Save the advanced settings.
	 *
	 * @param {Object} formData Form data to save.
	 */
	const onRevokeToken = async () => {
		setRevoking( true );
		try {
			const response = await SendCommand( 'wppic_revoke_github_token', {
				nonce: wppicAdminGitHubInfoCards.revokeNonce,
			} );

			const { success, data } = response.data;
			if ( success ) {
				setSnackbarOptions( {
					isVisible: true,
					type: 'success',
					message: unauthenticatedActive
						? __( 'Unauthenticated GitHub access disabled', 'wp-plugin-info-card' )
						: __( 'GitHub token revoked', 'wp-plugin-info-card' ),
					title: __( 'Success', 'wp-plugin-info-card' ),
				} );
				applySavedOptions( data );
			} else {
				setError( 'github_info_cards_token', {
					message: __( 'Could not revoke GitHub token.', 'wp-plugin-info-card' ),
				} );
			}
		} catch ( e ) {
			setError( 'github_info_cards_token', {
				message: e.message,
			} );
			setRevoking( false );
		}
		setRevoking( false );
	};

	/**
	 * Gets an authentication or revocation button.
	 */
	const saveButton = () => {
		if ( loading ) {
			return null;
		}
		const tokenValue = ( formValues?.github_info_cards_token || '' ).trim();
		const hasTokenField = tokenValue.length > 0;
		const cardsEnabled = !! getValues( 'enable_github_info_cards' );
		if ( cardsEnabled && apiValid && hasTokenField ) {
			const busy = saving || revoking;
			return (
				<div className="wppic-admin-button-row">
					<Button
						type="submit"
						variant="primary"
						className={ classnames(
							'wppic__btn wppic__btn-secondary wppic__btn--icon-right',
						) }
						disabled={ busy }
						icon={ () => (
							saving ? <Spinner /> : null
						) }
					>
						{
							saving ? __( 'Saving…', 'wp-plugin-info-card' ) : __( 'Save changes', 'wp-plugin-info-card' )
						}
					</Button>
					<Button
						variant="primary"
						isDestructive={ true }
						className={ classnames(
							'wppic__btn wppic__btn-secondary wppic__btn--icon-right',
						) }
						onClick={ () => {
							onRevokeToken();
						} }
						disabled={ busy }
						icon={ () => (
							revoking ? <Spinner /> : null
						) }
					>
						{
							revoking ? __( 'Revoking…', 'wp-plugin-info-card' ) : __( 'Revoke GitHub Token', 'wp-plugin-info-card' )
						}
					</Button>
				</div>
			);
		}
		const authenticating = cardsEnabled && hasTokenField;
		return (
			<Button
				type="submit"
				variant="primary"
				className={ classnames(
					'wppic__btn wppic__btn-secondary wppic__btn--icon-right',
				) }
				disabled={ saving }
				icon={ () => (
					saving ? <Spinner /> : null
				) }
			>
				{
					saving
						? ( authenticating ? __( 'Authenticating…', 'wp-plugin-info-card' ) : __( 'Saving…', 'wp-plugin-info-card' ) )
						: ( authenticating ? __( 'Authenticate with GitHub', 'wp-plugin-info-card' ) : __( 'Save', 'wp-plugin-info-card' ) )
				}
			</Button>
		);
	};

	const tableContent = (
		<table className="form-table form-table-row-sections">
			<tbody>
				<tr>
					<th scope="row">
						{ __( 'GitHub Info Cards', 'wp-plugin-info-card' ) }
					</th>
					<td>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="enable_github_info_cards"
								render={ ( { field } ) => (
									<ToggleControl
										{ ...field }
										checked={ field.value }
										label={ __( 'Enable GitHub Info Cards', 'wp-plugin-info-card' ) }
										help={ __( 'GitHub Info Cards are on unless you turn them off. Public repositories work without a token. A personal access token is optional and raises the hourly limit.', 'wp-plugin-info-card' ) }
										onChange={ ( e ) => {
											field.onChange( e );
											clearErrors( 'github_info_cards_token' );
										} }
									/>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="github_info_cards_cache_expiration"
								render={ ( { field } ) => (
									<TextControl
										{ ...field }
										type="number"
										min={ 1 }
										label={ __( 'Cache Expiration', 'wp-plugin-info-card' ) }
										className="wppic-admin-input"
										help={ __( 'Minutes before GitHub repository data is fetched again. The default is 720 (12 hours). Plugin and theme cards are unchanged.', 'wp-plugin-info-card' ) }
									/>
								) }
							/>
						</div>
						{
							formValues.enable_github_info_cards && (
								<>
									<div className="wppic-admin-row">
										<Controller
											control={ control }
											name="github_info_cards_token"
											render={ ( { field } ) => (
												<>
													<TextControl
														{ ...field }
														label={ __( 'GitHub Personal Access Token', 'wp-plugin-info-card' ) }
														className={
															classnames( 'wppic-admin-input',
																{
																	'has-error': errors?.github_info_cards_token,
																},
															) }
														type="text"
														onChange={ ( e ) => {
															field.onChange( e );
															clearErrors( 'github_info_cards_token' );
														} }
														help={ __( 'Optional. A classic non-expiring personal access token raises the GitHub API rate limit. Leave this empty to use public repositories without a token.', 'wp-plugin-info-card' ) }
														disabled={ apiValid || revoking || saving }
													/>
													<p className="wppic-admin-row-description">
														<a href="https://docs.mediaron.com/product/wp-plugin-info-card/creating-a-github-token/" target="_blank" rel="noopener noreferrer">
															{ __( 'How to Create a Non-Expiring GitHub Personal Access Token.', 'wp-plugin-info-card' ) }
														</a>
													</p>
												</>
											) }
										/>
									</div>
								</>
							)
						}
					</td>
				</tr>
			</tbody>
		</table>
	);

	/**
	 * Get the rates table.
	 *
	 * @return {React.ReactNode} The rates table.
	 */
	const getRatesTable = () => {
		return (
			<div className="wppic-admin-panel-area__section">
				<h3>
					{ __( 'GitHub API Rate Limits', 'wp-plugin-info-card' ) }
				</h3>
				<table className="form-table form-table-row-sections form-table-list">
					<thead>
						<tr>
							<th scope="col">
								{ __( 'Rate Limit', 'wp-plugin-info-card' ) }
							</th>
							<th scope="col">
								{ __( 'Rate Remaining', 'wp-plugin-info-card' ) }
							</th>
							<th scope="col">
								{ __( 'Rate Reset', 'wp-plugin-info-card' ) }
							</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td>
								{ rateLimit }
							</td>
							<td>
								{ rateRemaining }
							</td>
							<td>
								{ rateReset }
							</td>
						</tr>
					</tbody>
				</table>
			</div>
		);
	};

	return (
		<>
			<div className="wppic-admin-panel-container with-sidebar">
				<div className="wppic-admin-panel-options-wrapper">
					<form onSubmit={ handleSubmit( onSubmit ) }>
						<div className="wppic-admin-panel-area">
							<div className="wppic-admin-panel-area__section">
								<h2>
									<GitHubIcon />
									<span className="wppic-admin-panel-area__section-title">
										{ __( 'GitHub Info Cards', 'wp-plugin-info-card' ) }
									</span>
								</h2>
							</div>
							{ loading ? (
								<div className="wppic-admin-row">
									<Spinner />
								</div>
							) : (
								tableContent
							) }
							{ ( apiValid || unauthenticatedActive ) && getRatesTable() }
							<div className="wppic-admin-panel-area__section">
								{ saveButton() }
							</div>
							{ errors?.github_info_cards_token?.message && (
								<Notice
									status="error"
									message={ errors?.github_info_cards_token?.message }
									icon={ () => <TriangleAlert /> }
								/>
							) }
						</div>
					</form>
				</div>
				<div className="wppic-admin-panel-sidebar">
					<div className="wppic-admin-panel-sidebar-card">
						<h3>
							<BookText />
							{ __( 'Documentation', 'wp-plugin-info-card' ) }
						</h3>
						<p>
							{ __(
								'Learn more about the GitHub Info Cards and WP Plugin Info Card.',
								'wp-plugin-info-card',
							) }
						</p>
						<Button
							variant="secondary"
							href="https://docs.mediaron.com/product/wp-plugin-info-card/github-info-cards/"
							className="wppic-btn wppic-btn-alt has-icon-right btn-full-width"
							target="_blank"
							onClick={ ( e ) => {
								e.preventDefault();
								window.open( 'https://docs.mediaron.com/product/wp-plugin-info-card/github-info-cards/', '_blank' );
							} }
							rel="noopener noreferrer"
							icon={ () => <ExternalLink /> }
						>
							{ __( 'View Cards Documentation', 'wp-plugin-info-card' ) }
						</Button>
					</div>
					<div className="wppic-admin-panel-sidebar-card">
						<h3>
							<DatabaseZap />
							{ __( 'GitHub Cache', 'wp-plugin-info-card' ) }
						</h3>
						<p>
							{ __( 'Clears cached GitHub repository data only.', 'wp-plugin-info-card' ) }
						</p>
						<CacheButton
							nonce={ wppicAdminGitHubInfoCards.clearCacheNonce }
							action="wppic_clear_github_cache"
						/>
					</div>
					{ ! reviewNagDismissed && (
						<div className="wppic-admin-panel-sidebar-card wppic-admin-review-nag">
							<h3>
								<Star size={ 24 } />
								{ __( 'Enjoying the plugin?', 'wp-plugin-info-card' ) }
							</h3>
							<p>
								{ __(
									'If this plugin has been useful, please consider leaving a 5-star review on WordPress.org. It helps others find the plugin and means a lot.',
									'wp-plugin-info-card',
								) }
							</p>
							<Button
								variant="primary"
								href={ wppicAdminGitHubInfoCards.reviewUrl }
								className="wppic-btn wppic-btn-alt has-icon-right btn-full-width"
								icon={ () => <ExternalLink /> }
								iconPosition="right"
								target="_blank"
								rel="noopener noreferrer"
							>
								{ __( 'Leave a Review', 'wp-plugin-info-card' ) }
							</Button>
							<Button
								variant="tertiary"
								className="wppic-admin-review-nag-dismiss"
								onClick={ () => {
									setReviewNagDismissed( true );
									SendCommand( 'wppic_dismiss_review_nag', {
										nonce: wppicAdminGitHubInfoCards.dismissReviewNagNonce,
									} );
								} }
							>
								{ __( 'Dismiss', 'wp-plugin-info-card' ) }
							</Button>
						</div>
					) }
				</div>
			</div>
			<SnackStatus snackbarOptions={ snackbarOptions } onTimeout={ () => {
				const newSnackbarOptions = {
					...snackbarOptions,
					isVisible: false,
				};
				setSnackbarOptions( newSnackbarOptions );
			} } />
		</>
	);
};

export default GitHubInfoCards;

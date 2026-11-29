/* eslint-disable react/jsx-key */
/* eslint-disable no-unused-vars */
/* eslint-disable no-undef */
/* eslint-disable camelcase */
/**
 * External dependencies
 */
import axios from 'axios';
import classnames from 'classnames';
import { escapeAttribute, escapeHTML } from '@wordpress/escape-html';
import Logo from '../Logo';
import { createBlock } from '@wordpress/blocks';
import { isURL, filterURLForDisplay } from '@wordpress/url';
import { ForkIcon, HomeIcon, GitHubIcon, HeartIcon, StarIcon, EyeIcon, CodeIcon } from '../components/GitHubIcons';
import { Fragment, useEffect, useRef, useState } from 'react';
import { dateI18n } from '@wordpress/date';
import numbro from 'numbro';
import { select, dispatch, useSelect, useDispatch } from '@wordpress/data';
import { blockStore } from '../store';
import useMediaUploader from '../hooks/useMediaUploader';

import { __, sprintf } from '@wordpress/i18n';

import {
	PanelBody,
	PanelRow,
	SelectControl,
	Spinner,
	TextControl,
	ToggleControl,
	ToolbarGroup,
	ToolbarButton,
	ToolbarItem,
	DropdownMenu,
	TabPanel,
	Button,
	MenuItemsChoice,
	BaseControl,
	ButtonGroup,
	Notice,
	/* eslint-disable-next-line */
	__experimentalTruncate as Truncate,
} from '@wordpress/components';

import {
	InspectorControls,
	BlockAlignmentToolbar,
	MediaUpload,
	BlockControls,
	PanelColorSettings,
	useBlockProps,
} from '@wordpress/block-editor';

const gitHubColors = [
	{ color: '#B9F6DD', name: 'Mint Green', slug: 'mint-green' },
	{ color: '#0E0911', name: 'Charcoal Black', slug: 'charcoal-black' },
	{ color: '#E8851A', name: 'Vibrant Orange', slug: 'vibrant-orange' },
	{ color: '#4C28A7', name: 'Deep Purple', slug: 'deep-purple' },
	{ color: '#F8F7FA', name: 'Soft White', slug: 'soft-white' },
	{ color: '#8A2925', name: 'Brick Red', slug: 'brick-red' },
	{ color: '#A1A8A3', name: 'Cool Gray', slug: 'cool-gray' },
	{ color: '#E078E4', name: 'Lavender Pink', slug: 'lavender-pink' },
	{ color: '#1363F1', name: 'Bright Blue', slug: 'bright-blue' },
	{ color: '#0B682A', name: 'Forest Green', slug: 'forest-green' },
	{ color: '#E6DD73', name: 'Golden Yellow', slug: 'golden-yellow' },
	{ color: '#61EB84', name: 'Lime Green', slug: 'lime-green' },
];

const CUSTOM_CARD_STYLE = 'is-style-wppic-github-custom';

const GitHubInfoCard = ( props ) => {
	const { attributes, setAttributes, context, clientId } = props;

	const blockUniqueId = context[ 'wppic/github-grid-uniqueId' ];

	const { openMediaUploader } = useMediaUploader();

	const {
		assetData,
		username,
		preview,
		repo,
		align,
		className,
		uniqueId,
		backgroundColor,
		textColor,
		iconColor,
		iconColorHover,
		borderColor,
		languageBgColor,
		languageTextColor,
		sponsorsColor,
		buttonBgColor,
		buttonBgColorHover,
		buttonTextColor,
		buttonTextColorHover,
		nameOverride,
		loginOverride,
		sponsorsUrlOverride,
		organizationUrlOverride,
		homepageUrlOverride,
		overrideButton,
		overrideButtonText,
		buttonType,
		overrideButtonUrl,
		avatarImageId,
		avatarImageUrl,
		avatarSource,
		versionOverride,
	} = attributes;

	/**
	 * Which avatar the card should show.
	 *
	 * An empty source with a saved upload is a card from before this control existed.
	 *
	 * @return {string} default, custom, or github.
	 */
	const getAvatarSource = () => {
		if ( 'github' === avatarSource || 'custom' === avatarSource ) {
			return avatarSource;
		}
		if ( ! avatarSource && avatarImageUrl ) {
			return 'custom';
		}
		return 'default';
	};

	const [ data, setData ] = useState( assetData );
	const [ noData, setNoData ] = useState( false );
	const [ noDataMessage, setNoDataMessage ] = useState( '' );
	const [ cardLoading, setCardLoading ] = useState( false );
	const [ loading, setLoading ] = useState( attributes.loading );
	const [ mainInputField, setMainInputField ] = useState( null );
	const [ mainButton, setMainButton ] = useState( null );

	const resolveAvatarImage = () => {
		if ( 'custom' === getAvatarSource() && avatarImageUrl ) {
			return avatarImageUrl;
		}
		if ( ! assetData?.avatar ) {
			return wppic.default_github_avatar;
		}
		return assetData.avatar;
	};

	const [ avatarSrc, setAvatarSrc ] = useState( resolveAvatarImage );

	useEffect( () => {
		setAvatarSrc( resolveAvatarImage() );
	}, [ assetData?.avatar, avatarImageUrl, avatarImageId, avatarSource ] );

	useEffect( () => {
		const parentClientId = select( 'core/block-editor' ).getBlockRootClientId( clientId );
		const siblings = parentClientId ? select( 'core/block-editor' ).getBlocks( parentClientId ) : [];
		const ownIndex = siblings.findIndex( ( block ) => block.clientId === clientId );
		const sharesEarlierId = !! uniqueId && siblings.slice( 0, Math.max( ownIndex, 0 ) ).some(
			( block ) => block.attributes?.uniqueId === uniqueId,
		);
		const sharesGridId = !! uniqueId && uniqueId === blockUniqueId;
		if ( ! uniqueId || sharesEarlierId || sharesGridId ) {
			setAttributes( { uniqueId: `wppic-github-card-${ clientId }` } );
		}
	}, [ uniqueId, clientId, blockUniqueId ] );

	const didSeedCustomColors = useRef( CUSTOM_CARD_STYLE === className );
	useEffect( () => {
		if ( CUSTOM_CARD_STYLE !== className || didSeedCustomColors.current ) {
			return;
		}
		didSeedCustomColors.current = true;
		setAttributes( {
			backgroundColor: context[ 'wppic/github-grid-backgroundColor' ] || backgroundColor,
			textColor: context[ 'wppic/github-grid-textColor' ] || textColor,
			iconColor: context[ 'wppic/github-grid-iconColor' ] || iconColor,
			iconColorHover: context[ 'wppic/github-grid-iconColorHover' ] || iconColorHover,
			borderColor: context[ 'wppic/github-grid-borderColor' ] || borderColor,
			languageBgColor: context[ 'wppic/github-grid-languageBgColor' ] || languageBgColor,
			languageTextColor: context[ 'wppic/github-grid-languageTextColor' ] || languageTextColor,
			sponsorsColor: context[ 'wppic/github-grid-sponsorsColor' ] || sponsorsColor,
			buttonBgColor: context[ 'wppic/github-grid-buttonBgColor' ] || buttonBgColor,
			buttonBgColorHover: context[ 'wppic/github-grid-buttonBgColorHover' ] || buttonBgColorHover,
			buttonTextColor: context[ 'wppic/github-grid-buttonTextColor' ] || buttonTextColor,
			buttonTextColorHover: context[ 'wppic/github-grid-buttonTextColorHover' ] || buttonTextColorHover,
		} );
	}, [ className ] );

	const [ colors ] = useState( [
		...wppic.palette,
		...gitHubColors,
	] );
	const hasCustomColors = CUSTOM_CARD_STYLE === className;

	const {
		getShowTopBar,
		getShowAuthorBar,
		getShowStatsBar,
		getShowLastUpdated,
		getButtonType,
	} = useSelect( ( newSelect ) => {
		const storeName = blockStore( blockUniqueId );

		// Context uniqueId is empty on the first paste/insert frame. select(null) throws.
		if ( ! storeName ) {
			return {
				getShowTopBar: () => true,
				getShowAuthorBar: () => true,
				getShowStatsBar: () => true,
				getShowLastUpdated: () => true,
				getButtonType: () => 'github',
			};
		}

		return {
			getShowTopBar: newSelect( storeName ).getShowTopBar,
			getShowAuthorBar: newSelect( storeName ).getShowAuthorBar,
			getShowStatsBar: newSelect( storeName ).getShowStatsBar,
			getShowLastUpdated: newSelect( storeName ).getShowLastUpdated,
			getButtonType: newSelect( storeName ).getButtonType,
		};
	}, [ blockUniqueId ] );

	/**
	 * Theme choices for this card. An empty class inherits the grid.
	 *
	 * @return {Array} Theme choices.
	 */
	const getCardStyleChoices = () => {
		const blockType = select( 'core/blocks' ).getBlockType( 'wp-plugin-info-card/github-info-card' );
		const styles = blockType?.styles || [];

		return [
			{
				label: __( 'Same as grid', 'wp-plugin-info-card' ),
				value: '',
			},
			...styles.map( ( style ) => {
				return {
					label: style.label,
					value: 'is-style-' + style.name,
				};
			} ),
		];
	};

	const loadData = () => {
		setLoading( false );
		setCardLoading( true );
		setNoData( false );
		setNoDataMessage( '' );
		const restUrl = wppic.rest_url + 'wppic/v2/get_github_data';
		axios
			.get( restUrl, {
				params: {
					username,
					repo,
					force: true,
				},
				headers: {
					'X-WP-Nonce': wppic.rest_nonce,
				},
			} )
			.then( ( response ) => {
				if ( response.data.success ) {
					// Now Set State
					setData( response.data.data );
					setAttributes( { assetData: response.data.data } );
				} else {
					setNoDataMessage( '' );
					setNoData( true );
					setLoading( true );
				}
			} )
			.catch( ( error ) => {
				const status = error?.response?.status;
				const isAuthError = 401 === status || 403 === status;
				const hasExistingCard = Array.isArray( data )
					? 0 < data.length
					: Boolean( data && 'object' === typeof data && 0 < Object.keys( data ).length );
				setNoDataMessage(
					isAuthError
						? __(
							'You are not allowed to load this card, or your editor session has expired. Reload the page and try again.',
							'wp-plugin-info-card',
						)
						: (
							error?.response?.data?.message ||
							__(
								'The card could not be loaded. Please try again.',
								'wp-plugin-info-card',
							)
						),
				);
				setNoData( true );
				// A failed refresh should return to the card and its toolbar. The setup form is only for a card that never loaded.
				if ( ! hasExistingCard ) {
					setLoading( true );
				}
			} )
			.finally( () => {
				setCardLoading( false );
			} );
	};
	const pluginOnClick = ( assetSlug, assetType ) => {
		loadData();
	};
	useEffect( () => {
		if ( loading ) {
			return;
		}
		if ( ! data || 0 === data.length ) {
			loadData();
		}
	}, [] );

	/**
	 * Select the search input field.
	 */
	useEffect( () => {
		if ( mainInputField ) {
			mainInputField.focus();

			// Select the text in the input field.
			mainInputField.select();
		}
	}, [ mainInputField ] );

	const getDateFromDateTime = ( dateTime ) => {
		return dateI18n( 'F j, Y', dateTime );
	};
	/**
	 * Get a humanized number.
	 *
	 * @param {number} number - The number to humanize.
	 * @return {string} The humanized number.
	 */
	const getNumberHumanized = ( number ) => {
		if ( number < 1000 ) {
			return number;
		}
		return numbro( number ).format( { mantissa: 1, average: true } );
	};
	const inspectorControls = (
		<>
			<InspectorControls>
				<PanelBody
					title={ __( 'Overrides', 'wp-plugin-info-card' ) }
					initialOpen={ true }
				>
					<TextControl
						label={ __( 'Name Override', 'wp-plugin-info-card' ) }
						value={ nameOverride }
						onChange={ ( value ) => setAttributes( { nameOverride: value } ) }
						help={ __( 'Override the name of the repo.', 'wp-plugin-info-card' ) }
					/>
					<TextControl
						label={ __( 'Login Override', 'wp-plugin-info-card' ) }
						value={ loginOverride }
						onChange={ ( value ) => setAttributes( { loginOverride: value } ) }
						help={ __( 'Override the login of the repo.', 'wp-plugin-info-card' ) }
					/>
					<TextControl
						label={ __( 'Sponsors URL Override', 'wp-plugin-info-card' ) }
						value={ sponsorsUrlOverride }
						type="url"
						onChange={ ( value ) => setAttributes( { sponsorsUrlOverride: value } ) }
						placeholder="https://"
						help={ __( 'Override the sponsors URL of the repo.', 'wp-plugin-info-card' ) }
					/>
					<TextControl
						label={ __( 'Organization URL Override', 'wp-plugin-info-card' ) }
						value={ organizationUrlOverride }
						type="url"
						placeholder="https://"
						onChange={ ( value ) => setAttributes( { organizationUrlOverride: value } ) }
						help={ __( 'Override the organization URL of the repo.', 'wp-plugin-info-card' ) }
					/>
					<TextControl
						label={ __( 'Homepage URL Override', 'wp-plugin-info-card' ) }
						value={ homepageUrlOverride }
						type="url"
						placeholder="https://"
						onChange={ ( value ) => setAttributes( { homepageUrlOverride: value } ) }
						help={ __( 'Override the homepage URL of the repo.', 'wp-plugin-info-card' ) }
					/>
					<TextControl
						label={ __( 'Version Override', 'wp-plugin-info-card' ) }
						value={ versionOverride }
						onChange={ ( value ) => setAttributes( { versionOverride: value } ) }
						help={ __( 'Override the version of the repo.', 'wp-plugin-info-card' ) }
					/>
					<SelectControl
						label={ __( 'Avatar', 'wp-plugin-info-card' ) }
						value={ getAvatarSource() }
						onChange={ ( value ) => setAttributes( { avatarSource: value } ) }
						options={ [
							{ label: __( 'Default', 'wp-plugin-info-card' ), value: 'default' },
							{ label: __( 'Custom image', 'wp-plugin-info-card' ), value: 'custom' },
							{ label: __( 'GitHub icon', 'wp-plugin-info-card' ), value: 'github' },
						] }
						help={ __( 'Default uses the GitHub author photo. Custom image lets you upload a replacement. GitHub icon uses the GitHub logo.', 'wp-plugin-info-card' ) }
					/>
					{ 'custom' === getAvatarSource() && (
						<div className="wppic-avatar-image-container">
							{
								( avatarImageUrl ) && (
									<>
										<Button
											variant="secondary"
											isDestructive={ true }
											icon="trash"
											label={ __( 'Remove Avatar Image', 'wp-plugin-info-card' ) }
											onClick={ () => {
												setAttributes( { avatarImageId: 0, avatarImageUrl: '' } );
											} }
										>
											{ __( 'Remove Custom Avatar', 'wp-plugin-info-card' ) }
										</Button>
									</>
								)
							}
							{
								( ! avatarImageId && ! avatarImageUrl ) && (
									<>
										<Button
											variant="secondary"
											label={ __( 'Override Avatar Image', 'wp-plugin-info-card' ) }
											help={ __( 'Upload an avatar image for the card. Recommended size is 500x500.', 'wp-plugin-info-card' ) }
											onClick={ () => {
												openMediaUploader( {
													attachmentId: avatarImageId,
													title: __( 'Avatar Image', 'wp-plugin-info-card' ),
													buttonLabel: __( 'Upload Avatar Image', 'wp-plugin-info-card' ),
													suggestedWidth: '500',
													suggestedHeight: '500',
													aspectRatio: '1:1',
												}, ( media ) => {
													setAttributes( { avatarImageId: media.id, avatarImageUrl: media.url } );
												} );
											} }
										>
											{ __( 'Upload Custom Avatar', 'wp-plugin-info-card' ) }
										</Button>
									</>
								)
							}
						</div>
					) }
				</PanelBody>
				<PanelBody
					title={ __( 'Button', 'wp-plugin-info-card' ) }
					initialOpen={ true }
				>
					<ToggleControl
						label={ __( 'Override Button', 'wp-plugin-info-card' ) }
						checked={ overrideButton }
						onChange={ ( value ) => setAttributes( { overrideButton: value } ) }
						help={ __( 'Override the button of the card. Leave disabled to use the parent settings.', 'wp-plugin-info-card' ) }
					/>
					{ overrideButton && (
						<>
							<TextControl
								label={ __( 'Button Text', 'wp-plugin-info-card' ) }
								value={ overrideButtonText }
								onChange={ ( value ) => setAttributes( { overrideButtonText: value } ) }
								help={ __( 'Override the text of the button. Leave blank to use the parent settings.', 'wp-plugin-info-card' ) }
							/>
							<SelectControl
								label={ __( 'Button Target and Type', 'wp-plugin-info-card' ) }
								value={ buttonType }
								onChange={ ( value ) => setAttributes( { buttonType: value } ) }
								options={ [
									{ label: __( 'View on GitHub', 'wp-plugin-info-card' ), value: 'github' },
									{ label: __( 'View Website', 'wp-plugin-info-card' ), value: 'website' },
									{ label: __( 'Sponsor', 'wp-plugin-info-card' ), value: 'sponsor' },
									{ label: __( 'Download', 'wp-plugin-info-card' ), value: 'download' },
									{ label: __( 'Download + Version', 'wp-plugin-info-card' ), value: 'download_version' },
									{ label: __( 'Star', 'wp-plugin-info-card' ), value: 'star' },
									{ label: __( 'Custom', 'wp-plugin-info-card' ), value: 'custom' },
								] }
								help={ __( 'Select the target of the button.', 'wp-plugin-info-card' ) }
							/>
							{
								buttonType === 'custom' && (
									<TextControl
										label={ __( 'Button URL', 'wp-plugin-info-card' ) }
										value={ overrideButtonUrl }
										onChange={ ( value ) => setAttributes( { overrideButtonUrl: value } ) }
										type="url"
										placeholder="https://"
										help={ __( 'Override the URL of the button.', 'wp-plugin-info-card' ) }
									/>
								)
							}
						</>
					) }
				</PanelBody>
			</InspectorControls>
			{ hasCustomColors && (
				<InspectorControls group="styles">
					<PanelColorSettings
						__experimentalIsRenderedInSidebar
						title={ __( 'Custom Color Settings', 'wp-plugin-info-card' ) }
						colorSettings={ [
							{
								label: __( 'Background Color', 'wp-plugin-info-card' ),
								value: backgroundColor,
								onChange: ( value ) => {
									setAttributes( { backgroundColor: value } );
								},
							},
							{
								label: __( 'Text Color', 'wp-plugin-info-card' ),
								value: textColor,
								onChange: ( value ) => {
									setAttributes( { textColor: value } );
								},
							},
							{
								label: __( 'Icon Color', 'wp-plugin-info-card' ),
								value: iconColor,
								onChange: ( value ) => {
									setAttributes( { iconColor: value } );
								},
							},
							{
								label: __( 'Icon Color Hover', 'wp-plugin-info-card' ),
								value: iconColorHover,
								onChange: ( value ) => {
									setAttributes( { iconColorHover: value } );
								},
							},
							{
								label: __( 'Border Color', 'wp-plugin-info-card' ),
								value: borderColor,
								onChange: ( value ) => {
									setAttributes( { borderColor: value } );
								},
							},
							{
								label: __( 'Language Background Color', 'wp-plugin-info-card' ),
								value: languageBgColor,
								onChange: ( value ) => {
									setAttributes( { languageBgColor: value } );
								},
							},
							{
								label: __( 'Language Text Color', 'wp-plugin-info-card' ),
								value: languageTextColor,
								onChange: ( value ) => {
									setAttributes( { languageTextColor: value } );
								},
							},
							{
								label: __( 'Sponsors Color', 'wp-plugin-info-card' ),
								value: sponsorsColor,
								onChange: ( value ) => {
									setAttributes( { sponsorsColor: value } );
								},
							},
							{
								label: __( 'Button Background Color', 'wp-plugin-info-card' ),
								value: buttonBgColor,
								onChange: ( value ) => {
									setAttributes( { buttonBgColor: value } );
								},
							},
							{
								label: __( 'Button Background Color Hover', 'wp-plugin-info-card' ),
								value: buttonBgColorHover,
								onChange: ( value ) => {
									setAttributes( { buttonBgColorHover: value } );
								},
							},
							{
								label: __( 'Button Text Color', 'wp-plugin-info-card' ),
								value: buttonTextColor,
								onChange: ( value ) => {
									setAttributes( { buttonTextColor: value } );
								},
							},
							{
								label: __( 'Button Text Color Hover', 'wp-plugin-info-card' ),
								value: buttonTextColorHover,
								onChange: ( value ) => {
									setAttributes( { buttonTextColorHover: value } );
								},
							},
						] }
						colors={ colors }
					/>
				</InspectorControls>
			) }
		</>
	);

	const blockProps = useBlockProps( {
		className: classnames( `wppic-github-info-card align${ align }` ),
	} );

	const layouts = [
		{
			label: __( 'Large', 'wp-plugin-info-card' ),
			value: 'large',
		},
		{
			label: __( 'Card', 'wp-plugin-info-card' ),
			value: 'card',
		},
	];

	/**
	 * Get the layout of the parent block.
	 *
	 * @return {string} The layout of the parent block.
	 */
	const getParentBlockLayout = () => {
		const currentBlockClientId = select( 'core/block-editor' ).getSelectedBlockClientId();
		if ( ! currentBlockClientId ) {
			return '';
		}
		const parentBlockClientId = select( 'core/block-editor' ).getBlockRootClientId( currentBlockClientId );
		if ( ! parentBlockClientId ) {
			return '';
		}
		const parentBlock = select( 'core/block-editor' ).getBlock( parentBlockClientId );
		if ( ! parentBlock ) {
			return '';
		}
		return parentBlock.attributes?.layout || 'large';
	};
	// Shortcircuit early if the block is not part of a grid.
	if ( ! blockUniqueId ) {
		return null;
	}
	if ( preview ) {
		return (
			<div style={ { textAlign: 'center' } }>
				<img
					src={ wppic.github_items_preview }
					alt=""
					style={ { width: '100%', height: 'auto' } }
				/>
			</div>
		);
	}
	if ( cardLoading ) {
		return (
			<div { ...blockProps }>
				<div className="wppic-loading-placeholder">
					<div className="wppic-loading">
						<Logo size="45" />
						<br />
						<div className="wppic-spinner">
							<Spinner />
						</div>
					</div>
				</div>
			</div>
		);
	}

	/**
	 * Get the text for the button.
	 *
	 * @return {string} The text for the button.
	 */
	const getButtonText = () => {
		let parentButtonType = getButtonType();
		let buttonText = '';
		if ( overrideButton ) {
			parentButtonType = buttonType;
		}
		switch ( parentButtonType ) {
			case 'github':
			case 'custom':
				buttonText = __( 'View on GitHub', 'wp-plugin-info-card' );
				break;
			case 'website':
				buttonText = __( 'View Website', 'wp-plugin-info-card' );
				break;
			case 'sponsor':
				buttonText = __( 'Sponsor', 'wp-plugin-info-card' );
				break;
			case 'download':
				buttonText = __( 'Download', 'wp-plugin-info-card' );
				break;
			case 'download_version': {
				const releaseTag = assetData?.latest_release_tag_name
					? ( versionOverride || assetData.latest_release_tag_name )
					: '';
				let releaseVersion = String( releaseTag );
				if ( /^v/i.test( releaseVersion ) ) {
					releaseVersion = releaseVersion.slice( 1 );
				}
				buttonText = releaseVersion
					? sprintf(
						/* translators: %s is the release version without a leading v. */
						__( 'Download v%s', 'wp-plugin-info-card' ),
						releaseVersion,
					)
					: __( 'Download', 'wp-plugin-info-card' );
				break;
			}
			case 'star':
				buttonText = __( 'Star', 'wp-plugin-info-card' );
				break;
		}
		buttonText = overrideButton ? ( overrideButtonText || buttonText ) : buttonText;
		return buttonText;
	};
	const block = (
		<Fragment>
			{ loading && (
				<div className="wppic-query-block wppic-query-block-panel">
					<div className="wppic-block-svg">
						<Logo size="75" />
					</div>
					<div className="wp-pic-tab-panel">
						<TextControl
							label={ __(
								'GitHub Username or GitHub Repo URL',
								'wp-plugin-info-card',
							) }
							id="search-github-username"
							value={ username }
							onChange={ ( value ) => {
								// Check for URL so we don't paste in the slug AND url.
								if ( isURL( value ) ) {
									return;
								}
								setAttributes( {
									username: value,
								} );
							} }
							help={ __(
								'Enter a GitHub username or GitHub repo URL.',
								'wp-plugin-info-card',
							) }
							onPaste={ ( event ) => {
								// Get contents from clipboard.
								const clipboardData = event.clipboardData
									.getData( 'text/plain' )
									.trim();

								if ( isURL( clipboardData ) ) {
									// Extract out the slug from the URL.
									const gitHubUrlRegex = /https:\/\/github\.com\/([^/]*)\/([^/]*)/;
									if ( ! gitHubUrlRegex.test( clipboardData ) ) {
										return;
									}
									const newUsername = gitHubUrlRegex.exec(
										clipboardData,
									)[ 1 ];
									const newRepo = gitHubUrlRegex.exec(
										clipboardData,
									)[ 2 ];
									setAttributes( {
										username: newUsername,
										repo: newRepo,
									} );
									mainButton.focus();
								}
							} }
							onBlur={ () => {
								// If the username is a URL, extract out the username.
								if ( isURL( username ) ) {
									// Extract out the username from the URL.
									const gitHubUrlRegex = /https:\/\/github\.com\/([^/]*)\/([^/]*)/;
									if ( ! gitHubUrlRegex.test( clipboardData ) ) {
										return;
									}
									const newUsername = gitHubUrlRegex.exec(
										clipboardData,
									)[ 1 ];
									const newRepo = gitHubUrlRegex.exec(
										clipboardData,
									)[ 2 ];
									setAttributes( {
										username: newUsername,
										repo: newRepo,
									} );
									mainButton.focus();
								}
							} }
							ref={ setMainInputField }
						/>
						<TextControl
							label={ __(
								'GitHub Repo',
								'wp-plugin-info-card',
							) }
							id="search-github-repo"
							value={ repo }
							onChange={ ( value ) => {
								setAttributes( {
									repo: value,
								} );
							} }
						/>
						{ noData && (
							<Notice
								status="error"
								isDismissible={ false }
							>
								{ noDataMessage ||
									__(
										'No data found for the given slug.',
										'wp-plugin-info-card',
									) }
							</Notice>
						) }
					</div>

					<div className="wp-pic-gutenberg-button">
						<Button
							iconSize={ 20 }
							icon={ <Logo size="25" /> }
							variant="primary"
							type="submit"
							id="wppic-input-submit"
							onClick={ ( event ) => {
								event.preventDefault();
								setAttributes( { loading: false } );
								// Make sure the two fields are filled out.
								if ( ! username || ! repo ) {
									setNoDataMessage( '' );
									setNoData( true );
									return;
								}
								pluginOnClick( event );
							} }
							ref={ setMainButton }
						>
							{ __(
								'Preview and Configure',
								'wp-plugin-info-card',
							) }
						</Button>
					</div>
				</div>
			) }
			{ cardLoading && (
				<Fragment>
					<div className="wppic-loading-placeholder">
						<div className="wppic-loading">
							<Logo size="45" />
							<br />
							<div className="wppic-spinner">
								<Spinner />
							</div>
						</div>
					</div>
				</Fragment>
			) }
			{ ! loading && ! cardLoading && (
				<Fragment>
					{ inspectorControls }
					<BlockControls>
						<ToolbarGroup>
							<ToolbarButton
								icon="edit"
								title={ __(
									'Edit and Configure',
									'wp-plugin-info-card',
								) }
								onClick={ () => setLoading( true ) }
							/>
						</ToolbarGroup>
						<ToolbarGroup>
							<ToolbarButton
								icon="update"
								title={ __(
									'Refresh',
									'wp-plugin-info-card',
								) }
								onClick={ () => loadData() }
							/>
						</ToolbarGroup>
						<ToolbarGroup>
							<ToolbarItem as="button">
								{ ( toolbarItemHTMLProps ) => (
									<DropdownMenu
										toggleProps={ toolbarItemHTMLProps }
										label={ __(
											'Select Theme',
											'wp-plugin-info-card',
										) }
										icon="admin-customizer"
									>
										{ ( { onClose } ) => (
											<Fragment>
												<MenuItemsChoice
													choices={ getCardStyleChoices() }
													onSelect={ ( value ) => {
														setAttributes( { className: value } );
														onClose();
													} }
													value={ className || '' }
												/>
											</Fragment>
										) }
									</DropdownMenu>
								) }
							</ToolbarItem>
						</ToolbarGroup>
						<ToolbarGroup>
							<ToolbarItem as="button">
								{ ( toolbarItemHTMLProps ) => (
									<DropdownMenu
										toggleProps={ toolbarItemHTMLProps }
										label={ __(
											'Select a Layout',
											'wp-plugin-info-card',
										) }
										icon="layout"
									>
										{ ( { onClose } ) => (
											<Fragment>
												<MenuItemsChoice
													choices={ layouts }
													onSelect={ ( value ) => {
														const currentBlockClientId = select( 'core/block-editor' ).getSelectedBlockClientId();
														if ( ! currentBlockClientId ) {
															return;
														}
														const parentBlockClientId = select( 'core/block-editor' ).getBlockRootClientId( currentBlockClientId );
														if ( ! parentBlockClientId ) {
															return;
														}
														const parentBlock = select( 'core/block-editor' ).getBlock( parentBlockClientId );
														if ( ! parentBlock ) {
															return;
														}
														const newAttributes = { ...parentBlock.attributes, layout: value };
														dispatch( 'core/block-editor' ).updateBlockAttributes( parentBlockClientId, newAttributes );
														onClose();
													} }
													value={ getParentBlockLayout() }
												/>
											</Fragment>
										) }
									</DropdownMenu>
								) }
							</ToolbarItem>
						</ToolbarGroup>
						<ToolbarGroup>
							<ToolbarButton
								icon="admin-generic"
								title={ __(
									'GitHub Grid Settings',
									'wp-plugin-info-card',
								) }
								onClick={ () => {
									// Select our parent block.
									const parentBlockClientId = select( 'core/block-editor' ).getBlockRootClientId( clientId );
									if ( ! parentBlockClientId ) {
										return;
									}
									const parentBlock = select( 'core/block-editor' ).getBlock( parentBlockClientId );
									if ( ! parentBlock ) {
										return;
									}
									dispatch( 'core/block-editor' ).selectBlock( parentBlockClientId );
								} }
							/>
						</ToolbarGroup>
						<ToolbarGroup>
							<ToolbarItem as={ Button }
								onClick={ () => {
									// Select our parent block.
									const parentBlockClientId = select( 'core/block-editor' ).getBlockRootClientId( clientId );
									if ( ! parentBlockClientId ) {
										return;
									}
									// Get the current inner blocks.
									const parentBlock = select( 'core/block-editor' ).getBlock( parentBlockClientId );
									const innerBlocks = parentBlock.innerBlocks;
									const parentInnerBlocksCount = innerBlocks.length;
									// Create a new block.
									const newBlock = createBlock( 'wp-plugin-info-card/github-info-card' );
									// Insert the block at the end of the inner blocks.
									dispatch( 'core/block-editor' ).insertBlock( newBlock, parentInnerBlocksCount, parentBlockClientId );
									// Select the new block.
									dispatch( 'core/block-editor' ).selectBlock( newBlock.clientId );
								} }
							>
								{ __( 'Add Card', 'wp-plugin-info-card' ) }
							</ToolbarItem>
						</ToolbarGroup>
					</BlockControls>
					<div
						id={ uniqueId }
						className={ classnames(
							'is-placeholder',
							'wp-block-github-info-card',
							`align${ align }`,
							className,
						) }
					>
						{ hasCustomColors && uniqueId && (
							<style>
								{ `#${ uniqueId } {
									--wppic-github-background-color: ${ backgroundColor };
									--wppic-github-text-color: ${ textColor };
									--wppic-github-icon-color: ${ iconColor };
									--wppic-github-icon-color-hover: ${ iconColorHover };
									--wppic-github-border: ${ borderColor };
									--wppic-github-language-bg: ${ languageBgColor };
									--wppic-github-language-color: ${ languageTextColor };
									--wppic-github-sponsors-color: ${ sponsorsColor };
									--wppic-github-button-bg: ${ buttonBgColor };
									--wppic-github-button-bg-hover: ${ buttonBgColorHover };
									--wppic-github-button-text-color: ${ buttonTextColor };
									--wppic-github-button-text-color-hover: ${ buttonTextColorHover };
								}` }
							</style>
						) }
						{ noData && noDataMessage && (
							<Notice
								status="error"
								isDismissible={ false }
							>
								{ noDataMessage }
							</Notice>
						) }
						<div className="wppic-github-info-card-wrapper">
							{ getShowTopBar() && (
								<>
									<div className="wppic-github-info-card-header">
										<div className="wppic-github-info-card-header-left">
											<>
												{ assetData.language && (
													<div className="wppic-github-info-card-header-language">
														{ escapeHTML( assetData.language ) }
													</div>
												) }
												{ assetData.license && (
													<div className="wppic-github-info-card-header-license">
														{ escapeHTML( assetData.license ) }
													</div>
												) }
											</>
										</div>
										<div className="wppic-github-info-card-header-right">
											<div className="wppic-github-info-card-header-icon wppic-github-info-card-icon-home">
												<HomeIcon width={ 20 } height={ 20 } />
											</div>
											<div className="wppic-github-info-card-header-icon wppic-github-info-card-icon-github">
												<GitHubIcon width={ 20 } height={ 20 } />
											</div>
											<div className="wppic-github-info-card-header-icon wppic-github-info-card-icon-heart">
												<HeartIcon width={ 20 } height={ 20 } />
											</div>
											<div className="wppic-github-info-card-header-icon wppic-github-info-card-icon-star">
												<StarIcon width={ 20 } height={ 20 } />
											</div>
										</div>
									</div>
								</>
							) }
							<div className="wppic-github-info-card-author-section">
								<div className={ classnames( 'wppic-github-info-card-author-section-avatar', {
									'is-avatar-github-icon': 'github' === getAvatarSource(),
								} ) }>
									{ 'github' === getAvatarSource() ? (
										<GitHubIcon
											className="wppic-github-info-card-avatar-icon"
											width={ 72 }
											height={ 72 }
											aria-hidden="true"
											focusable="false"
										/>
									) : (
										<img
											src={ avatarSrc }
											alt={ escapeHTML( assetData.full_name ) }
											loading="lazy"
											decoding="async"
											onError={ () => setAvatarSrc( wppic.default_github_avatar ) }
										/>
									) }
								</div>
								<div className="wppic-github-info-card-author-section-info">
									<div className="wppic-github-info-card-author-section-name">
										{ escapeHTML( nameOverride || assetData.name ) }
									</div>
									{ getShowAuthorBar() && (
										<div className="wppic-github-info-card-author-section-login">
											{ __( 'By', 'wp-plugin-info-card' ) } { escapeHTML( loginOverride || assetData.login ) }
										</div>
									) }
								</div>
							</div>
							{
								getShowStatsBar() && (
									<div className="wppic-github-info-card-meta">
										<div className="wppic-github-info-card-meta-item">
											<div className="wppic-github-info-card-meta-item-icon">
												<StarIcon width={ 20 } height={ 20 } />
											</div>
											<div className="wppic-github-info-card-meta-item-text">
												{ getNumberHumanized( parseInt( assetData.stargazers_count ) ) }
											</div>
										</div>
										<div className="wppic-github-info-card-meta-item">
											<div className="wppic-github-info-card-meta-item-icon">
												<ForkIcon width={ 20 } height={ 20 } />
											</div>
											<div className="wppic-github-info-card-meta-item-text">
												{ getNumberHumanized( parseInt( assetData.forks_count ) ) }
											</div>
										</div>
										<div className="wppic-github-info-card-meta-item">
											<div className="wppic-github-info-card-meta-item-icon">
												<EyeIcon width={ 20 } height={ 20 } />
											</div>
											<div className="wppic-github-info-card-meta-item-text">
												{ getNumberHumanized( parseInt( assetData.subscribers_count ) ) }
											</div>
										</div>
										{
											(
												versionOverride || typeof assetData.latest_release_tag_name !== 'undefined'
											) && (
												<>
													<div className="wppic-github-info-card-meta-item">
														<div className="wppic-github-info-card-meta-item-icon">
															<CodeIcon width={ 20 } height={ 20 } />
														</div>

														<div className="wppic-github-info-card-meta-item-text">
															<Truncate
																ellipsizeMode="tail"
																limit={ 10 }
															>
																{ escapeHTML( versionOverride || assetData.latest_release_tag_name ) }
															</Truncate>
														</div>

													</div>
												</>

											) }

									</div>
								)
							}
							<div className="wppic-github-info-card-description">
								{ escapeHTML( assetData.description ) }
							</div>
							<div className="wppic-github-info-card-buttons">
								<div className="wppic-github-info-card-buttons-left">
									{
										getShowLastUpdated() && (
											<div className="wppic-github-info-card-last-updated">
												<span className="wppic-github-info-card-last-updated-label">{ __( 'Last updated:', 'wp-plugin-info-card' ) }</span> { getDateFromDateTime( escapeHTML( assetData.updated_at ) ) }
											</div>
										)
									}
								</div>
								<div className="wppic-github-info-card-buttons-right">
									<div className="wppic-github-info-card-buttons-right-button">
										<Button
											className={
												classnames(
													'wppic-github-button button-reset',
													`wppic-github-button-${ getButtonType() }`,
												)
											}
											variant="link"
										>
											{
												getButtonText()
											}
										</Button>
									</div>
								</div>
							</div>
						</div>
					</div>
				</Fragment>
			) }
		</Fragment>
	);

	return <div { ...blockProps }>{ block }</div>;
};

export default GitHubInfoCard;

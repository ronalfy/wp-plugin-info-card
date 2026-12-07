import React, { useState, useEffect, Suspense, useCallback, useRef } from 'react';
import { useForm, Controller, useWatch, useFormState } from 'react-hook-form';
import classnames from 'classnames';
import { escapeEditableHTML } from '@wordpress/escapeHtml';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { __ } from '@wordpress/i18n';
import { isURL, cleanForSlug } from '@wordpress/url';
import BeatLoader from 'react-spinners/BeatLoader';
import useMediaUploader from '../../../hooks/useMediaUploader';
import PluginIcon from '../../../components/PluginIcon';
import Notice from '../../../components/Notice';
import SaveCustomPluginButtons from '../../../components/SaveCustomPluginButtons';
import ImportSidebarRest from './import-sidebar-rest';
import ImportSidebarDeletePlugin from './import-sidebar-delete-plugin';
import ScreenshotRepeater from './screenshot-repeater';

import {
	TextControl,
	Button,
	ToggleControl,
	Spinner,
	BaseControl,
	TextareaControl,
} from '@wordpress/components';
import {
	ExternalLink,
	BookText,
	AlertCircle,
	TriangleAlert,
} from 'lucide-react';
import SendCommand from '../../../utils/SendCommand';
const Breadcrumbs = ( { screen, isEditing } ) => (
	<div className="wppic-admin-panel-breadcrumbs">
		<div className="wppic-admin-panel-breadcrumbs__item">
			<Link href="/">
				{ __( 'Custom Plugin Cards', 'wp-plugin-info-card' ) }
			</Link>
			{ isEditing && (
				<>
					{ ' > ' }
					<span className="wppic-admin-panel-breadcrumbs__item-current">{ __( 'Edit', 'wp-plugin-info-card' ) }</span>
				</>
			) }
			{ ! isEditing && (
				<>
					{ ' > ' }
					<span className="wppic-admin-panel-breadcrumbs__item-current">{ __( 'Add New Plugin', 'wp-plugin-info-card' ) }</span>
				</>
			) }
		</div>
	</div>
);

/**
 * New Plugin.
 *
 * @param {Object} props - The component props.
 * @return {JSX.Element} The New Plugin component.
 */
const NewPlugin = ( props ) => {
	const [ pluginData, setPluginData ] = useState( {} );
	const [ errorMessage, setErrorMessage ] = useState( '' );
	const [ isError, setIsError ] = useState( false );
	const navigate = useNavigate();
	const { id, nonce } = useParams( {
		shouldThrow: false,
	} );

	useEffect( () => {
		if ( ! id || ! nonce ) {
			return;
		}

		const fetchPlugin = async () => {
			const response = await SendCommand( 'wppic_get_custom_plugin_data', {
				nonce,
				id,
			} );
			const { success, data } = response.data;
			if ( success ) {
				setPluginData( { ...data.data.content, post_id: id } );
			} else {
				setErrorMessage( data.message );
				setIsError( true );
			}
		};
		// Fetch options.
		fetchPlugin();
	}, [ id, nonce ] );

	return (
		<Interface isError={ isError } errorMessage={ errorMessage } data={ pluginData } editMode={ id > 0 } { ...props } />
	);
};

/**
 * NewPlugin Component.
 *
 * This component handles the creation of new custom plugin cards.
 * It provides a form interface for users to input plugin information
 * and submit it to create a new plugin entry.
 *
 * @since 1.0.0
 * @since 1.1.0 Added form validation and error handling.
 *
 * @param {Object}   props             - The component props.
 * @param {string}   props.title       - The title of the plugin.
 * @param {string}   props.description - The description of the plugin.
 * @param {string}   props.version     - The version number of the plugin.
 * @param {string}   props.author      - The author of the plugin.
 * @param {string}   props.pluginUrl   - The URL to the plugin.
 * @param {string}   props.downloadUrl - The download URL for the plugin.
 * @param {string}   props.icon        - The icon URL for the plugin.
 * @param {boolean}  props.isActive    - Whether the plugin is currently active.
 * @param {Function} props.onSubmit    - Callback function when form is submitted.
 * @param {Function} props.onCancel    - Callback function when form is cancelled.
 *
 * @return {JSX.Element} The rendered NewPlugin component.
 *
 */
const Interface = ( props ) => {
	const { editMode } = props;
	const [ data, setData ] = useState( props.data );

	const navigate = useNavigate();
	const [ isChecking, setIsChecking ] = useState( false );
	const [ isError, setIsError ] = useState( props.isError || false );
	const [ isWarning, setIsWarning ] = useState( false );
	const [ errorMessage, setErrorMessage ] = useState( props.errorMessage || '' );
	const [ warningMessage, setWarningMessage ] = useState( '' );
	const [ pluginSlugInputRef, setPluginSlugInputRef ] = useState( null );
	const [ isEditing, setIsEditing ] = useState( editMode ? true : false );
	const [ loading, setLoading ] = useState( editMode ? true : false );
	const [ isFromRest, setIsFromRest ] = useState( data.isFromRest || false );

	const checkPluginSlug = async ( slug ) => {
		// If data is set, we're editing, so we don't need to check the slug. Will check on save.
		if ( Object.keys( data ).length > 0 ) {
			setIsChecking( false );
			return;
		}

		const checkPluginPromise = SendCommand( 'wppic_check_plugin_slug', { slug, nonce: wppicAdminCustomPlugin.checkPluginSlugNonce } );
		checkPluginPromise.catch( () => {
			setErrorMessage( __( 'There has been an error communicating with the server. Please try again.', 'wp-plugin-info-card' ) );
			setIsError( true );
			setIsChecking( false );
		} );
		const response = await checkPluginPromise;

		setIsChecking( false );
		const { success } = response.data;
		if ( success ) {
			const { data: responseData } = response.data;
			if ( responseData.display ) {
				setWarningMessage( responseData.message );
				setIsWarning( true );
			} else {
				setWarningMessage( '' );
				setIsWarning( false );
			}
		} else {
			const { data: responseData } = response.data;
			setError( 'slug', { message: responseData.message, type: 'custom' } );
			pluginSlugInputRef.focus();
		}
	};

	const {
		control,
		handleSubmit,
		getValues,
		reset,
		setValue,
		setError,
		clearErrors,
		trigger,
	} = useForm( {
		defaultValues: {
			post_id: data.id || 0,
			nonce: escapeEditableHTML( wppicAdminCustomPlugin.saveNonce ),
			pluginIconId: data.pluginIconId || 0,
			pluginBannerId: data.pluginBannerId || 0,
			pluginIconUrl: escapeEditableHTML( data.pluginIconUrl || '' ),
			pluginBannerUrl: escapeEditableHTML( data.pluginBannerUrl || '' ),
			name: escapeEditableHTML( data.name || '' ),
			slug: escapeEditableHTML( data.slug || '' ),
			shortDescription: escapeEditableHTML( data.shortDescription || '' ),
			url: escapeEditableHTML( data.url || '' ),
			homepage: escapeEditableHTML( data.homepage || '' ),
			downloadLink: escapeEditableHTML( data.downloadLink || '' ),
			reviewsUrl: escapeEditableHTML( data.reviewsUrl || '' ),
			version: escapeEditableHTML( data.version || '' ),
			author: escapeEditableHTML( data.author || '' ),
			authorProfile: escapeEditableHTML( data.authorProfile || '' ),
			contributors: escapeEditableHTML( data.contributors || '' ),
			requires: data.requires || '',
			tested: escapeEditableHTML( data.tested || '' ),
			rating: escapeEditableHTML( data.rating || '' ),
			numRatings: data.numRatings || '',
			downloaded: data.downloaded || '',
			activeInstalls: data.activeInstalls || '',
			requiresPHP: escapeEditableHTML( data.requiresPHP || '' ),
			lastUpdated: escapeEditableHTML( data.lastUpdated || '' ),
			ratings: escapeEditableHTML( data.ratings || '' ),
			added: escapeEditableHTML( data.added || '' ),
			enableRestApi: escapeEditableHTML( data.enableRestApi || 'false' ),
			restApiPasscode: escapeEditableHTML( data.restApiPasscode || wppicAdminCustomPlugin.tempPasscode ),
			restApiDataVersion: data.restApiDataVersion || 1,
			screenshots: Array.isArray( data.screenshots ) ? data.screenshots : [],
			screenshotsPending: Number( data.screenshotsPending ) || 0,
			screenshotsFailed: Array.isArray( data.screenshotsFailed ) ? data.screenshotsFailed : [],
			screenshotsEdited: '0',
		},
	} );
	const formValues = useWatch( { control } );
	const { errors, isDirty, dirtyFields } = useFormState( {
		control,
	} );

	// Media uploader for citation image upload.
	const { openMediaUploader } = useMediaUploader();

	/**
	 * Placeholder for submit event.
	 *
	 * @param {Object} formData contains the form data.
	 */
	const onSubmit = ( formData ) => {
	};

	const [ retryingScreenshots, setRetryingScreenshots ] = useState( false );
	const [ screenshotRetryNotice, setScreenshotRetryNotice ] = useState( '' );

	/**
	 * Download failed screenshots again for this plugin.
	 */
	const retryFailedScreenshots = async () => {
		const postId = Number( getValues( 'post_id' ) ) || 0;
		if ( ! postId ) {
			return;
		}
		setRetryingScreenshots( true );
		setScreenshotRetryNotice( '' );
		const response = await SendCommand( 'wppic_retry_plugin_screenshots', {
			nonce: getValues( 'nonce' ),
			postId,
		} );
		const payload = response?.data;
		if ( payload?.success ) {
			setValue( 'screenshots', Array.isArray( payload.data?.screenshots ) ? payload.data.screenshots : [] );
			setValue( 'screenshotsPending', Number( payload.data?.screenshotsPending ) || 0 );
			setValue( 'screenshotsFailed', Array.isArray( payload.data?.screenshotsFailed ) ? payload.data.screenshotsFailed : [] );
			const retryErrors = Array.isArray( payload.data?.errors ) ? payload.data.errors.filter( Boolean ) : [];
			if ( retryErrors.length > 0 ) {
				setScreenshotRetryNotice( retryErrors.join( ' ' ) );
			}
		} else if ( payload?.data?.message ) {
			setScreenshotRetryNotice( payload.data.message );
		}
		setRetryingScreenshots( false );
	};

	useEffect( () => {
		if ( Object.keys( props.data ).length > 0 ) {
			setIsEditing( true );
			setIsFromRest( props.data.isFromRest );
			setData( props.data );
			reset( props.data );
			setValue( 'nonce', escapeEditableHTML( wppicAdminCustomPlugin.saveNonce ) );
			setValue( 'screenshotsEdited', '0' );
			setLoading( false );
		} else {
			// No data probably.
			setIsError( props.isError || false );
			setErrorMessage( props.errorMessage || '' );
		}
	}, [ props.data, reset, props.isError, props.errorMessage ] );

	const formTable = (
		<table className="form-table form-table-row-sections">
			<tbody>
				<tr>
					<th scope="row">
						{ __( 'Plugin Details', 'wp-plugin-info-card' ) }
					</th>
					<td>
						{
							isFromRest && (
								<div className="wppic-admin-row">
									<Notice
										message={ __( 'This plugin has been imported from a REST API. Fields are read only. You can resync the plugin data by clicking the "Sync From REST" button in the sidebar.', 'wp-plugin-info-card' ) }
										status="warning"
										politeness="assertive"
										icon={ () => <TriangleAlert style={ { color: 'currentColor' } } /> }
										inline={ false }
									/>
								</div>
							)
						}
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="name"
								rules={ { required: true } }
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											placeholder={ __( 'Enter Plugin Name', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'name' );
											} }
											className={
												classnames( 'wppic-admin-input is-required',
													{ 'has-error': errors?.name },
												) }
											help={ __( 'Enter the name of the plugin.', 'wp-plugin-info-card' ) }
											label={ __( 'Plugin Name', 'wp-plugin-info-card' ) }
											disabled={ isFromRest }
										/>
										{ errors?.name && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
											/>
										) }
									</>
								) }
							/>
							<Controller
								control={ control }
								name="post_id"
								render={ ( { field } ) => (
									<input type="hidden" { ...field } />
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="slug"
								rules={ {
									required: true,
									pattern: /^[-_a-z0-9]+$/,
								} }
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											placeholder={ __( 'Enter Plugin Slug', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.slug } ) }
											help={ __( 'Enter the slug of the plugin. It must be unique and contain only lowercase letters, dashes, and underscores.', 'wp-plugin-info-card' ) }
											label={ __( 'Plugin Slug', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												clearErrors( 'slug' );
												field.onChange( value );
											} }
											ref={ setPluginSlugInputRef }
											onBlur={ ( value ) => {
												trigger( 'slug' );
												setIsChecking( true );
												setErrorMessage( '' );
												setIsError( false );
												checkPluginSlug( getValues( 'slug' ) );
											} }
											disabled={ isFromRest }
										/>
										{ isChecking && (
											<div className="wppic-admin-row">
												<BeatLoader color={ '#333' } loading={ true } cssOverride={ true } size={ 10 } speedMultiplier={ 0.65 } />
											</div>
										) }
										{ ( isWarning && warningMessage ) && (
											<div className="wppic-admin-row">
												<Notice
													message={ warningMessage }
													status="warning"
													politeness="assertive"
													icon={ () => <AlertCircle style={ { color: 'currentColor' } } /> }
													inline={ false }
												/>
											</div>
										) }
										{ ( errors?.slug && errors?.slug?.type === 'pattern' ) && (
											<div className="wppic-admin-row">
												<Notice
													message={ __( 'The slug must contain only lowercase letters and underscores.', 'wp-plugin-info-card' ) }
													status="error"
													politeness="assertive"
													icon={ () => <AlertCircle style={ { color: 'currentColor' } } /> }
													inline={ false }
												/>
											</div>
										) }
										{ ( errors?.slug && errors?.slug?.type === 'required' ) && (
											<div className="wppic-admin-row">
												<Notice
													message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
													status="error"
													inline={ false }
												/>
											</div>
										) }
										{ ( errors?.slug && errors?.slug?.type === 'custom' ) && (
											<div className="wppic-admin-row">
												<Notice
													message={ errors?.slug?.message }
													status="error"
													inline={ false }
												/>
											</div>
										) }
									</>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="shortDescription"
								rules={ { required: true } }
								render={ ( { field } ) => (
									<>
										<TextareaControl
											{ ...field }
											maxLength={ 150 }
											placeholder={ __( 'Enter a Short Description', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.shortDescription } ) }
											help={ __( 'Enter the a short description of the plugin. Max 150 characters.', 'wp-plugin-info-card' ) }
											label={ __( 'Short Description', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'shortDescription' );
											} }
											disabled={ isFromRest }
										/>
										{ errors?.shortDescription?.type === 'required' && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
											/>
										) }
									</>
								) }
							/>
						</div>
					</td>
				</tr>
				<tr>
					<th scope="row">
						{ __( 'Icons and Banners', 'wp-plugin-info-card' ) }
					</th>
					<td>
						<div className="wppic-admin-row">
							<BaseControl
								id="wppic-admin-plugin-icon-control"
								help={ __( 'Select an Icon with dimensions 256x256', 'wp-plugin-infocard' ) }
								label={ __( 'Upload a Plugin Icon', 'wp-plugin-info-card' ) }
								className={
									classnames( 'wppic-admin-input is-required',
										{ 'has-error': errors?.pluginIconUrl },
									)
								}
							>
								{ getValues( 'pluginIconUrl' ) && (
									<div className="wppic-admin-image-preview">
										<img
											src={ getValues( 'pluginIconUrl' ) }
											alt={ __( 'Default Icon', 'wp-plugin-info-card' ) }
											width="180"
											height="180"
											style={ {
												width: '180px',
												height: '180px',
											} }
										/>
									</div>
								) }
								<div className="wppic-admin-button-row">
									<Button
										variant="secondary"
										className="wppic-btn wppic-btn-alt"
										onClick={ () => {
											openMediaUploader( {
												attachmentId: 0,
												title: __( 'Select Default Plugin Icon', 'wp-plugin-info-card' ),
												suggestedWidth: 256,
												suggestedHeight: 256,
												cropSettings: {
													width: 256,
													height: 256,
												},
												aspectRatio: '1:1',
											}, ( media ) => {
												setValue( 'pluginIconId', media.id );
												setValue( 'pluginIconUrl', media.url );
											} );
										} }
										help={ __( 'Select an Icon with dimensions 256x256', 'wp-plugin-info-card' ) }
										disabled={ isFromRest }
									>
										{ __( 'Upload Icon', 'wp-plugin-info-card' ) }
									</Button>
									{ ( getValues( 'pluginIconId' ) !== 0 ) && (
										<Button
											variant="secondary"
											className="wppic-btn wppic-btn-alt"
											onClick={ () => {
												setValue( 'pluginIconId', 0 );
												setValue( 'pluginIconUrl', '' );
											} }
											isDestructive={ true }
											disabled={ isFromRest }
										>
											{ __( 'Remove Icon', 'wp-plugin-info-card' ) }
										</Button>
									) }

								</div>
							</BaseControl>
						</div>
						<div className="wppic-admin-row">
							<BaseControl
								id="wppic-admin-plugin-banner-control"
								help={ __( 'Select an Icon with dimensions 1544x500', 'wp-plugin-info-card' ) }
								label={ __( 'Upload a Plugin Banner', 'wp-plugin-info-card' ) }
								className={
									classnames( 'wppic-admin-input is-required',
										{ 'has-error': errors?.pluginBannerUrl },
									)
								}
							>
								{ getValues( 'pluginBannerUrl' ) && (
									<div className="wppic-admin-image-preview">
										<img
											src={ getValues( 'pluginBannerUrl' ) }
											alt={ __( 'Default Icon', 'wp-plugin-info-card' ) }
											width="180"
											height="180"
											style={ {
												width: '772px',
												height: '250px',
											} }
										/>
									</div>
								) }
								<div className="wppic-admin-button-row">
									<Button
										variant="secondary"
										className="wppic-btn wppic-btn-alt"
										onClick={ () => {
											openMediaUploader( {
												attachmentId: 0,
												title: __( 'Select Plugin Banner', 'wp-plugin-info-card' ),
												suggestedWidth: 1544,
												suggestedHeight: 500,
												cropSettings: {
													width: 1544,
													height: 500,
												},
												aspectRatio: '386:125',
											}, ( media ) => {
												setValue( 'pluginBannerId', media.id );
												setValue( 'pluginBannerUrl', media.url );
											} );
										} }
										help={ __( 'Select an Icon with dimensions 1544x500', 'wp-plugin-info-card' ) }
										disabled={ isFromRest }
									>
										{ __( 'Upload Banner Image', 'wp-plugin-info-card' ) }
									</Button>
									{ ( getValues( 'pluginBannerId' ) !== 0 ) && (
										<Button
											variant="secondary"
											className="wppic-btn wppic-btn-alt"
											onClick={ () => {
												setValue( 'pluginBannerId', 0 );
												setValue( 'pluginBannerUrl', '' );
											} }
											isDestructive={ true }
											disabled={ isFromRest }
										>
											{ __( 'Remove Banner', 'wp-plugin-info-card' ) }
										</Button>
									) }
								</div>
							</BaseControl>
						</div>
					</td>
				</tr>
				<tr>
					<th scope="row">
						{ __( 'Screenshots', 'wp-plugin-info-card' ) }
					</th>
					<td>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="screenshots"
								render={ ( { field } ) => (
									<ScreenshotRepeater
										screenshots={ field.value }
										pendingCount={ formValues?.screenshotsPending }
										failed={ formValues?.screenshotsFailed }
										retryNotice={ screenshotRetryNotice }
										retrying={ retryingScreenshots }
										disabled={ isFromRest }
										onChange={ ( next ) => {
											field.onChange( Array.isArray( next ) ? next : [] );
											setValue( 'screenshotsEdited', '1' );
										} }
										onRetry={ Number( formValues?.post_id ) > 0 ? retryFailedScreenshots : null }
									/>
								) }
							/>
						</div>
					</td>
				</tr>
				<tr>
					<th scope="row">
						{ __( 'Plugin Details', 'wp-plugin-info-card' ) }
					</th>
					<td>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="version"
								rules={ { required: true } }
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											placeholder={ __( 'Enter Plugin Version', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.version } ) }
											help={ __( 'Enter the version of the plugin.', 'wp-plugin-info-card' ) }
											label={ __( 'Version', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'version' );
											} }
											disabled={ isFromRest }
										/>
										{ errors?.version?.type === 'required' && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
											/>
										) }
									</>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="requires"
								rules={ { required: true } }
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											placeholder={ __( 'Enter Required WordPress Version', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.requires } ) }
											help={ __( 'Enter the minimum WordPress version required (e.g., 6.5).', 'wp-plugin-info-card' ) }
											label={ __( 'Required WordPress Version', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'requires' );
											} }
											disabled={ isFromRest }
										/>
										{ errors?.requires?.type === 'required' && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
											/>
										) }
									</>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="tested"
								rules={ { required: true } }
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											placeholder={ __( 'Enter Tested WordPress Version', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.tested } ) }
											help={ __( 'Enter the WordPress version this plugin has been tested with (e.g., 6.5).', 'wp-plugin-info-card' ) }
											label={ __( 'Tested WordPress Version', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'tested' );
											} }
											disabled={ isFromRest }
										/>
										{ errors?.tested?.type === 'required' && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
											/>
										) }
									</>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="requiresPHP"
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											placeholder={ __( 'Enter Required PHP Version', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input', { 'has-error': errors?.requiresPHP } ) }
											help={ __( 'Enter the minimum PHP version required (e.g., 8.0).', 'wp-plugin-info-card' ) }
											label={ __( 'Required PHP Version', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'requiresPHP' );
											} }
											disabled={ isFromRest }
										/>
										{ errors?.requiresPHP?.type === 'required' && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
											/>
										) }
									</>
								) }
							/>
						</div>
					</td>
				</tr>
				<tr>
					<th scope="row">
						{ __( 'Plugin Links', 'wp-plugin-info-card' ) }
					</th>
					<td>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="url"
								rules={ {
									required: true,
									pattern: /^https?:\/\/.+/,
								} }
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											placeholder={ __( 'Enter Plugin URL', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.url } ) }
											help={ __( 'Enter the URL for the plugin.', 'wp-plugin-info-card' ) }
											label={ __( 'Plugin URL', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'homepage' );
											} }
											disabled={ isFromRest }
										/>
										{ errors?.url?.type === 'required' && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
											/>
										) }
									</>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="homepage"
								rules={ {
									required: true,
									pattern: /^https?:\/\/.+/,
								} }
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											placeholder={ __( 'Enter Plugin Homepage URL', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.homepage } ) }
											help={ __( 'Enter the homepage URL for the plugin.', 'wp-plugin-info-card' ) }
											label={ __( 'Homepage URL', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'homepage' );
											} }
											disabled={ isFromRest }
										/>
										{ errors?.homepage?.type === 'required' && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
											/>
										) }
									</>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="downloadLink"
								rules={ {
									required: true,
									pattern: /^https?:\/\/.+/,
								} }
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											placeholder={ __( 'Enter Plugin Download URL', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.downloadLink } ) }
											help={ __( 'Enter the download URL for the plugin. This can be the same as the homepage URL.', 'wp-plugin-info-card' ) }
											label={ __( 'Download URL', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'downloadLink' );
											} }
											disabled={ isFromRest }
										/>
										{ errors?.downloadLink?.type === 'required' && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
											/>
										) }
									</>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="reviewsUrl"
								rules={ {
									required: true,
									pattern: /^https?:\/\/.+/,
								} }
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											placeholder={ __( 'Enter Plugin Reviews URL', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.reviewsUrl } ) }
											help={ __( 'Enter the reviews URL for the plugin.', 'wp-plugin-info-card' ) }
											label={ __( 'Reviews URL', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'reviewsUrl' );
											} }
											disabled={ isFromRest }
										/>
										{ errors?.reviewsUrl?.type === 'required' && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
											/>
										) }
									</>
								) }
							/>
						</div>
					</td>
				</tr>
				<tr>
					<th scope="row">
						{ __( 'Plugin Author', 'wp-plugin-info-card' ) }
					</th>
					<td>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="author"
								rules={ { required: true } }
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											placeholder={ __( 'Enter Plugin Author', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.author } ) }
											help={ __( 'Enter the name of the plugin author.', 'wp-plugin-info-card' ) }
											label={ __( 'Author Name', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'author' );
											} }
											disabled={ isFromRest }
										/>
										{ errors?.author?.type === 'required' && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
											/>
										) }
									</>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="authorProfile"
								rules={ {
									pattern: /^https?:\/\/.+/,
								} }
								render={ ( { field } ) => (
									<TextControl
										{ ...field }
										placeholder={ __( 'Enter Author Profile URL', 'wp-plugin-info-card' ) }
										className="wppic-admin-input"
										help={ __( 'Enter the URL to the author\'s profile.', 'wp-plugin-info-card' ) }
										label={ __( 'Author Profile URL', 'wp-plugin-info-card' ) }
										disabled={ isFromRest }
									/>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="contributors"
								render={ ( { field } ) => (
									<TextControl
										{ ...field }
										placeholder={ __( 'Enter Plugin Contributors', 'wp-plugin-info-card' ) }
										className="wppic-admin-input"
										help={ __( 'Enter comma-separated WordPress.org usernames of contributors.', 'wp-plugin-info-card' ) }
										label={ __( 'Contributors', 'wp-plugin-info-card' ) }
										disabled={ isFromRest }
									/>
								) }
							/>
						</div>
					</td>
				</tr>
				<tr>
					<th scope="row">
						{ __( 'Plugin Stats', 'wp-plugin-info-card' ) }
					</th>
					<td>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="rating"
								rules={ { required: true } }
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											type="number"
											min="0"
											max="100"
											placeholder={ __( 'Enter Plugin Rating', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.rating } ) }
											help={ __( 'Enter the plugin rating percentage (0-100%).', 'wp-plugin-info-card' ) }
											label={ __( 'Rating', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'rating' );
											} }
											disabled={ isFromRest }
										/>
										{ errors?.rating?.type === 'required' && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
												inline={ false }
											/>
										) }
									</>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="numRatings"
								rules={ { required: true } }
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											type="number"
											min="0"
											placeholder={ __( 'Enter Number of Ratings', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.numRatings } ) }
											help={ __( 'Enter the total number of ratings.', 'wp-plugin-info-card' ) }
											label={ __( 'Number of Ratings', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'numRatings' );
											} }
											disabled={ isFromRest }
										/>
										{ errors?.numRatings?.type === 'required' && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
												inline={ false }
											/>
										) }
									</>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="downloaded"
								render={ ( { field } ) => (
									<TextControl
										{ ...field }
										type="number"
										min="0"
										placeholder={ __( 'Enter Download Count', 'wp-plugin-info-card' ) }
										className="wppic-admin-input"
										help={ __( 'Enter the total number of downloads.', 'wp-plugin-info-card' ) }
										label={ __( 'Downloads', 'wp-plugin-info-card' ) }
										disabled={ isFromRest }
									/>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="activeInstalls"
								rules={ { required: true } }
								render={ ( { field } ) => (
									<>
										<TextControl
											{ ...field }
											type="number"
											min="0"
											placeholder={ __( 'Enter Active Installs', 'wp-plugin-info-card' ) }
											className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.activeInstalls } ) }
											help={ __( 'Enter the number of active installations.', 'wp-plugin-info-card' ) }
											label={ __( 'Active Installs', 'wp-plugin-info-card' ) }
											onChange={ ( value ) => {
												field.onChange( value );
												clearErrors( 'activeInstalls' );
											} }
											disabled={ isFromRest }
										/>
										{ errors?.activeInstalls?.type === 'required' && (
											<Notice
												message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
												status="error"
												politeness="assertive"
												inline={ false }
											/>
										) }
									</>
								) }
							/>
						</div>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="lastUpdated"
								render={ ( { field } ) => (
									<TextControl
										{ ...field }
										type="date"
										placeholder={ __( 'Enter Last Updated Date', 'wp-plugin-info-card' ) }
										className="wppic-admin-input"
										help={ __( 'Enter the date when the plugin was last updated.', 'wp-plugin-info-card' ) }
										label={ __( 'Last Updated', 'wp-plugin-info-card' ) }
										disabled={ isFromRest }
									/>
								) }
							/>
						</div>
					</td>
				</tr>
				<tr>
					<th scope="row">
						{ __( 'REST API', 'wp-plugin-info-card' ) }
					</th>
					<td>
						<div className="wppic-admin-row">
							<Controller
								control={ control }
								name="enableRestApi"
								render={ ( { field } ) => (
									<ToggleControl
										{ ...field }
										onChange={ ( value ) => {
											field.onChange( value ? 'true' : 'false' );
										} }
										checked={ field.value === 'true' ? true : false }
										label={ __( 'Enable REST API', 'wp-plugin-info-card' ) }
										help={ __( 'Enable the REST API for the plugin. This will allow others to fetch your plugin via an endpoint.', 'wp-plugin-info-card' ) }
										disabled={ isFromRest }
									/>
								) }
							/>
						</div>
						{
							formValues.enableRestApi === 'true' && (
								<>
									<div className="wppic-admin-row">
										<Controller
											control={ control }
											name="restApiPasscode"
											rules={ {
												required: true,
												pattern: /^[a-zA-Z0-9]+$/,
											} }
											render={ ( { field } ) => (
												<>
													<TextControl
														{ ...field }
														type="text"
														placeholder={ __( 'Enter REST API Passcode', 'wp-plugin-info-card' ) }
														onBlur={ ( value ) => {
															trigger( 'restApiPasscode' );
														} }
														className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.restApiPasscode } ) }
														help={ __( '(Required) Enter the passcode for the REST API. This is used to prevent unauthorized access in case a passcode is being overused. Please consider the passcode something that can be viewed by the public.', 'wp-plugin-info-card' ) }
														label={ __( 'REST API Passcode', 'wp-plugin-info-card' ) }
														disabled={ isFromRest }
													/>
													{ errors?.restApiPasscode?.type === 'required' && (
														<Notice
															message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
															status="error"
															politeness="assertive"
														/>
													) }
													{ errors?.restApiPasscode?.type === 'pattern' && (
														<Notice
															message={ __( 'This field must only contain letters and numbers.', 'wp-plugin-info-card' ) }
															status="error"
															politeness="assertive"
														/>
													) }
												</>
											) }
										/>
									</div>
									<div className="wppic-admin-row">
										<Controller
											control={ control }
											name="restApiDataVersion"
											rules={ {
												required: true,
												pattern: /^[0-9]+$/,
											} }
											render={ ( { field } ) => (
												<>
													<TextControl
														{ ...field }
														type="number"
														placeholder={ __( 'Enter REST API Data Version', 'wp-plugin-info-card' ) }
														onBlur={ ( value ) => {
															trigger( 'restApiDataVersion' );
														} }
														className={ classnames( 'wppic-admin-input is-required', { 'has-error': errors?.restApiDataVersion } ) }
														help={ __( 'Increase the version by 1 if you make any image changes to the plugin. This will instruct subscribers to redownload images and other plugin data.', 'wp-plugin-info-card' ) }
														label={ __( 'REST API Data Version', 'wp-plugin-info-card' ) }
														disabled={ isFromRest }
													/>
													{ errors?.restApiDataVersion?.type === 'required' && (
														<Notice
															message={ __( 'This field is required.', 'wp-plugin-info-card' ) }
															status="error"
															politeness="assertive"
														/>
													) }
													{ errors?.restApiDataVersion?.type === 'pattern' && (
														<Notice
															message={ __( 'This field must only contain numbers.', 'wp-plugin-info-card' ) }
															status="error"
															politeness="assertive"
														/>
													) }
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

	return (
		<>
			<div className="wppic-admin-panel-container with-sidebar">
				<div className="wppic-admin-panel-options-wrapper">
					<form onSubmit={ handleSubmit( onSubmit ) }>
						<Breadcrumbs screen={ __( 'New Plugin', 'wp-plugin-info-card' ) } isEditing={ isEditing } />
						<div className="wppic-admin-panel-area">
							<div className="wppic-admin-panel-area__section">
								<h2>
									<PluginIcon />
									{ isEditing && (
										<span className="wppic-admin-panel-area__section-title-edit">
											{ __( 'Edit Plugin', 'wp-plugin-info-card' ) }
										</span>
									) }
									{ ! isEditing && (
										<span className="wppic-admin-panel-area__section-title-new">{ __( 'New Plugin', 'wp-plugin-info-card' ) }</span>
									) }
								</h2>
							</div>
							{
								isError && (
									<>
										<Notice
											message={ errorMessage }
											status="error"
											politeness="assertive"
										/>
										<div className="wppic-admin-buttons">
											<Button
												variant="secondary"
												onClick={ () => {
													navigate( { to: '/' } );
												} }
											>
												{ __( 'Go Back to Plugins', 'wp-plugin-info-card' ) }
											</Button>
										</div>
									</>
								)
							}
							{ ( loading && ! isError ) && (
								<div className="wppic-admin-panel-area__section-loading">
									<Spinner />
								</div>
							) }
							{ ! loading && ! isError && formTable }
							{ ! loading && ! isError && (
								<>
									<SaveCustomPluginButtons
										formValues={ formValues }
										setError={ setError }
										reset={ reset }
										errors={ errors }
										isFromRest={ isFromRest }
										isDirty={ isDirty }
										dirtyFields={ dirtyFields }
										trigger={ trigger }
										onSave={ ( values ) => {
											setTimeout( () => {
												navigate( { to: '/' } );
											}, 1200 );
										} }
										isEditing={ isEditing }
										onCancel={ () => {
											navigate( { to: '/' } );
										} }
									/>
								</>
							) }
						</div>
					</form>
				</div>
				<div className="wppic-admin-panel-sidebar">
					{
						( ! loading && isFromRest && ! isError ) && (
							<ImportSidebarRest { ...data } onPluginData={ ( newPluginData ) => {
								setIsFromRest( newPluginData.isFromRest );
								setData( newPluginData );
								reset( newPluginData );
							} } />
						)
					}
					{
						( ! loading && isEditing && ! isError ) && (
							<ImportSidebarDeletePlugin { ...data } onPluginData={ ( newPluginData ) => {
								setIsFromRest( newPluginData.isFromRest );
								setData( newPluginData );
								reset( newPluginData );
							} } />
						)
					}
					<div className="wppic-admin-panel-sidebar-card">
						<h3>
							<BookText />
							{ __( 'Documentation', 'wp-plugin-info-card' ) }
						</h3>
						<p>
							{ __(
								'Find out how to display your custom plugins with WP Plugin Info Card.',
								'wp-plugin-info-card',
							) }
						</p>
						<Button
							variant="secondary"
							href="https://docs.mediaron.com/product/wp-plugin-info-card/"
							className="wppic-btn wppic-btn-alt has-icon-right btn-full-width"
							icon={ () => <ExternalLink /> }
							iconPosition="left"
							target="_blank"
							rel="noopener noreferrer"
						>
							{ __( 'English Documentation', 'wp-plugin-info-card' ) }
						</Button>
					</div>
				</div>
			</div>
		</>
	);
};

export default NewPlugin;

import { Button } from '@wordpress/components';
import { __, sprintf, _n } from '@wordpress/i18n';
import useMediaUploader from '../../../hooks/useMediaUploader';

const MAX_SCREENSHOTS = 16;

/**
 * Ordered screenshot picker for a custom plugin.
 *
 * @param {Object}   props              Component props.
 * @param {Array}    props.screenshots  Saved attachments, each with id and url.
 * @param {number}   props.pendingCount Remote screenshots still waiting to download.
 * @param {Array}    props.failed       Screenshots that exhausted their download retries.
 * @param {string}   props.retryNotice  Visible result from the latest retry request.
 * @param {boolean}  props.retrying     Whether a retry request is in progress.
 * @param {boolean}  props.disabled     Whether the plugin is controlled by REST.
 * @param {Function} props.onChange     Called with the next screenshot list.
 * @param {Function} props.onRetry      Retries failed screenshots for the saved plugin.
 * @return {JSX.Element} Screenshot repeater.
 */
const ScreenshotRepeater = ( { screenshots, pendingCount, failed, retryNotice, retrying, disabled, onChange, onRetry } ) => {
	const items = Array.isArray( screenshots ) ? screenshots : [];
	const failures = Array.isArray( failed ) ? failed : [];
	const remaining = Number( pendingCount ) || 0;
	const { openMediaUploader } = useMediaUploader();

	const openPicker = ( index ) => {
		const current = index >= 0 ? items[ index ] : null;
		openMediaUploader( {
			attachmentId: current?.id || 0,
			title: __( 'Select Screenshot', 'wp-plugin-info-card' ),
			buttonLabel: __( 'Use Screenshot', 'wp-plugin-info-card' ),
			suggestedWidth: 1920,
			suggestedHeight: 1080,
			cropSettings: {
				width: 1920,
				height: 1080,
			},
			aspectRatio: '16:9',
		}, ( media ) => {
			if ( ! media?.id || ! media?.url ) {
				return;
			}
			const nextItem = {
				id: media.id,
				url: media.url,
			};
			const next = [ ...items ];
			if ( index >= 0 ) {
				next[ index ] = nextItem;
			} else if ( next.length < MAX_SCREENSHOTS ) {
				next.push( nextItem );
			}
			onChange( next );
		} );
	};

	const removeAt = ( index ) => {
		onChange( items.filter( ( item, itemIndex ) => itemIndex !== index ) );
	};

	const move = ( index, direction ) => {
		const target = index + direction;
		if ( target < 0 || target >= items.length ) {
			return;
		}
		const next = [ ...items ];
		const [ moved ] = next.splice( index, 1 );
		next.splice( target, 0, moved );
		onChange( next );
	};

	return (
		<div className="wppic-screenshot-repeater">
			<p className="description">
				{ __( 'Add up to 16 screenshots. The recommended size is 1920×1080.', 'wp-plugin-info-card' ) }
			</p>
			<p className="wppic-screenshot-repeater__count">
				{
					sprintf(
						/* translators: 1: current screenshot count, 2: maximum screenshots. */
						__( '%1$d of %2$d screenshots', 'wp-plugin-info-card' ),
						items.length,
						MAX_SCREENSHOTS,
					)
				}
			</p>
			{ items.map( ( item, index ) => (
				<div className="wppic-screenshot-repeater__row" key={ `${ item.id }-${ index }` }>
					<img
						className="wppic-screenshot-repeater__preview"
						src={ item.url }
						alt={
							sprintf(
								/* translators: %d: screenshot position, starting at 1. */
								__( 'Screenshot %d', 'wp-plugin-info-card' ),
								index + 1,
							)
						}
						width="320"
						height="180"
					/>
					<div className="wppic-screenshot-repeater__actions">
						<Button
							variant="secondary"
							className="wppic-btn wppic-btn-alt"
							onClick={ () => openPicker( index ) }
							disabled={ disabled }
						>
							{ __( 'Change', 'wp-plugin-info-card' ) }
						</Button>
						<Button
							variant="secondary"
							className="wppic-btn wppic-btn-alt"
							onClick={ () => move( index, -1 ) }
							disabled={ disabled || index === 0 }
						>
							{ __( 'Move up', 'wp-plugin-info-card' ) }
						</Button>
						<Button
							variant="secondary"
							className="wppic-btn wppic-btn-alt"
							onClick={ () => move( index, 1 ) }
							disabled={ disabled || index === items.length - 1 }
						>
							{ __( 'Move down', 'wp-plugin-info-card' ) }
						</Button>
						<Button
							variant="secondary"
							className="wppic-btn wppic-btn-alt"
							onClick={ () => removeAt( index ) }
							isDestructive={ true }
							disabled={ disabled }
						>
							{ __( 'Remove', 'wp-plugin-info-card' ) }
						</Button>
					</div>
				</div>
			) ) }
			<div className="wppic-screenshot-repeater__actions wppic-screenshot-repeater__add">
				<Button
					variant="secondary"
					className="wppic-btn wppic-btn-alt"
					onClick={ () => openPicker( -1 ) }
					disabled={ disabled || items.length >= MAX_SCREENSHOTS }
				>
					{ __( 'Add screenshot', 'wp-plugin-info-card' ) }
				</Button>
			</div>
			{ remaining > 0 && (
				<p className="description">
					{
						sprintf(
							/* translators: %d: number of screenshots still downloading. */
							_n(
								'%d screenshot is still downloading.',
								'%d screenshots are still downloading.',
								remaining,
								'wp-plugin-info-card',
							),
							remaining,
						)
					}
				</p>
			) }
			{ failures.length > 0 && (
				<div className="wppic-screenshot-repeater__failures">
					<p className="description">
						{
							sprintf(
								/* translators: %d: number of screenshots that failed to download. */
								_n(
									'%d screenshot could not be downloaded.',
									'%d screenshots could not be downloaded.',
									failures.length,
									'wp-plugin-info-card',
								),
								failures.length,
							)
						}
					</p>
					<ul>
						{ failures.map( ( item ) => (
							<li key={ item.url }>
								{ item.message ? `${ item.url } — ${ item.message }` : item.url }
							</li>
						) ) }
					</ul>
					{ onRetry && (
						<Button
							variant="secondary"
							className="wppic-btn wppic-btn-alt"
							onClick={ onRetry }
							disabled={ retrying }
						>
							{ retrying ? __( 'Retrying…', 'wp-plugin-info-card' ) : __( 'Retry failed screenshots', 'wp-plugin-info-card' ) }
						</Button>
					) }
				</div>
			) }
			{ !! retryNotice && (
				<p className="description">{ retryNotice }</p>
			) }
		</div>
	);
};

export default ScreenshotRepeater;

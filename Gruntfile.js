/**
 * Build WP Plugin Info Card zip for distribution.
 *
 * Ships the runtime files WordPress loads: main PHP, readme, assets, compiled
 * build/ and dist/, langs/, php/, templates/, and lib/. Source files in src/
 * stay out of the archive.
 *
 * lib/ is Composer output. `grunt` and `grunt release` run
 * `composer install --no-dev` first so PHPStan is not autoloaded on every
 * request, then restore require-dev after the zip is written.
 */
'use strict';

const { execSync } = require( 'child_process' );
const path = require( 'path' );

module.exports = function( grunt ) {
	const sharedZipFiles = [
		{ src: [ 'wp-plugin-info-card.php' ], dest: 'wp-plugin-info-card/', filter: 'isFile' },
		{ src: [ 'functions.php' ], dest: 'wp-plugin-info-card/', filter: 'isFile' },
		{ src: [ 'uninstall.php' ], dest: 'wp-plugin-info-card/', filter: 'isFile' },
		{ src: [ 'readme.txt' ], dest: 'wp-plugin-info-card/', filter: 'isFile' },
		{ src: [ 'LICENSE.md' ], dest: 'wp-plugin-info-card/', filter: 'isFile' },
		{ src: [ 'assets/**' ], dest: 'wp-plugin-info-card/' },
		{ src: [ 'build/**', '!build/**/*.map' ], dest: 'wp-plugin-info-card/' },
		{ src: [ 'dist/**', '!dist/**/*.map' ], dest: 'wp-plugin-info-card/' },
		{ src: [ 'langs/**' ], dest: 'wp-plugin-info-card/' },
		{ src: [ 'lib/**' ], dest: 'wp-plugin-info-card/' },
		{ src: [ 'php/**' ], dest: 'wp-plugin-info-card/' },
		{ src: [ 'templates/**' ], dest: 'wp-plugin-info-card/' },
	];

	grunt.registerTask(
		'composer-install-no-dev',
		'Install Composer deps without require-dev so lib/ autoload does not load PHPStan on every request.',
		function composerInstallNoDev() {
			try {
				execSync(
					'composer install --no-dev --no-interaction --optimize-autoloader',
					{
						stdio: 'inherit',
						cwd: path.resolve( __dirname ),
					},
				);
			} catch ( err ) {
				grunt.fail.fatal(
					'composer install --no-dev failed. Install Composer and run from the plugin root, or use grunt compress-only with a production lib/.',
				);
			}
		},
	);

	grunt.registerTask(
		'composer-install',
		'Restore Composer require-dev after a production zip build.',
		function composerInstall() {
			try {
				execSync(
					'composer install --no-interaction --optimize-autoloader',
					{
						stdio: 'inherit',
						cwd: path.resolve( __dirname ),
					},
				);
			} catch ( err ) {
				grunt.fail.fatal(
					'composer install failed. Install Composer and run from the plugin root.',
				);
			}
		},
	);

	grunt.initConfig( {
		zip: {
			production: {
				options: {
					archive: 'wp-plugin-info-card.zip',
				},
				files: sharedZipFiles,
			},
		},
	} );

	grunt.registerTask(
		'composer_guard',
		'Add ABSPATH guards to Composer-generated files.',
		function() {
			const done = this.async();
			const { exec } = require( 'child_process' );
			exec(
				'php bin/add-composer-guards.php',
				{ cwd: path.resolve( __dirname ) },
				function( error, stdout, stderr ) {
					if ( error ) {
						grunt.log.error( error );
						if ( stderr ) {
							grunt.log.error( stderr );
						}
						done( false );
						return;
					}
					grunt.log.write( stdout );
					done();
				},
			);
		},
	);

	const productionZip = [
		'composer-install-no-dev',
		'composer_guard',
		'zip:production',
		'composer-install',
	];

	grunt.registerTask( 'default', productionZip );
	grunt.registerTask( 'release', productionZip );
	grunt.registerTask( 'compress-only', [ 'composer_guard', 'zip:production' ] );

	grunt.loadNpmTasks( 'grunt-contrib-compress' );
	grunt.renameTask( 'compress', 'zip' );
};

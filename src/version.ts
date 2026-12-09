declare const __APP_VERSION__: string;

/** Version of the code running in this tab (git commit of the build). */
export const APP_VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

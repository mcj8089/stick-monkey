/**
 * Domain lock configuration.
 * The game only runs on the whitelisted hosts; any other host sees the notice
 * for `redirectDelay` seconds and is then redirected to the official site.
 */
export const DOMAINS_CONFIG = {
  enabled: true,
  allowedHosts: [
    'localhost',
    '127.0.0.1',
    'pipygames.com',
    'www.pipygames.com',
  ],
  allowLocalFile: true,        // opening dist/index.html straight from disk
  redirectUrl: 'https://pipygames.com',
  redirectDelay: 3,            // seconds before the bounce
  noticeTitle: 'Unauthorised host',
  message: 'This site is not authorised to host this game. Taking you to pipygames.com ...',
};

export default DOMAINS_CONFIG;

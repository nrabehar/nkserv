Object.assign(process.env, {
  DATABASE_URL: 'postgres://x@127.0.0.1:1/x',
  NKSERV_MASTER_KEY: 'ab'.repeat(32),
  NKSERV_PROXY_TOKEN: 'p',
  NKSERV_PUBLIC_URL: 'http://localhost:4000',
  NKSERV_APPS_DOMAIN: 'apps.test',
})

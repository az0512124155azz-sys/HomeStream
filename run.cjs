process.env.PM2_HOME=require('path').join(__dirname,'.pm2')
process.argv=[process.execPath,require.resolve('pm2/bin/pm2-runtime'),'start','server.mjs','--name','home-stream']
require('pm2/bin/pm2-runtime')

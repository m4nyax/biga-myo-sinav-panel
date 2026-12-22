module.exports = {
  apps: [
    {
      name: 'sinav-panel',
      cwd: '/home/ubuntu/sinav-panel',
      script: 'server/dist/index.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '350M',
      env: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: 3001,
        DB_PATH: './data/sinav-panel.db',
        COOKIE_SECURE: 'true',
      },
      out_file: '/home/ubuntu/sinav-panel/logs/pm2-out.log',
      error_file: '/home/ubuntu/sinav-panel/logs/pm2-error.log',
      merge_logs: true,
      time: true,
    },
  ],
};

// Configuration PM2 (gestionnaire de processus Node.js sur un VPS)
// pm2 redémarre l'API si elle plante et au redémarrage du serveur (pm2 startup).
module.exports = {
  apps: [
    {
      name: "portfolio-api",
      cwd: __dirname + "/../api",
      script: "app.js",
      exec_mode: "fork",
      instances: 1,
      env: { NODE_ENV: "production" },
      max_memory_restart: "300M",
      out_file: "/var/log/portfolio/api.out.log",
      error_file: "/var/log/portfolio/api.err.log",
    },
  ],
};

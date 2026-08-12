#!/bin/bash
set -e

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y curl git nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs

cd /root
if [ ! -d async-job-processor ]; then
  git clone https://github.com/sauravlal15/async-job-processor.git
fi
cd /root/async-job-processor/frontend
npm install
npm run build
cd /root/async-job-processor/backend
npm install
npm install -g pm2
pm2 stop backend || true
pm2 delete backend || true
pm2 start npm --name backend -- start
pm2 save

cat >/etc/nginx/sites-available/async-job-processor <<'EOF'
server {
  listen 80;
  server_name _;

  root /root/async-job-processor/frontend/dist;
  index index.html;

  location /api/ {
    proxy_pass http://127.0.0.1:3001/;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }

  location / {
    try_files $uri /index.html;
  }
}
EOF

rm -f /etc/nginx/sites-enabled/default
ln -sf /etc/nginx/sites-available/async-job-processor /etc/nginx/sites-enabled/async-job-processor
nginx -t
systemctl restart nginx

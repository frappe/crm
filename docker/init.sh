#!/bin/bash
set -e

# The bundled development MariaDB service has no TLS, but MariaDB 11.4+
# clients require it by default. Preserve any custom client configuration.
if [ ! -e "$HOME/.my.cnf" ]; then
    printf '[client]\nskip-ssl\n' > "$HOME/.my.cnf"
fi

if [ -d "/home/frappe/frappe-bench/apps/frappe" ]; then
    echo "Bench already exists, skipping init"
    cd frappe-bench
    # A failed new-site can leave the bench directory with an empty database.
    # Do not start it or recreate its database automatically on a restart.
    if ! installed_apps=$(bench --site crm.localhost list-apps) ||
        ! grep -Eq '^crm([[:space:]]|$)' <<< "$installed_apps"; then
        echo "CRM site is not ready. Check the database connection and earlier setup logs before restarting." >&2
        exit 1
    fi
    exec bench start
else
    echo "Creating new bench..."
fi

bench init --skip-redis-config-generation frappe-bench --version version-15

cd frappe-bench

# Use containers instead of localhost
bench set-mariadb-host mariadb
bench set-redis-cache-host redis://redis:6379
bench set-redis-queue-host redis://redis:6379
bench set-redis-socketio-host redis://redis:6379

# Remove redis, watch from Procfile
sed -i '/redis/d' ./Procfile
sed -i '/watch/d' ./Procfile

bench get-app whatsapp
bench get-app crm --branch main

bench new-site crm.localhost \
    --force \
    --mariadb-root-password 123 \
    --admin-password admin \
    --no-mariadb-socket

bench --site crm.localhost install-app crm
bench --site crm.localhost set-config developer_mode 1
bench --site crm.localhost set-config mute_emails 1
bench --site crm.localhost set-config server_script_enabled 1
bench --site crm.localhost clear-cache
bench use crm.localhost

exec bench start

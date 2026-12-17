# ---- Base image ----
# Official InfluxDB 2.7 image, Alpine-based for small size
FROM influxdb:2.7.11-alpine

# ---- Metadata ----
LABEL maintainer="me.com"
LABEL description="Customised InfluxDB 2.x image with pre-configured bucket, org, and token"

# ---- Arguments (build-time configurable) ----
# These can be overridden with --build-arg during docker build
ARG INFLUXDB_ORG="iot_org"
ARG INFLUXDB_BUCKET="sensor_data"
ARG INFLUXDB_RETENTION="30d"          #Retention period for the initial bucket
ARG INFLUXDB_USERNAME="admin"
ARG INFLUXDB_PASSWORD="SecurePass123!"

# ---- Environment variables (runtime configuration) ----
# InfluxDB reads many settings from the environment.
# Variables starting with DOCKER_INFLUXDB_INIT_* are only used during initial setup
# when the /var/lib/influxdb2 directory is empty.
ENV DOCKER_INFLUXDB_INIT_MODE="setup" \
    DOCKER_INFLUXDB_INIT_ORG="${INFLUXDB_ORG}" \
    DOCKER_INFLUXDB_INIT_BUCKET="${INFLUXDB_BUCKET}" \
    DOCKER_INFLUXDB_INIT_RETENTION="${INFLUXDB_RETENTION}" \
    DOCKER_INFLUXDB_INIT_USERNAME="${INFLUXDB_USERNAME}" \
    DOCKER_INFLUXDB_INIT_PASSWORD="${INFLUXDB_PASSWORD}" 
    # Optional: if you need a static admin token, set it; otherwise InfluxDB generates one.
    # DOCKER_INFLUXDB_INIT_ADMIN_TOKEN="my-super-secret-token"
    # The generated token is printed in the logs on first run.

# ---- Data volume ----
# /var/lib/influxdb2 is where InfluxDB stores its BoltDB and Engine data.
# Declaring it as a volume ensures data persists across container restarts/rebuilds.
# VOLUME /var/lib/influxdb2

# ---- Port exposure ----
# Port 8086 is the main HTTP API (queries, writes, UI)
EXPOSE 8086

# ---- Health check (optional but recommended) ----
# Uses InfluxDB's built-in health endpoint
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD influx ping || exit 1

# ---- Custom initialisation (optional) ----
# If you need to run custom setup scripts (e.g., pre-create dashboards, tasks),
# you can copy them and use a custom entrypoint.
# COPY ./init-scripts/ /docker-entrypoint-initdb.d/
# The official image's entrypoint will execute .sh files in that directory
# after the initial setup completes.
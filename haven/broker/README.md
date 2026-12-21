# Haven MQTT broker

This is a separate Haven configuration; it does not modify `broker/mosquitto.conf` or `broker/acl`.

- Listener: `1883` (use TLS and another port for a production deployment).
- Namespace: `haven/haven01`.
- Device user: `haven-esp32` (write telemetry/status/ack, read commands).
- Backend user: `haven-backend` (read device messages, write commands).

Create a local password file with `mosquitto_passwd`, mount it and this ACL at `/run/haven-mosquitto/`, then run:

```sh
mosquitto -c haven/broker/mosquitto.conf
```

For two houses on one broker, keep the historical `iot/groupe01` ACL and add a separate Haven listener/ACL as above. The topic namespaces and credentials are independent. Do not share the old `esp32-groupe01` or `backend` credentials with Haven.

/* Haven smart home - standalone ESP32/Wokwi firmware.
 * This file is intentionally separate from firmware/sketch.ino (legacy Smart Home).
 * 8 sensors and 13 ESP32-controlled devices; MQTT namespace: haven/<group>.
 * Copy secrets.h.example to secrets.h before compiling.
 */
#include <WiFi.h>
#include <MQTT.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <ESP32Servo.h>
#include <time.h>
#include "secrets.h"

#ifndef HAVEN_GROUP_ID
#define HAVEN_GROUP_ID "haven01"
#endif

// Sensor inputs (the same logical catalog as ../config/catalog.json).
const int PIN_DHT = 4;
const int PIN_LDR = 34;
const int PIN_PIR = 27;
const int PIN_SR04_TRIG = 26;
const int PIN_SR04_ECHO = 33;
const int PIN_MQ2 = 35;
const int PIN_SOIL = 36;   // VP / analog input
const int PIN_PM25 = 39;   // VN / analog proxy, not a real PMS sensor
const int PIN_CONTACT = 32;

// Thirteen independent Haven outputs. GPIO15 is a strapping pin on some
// DevKit boards; use another free GPIO if your board requires it.
const int DEVICE_COUNT = 13;
const char *DEVICE_IDS[DEVICE_COUNT] = {
  "living", "climate", "ventilation", "kitchen", "speaker", "dining", "bedroom",
  "shades", "garden", "pool", "irrigation", "gate", "camera"
};
const char *ACTUATORS[DEVICE_COUNT] = {
  "light_living", "climate", "ventilation", "light_kitchen", "speaker",
  "light_dining", "light_bedroom", "shades", "light_garden", "light_pool",
  "irrigation", "gate", "camera"
};
const int DEVICE_PINS[DEVICE_COUNT] = {
  2, 18, 19, 5, 21, 13, 14, 22, 16, 17, 15, 23, 25
};
const bool DEVICE_SERVOS[DEVICE_COUNT] = {
  false, false, false, false, false, false, false, true, false, false, false, true, false
};
String deviceValues[DEVICE_COUNT] = {
  "on", "on", "off", "on", "on", "on", "on", "open", "on", "on", "off", "locked", "off"
};

DHT dht(PIN_DHT, DHT22);
Servo shadesServo;
Servo gateServo;
WiFiClient net;
MQTTClient mqtt(2048);

unsigned long lastTelemetry = 0;
unsigned long lastReconnect = 0;
uint32_t sequence = 0;

void publishTelemetry();

String topic(const char *leaf) {
  return String("haven/") + HAVEN_GROUP_ID + "/" + leaf;
}

String messageId() {
  return String("haven-") + String(++sequence);
}

void publishJson(const char *leaf, JsonDocument &document, bool retained = false) {
  if (!mqtt.connected()) return;
  String output;
  serializeJson(document, output);
  mqtt.publish(topic(leaf), output, retained, 1);
}

void publishStatus(bool online = true) {
  JsonDocument document;
  document["device_id"] = "esp32-haven";
  document["online"] = online;
  document["group"] = HAVEN_GROUP_ID;
  publishJson("status", document, true);
}

void publishAck(const char *id, const char *status, const char *reason = "") {
  JsonDocument document;
  document["id"] = id;
  document["status"] = status;
  document["reason"] = reason;
  publishJson("ack", document);
}

int deviceIndex(const String &deviceId, const String &actuator) {
  for (int index = 0; index < DEVICE_COUNT; ++index) {
    if (deviceId == DEVICE_IDS[index] || actuator == ACTUATORS[index]) return index;
  }
  return -1;
}

void applyDevice(int index, const String &value) {
  const String id = DEVICE_IDS[index];
  bool valid = false;
  bool active = false;
  if (id == "shades") {
    valid = value == "open" || value == "closed";
    active = value == "open";
  } else if (id == "gate") {
    valid = value == "locked" || value == "unlocked";
    active = value == "unlocked";
  } else {
    valid = value == "on" || value == "off";
    active = value == "on";
  }
  if (!valid) return;

  deviceValues[index] = value;
  if (id == "shades") {
    shadesServo.write(active ? 170 : 10);
  } else if (id == "gate") {
    gateServo.write(active ? 90 : 0);
  } else {
    digitalWrite(DEVICE_PINS[index], active ? HIGH : LOW);
  }
}

void messageReceived(String &topicName, String &payload) {
  JsonDocument document;
  if (deserializeJson(document, payload)) return;
  const char *id = document["id"] | "";
  const char *device = document["device_id"] | "";
  const char *actuator = document["actuator"] | "";
  const char *value = document["value"] | "";
  const int index = deviceIndex(device, actuator);
  if (index < 0) {
    publishAck(id, "rejected", "unknown Haven device");
    return;
  }
  const String requested(value);
  const String idString(DEVICE_IDS[index]);
  const bool valid = idString == "shades"
    ? (requested == "open" || requested == "closed")
    : idString == "gate"
      ? (requested == "locked" || requested == "unlocked")
      : (requested == "on" || requested == "off");
  if (!valid) {
    publishAck(id, "rejected", "invalid value");
    return;
  }
  applyDevice(index, requested);
  publishAck(id, "done");
  publishTelemetry();
}

float readDistance() {
  digitalWrite(PIN_SR04_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_SR04_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_SR04_TRIG, LOW);
  const unsigned long duration = pulseIn(PIN_SR04_ECHO, HIGH, 30000);
  return duration ? duration / 58.0 : NAN;
}

void publishTelemetry() {
  if (!mqtt.connected()) return;
  JsonDocument document;
  document["msg_id"] = messageId();
  document["device_id"] = "esp32-haven";
  document["ts"] = (long)time(nullptr);
  JsonObject values = document["values"].to<JsonObject>();
  values["temperature"] = dht.readTemperature();
  values["humidity"] = dht.readHumidity();
  values["light"] = constrain(100000.0 - analogRead(PIN_LDR) * 24.0, 0.0, 100000.0);
  values["presence"] = digitalRead(PIN_PIR) ? 1 : 0;
  values["distance"] = readDistance();
  values["gas"] = analogRead(PIN_MQ2) * 100.0 / 4095.0;
  values["door_open"] = digitalRead(PIN_CONTACT) == LOW ? 1 : 0;
  values["soil_moisture"] = constrain(100.0 - analogRead(PIN_SOIL) * 100.0 / 4095.0, 0.0, 100.0);
  // Wokwi proxy only. Replace with a real PMS5003/UART sensor on hardware.
  values["pm25"] = analogRead(PIN_PM25) * 100.0 / 4095.0;
  JsonObject actuators = document["actuators"].to<JsonObject>();
  for (int index = 0; index < DEVICE_COUNT; ++index) {
    actuators[ACTUATORS[index]] = deviceValues[index];
  }
  publishJson("telemetry", document);
}

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long started = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - started < 15000) delay(250);
}

void connectMqtt() {
  if (mqtt.connected() || WiFi.status() != WL_CONNECTED) return;
  if (mqtt.connect(String("haven-esp32-") + String(ESP.getEfuseMac(), HEX), MQTT_USER, MQTT_PASSWORD)) {
    mqtt.subscribe(topic("commands"));
    publishStatus(true);
  }
}

void setup() {
  Serial.begin(115200);
  dht.begin();
  pinMode(PIN_SR04_TRIG, OUTPUT);
  pinMode(PIN_SR04_ECHO, INPUT);
  pinMode(PIN_PIR, INPUT);
  pinMode(PIN_CONTACT, INPUT_PULLUP);
  for (int index = 0; index < DEVICE_COUNT; ++index) {
    if (!DEVICE_SERVOS[index]) {
      pinMode(DEVICE_PINS[index], OUTPUT);
      digitalWrite(DEVICE_PINS[index], deviceValues[index] == "on" ? HIGH : LOW);
    }
  }
  shadesServo.attach(22);
  gateServo.attach(23);
  applyDevice(7, deviceValues[7]);
  applyDevice(11, deviceValues[11]);
  connectWifi();
  mqtt.begin(MQTT_HOST, MQTT_PORT, net);
  mqtt.onMessage(messageReceived);
  connectMqtt();
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) connectWifi();
  if (!mqtt.connected() && millis() - lastReconnect > 5000) {
    lastReconnect = millis();
    connectMqtt();
  }
  mqtt.loop();
  if (mqtt.connected() && millis() - lastTelemetry > 5000) {
    lastTelemetry = millis();
    publishTelemetry();
  }
}

/* Shared Smart Home - one ESP32 for legacy and Haven (Wokwi)
 * 8 capteurs : DHT22, LDR, PIR, HC-SR04, MQ-2, contact magnetique,
 * humidite du sol (analogique) et PM2.5 (entree analogique simulee dans Wokwi).
 * Actionneurs legacy : salon sur GPIO2, 9 zones via MCP23017, ventilateur
 * et pompe sur les canaux 9/10 du même expanseur, servo, buzzer et RFID.
 * Haven : 11 sorties via un second MCP23017 et deux servos sur RX2/D25.
 * Capteurs distribues dans les pieces, cables vers le boitier ESP32.
 * RFID MFRC522, MQTT bidirectionnel avec TLS, regles locales prioritaires.
 * Broches supplementaires : sol GPIO36 (VP Wokwi), PM2.5 GPIO39 (VN Wokwi),
 * stores sur GPIO16 (RX2), portail sur GPIO25. Le bus I2C utilise
 * GPIO17 (TX2) et GPIO15 (D15), partages par les trois expanders.
 */
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <MQTT.h>            // 256dpi/arduino-mqtt : publication QoS 1
#include <ArduinoJson.h>
#include <DHT.h>
#include <SPI.h>
#include <MFRC522.h>
#include <ESP32Servo.h>
#include <Preferences.h>
#include <Wire.h>
#include <Adafruit_MCP23X17.h>
#include <time.h>
#include "secrets.h"

#ifndef HAVEN_GROUP_ID
#define HAVEN_GROUP_ID "haven01"
#endif
#ifndef HAVEN_DEVICE_ID
#define HAVEN_DEVICE_ID "esp32-haven"
#endif
// Haven has its own host, port, username and password. Do not fall back to
// the legacy MQTT_* settings: the two namespaces must remain independent.
#ifndef HAVEN_MQTT_HOST
#error "Define HAVEN_MQTT_HOST in shared-wokwi/secrets.h"
#endif
#ifndef HAVEN_MQTT_PORT
#error "Define HAVEN_MQTT_PORT in shared-wokwi/secrets.h"
#endif
#ifndef HAVEN_MQTT_USER
#error "Define HAVEN_MQTT_USER in shared-wokwi/secrets.h"
#endif
#ifndef HAVEN_MQTT_PASSWORD
#error "Define HAVEN_MQTT_PASSWORD in shared-wokwi/secrets.h"
#endif

// ---------- Broches ----------
const int PIN_DHT = 4, PIN_LDR = 34, PIN_GAS = 35, PIN_PIR = 27;
const int PIN_TRIG = 26, PIN_ECHO = 33, PIN_CONTACT = 32, PIN_BTN_MODE = 21;
const int PIN_LED = 2, PIN_SERVO = 13, PIN_BUZZER = 14;
const int PIN_RFID_SS = 5, PIN_RFID_RST = 22;
const int PIN_SOIL = 36, PIN_PM25 = 39;

// Extension optionnelle pour les neuf zones hors salon : MCP23017 en I2C,
// SDA GPIO17 (TX2 Wokwi) et SCL GPIO15 (D15 Wokwi), adresse 0x20.
// Le salon reste sur GPIO2. Le ventilateur et la pompe utilisent GPB1/GPB2
// (canaux 9/10). Sans expander, les autres zones sont explicitement refusées.
const int ROOM_LIGHT_COUNT = 10;
const char *ROOM_LIGHT_ACTUATORS[ROOM_LIGHT_COUNT] = {
  "light_salon", "light_cuisine", "light_salle_de_bain", "light_entree",
  "light_chambre", "light_bureau", "light_gite", "light_garage",
  "light_jardin", "light_piscine"
};
const int ROOM_I2C_SDA = 17, ROOM_I2C_SCL = 15;

// ---------- Seuils (identiques a simulator/device_sim.py) ----------
const float LUX_DARK = 100.0;
const float TEMP_FAN_ON = 28.0, TEMP_FAN_OFF = 26.0;
const float GAS_ALERT = 60.0, GAS_CLEAR = 50.0;
const unsigned long PRESENCE_HOLD_MS = 30000, DOOR_OPEN_MS = 5000;
const unsigned long DOOR_LEFT_OPEN_MS = 30000, TELEMETRY_MS = 5000;
const float SOIL_DRY = 35.0, SOIL_WET = 60.0;
const float PM25_ALERT = 35.0, PM25_CLEAR = 25.0;

DHT dht(PIN_DHT, DHT22);
MFRC522 rfid(PIN_RFID_SS, PIN_RFID_RST);
Servo door;
WiFiClientSecure legacyNet;
MQTTClient legacyMqtt(1024);

// ---------- Shared Wokwi: Haven devices on a second MCP23017 ----------
// One ESP32 runs both namespaces. Legacy uses 0x20/0x22 and TLS; Haven uses
// 0x21 and its own non-TLS MQTT credentials. No GPIO is shared by two loads.
const int HAVEN_DEVICE_COUNT = 13;
const char *HAVEN_DEVICE_IDS[HAVEN_DEVICE_COUNT] = {
  "living", "climate", "ventilation", "kitchen", "speaker", "dining", "bedroom",
  "shades", "garden", "pool", "irrigation", "gate", "camera"
};
const char *HAVEN_ACTUATORS[HAVEN_DEVICE_COUNT] = {
  "light_living", "climate", "ventilation", "light_kitchen", "speaker",
  "light_dining", "light_bedroom", "shades", "light_garden", "light_pool",
  "irrigation", "gate", "camera"
};
const int HAVEN_RELAY_CHANNELS[HAVEN_DEVICE_COUNT] = {
  0, 1, 2, 3, 4, 5, 6, -1, 7, 8, 9, -1, 10
};
String havenDeviceValues[HAVEN_DEVICE_COUNT] = {
  "on", "on", "off", "on", "on", "on", "on", "open", "on", "on", "off", "locked", "off"
};
const int HAVEN_SHADES_PIN = 16;  // Wokwi endpoint RX2
const int HAVEN_GATE_PIN = 25;
Servo havenShadesServo;
Servo havenGateServo;
Adafruit_MCP23X17 havenRelay;
bool havenRelayReady = false;
WiFiClient havenNet;
MQTTClient havenMqtt(2048);
String pendingHavenCmd;
unsigned long lastHavenTelemetry = 0;
unsigned long lastHavenReconnect = 0;
uint32_t havenSequence = 0;
String recentHavenCmd[16];
int recentHavenCmdIndex = 0;
Preferences prefs;
Adafruit_MCP23X17 roomRelay;
Adafruit_MCP23X17 commandInputs;
bool roomRelayReady = false;
bool commandInputsReady = false;
bool roomLights[ROOM_LIGHT_COUNT] = {false};
bool lastRoomRelayState[ROOM_LIGHT_COUNT - 1] = {false};

// Les boutons physiques Wokwi sont des entrees locales sur un second
// MCP23017 (adresse 0x22). Cela evite de consommer les GPIO deja utilises
// par les capteurs et les sorties. GPA7 et GPB7 ne sont pas utilises par ce
// panneau ; les quatorze entrees utilisees sont GPA0-6 et GPB0-6.
struct LocalButtonDefinition { const char *actuator; int channel; };
const LocalButtonDefinition LOCAL_BUTTONS[] = {
  {"light_salon", 0}, {"light_cuisine", 1}, {"light_salle_de_bain", 2},
  {"light_entree", 3}, {"light_chambre", 4}, {"light_bureau", 5},
  {"light_gite", 6}, {"light_garage", 8}, {"light_jardin", 9},
  {"light_piscine", 10}, {"fan", 11}, {"door", 12},
  {"buzzer", 13}, {"pump", 14}
};
const int LOCAL_BUTTON_COUNT = sizeof(LOCAL_BUTTONS) / sizeof(LOCAL_BUTTONS[0]);
bool lastLocalButtonState[LOCAL_BUTTON_COUNT];
bool localButtonCandidate[LOCAL_BUTTON_COUNT];
unsigned long localButtonChangedAt[LOCAL_BUTTON_COUNT];
const unsigned long LOCAL_BUTTON_DEBOUNCE_MS = 30;

struct Sensors { float temp, hum, lux, gas, distance, soilMoisture, pm25; bool presence, doorOpen; } s;
bool ledOn = false, fanOn = false, buzzerOn = false, pumpOn = false, manualMode = false, gasAlarm = false, airAlarm = false;
bool doorCommandOpen = false;  // commande distante persistante, independante du buzzer
unsigned long lastMotion = 0, doorUntil = 0, beepUntil = 0, doorOpenSince = 0;
unsigned long lastTelemetry = 0, lastRetry = 0, lastAuthorized = 0;
bool everMotion = false, leftOpenSent = false, contactWasOpen = false;
uint32_t seq = 0;
uint32_t bootId = 0;

// Cartes fictives (memoire locale, mises a jour par le serveur)
struct Card { char uid[24]; char role[10]; bool active; };
Card cards[10] = {
  {"01:02:03:04", "resident", true},
  {"11:22:33:44", "invite", true},
  {"55:66:77:88", "invite", false}   // carte revoquee
};
int nCards = 3;

String recentCmd[16];
int recentIdx = 0;
String pendingCmd, pendingCards;   // traites hors du callback MQTT

String topic(const char *leaf) { return String("iot/") + GROUP_ID + "/" + leaf; }

long nowEpoch() { return (long)time(nullptr); }

String newMsgId() { return String(DEVICE_ID) + "-" + String(bootId, HEX) + "-" + String(++seq); }

void publishJson(const char *leaf, JsonDocument &doc, bool retained = false) {
  if (!legacyMqtt.connected()) return;           // les regles locales continuent hors ligne
  String out;
  serializeJson(doc, out);
  legacyMqtt.publish(topic(leaf), out, retained, 1);
}

void publishAlert(const char *type, const char *detail) {
  JsonDocument d;
  d["msg_id"] = newMsgId(); d["device_id"] = DEVICE_ID; d["ts"] = nowEpoch();
  d["type"] = type; d["detail"] = detail;
  publishJson("alerts", d);
  Serial.printf("ALERTE %s : %s\n", type, detail);
}

void publishStatus() {
  JsonDocument d;
  d["device_id"] = DEVICE_ID; d["online"] = true; d["mode"] = manualMode ? "manual" : "auto";
  publishJson("status", d, true);
}

void beep(unsigned long ms) { beepUntil = millis() + ms; }

void openDoor(bool persistent = false) {
  door.write(90);
  if (persistent) doorCommandOpen = true;
  doorUntil = persistent ? 0 : millis() + DOOR_OPEN_MS;
  lastAuthorized = millis();
  lastTelemetry = 0;
}

void closeDoor() {
  doorCommandOpen = false;
  doorUntil = 0;
  door.write(0);
  lastAuthorized = millis();
  lastTelemetry = 0;
}

void setMode(bool manual) { manualMode = manual; publishStatus(); }

// ---------- Capteurs ----------
float readLux() {
  int raw = analogRead(PIN_LDR);
  float v = raw / 4095.0 * 3.3;
  if (v >= 3.29) return 0.1;
  if (v <= 0.01) return 100000;
  float r = 2000.0 * v / (1.0 - v / 3.3);
  return pow(50.0 * 1e3 * pow(10, 0.7) / r, 1.0 / 0.7);
}

float readDistance() {
  digitalWrite(PIN_TRIG, LOW); delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH); delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  unsigned long us = pulseIn(PIN_ECHO, HIGH, 30000);
  return us == 0 ? NAN : us / 58.0;
}

float readSoilMoisture() {
  // Capteur capacitif analogique : valeur croissante quand le sol seche.
  return constrain(100.0 - analogRead(PIN_SOIL) * 100.0 / 4095.0, 0.0, 100.0);
}

float readPm25() {
  // Proxy analogique Wokwi ; remplacer cette lecture par un UART PMS5003
  // sur le materiel reel si le modele le propose.
  return constrain(analogRead(PIN_PM25) * 100.0 / 4095.0, 0.0, 100.0);
}

void readSensors() {
  static unsigned long lastDht = 0;
  if (millis() - lastDht >= 2000) {
    lastDht = millis();
    float t = dht.readTemperature(), h = dht.readHumidity();
    if (!isnan(t)) s.temp = t;
    if (!isnan(h)) s.hum = h;
  }
  s.lux = readLux();
  // Recalibrage Wokwi : MQ-2 sur 5V varie d'environ 2150 (0.1 ppm) a 3700 (fort gaz)
  s.gas = constrain((analogRead(PIN_GAS) - 2100) * 100.0 / 1600.0, 0.0, 100.0);
  s.soilMoisture = readSoilMoisture();
  s.pm25 = readPm25();
  s.presence = digitalRead(PIN_PIR) == HIGH;
  static unsigned long lastDist = 0;
  if (millis() - lastDist >= 500) { lastDist = millis(); s.distance = readDistance(); }
  s.doorOpen = digitalRead(PIN_CONTACT) == HIGH;    // INPUT_PULLUP : HIGH = ouvert
}

// ---------- Regles locales ----------
void applyRules() {
  unsigned long now = millis();
  if (s.presence) { lastMotion = now; everMotion = true; }
  bool recent = everMotion && (now - lastMotion < PRESENCE_HOLD_MS);

  // Securite gaz et qualite de l'air : prioritaires sur le mode manuel.
  if (!airAlarm && s.pm25 >= PM25_ALERT) { airAlarm = true; publishAlert("air_quality", "particules PM2.5 elevees"); }
  else if (airAlarm && s.pm25 < PM25_CLEAR) airAlarm = false;
  if (!gasAlarm && s.gas >= GAS_ALERT) { gasAlarm = true; publishAlert("gas", "indice relatif eleve (simule)"); }
  else if (gasAlarm && s.gas < GAS_CLEAR) { gasAlarm = false; buzzerOn = false; if (manualMode) fanOn = false; }

  if (!manualMode) {
    ledOn = recent && s.lux < LUX_DARK;
    if (!isnan(s.temp)) {
      if (s.temp >= TEMP_FAN_ON) fanOn = true;
      else if (s.temp <= TEMP_FAN_OFF) fanOn = false;
    }
  }
  if (gasAlarm || airAlarm) fanOn = true;
  else if (!manualMode && !isnan(s.temp) && s.temp <= TEMP_FAN_OFF) fanOn = false;

  // Hysteresis d'arrosage : evite de demarrer/arreter la pompe a chaque mesure.
  if (!manualMode) {
    if (s.soilMoisture < SOIL_DRY) pumpOn = true;
    else if (s.soilMoisture > SOIL_WET) pumpOn = false;
  }

  // Contact magnetique : ouverture sans badge, ou porte restee ouverte
  if (s.doorOpen && !contactWasOpen) {
    doorOpenSince = now; leftOpenSent = false;
    if (lastAuthorized == 0 || now - lastAuthorized > 15000) { publishAlert("intrusion", "ouverture sans badge autorise"); beep(1500); }
  }
  if (s.doorOpen && !leftOpenSent && now - doorOpenSince > DOOR_LEFT_OPEN_MS) { publishAlert("door_left_open", "porte ouverte > 30 s"); leftOpenSent = true; }
  contactWasOpen = s.doorOpen;
}

int roomLightIndex(const String &actuator) {
  for (int index = 0; index < ROOM_LIGHT_COUNT; index++) {
    if (actuator == ROOM_LIGHT_ACTUATORS[index]) return index;
  }
  return -1;
}

void setupRoomLights() {
  Wire.begin(ROOM_I2C_SDA, ROOM_I2C_SCL);
  roomRelayReady = roomRelay.begin_I2C(0x20);
  if (!roomRelayReady) {
    Serial.println("MCP23017 absent : sorties expandées legacy indisponibles");
    return;
  }
  for (int index = 1; index < ROOM_LIGHT_COUNT; index++) {
    int channel = index - 1;
    roomRelay.pinMode(channel, OUTPUT);
    roomRelay.digitalWrite(channel, roomLights[index] ? HIGH : LOW);
    lastRoomRelayState[channel] = roomLights[index];
  }
  // GPB1/2 = channels 9/10: fan and pump. The salon remains on GPIO2.
  const int auxChannels[2] = {9, 10};
  for (int index = 0; index < 2; index++) {
    roomRelay.pinMode(auxChannels[index], OUTPUT);
    roomRelay.digitalWrite(auxChannels[index], LOW);
  }
}

void syncRoomRelay() {
  roomLights[0] = ledOn;
  if (!roomRelayReady) return;
  for (int index = 1; index < ROOM_LIGHT_COUNT; index++) {
    int channel = index - 1;
    if (lastRoomRelayState[channel] != roomLights[index]) {
      roomRelay.digitalWrite(channel, roomLights[index] ? HIGH : LOW);
      lastRoomRelayState[channel] = roomLights[index];
    }
  }
  const int auxChannels[2] = {9, 10};
  const bool auxValues[2] = {fanOn, pumpOn};
  static bool lastAuxValues[2] = {true, true};
  for (int index = 0; index < 2; index++) {
    if (lastAuxValues[index] != auxValues[index]) {
      roomRelay.digitalWrite(auxChannels[index], auxValues[index] ? HIGH : LOW);
      lastAuxValues[index] = auxValues[index];
    }
  }
}

void driveOutputs() {
  unsigned long now = millis();
  if (doorUntil && now > doorUntil) doorUntil = 0;
  bool openServo = s.doorOpen || doorCommandOpen || (doorUntil != 0);
  static bool lastServoOpen = false;
  if (openServo != lastServoOpen) {
    lastServoOpen = openServo;
    door.write(openServo ? 90 : 0);
    lastTelemetry = 0;   // envoie immediatement l'etat au dashboard
  }
  // The salon stays on GPIO2; fan and pump are driven by roomRelay.
  digitalWrite(PIN_LED, ledOn);
  syncRoomRelay();
  bool sound = gasAlarm || buzzerOn || now < beepUntil;
  static bool sounding = false;
  if (sound != sounding) { sounding = sound; if (sound) tone(PIN_BUZZER, 2000); else noTone(PIN_BUZZER); }
}

// ---------- RFID ----------
void checkRfid() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  char uid[24] = "";
  for (byte i = 0; i < rfid.uid.size && i < 7; i++)
    sprintf(uid + strlen(uid), i ? ":%02X" : "%02X", rfid.uid.uidByte[i]);
  const char *role = "inconnu";
  bool granted = false;
  for (int i = 0; i < nCards; i++)
    if (strcmp(uid, cards[i].uid) == 0) { role = cards[i].role; granted = cards[i].active; }
  if (granted) { openDoor(); beep(100); } else { beep(1000); }
  JsonDocument d;
  d["msg_id"] = newMsgId(); d["device_id"] = DEVICE_ID; d["ts"] = nowEpoch();
  d["uid"] = uid; d["role"] = role; d["granted"] = granted;
  publishJson("rfid", d);
  Serial.printf("RFID %s %s -> %s\n", uid, role, granted ? "ACCES" : "REFUS");
  rfid.PICC_HaltA();
}

// ---------- Commandes ----------
void sendAck(const String &id, const char *status, const char *reason) {
  JsonDocument d;
  d["id"] = id; d["device_id"] = DEVICE_ID; d["status"] = status; d["reason"] = reason; d["ts"] = nowEpoch();
  publishJson("ack", d);
}

void handleCommand(const String &payload) {
  JsonDocument c;
  if (deserializeJson(c, payload)) return;
  String id = c["id"] | "", actuator = c["actuator"] | "", value = c["value"] | "";
  if (id == "") return;
  for (int i = 0; i < 16; i++) if (recentCmd[i] == id) return;   // doublon QoS 1
  recentCmd[recentIdx++ % 16] = id;
  long ts = c["ts"] | 0L;
  if (ts > 0 && nowEpoch() - ts > 30) { sendAck(id, "rejected", "commande expiree"); return; }

  bool on = value == "on";
  int roomIndex = roomLightIndex(actuator);
  if (roomIndex >= 0 && (on || value == "off")) {
    if (roomIndex > 0 && !roomRelayReady) {
      sendAck(id, "rejected", "extension relais I2C indisponible");
      return;
    }
    setMode(true);
    roomLights[roomIndex] = on;
    if (roomIndex == 0) ledOn = on;
    driveOutputs();
    sendAck(id, "done", "");
    return;
  }
  if (actuator == "mode" && (value == "auto" || value == "manual")) { setMode(value == "manual"); if (value == "auto") buzzerOn = false; }
  else if (actuator == "door" && (value == "open" || value == "closed")) {
    if (value == "open") openDoor(true);
    else closeDoor();
  }
  else if (actuator == "pump" && (on || value == "off")) {
    setMode(true);
    pumpOn = on;
  }
  else if ((actuator == "led" || actuator == "fan" || actuator == "buzzer") && (on || value == "off")) {
    if (gasAlarm && !on && actuator != "led") { sendAck(id, "rejected", "alerte gaz : regle locale prioritaire"); return; }
    setMode(true);
    if (actuator == "led") ledOn = on;
    else if (actuator == "fan") fanOn = on;
    else buzzerOn = on;
  } else { sendAck(id, "rejected", "commande inconnue"); return; }
  driveOutputs();
  sendAck(id, "done", "");
}

// ---------- Haven commands and telemetry on the shared ESP32 ----------
String havenTopic(const char *leaf) {
  return String("haven/") + HAVEN_GROUP_ID + "/" + leaf;
}

String havenMessageId() {
  return String("haven-shared-") + String(++havenSequence);
}

void publishHavenJson(const char *leaf, JsonDocument &document, bool retained = false) {
  if (!havenMqtt.connected()) return;
  String output;
  serializeJson(document, output);
  havenMqtt.publish(havenTopic(leaf), output, retained, 1);
}

void publishHavenStatus(bool online = true) {
  JsonDocument document;
  document["device_id"] = HAVEN_DEVICE_ID;
  document["online"] = online;
  document["group"] = HAVEN_GROUP_ID;
  publishHavenJson("status", document, true);
}

void publishHavenAck(const String &id, const char *status, const char *reason = "") {
  JsonDocument document;
  document["id"] = id;
  document["device_id"] = HAVEN_DEVICE_ID;
  document["ts"] = nowEpoch();
  document["status"] = status;
  document["reason"] = reason;
  publishHavenJson("ack", document);
}

int havenDeviceIndex(const String &deviceId, const String &actuator) {
  int deviceMatch = -1;
  int actuatorMatch = -1;
  for (int index = 0; index < HAVEN_DEVICE_COUNT; ++index) {
    if (deviceId.length() > 0 && deviceId == HAVEN_DEVICE_IDS[index]) deviceMatch = index;
    if (actuator.length() > 0 && actuator == HAVEN_ACTUATORS[index]) actuatorMatch = index;
  }
  // Unknown non-empty identifiers are errors; if both are supplied, they must
  // describe the same device rather than silently selecting one of them.
  if (deviceId.length() > 0 && deviceMatch < 0) return -1;
  if (actuator.length() > 0 && actuatorMatch < 0) return -1;
  if (deviceMatch >= 0 && actuatorMatch >= 0 && deviceMatch != actuatorMatch) return -1;
  return deviceMatch >= 0 ? deviceMatch : actuatorMatch;
}

bool havenApplyDevice(int index, const String &value) {
  const String id(HAVEN_DEVICE_IDS[index]);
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
  if (!valid) return false;
  havenDeviceValues[index] = value;
  if (id == "shades") {
    havenShadesServo.write(active ? 170 : 10);
  } else if (id == "gate") {
    havenGateServo.write(active ? 90 : 0);
  } else {
    int channel = HAVEN_RELAY_CHANNELS[index];
    if (channel >= 0 && havenRelayReady) {
      havenRelay.digitalWrite(channel, active ? HIGH : LOW);
    }
  }
  return true;
}

void publishHavenTelemetry(bool force = false);

void handleHavenCommand(const String &payload) {
  JsonDocument document;
  if (deserializeJson(document, payload)) return;
  String id = document["id"] | "";
  String device = document["device_id"] | "";
  String actuator = document["actuator"] | "";
  String value = document["value"] | "";
  if (id.length() == 0 || value.length() == 0) {
    publishHavenAck(id, "rejected", "id and value required");
    return;
  }
  for (int index = 0; index < 16; ++index) {
    if (recentHavenCmd[index] == id) return;
  }
  recentHavenCmd[recentHavenCmdIndex++ % 16] = id;
  int index = havenDeviceIndex(device, actuator);
  if (index < 0) {
    publishHavenAck(id, "rejected", "unknown Haven device");
    return;
  }
  if (HAVEN_RELAY_CHANNELS[index] >= 0 && !havenRelayReady) {
    publishHavenAck(id, "rejected", "Haven relay expander unavailable");
    return;
  }
  if (!havenApplyDevice(index, value)) {
    publishHavenAck(id, "rejected", "invalid value");
    return;
  }
  publishHavenAck(id, "done", "");
  publishHavenTelemetry(true);
}

void onHavenMessage(String &topicName, String &payload) {
  if (topicName.endsWith("/commands")) pendingHavenCmd = payload;
}

void publishHavenTelemetry(bool force) {
  if (!havenMqtt.connected() || (!force && millis() - lastHavenTelemetry < 5000)) return;
  lastHavenTelemetry = millis();
  JsonDocument document;
  document["msg_id"] = havenMessageId();
  document["device_id"] = HAVEN_DEVICE_ID;
  document["ts"] = (long)time(nullptr);
  JsonObject values = document["values"].to<JsonObject>();
  if (!isnan(s.temp)) values["temperature"] = s.temp; else values["temperature"] = nullptr;
  if (!isnan(s.hum)) values["humidity"] = s.hum; else values["humidity"] = nullptr;
  values["light"] = s.lux;
  values["presence"] = s.presence ? 1 : 0;
  if (!isnan(s.distance)) values["distance"] = s.distance; else values["distance"] = nullptr;
  values["gas"] = s.gas;
  values["door_open"] = (s.doorOpen || doorCommandOpen || doorUntil != 0) ? 1 : 0;
  values["soil_moisture"] = s.soilMoisture;
  values["pm25"] = s.pm25;
  JsonObject actuators = document["actuators"].to<JsonObject>();
  for (int index = 0; index < HAVEN_DEVICE_COUNT; ++index) {
    actuators[HAVEN_ACTUATORS[index]] = havenDeviceValues[index];
  }
  publishHavenJson("telemetry", document);
}

void connectHavenMqtt() {
  if (havenMqtt.connected() || WiFi.status() != WL_CONNECTED || millis() - lastHavenReconnect < 5000) return;
  lastHavenReconnect = millis();
  String havenClientId = String(HAVEN_DEVICE_ID) + "-shared-" + String(esp_random(), HEX);
  String havenWill = String("{\"device_id\":\"") + HAVEN_DEVICE_ID + "\",\"online\":false}";
  havenMqtt.setWill(havenTopic("status").c_str(), havenWill.c_str(), true, 1);
  if (havenMqtt.connect(havenClientId.c_str(), HAVEN_MQTT_USER, HAVEN_MQTT_PASSWORD)) {
    havenMqtt.subscribe(havenTopic("commands"), 1);
    publishHavenStatus(true);
    Serial.println("MQTT Haven connecte");
  } else {
    Serial.printf("MQTT Haven echec (%d)\n", havenMqtt.lastError());
  }
}

void setupHaven() {
  havenRelayReady = havenRelay.begin_I2C(0x21);
  if (!havenRelayReady) Serial.println("MCP23017 Haven absent : sorties numeriques Haven refusees");
  for (int index = 0; index < HAVEN_DEVICE_COUNT; ++index) {
    int channel = HAVEN_RELAY_CHANNELS[index];
    if (channel >= 0 && havenRelayReady) {
      havenRelay.pinMode(channel, OUTPUT);
      havenRelay.digitalWrite(channel, havenDeviceValues[index] == "on" ? HIGH : LOW);
    }
  }
  havenShadesServo.setPeriodHertz(50);
  havenShadesServo.attach(HAVEN_SHADES_PIN, 500, 2400);
  havenGateServo.setPeriodHertz(50);
  havenGateServo.attach(HAVEN_GATE_PIN, 500, 2400);
  // Restore the initial values, including the two PWM servo positions.
  for (int index = 0; index < HAVEN_DEVICE_COUNT; ++index) {
    havenApplyDevice(index, havenDeviceValues[index]);
  }
  havenMqtt.begin(HAVEN_MQTT_HOST, HAVEN_MQTT_PORT, havenNet);
  havenMqtt.onMessage(onHavenMessage);
}

// ---------- Boutons locaux du diagramme Wokwi ----------
void setupCommandInputs() {
  commandInputsReady = commandInputs.begin_I2C(0x22);
  if (!commandInputsReady) {
    Serial.println("MCP23017 commandes absent : boutons locaux indisponibles");
    return;
  }
  unsigned long now = millis();
  for (int i = 0; i < LOCAL_BUTTON_COUNT; i++) {
    commandInputs.pinMode(LOCAL_BUTTONS[i].channel, INPUT_PULLUP);
    lastLocalButtonState[i] = false;
    localButtonCandidate[i] = false;
    localButtonChangedAt[i] = now;
  }
}

void triggerLocalButton(int index) {
  String actuator = LOCAL_BUTTONS[index].actuator;
  String value;
  int roomIndex = roomLightIndex(actuator);
  if (roomIndex >= 0) {
    bool current = roomIndex == 0 ? ledOn : roomLights[roomIndex];
    value = current ? "off" : "on";
  } else if (actuator == "door") {
    // Le contact magnetique reste prioritaire : ce bouton inverse la commande
    // de servo, sans masquer une ouverture physique detectee.
    bool current = doorCommandOpen || doorUntil != 0;
    value = current ? "closed" : "open";
  } else if (actuator == "buzzer") {
    bool current = gasAlarm || buzzerOn;
    value = current ? "off" : "on";
  } else {
    bool current = actuator == "fan" ? fanOn : pumpOn;
    value = current ? "off" : "on";
  }

  // Un identifiant local unique evite les doublons QoS 1 sans usurper un
  // identifiant de commande du serveur. Le timestamp est volontairement absent :
  // une pression physique n'expire pas comme une commande reseau.
  JsonDocument command;
  command["id"] = newMsgId();
  command["actuator"] = actuator;
  command["value"] = value;
  String payload;
  serializeJson(command, payload);
  handleCommand(payload);
  // Seule la commande locale force la telemetry suivante ; les commandes
  // MQTT conservent leur cadence historique.
  lastTelemetry = 0;
}

void pollLocalButtons() {
  if (!commandInputsReady) return;
  // Deux lectures de port suffisent pour les quatorze boutons. Cela evite
  // quatorze transactions I2C et un changement d'entree pendant chaque lecture.
  uint8_t portA = commandInputs.readGPIO(0);
  uint8_t portB = commandInputs.readGPIO(1);
  unsigned long now = millis();
  for (int i = 0; i < LOCAL_BUTTON_COUNT; i++) {
    int channel = LOCAL_BUTTONS[i].channel;
    uint8_t port = channel < 8 ? portA : portB;
    uint8_t mask = 1 << (channel % 8);
    bool sample = (port & mask) == 0;  // active-bas avec INPUT_PULLUP
    if (sample != localButtonCandidate[i]) {
      localButtonCandidate[i] = sample;
      localButtonChangedAt[i] = now;
    }
    if (localButtonCandidate[i] != lastLocalButtonState[i] &&
        now - localButtonChangedAt[i] >= LOCAL_BUTTON_DEBOUNCE_MS) {
      lastLocalButtonState[i] = localButtonCandidate[i];
      if (lastLocalButtonState[i]) triggerLocalButton(i);
    }
  }
}

void handleCards(const String &payload) {
  JsonDocument d;
  if (deserializeJson(d, payload)) return;
  int n = 0;
  for (JsonObject c : d["cards"].as<JsonArray>()) {
    if (n >= 10) break;
    strlcpy(cards[n].uid, c["uid"] | "", sizeof(cards[n].uid));
    strlcpy(cards[n].role, c["role"] | "invite", sizeof(cards[n].role));
    cards[n].active = c["active"] | false;
    n++;
  }
  nCards = n;
  prefs.putBytes("cards", cards, sizeof(cards));      // la revocation survit au redemarrage
  prefs.putInt("ncards", nCards);
}

void onMessage(String &t, String &payload) {
  if (t.endsWith("/commands")) pendingCmd = payload;
  else if (t.endsWith("/cards")) pendingCards = payload;
}

// ---------- Reseau ----------
void connectIfNeeded() {
  if (legacyMqtt.connected() || millis() - lastRetry < 5000) return;
  lastRetry = millis();
  if (WiFi.status() != WL_CONNECTED) { WiFi.begin(WIFI_SSID, WIFI_PASS, WIFI_CHANNEL); return; }
  if (nowEpoch() < 1700000000) return;          // heure NTP requise pour valider le certificat
  String will = String("{\"device_id\":\"") + DEVICE_ID + "\",\"online\":false}";
  legacyMqtt.setWill(topic("status").c_str(), will.c_str(), true, 1);
  if (legacyMqtt.connect(DEVICE_ID, MQTT_USER, MQTT_PASS)) {
    legacyMqtt.subscribe(topic("commands"), 1);
    legacyMqtt.subscribe(topic("cards"), 1);
    publishStatus();
    Serial.println("MQTT/TLS connecte");
  } else Serial.printf("MQTT echec (%d)\n", legacyMqtt.lastError());
}

void publishTelemetry() {
  static bool motionSinceLast = false;
  motionSinceLast |= s.presence;
  if (millis() - lastTelemetry < TELEMETRY_MS) return;
  lastTelemetry = millis();
  JsonDocument d;
  d["msg_id"] = newMsgId(); d["device_id"] = DEVICE_ID; d["ts"] = nowEpoch();
  JsonObject v = d["values"].to<JsonObject>();
  if (!isnan(s.temp)) v["temperature"] = s.temp; else v["temperature"] = nullptr;
  if (!isnan(s.hum)) v["humidity"] = s.hum; else v["humidity"] = nullptr;
  v["light"] = s.lux;
  v["presence"] = motionSinceLast ? 1 : 0;
  if (!isnan(s.distance)) v["distance"] = s.distance; else v["distance"] = nullptr;
  v["gas"] = s.gas;
  v["soil_moisture"] = s.soilMoisture;
  v["pm25"] = s.pm25;
  bool doorActive = s.doorOpen || doorCommandOpen || doorUntil != 0;
  v["door_open"] = doorActive ? 1 : 0;
  JsonObject a = d["actuators"].to<JsonObject>();
  a["led"] = ledOn; a["fan"] = fanOn; a["door"] = doorActive; a["buzzer"] = gasAlarm || buzzerOn; a["pump"] = pumpOn;
  for (int index = 0; index < ROOM_LIGHT_COUNT; index++) {
    a[ROOM_LIGHT_ACTUATORS[index]] = index == 0 ? ledOn : roomLights[index];
  }
  d["mode"] = manualMode ? "manual" : "auto";
  publishJson("telemetry", d);
  motionSinceLast = false;
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_PIR, INPUT); pinMode(PIN_TRIG, OUTPUT); pinMode(PIN_ECHO, INPUT);
  pinMode(PIN_CONTACT, INPUT_PULLUP); pinMode(PIN_BTN_MODE, INPUT_PULLUP);
  pinMode(PIN_LED, OUTPUT); pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_SOIL, INPUT); pinMode(PIN_PM25, INPUT);
  setupRoomLights();
  setupHaven();
  setupCommandInputs();
  dht.begin();
  SPI.begin(); rfid.PCD_Init();
  door.setPeriodHertz(50); door.attach(PIN_SERVO, 500, 2400); door.write(0);
  prefs.begin("home");
  if (prefs.getInt("ncards", 0) > 0) { prefs.getBytes("cards", cards, sizeof(cards)); nCards = prefs.getInt("ncards"); }
  bootId = esp_random();
  WiFi.begin(WIFI_SSID, WIFI_PASS, WIFI_CHANNEL);
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  legacyNet.setCACert(CA_CERT);                       // validation du certificat du broker
  legacyMqtt.begin(MQTT_HOST, MQTT_PORT, legacyNet);
  legacyMqtt.onMessage(onMessage);
}

void loop() {
  connectIfNeeded();
  legacyMqtt.loop();
  connectHavenMqtt();
  havenMqtt.loop();
  if (pendingCmd.length()) { String p = pendingCmd; pendingCmd = ""; handleCommand(p); }
  if (pendingHavenCmd.length()) { String p = pendingHavenCmd; pendingHavenCmd = ""; handleHavenCommand(p); }
  if (pendingCards.length()) { String p = pendingCards; pendingCards = ""; handleCards(p); }

  static bool lastBtn = HIGH;
  static unsigned long lastPress = 0;
  bool btn = digitalRead(PIN_BTN_MODE);          // bouton local AUTO / MANUEL
  if (lastBtn == HIGH && btn == LOW && millis() - lastPress > 300) { lastPress = millis(); setMode(!manualMode); buzzerOn = false; beep(80); }
  lastBtn = btn;
  pollLocalButtons();

  readSensors();
  applyRules();
  checkRfid();
  driveOutputs();
  publishTelemetry();
  publishHavenTelemetry();
  delay(20);
}

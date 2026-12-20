/*
 * AI Thinker ESP32-CAM + OV2640 + PIR HC-SR501
 *
 * Firmware distinct du sketch ESP32 DevKit. Il expose un flux JPEG/MJPEG et
 * un statut PIR sur le reseau local. Ne pas commiter de secret :
 * creer firmware/esp32_cam/secrets.h a partir des valeurs du projet, ou
 * definir WIFI_SSID/WIFI_PASS/WIFI_CHANNEL dans les options de compilation.
 */
#include <WiFi.h>
#include <esp_camera.h>
#include <esp_http_server.h>
#include <cstdio>
#include <cstring>

#if __has_include("secrets.h")
#include "secrets.h"
#endif

#ifndef WIFI_SSID
#define WIFI_SSID "CHANGE_ME"
#endif
#ifndef WIFI_PASS
#define WIFI_PASS "CHANGE_ME"
#endif
#ifndef WIFI_CHANNEL
#define WIFI_CHANNEL 1
#endif

namespace {

// Broches AI Thinker ESP32-CAM, verifiees dans l'exemple officiel Arduino.
constexpr int CAM_PWDN = 32;
constexpr int CAM_RESET = -1;
constexpr int CAM_XCLK = 0;
constexpr int CAM_SIOD = 26;
constexpr int CAM_SIOC = 27;
constexpr int CAM_Y9 = 35;
constexpr int CAM_Y8 = 34;
constexpr int CAM_Y7 = 39;
constexpr int CAM_Y6 = 36;
constexpr int CAM_Y5 = 21;
constexpr int CAM_Y4 = 19;
constexpr int CAM_Y3 = 18;
constexpr int CAM_Y2 = 5;
constexpr int CAM_VSYNC = 25;
constexpr int CAM_HREF = 23;
constexpr int CAM_PCLK = 22;

// GPIO13 est libre sur cette carte lorsque la camera AI Thinker est utilisee.
// HC-SR501 : VCC 5 V, GND, OUT -> GPIO13 (sortie 3,3 V).
constexpr int PIN_PIR = 13;
constexpr unsigned long PIR_DEBOUNCE_MS = 100;
constexpr unsigned long MOTION_HOLD_MS = 5000;
constexpr unsigned long WIFI_RETRY_MS = 10000;

httpd_handle_t cameraServer = nullptr;
bool cameraReady = false;
bool pirRaw = false;
bool motionActive = false;
bool motionSeen = false;
unsigned long lastPirChange = 0;
unsigned long lastMotionAt = 0;
unsigned long lastWifiAttempt = 0;
bool wifiWasConnected = false;

bool initializeCamera() {
  camera_config_t config = {};
  config.pin_pwdn = CAM_PWDN;
  config.pin_reset = CAM_RESET;
  config.pin_xclk = CAM_XCLK;
  config.pin_sccb_sda = CAM_SIOD;
  config.pin_sccb_scl = CAM_SIOC;
  config.pin_d7 = CAM_Y9;
  config.pin_d6 = CAM_Y8;
  config.pin_d5 = CAM_Y7;
  config.pin_d4 = CAM_Y6;
  config.pin_d3 = CAM_Y5;
  config.pin_d2 = CAM_Y4;
  config.pin_d1 = CAM_Y3;
  config.pin_d0 = CAM_Y2;
  config.pin_vsync = CAM_VSYNC;
  config.pin_href = CAM_HREF;
  config.pin_pclk = CAM_PCLK;
  config.xclk_freq_hz = 20000000;
  config.ledc_timer = LEDC_TIMER_0;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.pixel_format = PIXFORMAT_JPEG;
  config.frame_size = FRAMESIZE_VGA;
  config.jpeg_quality = 12;
  config.fb_count = psramFound() ? 2 : 1;
  config.fb_location = psramFound() ? CAMERA_FB_IN_PSRAM : CAMERA_FB_IN_DRAM;
  config.grab_mode = psramFound() ? CAMERA_GRAB_LATEST : CAMERA_GRAB_WHEN_EMPTY;

  const esp_err_t error = esp_camera_init(&config);
  if (error != ESP_OK) {
    Serial.printf("Camera init failed: 0x%x\n", error);
    return false;
  }

  sensor_t *sensor = esp_camera_sensor_get();
  if (sensor != nullptr) {
    sensor->set_framesize(sensor, FRAMESIZE_VGA);
    Serial.printf("Camera sensor PID: %u\n", static_cast<unsigned>(sensor->id.PID));
  }
  return true;
}

const char *cameraSensorName() {
  sensor_t *sensor = esp_camera_sensor_get();
  if (sensor == nullptr) return "unavailable";
  if (sensor->id.PID == OV2640_PID) return "OV2640";
  return "compatible";
}

unsigned int cameraSensorId() {
  sensor_t *sensor = esp_camera_sensor_get();
  return sensor == nullptr ? 0U : static_cast<unsigned int>(sensor->id.PID);
}

void updatePir() {
  const bool sample = digitalRead(PIN_PIR) == HIGH;
  const unsigned long now = millis();
  if (sample != pirRaw) {
    pirRaw = sample;
    lastPirChange = now;
  }
  if (now - lastPirChange < PIR_DEBOUNCE_MS) return;

  if (pirRaw) {
    lastMotionAt = now;
    motionSeen = true;
  }
  motionActive = motionSeen && now - lastMotionAt < MOTION_HOLD_MS;
}

esp_err_t statusHandler(httpd_req_t *request) {
  char body[384];
  const int length = snprintf(
    body,
    sizeof(body),
    "{\"camera\":%s,\"sensor\":\"%s\",\"sensor_id\":%u,\"pir\":%s,\"motion\":%s,\"uptime_ms\":%lu}",
    cameraReady ? "true" : "false",
    cameraSensorName(),
    cameraSensorId(),
    pirRaw ? "true" : "false",
    motionActive ? "true" : "false",
    static_cast<unsigned long>(millis()),
  );
  if (length < 0 || static_cast<size_t>(length) >= sizeof(body)) {
    return httpd_resp_send_500(request);
  }
  httpd_resp_set_type(request, "application/json");
  httpd_resp_set_hdr(request, "Access-Control-Allow-Origin", "*");
  return httpd_resp_send(request, body, length);
}

esp_err_t captureHandler(httpd_req_t *request) {
  if (!cameraReady) {
    httpd_resp_send_500(request);
    return ESP_FAIL;
  }
  camera_fb_t *frame = esp_camera_fb_get();
  if (frame == nullptr) {
    httpd_resp_send_500(request);
    return ESP_FAIL;
  }
  if (frame->format != PIXFORMAT_JPEG) {
    esp_camera_fb_return(frame);
    httpd_resp_send_500(request);
    return ESP_FAIL;
  }

  httpd_resp_set_type(request, "image/jpeg");
  httpd_resp_set_hdr(request, "Access-Control-Allow-Origin", "*");
  httpd_resp_set_hdr(request, "Cache-Control", "no-store");
  const esp_err_t result = httpd_resp_send(
    request, reinterpret_cast<const char *>(frame->buf), frame->len,
  );
  esp_camera_fb_return(frame);
  return result;
}

esp_err_t streamHandler(httpd_req_t *request) {
  if (!cameraReady) {
    httpd_resp_send_500(request);
    return ESP_FAIL;
  }

  httpd_resp_set_type(request, "multipart/x-mixed-replace;boundary=frame");
  httpd_resp_set_hdr(request, "Access-Control-Allow-Origin", "*");
  httpd_resp_set_hdr(request, "Cache-Control", "no-cache");

  while (true) {
    camera_fb_t *frame = esp_camera_fb_get();
    if (frame == nullptr) break;
    if (frame->format != PIXFORMAT_JPEG) {
      esp_camera_fb_return(frame);
      break;
    }

    char partHeader[96];
    const int headerLength = snprintf(
      partHeader,
      sizeof(partHeader),
      "--frame\r\nContent-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n",
      static_cast<unsigned int>(frame->len),
    );
    esp_err_t result = ESP_OK;
    if (headerLength <= 0 ||
        httpd_resp_send_chunk(request, partHeader, headerLength) != ESP_OK ||
        httpd_resp_send_chunk(
          request, reinterpret_cast<const char *>(frame->buf), frame->len,
        ) != ESP_OK ||
        httpd_resp_send_chunk(request, "\r\n", 2) != ESP_OK) {
      result = ESP_FAIL;
    }
    esp_camera_fb_return(frame);
    if (result != ESP_OK) break;  // client deconnecte
  }

  httpd_resp_send_chunk(request, nullptr, 0);
  return ESP_OK;
}

const char INDEX_HTML[] = R"HTML(<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ESP32-CAM</title><style>body{font-family:sans-serif;background:#17231d;color:#f7f1e7;margin:2rem}img{max-width:100%;border-radius:12px}#status{color:#c8a47d}</style></head>
<body><h1>ESP32-CAM · OV2640 + PIR</h1><p id="status">Chargement…</p><img src="/stream" alt="Flux camera ESP32-CAM">
<script>async function refresh(){try{const r=await fetch('/api/status');const s=await r.json();document.getElementById('status').textContent=`Caméra ${s.camera?'active':'indisponible'} · ${s.sensor} · PIR ${s.pir?'détecté':'calme'} · mouvement ${s.motion?'oui':'non'}`;}catch(e){document.getElementById('status').textContent='Statut indisponible';}}refresh();setInterval(refresh,2000);</script>
</body></html>)HTML";

esp_err_t indexHandler(httpd_req_t *request) {
  httpd_resp_set_type(request, "text/html");
  return httpd_resp_send(request, INDEX_HTML, strlen(INDEX_HTML));
}

void startCameraServer() {
  httpd_config_t config = HTTPD_DEFAULT_CONFIG();
  config.server_port = 80;
  config.max_uri_handlers = 8;
  config.stack_size = 16384;
  if (httpd_start(&cameraServer, &config) != ESP_OK) {
    Serial.println("HTTP server start failed");
    return;
  }

  const httpd_uri_t indexUri = {
    .uri = "/", .method = HTTP_GET, .handler = indexHandler, .user_ctx = nullptr,
  };
  const httpd_uri_t statusUri = {
    .uri = "/api/status", .method = HTTP_GET, .handler = statusHandler, .user_ctx = nullptr,
  };
  const httpd_uri_t captureUri = {
    .uri = "/capture", .method = HTTP_GET, .handler = captureHandler, .user_ctx = nullptr,
  };
  const httpd_uri_t streamUri = {
    .uri = "/stream", .method = HTTP_GET, .handler = streamHandler, .user_ctx = nullptr,
  };
  httpd_register_uri_handler(cameraServer, &indexUri);
  httpd_register_uri_handler(cameraServer, &statusUri);
  httpd_register_uri_handler(cameraServer, &captureUri);
  httpd_register_uri_handler(cameraServer, &streamUri);
  Serial.println("HTTP endpoints: /, /api/status, /capture, /stream");
}

void connectWifiIfNeeded() {
  if (WiFi.status() == WL_CONNECTED) {
    if (!wifiWasConnected) {
      wifiWasConnected = true;
      Serial.printf("Camera ready at http://%s/\n", WiFi.localIP().toString().c_str());
    }
    return;
  }
  wifiWasConnected = false;
  const unsigned long now = millis();
  if (lastWifiAttempt != 0 && now - lastWifiAttempt < WIFI_RETRY_MS) return;
  lastWifiAttempt = now == 0 ? 1 : now;
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_PASS, WIFI_CHANNEL);
  WiFi.setSleep(false);
}

}  // namespace

void setup() {
  Serial.begin(115200);
  pinMode(PIN_PIR, INPUT);
  cameraReady = initializeCamera();
  WiFi.mode(WIFI_STA);
  connectWifiIfNeeded();
  startCameraServer();
}

void loop() {
  updatePir();
  connectWifiIfNeeded();
  delay(100);
}

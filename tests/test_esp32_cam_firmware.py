from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
CAMERA_SKETCH = ROOT / "firmware" / "esp32_cam" / "esp32_cam.ino"


def test_esp32_cam_uses_official_ai_thinker_camera_pins_and_ov2640():
    sketch = CAMERA_SKETCH.read_text()
    expected_pins = {
        "CAM_PWDN": 32,
        "CAM_RESET": -1,
        "CAM_XCLK": 0,
        "CAM_SIOD": 26,
        "CAM_SIOC": 27,
        "CAM_Y9": 35,
        "CAM_Y8": 34,
        "CAM_Y7": 39,
        "CAM_Y6": 36,
        "CAM_Y5": 21,
        "CAM_Y4": 19,
        "CAM_Y3": 18,
        "CAM_Y2": 5,
        "CAM_VSYNC": 25,
        "CAM_HREF": 23,
        "CAM_PCLK": 22,
    }
    for name, value in expected_pins.items():
        assert f"constexpr int {name} = {value};" in sketch
    assert "config.pixel_format = PIXFORMAT_JPEG;" in sketch
    assert "esp_camera_init(&config)" in sketch
    assert "OV2640_PID" in sketch


def test_esp32_cam_has_pir_motion_hold_and_local_http_endpoints():
    sketch = CAMERA_SKETCH.read_text()
    assert "constexpr int PIN_PIR = 13;" in sketch
    assert "MOTION_HOLD_MS = 5000" in sketch
    assert "PIR_DEBOUNCE_MS = 100" in sketch
    for endpoint in ("/", "/api/status", "/capture", "/stream"):
        assert f'.uri = "{endpoint}"' in sketch
    assert "multipart/x-mixed-replace;boundary=frame" in sketch
    assert "esp_camera_fb_get" in sketch
    assert "esp_camera_fb_return" in sketch


def test_camera_firmware_does_not_change_the_existing_devkit_firmware():
    devkit = (ROOT / "firmware" / "sketch.ino").read_text()
    camera = CAMERA_SKETCH.read_text()
    assert "#include <esp_camera.h>" not in devkit
    assert "const int PIN_DHT = 4, PIN_LDR = 34, PIN_GAS = 35, PIN_PIR = 27;" in devkit
    assert "#include <esp_camera.h>" in camera
    assert "#include <MQTT.h>" not in camera

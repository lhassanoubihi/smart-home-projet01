import {
  BadgeCheck,
  Camera,
  Cpu,
  DoorOpen,
  Droplets,
  Fan,
  ShieldCheck,
} from "lucide-react";
import Esp32SensorCatalog from "../Esp32SensorCatalog.jsx";
import ModulesPanel from "../ModulesPanel.jsx";
import { ESP32_SENSORS, type Esp32Sensor } from "../esp32Sensors.js";
import { SENSOR_CONTROLLER } from "../villaLayout.js";
import { SENSOR_ROOM_MAP } from "../scene/layout";
import { getHavenDeviceLink, HAVEN_DEVICE_LINK_COUNT, HAVEN_SENSOR_WIRE_COUNT, HAVEN_TOTAL_WIRE_COUNT } from "../havenNetwork";
import {
  DEMO_RFID_CARDS,
  HARDWARE_CONTROLLER,
  hardwareIsOn,
} from "../hardware";
import type { DemoScenario } from "../demo.js";
import { DEVICES, deviceIsOn, type HomeState, type ViewRoom } from "../store";
import "../esp32-sensors.css";
import "../hardware.css";

const DEMO_SESSION = {
  demo: true,
  role: "resident",
  username: "Alex",
  features: { garden: true, air_quality: true, voice_assistant: true },
};

function HardwareToggle({ label, checked, onChange, Icon }: {
  label: string;
  checked: boolean;
  onChange: () => void;
  Icon: typeof Fan;
}) {
  return <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={`Toggle ${label}`}
    className={`haven-hardware-toggle ${checked ? "active" : ""}`}
    onClick={onChange}
  ><Icon size={16} aria-hidden="true" /><span>{label}</span><i aria-hidden="true" /></button>;
}

export default function HardwarePanel({ state, onFocusRoom }: { state: HomeState; onFocusRoom: (room: ViewRoom) => void }) {
  const selectedId = state.selectedSensor;
  const snapshot = state.hardware.snapshot;
  const measurements = snapshot.measurements;
  const actuators = snapshot.device.state.actuators;
  const mode = snapshot.device.state.mode;
  const online = snapshot.device.online === true;
  const wireCount = HAVEN_SENSOR_WIRE_COUNT;
  const deviceWireCount = HAVEN_DEVICE_LINK_COUNT;
  const totalWireCount = HAVEN_TOTAL_WIRE_COUNT;
  const locationCount = new Set(ESP32_SENSORS.map((sensor) => sensor.roomId)).size;
  const equipmentLinks = DEVICES.flatMap((device) => {
    const link = getHavenDeviceLink(device.id);
    return link ? [{ device, link }] : [];
  });

  const focusSensor = (sensor: Esp32Sensor) => {
    state.selectSensor(sensor.id);
    const room = SENSOR_ROOM_MAP[sensor.roomId];
    if (room) onFocusRoom(room);
  };
  const toggle = (actuator: string, active: boolean, onValue: string, offValue: string) => {
    state.commandHardware(actuator, active ? offValue : onValue);
  };

  return <div className="haven-hardware-panel">
    <section className="haven-card haven-hardware-controller" data-hardware-controller data-device-wire-count={deviceWireCount} data-total-wire-count={totalWireCount}>
      <div className="haven-card-heading"><div><h2>ESP32 &amp; sensors</h2><p>Shared hardware catalog · local simulation</p></div><span className="haven-soft-badge">{online ? "Online · demo" : "Offline"}</span></div>
      <div className="haven-hardware-controller-body"><span className="haven-hardware-controller-icon"><Cpu size={21} aria-hidden="true" /></span><div><strong>{HARDWARE_CONTROLLER.name}</strong><small>{ESP32_SENSORS.length} modules · {locationCount} locations · {wireCount} sensor wires + {deviceWireCount} equipment links · {totalWireCount} total</small></div></div>
      <div className="haven-hardware-tags"><span>{HARDWARE_CONTROLLER.mqtt}</span><span>{HARDWARE_CONTROLLER.rfid}</span><span><Camera size={11} aria-hidden="true" />{HARDWARE_CONTROLLER.camera}</span></div>
      <p className="haven-hardware-honesty"><ShieldCheck size={12} aria-hidden="true" />Local demo by default · Haven MQTT backend is configured separately in haven/.</p>
      <span className="haven-hardware-controller-plan">{SENSOR_CONTROLLER.label} · {SENSOR_CONTROLLER.plan.x}, {SENSOR_CONTROLLER.plan.y}</span>
    </section>

    <section className="haven-card haven-hardware-equipment" data-equipment-count={equipmentLinks.length}>
      <div className="haven-card-heading"><div><h2>ESP32 equipment</h2><p>{equipmentLinks.length}/{DEVICES.length} devices connected and controlled</p></div><span className="haven-soft-badge">{HAVEN_DEVICE_LINK_COUNT} links</span></div>
      <div className="haven-hardware-equipment-list">{equipmentLinks.map(({ device, link }) => <div className="haven-hardware-equipment-row" data-haven-device={device.id} key={device.id}><span><strong>{device.name}</strong><small>{link.actuator} · GPIO {link.pin}</small></span><span className={deviceIsOn(state, device.id) ? "active" : ""}>{deviceIsOn(state, device.id) ? "Active" : "Idle"}</span></div>)}</div>
    </section>

    <div className="haven-hardware-catalog">
      <Esp32SensorCatalog
        measurements={measurements}
        connected={online}
        demo
        selectedId={selectedId}
        markersVisible={false}
        onToggleMarkers={() => {}}
        onSelect={focusSensor}
      />
    </div>

    <section className="haven-card haven-hardware-actuators">
      <div className="haven-card-heading"><div><h2>Actuators</h2><p>Simulated local commands</p></div><span className="haven-soft-badge">{mode}</span></div>
      <div className="haven-hardware-toggle-list">
        <HardwareToggle label="Ventilation" checked={hardwareIsOn(actuators.fan)} onChange={() => toggle("fan", hardwareIsOn(actuators.fan), "on", "off")} Icon={Fan} />
        <HardwareToggle label="Entry door" checked={hardwareIsOn(actuators.door)} onChange={() => toggle("door", hardwareIsOn(actuators.door), "open", "closed")} Icon={DoorOpen} />
        <HardwareToggle label="Buzzer" checked={hardwareIsOn(actuators.buzzer)} onChange={() => toggle("buzzer", hardwareIsOn(actuators.buzzer), "on", "off")} Icon={BadgeCheck} />
        <HardwareToggle label="Irrigation pump" checked={hardwareIsOn(actuators.pump)} onChange={() => toggle("pump", hardwareIsOn(actuators.pump), "on", "off")} Icon={Droplets} />
      </div>
      <div className="haven-hardware-mode" role="group" aria-label="ESP32 control mode"><span>Control mode</span><div><button type="button" className={mode === "auto" ? "active" : ""} aria-pressed={mode === "auto"} onClick={() => state.commandHardware("mode", "auto")}>Auto</button><button type="button" className={mode === "manual" ? "active" : ""} aria-pressed={mode === "manual"} onClick={() => state.commandHardware("mode", "manual")}>Manual</button></div></div>
    </section>

    <div className="haven-hardware-modules">
      <ModulesPanel
        session={DEMO_SESSION}
        token=""
        measurements={measurements}
        actuators={actuators}
        device={snapshot.device}
        onCommand={(actuator: string, value: string) => state.commandHardware(actuator, value)}
        onScenario={(scenario: DemoScenario) => state.runHardwareScenario(scenario)}
      />
    </div>

    <section className="haven-card haven-hardware-rfid">
      <div className="haven-card-heading"><div><h2>RFID access</h2><p>Demo badges · MFRC522</p></div><BadgeCheck size={17} aria-hidden="true" /></div>
      <div className="haven-hardware-badges">{DEMO_RFID_CARDS.map((card) => <button type="button" key={card.uid} className={card.active ? "active" : "revoked"} aria-label={`Simulate badge ${card.uid}`} onClick={() => state.simulateRfid(card.uid)}><span>{card.uid}</span><small>{card.role} · {card.active ? "active" : "revoked"}</small></button>)}</div>
      {state.hardware.rfid && <p className={`haven-hardware-rfid-result ${state.hardware.rfid.granted ? "granted" : "denied"}`} role="status">{state.hardware.rfid.granted ? "Access granted" : "Access denied"} · {state.hardware.rfid.uid} · {state.hardware.rfid.role}</p>}
    </section>
  </div>;
}

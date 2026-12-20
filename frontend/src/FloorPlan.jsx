import { useEffect, useRef, useState } from "react";
import {
  BellRing,
  DoorOpen,
  Droplets,
  Fan,
  Lightbulb,
  Sprout,
  Thermometer,
} from "lucide-react";
import {
  DISTRIBUTED_SENSORS,
  FULL_VIEW,
  PLAN_LIGHT_FIXTURES,
  PLAN_SCALE,
  POOL_PLAN_POSITION,
  ROOM_VIEWS,
  SENSOR_CABLE_ROUTES,
  SENSOR_CONTROLLER,
  VILLA_PLAN_ROOMS,
} from "./villaLayout";
import { LIGHT_ROOM_BY_ID, getRoomLightStates, isLightOn, mergeLightActuators } from "./lighting";
import { ESP32_SENSOR_BY_ID, getEsp32SensorState } from "./esp32Sensors";
import "./plan-villa.css";

const PLAN_ROOMS = VILLA_PLAN_ROOMS;
const meters = (value) => value / PLAN_SCALE;
const SENSOR_WIRE_COLORS = { red: "#c94f47", black: "#202727", green: "#4b9b72" };

function sensorCablePath(sensor, wireIndex) {
  const route = SENSOR_CABLE_ROUTES[sensor.id] || sensor.route;
  const offset = (wireIndex - (sensor.wires.length - 1) / 2) * 2.4;
  return route.map((point, index) => (
    `${index ? "L" : "M"}${point.x + offset} ${point.y + offset * 0.35}`
  )).join(" ");
}

function isOn(value) {
  return isLightOn(value) || value === "open";
}

function readingLabel(reading, unit) {
  if (reading?.value === null || reading?.value === undefined || reading?.value === "") return "—";
  if (reading.unit === "bool" || unit === "bool") return Number(reading.value) ? "Détectée" : "Aucune";
  const value = Number(reading.value);
  if (!Number.isFinite(value)) return String(reading.value);
  if (unit === "°C") return `${value.toFixed(1)}°`;
  const formatted = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return unit ? `${formatted}${unit}` : formatted;
}

function PlanControl({
  x,
  y,
  width = 122,
  label,
  detail,
  Icon,
  active = false,
  disabled = false,
  selected = false,
  interactive = true,
  onClick,
}) {
  return (
    <foreignObject x={x} y={y} width={width} height="31" className="plan-foreign-object">
      {interactive ? (
        <button
          type="button"
          className={`plan-control ${active ? "active" : ""} ${selected ? "selected" : ""}`}
          disabled={disabled}
          aria-pressed={active}
          onClick={(event) => {
            event.stopPropagation();
            onClick?.();
          }}
          title={disabled ? `${label} non disponible pour ce compte` : label}
        >
          <Icon size={13} strokeWidth={1.8} />
          <span>{label}</span>
          {detail && <b>{detail}</b>}
        </button>
      ) : (
        <div className="plan-control static" role="status" aria-label={`${label} : ${detail}`}>
          <Icon size={13} strokeWidth={1.8} />
          <span>{label}</span>
          {detail && <b>{detail}</b>}
        </div>
      )}
    </foreignObject>
  );
}

function LampFixture({ x, y, active, onClick, roomId }) {
  const room = LIGHT_ROOM_BY_ID[roomId];
  return (
    <g
      className={`plan-lamp-fixture ${active ? "lit" : ""}`}
      transform={`translate(${x} ${y})`}
      role="button"
      tabIndex="0"
      aria-label={`Lumière ${room?.label || roomId} ${active ? "allumée" : "éteinte"}`}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          onClick();
        }
      }}
    >
      <circle className="fixture-halo" r="20" />
      <circle className="fixture-ring" r="12" />
      <path d="M-5 -2a5 5 0 1 1 10 0c0 2-1.6 3.2-2.2 4.2h-5.6C-3.4 1.2-5 0-5-2Z" />
      <path className="fixture-stem" d="M-2.4 5h4.8M-1.5 7h3" />
    </g>
  );
}

function Plant({ x, y, scale = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <circle className="plant-pot" r="15" />
      <path className="plant-leaf" d="M0-12c-22-20-19-33-10-33 10 1 13 14 10 33Zm3 1c4-26 16-33 21-26 5 9-5 21-21 26Zm-5 1c-12-22-8-35 1-32 10 4 9 19-1 32Z" />
    </g>
  );
}

function BedFurniture({ centerX, centerY, width = 1.75, depth = 2 }) {
  const w = meters(width);
  const d = meters(depth);
  const x = centerX - w / 2;
  const y = centerY - d / 2;
  return (
    <g className="bed-furniture">
      <rect className="bed-rug" x={x - 22} y={y - 12} width={w + 44} height={d + 24} rx="8" />
      <rect className="bed-frame" x={x} y={y} width={w} height={d} rx="8" />
      <rect className="bed-mattress" x={x + 5} y={y + 6} width={w - 10} height={d - 12} rx="7" />
      <rect className="bed-blanket" x={x + 7} y={y + d * 0.42} width={w - 14} height={d * 0.48} rx="6" />
      <rect className="bed-pillow" x={x + 10} y={y + 12} width={(w - 28) / 2} height="25" rx="7" />
      <rect className="bed-pillow" x={x + w - 10 - (w - 28) / 2} y={y + 12} width={(w - 28) / 2} height="25" rx="7" />
    </g>
  );
}

function DistributedHardware({
  measurements = {},
  connected = true,
  selectedId = null,
  markersVisible = true,
  onSelectSensor,
}) {
  const wireCount = DISTRIBUTED_SENSORS.reduce((total, sensor) => total + sensor.wires.length, 0);
  return (
    <g
      className="plan-distributed-hardware"
      role="group"
      aria-label={`${DISTRIBUTED_SENSORS.length} capteurs distribués et ${wireCount} fils vers le boîtier ESP32`}
      data-sensor-count={DISTRIBUTED_SENSORS.length}
      data-wire-count={wireCount}
    >
      <g className="plan-sensor-cables" pointerEvents="none">
        {DISTRIBUTED_SENSORS.map((sensor) => (
          <g key={sensor.id} data-sensor={sensor.id}>
            {sensor.wires.map((wire, wireIndex) => (
              <path
                key={`${wire.pin}-${wireIndex}`}
                className="plan-sensor-wire"
                d={sensorCablePath(sensor, wireIndex)}
                stroke={SENSOR_WIRE_COLORS[wire.color] || SENSOR_WIRE_COLORS.green}
                data-wire-index={wireIndex}
                data-pin={wire.pin}
              />
            ))}
          </g>
        ))}
      </g>
      {markersVisible && (
        <g className="plan-sensor-modules">
          {DISTRIBUTED_SENSORS.map((sensor) => {
            const definition = ESP32_SENSOR_BY_ID[sensor.id];
            const state = getEsp32SensorState(definition, measurements, { online: connected });
            const selected = selectedId === sensor.id;
            const select = (event) => {
              event.stopPropagation();
              onSelectSensor?.(sensor.id);
            };
            return (
              <g
                key={sensor.id}
                data-sensor-module={sensor.id}
                data-sensor={sensor.id}
                data-room={sensor.roomId}
                data-state={state.active ? "active" : "inactive"}
                className={`plan-sensor-module ${selected ? "selected" : ""} ${state.active ? "active" : "inactive"}`}
                role={onSelectSensor ? "button" : undefined}
                tabIndex={onSelectSensor ? 0 : undefined}
                aria-label={onSelectSensor ? `${definition.measurementLabel}, ${sensor.roomLabel}, ${state.status}` : undefined}
                aria-pressed={onSelectSensor ? selected : undefined}
                onClick={onSelectSensor ? select : undefined}
                onKeyDown={onSelectSensor ? (event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    select(event);
                  }
                } : undefined}
              >
                <circle className="plan-sensor-select-ring" cx={sensor.plan.x} cy={sensor.plan.y} r="19" />
                <g transform={`translate(${sensor.plan.x} ${sensor.plan.y}) rotate(${Number(sensor.rotation || 0) * 180 / Math.PI})`}>
                  <rect x="-12" y="-8" width="24" height="16" rx="3" />
                  <circle cx="0" cy="10" r="3" />
                  <title>{`${sensor.roomLabel} · ${sensor.label} · ${sensor.subtitle}`}</title>
                </g>
                <text x={sensor.plan.x} y={sensor.plan.y - 15} textAnchor="middle">{sensor.label}</text>
              </g>
            );
          })}
        </g>
      )}
      <g className="plan-sensor-controller" transform={`translate(${SENSOR_CONTROLLER.plan.x} ${SENSOR_CONTROLLER.plan.y})`} pointerEvents="none">
        <rect x="-29" y="-11" width="58" height="22" rx="4" />
        <text x="0" y="4" textAnchor="middle">ESP32</text>
        <title>{SENSOR_CONTROLLER.label}</title>
      </g>
      <text className="plan-hardware-caption" x={SENSOR_CONTROLLER.plan.x} y="42" textAnchor="middle" pointerEvents="none">8 CAPTEURS · 24 FILS</text>
    </g>
  );
}

export default function FloorPlan({
  measurements = {},
  deviceState = {},
  selected,
  onSelect,
  room,
  onRoomSelect,
  focusRequest,
  allowedActuators,
  optimisticActuators = {},
  onCommand,
  sensorOnline = true,
  sensorMarkersVisible = true,
  selectedSensorId = null,
  onSelectSensor,
}) {
  const initialView = typeof window !== "undefined"
    && window.matchMedia("(max-width: 620px)").matches
    ? ROOM_VIEWS.salon
    : FULL_VIEW;
  const [viewBox, setViewBox] = useState(initialView.join(" "));
  const viewBoxRef = useRef(initialView);
  const hasMounted = useRef(false);
  const fanRotor = useRef(null);
  const fanMotion = useRef({ angle: 0, velocity: 0 });
  const actuators = deviceState.actuators || {};
  const actual = {
    led: isOn(actuators.led),
    fan: isOn(actuators.fan),
    door: isOn(actuators.door),
    buzzer: isOn(actuators.buzzer),
  };
  const effectiveActuators = mergeLightActuators(actuators, optimisticActuators);
  const roomLightStates = getRoomLightStates(effectiveActuators, isLightOn(effectiveActuators.led));
  const fanOn = optimisticActuators.fan ?? actual.fan;
  const doorOpen = optimisticActuators.door ?? actual.door;
  const alarmOn = optimisticActuators.buzzer ?? actual.buzzer;
  const pumpOn = optimisticActuators.pump ?? isOn(actuators.pump);
  const canControl = (actuator) => allowedActuators?.has(actuator) ?? false;

  useEffect(() => {
    if (!hasMounted.current) {
      hasMounted.current = true;
      return undefined;
    }
    const from = viewBoxRef.current;
    const to = ROOM_VIEWS[room] || FULL_VIEW;
    let startTime;
    let frame;
    const animate = (time) => {
      if (startTime === undefined) startTime = time;
      const progress = Math.min((time - startTime) / 620, 1);
      const eased = progress * progress * (3 - 2 * progress);
      const next = from.map((value, index) => value + (to[index] - value) * eased);
      viewBoxRef.current = next;
      setViewBox(next.map((value) => value.toFixed(2)).join(" "));
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [room, focusRequest]);

  useEffect(() => {
    let frame;
    let previousTime;
    const motion = fanMotion.current;
    const tick = (time) => {
      const delta = previousTime === undefined ? 0 : Math.min((time - previousTime) / 1000, 0.05);
      previousTime = time;
      const targetVelocity = fanOn ? 420 : 0;
      motion.velocity += (targetVelocity - motion.velocity) * (1 - Math.exp(-delta * 3.5));
      motion.angle = (motion.angle + motion.velocity * delta) % 360;
      fanRotor.current?.setAttribute("transform", `rotate(${motion.angle.toFixed(2)} 220 332)`);
      if (fanOn || motion.velocity > 0.45) frame = requestAnimationFrame(tick);
      else motion.velocity = 0;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [fanOn]);

  function sendIntent(actuator, value) {
    if (!canControl(actuator)) return;
    onSelect?.(actuator);
    onCommand?.(actuator, value);
  }

  const toggleLight = (roomId) => {
    const room = LIGHT_ROOM_BY_ID[roomId];
    if (!room) return;
    sendIntent(room.actuator, roomLightStates[roomId] ? "off" : "on");
  };
  const roomLightControl = (roomId, x, y, width) => {
    const room = LIGHT_ROOM_BY_ID[roomId];
    const active = roomLightStates[roomId];
    return (
      <PlanControl
        x={x} y={y} width={width} label={room.label} detail={active ? "ON" : "OFF"}
        Icon={Lightbulb} active={active} selected={selected === room.actuator}
        disabled={!canControl(room.actuator)} onClick={() => toggleLight(roomId)}
      />
    );
  };
  const toggleFan = () => sendIntent("fan", fanOn ? "off" : "on");
  const toggleDoor = () => sendIntent("door", doorOpen ? "closed" : "open");
  const toggleAlarm = () => sendIntent("buzzer", alarmOn ? "off" : "on");
  const togglePump = () => sendIntent("pump", pumpOn ? "off" : "on");

  const temperature = readingLabel(measurements.temperature, "°C");
  const humidity = readingLabel(measurements.humidity, "%");
  const roomProps = (planRoom) => ({
    role: "button",
    tabIndex: 0,
    "aria-label": `Afficher ${planRoom.label.toLocaleLowerCase("fr-FR")}`,
    onClick: () => onRoomSelect?.(planRoom.id),
    onKeyDown: (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onRoomSelect?.(planRoom.id);
      }
    },
  });

  const bedroomY = 68 + meters(1.45);
  const giteX = 988 + meters(0.9);
  const deskY = 280 + meters(0.72);
  const garageX = 988 + meters(0.5);
  const garageY = 384;

  return (
    <svg
      className="floor-plan-svg"
      viewBox={viewBox}
      role="group"
      aria-label="Plan interactif de la villa, vue de dessus"
      preserveAspectRatio="xMidYMid meet"
    >
      <title>Plan de la villa interactif en vue de dessus</title>
      <desc>Salon, cuisine, salle de bain, entrée, chambre, bureau, gîte, garage, piscine et jardin avec les commandes des appareils connectés.</desc>
      <defs>
        <pattern id="wood-floor" width="72" height="38" patternUnits="userSpaceOnUse">
          <rect width="72" height="38" fill="#efe4d4" />
          <path d="M0 19h72M28 0v19M55 19v19" stroke="#dfd0bc" strokeWidth="1" opacity=".72" />
          <path d="M4 5h18M36 28h13" stroke="#f8f2e9" strokeWidth="2" opacity=".7" />
        </pattern>
        <pattern id="tile-floor" width="36" height="36" patternUnits="userSpaceOnUse">
          <rect width="36" height="36" fill="#e9ece9" />
          <path d="M36 0H0v36" fill="none" stroke="#d8ddda" strokeWidth="1" />
        </pattern>
        <pattern id="bath-floor" width="30" height="30" patternUnits="userSpaceOnUse">
          <rect width="30" height="30" fill="#e6edef" />
          <path d="M30 0H0v30" fill="none" stroke="#d4e0e3" strokeWidth="1" />
        </pattern>
        <pattern id="hall-floor" width="60" height="38" patternUnits="userSpaceOnUse">
          <rect width="60" height="38" fill="#eeeae2" />
          <path d="M0 19h60M30 0v19M10 19v19" stroke="#ddd7cc" strokeWidth="1" />
        </pattern>
        <pattern id="garage-floor" width="42" height="42" patternUnits="userSpaceOnUse">
          <rect width="42" height="42" fill="#e5e7e4" />
          <path d="M42 0H0v42" fill="none" stroke="#d2d7d3" strokeWidth="1" />
        </pattern>
        <pattern id="garden-floor" width="48" height="48" patternUnits="userSpaceOnUse">
          <rect width="48" height="48" fill="#e6eee0" />
          <circle cx="9" cy="12" r="2" fill="#d2e0c7" /><circle cx="35" cy="34" r="2.5" fill="#d2e0c7" />
        </pattern>
        <linearGradient id="pool-water" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c8edef" /><stop offset="1" stopColor="#8fcbd3" />
        </linearGradient>
        <radialGradient id="warm-lamp-glow">
          <stop offset="0" stopColor="#ffc85e" stopOpacity=".78" />
          <stop offset=".48" stopColor="#ffd687" stopOpacity=".4" />
          <stop offset="1" stopColor="#ffe7bd" stopOpacity="0" />
        </radialGradient>
        <filter id="plan-shadow" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="13" stdDeviation="11" floodColor="#4a4841" floodOpacity=".16" />
        </filter>
        <filter id="furniture-shadow" x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#6c675e" floodOpacity=".13" />
        </filter>
        {PLAN_ROOMS.map((planRoom) => (
          <clipPath id={`clip-${planRoom.id}`} key={planRoom.id}>
            <rect x={planRoom.x} y={planRoom.y} width={planRoom.width} height={planRoom.height} />
          </clipPath>
        ))}
      </defs>

      <rect x="-300" y="-100" width="1700" height="1050" fill="#f3f5f2" />

      {/* Extérieur : les mêmes emplacements que addPoolAndGarden dans la 3D. */}
      <g
        className={`plan-room plan-garden-zone ${room === "jardin" ? "focused" : ""}`}
        role="button"
        tabIndex="0"
        aria-label="Afficher le jardin"
        onClick={() => onRoomSelect?.("jardin")}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onRoomSelect?.("jardin");
          }
        }}
      >
        <rect className="plan-garden" x="-175" y="500" width="1313" height="280" rx="18" fill="url(#garden-floor)" />
        <rect className="room-light-shade" x="-175" y="500" width="1313" height="280" rx="18" opacity={roomLightStates.jardin ? 0.015 : 0.2} />
        <rect className="room-focus-outline" x="-172" y="503" width="1307" height="274" rx="16" opacity={room === "jardin" ? 1 : 0} />
        <path className="plan-garden-path" d="M575 488C575 548 430 548 397 615" />
        <g
          className={`plan-room plan-pool-zone ${room === "piscine" ? "focused" : ""}`}
          role="button"
          tabIndex="0"
          aria-label="Afficher la piscine"
          onClick={(event) => { event.stopPropagation(); onRoomSelect?.("piscine"); }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              event.stopPropagation();
              onRoomSelect?.("piscine");
            }
          }}
        >
          <rect className="plan-pool-edge" x={POOL_PLAN_POSITION.x - 12} y={POOL_PLAN_POSITION.y - 12} width={POOL_PLAN_POSITION.width + 24} height={POOL_PLAN_POSITION.height + 24} rx="12" />
          <rect className="plan-pool" x={POOL_PLAN_POSITION.x} y={POOL_PLAN_POSITION.y} width={POOL_PLAN_POSITION.width} height={POOL_PLAN_POSITION.height} rx="8" fill="url(#pool-water)" />
          <rect className="room-light-shade" x={POOL_PLAN_POSITION.x} y={POOL_PLAN_POSITION.y} width={POOL_PLAN_POSITION.width} height={POOL_PLAN_POSITION.height} rx="8" opacity={roomLightStates.piscine ? 0.015 : 0.2} />
          <path className="plan-pool-ripple" d={`M${POOL_PLAN_POSITION.x + 25} ${POOL_PLAN_POSITION.y + 35}h${POOL_PLAN_POSITION.width - 50}M${POOL_PLAN_POSITION.x + 45} ${POOL_PLAN_POSITION.y + 65}h${POOL_PLAN_POSITION.width - 90}`} />
          <rect className="room-focus-outline" x={POOL_PLAN_POSITION.x - 8} y={POOL_PLAN_POSITION.y - 8} width={POOL_PLAN_POSITION.width + 16} height={POOL_PLAN_POSITION.height + 16} rx="10" opacity={room === "piscine" ? 1 : 0} />
        </g>
        <text className="room-title" x="-150" y="535">JARDIN</text>
        <text className="plan-pool-label" x={POOL_PLAN_POSITION.x + POOL_PLAN_POSITION.width / 2} y={POOL_PLAN_POSITION.y + POOL_PLAN_POSITION.height / 2 + 4} textAnchor="middle">PISCINE</text>
        {[-130, 30, 760, 1040].map((x) => <circle className="plan-hedge" key={x} cx={x} cy="742" r="22" />)}
      </g>

      <g filter="url(#plan-shadow)">
        {PLAN_ROOMS.map((planRoom) => (
          <g key={planRoom.id} className={`plan-room ${room === planRoom.id ? "focused" : ""}`} {...roomProps(planRoom)}>
            <rect className="room-floor" x={planRoom.x} y={planRoom.y} width={planRoom.width} height={planRoom.height} fill={`url(#${planRoom.texture})`} />
            <rect className="room-light-shade" x={planRoom.x} y={planRoom.y} width={planRoom.width} height={planRoom.height} opacity={roomLightStates[planRoom.id] ? 0.015 : 0.2} />
            <rect className="room-focus-outline" x={planRoom.x + 3} y={planRoom.y + 3} width={planRoom.width - 6} height={planRoom.height - 6} opacity={room === planRoom.id ? 1 : 0} />
            <text className="room-title" x={planRoom.x + 14} y={planRoom.y + 25}>{planRoom.label}</text>
          </g>
        ))}

        {/* Enveloppe et cloisons : ouvertures alignées sur addWall de la 3D. */}
        <rect className="plan-outer-wall" x="-175" y="68" width="1313" height="420" />
        <rect className="door-opening" x="541" y="481" width="68" height="14" />
        <rect className="door-opening" x="1131" y="302" width="14" height="168" />
        <g className="plan-partition">
          <rect x="121" y="68" width="8" height="77" /><rect x="121" y="203" width="8" height="198" /><rect x="121" y="459" width="8" height="29" />
          <rect x="834" y="68" width="8" height="77" /><rect x="834" y="203" width="8" height="154" /><rect x="834" y="415" width="8" height="73" />
          <rect x="505" y="68" width="8" height="74" /><rect x="505" y="198" width="8" height="160" /><rect x="505" y="416" width="8" height="72" />
          <rect x="-175" y="276" width="300" height="8" /><rect x="838" y="276" width="300" height="8" />
          <rect x="509" y="276" width="45" height="8" /><rect x="608" y="276" width="85" height="8" /><rect x="743" y="276" width="95" height="8" />
          <rect x="658" y="284" width="8" height="58" /><rect x="658" y="390" width="8" height="98" />
        </g>

        <g className="plan-furniture" filter="url(#furniture-shadow)" pointerEvents="none">
          {/* Chambre · lit et rangement de l'aile gauche. */}
          <BedFurniture centerX={-25} centerY={bedroomY} />
          <rect className="tv-console" x="-163" y="91" width="31" height="96" rx="4" />
          <Plant x={-145} y={438} scale={0.8} />

          {/* Bureau · table, chaise, bibliothèque et coin lecture. */}
          <rect className="dining-table" x={-25 - meters(1.8) / 2} y={deskY - meters(0.65) / 2} width={meters(1.8)} height={meters(0.65)} rx="7" />
          <rect className="table-runner" x={-25 - meters(1.8) / 2 + 10} y={deskY - 4} width={meters(1.8) - 20} height="8" rx="3" />
          <rect className="dining-chair" x="-42" y={deskY + 42} width="34" height="34" rx="8" />
          <rect className="tv-console" x="-163" y="405" width="30" height="61" rx="4" />
          <rect className="sofa-arm" x="70" y="405" width="48" height="48" rx="12" />

          {/* Salon et cuisine du cœur de villa. */}
          <g className="sofa">
            <rect x="266" y="158" width="151" height="78" rx="19" />
            <rect className="sofa-back" x="274" y="164" width="135" height="23" rx="11" />
            <rect className="sofa-seat" x="278" y="192" width="57" height="37" rx="9" />
            <rect className="sofa-seat" x="344" y="192" width="57" height="37" rx="9" />
            <rect className="sofa-arm" x="260" y="177" width="20" height="52" rx="9" />
            <rect className="sofa-arm" x="403" y="177" width="20" height="52" rx="9" />
          </g>
          <rect className="rug" x="249" y="272" width="190" height="139" rx="7" />
          <rect className="coffee-table" x="292" y="305" width="98" height="62" rx="14" />
          <circle className="coffee-detail" cx="341" cy="336" r="18" />
          <rect className="tv-console" x="145" y="270" width="24" height="126" rx="4" />
          <rect className="tv-screen" x="178" y="286" width="13" height="97" rx="3" />
          <Plant x={460} y={445} />

          <g className="kitchen-counter">
            <rect x="531" y="110" width="280" height="42" rx="5" />
            <rect className="counter-top" x="531" y="107" width="280" height="8" rx="3" />
            <rect className="cabinet-line" x="601" y="116" width="2" height="32" />
            <rect className="cabinet-line" x="672" y="116" width="2" height="32" />
            <rect className="cabinet-line" x="743" y="116" width="2" height="32" />
            <rect className="sink" x="552" y="119" width="41" height="23" rx="8" />
            <path className="sink-tap" d="M568 119v-7q0-5 6-5h5" />
            <rect className="stove" x="763" y="119" width="38" height="27" rx="3" />
            <circle className="burner" cx="774" cy="128" r="5" /><circle className="burner" cx="790" cy="128" r="5" />
            <circle className="burner" cx="774" cy="139" r="3" /><circle className="burner" cx="790" cy="139" r="3" />
          </g>
          <rect className="dining-table" x="599" y="184" width="113" height="57" rx="13" />
          <rect className="table-runner" x="610" y="207" width="91" height="9" rx="4" />
          <rect className="dining-chair" x="622" y="162" width="25" height="17" rx="7" />
          <rect className="dining-chair" x="664" y="162" width="25" height="17" rx="7" />
          <rect className="dining-chair" x="622" y="246" width="25" height="17" rx="7" />
          <rect className="dining-chair" x="664" y="246" width="25" height="17" rx="7" />

          {/* Entrée et salle de bain. */}
          <rect className="entry-console" x="528" y="351" width="113" height="27" rx="5" />
          <rect className="entry-console-top" x="524" y="347" width="121" height="7" rx="3" />
          <circle className="entry-bowl" cx="556" cy="340" r="8" />
          <rect className="entry-mat" x="532" y="426" width="90" height="30" rx="4" />
          <path className="mat-stripe" d="M543 431v20m10-20v20m10-20v20m10-20v20m10-20v20m10-20v20m10-20v20" />
          <rect className="bathtub" x="684" y="327" width="134" height="53" rx="20" />
          <rect className="bathtub-inner" x="691" y="333" width="120" height="41" rx="17" />
          <circle className="drain" cx="752" cy="354" r="4" />
          <rect className="bath-vanity" x="681" y="407" width="65" height="43" rx="7" />
          <ellipse className="bath-sink" cx="713" cy="426" rx="19" ry="12" />
          <circle className="bath-tap" cx="713" cy="410" r="3" />
          <ellipse className="toilet-base" cx="786" cy="423" rx="20" ry="27" />
          <rect className="toilet-tank" x="770" y="389" width="32" height="17" rx="5" />
          <circle className="toilet-seat" cx="786" cy="422" r="11" />

          {/* Gîte · chambre d'amis et coin kitchenette de l'aile droite. */}
          <BedFurniture centerX={giteX} centerY={bedroomY} width={1.45} />
          <rect className="kitchen-counter" x={988 - meters(1.65) - meters(1.4) / 2} y={68 + meters(0.35) - meters(0.5) / 2} width={meters(1.4)} height={meters(0.5)} rx="5" />
          <rect className="tv-console" x={988 + meters(1.75) - meters(0.65) / 2} y={280 - meters(0.45) - meters(0.65) / 2} width={meters(0.65)} height={meters(0.65)} rx="4" />
          <rect className="dining-table" x={988 - meters(1.3) - meters(1) / 2} y={280 - meters(0.65) - meters(0.7) / 2} width={meters(1)} height={meters(0.7)} rx="6" />

          {/* Garage · voiture stylisée et rangements. */}
          <g className="garage-car">
            <rect className="garage-car-body" x={garageX - meters(3.5) / 2} y={garageY - meters(1.55) / 2} width={meters(3.5)} height={meters(1.55)} rx="22" />
            <rect className="garage-car-cabin" x={garageX - meters(1) } y={garageY - meters(0.71)} width={meters(2)} height={meters(1.42)} rx="18" />
            <rect className="garage-car-roof" x={garageX - meters(0.875)} y={garageY - meters(0.675)} width={meters(1.75)} height={meters(1.35)} rx="12" />
            {[-1.25, 1.25].map((offset) => [-0.82, 0.82].map((side) => (
              <circle className="garage-wheel" key={`${offset}-${side}`} cx={garageX + meters(offset)} cy={garageY + meters(side)} r={meters(0.31)} />
            )))}
          </g>
          <rect className="tv-console" x={988 - meters(1.75) - meters(0.7) / 2} y={488 - meters(0.38) - meters(0.45) / 2} width={meters(0.7)} height={meters(0.45)} rx="4" />
          <rect className="tv-console" x={988 + meters(1.75) - meters(0.7) / 2} y={488 - meters(0.38) - meters(0.45) / 2} width={meters(0.7)} height={meters(0.45)} rx="4" />
        </g>
      </g>

      <DistributedHardware
        measurements={measurements}
        connected={sensorOnline}
        selectedId={selectedSensorId}
        markersVisible={sensorMarkersVisible}
        onSelectSensor={onSelectSensor}
      />

      <g className="plan-lighting" pointerEvents="none">
        {PLAN_ROOMS.map((planRoom) => (
          <g clipPath={`url(#clip-${planRoom.id})`} key={planRoom.id}>
            <circle
              className="warm-room-glow"
              cx={planRoom.x + planRoom.width / 2}
              cy={planRoom.y + planRoom.height / 2}
              r={Math.max(planRoom.width, planRoom.height) * 0.48}
              fill="url(#warm-lamp-glow)"
              opacity={roomLightStates[planRoom.id] ? 0.7 : 0}
            />
          </g>
        ))}
      </g>

      <g className="plan-lamps">
        {PLAN_LIGHT_FIXTURES.map((fixture) => (
          <LampFixture
            key={fixture.id}
            x={fixture.x} y={fixture.y} roomId={fixture.roomId}
            active={roomLightStates[fixture.roomId]}
            onClick={() => toggleLight(fixture.roomId)}
          />
        ))}
      </g>

      <g className="plan-fan">
        <circle className={`fan-shadow ${fanOn ? "spinning" : ""}`} cx="220" cy="332" r="44" />
        <g ref={fanRotor} transform="rotate(0 220 332)">
          {[0, 90, 180, 270].map((angle) => (
            <rect key={angle} className="fan-blade" x="214" y="294" width="12" height="39" rx="6" transform={`rotate(${angle} 220 332)`} />
          ))}
          <circle className="fan-hub" cx="220" cy="332" r="10" />
          <circle className="fan-hub-center" cx="220" cy="332" r="3" />
        </g>
      </g>

      <g className="plan-door" aria-label={`Porte d’entrée ${doorOpen ? "ouverte" : "fermée"}`}>
        <path className={`door-swing-arc ${doorOpen ? "open" : ""}`} d="M608 497 A58 58 0 0 0 550 439" />
        <g className="door-leaf" style={{ transform: doorOpen ? "rotate(-85deg)" : "rotate(0deg)" }}>
          <line x1="550" y1="497" x2="608" y2="497" />
          <circle className="door-handle" cx="601" cy="493" r="2.5" />
        </g>
        <circle className="door-hinge" cx="550" cy="497" r="4" />
      </g>

      <g className={`plan-alarm ${alarmOn ? "active" : ""}`} transform="translate(630 451)">
        <circle className="alarm-ring" r="16" /><circle className="alarm-core" r="8" />
        {alarmOn && <circle className="alarm-pulse" r="15" />}
      </g>

      <PlanControl x={140} y={112} width={108} label="Température" detail={temperature} Icon={Thermometer} interactive={false} />
      <PlanControl x={140} y={149} width={108} label="Humidité" detail={humidity} Icon={Droplets} interactive={false} />
      {roomLightControl("salon", 369, 86, 119)}
      <PlanControl x={369} y={123} width={119} label="Ventilation" detail={fanOn ? "ON" : "OFF"} Icon={Fan} active={fanOn} selected={selected === "fan"} disabled={!canControl("fan")} onClick={toggleFan} />
      {roomLightControl("cuisine", 369, 160, 119)}
      {roomLightControl("entree", 522, 316, 128)}
      <PlanControl x={522} y={353} width={128} label={doorOpen ? "Fermer la porte" : "Ouvrir la porte"} Icon={DoorOpen} active={doorOpen} selected={selected === "door"} disabled={!canControl("door")} onClick={toggleDoor} />
      <PlanControl x={522} y={390} width={128} label="Alarme" detail={alarmOn ? "ON" : "OFF"} Icon={BellRing} active={alarmOn} selected={selected === "buzzer"} disabled={!canControl("buzzer")} onClick={toggleAlarm} />
      {roomLightControl("salleDeBain", 676, 316, 152)}
      {roomLightControl("chambre", -155, 220, 112)}
      {roomLightControl("bureau", -155, 440, 112)}
      {roomLightControl("gite", 858, 220, 112)}
      {roomLightControl("garage", 858, 440, 112)}
      {roomLightControl("piscine", 410, 580, 154)}
      {roomLightControl("jardin", 760, 650, 154)}
      <PlanControl x={450} y={650} width={154} label={pumpOn ? "Arrêter l’arrosage" : "Lancer l’arrosage"} Icon={Sprout} active={pumpOn} selected={selected === "pump"} disabled={!canControl("pump")} onClick={togglePump} />

      <text className="plan-caption" x="-210" y="790">PLAN DE LA VILLA · VUE DE DESSUS</text>
      <text className="plan-scale" x="1130" y="790">N ↑</text>
    </svg>
  );
}

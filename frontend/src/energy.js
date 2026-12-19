// Local consumption profiles are deliberately separate from the solar estimate.
// Connected mode only reads values supplied by the API; it never falls back to
// one of these demo profiles.

const MONTH_LABELS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const HOUR_LABELS = Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, "0")}h`);
const MONTH_WEIGHTS = [1.08, 1.03, 0.96, 0.88, 0.82, 0.76, 0.74, 0.77, 0.84, 0.93, 1.04, 1.11];
const HOUR_WEIGHTS = [
  0.22, 0.16, 0.12, 0.12, 0.18, 0.42, 0.85, 1.05,
  0.78, 0.62, 0.58, 0.72, 0.90, 0.82, 0.68, 0.72,
  0.95, 1.35, 1.65, 1.42, 1.10, 0.82, 0.55, 0.34,
];

const round = (value, digits = 2) => Number(value.toFixed(digits));
const sum = (values) => round(values.reduce((total, value) => total + value, 0));
const numeric = (value) => {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
};

function normalizedValues(weights, target, digits = 2) {
  const weightTotal = weights.reduce((total, weight) => total + weight, 0);
  if (!weightTotal || numeric(target) === null) return weights.map(() => 0);
  const values = weights.map((weight) => round((weight / weightTotal) * Number(target), digits));
  // Keep the rounded profile exactly reconciled with its displayed total.
  const difference = round(Number(target) - values.reduce((total, value) => total + value, 0), digits);
  const index = Math.max(0, values.findIndex((value) => value > 0));
  values[index] = round(values[index] + difference, digits);
  return values;
}

function makePoints(values, labels) {
  return values.map((value, index) => ({
    label: labels[index] || String(index + 1),
    energyKwh: value,
  }));
}

export function createConsumptionProfile(date = new Date()) {
  const year = date.getFullYear();
  const monthIndex = date.getMonth();
  const dayIndex = date.getDate() - 1;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  // The year is the sum of its months, the current month is the sum of its
  // days, and the current day is the sum of its 24 hourly energy slices.
  const monthlyValues = normalizedValues(MONTH_WEIGHTS, 4200);
  const monthTotal = monthlyValues[monthIndex];
  const dailyWeights = Array.from({ length: daysInMonth }, (_, index) => {
    const weekday = new Date(year, monthIndex, index + 1).getDay();
    const weekend = weekday === 0 || weekday === 6 ? 0.18 : -0.04;
    return 1 + weekend + Math.sin((index + 1) * 1.7 + monthIndex) * 0.08;
  });
  const dailyValues = normalizedValues(dailyWeights, monthTotal);
  const dayTotal = dailyValues[dayIndex] ?? dailyValues[0] ?? 0;
  const hourlyValues = normalizedValues(HOUR_WEIGHTS, dayTotal);

  return {
    available: true,
    simulated: true,
    kind: "consumption_estimate",
    unit: "kWh",
    profiles: {
      day: makePoints(hourlyValues, HOUR_LABELS),
      month: makePoints(dailyValues, Array.from({ length: daysInMonth }, (_, index) => String(index + 1).padStart(2, "0"))),
      year: makePoints(monthlyValues, MONTH_LABELS),
    },
    // These aliases make the profile easy to consume without confusing it
    // with the solar object's hourlyEnergyKwh field.
    hourlyEnergyKwh: hourlyValues,
    dailyEnergyKwh: dailyValues,
    monthlyEnergyKwh: monthlyValues,
    totals: {
      day: sum(hourlyValues),
      month: sum(dailyValues),
      year: sum(monthlyValues),
    },
    currentIndexes: { day: date.getHours(), month: dayIndex, year: monthIndex },
    // One hourly slice represents one hour, so kWh / 1 h = average kW.
    currentPowerKw: hourlyValues[date.getHours()] ?? 0,
    assumptions: {
      source: "Démo locale",
      profile: "24 heures · jours du mois · 12 mois",
      unit: "kWh",
    },
    updatedAt: date.toISOString(),
  };
}

function normalizePoints(points) {
  if (!Array.isArray(points)) return [];
  const defaultLabels = points.length === 24
    ? HOUR_LABELS
    : points.length === 12 ? MONTH_LABELS : null;
  return points.map((point, index) => {
    const rawValue = point && typeof point === "object"
      ? point.energyKwh ?? point.value ?? point.kwh
      : point;
    const value = numeric(rawValue);
    if (value === null) return null;
    const label = point && typeof point === "object" && point.label !== undefined
      ? String(point.label)
      : defaultLabels?.[index] || String(index + 1);
    return { label, energyKwh: value };
  }).filter(Boolean);
}

function readTotal(consumption, period) {
  const totals = consumption.totals && typeof consumption.totals === "object" ? consumption.totals : {};
  const keys = {
    day: ["dayTotalKwh", "dayTotal", "todayKwh", "today", "day", "daily"],
    month: ["monthTotalKwh", "monthTotal", "monthlyTotalKwh", "monthlyTotal", "month", "monthly"],
    year: ["yearTotalKwh", "yearTotal", "yearlyTotalKwh", "yearlyTotal", "annualTotalKwh", "annualTotal", "year", "yearly", "annual"],
  }[period] || [];
  for (const key of [period, ...keys]) {
    const value = numeric(totals[key] ?? consumption[key]);
    if (value !== null) return value;
  }
  return null;
}

export function getConsumptionPeriod(consumption, period) {
  const empty = {
    available: false,
    points: [],
    totalKwh: null,
    simulated: consumption?.simulated === true,
    currentIndex: null,
    currentPowerKw: null,
  };
  if (!consumption?.available) return empty;

  const profileGroups = consumption.profiles && typeof consumption.profiles === "object" ? consumption.profiles : {};
  const profileKey = { day: "hourly", month: "daily", year: "monthly" }[period];
  const rawPoints = profileGroups[period]
    || consumption.periods?.[period]
    || consumption[`${period}Profile`]
    || consumption[`${profileKey}Profile`]
    || consumption[profileKey]
    || consumption[`${period}EnergyKwh`]
    || consumption[`${profileKey}EnergyKwh`];
  const points = normalizePoints(rawPoints);
  const suppliedTotal = readTotal(consumption, period);
  const totalKwh = suppliedTotal ?? (points.length ? sum(points.map((point) => point.energyKwh)) : null);
  if (totalKwh === null) return empty;

  const currentIndexes = consumption.currentIndexes && typeof consumption.currentIndexes === "object"
    ? consumption.currentIndexes
    : {};
  const rawCurrentIndex = numeric(currentIndexes[period]) ?? numeric(consumption.currentIndex);
  const currentIndex = rawCurrentIndex === null || !points.length
    ? null
    : Math.max(0, Math.min(points.length - 1, Math.trunc(rawCurrentIndex)));

  return {
    available: true,
    points,
    totalKwh,
    simulated: consumption.simulated === true,
    currentIndex,
    currentPowerKw: numeric(consumption.currentPowerKw),
  };
}

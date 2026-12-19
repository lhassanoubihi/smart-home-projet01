// Estimation solaire exclusivement utilisée par le simulateur local.
// Aucune de ces valeurs n'est une mesure du compteur ou de la maison connectée.

export const SOLAR_ASSUMPTIONS = Object.freeze({
  panelCount: 6,
  panelPowerWp: 400,
  irradianceKwhM2Day: 4.8,
  performanceRatio: 0.78,
  location: "Fès, Maroc · profil indicatif",
  profile: "06:00–19:00 · tranches horaires d'une heure",
});

const WEEK_IRRADIANCE = [4.4, 4.9, 5.2, 4.7, 5.0, 4.6, 4.8];
const WEEK_LABELS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
const round = (value, digits = 2) => Number(value.toFixed(digits));
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function solarDailyEnergy(irradiance = SOLAR_ASSUMPTIONS.irradianceKwhM2Day) {
  const { panelCount, panelPowerWp, performanceRatio } = SOLAR_ASSUMPTIONS;
  return panelCount * (panelPowerWp / 1000) * irradiance * performanceRatio;
}

function daylightWeight(hour) {
  // Profil simple de 06:00 à 19:00, normalisé ensuite sur les 24 heures.
  if (hour <= 6 || hour >= 19) return 0;
  return Math.max(0, Math.sin(((hour - 6) / 13) * Math.PI));
}

export function createSolarEstimate(date = new Date()) {
  const daily = solarDailyEnergy();
  const weights = Array.from({ length: 24 }, (_, hour) => daylightWeight(hour));
  const weightTotal = weights.reduce((total, weight) => total + weight, 0) || 1;
  // Chaque tranche représente une heure : ces valeurs sont des énergies en kWh.
  const hourlyEnergyKwh = weights.map((weight) => (daily * weight) / weightTotal);
  const hour = date.getHours();
  const today = hourlyEnergyKwh
    .slice(0, hour + 1)
    .reduce((total, value) => total + value, 0);
  const weekly = WEEK_IRRADIANCE.map((irradiance, index) => ({
    label: WEEK_LABELS[index],
    irradiance,
    energyKwh: round(solarDailyEnergy(irradiance)),
  }));
  // Pour une tranche d'une heure, kWh / 1 h donne une puissance moyenne en kW.
  const currentPowerKw = hourlyEnergyKwh[hour] || 0;

  return {
    available: true,
    simulated: true,
    kind: "solar_estimate",
    currentPowerKw: round(currentPowerKw),
    today: round(today),
    daily: round(daily),
    weekly,
    hourlyEnergyKwh: hourlyEnergyKwh.map((value) => round(value, 4)),
    assumptions: {
      ...SOLAR_ASSUMPTIONS,
      installedPowerKw: round((SOLAR_ASSUMPTIONS.panelCount * SOLAR_ASSUMPTIONS.panelPowerWp) / 1000),
    },
    formula: "kWh/jour = panneaux × puissance (kWp) × irradiation × rendement",
    powerFormula: "kW moyen = énergie de la tranche horaire (kWh) ÷ 1 h",
    updatedAt: date.toISOString(),
  };
}

export function solarEnergyAt(date, energy) {
  if (!energy?.available || !energy.simulated || !Array.isArray(energy.hourlyEnergyKwh)) return null;
  const hour = clamp(date.getHours(), 0, 23);
  return round(energy.hourlyEnergyKwh[hour] || 0, 4);
}

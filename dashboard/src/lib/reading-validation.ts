import type { DataSource, Reading } from "../../scripts/lib/sources.ts";

const hour = 3600000;
const isDate = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value));
const optionalDate = (value: unknown) => value === null || isDate(value);
const optionalNumber = (value: unknown) => value === null || Number.isFinite(value);
const isObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);
const warningKind = (value: unknown) => value === "meteo" || value === "hydro";

function series(data: any, timeIsValid: (value: unknown) => boolean, fields: string[]) {
  return Array.isArray(data?.time) && data.time.length > 0 && data.time.every(timeIsValid)
    && fields.every(field => Array.isArray(data[field]) && data[field].length === data.time.length
      && data[field].every(optionalNumber));
}

function weather(data: any) {
  const calendarDay = (value: unknown) => isDate(value) && /^\d{4}-\d{2}-\d{2}$/.test(value);
  return isDate(data.fetchedAt) && isDate(data.current?.time)
    && Number.isFinite(data.current.temperature_2m) && Number.isFinite(data.current.weather_code)
    && series(data.daily, calendarDay, ["weather_code", "temperature_2m_max", "temperature_2m_min"])
    && ["sunrise", "sunset"].every(field => Array.isArray(data.daily[field])
      && data.daily[field].length === data.daily.time.length && data.daily[field].every(isDate))
    && series(data.hourly, isDate, ["weather_code", "temperature_2m", "precipitation_probability", "precipitation", "wind_speed_10m", "is_day"]);
}

function air(data: any) {
  return Array.isArray(data.failed) && data.failed.every((id: unknown) => typeof id === "string")
    && isObject(data.stations) && Object.values(data.stations).every((reading: any) => {
      if (!isObject(reading) || !optionalDate(reading.indexTime) || !optionalNumber(reading.index)) return false;
      return ["pm25", "pm10"].every(field => {
        const pm = reading[field];
        const scale = reading.scales?.[field];
        return (pm === null || (isDate(pm?.time) && Number.isFinite(pm.value) && Number.isInteger(pm.grade)))
          && Array.isArray(scale) && scale.every(row => typeof row?.label === "string" && optionalNumber(row.min) && optionalNumber(row.max));
      });
    });
}

function water(data: any) {
  return Array.isArray(data.stations) && data.stations.every(row => typeof row?.id === "string"
    && typeof row.name === "string" && typeof row.river === "string" && optionalDate(row.time) && optionalDate(row.flowTime)
    && [row.level, row.flow, row.warning, row.alarm].every(optionalNumber));
}

function warnings(data: any) {
  return isDate(data.checkedAt) && Array.isArray(data.failed) && data.failed.every(warningKind)
    && Array.isArray(data.warnings) && data.warnings.every(row => typeof row?.id === "string" && warningKind(row.type)
      && typeof row.title === "string" && typeof row.description === "string" && typeof row.area === "string"
      && isDate(row.from) && optionalDate(row.until) && optionalNumber(row.level) && optionalNumber(row.probability));
}

const validators = { weather, air, water, warnings };

export function validReading<T extends DataSource>(type: T, data: any): data is Reading<T> {
  if (!isDate(data?.sourceFetchedAt)) return false;
  const age = Date.now() - Date.parse(data.sourceFetchedAt);
  return age >= -60000 && age < (type === "weather" ? 6 : 7 * 24) * hour && validators[type](data);
}

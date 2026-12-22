import type { Row } from '../core.js'

export const calendarThrough = (calendar?: Row): string | undefined =>
  Array.isArray(calendar?.trading) ? calendar.through ?? calendar.day : undefined

export const tradingDays = (calendar?: Row) =>
  new Set<string>([...(calendar?.trading ?? []), ...(calendar?.futureTrading ?? [])])

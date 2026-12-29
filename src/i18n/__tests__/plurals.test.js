import { describe, expect, it } from 'vitest'
import i18n from '../index'

const KEY = 'dashboard.sourcesUnavailable'

// i18next elige el plural por la categoría CLDR (`_one`, `_many`, `_other`); el
// sufijo antiguo `_plural` se ignora en silencio y sale siempre el singular.
describe('plurales de los avisos de fuentes', () => {
  it.each([
    ['en', '1 data source unavailable', '3 data sources unavailable'],
    ['es', '1 fuente de datos no disponible', '3 fuentes de datos no disponibles'],
    ['fr', '1 source de données indisponible', '3 sources de données indisponibles'],
    ['de', '1 Datenquelle nicht verfügbar', '3 Datenquellen nicht verfügbar'],
    ['it', '1 fonte dati non disponibile', '3 fonti dati non disponibili'],
    ['ja', '1 件のデータソースが利用できません', '3 件のデータソースが利用できません'],
  ])('%s: singular con 1 y plural con 3', (lng, one, three) => {
    const t = i18n.getFixedT(lng)
    expect(t(KEY, { count: 1 })).toBe(one)
    expect(t(KEY, { count: 3 })).toBe(three)
  })
})

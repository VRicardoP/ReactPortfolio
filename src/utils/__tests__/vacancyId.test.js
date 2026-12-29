import { describe, expect, it } from 'vitest'
import { vacancyIdOf } from '../vacancyId'

const ID = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'

describe('vacancyIdOf', () => {
  it.each([
    ['campo explícito', { id: 'portal-7', vacancy_id: ID }, ID],
    ['oferta del catálogo', { id: ID, job_ref: ID }, ID],
    ['oferta ya normalizada', { id: `jobicy-${ID}`, vacancyId: ID }, ID],
    ['UUID propio del portal', { id: OTHER }, null],
    ['UUID del portal con otra referencia', { id: OTHER, job_ref: 'jobroom:7' }, null],
    ['id que no es UUID', { id: '123', job_ref: '123' }, null],
    ['vacancy_id inválido', { id: '123', vacancy_id: 'x' }, null],
  ])('%s', (_, job, expected) => {
    expect(vacancyIdOf(job)).toBe(expected)
  })
})

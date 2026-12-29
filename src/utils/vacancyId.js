const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const asUuid = (value) => (typeof value === 'string' && UUID.test(value) ? value : null);

// Id de la vacante en el núcleo, o null si la oferta no lo trae (y entonces no se
// puede descartar). Que `id` sea un UUID no basta: hay portales que numeran sus
// anuncios con UUID propios. Sólo las ofertas del catálogo repiten el suyo en `job_ref`.
export const vacancyIdOf = (job) =>
  job.vacancyId
  ?? asUuid(job.vacancy_id)
  ?? (job.id === job.job_ref ? asUuid(job.id) : null);

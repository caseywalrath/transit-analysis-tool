// Every job the worker can run. Import only its type outside the worker, so engines stay out of the page's bundle.
export const jobs = {}
export type Jobs = typeof jobs

import type { Source } from '../../sources.ts'

/** Whose data this is, as a quiet link to it. */
export const SourceLink = ({ name, link }: Source) => <a className="link source-link" href={link} target="_blank" rel="noreferrer">{name}</a>

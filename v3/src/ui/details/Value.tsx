import { Row } from '../controls/Row.tsx'

/** Something calculated, in the row of a field. */
export const Value = ({ label, children }: { label: string; children: string }) => (
  <Row label={label}>
    <span className="num">{children}</span>
  </Row>
)

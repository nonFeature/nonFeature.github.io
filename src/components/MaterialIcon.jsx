const GLYPHS = {
  home: '\uE88A', folder: '\uE2C7', help: '\uE887', contact: '\uE0E6',
  corporate_fare: '\uF1D0',
  moon: '\uE51C', sun: '\uE518', amoled: '\uE3AB', check: '\uE5CA',
  send: '\uE163', arrow: '\uF1E1', code: '\uE86F', chat: '\uE0B7', at: '\uE0E6',
};

export default function MaterialIcon({ name, className = '' }) {
  return <span className={`material-icon ${className}`} aria-hidden="true">{GLYPHS[name]}</span>;
}

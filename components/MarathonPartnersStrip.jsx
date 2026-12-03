import { MARATHON_PARTNERS } from '@/lib/marathon';

/**
 * Shared "Organized & Supported By" partner strip for marathon pages and modals.
 */
export default function MarathonPartnersStrip({ compact = false, className = 'mt-4 pt-4 border-top' }) {
  return (
    <div className={className}>
      <p
        className={`text-center text-uppercase fw-bold small text-secondary ${compact ? 'mb-3' : 'mb-4'}`}
        style={{ letterSpacing: '1px' }}
      >
        Organized &amp; Supported By
      </p>
      <div
        className={`row ${compact ? 'g-2 row-cols-2 row-cols-sm-3' : 'g-3 row-cols-2 row-cols-md-3 row-cols-lg-6'} justify-content-center`}
      >
        {MARATHON_PARTNERS.map((partner) => (
          <div key={partner.name} className="col">
            <div
              className={`border rounded-4 ${compact ? 'p-2 p-sm-3' : 'p-3'} text-center h-100 bg-light d-flex flex-column align-items-center justify-content-between`}
            >
              <span className="text-uppercase fw-bold text-primary" style={{ fontSize: '0.68rem' }}>
                {partner.role}
              </span>
              <img
                src={partner.src}
                alt={partner.alt}
                className="my-2"
                style={{ height: compact ? '60px' : '76px', width: '100%', objectFit: 'contain' }}
              />
              <span
                className="fw-bold text-dark"
                style={{ fontSize: compact ? '0.78rem' : '0.875rem', lineHeight: 1.25 }}
              >
                {partner.name}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

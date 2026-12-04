'use client';

import { useEffect, useRef, useState } from 'react';
import { MARATHON_PARTNERS } from '@/lib/marathon';

/**
 * Shared "Organized & Supported By" horizontal partner carousel for marathon pages and modals.
 */
export default function MarathonPartnersStrip({ compact = false, className = 'mt-4 pt-4 border-top' }) {
  const trackRef = useRef(null);
  const [paused, setPaused] = useState(false);

  const cardWidth = compact ? 156 : 185;
  const cardGap = compact ? 10 : 14;
  const stepWidth = cardWidth + cardGap;

  const scrollByStep = (direction) => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 0) return;

    if (direction > 0 && el.scrollLeft >= maxScroll - 4) {
      el.scrollTo({ left: 0, behavior: 'smooth' });
    } else if (direction < 0 && el.scrollLeft <= 4) {
      el.scrollTo({ left: maxScroll, behavior: 'smooth' });
    } else {
      el.scrollBy({ left: direction * stepWidth, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      const el = trackRef.current;
      if (!el) return;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 0) return;
      if (el.scrollLeft >= maxScroll - 4) {
        el.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        el.scrollBy({ left: stepWidth, behavior: 'smooth' });
      }
    }, 2800);

    return () => clearInterval(timer);
  }, [paused, stepWidth]);

  return (
    <div
      className={className}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
    >
      <div className={`d-flex align-items-center justify-content-between gap-2 ${compact ? 'mb-3' : 'mb-4'}`}>
        <span className="d-none d-sm-inline-block" style={{ width: 68 }} aria-hidden="true" />
        <p
          className="text-center text-uppercase fw-bold small text-secondary mb-0 flex-grow-1"
          style={{ letterSpacing: '1px' }}
        >
          Organized &amp; Supported By
        </p>
        <div className="d-flex align-items-center gap-1 flex-shrink-0">
          <button
            type="button"
            onClick={() => scrollByStep(-1)}
            aria-label="Scroll partners left"
            className="btn btn-sm btn-light border rounded-circle d-inline-flex align-items-center justify-content-center shadow-sm"
            style={{ width: 30, height: 30, padding: 0, fontSize: '1rem', lineHeight: 1 }}
          >
            &lsaquo;
          </button>
          <button
            type="button"
            onClick={() => scrollByStep(1)}
            aria-label="Scroll partners right"
            className="btn btn-sm btn-light border rounded-circle d-inline-flex align-items-center justify-content-center shadow-sm"
            style={{ width: 30, height: 30, padding: 0, fontSize: '1rem', lineHeight: 1 }}
          >
            &rsaquo;
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        className="d-flex align-items-stretch overflow-x-auto pb-2"
        style={{
          gap: `${cardGap}px`,
          scrollSnapType: 'x mandatory',
          scrollBehavior: 'smooth',
          WebkitOverflowScrolling: 'touch',
          scrollbarWidth: 'thin',
        }}
      >
        {MARATHON_PARTNERS.map((partner) => (
          <div
            key={partner.name}
            style={{
              flex: `0 0 ${cardWidth}px`,
              scrollSnapAlign: 'start',
            }}
          >
            <div
              className={`border rounded-4 ${compact ? 'p-2 p-sm-3' : 'p-3'} text-center h-100 bg-light d-flex flex-column align-items-center justify-content-between shadow-sm`}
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

'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import MarathonRegistrationForm from '@/components/MarathonRegistrationForm';
import MarathonPartnersStrip from '@/components/MarathonPartnersStrip';
import { MARATHON_EVENT, isMarathonRegistrationOpen } from '@/lib/marathon';

const MarathonModalContext = createContext({
  openRegistrationModal: () => {},
  closeRegistrationModal: () => {},
  isOpen: false,
});

export function useMarathonModal() {
  return useContext(MarathonModalContext);
}

export function MarathonModalProvider({ children }) {
  const [isOpen, setIsOpen] = useState(false);
  const [initialCategory, setInitialCategory] = useState('');
  const registrationOpen = isMarathonRegistrationOpen();

  const openRegistrationModal = useCallback((categoryCode = '') => {
    setInitialCategory(typeof categoryCode === 'string' ? categoryCode : '');
    setIsOpen(true);
  }, []);

  const closeRegistrationModal = useCallback(() => {
    setIsOpen(false);
  }, []);

  // Support opening directly via ?register=1 in URL
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('register') === '1') {
      const cat = params.get('category') || '';
      const timer = setTimeout(() => {
        setInitialCategory(cat);
        setIsOpen(true);
      }, 150);
      return () => clearTimeout(timer);
    }
  }, []);

  // Lock body scroll & close on Escape while modal is open
  useEffect(() => {
    if (!isOpen) {
      document.body.style.overflow = '';
      return;
    }

    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  return (
    <MarathonModalContext.Provider
      value={{ isOpen, openRegistrationModal, closeRegistrationModal }}
    >
      {children}

      {isOpen && (
        <>
          {/* Backdrop */}
          <div
            onClick={closeRegistrationModal}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(10, 15, 30, 0.78)',
              backdropFilter: 'blur(5px)',
              zIndex: 9998,
            }}
          />

          {/* Centered Scrollable Modal */}
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${MARATHON_EVENT.title} ${registrationOpen ? 'Registration Form' : 'Registration Status'}`}
            onClick={closeRegistrationModal}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: registrationOpen ? '860px' : '640px',
                maxHeight: '92vh',
                display: 'flex',
                flexDirection: 'column',
                background: '#ffffff',
                borderRadius: '20px',
                overflow: 'hidden',
                boxShadow: '0 32px 80px rgba(0, 0, 0, 0.5)',
              }}
            >
              {/* Modal Header */}
              <div
                className="d-flex align-items-center justify-content-between gap-3 px-4 py-3 text-white"
                style={{
                  background: 'linear-gradient(135deg, #092457 0%, #103b8a 70%, #164eb3 100%)',
                  borderBottom: '4px solid #facc15',
                  flexShrink: 0,
                }}
              >
                <div className="d-flex align-items-center gap-3 min-w-0">
                  <img
                    src={MARATHON_EVENT.logos.lionsClubSaphale}
                    alt="Lions Club of Saphale"
                    className="rounded-circle bg-white p-1 d-none d-sm-block"
                    style={{ width: 48, height: 48, objectFit: 'contain', flexShrink: 0 }}
                  />
                  <div className="min-w-0">
                    <h4 className="fw-bold mb-0 text-truncate" style={{ fontSize: '1.15rem' }}>
                      {MARATHON_EVENT.title}
                    </h4>
                    <p className="mb-0 text-warning small text-truncate">
                      {MARATHON_EVENT.dateLabel} • 6:30 AM • {MARATHON_EVENT.venue}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeRegistrationModal}
                  aria-label={registrationOpen ? 'Close registration form' : 'Close registration notice'}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    border: '1px solid rgba(255,255,255,0.3)',
                    background: 'rgba(255,255,255,0.12)',
                    color: '#ffffff',
                    fontSize: '18px',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  ✕
                </button>
              </div>

              {/* Scrollable Form Body */}
              <div
                className="p-3 p-sm-4 bg-white text-dark"
                style={{ overflowY: 'auto', flex: 1 }}
              >
                <MarathonRegistrationForm
                  initialCategory={initialCategory}
                  onClose={closeRegistrationModal}
                />
                <MarathonPartnersStrip compact />
                <div className="mt-4 pt-3 border-top text-center small text-muted">
                  <span>Designed &amp; Developed by </span>
                  <a
                    href="https://thetechnocyte.com/"
                    target="_blank"
                    rel="noreferrer"
                    className="fw-bold text-decoration-none"
                    style={{ color: '#0b2d6b' }}
                  >
                    Technocyte
                  </a>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </MarathonModalContext.Provider>
  );
}

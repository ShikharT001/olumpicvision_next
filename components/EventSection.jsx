'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMarathonModal } from '@/components/MarathonModalContext';
import { MARATHON_EVENT, isMarathonRegistrationOpen } from '@/lib/marathon';

export default function EventsAndHighlights() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const { openRegistrationModal } = useMarathonModal();
  const registrationOpen = isMarathonRegistrationOpen();

  const eventsData = [
    {
      id: 8,
      title: 'SAPHALE LIONS HILL MARATHON 2026',
      tag: registrationOpen ? 'MARATHON • REGISTRATION OPEN' : 'MARATHON • APPLICATIONS CLOSED',
      bgImage: '/images/Marathon/Banner.jpeg',
      desc: 'Sunday, 27 December 2026 at 6:30 AM • Venue: Rajguru H. M. Pandit Vidyalaya, Saphale (Ghat) • Distances: 3, 4, 5, 6 & 8 KM.',
      href: '/events/saphale-lions-hill-marathon-2026',
    },
    {
      id: 5,
      title: 'PALGHAR DISTRICT VOLLEYBALL LEAGUE (PDVL) 2026',
      tag: 'CHAMPIONSHIP',
      bgImage: '/images/volleyball/image4.jpeg',
      desc: 'Official Palghar District Volleyball League 2026/27. Follow matches, franchise team squads, and tournament standings.',
      href: '/events/volleyball-tournament',
    },
    {
      id: 7,
      title: 'Boisar Varsha Marathon 2026',
      tag: 'MARATHON',
      bgImage: '/images/marathon_2026/WhatsApp Image 2026-09-22 at 11.27.09 PM (11).jpeg',
      desc: 'Relive the finish-line excitement and celebrate the runners and award winners of Boisar Varsha Marathon 2026.',
      href: '/events/boisar-varsha-marathon-2026',
    },
    {
      id: 1,
      title: 'Boisar Varsha Marathon 2025',
      tag: 'MARATHON',
      bgImage: '/images/boisar_marathon/event1.jpeg',
      desc: 'An exhilarating monsoon run uniting thousands of passionate athletes to promote fitness and community spirit.',
      href: '/events/boisar-varsha-marathon-2025',
    },
    {
      id: 2,
      title: 'Saphale Lions Hill Marathon 2024',
      tag: 'MARATHON',
      bgImage: '/images/saphale_marathon/image1.jpeg',
      desc: 'A challenging scenic run testing endurance and grit against beautiful rolling hill landscapes.',
      href: '/events/saphale-lions-hill-marathon-2024',
    },
    {
      id: 3,
      title: 'Adhivasi Jawar Marathon 2024 & 2025',
      tag: 'MARATHON',
      bgImage: '/images/jawar_marathon/image6.jpeg',
      desc: 'An impactful cultural run celebrating local heritage and empowering tribal communities through running.',
      href: '/events/adhivasi-jawar-marathon-2024-2025',
    },
    {
      id: 4,
      title: 'Atheletes Camp Dahanu',
      tag: 'TRAINING CAMP',
      bgImage: '/images/camp/image5.jpeg',
      desc: 'An intensive high-performance residential camp providing elite coaching and structured training regimens for young prospects.',
      href: '/events/athletes-camp-dahanu',
    },
    {
      id: 6,
      title: 'Cricket Tournament',
      tag: 'CHAMPIONSHIP',
      bgImage: '/images/cricket/image3.jpeg',
      desc: 'A thrilling regional tournament capturing intense rivalries, strategic play, and premium local talent under the pressure of the chase.',
      href: '/events/cricket-tournament',
    },
  ];

  useEffect(() => {
    const autoSlideTimer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % eventsData.length);
    }, 3000);

    return () => clearInterval(autoSlideTimer);
  }, [currentIndex, eventsData.length]);

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % eventsData.length);
  };

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev - 1 + eventsData.length) % eventsData.length);
  };

  return (
    <section id="events" className="py-5 bg-white">
      <div className="container-fluid px-4 px-md-5">
        <div className="row g-4 align-items-stretch">
          <div className="col-12 col-lg-9 d-flex flex-column justify-content-between">
            <div className="d-flex justify-content-between align-items-center mb-4">
              <div className="position-relative">
                <h2 className="section-title fw-bold mb-0 text-dark" style={{ fontSize: '2.25rem', color: '#0A3D7A' }}>
                  Events Highlights
                </h2>
              </div>

              <div className="d-flex gap-2">
                <button
                  onClick={handlePrev}
                  className="btn btn-light rounded-circle d-flex align-items-center justify-content-center custom-nav-arrow"
                  aria-label="Previous slide"
                >
                  &lsaquo;
                </button>
                <button
                  onClick={handleNext}
                  className="btn btn-light rounded-circle d-flex align-items-center justify-content-center custom-nav-arrow"
                  aria-label="Next slide"
                >
                  &rsaquo;
                </button>
              </div>
            </div>

            <div className="classic-carousel-window overflow-hidden rounded-4 shadow-sm position-relative flex-grow-1">
              <div
                className="classic-carousel-track d-flex"
                style={{ transform: `translateX(-${currentIndex * 100}%)` }}
              >
                {eventsData.map((event) => (
                  <article key={event.id} className="classic-carousel-slide position-relative">
                    <img className="carousel-slide-bg" src={event.bgImage} alt={event.title} />
                    <div className="carousel-slide-overlay"></div>

                    <div className="carousel-slide-content text-white">
                      <span className="badge text-uppercase fw-bold mb-3 px-3 py-2 text-dark highlight-topic-tag">
                        {event.tag}
                      </span>
                      <h3 className="fw-bold display-5 mb-2 highlight-slide-title">
                        {event.title}
                      </h3>
                      <p className="text-light opacity-75 mb-4 highlight-slide-desc">
                        {event.desc}
                      </p>

                      {event.id === 8 ? (
                        <div className="d-flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => openRegistrationModal()}
                            className="btn fw-bold px-4 d-inline-flex align-items-center gap-2"
                            style={{ background: '#facc15', color: '#0f172a', borderRadius: 50 }}
                          >
                            {registrationOpen ? 'Register Now' : 'View Registration Status'}{' '}
                            <i className="fa-solid fa-pen-to-square" aria-hidden="true"></i>
                          </button>
                          <Link
                            href={event.href}
                            className="btn bg-white fw-semibold px-4 d-inline-flex align-items-center gap-2 highlight-explore-btn"
                          >
                            Explore Event <i className="fa-solid fa-arrow-right" aria-hidden="true"></i>
                          </Link>
                        </div>
                      ) : event.href ? (
                        <Link
                          href={event.href}
                          className="btn bg-white fw-semibold px-4 d-inline-flex align-items-center gap-2 highlight-explore-btn"
                        >
                          Explore Event <i className="fa-solid fa-arrow-right" aria-hidden="true"></i>
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className="btn bg-white fw-semibold px-4 d-inline-flex align-items-center gap-2 highlight-explore-btn"
                          aria-disabled="true"
                        >
                          Explore Event <i className="fa-solid fa-arrow-right" aria-hidden="true"></i>
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </div>

            <div className="d-flex gap-2 justify-content-start mt-4 px-2 align-items-center">
              {eventsData.map((_, index) => (
                <span
                  key={index}
                  onClick={() => setCurrentIndex(index)}
                  className={`carousel-progress-pill ${currentIndex === index ? 'progress-pill-active' : ''}`}
                />
              ))}
            </div>
          </div>

          <div className="col-12 col-lg-3 d-flex mt-5 mt-lg-0">
            <div className="announcements-card border rounded-4 shadow-sm d-flex flex-column w-100 bg-white overflow-hidden">
              <div className="announcements-header p-4 border-bottom" style={{ height: '60px' }}>
                <h3 className="h4 fw-bold mb-0" style={{ color: '#0A3D7A' }}>Announcements</h3>
              </div>

              <div className="announcements-body flex-grow-1 p-0 color-anim-list">
                <ul className="list-unstyled mb-0 d-flex flex-column gap-3">
                  <li className="announcement-item">
                    <a
                      href="#register"
                      onClick={(e) => {
                        e.preventDefault();
                        openRegistrationModal();
                      }}
                      className="announcement-link d-block text-decoration-none overflow-hidden rounded border bg-white h-100"
                    >
                      <div className="announcement-content p-3">
                        <span className={`badge ${registrationOpen ? 'bg-success' : 'bg-secondary'} text-white px-2 py-0.5 rounded-pill text-xs fw-bold mb-1`}>
                          {registrationOpen ? 'REGISTRATION OPEN' : 'APPLICATIONS CLOSED'}
                        </span>
                        <h4 className="h5 fw-bold mb-1" style={{ color: '#0A3D7A' }}>
                          Saphale Lions Hill Marathon 2026
                        </h4>
                        <p className="mb-0 text-muted small">
                          {registrationOpen
                            ? '27 Dec 2026 • 6:30 AM • 3, 4, 5, 6 & 8 KM tracks. Register online now!'
                            : MARATHON_EVENT.registrationClosedMessage}
                        </p>
                      </div>
                    </a>
                  </li>

                  <li className="announcement-item">
                    <Link
                      href="/events/volleyball-tournament"
                      className="announcement-link d-block text-decoration-none overflow-hidden rounded border bg-white h-100"
                    >
                      <div className="announcement-content p-3">
                        <span className="badge bg-warning text-dark px-2 py-0.5 rounded-pill text-xs fw-bold mb-1">
                          UPCOMING
                        </span>
                        <h4 className="h5 fw-bold mb-1" style={{ color: '#0A3D7A' }}>
                          Palghar District Volleyball League 2026
                        </h4>
                        <p className="mb-0 text-muted small">
                          Access tournament schedules, team squads, and match results.
                        </p>
                      </div>
                    </Link>
                  </li>

                  <li className="announcement-item">
                    <Link
                      href="/events/boisar-varsha-marathon-2026"
                      className="announcement-link d-block text-decoration-none overflow-hidden rounded border bg-white h-100"
                    >
                      <div className="announcement-content p-3">
                        <span className="badge bg-primary text-white px-2 py-0.5 rounded-pill text-xs fw-bold mb-1">
                          EVENT HIGHLIGHTS
                        </span>
                        <h4 className="h5 fw-bold mb-1" style={{ color: '#0A3D7A' }}>
                          Boisar Varsha Marathon
                        </h4>
                        <p className="mb-0 text-muted small">
                          Explore highlights, finish-line excitement, and photo galleries from the race.
                        </p>
                      </div>
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

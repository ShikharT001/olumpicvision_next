'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AGE_CATEGORIES,
  MARATHON_EVENT,
  RACE_CATEGORIES,
  TSHIRT_SIZES,
  calculateAge,
  getAgeCategoryByCode,
  getAgeCategoryDisplayLabel,
  getAvailableAgeCategories,
  getCategoryByCode,
  isAllowedAgeCategoryForParticipant,
} from '@/lib/marathon';

const INITIAL_FORM = {
  fullName: '',
  email: '',
  phone: '',
  emergencyContact: '',
  dob: '',
  gender: '',
  school: '',
  ageCategory: '',
  category: '',
  tshirtSize: '',
  pledgeAccepted: true,
};

const INITIAL_ERRORS = {
  fullName: '',
  email: '',
  phone: '',
  emergencyContact: '',
  dob: '',
  gender: '',
  school: '',
  ageCategory: '',
  category: '',
  document: '',
  pledgeAccepted: '',
};

export default function MarathonRegistrationForm({ initialCategory = '', onClose }) {
  const isInitialAgeCat = Boolean(getAgeCategoryByCode(initialCategory));
  const [formData, setFormData] = useState({
    ...INITIAL_FORM,
    ageCategory: isInitialAgeCat ? initialCategory : '',
    category: !isInitialAgeCat && initialCategory ? initialCategory : '',
  });
  const [errors, setErrors] = useState(INITIAL_ERRORS);
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [registrationReceipt, setRegistrationReceipt] = useState(null);

  const [docState, setDocState] = useState({
    file: null,
    url: '',
    uploading: false,
    uploaded: false,
  });

  const docInputRef = useRef(null);

  useEffect(() => {
    if (initialCategory) {
      const timer = setTimeout(() => {
        if (getAgeCategoryByCode(initialCategory)) {
          setFormData((prev) => ({ ...prev, ageCategory: initialCategory }));
          setErrors((prev) => ({ ...prev, ageCategory: '' }));
        } else {
          setFormData((prev) => ({ ...prev, category: initialCategory }));
          setErrors((prev) => ({ ...prev, category: '' }));
        }
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [initialCategory]);

  const todayString = useMemo(() => {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, []);

  const selectedCategory = getCategoryByCode(formData.category);

  const participantAge = useMemo(
    () => (formData.dob ? calculateAge(formData.dob) : null),
    [formData.dob]
  );

  const eligibleAgeCategories = useMemo(
    () => getAvailableAgeCategories({ dob: formData.dob, gender: formData.gender }),
    [formData.dob, formData.gender]
  );

  const selectedAgeCategory = useMemo(
    () => getAgeCategoryByCode(formData.ageCategory),
    [formData.ageCategory]
  );

  const uploadDoc = async (file, label) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('label', label);
    const res = await fetch('/api/upload-document', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');
    return data.url;
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;

    if (name === 'phone' || name === 'emergencyContact') {
      const cleanValue = value.replace(/\D/g, '');
      if (cleanValue.length > 10) return;
      setFormData((prev) => ({ ...prev, [name]: cleanValue }));
    } else if (type === 'checkbox') {
      setFormData((prev) => ({ ...prev, [name]: checked }));
    } else if (name === 'dob' || name === 'gender') {
      setFormData((prev) => {
        const nextDob = name === 'dob' ? value : prev.dob;
        const nextGender = name === 'gender' ? value : prev.gender;
        const nextEligible = getAvailableAgeCategories({ dob: nextDob, gender: nextGender });
        const nextAgeCategory =
          nextEligible.length === 1
            ? nextEligible[0].value
            : nextEligible.some((cat) => cat.value === prev.ageCategory)
              ? prev.ageCategory
              : nextEligible[0]?.value || '';

        return {
          ...prev,
          [name]: value,
          ageCategory: nextAgeCategory,
        };
      });
      setErrors((prev) => ({ ...prev, ageCategory: '' }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }

    setErrors((prev) => ({ ...prev, [name]: '' }));
    if (submitError) setSubmitError('');
  };

  const handleSelectAgeCategory = (code) => {
    setFormData((prev) => ({ ...prev, ageCategory: code }));
    setErrors((prev) => ({ ...prev, ageCategory: '' }));
    if (submitError) setSubmitError('');
  };

  const validateForm = () => {
    let valid = true;
    const newErrors = { ...INITIAL_ERRORS };

    if (!formData.fullName.trim()) {
      newErrors.fullName = 'Full Name is required.';
      valid = false;
    } else if (formData.fullName.trim().length < 3) {
      newErrors.fullName = 'Name must be at least 3 characters.';
      valid = false;
    }

    if (!formData.email.trim()) {
      newErrors.email = 'Email Address is required.';
      valid = false;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      newErrors.email = 'Please enter a valid email address.';
      valid = false;
    }

    if (!formData.phone) {
      newErrors.phone = 'Mobile number is required.';
      valid = false;
    } else if (!/^[6-9]\d{9}$/.test(formData.phone)) {
      newErrors.phone = 'Please enter a valid 10-digit Indian mobile number.';
      valid = false;
    }

    if (formData.emergencyContact && !/^[6-9]\d{9}$/.test(formData.emergencyContact)) {
      newErrors.emergencyContact = 'Emergency contact must be a valid 10-digit number.';
      valid = false;
    }

    if (!formData.dob) {
      newErrors.dob = 'Date of birth is required.';
      valid = false;
    } else {
      const age = calculateAge(formData.dob);
      if (age === null || age < 5 || age > 100) {
        newErrors.dob = 'Participant must be at least 5 years old as of race day (27 Dec 2026).';
        valid = false;
      }
    }

    if (!formData.gender) {
      newErrors.gender = 'Please select your gender.';
      valid = false;
    }

    if (!formData.school.trim()) {
      newErrors.school = 'School / College / Club / Locality is required.';
      valid = false;
    }

    if (!formData.ageCategory) {
      newErrors.ageCategory = 'Please enter your Date of Birth to select an eligible age category.';
      valid = false;
    } else if (
      !isAllowedAgeCategoryForParticipant({
        dob: formData.dob,
        gender: formData.gender,
        ageCategory: formData.ageCategory,
      })
    ) {
      newErrors.ageCategory = 'Selected age category does not match your Date of Birth.';
      valid = false;
    }

    if (!formData.category) {
      newErrors.category = 'Please choose a marathon distance (3 KM – 8 KM).';
      valid = false;
    }

    if (!docState.uploaded || !docState.url) {
      newErrors.document = 'Please upload your identity proof (Aadhaar / School ID / PAN / Passport).';
      valid = false;
    }

    if (!formData.pledgeAccepted) {
      newErrors.pledgeAccepted = 'Please accept the marathon health & social cause pledge.';
      valid = false;
    }

    setErrors(newErrors);
    return valid;
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (!validateForm()) return;

    setIsSubmitting(true);

    try {
      let participantDocUrl = docState.url;
      if (!participantDocUrl && docState.file) {
        setDocState((prev) => ({ ...prev, uploading: true }));
        participantDocUrl = await uploadDoc(docState.file, 'participant');
        setDocState((prev) => ({
          ...prev,
          url: participantDocUrl,
          uploaded: true,
          uploading: false,
        }));
      }

      const response = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          documentUrl: participantDocUrl,
        }),
      });

      const responseData = await response.json();

      if (!response.ok) {
        throw new Error(responseData.error || 'Registration failed. Please try again.');
      }

      setRegistrationReceipt({
        id: responseData.id,
        fullName: formData.fullName.trim(),
        phone: formData.phone,
        email: formData.email.trim().toLowerCase(),
        categoryLabel: responseData.categoryLabel || selectedCategory?.label || formData.category,
        ageCategoryLabel:
          responseData.ageCategoryLabel ||
          getAgeCategoryDisplayLabel(formData.ageCategory, formData.gender) ||
          formData.ageCategory,
        message: responseData.message,
      });
    } catch (error) {
      console.error('Registration failed:', error);
      setSubmitError(error.message || 'Registration failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetForNew = () => {
    setRegistrationReceipt(null);
    setFormData(INITIAL_FORM);
    setErrors(INITIAL_ERRORS);
    setSubmitError('');
    setDocState({ file: null, url: '', uploading: false, uploaded: false });
    if (docInputRef.current) docInputRef.current.value = '';
  };

  if (registrationReceipt) {
    return (
      <div
        className="p-4 rounded-4 text-center border"
        style={{
          background: 'linear-gradient(135deg, #f0fdf4 0%, #ecfeff 100%)',
          borderColor: '#86efac',
        }}
        role="alert"
      >
        <div
          className="mx-auto mb-3 d-flex align-items-center justify-content-center rounded-circle"
          style={{
            width: 64,
            height: 64,
            background: '#16a34a',
            color: '#fff',
            fontSize: '1.75rem',
          }}
        >
          ✓
        </div>
        <h3 className="fw-bold text-success mb-2">Registration Submitted!</h3>
        <p className="text-secondary mb-4">{registrationReceipt.message}</p>

        <div className="bg-white rounded-4 p-3 p-sm-4 border mx-auto text-start mb-4" style={{ maxWidth: 520 }}>
          <div className="d-flex justify-content-between py-2 border-bottom gap-2">
            <span className="text-muted small">Registration ID</span>
            <span className="fw-bold font-monospace small text-break text-end">{registrationReceipt.id}</span>
          </div>
          <div className="d-flex justify-content-between py-2 border-bottom">
            <span className="text-muted small">Runner Name</span>
            <span className="fw-bold">{registrationReceipt.fullName}</span>
          </div>
          {registrationReceipt.ageCategoryLabel && (
            <div className="d-flex justify-content-between py-2 border-bottom">
              <span className="text-muted small">Age Category</span>
              <span className="fw-bold text-success">{registrationReceipt.ageCategoryLabel}</span>
            </div>
          )}
          <div className="d-flex justify-content-between py-2 border-bottom">
            <span className="text-muted small">Selected Track</span>
            <span className="fw-bold text-primary">{registrationReceipt.categoryLabel}</span>
          </div>
          <div className="d-flex justify-content-between py-2 border-bottom">
            <span className="text-muted small">Mobile</span>
            <span className="fw-bold">{registrationReceipt.phone}</span>
          </div>
          <div className="d-flex justify-content-between py-2">
            <span className="text-muted small">Event</span>
            <span className="fw-semibold text-end small">
              {MARATHON_EVENT.dateLabel} • 6:30 AM<br />
              {MARATHON_EVENT.venue}
            </span>
          </div>
        </div>

        <div className="d-flex flex-wrap justify-content-center gap-2">
          <button
            type="button"
            onClick={handleResetForNew}
            className="btn btn-outline-primary rounded-pill px-4 py-2 fw-bold"
          >
            Register Another Participant
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="btn btn-dark rounded-pill px-4 py-2 fw-bold"
            >
              Done
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <form id="marathon-modal-form" onSubmit={handleFormSubmit} noValidate>
      {/* Age Category Selector Pills */}
      <div className="mb-4 p-3 rounded-4 border bg-light">
        <p className="small fw-bold text-uppercase text-secondary mb-2">
          Age Categories (Free Entry):
        </p>
        <div className="d-flex flex-wrap gap-2">
          {AGE_CATEGORIES.map((ageCat) => {
            const isSelected = formData.ageCategory === ageCat.value;
            const hasDob = Boolean(formData.dob);
            const isEligible =
              !hasDob || eligibleAgeCategories.some((cat) => cat.value === ageCat.value);

            return (
              <button
                key={ageCat.value}
                type="button"
                disabled={!isEligible}
                title={
                  isEligible
                    ? ageCat.description
                    : `Requires race-day age ${ageCat.ageRangeLabel}`
                }
                onClick={() => handleSelectAgeCategory(ageCat.value)}
                className="btn btn-sm fw-bold px-3 py-2 rounded-pill d-inline-flex align-items-center gap-2"
                style={{
                  backgroundColor: isSelected ? ageCat.badgeColor : '#ffffff',
                  color: isSelected ? '#ffffff' : ageCat.badgeColor,
                  border: `2px solid ${ageCat.badgeColor}`,
                  boxShadow: isSelected ? `0 4px 12px ${ageCat.badgeColor}40` : 'none',
                  opacity: isEligible ? 1 : 0.42,
                  cursor: isEligible ? 'pointer' : 'not-allowed',
                }}
              >
                <i className="fa-solid fa-trophy" aria-hidden="true"></i>
                <span>
                  {ageCat.shortLabel} ({ageCat.ageRangeLabel})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {submitError && (
        <div className="alert alert-danger rounded-3 mb-4" role="alert">
          <strong>Unable to submit:</strong> {submitError}
        </div>
      )}

      <fieldset disabled={isSubmitting} style={{ border: 0, margin: 0, padding: 0 }}>
        <div className="row g-3">
          {/* Full Name */}
          <div className="col-md-6">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Full Name (As per Govt ID) *
            </label>
            <input
              type="text"
              name="fullName"
              className={`form-control ${errors.fullName ? 'is-invalid' : ''}`}
              placeholder="Enter your full name"
              value={formData.fullName}
              onChange={handleInputChange}
              required
            />
            {errors.fullName && <div className="invalid-feedback">{errors.fullName}</div>}
          </div>

          {/* Mobile Number */}
          <div className="col-md-6">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Mobile / WhatsApp Number *
            </label>
            <input
              type="tel"
              name="phone"
              maxLength={10}
              className={`form-control ${errors.phone ? 'is-invalid' : ''}`}
              placeholder="10-digit mobile number"
              value={formData.phone}
              onChange={handleInputChange}
              required
            />
            {errors.phone && <div className="invalid-feedback">{errors.phone}</div>}
          </div>

          {/* Email Address */}
          <div className="col-md-6">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Email Address *
            </label>
            <input
              type="email"
              name="email"
              className={`form-control ${errors.email ? 'is-invalid' : ''}`}
              placeholder="name@example.com"
              value={formData.email}
              onChange={handleInputChange}
              required
            />
            {errors.email && <div className="invalid-feedback">{errors.email}</div>}
          </div>

          {/* Emergency Contact */}
          <div className="col-md-6">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Emergency Contact (Optional)
            </label>
            <input
              type="tel"
              name="emergencyContact"
              maxLength={10}
              className={`form-control ${errors.emergencyContact ? 'is-invalid' : ''}`}
              placeholder="Family / guardian mobile number"
              value={formData.emergencyContact}
              onChange={handleInputChange}
            />
            {errors.emergencyContact && (
              <div className="invalid-feedback">{errors.emergencyContact}</div>
            )}
          </div>

          {/* Date of Birth */}
          <div className="col-md-4">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Date of Birth *
            </label>
            <input
              type="date"
              name="dob"
              max={todayString}
              className={`form-control ${errors.dob ? 'is-invalid' : ''}`}
              value={formData.dob}
              onChange={handleInputChange}
              required
            />
            {errors.dob ? (
              <div className="invalid-feedback">{errors.dob}</div>
            ) : participantAge !== null ? (
              <div
                className={`form-text fw-semibold small ${
                  participantAge >= 5 && participantAge <= 100 ? 'text-success' : 'text-danger'
                }`}
              >
                {participantAge >= 5 && participantAge <= 100
                  ? `Race-day age: ${participantAge} yrs`
                  : `Age (${participantAge} yrs) must be 5–100 yrs`}
              </div>
            ) : null}
          </div>

          {/* Gender */}
          <div className="col-md-4">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Gender *
            </label>
            <select
              name="gender"
              className={`form-select ${errors.gender ? 'is-invalid' : ''}`}
              value={formData.gender}
              onChange={handleInputChange}
              required
            >
              <option value="">Select Gender</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
            {errors.gender && <div className="invalid-feedback">{errors.gender}</div>}
          </div>

          {/* T-Shirt Size */}
          <div className="col-md-4">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              T-Shirt Size (Optional)
            </label>
            <select
              name="tshirtSize"
              className="form-select"
              value={formData.tshirtSize}
              onChange={handleInputChange}
            >
              <option value="">Select Size</option>
              {TSHIRT_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>

          {/* Age Category (Auto-filtered by DOB & Gender) */}
          <div className="col-md-6">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Age Category *
            </label>
            <select
              name="ageCategory"
              className={`form-select ${errors.ageCategory ? 'is-invalid' : ''}`}
              value={formData.ageCategory}
              onChange={handleInputChange}
              disabled={!formData.dob || eligibleAgeCategories.length === 0}
              required
            >
              <option value="">
                {!formData.dob
                  ? '--- Enter Date of Birth first ---'
                  : eligibleAgeCategories.length === 0
                    ? '--- No eligible age category (5–100 yrs) ---'
                    : '--- Select Eligible Age Category ---'}
              </option>
              {eligibleAgeCategories.map((ageCat) => (
                <option key={ageCat.value} value={ageCat.value}>
                  {ageCat.label}
                </option>
              ))}
            </select>
            {errors.ageCategory ? (
              <div className="invalid-feedback">{errors.ageCategory}</div>
            ) : selectedAgeCategory ? (
              <div className="form-text text-success fw-semibold small">
                {selectedAgeCategory.description}
              </div>
            ) : (
              <div className="form-text text-muted small">
                Auto-selected from DOB: U14 (5–13), U17 (14–16), U19 (17–18), Open (19–34), Veterans (35–49), Seniors (50+).
              </div>
            )}
          </div>

          {/* Marathon Distance */}
          <div className="col-md-6">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              Marathon Distance Track *
            </label>
            <select
              name="category"
              className={`form-select ${errors.category ? 'is-invalid' : ''}`}
              value={formData.category}
              onChange={handleInputChange}
              required
            >
              <option value="">--- Select Distance (3 KM to 8 KM) ---</option>
              {RACE_CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label} ({cat.distanceKm} KM)
                </option>
              ))}
            </select>
            {errors.category ? (
              <div className="invalid-feedback">{errors.category}</div>
            ) : selectedCategory ? (
              <div className="form-text text-primary fw-semibold small">
                {selectedCategory.description}
              </div>
            ) : null}
          </div>

          {/* School / College / Club / Locality */}
          <div className="col-12">
            <label className="form-label fw-bold small text-uppercase text-secondary">
              School / College / Club / Village *
            </label>
            <input
              type="text"
              name="school"
              className={`form-control ${errors.school ? 'is-invalid' : ''}`}
              placeholder="Enter institution, club, or locality"
              value={formData.school}
              onChange={handleInputChange}
              required
            />
            {errors.school && <div className="invalid-feedback">{errors.school}</div>}
          </div>

          {/* Identity Proof Upload */}
          <div className="col-12">
            <div
              className="p-3 rounded-4"
              style={{
                background: 'linear-gradient(135deg, rgba(11,45,107,0.04), rgba(250,204,21,0.08))',
                border: '2px dashed rgba(11, 45, 107, 0.25)',
              }}
            >
              <span
                className="badge text-uppercase mb-2"
                style={{ background: '#0b2d6b', color: '#fff', letterSpacing: '0.7px' }}
              >
                Identity Verification — Required
              </span>
              <p className="text-muted small mb-2">
                Upload a valid ID proof (Aadhaar Card, School/College ID, PAN, Passport, or Driving Licence). Accepted: JPG, PNG, WEBP, PDF — max 5 MB.
              </p>

              {!docState.uploaded ? (
                <div className="d-flex align-items-center gap-3 flex-wrap">
                  <input
                    id="marathon-modal-doc-upload"
                    ref={docInputRef}
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp,application/pdf"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setErrors((prev) => ({ ...prev, document: '' }));
                      setDocState({ file, url: '', uploading: true, uploaded: false });
                      try {
                        const url = await uploadDoc(file, 'participant');
                        setDocState({ file, url, uploading: false, uploaded: true });
                      } catch (err) {
                        setDocState({ file: null, url: '', uploading: false, uploaded: false });
                        setErrors((prev) => ({
                          ...prev,
                          document: err.message || 'Upload failed. Please try again.',
                        }));
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-outline-primary btn-sm fw-semibold px-3 py-2"
                    style={{ borderRadius: 10 }}
                    onClick={() => docInputRef.current?.click()}
                    disabled={docState.uploading}
                  >
                    {docState.uploading ? 'Uploading document...' : 'Choose ID Document'}
                  </button>
                  {docState.file && !docState.uploading && (
                    <span className="text-muted small">{docState.file.name}</span>
                  )}
                </div>
              ) : (
                <div
                  className="d-flex align-items-center gap-3 flex-wrap p-2 px-3 rounded-3"
                  style={{
                    background: 'rgba(22, 163, 74, 0.08)',
                    border: '1px solid rgba(22, 163, 74, 0.35)',
                  }}
                >
                  <span className="fw-bold text-success small">✓ ID Document Uploaded</span>
                  <span className="small text-muted">{docState.file?.name || 'Attached'}</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-danger ms-auto"
                    onClick={() => {
                      setDocState({ file: null, url: '', uploading: false, uploaded: false });
                      if (docInputRef.current) docInputRef.current.value = '';
                    }}
                  >
                    Remove
                  </button>
                </div>
              )}

              {docState.uploaded && docState.url && (
                <div className="mt-2">
                  {docState.file?.type?.startsWith('image/') ||
                  docState.url.startsWith('data:image/') ||
                  docState.url.match(/\.(jpg|jpeg|png|webp|gif)/i) ? (
                    <div className="bg-light p-2 rounded-3 border text-center">
                      <img
                        src={docState.url}
                        alt="Identity Proof Preview"
                        style={{ maxWidth: '100%', maxHeight: '130px', objectFit: 'contain', borderRadius: 8 }}
                      />
                    </div>
                  ) : (
                    <div className="d-flex align-items-center gap-2 bg-light px-3 py-2 rounded-3 border small text-dark">
                      <i className="fa-solid fa-file-pdf text-danger" aria-hidden="true"></i>
                      <span className="text-truncate">{docState.file?.name || 'PDF Document Ready'}</span>
                    </div>
                  )}
                </div>
              )}

              {errors.document && (
                <div className="invalid-feedback d-block mt-2">{errors.document}</div>
              )}
            </div>
          </div>

          {/* Pledge Checkbox */}
          <div className="col-12">
            <div className="form-check p-3 rounded-3 bg-light border ps-5">
              <input
                id="modalPledgeAccepted"
                type="checkbox"
                name="pledgeAccepted"
                className={`form-check-input ${errors.pledgeAccepted ? 'is-invalid' : ''}`}
                checked={formData.pledgeAccepted}
                onChange={handleInputChange}
              />
              <label htmlFor="modalPledgeAccepted" className="form-check-label small text-dark">
                <strong>Marathon Pledge &amp; Declaration:</strong> I pledge to support an
                Addiction-Free Youth, Water Conservation, and Organ Donation Awareness, and I
                confirm that I am medically fit to participate in the Saphale Lions Hill Marathon 2026.
              </label>
              {errors.pledgeAccepted && (
                <div className="invalid-feedback d-block">{errors.pledgeAccepted}</div>
              )}
            </div>
          </div>

          {/* Submit Button */}
          <div className="col-12 mt-3">
            <button
              type="submit"
              className="btn btn-lg w-100 fw-bold text-uppercase shadow-sm"
              disabled={isSubmitting || docState.uploading}
              style={{
                background: 'linear-gradient(135deg, #facc15 0%, #f59e0b 100%)',
                color: '#0f172a',
                border: 'none',
                borderRadius: '12px',
                padding: '0.85rem 1.5rem',
                letterSpacing: '0.8px',
              }}
            >
              {isSubmitting ? 'Submitting Registration...' : 'Submit Marathon Registration'}
            </button>
          </div>
        </div>
      </fieldset>
    </form>
  );
}
